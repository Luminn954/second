from __future__ import annotations

from datetime import timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import NotFoundError, UnauthorizedError
from app.core.security import utcnow, verify_hmac_signature
from app.db.base import new_id
from app.db.models import AuditLog, Dispute, Listing, Order, User, WalletTransaction
from app.schemas.webhooks import PaymentWebhookPayload, ShippingWebhookPayload
from app.services.order_service import settle_orders_paid
from app.services.outbox_service import record_event


def handle_payment_webhook(
    db: Session,
    *,
    raw_body: bytes,
    signature: str | None,
    payload: PaymentWebhookPayload,
) -> dict[str, Any]:
    settings = get_settings()
    if not verify_hmac_signature(raw_body, signature, settings.payment_webhook_secret):
        raise UnauthorizedError("Signature webhook pembayaran tidak valid.", code="INVALID_WEBHOOK_SIGNATURE")

    # Deduplicate by event_id in audit_logs
    if db.execute(
        select(AuditLog).where(AuditLog.action == "WEBHOOK_PAYMENT", AuditLog.entity_id == payload.event_id)
    ).scalar_one_or_none():
        return {"duplicate": True, "event_id": payload.event_id}

    orders = (
        db.execute(
            select(Order).where(Order.payment_reference == payload.provider_reference).with_for_update()
        )
        .scalars()
        .all()
    )
    if not orders:
        raise NotFoundError("Transaksi pembayaran tidak ditemukan.", code="PAYMENT_NOT_FOUND")

    buyer = db.execute(select(User).where(User.id == orders[0].buyer_id).with_for_update()).scalar_one()
    current_status = orders[0].payment_status
    outcome = "NOOP"

    if payload.status == "PAID":
        if current_status == "PENDING":
            settle_orders_paid(db, orders=orders, buyer=buyer, debit_buyer_wallet=False)
            outcome = "PAID_SETTLED"
        elif current_status == "EXPIRED":
            # Late webhook after timeout -> NEVER double-sell; flag LATE_PAID_NEEDS_REFUND
            for o in orders:
                o.stage = "LATE_PAID_REFUND"
                o.payment_status = "LATE_PAID_NEEDS_REFUND"
                o.version += 1
            db.add(
                WalletTransaction(
                    id=new_id("wtx"),
                    user_id=buyer.id,
                    order_id=orders[0].id,
                    order_code=payload.provider_reference,
                    tx_type="LATE_PAYMENT_REFUND_PENDING",
                    amount=payload.amount or sum(o.total_amount for o in orders),
                    status="HELD",
                    description=f"Late Payment {payload.provider_reference} (Wajib Refund Finance)",
                )
            )
            outcome = "LATE_PAID_NEEDS_REFUND"

    elif payload.status in ("EXPIRED", "FAILED"):
        if current_status == "PENDING":
            for o in orders:
                o.stage = "EXPIRED" if payload.status == "EXPIRED" else "CANCELLED_REFUNDED"
                o.payment_status = payload.status
                o.version += 1
                for item in o.items_json:
                    lst = db.execute(select(Listing).where(Listing.id == item["listing_id"]).with_for_update()).scalar_one()
                    if lst.status == "RESERVED" and lst.reserved_by_user_id == buyer.id:
                        lst.status = "ACTIVE"
                        lst.reserved_until = None
                        lst.reserved_by_user_id = None
                        lst.version += 1
            outcome = f"MARKED_{payload.status}"

    record_event(
        db,
        actor_id=payload.provider,
        actor_role="WEBHOOK",
        action="WEBHOOK_PAYMENT",
        entity_type="payment",
        entity_id=payload.event_id,
        detail=f"{payload.provider_reference}: {outcome}",
        metadata={"outcome": outcome, "provider_reference": payload.provider_reference},
        channel="staff" if outcome == "LATE_PAID_NEEDS_REFUND" else None,
    )
    db.commit()
    return {"duplicate": False, "event_id": payload.event_id, "outcome": outcome}


def handle_shipping_webhook(
    db: Session,
    *,
    raw_body: bytes,
    signature: str | None,
    payload: ShippingWebhookPayload,
) -> dict[str, Any]:
    settings = get_settings()
    if not verify_hmac_signature(raw_body, signature, settings.shipping_webhook_secret):
        raise UnauthorizedError("Signature webhook kurir tidak valid.", code="INVALID_WEBHOOK_SIGNATURE")

    if db.execute(
        select(AuditLog).where(AuditLog.action == "WEBHOOK_SHIPPING", AuditLog.entity_id == payload.event_id)
    ).scalar_one_or_none():
        return {"duplicate": True, "event_id": payload.event_id}

    tracking = payload.tracking_number.strip().upper()
    now = utcnow()

    if payload.status == "RETURN_DELIVERED":
        dispute = db.execute(
            select(Dispute).where(Dispute.return_tracking_number == tracking).with_for_update()
        ).scalar_one_or_none()
        if dispute is None:
            raise NotFoundError("Pengiriman retur tidak ditemukan.", code="RETURN_SHIPMENT_NOT_FOUND")
        dispute.return_status = "DELIVERED"
        dispute.status = "RETURN_DELIVERED"
        dispute.version += 1
        order = db.get(Order, dispute.order_id)
        if order:
            order.stage = "RETURN_DELIVERED"
            order.version += 1
        record_event(
            db,
            actor_id=payload.provider,
            actor_role="WEBHOOK",
            action="WEBHOOK_SHIPPING",
            entity_type="dispute",
            entity_id=payload.event_id,
            detail=f"Retur {tracking} tiba di penjual",
        )
        db.commit()
        return {"duplicate": False, "outcome": "RETURN_DELIVERED_UPDATED"}

    order = db.execute(
        select(Order).where(Order.tracking_number == tracking).with_for_update()
    ).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Nomor resi tidak ditemukan.", code="SHIPMENT_NOT_FOUND")

    events = list(order.tracking_events_json or [])
    events.append(
        {
            "at": now.isoformat() + "Z",
            "status": payload.status,
            "location": payload.location,
            "description": payload.description,
        }
    )
    order.tracking_events_json = events
    if payload.status in ("PICKED_UP", "IN_TRANSIT") and order.stage == "PAID_IN_ESCROW":
        order.stage = "SHIPPED"
        order.version += 1
    elif payload.status == "DELIVERED" and order.stage == "SHIPPED":
        order.stage = "DELIVERED"
        order.delivered_at = now
        order.auto_complete_at = now + timedelta(hours=48)
        order.version += 1

    record_event(
        db,
        actor_id=payload.provider,
        actor_role="WEBHOOK",
        action="WEBHOOK_SHIPPING",
        entity_type="order",
        entity_id=payload.event_id,
        detail=f"{order.order_code} ({tracking}): {payload.status}",
        channel=f"user:{order.buyer_id}" if payload.status == "DELIVERED" else None,
    )
    db.commit()
    return {"duplicate": False, "outcome": f"SHIPPING_{payload.status}_APPLIED"}
