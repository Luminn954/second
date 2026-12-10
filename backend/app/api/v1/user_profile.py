from __future__ import annotations

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.auth import (
    AddressCreateRequest,
    BankAccountCreateRequest,
    KycSubmitRequest,
    ProfileUpdateRequest,
    SellerPermissionApplyRequest,
)
from app.services.auth_service import (
    add_user_address,
    add_user_bank_account,
    request_seller_permission,
    serialize_seller_permission,
    serialize_user,
    submit_user_kyc,
    update_user_profile,
)
from app.services.upload_service import process_and_store_image

router = APIRouter(prefix="/user", tags=["User Profile, KYC & Uploads"])


@router.get("/me")
def api_user_me(user: User = Depends(get_current_user)):
    return ok(serialize_user(user))


@router.patch("/me")
def api_user_update_me(
    req: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(update_user_profile(db, user, req))


@router.get("/addresses")
def api_list_addresses(user: User = Depends(get_current_user)):
    return ok(list(user.addresses_json or []))


@router.post("/addresses", status_code=201)
def api_create_address(
    req: AddressCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(add_user_address(db, user, req))


@router.get("/bank-accounts")
def api_list_bank_accounts(user: User = Depends(get_current_user)):
    banks = []
    for b in list(user.bank_accounts_json or []):
        banks.append({k: v for k, v in b.items() if k != "account_number_encrypted"})
    return ok(banks)


@router.post("/bank-accounts", status_code=201)
def api_create_bank_account(
    req: BankAccountCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(add_user_bank_account(db, user, req))


@router.get("/kyc")
def api_get_my_kyc(user: User = Depends(get_current_user)):
    kyc = user.kyc_json
    if not kyc:
        return ok(None)
    return ok(
        {
            "id": kyc.get("id"),
            "status": kyc.get("status"),
            "id_card_masked": kyc.get("id_card_masked"),
            "full_name_on_id": kyc.get("full_name_on_id"),
            "rejection_reason": kyc.get("rejection_reason"),
            "submitted_at": kyc.get("submitted_at"),
        }
    )


@router.post("/kyc", status_code=201)
def api_submit_kyc(
    req: KycSubmitRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(submit_user_kyc(db, user, req))


@router.get("/seller-permission")
def api_get_seller_permission(user: User = Depends(get_current_user)):
    return ok(serialize_seller_permission(user))


@router.post("/seller-permission", status_code=201)
def api_request_seller_permission(
    req: SellerPermissionApplyRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(request_seller_permission(db, user, req))


@router.post("/uploads/image", status_code=201)
async def api_upload_image(
    file: UploadFile = File(...),
    purpose: str = Query(default="listings", pattern=r"^(listings|kyc|disputes|avatars)$"),
    user: User = Depends(get_current_user),
):
    data = await process_and_store_image(file, subfolder=purpose, actor_id=user.id)
    data["uploaded_by"] = user.id
    return ok(data)
