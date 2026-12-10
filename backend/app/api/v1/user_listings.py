from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.errors import ForbiddenError
from app.core.responses import ok
from app.db.models import User
from app.db.session import get_db
from app.schemas.catalog import (
    ListingCreateRequest,
    ListingUpdateRequest,
    ReportCreateRequest,
)
from app.services.catalog_service import (
    activate_listing_dev_by_seller,
    create_listing,
    create_user_report,
    get_seller_listing_detail,
    list_saved_listings,
    list_seller_listings,
    mark_listing_sold,
    toggle_saved_listing,
    update_listing,
)

router = APIRouter(tags=["User Listings, Wishlist & Reports"])


@router.get("/user/listings")
def api_my_listings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(list_seller_listings(db, user.id))


@router.post("/user/listings", status_code=201)
@router.post("/listings", status_code=201)
def api_create_listing(
    req: ListingCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(create_listing(db, user, req))


@router.get("/user/listings/{listing_id}")
def api_my_listing_detail(
    listing_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(get_seller_listing_detail(db, user.id, listing_id))


@router.patch("/user/listings/{listing_id}")
def api_update_listing(
    listing_id: str,
    req: ListingUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(update_listing(db, user, listing_id, req))


@router.post("/user/listings/{listing_id}/sold")
def api_mark_listing_sold(
    listing_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(mark_listing_sold(db, user, listing_id))


@router.post("/user/listings/{listing_id}/activate-dev")
def api_activate_listing_dev(
    listing_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if get_settings().app_env.lower() == "production":
        raise ForbiddenError("Endpoint aktivasi cepat hanya tersedia di mode development.", code="DEV_ONLY")
    return ok(activate_listing_dev_by_seller(db, user, listing_id))


@router.get("/user/saved")
def api_list_saved(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok(list_saved_listings(db, user.id))


@router.post("/user/saved/{listing_id}/toggle")
def api_toggle_saved(
    listing_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(toggle_saved_listing(db, user.id, listing_id))


@router.post("/user/reports", status_code=201)
def api_create_report(
    req: ReportCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return ok(create_user_report(db, user, req))
