from __future__ import annotations

import hashlib
import json
import secrets
from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.core.security import utcnow
from app.db.base import new_id
from app.db.models import CartItem, Conversation, Listing, User, WalletTransaction
from app.schemas.commerce import (
    CartAddRequest,
    CartUpdateRequest,
    CheckoutRequest,
    ConfirmOrderRequest,
    DeliverOrderRequest,
    ShipOrderRequest,
)
from app.services.catalog_service import serialize_listing, seller_can_sell
from app.services.outbox_service import record_event
from app.services.settings_service import get_courier_rate, get_fee_config

ORDER_TX_TYPE = "ORDER_RECORD"


def _dt_to_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.isoformat() + "Z"


def _iso_to_dt(val: str | None) -> datetime | None:
    if not val:
        return None
    try:
        return datetime.fromisoformat(val.rstrip("Z"))
    except ValueError:
        return None


class OrderRecord:
    """Thin persistent wrapper over a `dompet` row (`tx_type='ORDER_RECORD'`) so
    transactions remain 100% persistent in MySQL without separate `pesanan` or `komplain` tables."""

    def __init__(self, row: WalletTransaction):
        self._row = row
        self._data: dict[str, Any] = dict(row.bank_info_json or {})

    def _sync(self) -> None:
        self._row.bank_info_json = dict(self._data)
        self._row.status = str(self._data.get("stage") or "WAITING_PAYMENT")
        self._row.version = int(self._data.get("version") or 1)
        self._row.updated_at = utcnow()

    @property
    def id(self) -> str:
        return str(self._row.order_id or self._row.id)

    @property
    def order_code(self) -> str:
        return self._row.order_code

    @property
    def payment_reference(self) -> str:
        return str(self._data.get("payment_reference") or "")

    @property
    def payment_method(self) -> str:
        return str(self._data.get("payment_method") or "qris")

    @property
    def payment_status(self) -> str:
        return str(self._data.get("payment_status") or "PENDING")

    @payment_status.setter
    def payment_status(self, val: str) -> None:
        self._data["payment_status"] = val
        self._sync()

    @property
    def buyer_id(self) -> str:
        return str(self._data.get("buyer_id") or self._row.user_id)

    @property
    def seller_id(self) -> str:
        return str(self._data.get("seller_id") or "")

    @property
    def fulfillment_method(self) -> str:
        return str(self._data.get("fulfillment_method") or "DELIVERY")

    @property
    def meetup_location(self) -> str | None:
        return self._data.get("meetup_location")

    @property
    def courier_code(self) -> str | None:
        return self._data.get("courier_code")

    @courier_code.setter
    def courier_code(self, val: str | None) -> None:
        self._data["courier_code"] = val
        self._sync()

    @property
    def courier_name(self) -> str | None:
        return self._data.get("courier_name")

    @courier_name.setter
    def courier_name(self, val: str | None) -> None:
        self._data["courier_name"] = val
        self._sync()

    @property
    def tracking_number(self) -> str | None:
        return self._data.get("tracking_number")

    @tracking_number.setter
    def tracking_number(self, val: str | None) -> None:
        self._data["tracking_number"] = val
        self._sync()

    @property
    def items_json(self) -> list[dict[str, Any]]:
        return list(self._data.get("items_json") or [])

    @property
    def tracking_events_json(self) -> list[dict[str, Any]]:
        return list(self._data.get("tracking_events_json") or [])

    @tracking_events_json.setter
    def tracking_events_json(self, val: list[dict[str, Any]]) -> None:
        self._data["tracking_events_json"] = list(val)
        self._sync()

    @property
    def fee_config_snapshot_json(self) -> dict[str, Any]:
        return dict(self._data.get("fee_config_snapshot_json") or {})

    @property
    def subtotal_amount(self) -> int:
        return int(self._data.get("subtotal_amount") or 0)

    @property
    def shipping_fee(self) -> int:
        return int(self._data.get("shipping_fee") or 0)

    @property
    def delivery_tax_fee(self) -> int:
        return int(self._data.get("delivery_tax_fee") or 0)

    @property
    def platform_fee(self) -> int:
        return int(self._data.get("platform_fee") or 0)

    @property
    def total_amount(self) -> int:
        return int(self._data.get("total_amount") or 0)

    @property
    def stage(self) -> str:
        return str(self._data.get("stage") or "WAITING_PAYMENT")

    @stage.setter
    def stage(self, val: str) -> None:
        self._data["stage"] = val
        self._sync()

    @property
    def escrow_status(self) -> str:
        return str(self._data.get("escrow_status") or "PENDING")

    @escrow_status.setter
    def escrow_status(self, val: str) -> None:
        self._data["escrow_status"] = val
        self._sync()

    @property
    def settlement_mode(self) -> str:
        # Orders created before direct settlement remain on their original flow.
        return str(self._data.get("settlement_mode") or "LEGACY_ESCROW")

    @property
    def idempotency_key(self) -> str | None:
        return self._data.get("idempotency_key")

    @property
    def idempotency_hash(self) -> str | None:
        return self._data.get("idempotency_hash")

    @property
    def ship_sla_due_at(self) -> datetime | None:
        return _iso_to_dt(self._data.get("ship_sla_due_at"))

    @ship_sla_due_at.setter
    def ship_sla_due_at(self, val: datetime | None) -> None:
        self._data["ship_sla_due_at"] = _dt_to_iso(val)
        self._sync()

    @property
    def delivered_at(self) -> datetime | None:
        return _iso_to_dt(self._data.get("delivered_at"))

    @delivered_at.setter
    def delivered_at(self, val: datetime | None) -> None:
        self._data["delivered_at"] = _dt_to_iso(val)
        self._sync()

    @property
    def auto_complete_at(self) -> datetime | None:
        return _iso_to_dt(self._data.get("auto_complete_at"))

    @auto_complete_at.setter
    def auto_complete_at(self, val: datetime | None) -> None:
        self._data["auto_complete_at"] = _dt_to_iso(val)
        self._sync()

    @property
    def completed_at(self) -> datetime | None:
        return _iso_to_dt(self._data.get("completed_at"))

    @completed_at.setter
    def completed_at(self, val: datetime | None) -> None:
        self._data["completed_at"] = _dt_to_iso(val)
        self._sync()

    @property
    def version(self) -> int:
        return int(self._data.get("version") or 1)

    @version.setter
    def version(self, val: int) -> None:
        self._data["version"] = int(val)
        self._sync()

    @property
    def created_at(self) -> datetime:
        return self._row.created_at or utcnow()

    @property
    def updated_at(self) -> datetime:
        return self._row.updated_at or utcnow()


def _load_order_records(db: Session, *, for_update: bool = False) -> list[OrderRecord]:
    stmt = select(WalletTransaction).where(WalletTransaction.tx_type == ORDER_TX_TYPE).order_by(desc(WalletTransaction.created_at))
    if for_update:
        stmt = stmt.with_for_update()
    return [OrderRecord(r) for r in db.execute(stmt).scalars().all()]


def find_orders_by_payment_reference(
    db: Session,
    payment_reference: str,
    *,
    buyer_id: str | None = None,
    for_update: bool = False,
) -> list[OrderRecord]:
    stmt = select(WalletTransaction).where(WalletTransaction.tx_type == ORDER_TX_TYPE).order_by(WalletTransaction.created_at.asc())
    if buyer_id:
        stmt = stmt.where(WalletTransaction.user_id == buyer_id)
    if for_update:
        stmt = stmt.with_for_update()
    return [
        OrderRecord(r)
        for r in db.execute(stmt).scalars().all()
        if (r.bank_info_json or {}).get("payment_reference") == payment_reference
    ]


def find_order_by_tracking(db: Session, tracking_number: str, *, for_update: bool = False) -> OrderRecord | None:
    target = tracking_number.strip().upper()
    for o in _load_order_records(db, for_update=for_update):
        if (o.tracking_number or "").upper() == target:
            return o
    return None


def list_late_payment_orders(db: Session) -> list[OrderRecord]:
    return [o for o in _load_order_records(db) if o.payment_status == "LATE_PAID_NEEDS_REFUND"]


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
        if listing.status != "ACTIVE" or listing.stock_qty < 1 or not seller_can_sell(listing.seller):
            continue
        data = serialize_listing(listing)
        data["cart_item_id"] = cart_item.id
        data["selected"] = cart_item.selected
        data["note"] = cart_item.note
        result.append(data)
    return result


def add_to_cart(db: Session, user: User, req: CartAddRequest) -> dict[str, Any]:
    listing = db.get(Listing, req.listing_id)
    if (
        listing is None
        or listing.status != "ACTIVE"
        or listing.stock_qty < 1
        or not seller_can_sell(listing.seller)
    ):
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


def _build_journey_steps(order: OrderRecord) -> list[dict[str, str]]:
    stage = order.stage
    if order.settlement_mode == "DIRECT":
        if order.fulfillment_method == "MEETUP":
            done_all = stage == "COMPLETED"
            return [
                {
                    "label": "Pembayaran",
                    "hint": "Menunggu pembayaran" if stage == "WAITING_PAYMENT" else "Saldo penjual sudah bertambah",
                    "status": "current" if stage == "WAITING_PAYMENT" else "done",
                },
                {
                    "label": "Penjual Siapkan",
                    "hint": "Menunggu pembayaran" if stage == "WAITING_PAYMENT" else "Unit disiapkan",
                    "status": "pending" if stage == "WAITING_PAYMENT" else "done",
                },
                {
                    "label": "Ketemuan COD",
                    "hint": order.meetup_location or "Serah terima",
                    "status": "done" if done_all else "current",
                },
                {
                    "label": "Sampai Pembeli",
                    "hint": "Diterima" if done_all else "Konfirmasi selesai",
                    "status": "done" if done_all else "pending",
                },
            ]
        courier_label = order.courier_name or "Kurir"
        awb = order.tracking_number
        return [
            {
                "label": "Pembayaran",
                "hint": "Menunggu pembayaran"
                if stage == "WAITING_PAYMENT"
                else "Saldo penjual sudah bertambah",
                "status": "current" if stage == "WAITING_PAYMENT" else "done",
            },
            {
                "label": "Penjual Kirim",
                "hint": "Menunggu pembayaran"
                if stage == "WAITING_PAYMENT"
                else f"Serah ke {courier_label}"
                if stage == "PAID"
                else f"{courier_label} menjemput",
                "status": "pending" if stage == "WAITING_PAYMENT" else "current" if stage == "PAID" else "done",
            },
            {
                "label": "Kurir Antar",
                "hint": "Menunggu penjual mengirim"
                if stage in ("WAITING_PAYMENT", "PAID")
                else (awb or "Sedang diantar")
                if stage == "SHIPPED"
                else (awb or "Sampai kota tujuan"),
                "status": "pending" if stage in ("WAITING_PAYMENT", "PAID") else "current" if stage == "SHIPPED" else "done",
            },
            {
                "label": "Sampai Pembeli",
                "hint": "Diterima"
                if stage == "COMPLETED"
                else "Klik Terima Barang"
                if stage == "DELIVERED"
                else "Menunggu tiba",
                "status": "done" if stage == "COMPLETED" else "current" if stage == "DELIVERED" else "pending",
            },
        ]
    if order.fulfillment_method == "MEETUP":
        done_all = stage == "COMPLETED"
        return [
            {"label": "Pembayaran order lama", "hint": "Dana ditahan sesuai alur lama", "status": "done"},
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
            "label": "Pembayaran order lama",
            "hint": "Menunggu pembayaran" if stage == "WAITING_PAYMENT" else "Dana ditahan sesuai alur lama",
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
            else "Klik Terima Barang"
            if stage == "DELIVERED"
            else "Menunggu tiba",
            "status": "done"
            if stage == "COMPLETED"
            else "current"
            if stage == "DELIVERED"
            else "pending",
        },
    ]


def serialize_order(db: Session, order: OrderRecord, viewer_user_id: str | None = None) -> dict[str, Any]:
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
        "listing_id": first_item.get("listing_id", ""),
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
        "settlementMode": order.settlement_mode,
        "ship_sla_due_at": _dt_to_iso(order.ship_sla_due_at),
        "delivered_at": _dt_to_iso(order.delivered_at),
        "auto_complete_at": _dt_to_iso(order.auto_complete_at),
        "completed_at": _dt_to_iso(order.completed_at),
        "version": order.version,
        "items": items,
        "journey_steps": _build_journey_steps(order),
        "permissions": {
            "can_ship": role == "seller" and order.fulfillment_method == "DELIVERY" and order.stage in ("PAID", "PAID_IN_ESCROW"),
            "can_deliver": role == "seller" and order.fulfillment_method == "DELIVERY" and order.stage == "SHIPPED",
            "can_confirm": role == "buyer" and order.stage == "DELIVERED" and (
                order.settlement_mode == "DIRECT" and order.payment_status == "PAID"
                or order.settlement_mode != "DIRECT" and order.escrow_status == "HELD"
            ),
            "can_dispute": False,
        },
        "updated_at": _dt_to_iso(order.updated_at),
        "created_at": _dt_to_iso(order.created_at),
    }


def _append_order_chat_event(
    db: Session,
    *,
    order: OrderRecord,
    body: str,
    notify_role: str,
) -> None:
    """Automatically records a transaction lifecycle update inside `chat_nego` between buyer & seller."""
    items = list(order.items_json or [])
    first_listing_id = items[0].get("listing_id") if items else None
    if not first_listing_id or db.get(Listing, first_listing_id) is None:
        return
    now = utcnow()
    conv = db.execute(
        select(Conversation)
        .where(
            Conversation.listing_id == first_listing_id,
            Conversation.buyer_id == order.buyer_id,
            Conversation.seller_id == order.seller_id,
        )
        .with_for_update()
    ).scalar_one_or_none()
    sys_msg = {
        "id": new_id("msg"),
        "sender": "system",
        "sender_user_id": None,
        "text": body,
        "offerAmount": order.subtotal_amount,
        "offerState": "ACCEPTED",
        "isNetPrice": False,
        "time": now.strftime("%H:%M"),
        "created_at": now.isoformat() + "Z",
    }
    if conv is None:
        conv = Conversation(
            id=new_id("neg"),
            listing_id=first_listing_id,
            buyer_id=order.buyer_id,
            seller_id=order.seller_id,
            latest_offer_amount=order.subtotal_amount,
            latest_offer_status="ACCEPTED",
            latest_offer_by_user_id=order.buyer_id,
            buyer_unread_count=1 if notify_role == "buyer" else 0,
            seller_unread_count=1 if notify_role == "seller" else 0,
            last_message_at=now,
            messages_json=[sys_msg],
        )
        db.add(conv)
        db.flush()
    else:
        msgs = list(conv.messages_json or [])
        msgs.append(sys_msg)
        conv.messages_json = list(msgs)
        conv.latest_offer_amount = order.subtotal_amount
        conv.latest_offer_status = "ACCEPTED"
        conv.last_message_at = now
        if notify_role == "seller":
            conv.seller_unread_count += 1
        elif notify_role == "buyer":
            conv.buyer_unread_count += 1


def settle_orders_paid(
    db: Session,
    *,
    orders: list[OrderRecord],
    buyer: User,
    debit_buyer_wallet: bool,
) -> None:
    now = utcnow()
    for order in orders:
        is_meetup = order.fulfillment_method == "MEETUP"
        is_direct = order.settlement_mode == "DIRECT"
        order.payment_status = "PAID"
        order.escrow_status = "NOT_USED" if is_direct else "HELD"
        if is_meetup:
            order.stage = "DELIVERED"
            order.delivered_at = now
            order.auto_complete_at = now + timedelta(hours=48)
        else:
            order.stage = "PAID" if is_direct else "PAID_IN_ESCROW"
            order.ship_sla_due_at = now + timedelta(hours=48)
        order.version += 1

        # Mark listings SOLD + purge from carts + notify other open negotiations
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
                    Conversation.buyer_id != order.buyer_id,
                    Conversation.latest_offer_status.in_(["PENDING", "COUNTERED", "ACCEPTED"]),
                )
            ).scalars():
                conv.latest_offer_status = "EXPIRED_ITEM_SOLD"
                c_msgs = list(conv.messages_json or [])
                c_msgs.append(
                    {
                        "id": new_id("msg"),
                        "sender": "system",
                        "sender_user_id": None,
                        "text": f"Barang \"{listing.title}\" baru saja terjual ke pembeli lain.",
                        "offerAmount": conv.latest_offer_amount,
                        "offerState": "REJECTED",
                        "isNetPrice": False,
                        "time": now.strftime("%H:%M"),
                        "created_at": now.isoformat() + "Z",
                    }
                )
                conv.messages_json = list(c_msgs)
                conv.buyer_unread_count += 1
                conv.last_message_at = now
                record_event(
                    db,
                    actor_id=buyer.id,
                    actor_role="USER",
                    action="OFFER_EXPIRED_ITEM_SOLD",
                    entity_type="chat_nego",
                    entity_id=conv.id,
                    channel=f"user:{conv.buyer_id}",
                )

        if debit_buyer_wallet:
            buyer.wallet_balance -= order.total_amount
            db.add(
                WalletTransaction(
                    id=new_id("wtx"),
                    user_id=buyer.id,
                    order_id=order.id,
                    order_code=order.order_code,
                    tx_type="ORDER_PAYMENT" if is_direct else "ESCROW_HOLD",
                    amount=-order.total_amount,
                    status="SETTLED" if is_direct else "HELD",
                    description=f"Pembayaran pesanan Saldo — {order.order_code}"
                    if is_direct
                    else f"Pembayaran Escrow Saldo — {order.order_code}",
                )
            )

        seller_row = db.execute(
            select(User).where(User.id == order.seller_id).with_for_update()
        ).scalar_one()
        if is_direct:
            seller_row.wallet_balance += order.subtotal_amount
        else:
            seller_row.held_balance += order.subtotal_amount
        db.add(
            WalletTransaction(
                id=new_id("wtx"),
                user_id=order.seller_id,
                order_id=order.id,
                order_code=order.order_code,
                tx_type="SALE_CREDIT" if is_direct else "ESCROW_HOLD",
                amount=order.subtotal_amount,
                status="SETTLED" if is_direct else "HELD",
                description=f"Pembayaran penjualan diterima — {order.order_code}"
                if is_direct
                else f"Dana Masuk Escrow — {order.order_code}",
            )
        )
        if is_direct:
            platform_cut = int(order.platform_fee or 0) + int(order.delivery_tax_fee or 0)
            if platform_cut > 0:
                from app.services.payout_service import credit_admin_pocket

                credit_admin_pocket(
                    db,
                    amount=platform_cut,
                    order_code=order.order_code,
                    order_id=order.id,
                    description=f"Potongan transaksi Web {order.order_code}",
                    actor_id=buyer.id,
                )
        _append_order_chat_event(
            db,
            order=order,
            body=(
                f"Transaksi {order.order_code} telah dibayar ({'Ketemuan COD' if is_meetup else order.courier_name} · "
                f"Total Rp {order.total_amount:,}). "
                + (
                    f"Rp {order.subtotal_amount:,} langsung masuk ke saldo penjual."
                    if is_direct
                    else "Dana order lama tetap ditahan sesuai alur sebelumnya."
                )
            ),
            notify_role="seller",
        )
        record_event(
            db,
            actor_id=buyer.id,
            actor_role="USER",
            action="ORDER_PAID_DIRECT" if is_direct else "ORDER_PAID_IN_ESCROW",
            entity_type="order",
            entity_id=order.id,
            detail=(
                f"Transaksi {order.order_code} dibayar; Rp {order.subtotal_amount:,} langsung masuk ke saldo penjual."
                if is_direct
                else f"Transaksi {order.order_code} dibayar; dana order lama Rp {order.subtotal_amount:,} tetap ditahan sesuai alur sebelumnya."
            ),
            channel=[f"user:{order.seller_id}", f"user:{buyer.id}", "staff"],
        )
        record_event(
            db,
            actor_id=buyer.id,
            actor_role="USER",
            action="CATALOG_ITEM_SOLD",
            entity_type="listing",
            entity_id=order.items_json[0]["listing_id"] if order.items_json else order.id,
            detail=f"Barang pada transaksi {order.order_code} telah terjual.",
            channel="public",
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
    buyer_locked = db.execute(select(User).where(User.id == buyer.id).with_for_update()).scalar_one()

    if idempotency_key:
        rows = (
            db.execute(
                select(WalletTransaction)
                .where(WalletTransaction.tx_type == ORDER_TX_TYPE, WalletTransaction.user_id == buyer.id)
                .order_by(WalletTransaction.created_at.asc())
                .with_for_update()
            )
            .scalars()
            .all()
        )
        existing_orders = [
            OrderRecord(r) for r in rows if (r.bank_info_json or {}).get("idempotency_key") == idempotency_key
        ]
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
            .options(joinedload(Listing.category), joinedload(Listing.seller))
            .where(Listing.id == lid)
            .with_for_update()
        ).scalar_one_or_none()
        if listing is None:
            raise NotFoundError(f"Listing {lid} tidak ditemukan.", code="LISTING_NOT_FOUND")
        if listing.status != "ACTIVE" or listing.stock_qty < 1 or not seller_can_sell(listing.seller):
            raise ConflictError(
                f"Barang '{listing.title}' tidak tersedia untuk dibeli saat ini.",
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
        (req.meetup_location or "").strip() or f"Area {buyer.city} · Jadwal disepakati"
        if is_meetup
        else None
    )

    created_orders: list[OrderRecord] = []
    for seller_id, entries in grouped.items():
        t = seller_totals[seller_id]
        ord_id = new_id("ord")
        order_code = f"SCD-{secrets.randbelow(9000) + 1000}"
        items_snapshot: list[dict[str, Any]] = []
        for listing, agreed_price, valid_offer_id, note in entries:
            photos = list(listing.photos_json or [])
            items_snapshot.append(
                {
                    "listing_id": listing.id,
                    "offer_id": valid_offer_id,
                    "title": listing.title,
                    "image": photos[0]["url"] if photos else "",
                    "unit_price": agreed_price,
                    "quantity": 1,
                    "note": (note or "").strip(),
                }
            )
            listing.status = "RESERVED"
            listing.reserved_by_user_id = buyer.id
            listing.reserved_until = now + timedelta(minutes=15)
            listing.version += 1

        meta_json = {
            "order_id": ord_id,
            "order_code": order_code,
            "payment_reference": payment_ref,
            "payment_method": payment_method,
            "payment_status": "PENDING",
            "buyer_id": buyer.id,
            "seller_id": seller_id,
            "fulfillment_method": fulfillment,
            "meetup_location": meetup_place,
            "courier_code": None if is_meetup else courier_rate["code"],  # type: ignore[index]
            "courier_name": None if is_meetup else courier_rate["display_name"],  # type: ignore[index]
            "tracking_number": None,
            "items_json": items_snapshot,
            "tracking_events_json": [
                {
                    "at": now.isoformat() + "Z",
                    "status": "CREATED",
                    "description": f"Transaksi {order_code} dibuat ({fulfillment}).",
                }
            ],
            "fee_config_snapshot_json": {
                "fee_cadence": fee_cadence,
                "transaction_fee_unit": platform_unit,
                "delivery_tax_unit": tax_unit,
                "shipping_fee_unit": shipping_unit,
                "courier_code": None if is_meetup else courier_rate["code"],  # type: ignore[index]
            },
            "subtotal_amount": t["subtotal"],
            "shipping_fee": t["shipping"],
            "delivery_tax_fee": t["tax"],
            "platform_fee": t["platform"],
            "total_amount": t["total"],
            "stage": "WAITING_PAYMENT",
            "escrow_status": "PENDING",
            "settlement_mode": "DIRECT",
            "idempotency_key": idempotency_key,
            "idempotency_hash": req_hash if idempotency_key else None,
            "ship_sla_due_at": None,
            "delivered_at": None,
            "auto_complete_at": None,
            "completed_at": None,
            "version": 1,
        }
        wtx = WalletTransaction(
            id=new_id("wtx"),
            user_id=buyer.id,
            order_id=ord_id,
            order_code=order_code,
            tx_type=ORDER_TX_TYPE,
            amount=0,
            status="WAITING_PAYMENT",
            description=f"Data Transaksi {order_code} — {items_snapshot[0]['title']}",
            bank_info_json=meta_json,
            version=1,
        )
        db.add(wtx)
        created_orders.append(OrderRecord(wtx))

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
    records = _load_order_records(db)
    out: list[dict[str, Any]] = []
    for o in records:
        if role_filter == "buyer" and o.buyer_id != user_id:
            continue
        if role_filter == "seller" and o.seller_id != user_id:
            continue
        if role_filter is None and user_id not in (o.buyer_id, o.seller_id):
            continue
        out.append(serialize_order(db, o, user_id))
    return out


def _get_order_for_participant(db: Session, order_id: str, user_id: str, *, for_update: bool = False) -> OrderRecord:
    stmt = select(WalletTransaction).where(
        WalletTransaction.tx_type == ORDER_TX_TYPE,
        WalletTransaction.order_id == order_id,
    )
    if for_update:
        stmt = stmt.with_for_update()
    row = db.execute(stmt).scalar_one_or_none()
    if row is None:
        raise NotFoundError("Transaksi tidak ditemukan.", code="ORDER_NOT_FOUND")
    order = OrderRecord(row)
    if user_id not in (order.buyer_id, order.seller_id):
        raise ForbiddenError("Anda tidak berwenang mengakses transaksi ini.", code="ORDER_FORBIDDEN")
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
            "Hanya penjual yang dapat mengubah status pengiriman (SHIPPED).",
            code="SELLER_ONLY_ACTION",
        )
    if order.fulfillment_method == "MEETUP":
        raise ValidationAppError("Transaksi Ketemuan (COD) tidak memakai resi pengiriman.", code="MEETUP_NO_SHIP")
    if order.stage not in ("PAID", "PAID_IN_ESCROW"):
        raise ConflictError(f"Transaksi berstatus {order.stage} tidak dapat dikirim ulang.", code="INVALID_ORDER_STAGE")

    rate = get_courier_rate(db, req.courier_code or order.courier_code or "JNT")
    tracking_no = (
        req.tracking_number.strip().upper()
        if req.tracking_number
        else f"{rate['awb_prefix']}-{secrets.randbelow(9000000000) + 1000000000}"
    )

    for other in _load_order_records(db):
        if other.id != order.id and other.courier_code == rate["code"] and (other.tracking_number or "").upper() == tracking_no:
            raise ConflictError(
                f"Nomor resi {tracking_no} untuk kurir {rate['display_name']} sudah digunakan di transaksi lain.",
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

    _append_order_chat_event(
        db,
        order=order,
        body=f"Penjual telah mengirim paket {order.order_code} via {rate['display_name']} (Resi: {tracking_no}). Pantau pengiriman di menu Transaksi.",
        notify_role="buyer",
    )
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
    db.commit()
    return get_order_detail(db, seller.id, order.id)


def deliver_order_by_seller(db: Session, seller: User, order_id: str, req: DeliverOrderRequest) -> dict[str, Any]:
    """SELLER-ONLY: SHIPPED -> DELIVERED + starts H+2 auto-complete."""
    order = _get_order_for_participant(db, order_id, seller.id, for_update=True)
    if order.seller_id != seller.id:
        raise ForbiddenError(
            "Hanya penjual yang dapat menandai paket sudah tiba (DELIVERED).",
            code="SELLER_ONLY_ACTION",
        )
    if order.stage != "SHIPPED":
        raise ConflictError(f"Transaksi berstatus {order.stage}; harus SHIPPED sebelum DELIVERED.", code="INVALID_ORDER_STAGE")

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
    _append_order_chat_event(
        db,
        order=order,
        body=f"Paket {order.order_code} telah tiba di alamat pembeli. Silakan cek barang lalu klik Terima Barang agar dana cair ke penjual.",
        notify_role="buyer",
    )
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


def release_escrow_to_seller(db: Session, order: OrderRecord, *, reason: str) -> None:
    """Credits ONLY seller wallet and marks transaction COMPLETED."""
    if order.settlement_mode == "DIRECT":
        raise ConflictError(
            "Saldo penjual sudah dikreditkan saat pembayaran order ini.",
            code="DIRECT_SETTLEMENT_ALREADY_CREDITED",
        )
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
    platform_cut = int(order.platform_fee or 0) + int(order.delivery_tax_fee or 0)
    if platform_cut > 0:
        from app.services.payout_service import credit_admin_pocket

        parts: list[str] = []
        if int(order.platform_fee or 0) > 0:
            parts.append(f"biaya layanan Rp {int(order.platform_fee):,}")
        if int(order.delivery_tax_fee or 0) > 0:
            parts.append(f"pajak pengiriman Rp {int(order.delivery_tax_fee):,}")
        credit_admin_pocket(
            db,
            amount=platform_cut,
            order_code=order.order_code,
            order_id=order.id,
            description=f"Potongan transaksi Web {order.order_code} ({' + '.join(parts)})",
            actor_id=order.buyer_id,
        )
    _append_order_chat_event(
        db,
        order=order,
        body=f"Pembeli telah mengonfirmasi transaksi {order.order_code} selesai! Dana Rp {order.subtotal_amount:,} telah masuk ke Dompet penjual.",
        notify_role="seller",
    )
    record_event(
        db,
        actor_id=order.buyer_id,
        actor_role="USER",
        action="ORDER_COMPLETED",
        entity_type="order",
        entity_id=order.id,
        detail=f"Order lama {order.order_code} Rp {order.subtotal_amount:,} selesai dan dananya masuk ke saldo penjual.",
        channel=[f"user:{order.seller_id}", f"user:{order.buyer_id}", "staff"],
    )


def pay_order_dev_by_buyer(db: Session, buyer: User, order_id: str) -> dict[str, Any]:
    """DEV-ONLY: settles a WAITING_PAYMENT order (QRIS/VA) into PAID_IN_ESCROW."""
    order = _get_order_for_participant(db, order_id, buyer.id, for_update=True)
    if order.buyer_id != buyer.id:
        raise ForbiddenError("Hanya pembeli yang dapat menyelesaikan pembayaran ini.", code="BUYER_ONLY_ACTION")
    if order.payment_status == "PAID":
        return get_order_detail(db, buyer.id, order.id)
    if order.payment_status != "PENDING":
        raise ConflictError(f"Status pembayaran {order.payment_status} tidak dapat dikonfirmasi.", code="INVALID_PAYMENT_STAGE")
    buyer_locked = db.execute(select(User).where(User.id == buyer.id).with_for_update()).scalar_one()
    same_ref_orders = find_orders_by_payment_reference(db, order.payment_reference, buyer_id=buyer.id, for_update=True)
    pending_orders = [o for o in same_ref_orders if o.payment_status == "PENDING"]
    if pending_orders:
        settle_orders_paid(db, orders=pending_orders, buyer=buyer_locked, debit_buyer_wallet=False)
        db.commit()
    return get_order_detail(db, buyer.id, order.id)


def confirm_order_by_buyer(db: Session, buyer: User, order_id: str, req: ConfirmOrderRequest) -> dict[str, Any]:
    """BUYER-ONLY: DELIVERED -> COMPLETED and credits ONLY seller wallet."""
    order = _get_order_for_participant(db, order_id, buyer.id, for_update=True)
    if order.buyer_id != buyer.id:
        raise ForbiddenError(
            "Hanya pembeli yang dapat mengonfirmasi penerimaan barang.",
            code="BUYER_ONLY_ACTION",
        )
    if order.stage != "DELIVERED" or not (
        order.settlement_mode == "DIRECT" and order.payment_status == "PAID"
        or order.settlement_mode != "DIRECT" and order.escrow_status == "HELD"
    ):
        raise ConflictError(
            f"Transaksi berstatus {order.stage} tidak dapat dikonfirmasi selesai.",
            code="INVALID_ORDER_STAGE",
        )
    if order.settlement_mode == "DIRECT":
        now = utcnow()
        order.stage = "COMPLETED"
        order.completed_at = now
        order.version += 1
        _append_order_chat_event(
            db,
            order=order,
            body=f"Pembeli mengonfirmasi transaksi {order.order_code} selesai. Saldo penjual telah diterima sejak pembayaran.",
            notify_role="seller",
        )
        record_event(
            db,
            actor_id=buyer.id,
            actor_role="USER",
            action="ORDER_COMPLETED",
            entity_type="order",
            entity_id=order.id,
            detail=f"Transaksi {order.order_code} diterima pembeli; saldo penjual sudah dikreditkan saat pembayaran.",
            channel=[f"user:{order.seller_id}", f"user:{buyer.id}", "staff"],
        )
    else:
        release_escrow_to_seller(db, order, reason=req.note or f"Konfirmasi penerimaan pembeli — {order.order_code}")
    db.commit()
    return get_order_detail(db, buyer.id, order.id)
