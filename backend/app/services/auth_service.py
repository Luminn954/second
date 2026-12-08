from __future__ import annotations

from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import (
    create_staff_access_token,
    create_user_access_token,
    encrypt_pii,
    generate_opaque_token,
    hash_password,
    hash_token,
    mask_account_number,
    mask_id_card,
    utcnow,
    verify_password,
)
from app.db.base import new_id
from app.db.models import STAFF_ROLES, User
from app.schemas.auth import (
    AddressCreateRequest,
    BankAccountCreateRequest,
    KycSubmitRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    StaffCreateRequest,
    StaffLoginRequest,
)
from app.services.outbox_service import record_event


def serialize_user(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "phone": user.phone,
        "full_name": user.full_name,
        "name": user.full_name,
        "city": user.city,
        "avatar_url": user.avatar_url,
        "role": user.role,
        "status": user.status,
        "verified_kyc": user.verified_kyc,
        "wallet_balance": user.wallet_balance,
        "held_balance": user.held_balance,
        "created_at": user.created_at.isoformat() + "Z",
    }


def _issue_user_tokens(db: Session, user: User) -> dict[str, Any]:
    settings = get_settings()
    access = create_user_access_token(user_id=user.id, username=user.username, role=user.role)
    raw_refresh = generate_opaque_token(36)
    user.refresh_token_hash = hash_token(raw_refresh)
    db.flush()
    return {
        "token_type": "bearer",
        "access_token": access,
        "refresh_token": raw_refresh,
        "expires_in": settings.access_token_expire_minutes * 60,
        "audience": "user",
        "user": serialize_user(user),
    }


def _issue_staff_tokens(db: Session, staff: User) -> dict[str, Any]:
    settings = get_settings()
    access = create_staff_access_token(staff_id=staff.id, username=staff.username, role=staff.role)
    raw_refresh = generate_opaque_token(36)
    staff.refresh_token_hash = hash_token(raw_refresh)
    db.flush()
    return {
        "token_type": "bearer",
        "access_token": access,
        "refresh_token": raw_refresh,
        "expires_in": settings.staff_access_token_expire_minutes * 60,
        "audience": "staff",
        "staff": serialize_user(staff),
    }


def register_user(db: Session, req: RegisterRequest) -> dict[str, Any]:
    username = req.username.strip().lower()
    email = req.email.strip().lower() if req.email else None
    phone = req.phone.strip() if req.phone else None

    conds = [User.username == username]
    if email:
        conds.append(User.email == email)
    if phone:
        conds.append(User.phone == phone)
    if db.execute(select(User).where(or_(*conds))).scalar_one_or_none() is not None:
        raise ConflictError("Username, email, atau nomor HP sudah terdaftar.", code="ACCOUNT_EXISTS")

    user = User(
        id=new_id("usr"),
        username=username,
        email=email,
        phone=phone,
        password_hash=hash_password(req.password),
        full_name=req.full_name.strip(),
        city=req.city.strip() or "Jakarta Selatan",
        role="USER",
        status="ACTIVE",
        verified_kyc=False,
        addresses_json=[],
        bank_accounts_json=[],
        wallet_balance=0,
    )
    db.add(user)
    db.flush()
    tokens = _issue_user_tokens(db, user)
    db.commit()
    return tokens


def login_user(db: Session, req: LoginRequest) -> dict[str, Any]:
    ident = req.identifier.strip().lower()
    user = db.execute(
        select(User).where(
            User.role == "USER",
            or_(User.username == ident, User.email == ident, User.phone == req.identifier.strip()),
        )
    ).scalar_one_or_none()
    if user is None or not verify_password(req.password, user.password_hash):
        raise UnauthorizedError("Username/email atau password salah.", code="INVALID_CREDENTIALS")
    if user.status != "ACTIVE":
        raise ForbiddenError(f"Akun sedang berstatus {user.status}.", code="ACCOUNT_RESTRICTED")
    tokens = _issue_user_tokens(db, user)
    db.commit()
    return tokens


def refresh_user_token(db: Session, refresh_token: str) -> dict[str, Any]:
    user = db.execute(
        select(User)
        .where(User.role == "USER", User.refresh_token_hash == hash_token(refresh_token))
        .with_for_update()
    ).scalar_one_or_none()
    if user is None or user.status != "ACTIVE":
        raise UnauthorizedError("Refresh token tidak valid atau kedaluwarsa.", code="INVALID_REFRESH")
    tokens = _issue_user_tokens(db, user)
    db.commit()
    return tokens


def logout_user(db: Session, user: User) -> None:
    user.refresh_token_hash = None
    db.commit()


def login_staff(db: Session, req: StaffLoginRequest) -> dict[str, Any]:
    ident = req.identifier.strip().lower()
    staff = db.execute(
        select(User).where(
            User.role.in_(list(STAFF_ROLES)),
            or_(User.username == ident, User.email == ident),
        )
    ).scalar_one_or_none()
    if staff is None or not verify_password(req.password, staff.password_hash):
        raise UnauthorizedError("Kredensial staff salah.", code="INVALID_STAFF_CREDENTIALS")
    if staff.status != "ACTIVE":
        raise ForbiddenError("Akun staff dinonaktifkan.", code="STAFF_DISABLED")
    tokens = _issue_staff_tokens(db, staff)
    record_event(
        db,
        actor_id=staff.id,
        actor_role=staff.role,
        action="STAFF_LOGIN",
        entity_type="user",
        entity_id=staff.id,
        detail=f"Staff {staff.username} login ke App Pengelola",
    )
    db.commit()
    return tokens


def refresh_staff_token(db: Session, refresh_token: str) -> dict[str, Any]:
    staff = db.execute(
        select(User)
        .where(User.role.in_(list(STAFF_ROLES)), User.refresh_token_hash == hash_token(refresh_token))
        .with_for_update()
    ).scalar_one_or_none()
    if staff is None or staff.status != "ACTIVE":
        raise UnauthorizedError("Refresh token staff tidak valid.", code="INVALID_REFRESH")
    tokens = _issue_staff_tokens(db, staff)
    db.commit()
    return tokens


def create_staff_account(db: Session, admin: User, req: StaffCreateRequest) -> dict[str, Any]:
    username = req.username.strip().lower()
    email = req.email.strip().lower()
    if db.execute(
        select(User).where(or_(User.username == username, User.email == email))
    ).scalar_one_or_none():
        raise ConflictError("Username atau email sudah digunakan.", code="STAFF_EXISTS")
    staff = User(
        id=new_id("stf"),
        username=username,
        email=email,
        password_hash=hash_password(req.password),
        full_name=req.full_name.strip(),
        role=req.role,
        status="ACTIVE",
    )
    db.add(staff)
    db.flush()
    record_event(
        db,
        actor_id=admin.id,
        actor_role=admin.role,
        action="CREATE_STAFF",
        entity_type="user",
        entity_id=staff.id,
        detail=f"Buat akun staff {staff.username} ({staff.role})",
    )
    db.commit()
    return serialize_user(staff)


def update_user_profile(db: Session, user: User, req: ProfileUpdateRequest) -> dict[str, Any]:
    if req.full_name is not None:
        user.full_name = req.full_name.strip()
    if req.city is not None:
        user.city = req.city.strip()
    if req.email is not None:
        email = req.email.strip().lower()
        if db.execute(select(User).where(User.email == email, User.id != user.id)).scalar_one_or_none():
            raise ConflictError("Email sudah dipakai akun lain.", code="EMAIL_IN_USE")
        user.email = email
    if req.phone is not None:
        phone = req.phone.strip()
        if db.execute(select(User).where(User.phone == phone, User.id != user.id)).scalar_one_or_none():
            raise ConflictError("Nomor HP sudah dipakai akun lain.", code="PHONE_IN_USE")
        user.phone = phone
    if req.avatar_url is not None:
        user.avatar_url = req.avatar_url.strip()
    user.version += 1
    db.commit()
    return serialize_user(user)


def add_user_address(db: Session, user: User, req: AddressCreateRequest) -> dict[str, Any]:
    addrs = list(user.addresses_json or [])
    if req.is_default_shipping:
        for a in addrs:
            a["is_default_shipping"] = False
    if req.is_default_pickup:
        for a in addrs:
            a["is_default_pickup"] = False
    entry = {
        "id": new_id("addr"),
        "label": req.label,
        "recipient_name": req.recipient_name,
        "phone": req.phone,
        "address_line": req.address_line,
        "city": req.city,
        "province": req.province,
        "postal_code": req.postal_code,
        "is_default_shipping": req.is_default_shipping,
        "is_default_pickup": req.is_default_pickup,
    }
    addrs.append(entry)
    user.addresses_json = addrs
    user.version += 1
    db.commit()
    return entry


def add_user_bank_account(db: Session, user: User, req: BankAccountCreateRequest) -> dict[str, Any]:
    banks = list(user.bank_accounts_json or [])
    if req.is_primary:
        for b in banks:
            b["is_primary"] = False
    entry = {
        "id": new_id("bank"),
        "bank_code": req.bank_code.upper(),
        "bank_name": req.bank_name.strip(),
        "account_holder_name": req.account_holder_name.strip(),
        "account_number_encrypted": encrypt_pii(req.account_number.strip()),
        "account_number_masked": mask_account_number(req.account_number),
        "is_verified": user.verified_kyc,
        "is_primary": req.is_primary,
    }
    banks.append(entry)
    user.bank_accounts_json = banks
    user.version += 1
    db.commit()
    return {k: v for k, v in entry.items() if k != "account_number_encrypted"}


def submit_user_kyc(db: Session, user: User, req: KycSubmitRequest) -> dict[str, Any]:
    curr = user.kyc_json or {}
    if curr.get("status") == "PENDING":
        raise ConflictError("Pengajuan KYC sebelumnya masih diproses.", code="KYC_ALREADY_PENDING")
    kyc_id = new_id("kyc")
    kyc_data = {
        "id": kyc_id,
        "id_card_number_encrypted": encrypt_pii(req.id_card_number.strip()),
        "id_card_masked": mask_id_card(req.id_card_number),
        "full_name_on_id": req.full_name_on_id.strip(),
        "id_card_image_path": req.id_card_image_path.strip(),
        "selfie_image_path": req.selfie_image_path.strip(),
        "status": "PENDING",
        "rejection_reason": None,
        "submitted_at": utcnow().isoformat() + "Z",
    }
    user.kyc_json = kyc_data
    user.version += 1
    record_event(
        db,
        actor_id=user.id,
        actor_role=user.role,
        action="KYC_SUBMITTED",
        entity_type="kyc",
        entity_id=user.id,
        detail=f"User {user.username} mengajukan verifikasi KYC",
        metadata={"kyc_id": kyc_id},
        channel="staff",
    )
    db.commit()
    return {
        "id": kyc_id,
        "user_id": user.id,
        "status": "PENDING",
        "id_card_masked": kyc_data["id_card_masked"],
        "full_name_on_id": kyc_data["full_name_on_id"],
        "submitted_at": kyc_data["submitted_at"],
    }
