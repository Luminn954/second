from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=3, max_length=128)
    email: str | None = Field(default=None, max_length=191)
    phone: str | None = Field(default=None, max_length=32)
    city: str = Field(default="Jakarta Selatan", max_length=100)
    device_label: str | None = Field(default="Web Browser", max_length=120)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=191, description="Username, email, or phone")
    password: str = Field(..., min_length=1, max_length=128)
    device_label: str | None = Field(default="Web Browser", max_length=120)


class StaffLoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=191, description="Staff username or email")
    password: str = Field(..., min_length=1, max_length=128)
    totp_code: str | None = Field(default=None, max_length=12)
    device_label: str | None = Field(default="App Pengelola", max_length=120)


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: str | None = None


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    email: str | None = Field(default=None, max_length=191)
    phone: str | None = Field(default=None, max_length=32)
    avatar_url: str | None = Field(default=None, max_length=512)


class AddressCreateRequest(BaseModel):
    label: str = Field(default="Rumah", max_length=64)
    recipient_name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=32)
    address_line: str = Field(..., min_length=5, max_length=500)
    city: str = Field(..., min_length=2, max_length=100)
    province: str = Field(default="DKI Jakarta", max_length=100)
    postal_code: str = Field(default="12190", max_length=16)
    is_default_shipping: bool = False
    is_default_pickup: bool = False


class BankAccountCreateRequest(BaseModel):
    bank_code: str = Field(..., min_length=2, max_length=32)
    bank_name: str = Field(..., min_length=2, max_length=100)
    account_holder_name: str = Field(..., min_length=2, max_length=120)
    account_number: str = Field(..., min_length=6, max_length=32)
    is_primary: bool = True


class KycSubmitRequest(BaseModel):
    id_card_number: str = Field(..., min_length=12, max_length=24)
    full_name_on_id: str = Field(..., min_length=2, max_length=120)
    id_card_image_path: str = Field(..., min_length=3, max_length=512)
    selfie_image_path: str = Field(..., min_length=3, max_length=512)


class StaffCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    email: str = Field(..., min_length=5, max_length=191)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    role: Literal["SUPER_ADMIN", "MODERATOR", "CS_DISPUTE", "FINANCE"]


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class SellerPermissionApplyRequest(BaseModel):
    store_name: str = Field(default="", max_length=120)
    reason: str = Field(default="", max_length=500)
    city: str = Field(default="", max_length=100)
