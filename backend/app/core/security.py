from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
import pyotp
from cryptography.fernet import Fernet
from pwdlib import PasswordHash

from app.core.config import get_settings
from app.core.errors import UnauthorizedError

password_hasher = PasswordHash.recommended()


def utcnow() -> datetime:
    """Returns naive UTC datetime matching MySQL DATETIME storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def hash_password(plain: str) -> str:
    return password_hasher.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return password_hasher.verify(plain, hashed)
    except Exception:
        return False


def generate_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_user_access_token(*, user_id: str, username: str, role: str = "USER") -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "username": username,
        "role": role,
        "aud": "user",
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_user_secret, algorithm=settings.jwt_algorithm)


def decode_user_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_user_secret,
            algorithms=[settings.jwt_algorithm],
            audience="user",
        )
        if payload.get("typ") != "access":
            raise UnauthorizedError("Tipe token tidak valid.")
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Token akses sudah kedaluwarsa.", code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Token pengguna tidak valid.", code="INVALID_TOKEN") from exc


def create_staff_access_token(*, staff_id: str, username: str, role: str) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": staff_id,
        "username": username,
        "role": role,
        "aud": "staff",
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int(
            (now + timedelta(minutes=settings.staff_access_token_expire_minutes)).timestamp()
        ),
    }
    return jwt.encode(payload, settings.jwt_staff_secret, algorithm=settings.jwt_algorithm)


def decode_staff_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_staff_secret,
            algorithms=[settings.jwt_algorithm],
            audience="staff",
        )
        if payload.get("typ") != "access":
            raise UnauthorizedError("Tipe token staff tidak valid.")
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Token staff sudah kedaluwarsa.", code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Token staff tidak valid.", code="INVALID_TOKEN") from exc


def _get_fernet() -> Fernet:
    settings = get_settings()
    if settings.pii_encryption_key.strip():
        key = settings.pii_encryption_key.strip().encode("utf-8")
    else:
        if settings.app_env.lower() == "production":
            raise RuntimeError("PII_ENCRYPTION_KEY is mandatory in production.")
        digest = hashlib.sha256(settings.dev_pii_fallback_seed.encode("utf-8")).digest()
        key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def create_signed_private_file_token(
    storage_path: str,
    *,
    actor_id: str,
    ttl_seconds: int | None = None,
) -> str:
    settings = get_settings()
    ttl = ttl_seconds or settings.private_url_ttl_seconds
    now = datetime.now(timezone.utc)
    payload = {
        "path": storage_path,
        "actor": actor_id,
        "aud": "private-file",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl)).timestamp()),
    }
    signing_key = settings.pii_encryption_key.strip() or settings.dev_pii_fallback_seed
    return jwt.encode(payload, signing_key, algorithm=settings.jwt_algorithm)


def verify_signed_private_file_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    signing_key = settings.pii_encryption_key.strip() or settings.dev_pii_fallback_seed
    try:
        return jwt.decode(
            token,
            signing_key,
            algorithms=[settings.jwt_algorithm],
            audience="private-file",
        )
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Signed URL sudah kedaluwarsa.", code="SIGNED_URL_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Signed URL tidak valid.", code="SIGNED_URL_INVALID") from exc


def encrypt_pii(plaintext: str) -> str:
    return _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_pii(ciphertext: str) -> str:
    return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")


def mask_account_number(account_number: str) -> str:
    digits = "".join(ch for ch in account_number if ch.isdigit())
    tail = digits[-4:] if len(digits) >= 4 else digits
    return f"****{tail}"


def mask_id_card(nik: str) -> str:
    digits = "".join(ch for ch in nik if ch.isdigit())
    if len(digits) <= 8:
        return f"****{digits[-4:]}"
    return f"{digits[:4]}********{digits[-4:]}"


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def verify_totp_code(secret: str, code: str) -> bool:
    try:
        return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)
    except Exception:
        return False


def sign_hmac_payload(raw_body: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def verify_hmac_signature(raw_body: bytes, signature: str | None, secret: str) -> bool:
    if not signature:
        return False
    expected = sign_hmac_payload(raw_body, secret)
    provided = signature.strip()
    if provided.startswith("sha256="):
        provided = provided[7:]
    return hmac.compare_digest(expected, provided)
