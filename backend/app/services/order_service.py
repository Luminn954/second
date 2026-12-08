from __future__ import annotations

import hashlib
import json
import secrets
from collections import defaultdict
from datetime import timedelta
from typing import Any

from sqlalchemy import desc, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.core.security import utcnow
from app.db.base import new_id
from app.db.models import CartItem, Conversation, Listing, Order, User, WalletTransaction
from app.schemas.commerce import (
    CartAddRequest,
    CartUpdateRequest,
    CheckoutRequest,
    ConfirmOrderRequest,
    DeliverOrderRequest,
    ShipOrderRequest,
)
from app.services.catalog_service import serialize_listing
from app.services.outbox_service import record_event
from app.services.settings_service import get_courier_rate, get_fee_config


def _payload_hash(payload: dict[str, Any]) -> str:
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    ).hexdigest()


def list_cart(db: Session, user_id: str) -> list[dict[str, Any]]:
    rows = db.execute(
        select(CartItem, Listing)
        .join(Listing, CartItem.listing_id == Listing.id)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(CartItem.user_id == user_id)
        .order_by(desc(CartItem.created_at))
    ).all()
    result = []
    for cart_item, listing in rows:
        data = serialize_listing(listing)
        data["cart_item_id"] = cart_item.id
        data["selected"] = cart_item.selected
        data["note"] = cart_item.note
        result.append(data)
    return result


def add_to_cart(db: Session, user: User, req: CartAddRequest) -> dict[str, Any]:
    listing = db.get(Listing, req.listing_id)
    if listing is None or listing.status != "ACTIVE" or listing.stock_qty < 1:
        raise ConflictError("Barang tidak tersedia atau sudah terjual.", code="LISTING_UNAVAILABLE")
    if listing.seller_id == user.id:
        raise ValidationAppError("Tidak dapat menambahkan barang sendiri ke keranjang.", code="SELF_BUY_FORBIDDEN")

    existing = db.execute(
        select(CartItem).where(CartItem.user_id == user.id, CartItem.listing_id == listing.id)
    ).scalar_one_or_none()
    if existing:
        existing.selected = req.selected
        existing.note = req.note
    else:
        db.add(
            CartItem(
                id=new_id("crt"),
                user_id=user.id,
                listing_id=listing.id,
                selected=req.selected,
                note=req.note,
            )
        )
    db.commit()
    return {"items": list_cart(db, user.id)}


def update_cart_item(db: Session, user_id: str, listing_id: str, req: CartUpdateRequest) -> dict[str, Any]:
    item = db.execute(
        select(CartItem).where(CartItem.user_id == user_id, CartItem.listing_id == listing_id)
    ).scalar_one_or_none()
    if item is None:
        raise NotFoundError("Item keranjang tidak ditemukan.", code="CART_ITEM_NOT_FOUND")
    if req.selected is not None:
        item.selected = req.selected
    if req.note is not None:
        item.note = req.note
    db.commit()
    return {"items": list_cart(db, user_id)}


def remove_from_cart(db: Session, user_id: str, listing_id: str) -> dict[str, Any]:
    item = db.execute(
        select(CartItem).where(CartItem.user_id == user_id, CartItem.listing_id == listing_id)
    ).scalar_one_or_none()
    if item:
        db.delete(item)
        db.commit()
    return {"items": list_cart(db, user_id)}


def _build_journey_steps(order: Order) -> list[dict[str, str]]:
    stage = order.stage
    if order.fulfillment_method == "MEETUP":
        done_all = stage == "COMPLETED"
        return [
            {"label": "Deal & Escrow", "hint": "Dana ditahan", "status": "done"},
            {"label": "Penjual Siapkan", "hint": "Unit disiapkan", "status": "done"},
            {
                "label": "Ketemuan COD",
                "hint": order.meetup_location or "Serah terima",
                "status": "done" if done_all else "current",
            },
            {
                "label": "Sampai Pembeli",
                "hint": "Diterima · Cair" if done_all else "Konfirmasi selesai",
                "status": "done" if done_all else "pending",
            },
        ]
    courier_label = order.courier_name or "Kurir"
    awb = order.tracking_number
    return [
        {
            "label": "Escrow Dibayar",
            "hint": "Menunggu pembayaran" if stage == "WAITING_PAYMENT" else "Dana dikunci",
            "status": "current" if stage == "WAITING_PAYMENT" else "done",
        },
        {
            "label": "Penjual Kirim",
            "hint": f"Serah ke {courier_label}" if stage == "PAID_IN_ESCROW" else f"{courier_label} menjemput",
            "status": "pending" if stage == "WAITING_PAYMENT" else "current" if stage == "PAID_IN_ESCROW" else "done",
        },
        {
            "label": "Kurir Antar",
            "hint": "Menunggu pengiriman"
            if stage in ("WAITING_PAYMENT", "PAID_IN_ESCROW")
            else (awb or "Sedang diantar")
            if stage == "SHIPPED"
            else (awb or "Sampai kota tujuan"),
            "status": "pending"
            if stage in ("WAITING_PAYMENT", "PAID_IN_ESCROW")
            else "current"
            if stage == "SHIPPED"
            else "done",
        },
        {
            "label": "Sampai Pembeli",
            "hint": "Diterima · Dana cair"
            if stage == "COMPLETED"
            else "Komplain diproses CS"
            if stage == "DISPUTED"
            else "Klik Terima Barang"
            if stage == "DELIVERED"
            else "Menunggu tiba",
            "status": "done"
            if stage == "COMPLETED"
            else "current"
            if stage in ("DELIVERED", "DISPUTED")
            else "pending",
        },
    ]


def serialize_order(db: Session, order: Order, viewer_user_id: str | None = None) -> dict[str, Any]:
    buyer = db.get(User, order.buyer_id)
    seller = db.get(User, order.seller_id)
    items = list(order.items_json or [])
    first_item = items[0] if items else {}
    role = "seller" if viewer_user_id == order.seller_id else "buyer"
    return {
        "id": order.id,
        "code": order.order_code,
        "payment_reference": order.payment_reference,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "role": role,
        "buyer_id": order.buyer_id,
        "buyerUsername": buyer.username if buyer else "",
        "buyerName": buyer.full_name if buyer else "",
        "seller_id": order.seller_id,
        "sellerUsername": seller.username if seller else "",
        "sellerName": seller.full_name if seller else "",
        "counterparty": buyer.full_name if role == "seller" and buyer else (seller.full_name if seller else ""),
        "itemTitle": first_item.get("title", ""),
        "itemImage": first_item.get("image", ""),
        "city": seller.city if seller else "",
        "fulfillmentMethod": order.fulfillment_method.lower(),
        "fulfillment_method": order.fulfillment_method,
        "meetupLocation": order.meetup_location,
        "amount": order.subtotal_amount,
        "subtotal_amount": order.subtotal_amount,
        "shippingFee": order.shipping_fee,
        "taxFee": order.delivery_tax_fee,
        "platformFee": order.platform_fee,
        "total_amount": order.total_amount,
        "fee_config_snapshot": order.fee_config_snapshot_json,
        "courier": order.courier_name or ("Ketemuan (COD)" if order.fulfillment_method == "MEETUP" else ""),
        "courier_code": order.courier_code,
        "awb": order.tracking_number or ("MENUNGGU PICKUP" if order.fulfillment_method == "DELIVERY" else (order.meetup_location or "COD")),
        "stage": order.stage,
        "escrowStatus": order.escrow_status,
        "ship_sla_due_at": order.ship_sla_due_at.isoformat() + "Z" if order.ship_sla_due_at else None,
        "delivered_at": order.delivered_at.isoformat() + "Z" if order.delivered_at else None,
        "auto_complete_at": order.auto_complete_at.isoformat() + "Z" if order.auto_complete_at else None,
        "completed_at": order.completed_at.isoformat() + "Z" if order.completed_at else None,
        "version": order.version,
        "items": items,
        "journey_steps": _build_journey_steps(order),
        "permissions": {
            "can_ship": role == "seller" and order.fulfillment_method == "DELIVERY" and order.stage == "PAID_IN_ESCROW",
            "can_deliver": role == "seller" and order.fulfillment_method == "DELIVERY" and order.stage == "SHIPPED",
            "can_confirm": role == "buyer" and order.stage == "DELIVERED" and order.escrow_status == "HELD",
            "can_dispute": role == "buyer" and order.stage == "DELIVERED" and order.escrow_status == "HELD",
        },
        "updated_at": order.updated_at.isoformat() + "Z",
        "created_at": order.created_at.isoformat() + "Z",
    }


def settle_orders_paid(
    db: Session,
    *,
    orders: list[Order],
    buyer: User,
    debit_buyer_wallet: bool,
) -> None:
    now = utcnow()
    for order in orders:
        is_meetup = order.fulfillment_method == "MEETUP"
        order.payment_status = "PAID"
        order.escrow_status = "HELD"
        if is_meetup:
            order.stage = "DELIVERED"
            order.delivered_at = now
            order.auto_complete_at = now + timedelta(hours=48)
        else:
            order.stage = "PAID_IN_ESCROW"
            order.ship_sla_due_at = now + timedelta(hours=48)
        order.version += 1

        # Mark listings SOLD + purge from carts + expire open offers
        for item in order.items_json:
            listing = db.execute(
                select(Listing).where(Listing.id == item["listing_id"]).with_for_update()
            ).scalar_one()
            listing.stock_qty = max(0, listing.stock_qty - int(item.get("quantity", 1)))
            listing.status = "SOLD" if listing.stock_qty == 0 else "ACTIVE"
            listing.reserved_until = None
            listing.reserved_by_user_id = None
            listing.version += 1
            for ci in db.execute(select(CartItem).where(CartItem.listing_id == listing.id)).scalars():
                db.delete(ci)
            for conv in db.execute(
                select(Conversation).where(
                    Conversation.listing_id == listing.id,
                    Conversation.latest_offer_status.in_(["PENDING", "COUNTERED"]),
                )
            ).scalars():
                conv.latest_offer_status = "EXPIRED_ITEM_SOLD"

        if debit_buyer_wallet:
            buyer.wallet_balance -= order.total_amount
            db.add(
                WalletTransaction(
                    id=new_id("wtx"),
                    user_id=buyer.id,
                    order_id=order.id,
                    order_code=order.order_code,
                    tx_type="ESCROW_HOLD",
                    amount=-order.total_amount,
                    status="HELD",
                    description=f"Pembayaran Escrow Saldo — {order.order_code}",
                )
            )

        seller_row = db.execute(
            select(User).where(User.id == order.seller_id).with_for_update()
        ).scalar_one()
        seller_row.held_balance += order.subtotal_amount
        db.add(
            WalletTransaction(
                id=new_id("wtx"),
                user_id=order.seller_id,
                order_id=order.id,
                order_code=order.order_code,
                tx_type="ESCROW_HOLD",
                amount=order.subtotal_amount,
                status="HELD",
                description=f"Dana Masuk Escrow — {order.order_code}",
            )
        )
        record_event(
            db,
            actor_id=buyer.id,
            actor_role="USER",
            action="ORDER_PAID_IN_ESCROW",
            entity_type="order",
            entity_id=order.id,
            detail=f"Pesanan {order.order_code} dibayar; dana Rp {order.subtotal_amount:,} terkunci di Escrow.",
            channel=f"user:{order.seller_id}",
        )


def checkout_orders(
    db: Session,
    buyer: User,
    req: CheckoutRequest,
    *,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    if buyer.status != "ACTIVE":
        raise ForbiddenError("Akun Anda tidak diizinkan bertransaksi.", code="ACCOUNT_RESTRICTED")

    req_hash = _payload_hash(req.model_dump())

    # Lock buyer row first so concurrent retries with the same Idempotency-Key serialize atomically
    buyer_locked = db.execute(select(User).where(User.id == buyer.id).with_for_update()).scalar_one()

    if idempotency_key:
        existing_orders = (
            db.execute(
                select(Order)
                .where(Order.buyer_id == buyer.id, Order.idempotency_key == idempotency_key)
                .order_by(Order.created_at.asc())
                .with_for_update()
            )
            .scalars()
            .all()
        )
        if existing_orders:
            if existing_orders[0].idempotency_hash != req_hash:
                raise ConflictError(
                    "Idempotency-Key yang sama digunakan ulang dengan payload berbeda.",
                    code="IDEMPOTENCY_PAYLOAD_MISMATCH",
                )
            total_amt = sum(o.total_amount for o in existing_orders)
            return {
                "payment": {
                    "provider_reference": existing_orders[0].payment_reference,
                    "payment_method": existing_orders[0].payment_method,
                    "total_amount": total_amt,
                    "status": existing_orders[0].payment_status,
                },
                "orders": [serialize_order(db, o, buyer.id) for o in existing_orders],
                "wallet_balance": buyer_locked.wallet_balance,
            }

    fulfillment = req.fulfillment_method.upper()
    payment_method = req.payment_method.lower()

    requested_items: list[tuple[str, str | None, str | None]] = []
    if req.items:
        for it in req.items:
            requested_items.append((it.listing_id, it.offer_id, it.note))
    else:
        for cr in db.execute(
            select(CartItem).where(CartItem.user_id == buyer.id, CartItem.selected.is_(True))
        ).scalars():
            requested_items.append((cr.listing_id, None, cr.note))

    if not requested_items:
        raise ValidationAppError("Pilih minimal 1 barang untuk checkout.", code="EMPTY_CHECKOUT")

    dedup_ids = sorted({item[0] for item in requested_items})
    if len(dedup_ids) != len(requested_items):
        raise ValidationAppError("Duplikat listing dalam satu checkout tidak diizinkan.", code="DUPLICATE_LISTING")

    locked_listings: dict[str, Listing] = {}
    for lid in dedup_ids:
        listing = db.execute(
            select(Listing)
            .options(joinedload(Listing.category))
            .where(Listing.id == lid)
            .with_for_update()
        ).scalar_one_or_none()
        if listing is None:
            raise NotFoundError(f"Listing {lid} tidak ditemukan.", code="LISTING_NOT_FOUND")
        if listing.status != "ACTIVE" or listing.stock_qty < 1:
            raise ConflictError(
                f"Barang '{listing.title}' sudah terjual atau sedang dikunci pembeli lain.",
                code="ITEM_NOT_AVAILABLE",
            )
        if listing.seller_id == buyer.id:
            raise ValidationAppError(
                f"Anda tidak dapat membeli barang milik sendiri ('{listing.title}').",
                code="SELF_BUY_FORBIDDEN",
            )
        locked_listings[lid] = listing

    fees = get_fee_config(db)
    fee_cadence = fees["fee_cadence"]
    is_meetup = fulfillment == "MEETUP"
    courier_rate = None if is_meetup else get_courier_rate(db, req.courier_code or "J&T")

    shipping_unit = 0 if is_meetup else int(courier_rate["flat_fee"])  # type: ignore[index]
    tax_unit = 0 if is_meetup else int(fees["delivery_tax_fee"])
    platform_unit = int(fees["transaction_fee"])

    now = utcnow()
    grouped: dict[str, list[tuple[Listing, int, str | None, str | None]]] = defaultdict(list)
    for lid, offer_id, note in requested_items:
        listing = locked_listings[lid]
        agreed_price = listing.price
        valid_offer_id: str | None = None
        if offer_id:
            conv = db.execute(
                select(Conversation).where(Conversation.id == offer_id).with_for_update()
            ).scalar_one_or_none()
            if conv is None or conv.buyer_id != buyer.id or conv.listing_id != listing.id:
                raise ForbiddenError("Offer tidak valid untuk pembeli atau barang ini.", code="INVALID_OFFER")
            if conv.latest_offer_status != "ACCEPTED" or conv.latest_offer_amount is None:
                raise ConflictError(f"Offer belum disetujui (status: {conv.latest_offer_status}).", code="OFFER_NOT_ACCEPTED")
            if conv.offer_expires_at and conv.offer_expires_at < now:
                raise ConflictError("Masa berlaku kesepakatan nego sudah habis.", code="OFFER_EXPIRED")
            if conv.offer_listing_version is not None and conv.offer_listing_version != listing.version:
                raise ConflictError("Listing telah berubah setelah nego disetujui.", code="OFFER_INVALIDATED")
            agreed_price = conv.latest_offer_amount
            valid_offer_id = conv.id
        grouped[listing.seller_id].append((listing, agreed_price, valid_offer_id, note))

    seller_totals: dict[str, dict[str, int]] = {}
    grand_total = 0
    for seller_id, entries in grouped.items():
        mult = len(entries) if fee_cadence == "PER_ITEM" else 1
        subtotal = sum(e[1] for e in entries)
        ship_tot = mult * shipping_unit
        tax_tot = mult * tax_unit
        plat_tot = mult * platform_unit
        order_tot = subtotal + ship_tot + tax_tot + plat_tot
        seller_totals[seller_id] = {
            "subtotal": subtotal,
            "shipping": ship_tot,
            "tax": tax_tot,
            "platform": plat_tot,
            "total": order_tot,
        }
        grand_total += order_tot

    if payment_method == "saldo" and buyer_locked.wallet_balance < grand_total:
        raise ValidationAppError(
            f"Saldo dompet (Rp {buyer_locked.wallet_balance:,}) tidak cukup untuk total Rp {grand_total:,}.",
            code="INSUFFICIENT_WALLET_BALANCE",
        )

    payment_ref = f"PG-{secrets.token_hex(6).upper()}"
    meetup_place = (
        (req.meetup_location or f"Area {buyer.city} · Jadwal disepakati").strip()
        if is_meetup
        else None
    )

    created_orders: list[Order] = []
    for seller_id, entries in grouped.items():
        t = seller_totals[seller_id]
        order_code = f"SCD-{now.year}-{secrets.randbelow(900000) + 100000}"
        items_snapshot = []
        for listing, agreed_price, offer_id, note in entries:
            photos = list(listing.photos_json or [])
            items_snapshot.append(
                {
                    "listing_id": listing.id,
                    "offer_id": offer_id,
                    "title": listing.title,
                    "category": listing.category.name if listing.category else "",
                    "condition": listing.condition_grade,
                    "image": photos[0]["url"] if photos else "",
                    "unit_price": listing.price,
                    "agreed_price": agreed_price,
                    "quantity": 1,
                    "note": note,
                }
            )
            listing.status = "RESERVED"
            listing.reserved_until = now + timedelta(minutes=30)
            listing.reserved_by_user_id = buyer.id
            listing.version += 1

        order = Order(
            id=new_id("ord"),
            order_code=order_code,
            payment_reference=payment_ref,
            payment_method=payment_method,
            payment_status="PENDING",
            buyer_id=buyer.id,
            seller_id=seller_id,
            fulfillment_method=fulfillment,
            meetup_location=meetup_place,
            courier_code="MEETUP" if is_meetup else courier_rate["code"],  # type: ignore[index]
            courier_name="Ketemuan (COD)" if is_meetup else courier_rate["display_name"],  # type: ignore[index]
            tracking_number=None,
            items_json=items_snapshot,
            tracking_events_json=[
                {
                    "at": now.isoformat() + "Z",
                    "status": "CREATED",
                    "description": f"Pesanan {order_code} dibuat ({fulfillment}).",
                }
            ],
            fee_config_snapshot_json={
                "fee_cadence": fee_cadence,
                "transaction_fee_unit": platform_unit,
                "delivery_tax_unit": tax_unit,
                "shipping_fee_unit": shipping_unit,
                "courier_code": None if is_meetup else courier_rate["code"],  # type: ignore[index]
            },
            subtotal_amount=t["subtotal"],
            shipping_fee=t["shipping"],
            delivery_tax_fee=t["tax"],
            platform_fee=t["platform"],
            total_amount=t["total"],
            stage="WAITING_PAYMENT",
            escrow_status="PENDING",
            idempotency_key=idempotency_key,
            idempotency_hash=req_hash if idempotency_key else None,
            version=1,
        )
        db.add(order)
        created_orders.append(order)

    db.flush()

    settings = get_settings()
    if payment_method == "saldo":
        settle_orders_paid(db, orders=created_orders, buyer=buyer_locked, debit_buyer_wallet=True)
    elif settings.mock_payment_auto_settle and settings.app_env.lower() != "production":
        settle_orders_paid(db, orders=created_orders, buyer=buyer_locked, debit_buyer_wallet=False)

    db.commit()
    return {
        "payment": {
            "provider_reference": payment_ref,
            "payment_method": payment_method,
            "total_amount": grand_total,
            "status": created_orders[0].payment_status,
        },
        "orders": [serialize_order(db, o, buyer.id) for o in created_orders],
        "wallet_balance": buyer_locked.wallet_balance,
    }


def list_user_orders(db: Session, user_id: str, *, role_filter: str | None = None) -> list[dict[str, Any]]:
    stmt = select(Order).order_by(desc(Order.created_at))
    if role_filter == "buyer":
        stmt = stmt.where(Order.buyer_id == user_id)
    elif role_filter == "seller":
        stmt = stmt.where(Order.seller_id == user_id)
    else:
        stmt = stmt.where(or_(Order.buyer_id == user_id, Order.seller_id == user_id))
    return [serialize_order(db, o, user_id) for o in db.execute(stmt).scalars().all()]


def _get_order_for_participant(db: Session, order_id: str, user_id: str, *, for_update: bool = False) -> Order:
    stmt = select(Order).where(Order.id == order_id)
    if for_update:
        stmt = stmt.with_for_update()
    order = db.execute(stmt).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Pesanan tidak ditemukan.", code="ORDER_NOT_FOUND")
    if user_id not in (order.buyer_id, order.seller_id):
        raise ForbiddenError("Anda tidak berwenang mengakses pesanan ini.", code="ORDER_FORBIDDEN")
    return order


def get_order_detail(db: Session, user_id: str, order_id: str) -> dict[str, Any]:
    return serialize_order(db, _get_order_for_participant(db, order_id, user_id), user_id)


def get_order_timeline(db: Session, user_id: str, order_id: str) -> dict[str, Any]:
    order = _get_order_for_participant(db, order_id, user_id)
    serialized = serialize_order(db, order, user_id)
    return {
        "order_id": order.id,
        "order_code": order.order_code,
        "viewer_role": serialized["role"],
        "fulfillment_method": order.fulfillment_method,
        "stage": order.stage,
        "escrow_status": order.escrow_status,
        "courier": serialized["courier"],
        "awb": serialized["awb"],
        "journey_steps": serialized["journey_steps"],
        "tracking_events": order.tracking_events_json or [],
        "permissions": serialized["permissions"],
    }


def ship_order_by_seller(db: Session, seller: User, order_id: str, req: ShipOrderRequest) -> dict[str, Any]:
    """SELLER-ONLY: PAID_IN_ESCROW -> SHIPPED with anti-duplicate AWB."""
    order = _get_order_for_participant(db, order_id, seller.id, for_update=True)
    if order.seller_id != seller.id:
        raise ForbiddenError(
            "Hanya penjual yang dapat mengubah status pesanan menjadi dikirim (SHIPPED).",
            code="SELLER_ONLY_ACTION",
        )
    if order.fulfillment_method == "MEETUP":
        raise ValidationAppError("Pesanan Ketemuan (COD) tidak memakai resi pengiriman.", code="MEETUP_NO_SHIP")
    if order.stage != "PAID_IN_ESCROW":
        raise ConflictError(f"Pesanan berstatus {order.stage} tidak dapat dikirim ulang.", code="INVALID_ORDER_STAGE")

    rate = get_courier_rate(db, req.courier_code or order.courier_code or "JNT")
    tracking_no = (
        req.tracking_number.strip().upper()
        if req.tracking_number
        else f"{rate['awb_prefix']}-{secrets.randbelow(9000000000) + 1000000000}"
    )

    dup = db.execute(
        select(Order).where(
            Order.courier_code == rate["code"],
            Order.tracking_number == tracking_no,
            Order.id != order.id,
        )
    ).scalar_one_or_none()
    if dup is not None:
        raise ConflictError(
            f"Nomor resi {tracking_no} untuk kurir {rate['display_name']} sudah digunakan di pesanan lain.",
            code="DUPLICATE_TRACKING_NUMBER",
        )

    now = utcnow()
    order.courier_code = rate["code"]
    order.courier_name = rate["display_name"]
    order.tracking_number = tracking_no
    order.stage = "SHIPPED"
    order.version += 1
    events = list(order.tracking_events_json or [])
    events.append(
        {
            "at": now.isoformat() + "Z",
            "status": "SHIPPED",
            "description": req.note or f"Penjual menyerahkan paket ke {rate['display_name']} ({tracking_no}).",
        }
    )
    order.tracking_events_json = events

    record_event(
        db,
        actor_id=seller.id,
        actor_role="USER",
        action="ORDER_SHIPPED",
        entity_type="order",
        entity_id=order.id,
        detail=f"Paket {order.order_code} dikirim via {rate['display_name']} ({tracking_no}).",
        channel=f"user:{order.buyer_id}",
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Nomor resi sudah digunakan pesanan lain.", code="DUPLICATE_TRACKING_NUMBER") from exc
    return get_order_detail(db, seller.id, order.id)


def deliver_order_by_seller(db: Session, seller: User, order_id: str, req: DeliverOrderRequest) -> dict[str, Any]:
    """SELLER-ONLY: SHIPPED -> DELIVERED + starts H+2 server-time auto-complete."""
    order = _get_order_for_participant(db, order_id, seller.id, for_update=True)
    if order.seller_id != seller.id:
        raise ForbiddenError(
            "Hanya penjual yang dapat menandai paket sudah tiba (DELIVERED).",
            code="SELLER_ONLY_ACTION",
        )
    if order.stage != "SHIPPED":
        raise ConflictError(f"Pesanan berstatus {order.stage}; harus SHIPPED sebelum DELIVERED.", code="INVALID_ORDER_STAGE")

    now = utcnow()
    order.stage = "DELIVERED"
    order.delivered_at = now
    order.auto_complete_at = now + timedelta(hours=48)
    order.version += 1
    events = list(order.tracking_events_json or [])
    events.append(
        {
            "at": now.isoformat() + "Z",
            "status": "DELIVERED",
            "description": req.note or "Paket tiba di alamat pembeli.",
        }
    )
    order.tracking_events_json = events
    record_event(
        db,
        actor_id=seller.id,
        actor_role="USER",
        action="ORDER_DELIVERED",
        entity_type="order",
        entity_id=order.id,
        detail=f"Paket {order.order_code} tiba di pembeli.",
        channel=f"user:{order.buyer_id}",
    )
    db.commit()
    return get_order_detail(db, seller.id, order.id)


def release_escrow_to_seller(db: Session, order: Order, *, reason: str) -> None:
    """Credits ONLY seller wallet and marks order COMPLETED."""
    if order.escrow_status == "RELEASED":
        return
    now = utcnow()
    order.stage = "COMPLETED"
    order.escrow_status = "RELEASED"
    order.completed_at = now
    order.version += 1

    seller_row = db.execute(select(User).where(User.id == order.seller_id).with_for_update()).scalar_one()
    seller_row.wallet_balance += order.subtotal_amount
    seller_row.held_balance = max(0, seller_row.held_balance - order.subtotal_amount)

    db.add(
        WalletTransaction(
            id=new_id("wtx"),
            user_id=order.seller_id,
            order_id=order.id,
            order_code=order.order_code,
            tx_type="ESCROW_RELEASE",
            amount=order.subtotal_amount,
            status="SETTLED",
            description=reason,
        )
    )
    record_event(
        db,
        actor_id=order.buyer_id,
        actor_role="USER",
        action="ORDER_COMPLETED",
        entity_type="order",
        entity_id=order.id,
        detail=f"Escrow {order.order_code} Rp {order.subtotal_amount:,} cair ke saldo penjual.",
        channel=f"user:{order.seller_id}",
    )


def confirm_order_by_buyer(db: Session, buyer: User, order_id: str, req: ConfirmOrderRequest) -> dict[str, Any]:
    """BUYER-ONLY: DELIVERED -> COMPLETED and credits ONLY seller wallet."""
    order = _get_order_for_participant(db, order_id, buyer.id, for_update=True)
    if order.buyer_id != buyer.id:
        raise ForbiddenError(
            "Hanya pembeli yang dapat mengonfirmasi penerimaan barang.",
            code="BUYER_ONLY_ACTION",
        )
    if order.stage != "DELIVERED" or order.escrow_status != "HELD":
        raise ConflictError(
            f"Pesanan berstatus {order.stage} (escrow: {order.escrow_status}) tidak dapat dikonfirmasi selesai.",
            code="INVALID_ORDER_STAGE",
        )
    release_escrow_to_seller(db, order, reason=req.note or f"Konfirmasi penerimaan pembeli — {order.order_code}")
    db.commit()
    return get_order_detail(db, buyer.id, order.id)
