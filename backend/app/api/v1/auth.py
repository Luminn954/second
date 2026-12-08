from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_staff, get_current_user
from app.core.rate_limit import rate_limiter
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RegisterRequest,
    StaffLoginRequest,
)
from app.services.auth_service import (
    login_staff,
    login_user,
    logout_user,
    refresh_staff_token,
    refresh_user_token,
    register_user,
    serialize_user,
)

router = APIRouter(tags=["Authentication (User & Staff)"])


@router.post("/auth/register", status_code=201)
def api_register_user(req: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "local"
    rate_limiter.check(f"register:{ip}", max_requests=20, window_seconds=60)
    return ok(register_user(db, req))


@router.post("/auth/login")
def api_login_user(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "local"
    rate_limiter.check(f"login:{ip}:{req.identifier.lower()}", max_requests=30, window_seconds=60)
    return ok(login_user(db, req))


@router.post("/auth/refresh")
def api_refresh_user(req: RefreshTokenRequest, db: Session = Depends(get_db)):
    return ok(refresh_user_token(db, req.refresh_token))


@router.post("/auth/logout")
def api_logout_user(
    _req: LogoutRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    logout_user(db, user)
    return ok({"logged_out": True})


@router.get("/auth/me")
def api_auth_me(user: User = Depends(get_current_user)):
    return ok(serialize_user(user))


@router.post("/admin/auth/login")
def api_login_staff(req: StaffLoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = request.client.host if request.client else "local"
    rate_limiter.check(f"staff_login:{ip}:{req.identifier.lower()}", max_requests=20, window_seconds=60)
    return ok(login_staff(db, req))


@router.post("/admin/auth/refresh")
def api_refresh_staff(req: RefreshTokenRequest, db: Session = Depends(get_db)):
    return ok(refresh_staff_token(db, req.refresh_token))


@router.get("/admin/auth/me")
def api_staff_me(staff: User = Depends(get_current_staff)):
    return ok(serialize_user(staff))
