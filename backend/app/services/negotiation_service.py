from __future__ import annotations

from datetime import timedelta
from typing import Any

from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.core.security import utcnow
from app.db.base import new_id
from app.db.models import ChatMessage, Conversation, Listing, User
from app.schemas.negotiations import (
    ConversationStartRequest,
    MessageCreateRequest,
    OfferActionRequest,
)
from app.services.outbox_service import record_event


def _serialize_conversation(db: Session, conv: Conversation, current_user_id: str) -> dict[str, Any]:
    listing = db.get(Listing, conv.listing_id)
    buyer = db.get(User, conv.buyer_id)
    seller = db.get(User, conv.seller_id)
    photos = list(listing.photos_json or []) if listing else []
    unread_count = conv.buyer_unread_count if current_user_id == conv.buyer_id else conv.seller_unread_count
    return {
        "id": conv.id,
        "listing_id": conv.listing_id,
        "listingTitle": listing.title if listing else "",
        "listingPrice": listing.price if listing else 0,
        "netPrice": listing.net_price if listing else 0,
        "listingStatus": listing.status if listing else "UNKNOWN",
        "listingImage": photos[0]["url"] if photos else "",
        "buyer_id": conv.buyer_id,
        "buyerName": buyer.full_name if buyer else "",
        "buyerCity": buyer.city if buyer else "",
        "seller_id": conv.seller_id,
        "sellerName": seller.full_name if seller else "",
        "unread": unread_count > 0,
        "unread_count": unread_count,
        "offer_id": conv.id if conv.latest_offer_amount else None,
        "offerAmount": conv.latest_offer_amount or (listing.price if listing else 0),
        "offerState": conv.latest_offer_status,
        "offer_expires_at": conv.offer_expires_at.isoformat() + "Z" if conv.offer_expires_at else None,
        "messages": [
            {
                "id": m.id,
                "sender": m.sender_role,
                "sender_user_id": m.sender_user_id,
                "text": m.body,
                "offerAmount": m.offer_amount,
                "offerState": m.offer_state,
                "isNetPrice": m.is_net_price,
                "time": m.created_at.strftime("%H:%M"),
                "created_at": m.created_at.isoformat() + "Z",
            }
            for m in conv.messages
        ],
        "last_message_at": conv.last_message_at.isoformat() + "Z",
    }


def start_or_get_conversation(db: Session, buyer: User, req: ConversationStartRequest) -> dict[str, Any]:
    listing = db.get(Listing, req.listing_id)
    if listing is None or listing.status != "ACTIVE":
        raise NotFoundError("Listing tidak tersedia untuk chat/nego.", code="LISTING_UNAVAILABLE")
    if listing.seller_id == buyer.id:
        raise ValidationAppError("Penjual tidak dapat menawar barang sendiri.", code="SELF_OFFER_FORBIDDEN")

    conv = db.execute(
        select(Conversation)
        .options(joinedload(Conversation.messages))
        .where(
            Conversation.listing_id == listing.id,
            Conversation.buyer_id == buyer.id,
            Conversation.seller_id == listing.seller_id,
        )
    ).unique().scalar_one_or_none()

    if conv is None:
        conv = Conversation(
            id=new_id("neg"),
            listing_id=listing.id,
            buyer_id=buyer.id,
            seller_id=listing.seller_id,
            last_message_at=utcnow(),
            seller_unread_count=1,
        )
        db.add(conv)
        db.flush()
        db.add(
            ChatMessage(
                id=new_id("msg"),
                conversation_id=conv.id,
                sender_role="system",
                body="Demi keamanan, seluruh transaksi dan pembayaran wajib melalui Escrow SECOND.",
            )
        )

    if req.offer_amount is not None:
        if not listing.negotiable:
            raise ValidationAppError("Listing ini harga pas (tidak bisa nego).", code="NOT_NEGOTIABLE")
        conv.latest_offer_amount = req.offer_amount
        conv.latest_offer_status = "PENDING"
        conv.latest_offer_by_user_id = buyer.id
        conv.offer_listing_version = listing.version
        listing.offers_count += 1

    db.add(
        ChatMessage(
            id=new_id("msg"),
            conversation_id=conv.id,
            sender_role="buyer",
            sender_user_id=buyer.id,
            body=req.message.strip(),
            offer_amount=req.offer_amount,
            offer_state="PENDING" if req.offer_amount is not None else None,
        )
    )
    conv.last_message_at = utcnow()
    conv.seller_unread_count += 1

    record_event(
        db,
        actor_id=buyer.id,
        actor_role=buyer.role,
        action="CONVERSATION_MESSAGE",
        entity_type="conversation",
        entity_id=conv.id,
        metadata={"listing_id": listing.id, "offer_amount": req.offer_amount},
        channel=f"user:{listing.seller_id}",
    )
    db.commit()
    return get_conversation(db, buyer.id, conv.id)


def list_user_conversations(db: Session, user_id: str) -> list[dict[str, Any]]:
    rows = db.execute(
        select(Conversation)
        .options(joinedload(Conversation.messages))
        .where(or_(Conversation.buyer_id == user_id, Conversation.seller_id == user_id))
        .order_by(desc(Conversation.last_message_at))
    ).unique().scalars().all()
    return [_serialize_conversation(db, c, user_id) for c in rows]


def get_conversation(db: Session, user_id: str, conversation_id: str) -> dict[str, Any]:
    conv = db.execute(
        select(Conversation)
        .options(joinedload(Conversation.messages))
        .where(Conversation.id == conversation_id)
    ).unique().scalar_one_or_none()
    if conv is None:
        raise NotFoundError("Percakapan tidak ditemukan.", code="CONVERSATION_NOT_FOUND")
    if user_id not in (conv.buyer_id, conv.seller_id):
        raise ForbiddenError("Anda tidak memiliki akses ke percakapan ini.", code="CONVERSATION_FORBIDDEN")
    if user_id == conv.buyer_id and conv.buyer_unread_count > 0:
        conv.buyer_unread_count = 0
        db.commit()
    elif user_id == conv.seller_id and conv.seller_unread_count > 0:
        conv.seller_unread_count = 0
        db.commit()
    return _serialize_conversation(db, conv, user_id)


def post_message(db: Session, user: User, conversation_id: str, req: MessageCreateRequest) -> dict[str, Any]:
    conv = db.execute(
        select(Conversation).where(Conversation.id == conversation_id).with_for_update()
    ).scalar_one_or_none()
    if conv is None:
        raise NotFoundError("Percakapan tidak ditemukan.", code="CONVERSATION_NOT_FOUND")
    if user.id not in (conv.buyer_id, conv.seller_id):
        raise ForbiddenError("Anda tidak memiliki akses ke percakapan ini.", code="CONVERSATION_FORBIDDEN")

    sender_role = "buyer" if user.id == conv.buyer_id else "seller"
    listing = db.get(Listing, conv.listing_id)
    offer_state = None
    if req.offer_amount is not None:
        if listing is None or listing.status != "ACTIVE":
            raise ConflictError("Listing sudah tidak aktif untuk penawaran baru.", code="LISTING_INACTIVE")
        if not listing.negotiable and sender_role == "buyer":
            raise ValidationAppError("Listing ini tidak menerima penawaran.", code="NOT_NEGOTIABLE")
        offer_state = "COUNTERED" if sender_role == "seller" else "PENDING"
        conv.latest_offer_amount = req.offer_amount
        conv.latest_offer_status = offer_state
        conv.latest_offer_by_user_id = user.id
        conv.offer_listing_version = listing.version
        listing.offers_count += 1

    db.add(
        ChatMessage(
            id=new_id("msg"),
            conversation_id=conv.id,
            sender_role=sender_role,
            sender_user_id=user.id,
            body=req.body.strip(),
            offer_amount=req.offer_amount,
            offer_state=offer_state,
            is_net_price=req.is_net_price,
        )
    )
    conv.last_message_at = utcnow()
    other_id = conv.seller_id if sender_role == "buyer" else conv.buyer_id
    if sender_role == "buyer":
        conv.seller_unread_count += 1
    else:
        conv.buyer_unread_count += 1

    record_event(
        db,
        actor_id=user.id,
        actor_role=user.role,
        action="CONVERSATION_MESSAGE",
        entity_type="conversation",
        entity_id=conv.id,
        channel=f"user:{other_id}",
    )
    db.commit()
    return get_conversation(db, user.id, conv.id)


def respond_to_offer(db: Session, user: User, conversation_id: str, req: OfferActionRequest) -> dict[str, Any]:
    conv = db.execute(
        select(Conversation).where(Conversation.id == conversation_id).with_for_update()
    ).scalar_one_or_none()
    if conv is None or conv.latest_offer_amount is None:
        raise NotFoundError("Penawaran tidak ditemukan.", code="OFFER_NOT_FOUND")
    if user.id not in (conv.buyer_id, conv.seller_id):
        raise ForbiddenError("Akses penawaran ditolak.", code="OFFER_FORBIDDEN")
    if conv.latest_offer_by_user_id == user.id:
        raise ForbiddenError("Anda tidak dapat menyetujui/menolak tawaran Anda sendiri.", code="SELF_OFFER_ACTION")
    if conv.latest_offer_status not in ("PENDING", "COUNTERED"):
        raise ConflictError(f"Penawaran sudah berstatus {conv.latest_offer_status}.", code="OFFER_FINALIZED")

    listing = db.get(Listing, conv.listing_id)
    if listing is None or listing.status != "ACTIVE":
        conv.latest_offer_status = "EXPIRED_ITEM_SOLD"
        db.commit()
        raise ConflictError("Barang sudah terjual atau tidak aktif.", code="OFFER_ITEM_SOLD")

    now = utcnow()
    if req.action == "ACCEPT":
        conv.latest_offer_status = "ACCEPTED"
        conv.offer_expires_at = now + timedelta(hours=24)
        conv.offer_listing_version = listing.version
        db.add(
            ChatMessage(
                id=new_id("msg"),
                conversation_id=conv.id,
                sender_role="system",
                body=f"Harga kesepakatan Rp {conv.latest_offer_amount:,} disetujui & berlaku 24 jam menuju checkout escrow.",
                offer_amount=conv.latest_offer_amount,
                offer_state="ACCEPTED",
            )
        )
    elif req.action == "REJECT":
        conv.latest_offer_status = "REJECTED"
        db.add(
            ChatMessage(
                id=new_id("msg"),
                conversation_id=conv.id,
                sender_role="system",
                body=req.message or f"Penawaran Rp {conv.latest_offer_amount:,} ditolak.",
                offer_amount=conv.latest_offer_amount,
                offer_state="REJECTED",
            )
        )
    else:
        if req.counter_amount is None:
            raise ValidationAppError("Nominal counter_amount wajib diisi.", code="COUNTER_AMOUNT_REQUIRED")
        conv.latest_offer_amount = req.counter_amount
        conv.latest_offer_status = "PENDING"
        conv.latest_offer_by_user_id = user.id
        conv.offer_listing_version = listing.version
        sender_role = "seller" if user.id == conv.seller_id else "buyer"
        db.add(
            ChatMessage(
                id=new_id("msg"),
                conversation_id=conv.id,
                sender_role=sender_role,
                sender_user_id=user.id,
                body=req.message or f"Tawar balik di Rp {req.counter_amount:,}.",
                offer_amount=req.counter_amount,
                offer_state="COUNTERED",
            )
        )

    other_id = conv.buyer_id if user.id == conv.seller_id else conv.seller_id
    record_event(
        db,
        actor_id=user.id,
        actor_role=user.role,
        action=f"OFFER_{conv.latest_offer_status}",
        entity_type="conversation",
        entity_id=conv.id,
        channel=f"user:{other_id}",
    )
    db.commit()
    return {
        "id": conv.id,
        "conversation_id": conv.id,
        "listing_id": conv.listing_id,
        "amount": conv.latest_offer_amount,
        "status": conv.latest_offer_status,
        "expires_at": conv.offer_expires_at.isoformat() + "Z" if conv.offer_expires_at else None,
    }
