from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import NotFoundError
from app.core.responses import ok, paginated
from app.db.models import Category, Listing, User
from app.db.session import get_db
from app.services.catalog_service import (
    get_public_listing,
    list_public_catalog,
    serialize_listing,
)

router = APIRouter(tags=["Public Catalog"])


@router.get("/public/categories")
def api_public_categories(db: Session = Depends(get_db)):
    cats = (
        db.execute(
            select(Category)
            .where(Category.is_active.is_(True))
            .order_by(Category.sort_order.asc(), Category.name.asc())
        )
        .scalars()
        .all()
    )
    return ok([{"id": c.id, "slug": c.slug, "name": c.name} for c in cats])


@router.get("/public/listings")
@router.get("/listings")
def api_public_listings(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    city: str | None = Query(default=None),
    condition: str | None = Query(default=None),
    min_price: int | None = Query(default=None, ge=0),
    max_price: int | None = Query(default=None, ge=0),
    negotiable: bool | None = Query(default=None),
    sort: str = Query(default="newest", pattern=r"^(newest|price_asc|price_desc|popular)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    items, total = list_public_catalog(
        db,
        q=q,
        category=category,
        city=city,
        condition=condition,
        min_price=min_price,
        max_price=max_price,
        negotiable=negotiable,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    return paginated(items, total=total, page=page, page_size=page_size)


@router.get("/public/listings/{listing_id}")
@router.get("/listings/{listing_id}")
def api_public_listing_detail(listing_id: str, db: Session = Depends(get_db)):
    return ok(get_public_listing(db, listing_id, increment_views=True))


@router.get("/public/sellers/{username}")
def api_public_seller_profile(username: str, db: Session = Depends(get_db)):
    seller = db.execute(
        select(User).where(User.username == username.strip().lower(), User.role == "USER")
    ).scalar_one_or_none()
    if seller is None or seller.status == "BANNED":
        raise NotFoundError("Profil penjual tidak ditemukan.", code="SELLER_NOT_FOUND")
    active_listings = db.execute(
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(Listing.seller_id == seller.id, Listing.status == "ACTIVE")
    ).scalars().all()
    sold_count = int(
        db.execute(
            select(func.count(Listing.id)).where(Listing.seller_id == seller.id, Listing.status == "SOLD")
        ).scalar_one()
    )
    return ok(
        {
            "id": seller.id,
            "username": seller.username,
            "name": seller.full_name,
            "city": seller.city,
            "avatar_url": seller.avatar_url,
            "verified_kyc": seller.verified_kyc,
            "sold_count": sold_count,
            "joined_at": seller.created_at.isoformat() + "Z",
            "active_listings": [serialize_listing(item) for item in active_listings],
        }
    )
