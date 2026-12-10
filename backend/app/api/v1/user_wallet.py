from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_idempotency_key
from app.core.config import get_settings
from app.core.errors import ForbiddenError
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.finance import PayoutCreateRequest, WalletTopupDemoRequest, WalletTopupRequest
from app.services.outbox_service import list_recent_events
from app.services.payout_service import get_wallet_summary, request_payout, topup_wallet, topup_wallet_dev

router = APIRouter(prefix="/user", tags=["User Wallet, Payouts & Sync Feed"])


@router.get("/wallet")
def api_wallet_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(get_wallet_summary(db, user))


@router.post("/payouts", status_code=201)
def api_request_payout(
    req: PayoutCreateRequest,
    user: User = Depends(get_current_user),
    idem_key: str | None = Depends(get_idempotency_key),
    db: Session = Depends(get_db),
):
    return ok(request_payout(db, user, req, idempotency_key=idem_key))


@router.post("/wallet/topup", status_code=201)
def api_wallet_topup(
    req: WalletTopupRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(topup_wallet(db, user, req))


@router.post("/wallet/topup-dev")
def api_wallet_topup_dev(
    req: WalletTopupDemoRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if get_settings().app_env.lower() == "production":
        raise ForbiddenError("Endpoint dev top-up tidak tersedia di production.", code="DEV_ONLY")
    return ok(topup_wallet_dev(db, user, req))


@router.get("/sync/events")
def api_user_sync_events(
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = list_recent_events(db, limit=limit)
    return ok(
        [
            {
                "id": str(e.id),
                "source": e.actor_role,
                "title": e.action,
                "detail": e.detail or "",
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "created_at": e.created_at.isoformat() + "Z",
            }
            for e in rows
        ]
    )
