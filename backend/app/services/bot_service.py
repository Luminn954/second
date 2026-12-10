from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.db.base import new_id
from app.db.models import Conversation, Listing, User
from app.services.outbox_service import record_event

BOT_PERSONAS: dict[str, dict[str, str]] = {
    "usr-rama": {"name": "Rama Pratama", "style": "santai", "specialty": "kamera & elektronik"},
    "usr-nadia": {"name": "Nadia Putri", "style": "ramah", "specialty": "fashion & tas"},
    "usr-sinta": {"name": "Sinta Wijaya", "style": "sopan", "specialty": "furnitur & interior"},
    "usr-dimas": {"name": "Dimas Saputra", "style": "asik", "specialty": "audio & hobi"},
    "usr-arya": {"name": "Arya Pratama", "style": "cepat", "specialty": "otomotif & riding"},
    "usr-bima": {"name": "Bima Santoso", "style": "sporty", "specialty": "olahraga"},
    "usr-fajar": {"name": "Fajar Nugroho", "style": "teliti", "specialty": "koleksi & jam tangan"},
}

BOT_USER_IDS = set(BOT_PERSONAS.keys())


def is_bot_user(user_id: str | None) -> bool:
    return bool(user_id and user_id in BOT_USER_IDS)


def _format_idr(amount: int) -> str:
    return f"Rp {max(0, int(amount)):,}".replace(",", ".")


def _extract_offer_from_text(text: str) -> int | None:
    cleaned = text.lower().replace(".", "").replace(",", "")
    m_jt = re.search(r"(\d+(?:\.\d+)?)\s*(?:jt|juta)\b", text.lower().replace(",", "."))
    if m_jt:
        return int(float(m_jt.group(1)) * 1_000_000)
    m_rb = re.search(r"(\d+)\s*(?:rb|k|ribu)\b", cleaned)
    if m_rb:
        return int(m_rb.group(1)) * 1_000
    m_num = re.search(r"\b(\d{5,9})\b", cleaned)
    if m_num:
        return int(m_num.group(1))
    return None


def _build_seller_bot_reply(
    bot_user: User,
    listing: Listing,
    buyer_text: str,
    offer_amount: int | None,
    *,
    allow_offer_mutation: bool = True,
) -> tuple[str, int | None, str | None]:
    low = buyer_text.lower()
    detected_offer = offer_amount if offer_amount is not None else _extract_offer_from_text(buyer_text)
    price = int(listing.price or 0)
    net_price = int(listing.net_price or int(price * 0.9))

    if detected_offer is not None:
        if detected_offer >= net_price:
            reply = (
                f"Halo kak! Tawaran {_format_idr(detected_offer)} untuk {listing.title} masuk banget. "
                f"Saya setuju ya, silakan lanjut checkout atau jadwalkan ketemuan lewat SECOND®!"
            )
            if allow_offer_mutation:
                return reply, detected_offer, "ACCEPTED"
            return reply, None, None
        mid = max(detected_offer + 50_000, (detected_offer + net_price) // 2)
        mid = min(price, mid)
        reply = (
            f"Waduh di {_format_idr(detected_offer)} belum bisa kak soalnya kondisi {listing.condition_grade.lower()}. "
            f"Gimana kalau ketemu di {_format_idr(mid)}? Kalau cocok langsung saya lepas hari ini."
        )
        if allow_offer_mutation:
            return reply, mid, "COUNTERED"
        return reply, None, None

    if any(k in low for k in ("kondisi", "minus", "lecet", "fungsi", "ori", "asli", "jamur", "box", "kotak")):
        notes = listing.condition_notes or "Semua fungsi normal dan terawat."
        return (
            f"Untuk {listing.title} kondisinya {listing.condition_grade}. Catatan detail: {notes} "
            f"Foto di iklan itu foto asli unitnya ya kak.",
            None,
            None,
        )

    if any(k in low for k in ("cod", "ketemuan", "lokasi", "dimana", "di mana", "daerah", "kirim", "ongkir", "kurir")):
        return (
            f"Lokasi barang di {listing.city} kak. Bisa ketemuan COD (jadwal di fitur Ketemuan) atau kirim pakai kurir "
            f"J&T / SiCepat / JNE / AnterAja lewat checkout SECOND®.",
            None,
            None,
        )

    if any(k in low for k in ("deal", "sepakat", "ambil", "jadi", "oke", "ok", "gas", "checkout")):
        return (
            f"Siap kak! Untuk {listing.title} bisa langsung klik Checkout atau tombol Sepakati harga di atas ya, "
            f"nanti saya langsung proses kirim dari {listing.city}.",
            None,
            None,
        )

    if any(k in low for k in ("net", "pas", "kurang", "nego", "harga")):
        return (
            f"Harga tayang {_format_idr(price)}, kalau serius minat saya bisa kasih harga net di {_format_idr(net_price)} kak. "
            f"Kabari aja kalau cocok ya!",
            None,
            None,
        )

    return (
        f"Halo kak, {listing.title} masih ready di {listing.city} ya! Kondisi {listing.condition_grade}. "
        f"Silakan tanya detail atau ajukan penawaran harga di chat ini.",
        None,
        None,
    )


def _build_buyer_bot_reply(
    bot_user: User,
    listing: Listing,
    seller_text: str,
    offer_amount: int | None,
) -> tuple[str, int | None, str | None]:
    low = seller_text.lower()
    price = int(listing.price or 0)
    target_offer = max(10_000, int(price * 0.9))

    if offer_amount is not None:
        if offer_amount <= price:
            return (
                f"Oke deal di {_format_idr(offer_amount)} ya kak! Saya lanjutkan pembayarannya lewat checkout SECOND®.",
                offer_amount,
                "ACCEPTED",
            )
        return (
            f"Siap kak, boleh turun sedikit lagi ke {_format_idr(target_offer)}? Kalau oke langsung saya checkout.",
            target_offer,
            "PENDING",
        )

    if any(k in low for k in ("deal", "sepakat", "setuju", "oke", "boleh", "silakan", "gas")):
        return (
            f"Mantap kak, makasih banyak! Saya segera lanjutkan pembayaran untuk {listing.title} lewat checkout SECOND® ya.",
            None,
            None,
        )

    if any(k in low for k in ("cod", "ketemuan", "kirim", "kurir")):
        return (
            f"Siap kak, nanti kita pakai kurir atau ketemuan di area {listing.city} lewat alur transaksi SECOND® biar aman ya.",
            None,
            None,
        )

    return (
        f"Terima kasih infonya kak! Kalau {listing.title} masih ready, boleh nego di {_format_idr(target_offer)}?",
        target_offer,
        "PENDING",
    )


def maybe_append_bot_reply(
    db: Session,
    conv: Conversation,
    listing: Listing,
    human_user: User,
    human_text: str,
    offer_amount: int | None,
    *,
    allow_offer_mutation: bool = True,
) -> dict[str, Any] | None:
    """Append an immediate contextual bot response when the counterparty is a SECOND bot persona."""
    if is_bot_user(human_user.id):
        return None

    other_id = conv.seller_id if human_user.id == conv.buyer_id else conv.buyer_id
    if not is_bot_user(other_id):
        return None

    bot_user = db.get(User, other_id)
    if bot_user is None or bot_user.status != "ACTIVE":
        return None

    bot_role = "seller" if other_id == conv.seller_id else "buyer"
    if bot_role == "seller":
        reply_text, new_offer, new_state = _build_seller_bot_reply(
            bot_user,
            listing,
            human_text,
            offer_amount,
            allow_offer_mutation=allow_offer_mutation,
        )
    else:
        reply_text, new_offer, new_state = _build_buyer_bot_reply(
            bot_user,
            listing,
            human_text,
            offer_amount,
        )

    now = utcnow()
    msg_entry = {
        "id": new_id("msg"),
        "sender": bot_role,
        "sender_user_id": bot_user.id,
        "text": reply_text,
        "offerAmount": new_offer,
        "offerState": new_state,
        "isNetPrice": False,
        "time": now.strftime("%H:%M"),
        "created_at": now.isoformat() + "Z",
    }
    messages = list(conv.messages_json or [])
    messages.append(msg_entry)
    conv.messages_json = messages
    conv.last_message_at = now
    if bot_role == "seller":
        conv.buyer_unread_count += 1
    else:
        conv.seller_unread_count += 1

    if allow_offer_mutation and new_offer is not None and new_state is not None:
        conv.latest_offer_amount = new_offer
        conv.latest_offer_status = new_state
        conv.latest_offer_by_user_id = bot_user.id
        conv.offer_listing_version = listing.version

    record_event(
        db,
        actor_id=bot_user.id,
        actor_role=bot_user.role,
        action="BOT_CONVERSATION_REPLY",
        entity_type="chat_nego",
        entity_id=conv.id,
        detail=f"{bot_user.full_name} membalas chat di {listing.title}",
        channel=f"user:{human_user.id}",
    )
    return msg_entry


def ensure_buyer_bot_engagement_for_seller(db: Session, seller_id: str) -> None:
    """When a human seller has ACTIVE listings with no buyer bot inquiry yet, a buyer bot initiates a friendly inquiry."""
    if is_bot_user(seller_id):
        return

    active_listings = (
        db.execute(
            select(Listing).where(
                Listing.seller_id == seller_id,
                Listing.status == "ACTIVE",
            )
        )
        .scalars()
        .all()
    )
    if not active_listings:
        return

    bot_buyer = db.execute(
        select(User).where(User.id == "usr-nadia", User.status == "ACTIVE")
    ).scalar_one_or_none()
    if bot_buyer is None:
        bot_buyer = db.execute(
            select(User).where(User.id.in_(list(BOT_USER_IDS)), User.status == "ACTIVE")
        ).scalar_one_or_none()
    if bot_buyer is None:
        return

    created_any = False
    for listing in active_listings[:2]:
        existing = db.execute(
            select(Conversation).where(
                Conversation.listing_id == listing.id,
                Conversation.buyer_id == bot_buyer.id,
                Conversation.seller_id == seller_id,
            )
        ).scalar_one_or_none()
        if existing is not None:
            continue

        offer_amt = max(10_000, int(int(listing.price or 100_000) * 0.9))
        now = utcnow()
        conv = Conversation(
            id=new_id("neg"),
            listing_id=listing.id,
            buyer_id=bot_buyer.id,
            seller_id=seller_id,
            latest_offer_amount=offer_amt,
            latest_offer_status="PENDING",
            latest_offer_by_user_id=bot_buyer.id,
            offer_listing_version=listing.version,
            last_message_at=now,
            seller_unread_count=1,
            messages_json=[
                {
                    "id": new_id("msg"),
                    "sender": "system",
                    "sender_user_id": None,
                    "text": "Setelah sepakat, lanjutkan pembayaran lewat checkout SECOND. Saldo penjual bertambah setelah pembayaran terkonfirmasi.",
                    "offerAmount": None,
                    "offerState": None,
                    "isNetPrice": False,
                    "time": now.strftime("%H:%M"),
                    "created_at": now.isoformat() + "Z",
                },
                {
                    "id": new_id("msg"),
                    "sender": "buyer",
                    "sender_user_id": bot_buyer.id,
                    "text": f"Halo kak! {listing.title}-nya masih ready? Boleh saya tawar {_format_idr(offer_amt)}? Kalau cocok saya lanjut checkout SECOND.",
                    "offerAmount": offer_amt,
                    "offerState": "PENDING",
                    "isNetPrice": False,
                    "time": now.strftime("%H:%M"),
                    "created_at": now.isoformat() + "Z",
                },
            ],
        )
        db.add(conv)
        listing.offers_count += 1
        db.flush()
        record_event(
            db,
            actor_id=bot_buyer.id,
            actor_role=bot_buyer.role,
            action="CONVERSATION_MESSAGE",
            entity_type="chat_nego",
            entity_id=conv.id,
            detail=f"{bot_buyer.full_name} menanyakan {listing.title}",
            channel=f"user:{seller_id}",
        )
        created_any = True

    if created_any:
        db.commit()
