from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.core.security import utcnow
from app.db.base import new_id
from app.db.models import Dispute, Order, User, WalletTransaction
from app.schemas.disputes import (
    DisputeEvidenceCreateRequest,
    DisputeOpenRequest,
    DisputeSellerResponseRequest,
    ReturnConfirmRequest,
    ReturnShipRequest,
)
from app.services.outbox_service import record_event
from app.services.settings_service import get_courier_rate


def serialize_dispute(dispute: Dispute) -> dict[str, Any]:
    return {
        "id": dispute.id,
        "order_id": dispute.order_id,
        "opened_by_user_id": dispute.opened_by_user_id,
        "reason_code": dispute.reason_code,
        "description": dispute.description,
        "status": dispute.status,
        "evidence": dispute.evidence_json or [],
        "seller_response": dispute.seller_response,
        "return_shipment": (
            {
                "courier_code": dispute.return_courier_code,
                "tracking_number": dispute.return_tracking_number,
                "status": dispute.return_status,
            }
            if dispute.return_status
            else None
        ),
        "resolution_decision": dispute.resolution_decision,
        "resolution_note": dispute.resolution_note,
        "maker_staff_id": dispute.maker_staff_id,
        "checker_staff_id": dispute.checker_staff_id,
        "resolved_at": dispute.resolved_at.isoformat() + "Z" if dispute.resolved_at else None,
        "version": dispute.version,
        "created_at": dispute.created_at.isoformat() + "Z",
    }


def open_dispute(db: Session, buyer: User, order_id: str, req: DisputeOpenRequest) -> dict[str, Any]:
    order = db.execute(select(Order).where(Order.id == order_id).with_for_update()).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Pesanan tidak ditemukan.", code="ORDER_NOT_FOUND")
    if order.buyer_id != buyer.id:
        raise ForbiddenError("Hanya pembeli yang dapat mengajukan komplain.", code="BUYER_ONLY_DISPUTE")
    if order.stage != "DELIVERED" or order.escrow_status != "HELD":
        raise ConflictError("Komplain hanya bisa diajukan saat pesanan DELIVERED & escrow HELD.", code="INVALID_DISPUTE_STATE")
    if order.auto_complete_at and utcnow() >= order.auto_complete_at:
        raise ConflictError("Batas waktu pengajuan komplain (H+2) telah berakhir.", code="DISPUTE_DEADLINE_PASSED")
    if db.execute(select(Dispute).where(Dispute.order_id == order.id)).scalar_one_or_none():
        raise ConflictError("Tiket komplain untuk pesanan ini sudah ada.", code="DISPUTE_EXISTS")

    order.stage = "DISPUTED"
    order.escrow_status = "FROZEN"
    order.auto_complete_at = None
    order.version += 1

    dispute = Dispute(
        id=new_id("dsp"),
        order_id=order.id,
        opened_by_user_id=buyer.id,
        reason_code=req.reason_code,
        description=req.description.strip(),
        status="OPEN",
        evidence_json=[],
        version=1,
    )
    db.add(dispute)
    db.flush()
    record_event(
        db,
        actor_id=buyer.id,
        actor_role="USER",
        action="DISPUTE_OPENED",
        entity_type="dispute",
        entity_id=dispute.id,
        detail=f"Komplain dibuka untuk pesanan {order.order_code}; escrow FROZEN.",
        channel="staff",
    )
    db.commit()
    return serialize_dispute(dispute)


def get_dispute_for_user(db: Session, user_id: str, dispute_id: str) -> dict[str, Any]:
    dispute = db.get(Dispute, dispute_id)
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    order = db.get(Order, dispute.order_id)
    if order is None or user_id not in (order.buyer_id, order.seller_id):
        raise ForbiddenError("Akses komplain ditolak.", code="DISPUTE_FORBIDDEN")
    return serialize_dispute(dispute)


def add_dispute_evidence(db: Session, user: User, dispute_id: str, req: DisputeEvidenceCreateRequest) -> dict[str, Any]:
    dispute = db.execute(select(Dispute).where(Dispute.id == dispute_id).with_for_update()).scalar_one_or_none()
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    order = db.get(Order, dispute.order_id)
    if order is None or user.id not in (order.buyer_id, order.seller_id):
        raise ForbiddenError("Akses komplain ditolak.", code="DISPUTE_FORBIDDEN")
    ev = list(dispute.evidence_json or [])
    ev.append(
        {
            "id": new_id("evd"),
            "uploader_role": "buyer" if user.id == order.buyer_id else "seller",
            "media_type": req.media_type,
            "file_url": req.file_url,
            "caption": req.caption,
            "created_at": utcnow().isoformat() + "Z",
        }
    )
    dispute.evidence_json = ev
    db.commit()
    return serialize_dispute(dispute)


def seller_respond_dispute(db: Session, seller: User, dispute_id: str, req: DisputeSellerResponseRequest) -> dict[str, Any]:
    dispute = db.execute(select(Dispute).where(Dispute.id == dispute_id).with_for_update()).scalar_one_or_none()
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    order = db.get(Order, dispute.order_id)
    if order is None or order.seller_id != seller.id:
        raise ForbiddenError("Hanya penjual terkait yang dapat memberi tanggapan.", code="SELLER_ONLY")
    dispute.seller_response = req.response_text.strip()
    dispute.version += 1
    db.commit()
    return serialize_dispute(dispute)


def execute_buyer_refund(db: Session, order: Order, *, reason: str) -> None:
    order.stage = "REFUNDED"
    order.escrow_status = "REFUNDED"
    order.version += 1

    buyer_row = db.execute(select(User).where(User.id == order.buyer_id).with_for_update()).scalar_one()
    seller_row = db.execute(select(User).where(User.id == order.seller_id).with_for_update()).scalar_one()
    buyer_row.wallet_balance += order.subtotal_amount
    seller_row.held_balance = max(0, seller_row.held_balance - order.subtotal_amount)

    db.add(
        WalletTransaction(
            id=new_id("wtx"),
            user_id=order.buyer_id,
            order_id=order.id,
            order_code=order.order_code,
            tx_type="REFUND",
            amount=order.subtotal_amount,
            status="SETTLED",
            description=reason,
        )
    )
    record_event(
        db,
        actor_id=order.buyer_id,
        actor_role="SYSTEM",
        action="ORDER_REFUNDED",
        entity_type="order",
        entity_id=order.id,
        detail=f"Refund Rp {order.subtotal_amount:,} ke dompet pembeli.",
        channel=f"user:{order.buyer_id}",
    )


def submit_return_shipment(db: Session, buyer: User, dispute_id: str, req: ReturnShipRequest) -> dict[str, Any]:
    dispute = db.execute(select(Dispute).where(Dispute.id == dispute_id).with_for_update()).scalar_one_or_none()
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    order = db.execute(select(Order).where(Order.id == dispute.order_id).with_for_update()).scalar_one()
    if order.buyer_id != buyer.id:
        raise ForbiddenError("Hanya pembeli yang dapat mengirim resi retur.", code="BUYER_ONLY")
    if dispute.status != "RETURN_REQUIRED":
        raise ConflictError("Komplain tidak dalam status wajib retur.", code="RETURN_NOT_REQUIRED")

    rate = get_courier_rate(db, req.courier_code)
    dispute.return_courier_code = rate["code"]
    dispute.return_tracking_number = req.tracking_number.strip().upper()
    dispute.return_status = "IN_TRANSIT"
    dispute.status = "RETURN_IN_TRANSIT"
    dispute.version += 1
    order.stage = "RETURN_IN_TRANSIT"
    order.version += 1
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("Nomor resi retur sudah digunakan sebelumnya.", code="DUPLICATE_RETURN_AWB") from exc
    return serialize_dispute(dispute)


def seller_confirm_return(db: Session, seller: User, dispute_id: str, req: ReturnConfirmRequest) -> dict[str, Any]:
    dispute = db.execute(select(Dispute).where(Dispute.id == dispute_id).with_for_update()).scalar_one_or_none()
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    order = db.execute(select(Order).where(Order.id == dispute.order_id).with_for_update()).scalar_one()
    if order.seller_id != seller.id:
        raise ForbiddenError("Hanya penjual yang dapat mengonfirmasi paket retur.", code="SELLER_ONLY")
    if dispute.status not in ("RETURN_IN_TRANSIT", "RETURN_DELIVERED"):
        raise ConflictError("Paket retur belum dalam pengiriman.", code="INVALID_RETURN_STATE")

    if req.accepted:
        dispute.return_status = "CONFIRMED"
        dispute.status = "RESOLVED_REFUND"
        dispute.resolution_decision = "REFUND_BUYER"
        dispute.resolution_note = req.note or "Penjual mengonfirmasi penerimaan barang retur."
        dispute.resolved_at = utcnow()
        dispute.version += 1
        execute_buyer_refund(db, order, reason="Retur diterima penjual; refund ke pembeli.")
    else:
        dispute.return_status = "CONTESTED"
        dispute.status = "INVESTIGATING"
        dispute.seller_response = req.note or "Penjual menyanggah kondisi barang retur."
        dispute.version += 1
        order.stage = "DISPUTED"
        order.version += 1
    db.commit()
    return serialize_dispute(dispute)
