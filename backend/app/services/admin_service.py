from __future__ import annotations

from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.core.security import create_signed_private_file_token, utcnow
from app.db.base import new_id
from app.db.models import AuditLog, Category, Dispute, Listing, Order, Setting, User, WalletTransaction
from app.schemas.admin import (
    ApprovalDecisionRequest,
    DisputeResolveRequest,
    KycDecisionRequest,
    ListingModerationDecisionRequest,
    PayoutDecisionRequest,
    PlatformSettingUpdateRequest,
    UserModerationRequest,
)
from app.schemas.catalog import CategoryCreateRequest
from app.services.dispute_service import execute_buyer_refund, serialize_dispute
from app.services.order_service import release_escrow_to_seller
from app.services.outbox_service import record_event
from app.services.settings_service import get_fee_config


def get_admin_dashboard(db: Session) -> dict[str, Any]:
    return {
        "queues": {
            "pending_listings": int(
                db.execute(select(func.count(Listing.id)).where(Listing.status == "PENDING_REVIEW")).scalar_one()
            ),
            "open_disputes": int(
                db.execute(
                    select(func.count(Dispute.id)).where(
                        Dispute.status.in_(["OPEN", "INVESTIGATING", "PENDING_SECOND_APPROVAL"])
                    )
                ).scalar_one()
            ),
            "pending_payouts": int(
                db.execute(
                    select(func.count(WalletTransaction.id)).where(
                        WalletTransaction.tx_type == "PAYOUT",
                        WalletTransaction.status.in_(["PENDING", "PENDING_SECOND_APPROVAL"]),
                    )
                ).scalar_one()
            ),
            "late_payments": int(
                db.execute(
                    select(func.count(Order.id)).where(Order.payment_status == "LATE_PAID_NEEDS_REFUND")
                ).scalar_one()
            ),
        },
        "server_time_utc": utcnow().isoformat() + "Z",
    }


def moderate_listing(
    db: Session,
    staff: User,
    listing_id: str,
    req: ListingModerationDecisionRequest,
    *,
    if_match_version: int | None = None,
) -> dict[str, Any]:
    listing = db.execute(select(Listing).where(Listing.id == listing_id).with_for_update()).scalar_one_or_none()
    if listing is None:
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    expected = if_match_version if if_match_version is not None else req.expected_version
    if expected is not None and listing.version != expected:
        raise ConflictError("Konflik versi listing; muat ulang sebelum mengambil keputusan.", code="VERSION_CONFLICT")

    mapping = {"APPROVE": "ACTIVE", "NEEDS_REVISION": "NEEDS_REVISION", "REJECT": "REJECTED", "TAKEDOWN": "TAKEDOWN"}
    before = listing.status
    listing.status = mapping[req.decision]
    listing.moderation_reason = req.reason
    listing.version += 1

    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=f"{req.decision}_LISTING",
        entity_type="listing",
        entity_id=listing.id,
        detail=req.reason or f"Status listing berubah {before} -> {listing.status}",
        metadata={"before": before, "after": listing.status},
        channel=f"user:{listing.seller_id}",
    )
    db.commit()
    return {"id": listing.id, "status": listing.status, "version": listing.version}


def list_pending_kyc(db: Session) -> list[dict[str, Any]]:
    users = db.execute(select(User).where(User.role == "USER", User.kyc_json.is_not(None))).scalars().all()
    items = []
    for u in users:
        kyc = u.kyc_json or {}
        if kyc.get("status") == "PENDING":
            items.append(
                {
                    "id": u.id,
                    "kyc_id": kyc.get("id"),
                    "user_id": u.id,
                    "username": u.username,
                    "id_card_masked": kyc.get("id_card_masked"),
                    "full_name_on_id": kyc.get("full_name_on_id"),
                    "status": kyc.get("status"),
                }
            )
    return items


def view_kyc_detail(db: Session, staff: User, user_id: str) -> dict[str, Any]:
    user = db.get(User, user_id)
    if user is None or not user.kyc_json:
        raise NotFoundError("Data KYC tidak ditemukan.", code="KYC_NOT_FOUND")
    kyc = user.kyc_json
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="VIEW_KYC",
        entity_type="kyc",
        entity_id=user.id,
        detail="Staff mengakses dokumen PII KYC",
    )
    db.commit()
    return {
        "user_id": user.id,
        "id": kyc.get("id"),
        "id_card_masked": kyc.get("id_card_masked"),
        "full_name_on_id": kyc.get("full_name_on_id"),
        "id_card_signed_url": f"/api/v1/files/private/{create_signed_private_file_token(kyc['id_card_image_path'], actor_id=staff.id)}",
        "selfie_signed_url": f"/api/v1/files/private/{create_signed_private_file_token(kyc['selfie_image_path'], actor_id=staff.id)}",
        "status": kyc.get("status"),
    }


def decide_kyc(db: Session, staff: User, user_id: str, req: KycDecisionRequest) -> dict[str, Any]:
    user = db.execute(select(User).where(User.id == user_id).with_for_update()).scalar_one_or_none()
    if user is None or not user.kyc_json:
        raise NotFoundError("Data KYC tidak ditemukan.", code="KYC_NOT_FOUND")
    kyc = dict(user.kyc_json)
    kyc["status"] = "APPROVED" if req.decision == "APPROVE" else "REJECTED"
    kyc["rejection_reason"] = req.reason if req.decision == "REJECT" else None
    kyc["reviewed_by"] = staff.id
    user.kyc_json = kyc
    if req.decision == "APPROVE":
        user.verified_kyc = True
    user.version += 1
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=f"{req.decision}_KYC",
        entity_type="kyc",
        entity_id=user.id,
        detail=req.reason or f"KYC {kyc['status']}",
        channel=f"user:{user.id}",
    )
    db.commit()
    return {"user_id": user.id, "status": kyc["status"], "verified_kyc": user.verified_kyc}


def _finalize_dispute(db: Session, dispute: Dispute, order: Order, *, decision: str, reason: str) -> None:
    dispute.resolution_decision = decision
    dispute.resolution_note = reason
    dispute.version += 1
    if decision == "RELEASE_TO_SELLER":
        dispute.status = "RESOLVED_RELEASE"
        dispute.resolved_at = utcnow()
        release_escrow_to_seller(db, order, reason=f"Putusan CS Release: {reason}")
    elif decision == "REFUND_BUYER":
        dispute.status = "RESOLVED_REFUND"
        dispute.resolved_at = utcnow()
        execute_buyer_refund(db, order, reason=f"Putusan CS Refund: {reason}")
    elif decision == "RETURN_REQUIRED":
        dispute.status = "RETURN_REQUIRED"
        dispute.return_status = "AWAITING_SHIP"
        order.stage = "RETURN_REQUIRED"
        order.version += 1


def resolve_dispute_by_staff(
    db: Session,
    staff: User,
    dispute_id: str,
    req: DisputeResolveRequest,
    *,
    if_match_version: int | None = None,
) -> dict[str, Any]:
    dispute = db.execute(select(Dispute).where(Dispute.id == dispute_id).with_for_update()).scalar_one_or_none()
    if dispute is None:
        raise NotFoundError("Tiket komplain tidak ditemukan.", code="DISPUTE_NOT_FOUND")
    expected = if_match_version if if_match_version is not None else req.expected_version
    if expected is not None and dispute.version != expected:
        raise ConflictError("Konflik versi dispute.", code="VERSION_CONFLICT")
    if dispute.status not in ("OPEN", "INVESTIGATING"):
        raise ConflictError(f"Dispute tidak dapat diputus (status: {dispute.status}).", code="INVALID_DISPUTE_STATE")

    order = db.execute(select(Order).where(Order.id == dispute.order_id).with_for_update()).scalar_one()
    fees = get_fee_config(db)
    dispute.maker_staff_id = staff.id

    if order.total_amount >= fees["dispute_maker_checker_threshold"] and req.decision in ("RELEASE_TO_SELLER", "REFUND_BUYER"):
        dispute.status = "PENDING_SECOND_APPROVAL"
        dispute.resolution_decision = req.decision
        dispute.resolution_note = req.reason
        dispute.version += 1
        record_event(
            db,
            actor_id=staff.id,
            actor_role=staff.role,
            action="DISPUTE_SUBMIT_SECOND_APPROVAL",
            entity_type="dispute",
            entity_id=dispute.id,
            detail=req.reason,
        )
        db.commit()
        return {"dispute": serialize_dispute(dispute), "requires_second_approval": True}

    _finalize_dispute(db, dispute, order, decision=req.decision, reason=req.reason)
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="RESOLVE_DISPUTE",
        entity_type="dispute",
        entity_id=dispute.id,
        detail=f"{req.decision}: {req.reason}",
    )
    db.commit()
    return {"dispute": serialize_dispute(dispute), "requires_second_approval": False}


def decide_payout_by_staff(
    db: Session,
    staff: User,
    payout_id: str,
    req: PayoutDecisionRequest,
    *,
    if_match_version: int | None = None,
) -> dict[str, Any]:
    wtx = db.execute(
        select(WalletTransaction)
        .where(WalletTransaction.id == payout_id, WalletTransaction.tx_type == "PAYOUT")
        .with_for_update()
    ).scalar_one_or_none()
    if wtx is None:
        raise NotFoundError("Pengajuan payout tidak ditemukan.", code="PAYOUT_NOT_FOUND")
    expected = if_match_version if if_match_version is not None else req.expected_version
    if expected is not None and wtx.version != expected:
        raise ConflictError("Konflik versi payout.", code="VERSION_CONFLICT")

    # Second-eye checker flow when status is already PENDING_SECOND_APPROVAL
    if wtx.status == "PENDING_SECOND_APPROVAL":
        if wtx.maker_staff_id == staff.id:
            raise ForbiddenError(
                "Dual-Control violation: Maker tidak boleh menyetujui pengajuannya sendiri (checker_staff_id != maker_staff_id).",
                code="MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
            )
        wtx.checker_staff_id = staff.id
        if req.decision == "APPROVE":
            wtx.status = "COMPLETED"
            wtx.version += 1
        else:
            wtx.status = "REJECTED"
            wtx.version += 1
            seller = db.execute(select(User).where(User.id == wtx.user_id).with_for_update()).scalar_one()
            seller.wallet_balance += abs(wtx.amount)
        record_event(
            db,
            actor_id=staff.id,
            actor_role=staff.role,
            action=f"CHECKER_{req.decision}_PAYOUT",
            entity_type="payout",
            entity_id=wtx.id,
            detail=req.reason,
            channel=f"user:{wtx.user_id}",
        )
        db.commit()
        return {"id": wtx.id, "status": wtx.status, "requires_second_approval": False}

    if wtx.status != "PENDING":
        raise ConflictError(f"Payout berstatus {wtx.status}.", code="PAYOUT_NOT_PENDING")

    wtx.maker_staff_id = staff.id
    if req.decision == "REJECT":
        wtx.status = "REJECTED"
        wtx.version += 1
        seller = db.execute(select(User).where(User.id == wtx.user_id).with_for_update()).scalar_one()
        seller.wallet_balance += abs(wtx.amount)
        record_event(
            db,
            actor_id=staff.id,
            actor_role=staff.role,
            action="REJECT_PAYOUT",
            entity_type="payout",
            entity_id=wtx.id,
            detail=req.reason,
        )
        db.commit()
        return {"id": wtx.id, "status": wtx.status, "requires_second_approval": False}

    fees = get_fee_config(db)
    if abs(wtx.amount) >= fees["payout_maker_checker_threshold"]:
        wtx.status = "PENDING_SECOND_APPROVAL"
        wtx.version += 1
        record_event(
            db,
            actor_id=staff.id,
            actor_role=staff.role,
            action="PAYOUT_SUBMIT_SECOND_APPROVAL",
            entity_type="payout",
            entity_id=wtx.id,
            detail=req.reason,
        )
        db.commit()
        return {"id": wtx.id, "status": wtx.status, "requires_second_approval": True}

    wtx.status = "COMPLETED"
    wtx.version += 1
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="APPROVE_PAYOUT",
        entity_type="payout",
        entity_id=wtx.id,
        detail=req.reason,
        channel=f"user:{wtx.user_id}",
    )
    db.commit()
    return {"id": wtx.id, "status": wtx.status, "requires_second_approval": False}


def moderate_user_by_staff(db: Session, staff: User, user_id: str, req: UserModerationRequest) -> dict[str, Any]:
    user = db.execute(select(User).where(User.id == user_id).with_for_update()).scalar_one_or_none()
    if user is None:
        raise NotFoundError("User tidak ditemukan.", code="USER_NOT_FOUND")
    if req.action == "SUSPEND":
        user.status = "SUSPENDED"
    elif req.action == "BAN":
        user.status = "BANNED"
        for lst in db.execute(
            select(Listing).where(Listing.seller_id == user.id, Listing.status.in_(["ACTIVE", "PENDING_REVIEW"]))
        ).scalars():
            lst.status = "TAKEDOWN"
            lst.moderation_reason = f"Akun penjual di-ban: {req.reason}"
            lst.version += 1
    elif req.action == "REACTIVATE":
        user.status = "ACTIVE"
    user.version += 1
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=f"{req.action}_USER",
        entity_type="user",
        entity_id=user.id,
        detail=req.reason,
    )
    db.commit()
    return {"id": user.id, "username": user.username, "status": user.status}


def update_platform_setting(db: Session, staff: User, key: str, req: PlatformSettingUpdateRequest) -> dict[str, Any]:
    row = db.get(Setting, key)
    if row is None:
        row = Setting(setting_key=key, setting_value_json=req.value, description=req.description)
        db.add(row)
    else:
        row.setting_value_json = req.value
        if req.description is not None:
            row.description = req.description
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="CHANGE_CONFIG",
        entity_type="setting",
        entity_id=key,
        detail=f"Update setting {key}",
        channel="public",
    )
    db.commit()
    return {"key": key, "value": row.setting_value_json}


def create_category_by_staff(db: Session, staff: User, req: CategoryCreateRequest) -> dict[str, Any]:
    if db.execute(
        select(Category).where((Category.slug == req.slug) | (Category.name == req.name))
    ).scalar_one_or_none():
        raise ConflictError("Kategori dengan slug atau nama tersebut sudah ada.", code="CATEGORY_EXISTS")
    cat = Category(
        id=new_id("cat"),
        slug=req.slug,
        name=req.name,
        sort_order=req.sort_order,
        is_active=req.is_active,
    )
    db.add(cat)
    db.flush()
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="CREATE_CATEGORY",
        entity_type="category",
        entity_id=cat.id,
        detail=f"Kategori baru: {cat.name}",
    )
    db.commit()
    return {"id": cat.id, "name": cat.name, "slug": cat.slug, "is_active": cat.is_active}


def get_delta_sync(db: Session, *, after_seq_id: int = 0, limit: int = 100) -> dict[str, Any]:
    rows = (
        db.execute(
            select(AuditLog)
            .where(AuditLog.id > after_seq_id)
            .order_by(AuditLog.id.asc())
            .limit(min(limit, 500))
        )
        .scalars()
        .all()
    )
    return {
        "cursor": rows[-1].id if rows else after_seq_id,
        "events": [
            {
                "seq_id": e.id,
                "actor_id": e.actor_id,
                "actor_role": e.actor_role,
                "action": e.action,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "detail": e.detail,
                "metadata": e.metadata_json,
                "created_at": e.created_at.isoformat() + "Z",
            }
            for e in rows
        ],
    }


def list_audit_logs(db: Session, *, limit: int = 100) -> list[dict[str, Any]]:
    rows = db.execute(select(AuditLog).order_by(desc(AuditLog.id)).limit(min(limit, 500))).scalars().all()
    return [
        {
            "id": a.id,
            "actor_id": a.actor_id,
            "actor_role": a.actor_role,
            "action": a.action,
            "entity_type": a.entity_type,
            "entity_id": a.entity_id,
            "detail": a.detail,
            "metadata": a.metadata_json,
            "created_at": a.created_at.isoformat() + "Z",
        }
        for a in rows
    ]
