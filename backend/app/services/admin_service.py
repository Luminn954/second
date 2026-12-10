from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, ForbiddenError, NotFoundError
from app.core.security import create_signed_private_file_token, utcnow
from app.db.base import new_id
from app.db.models import Category, Conversation, Listing, STAFF_ROLES, User, WalletTransaction
from app.schemas.admin import (
    KycDecisionRequest,
    ListingModerationDecisionRequest,
    PayoutDecisionRequest,
    PlatformSettingUpdateRequest,
    SellerPermissionDecisionRequest,
    UserModerationRequest,
)
from app.schemas.catalog import CategoryCreateRequest, CategoryUpdateRequest
from app.services.auth_service import serialize_seller_permission, serialize_user
from app.services.order_service import ORDER_TX_TYPE, list_late_payment_orders
from app.services.outbox_service import list_events_after, list_recent_events, record_event
from app.services.payout_service import get_admin_pocket_user
from app.services.settings_service import get_fee_config, set_setting_value


def get_admin_dashboard(db: Session) -> dict[str, Any]:
    users = db.execute(select(User)).scalars().all()
    regular_users = [u for u in users if u.role == "USER"]
    staff_users = [u for u in users if u.role in STAFF_ROLES]
    pending_kyc = sum(1 for u in regular_users if (u.kyc_json or {}).get("status") == "PENDING")
    pending_seller_requests = sum(
        1 for u in regular_users if not u.verified_kyc and str((u.kyc_json or {}).get("status") or "").upper() == "PENDING"
    )
    approved_sellers = sum(1 for u in regular_users if u.verified_kyc)

    pending_listings = int(
        db.execute(select(func.count(Listing.id)).where(Listing.status == "PENDING_REVIEW")).scalar_one()
    )
    active_listings = int(
        db.execute(select(func.count(Listing.id)).where(Listing.status == "ACTIVE")).scalar_one()
    )
    sold_listings = int(
        db.execute(select(func.count(Listing.id)).where(Listing.status == "SOLD")).scalar_one()
    )
    total_listings = int(db.execute(select(func.count(Listing.id))).scalar_one())
    pending_payouts = int(
        db.execute(
            select(func.count(WalletTransaction.id)).where(
                WalletTransaction.tx_type == "PAYOUT",
                WalletTransaction.status.in_(["PENDING", "PENDING_SECOND_APPROVAL"]),
            )
        ).scalar_one()
    )
    pending_topups = int(
        db.execute(
            select(func.count(WalletTransaction.id)).where(
                WalletTransaction.tx_type == "WALLET_TOPUP",
                WalletTransaction.status == "PENDING",
            )
        ).scalar_one()
    )
    total_orders = int(
        db.execute(
            select(func.count(WalletTransaction.id)).where(WalletTransaction.tx_type == ORDER_TX_TYPE)
        ).scalar_one()
    )
    total_chats = int(db.execute(select(func.count(Conversation.id))).scalar_one())
    late_payments = len(list_late_payment_orders(db))
    pocket = get_admin_pocket_user(db)
    admin_pocket_balance = int(pocket.wallet_balance or 0) if pocket else 0
    total_fee_income = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                WalletTransaction.tx_type == "ADMIN_FEE_INCOME",
                WalletTransaction.status == "SETTLED",
            )
        ).scalar_one()
    )

    return {
        "queues": {
            "pending_listings": pending_listings,
            "pending_payouts": pending_payouts,
            "pending_topups": pending_topups,
            "pending_kyc": pending_kyc,
            "pending_seller_requests": pending_seller_requests,
            "late_payments": late_payments,
        },
        "summary": {
            "total_users": len(regular_users),
            "active_users": sum(1 for u in regular_users if u.status == "ACTIVE"),
            "approved_sellers": approved_sellers,
            "suspended_users": sum(1 for u in regular_users if u.status == "SUSPENDED"),
            "banned_users": sum(1 for u in regular_users if u.status == "BANNED"),
            "total_staff": len(staff_users),
            "total_listings": total_listings,
            "active_listings": active_listings,
            "sold_listings": sold_listings,
            "total_orders": total_orders,
            "total_chats": total_chats,
            "total_wallet_balance": sum(int(u.wallet_balance or 0) for u in regular_users),
            "total_held_escrow": sum(int(u.held_balance or 0) for u in regular_users),
            "admin_pocket_balance": admin_pocket_balance,
            "admin_pocket_username": pocket.username if pocket else None,
            "total_fee_income": total_fee_income,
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
        metadata={"before": before, "after": listing.status, "title": listing.title},
        channel=["public", f"user:{listing.seller_id}", "staff"],
    )
    db.commit()
    return {"id": listing.id, "status": listing.status, "version": listing.version}


def list_pending_kyc(db: Session, *, status: str | None = None) -> list[dict[str, Any]]:
    users = db.execute(select(User).where(User.role == "USER", User.kyc_json.is_not(None))).scalars().all()
    items = []
    for u in users:
        kyc = u.kyc_json or {}
        st = str(kyc.get("status") or "PENDING")
        if status and st != status:
            continue
        items.append(
            {
                "id": u.id,
                "kyc_id": kyc.get("id"),
                "user_id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "city": u.city,
                "id_card_masked": kyc.get("id_card_masked"),
                "full_name_on_id": kyc.get("full_name_on_id"),
                "status": st,
                "submitted_at": kyc.get("submitted_at") or (u.updated_at.isoformat() + "Z"),
                "rejection_reason": kyc.get("rejection_reason"),
                "reviewed_by": kyc.get("reviewed_by"),
            }
        )
    priority = {"PENDING": 0, "REJECTED": 1, "APPROVED": 2}
    items.sort(key=lambda r: (priority.get(r["status"], 3), r.get("submitted_at") or ""), reverse=False)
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
        channel="staff",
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
    kyc["reviewed_at"] = utcnow().isoformat() + "Z"
    user.kyc_json = kyc
    user.verified_kyc = req.decision == "APPROVE"
    user.version += 1
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=f"{req.decision}_KYC",
        entity_type="kyc",
        entity_id=user.id,
        detail=req.reason or f"KYC {kyc['status']}",
        channel=[f"user:{user.id}", "staff"],
    )
    db.commit()
    return {"user_id": user.id, "status": kyc["status"], "verified_kyc": user.verified_kyc}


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
            channel=[f"user:{wtx.user_id}", "staff"],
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
            channel=[f"user:{wtx.user_id}", "staff"],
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
            channel=[f"user:{wtx.user_id}", "staff"],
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
        channel=[f"user:{wtx.user_id}", "staff"],
    )
    db.commit()
    return {"id": wtx.id, "status": wtx.status, "requires_second_approval": False}


def list_admin_topups(db: Session, *, status: str | None = None) -> list[dict[str, Any]]:
    stmt = (
        select(WalletTransaction)
        .where(WalletTransaction.tx_type == "WALLET_TOPUP")
        .order_by(desc(WalletTransaction.created_at))
    )
    if status:
        stmt = stmt.where(WalletTransaction.status == status)
    rows = db.execute(stmt.limit(150)).scalars().all()
    users = {u.id: u for u in db.execute(select(User)).scalars().all()}
    result: list[dict[str, Any]] = []
    for t in rows:
        owner = users.get(t.user_id)
        maker = users.get(t.maker_staff_id) if t.maker_staff_id else None
        meta = t.bank_info_json if isinstance(t.bank_info_json, dict) else {}
        result.append(
            {
                "id": t.id,
                "reference": t.order_code,
                "user_id": t.user_id,
                "username": owner.username if owner else t.user_id,
                "user_name": owner.full_name if owner else t.user_id,
                "amount": abs(int(t.amount)),
                "status": t.status,
                "method": str(meta.get("method") or "QRIS"),
                "note": str(meta.get("note") or ""),
                "description": t.description,
                "reviewer_staff_id": t.maker_staff_id,
                "reviewer_name": maker.full_name if maker else None,
                "version": t.version,
                "created_at": t.created_at.isoformat() + "Z",
                "updated_at": t.updated_at.isoformat() + "Z",
            }
        )
    return result


def decide_topup_by_staff(
    db: Session,
    staff: User,
    topup_id: str,
    req: PayoutDecisionRequest,
    *,
    if_match_version: int | None = None,
) -> dict[str, Any]:
    wtx = db.execute(
        select(WalletTransaction)
        .where(WalletTransaction.id == topup_id, WalletTransaction.tx_type == "WALLET_TOPUP")
        .with_for_update()
    ).scalar_one_or_none()
    if wtx is None:
        raise NotFoundError("Pengajuan top up tidak ditemukan.", code="TOPUP_NOT_FOUND")
    expected = if_match_version if if_match_version is not None else req.expected_version
    if expected is not None and wtx.version != expected:
        raise ConflictError("Konflik versi top up.", code="VERSION_CONFLICT")
    if wtx.status != "PENDING":
        raise ConflictError(f"Top up berstatus {wtx.status}.", code="TOPUP_NOT_PENDING")

    owner = db.execute(select(User).where(User.id == wtx.user_id).with_for_update()).scalar_one()
    wtx.maker_staff_id = staff.id
    wtx.version += 1

    if req.decision == "APPROVE":
        wtx.status = "SETTLED"
        owner.wallet_balance = int(owner.wallet_balance or 0) + abs(int(wtx.amount))
        action = "APPROVE_TOPUP"
        detail = req.reason or f"Top up {wtx.order_code} Rp {abs(int(wtx.amount)):,} disetujui oleh {staff.full_name}."
    else:
        wtx.status = "REJECTED"
        action = "REJECT_TOPUP"
        detail = req.reason or f"Top up {wtx.order_code} Rp {abs(int(wtx.amount)):,} ditolak oleh {staff.full_name}."

    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=action,
        entity_type="topup",
        entity_id=wtx.id,
        detail=detail,
        channel=[f"user:{wtx.user_id}", "staff"],
    )
    db.commit()
    return {
        "id": wtx.id,
        "reference": wtx.order_code,
        "status": wtx.status,
        "amount": abs(int(wtx.amount)),
        "user_wallet_balance": owner.wallet_balance,
        "version": wtx.version,
    }


def _take_down_user_listings(db: Session, user_id: str, reason: str) -> int:
    listings = db.execute(
        select(Listing)
        .where(Listing.seller_id == user_id, Listing.status.in_(["ACTIVE", "PENDING_REVIEW"]))
        .with_for_update()
    ).scalars().all()
    for listing in listings:
        listing.status = "TAKEDOWN"
        listing.moderation_reason = reason
        listing.version += 1
    return len(listings)


def moderate_user_by_staff(db: Session, staff: User, user_id: str, req: UserModerationRequest) -> dict[str, Any]:
    user = db.execute(select(User).where(User.id == user_id).with_for_update()).scalar_one_or_none()
    if user is None:
        raise NotFoundError("User tidak ditemukan.", code="USER_NOT_FOUND")
    listings_taken_down = 0
    if req.action == "SUSPEND":
        user.status = "SUSPENDED"
        user.refresh_token_hash = None
    elif req.action == "BAN":
        user.status = "BANNED"
        user.refresh_token_hash = None
        listings_taken_down = _take_down_user_listings(db, user.id, f"Akun penjual di-ban: {req.reason}")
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
        metadata={"listings_taken_down": listings_taken_down},
        channel=["public", f"user:{user.id}", "staff"],
    )
    db.commit()
    return {
        "id": user.id,
        "username": user.username,
        "status": user.status,
        "listings_taken_down": listings_taken_down,
    }


def decide_seller_permission(
    db: Session,
    staff: User,
    user_id: str,
    req: SellerPermissionDecisionRequest,
) -> dict[str, Any]:
    user = db.execute(select(User).where(User.id == user_id, User.role == "USER").with_for_update()).scalar_one_or_none()
    if user is None:
        raise NotFoundError("Pengguna tidak ditemukan.", code="USER_NOT_FOUND")

    curr = dict(user.kyc_json or {})
    listings_taken_down = 0
    now_iso = utcnow().isoformat() + "Z"
    if req.decision == "APPROVE":
        user.verified_kyc = True
        curr.update(
            {
                "status": "APPROVED",
                "decided_at": now_iso,
                "rejection_reason": None,
            }
        )
        detail = req.reason or f"Admin mengizinkan @{user.username} berjualan di SECOND®"
    elif req.decision == "REJECT":
        user.verified_kyc = False
        reason = (req.reason or "").strip() or "Pengajuan izin berjualan ditolak oleh Admin."
        curr.update(
            {
                "status": "REJECTED",
                "decided_at": now_iso,
                "rejection_reason": reason,
            }
        )
        detail = reason
    else:
        user.verified_kyc = False
        reason = (req.reason or "").strip() or "Izin berjualan dicabut oleh Admin."
        curr.update(
            {
                "status": "REVOKED",
                "decided_at": now_iso,
                "rejection_reason": reason,
            }
        )
        detail = reason
        listings_taken_down = _take_down_user_listings(
            db,
            user.id,
            f"Izin berjualan dicabut oleh Admin: {reason}",
        )

    user.kyc_json = curr
    user.version += 1
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action=f"{req.decision}_SELLER_PERMISSION",
        entity_type="user",
        entity_id=user.id,
        detail=detail,
        metadata={
            "can_sell": user.verified_kyc,
            "status": curr.get("status"),
            "listings_taken_down": listings_taken_down,
        },
        channel=["public", f"user:{user.id}", "staff"],
    )
    db.commit()
    return {
        "id": user.id,
        "username": user.username,
        "can_sell": bool(user.verified_kyc),
        "seller_permission": serialize_seller_permission(user),
        "listings_taken_down": listings_taken_down,
    }


def update_platform_setting(db: Session, staff: User, key: str, req: PlatformSettingUpdateRequest) -> dict[str, Any]:
    res = set_setting_value(key, req.value, req.description, db=db)
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="CHANGE_CONFIG",
        entity_type="setting",
        entity_id=key,
        detail=f"Update setting {key} = {req.value}",
        channel=["public", "staff"],
    )
    db.commit()
    return res


def list_admin_categories(db: Session) -> list[dict[str, Any]]:
    cats = (
        db.execute(select(Category).order_by(Category.sort_order.asc(), Category.name.asc()))
        .scalars()
        .all()
    )
    counts = Counter(
        db.execute(select(Listing.category_id)).scalars().all()
    )
    return [
        {
            "id": c.id,
            "slug": c.slug,
            "name": c.name,
            "is_active": c.is_active,
            "sort_order": c.sort_order,
            "listings_count": counts.get(c.id, 0),
        }
        for c in cats
    ]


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
        channel=["public", "staff"],
    )
    db.commit()
    return {"id": cat.id, "name": cat.name, "slug": cat.slug, "is_active": cat.is_active, "sort_order": cat.sort_order}


def update_category_by_staff(
    db: Session, staff: User, category_id: str, req: CategoryUpdateRequest
) -> dict[str, Any]:
    cat = db.get(Category, category_id)
    if cat is None:
        raise NotFoundError("Kategori tidak ditemukan.", code="CATEGORY_NOT_FOUND")
    if req.name is not None:
        cleaned = req.name.strip()
        dup = db.execute(
            select(Category).where(func.lower(Category.name) == cleaned.lower(), Category.id != cat.id)
        ).scalar_one_or_none()
        if dup is not None:
            raise ConflictError("Nama kategori sudah digunakan.", code="CATEGORY_EXISTS")
        cat.name = cleaned
    if req.is_active is not None:
        cat.is_active = req.is_active
    if req.sort_order is not None:
        cat.sort_order = req.sort_order
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="UPDATE_CATEGORY",
        entity_type="category",
        entity_id=cat.id,
        detail=f"Perbarui kategori {cat.name} (aktif={cat.is_active})",
        channel=["public", "staff"],
    )
    db.commit()
    return {"id": cat.id, "name": cat.name, "slug": cat.slug, "is_active": cat.is_active, "sort_order": cat.sort_order}


def delete_category_by_staff(db: Session, staff: User, category_id: str) -> dict[str, Any]:
    cat = db.get(Category, category_id)
    if cat is None:
        raise NotFoundError("Kategori tidak ditemukan.", code="CATEGORY_NOT_FOUND")
    used = int(db.execute(select(func.count(Listing.id)).where(Listing.category_id == cat.id)).scalar_one())
    if used > 0:
        raise ConflictError(
            f"Kategori '{cat.name}' masih dipakai oleh {used} barang. Nonaktifkan saja bila tidak ingin ditampilkan.",
            code="CATEGORY_IN_USE",
        )
    name = cat.name
    db.delete(cat)
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="DELETE_CATEGORY",
        entity_type="category",
        entity_id=category_id,
        detail=f"Hapus kategori {name}",
        channel=["public", "staff"],
    )
    db.commit()
    return {"deleted": True, "id": category_id}


def list_admin_users_enriched(db: Session) -> list[dict[str, Any]]:
    users = db.execute(select(User).order_by(desc(User.created_at)).limit(200)).scalars().all()
    listings = db.execute(select(Listing.seller_id, Listing.status)).all()
    listing_total: Counter[str] = Counter()
    listing_active: Counter[str] = Counter()
    for seller_id, st in listings:
        listing_total[seller_id] += 1
        if st == "ACTIVE":
            listing_active[seller_id] += 1

    order_rows = (
        db.execute(select(WalletTransaction).where(WalletTransaction.tx_type == ORDER_TX_TYPE))
        .scalars()
        .all()
    )
    orders_count: Counter[str] = Counter()
    spent_total: Counter[str] = Counter()
    for row in order_rows:
        data = row.bank_info_json or {}
        buyer_id = str(data.get("buyer_id") or row.user_id)
        seller_id = str(data.get("seller_id") or "")
        orders_count[buyer_id] += 1
        spent_total[buyer_id] += int(data.get("total_amount") or 0)
        if seller_id and seller_id != buyer_id:
            orders_count[seller_id] += 1

    conv_rows = db.execute(select(Conversation.buyer_id, Conversation.seller_id)).all()
    chats_count: Counter[str] = Counter()
    for bid, sid in conv_rows:
        chats_count[bid] += 1
        if sid != bid:
            chats_count[sid] += 1

    result = []
    for u in users:
        item = serialize_user(u)
        item["listings_count"] = listing_total.get(u.id, 0)
        item["active_listings_count"] = listing_active.get(u.id, 0)
        item["orders_count"] = orders_count.get(u.id, 0)
        item["chats_count"] = chats_count.get(u.id, 0)
        item["spent"] = spent_total.get(u.id, 0)
        result.append(item)
    return result


def get_admin_ledger(db: Session, *, tx_type: str | None = None, limit: int = 150) -> dict[str, Any]:
    users = {u.id: u for u in db.execute(select(User)).scalars().all()}
    regular_users = [u for u in users.values() if u.role == "USER"]

    stmt = select(WalletTransaction).order_by(desc(WalletTransaction.created_at))
    if tx_type:
        stmt = stmt.where(WalletTransaction.tx_type == tx_type)
    rows = db.execute(stmt.limit(min(limit, 300))).scalars().all()

    all_wtx = db.execute(select(WalletTransaction)).scalars().all()
    total_topup = sum(
        int(t.amount)
        for t in all_wtx
        if t.tx_type == "WALLET_TOPUP" and t.status in ("SETTLED", "COMPLETED") and t.amount > 0
    )
    total_topup_pending = sum(
        int(t.amount)
        for t in all_wtx
        if t.tx_type == "WALLET_TOPUP" and t.status == "PENDING" and t.amount > 0
    )
    total_payout_completed = sum(
        abs(int(t.amount)) for t in all_wtx if t.tx_type == "PAYOUT" and t.status == "COMPLETED"
    )
    total_payout_pending = sum(
        abs(int(t.amount))
        for t in all_wtx
        if t.tx_type == "PAYOUT" and t.status in ("PENDING", "PENDING_SECOND_APPROVAL")
    )
    total_fees = sum(
        abs(int(t.amount)) for t in all_wtx if t.tx_type in ("LISTING_FEE", "PLATFORM_FEE", "ADMIN_FEE_INCOME")
    )
    admin_fee_income = sum(
        abs(int(t.amount)) for t in all_wtx if t.tx_type == "ADMIN_FEE_INCOME" and t.status == "SETTLED"
    )
    pocket = get_admin_pocket_user(db)
    admin_pocket_balance = int(pocket.wallet_balance or 0) if pocket else 0
    late_orders = list_late_payment_orders(db)[:50]

    entries: list[dict[str, Any]] = []
    for row in rows:
        owner = users.get(row.user_id)
        owner_name = owner.full_name if owner else row.user_id
        if row.tx_type == ORDER_TX_TYPE:
            data = row.bank_info_json or {}
            seller = users.get(str(data.get("seller_id") or ""))
            buyer = users.get(str(data.get("buyer_id") or row.user_id))
            stage = str(data.get("stage") or row.status)
            pay_status = str(data.get("payment_status") or "PENDING")
            is_direct = str(data.get("settlement_mode") or "") == "DIRECT"
            items = data.get("items_json") or []
            title = items[0].get("title", "Transaksi") if items else "Transaksi"
            entries.append(
                {
                    "id": row.id,
                    "created_at": row.created_at.isoformat() + "Z",
                    "order_code": row.order_code,
                    "tx_type": "ORDER",
                    "description": f"{title} ({stage})",
                    "debit": buyer.full_name if buyer else owner_name,
                    "credit": seller.full_name if seller else ("Saldo penjual" if is_direct else "Dana order lama"),
                    "amount": int(data.get("total_amount") or 0),
                    "status": "FLAGGED"
                    if pay_status == "LATE_PAID_NEEDS_REFUND"
                    else "MATCHED"
                    if stage == "COMPLETED" or is_direct and pay_status == "PAID"
                    else "PENDING",
                    "raw_status": stage,
                    "user_name": buyer.full_name if buyer else owner_name,
                }
            )
            continue

        if row.tx_type == "WALLET_TOPUP":
            debit, credit = "Top Up Masuk", owner_name
        elif row.tx_type == "PAYOUT":
            bank = row.bank_info_json or {}
            debit = owner_name
            credit = str(bank.get("bank_name") or "Rekening Bank")
        elif row.tx_type == "ORDER_PAYMENT":
            debit, credit = owner_name, "Pembayaran pesanan"
        elif row.tx_type == "SALE_CREDIT":
            debit, credit = "Pembayaran pembeli", owner_name
        elif row.tx_type == "ESCROW_HOLD":
            debit, credit = (owner_name, "Dana order lama") if row.amount < 0 else ("Dana order lama", owner_name)
        elif row.tx_type == "ESCROW_RELEASE":
            debit, credit = "Dana order lama", owner_name
        elif row.tx_type in ("LISTING_FEE", "PLATFORM_FEE"):
            debit, credit = owner_name, "Kantong Admin"
        elif row.tx_type == "ADMIN_FEE_INCOME":
            debit, credit = "Potongan Web", f"Kantong Admin ({owner_name})"
        elif row.tx_type == "OPENING_BALANCE":
            debit, credit = "Saldo Awal", owner_name
        else:
            debit, credit = owner_name, "SECOND"

        mapped_status = (
            "MATCHED"
            if row.status in ("SETTLED", "COMPLETED")
            else "FLAGGED"
            if row.status in ("FAILED", "REJECTED", "LATE_PAID_NEEDS_REFUND")
            else "PENDING"
        )
        entries.append(
            {
                "id": row.id,
                "created_at": row.created_at.isoformat() + "Z",
                "order_code": row.order_code,
                "tx_type": row.tx_type,
                "description": row.description,
                "debit": debit,
                "credit": credit,
                "amount": abs(int(row.amount)),
                "signed_amount": int(row.amount),
                "status": mapped_status,
                "raw_status": row.status,
                "user_name": owner_name,
            }
        )

    return {
        "summary": {
            "total_user_balance": sum(int(u.wallet_balance or 0) for u in regular_users),
            "total_held_escrow": sum(int(u.held_balance or 0) for u in regular_users),
            "total_topup": total_topup,
            "total_topup_pending": total_topup_pending,
            "total_payout_completed": total_payout_completed,
            "total_payout_pending": total_payout_pending,
            "total_fees": total_fees,
            "admin_fee_income": admin_fee_income,
            "admin_pocket_balance": admin_pocket_balance,
            "admin_pocket_username": pocket.username if pocket else None,
            "late_paid_count": len(late_orders),
        },
        "entries": entries,
        "late_paid_needs_refund": [
            {
                "order_id": o.id,
                "order_code": o.order_code,
                "provider_reference": o.payment_reference,
                "buyer_id": o.buyer_id,
                "total_amount": o.total_amount,
            }
            for o in late_orders
        ],
    }


def get_delta_sync(_db: Session, *, after_seq_id: int = 0, limit: int = 100) -> dict[str, Any]:
    rows = list_events_after(_db, after_seq_id=after_seq_id, limit=limit)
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


def list_audit_logs(_db: Session, *, limit: int = 100) -> list[dict[str, Any]]:
    rows = list_recent_events(_db, limit=limit)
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
