from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import parse_if_match_version, require_permission
from app.core.responses import ok
from app.db.models import Dispute, Listing, Order, Setting, User, WalletTransaction
from app.db.session import get_db
from app.schemas.admin import (
    DisputeResolveRequest,
    KycDecisionRequest,
    ListingModerationDecisionRequest,
    PayoutDecisionRequest,
    PlatformSettingUpdateRequest,
    UserModerationRequest,
)
from app.schemas.auth import StaffCreateRequest
from app.schemas.catalog import CategoryCreateRequest
from app.services.admin_service import (
    create_category_by_staff,
    decide_kyc,
    decide_payout_by_staff,
    get_admin_dashboard,
    get_delta_sync,
    list_audit_logs,
    list_pending_kyc,
    moderate_listing,
    moderate_user_by_staff,
    resolve_dispute_by_staff,
    update_platform_setting,
    view_kyc_detail,
)
from app.services.auth_service import create_staff_account, serialize_user
from app.services.backup_service import create_mysql_backup
from app.services.catalog_service import serialize_listing
from app.services.dispute_service import serialize_dispute

router = APIRouter(prefix="/admin", tags=["App Pengelola (Admin & Staff)"])


@router.get("/dashboard")
def api_admin_dashboard(
    staff: User = Depends(require_permission("dashboard:read")),
    db: Session = Depends(get_db),
):
    data = get_admin_dashboard(db)
    data["viewer"] = {"id": staff.id, "username": staff.username, "role": staff.role}
    return ok(data)


@router.get("/listings")
def api_admin_listings(
    status: str | None = Query(default="PENDING_REVIEW"),
    _staff: User = Depends(require_permission("listings:moderate")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .order_by(desc(Listing.created_at))
    )
    if status:
        stmt = stmt.where(Listing.status == status)
    return ok([serialize_listing(r) for r in db.execute(stmt.limit(100)).scalars().all()])


@router.post("/listings/{listing_id}/moderate")
def api_moderate_listing(
    listing_id: str,
    req: ListingModerationDecisionRequest,
    if_match: int | None = Depends(parse_if_match_version),
    staff: User = Depends(require_permission("listings:moderate")),
    db: Session = Depends(get_db),
):
    return ok(moderate_listing(db, staff, listing_id, req, if_match_version=if_match))


@router.get("/kyc")
def api_admin_list_kyc(
    _staff: User = Depends(require_permission("kyc:review")),
    db: Session = Depends(get_db),
):
    return ok(list_pending_kyc(db))


@router.get("/kyc/{user_id}")
def api_admin_view_kyc(
    user_id: str,
    staff: User = Depends(require_permission("kyc:view_pii")),
    db: Session = Depends(get_db),
):
    return ok(view_kyc_detail(db, staff, user_id))


@router.post("/kyc/{user_id}/decide")
def api_admin_decide_kyc(
    user_id: str,
    req: KycDecisionRequest,
    staff: User = Depends(require_permission("kyc:review")),
    db: Session = Depends(get_db),
):
    return ok(decide_kyc(db, staff, user_id, req))


@router.get("/disputes")
def api_admin_list_disputes(
    status: str | None = Query(default=None),
    _staff: User = Depends(require_permission("disputes:read")),
    db: Session = Depends(get_db),
):
    stmt = select(Dispute).order_by(desc(Dispute.created_at))
    if status:
        stmt = stmt.where(Dispute.status == status)
    return ok([serialize_dispute(r) for r in db.execute(stmt.limit(100)).scalars().all()])


@router.post("/disputes/{dispute_id}/resolve")
def api_admin_resolve_dispute(
    dispute_id: str,
    req: DisputeResolveRequest,
    if_match: int | None = Depends(parse_if_match_version),
    staff: User = Depends(require_permission("disputes:resolve")),
    db: Session = Depends(get_db),
):
    return ok(resolve_dispute_by_staff(db, staff, dispute_id, req, if_match_version=if_match))


@router.get("/payouts")
def api_admin_list_payouts(
    status: str | None = Query(default=None),
    _staff: User = Depends(require_permission("finance:read")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(WalletTransaction)
        .where(WalletTransaction.tx_type == "PAYOUT")
        .order_by(desc(WalletTransaction.created_at))
    )
    if status:
        stmt = stmt.where(WalletTransaction.status == status)
    rows = db.execute(stmt.limit(100)).scalars().all()
    return ok(
        [
            {
                "id": p.id,
                "seller_id": p.user_id,
                "amount": abs(p.amount),
                "status": p.status,
                "bank_info": p.bank_info_json,
                "maker_staff_id": p.maker_staff_id,
                "checker_staff_id": p.checker_staff_id,
                "version": p.version,
                "created_at": p.created_at.isoformat() + "Z",
            }
            for p in rows
        ]
    )


@router.post("/payouts/{payout_id}/decide")
def api_admin_decide_payout(
    payout_id: str,
    req: PayoutDecisionRequest,
    if_match: int | None = Depends(parse_if_match_version),
    staff: User = Depends(require_permission("payouts:approve")),
    db: Session = Depends(get_db),
):
    return ok(decide_payout_by_staff(db, staff, payout_id, req, if_match_version=if_match))


@router.get("/ledger/reconciliation")
def api_admin_reconciliation(
    _staff: User = Depends(require_permission("finance:read")),
    db: Session = Depends(get_db),
):
    late_orders = (
        db.execute(
            select(Order)
            .where(Order.payment_status == "LATE_PAID_NEEDS_REFUND")
            .order_by(desc(Order.updated_at))
            .limit(50)
        )
        .scalars()
        .all()
    )
    return ok(
        {
            "late_paid_needs_refund": [
                {
                    "order_id": o.id,
                    "order_code": o.order_code,
                    "provider_reference": o.payment_reference,
                    "buyer_id": o.buyer_id,
                    "total_amount": o.total_amount,
                }
                for o in late_orders
            ]
        }
    )


@router.get("/users")
def api_admin_list_users(
    _staff: User = Depends(require_permission("users:moderate")),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(User).order_by(desc(User.created_at)).limit(100)).scalars().all()
    return ok([serialize_user(u) for u in rows])


@router.post("/users/{user_id}/moderate")
def api_admin_moderate_user(
    user_id: str,
    req: UserModerationRequest,
    staff: User = Depends(require_permission("users:moderate")),
    db: Session = Depends(get_db),
):
    return ok(moderate_user_by_staff(db, staff, user_id, req))


@router.post("/categories", status_code=201)
def api_admin_create_category(
    req: CategoryCreateRequest,
    staff: User = Depends(require_permission("categories:manage")),
    db: Session = Depends(get_db),
):
    return ok(create_category_by_staff(db, staff, req))


@router.get("/settings")
def api_admin_list_settings(
    _staff: User = Depends(require_permission("settings:manage")),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(Setting)).scalars().all()
    return ok([{"key": r.setting_key, "value": r.setting_value_json, "description": r.description} for r in rows])


@router.put("/settings/{key}")
def api_admin_update_setting(
    key: str,
    req: PlatformSettingUpdateRequest,
    staff: User = Depends(require_permission("settings:manage")),
    db: Session = Depends(get_db),
):
    return ok(update_platform_setting(db, staff, key, req))


@router.post("/staff", status_code=201)
def api_admin_create_staff(
    req: StaffCreateRequest,
    staff: User = Depends(require_permission("staff:manage")),
    db: Session = Depends(get_db),
):
    return ok(create_staff_account(db, staff, req))


@router.get("/audit-logs")
def api_admin_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    _staff: User = Depends(require_permission("audit:read")),
    db: Session = Depends(get_db),
):
    return ok(list_audit_logs(db, limit=limit))


@router.get("/sync/delta")
def api_admin_delta_sync(
    after_seq_id: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    _staff: User = Depends(require_permission("sync:read")),
    db: Session = Depends(get_db),
):
    return ok(get_delta_sync(db, after_seq_id=after_seq_id, limit=limit))


@router.post("/backup")
def api_admin_backup_database(
    _staff: User = Depends(require_permission("settings:manage")),
):
    return ok(create_mysql_backup(max_keep=20))
