from __future__ import annotations

from collections.abc import Callable

from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.permissions import has_permission
from app.core.security import decode_staff_access_token, decode_user_access_token
from app.db.models import STAFF_ROLES, User
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Bearer token user diperlukan.", code="AUTH_REQUIRED")
    payload = decode_user_access_token(credentials.credentials)
    user = db.get(User, payload["sub"])
    if user is None or user.role != "USER":
        raise UnauthorizedError("Akun pengguna tidak ditemukan.", code="USER_NOT_FOUND")
    if user.status == "BANNED":
        raise ForbiddenError("Akun kamu telah diblokir oleh Admin SECOND®.", code="ACCOUNT_RESTRICTED")
    if user.status == "SUSPENDED":
        raise ForbiddenError("Akun kamu sedang ditangguhkan sementara oleh Admin SECOND®.", code="ACCOUNT_RESTRICTED")
    if user.status != "ACTIVE":
        raise ForbiddenError(f"Akun pengguna berstatus {user.status}.", code="ACCOUNT_RESTRICTED")
    return user


def get_current_staff(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Bearer token staff diperlukan.", code="STAFF_AUTH_REQUIRED")
    payload = decode_staff_access_token(credentials.credentials)
    staff = db.get(User, payload["sub"])
    if staff is None or staff.role not in STAFF_ROLES:
        raise UnauthorizedError("Akun staff tidak ditemukan.", code="STAFF_NOT_FOUND")
    if staff.status != "ACTIVE":
        raise ForbiddenError("Akun staff tidak aktif.", code="STAFF_DISABLED")
    return staff


def require_permission(permission: str) -> Callable[[User], User]:
    def _checker(staff: User = Depends(get_current_staff)) -> User:
        if not has_permission(staff.role, permission):
            raise ForbiddenError(
                f"Peran '{staff.role}' tidak memiliki izin '{permission}'.",
                code="INSUFFICIENT_PERMISSION",
            )
        return staff

    return _checker


def get_idempotency_key(
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> str | None:
    return idempotency_key.strip() if idempotency_key else None


def parse_if_match_version(
    if_match: str | None = Header(default=None, alias="If-Match"),
) -> int | None:
    if not if_match:
        return None
    cleaned = if_match.strip().strip('"').lstrip("W/").strip('"')
    return int(cleaned) if cleaned.isdigit() else None
