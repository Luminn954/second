from __future__ import annotations

import re
from typing import Any

from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.db.base import new_id
from app.db.models import CartItem, Category, Listing, User, WalletTransaction
from app.schemas.catalog import (
    ListingCreateRequest,
    ListingPhotoInput,
    ListingUpdateRequest,
    ReportCreateRequest,
)
from app.services.outbox_service import record_event
from app.services.settings_service import get_fee_config


def seller_can_sell(seller: User | None) -> bool:
    return bool(seller and seller.status == "ACTIVE" and seller.verified_kyc)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:180] or "barang-bekas"


def _resolve_category(db: Session, ref: str) -> Category:
    cleaned = ref.strip()
    cat = db.execute(
        select(Category).where(
            or_(
                Category.id == cleaned,
                Category.slug == cleaned.lower(),
                func.lower(Category.name) == cleaned.lower(),
            )
        )
    ).scalar_one_or_none()
    if cat is None or not cat.is_active:
        raise ValidationAppError(f"Kategori '{ref}' tidak ditemukan atau nonaktif.", code="INVALID_CATEGORY")
    return cat


def serialize_listing(listing: Listing) -> dict[str, Any]:
    photos = list(listing.photos_json or [])
    primary_url = photos[0]["url"] if photos else ""
    seller_name = listing.seller.full_name if listing.seller else "Penjual Second"
    seller_username = listing.seller.username if listing.seller else ""
    verified_kyc = bool(listing.seller.verified_kyc) if listing.seller else False
    cat_name = listing.category.name if listing.category else ""
    cat_slug = listing.category.slug if listing.category else ""
    return {
        "id": listing.id,
        "title": listing.title,
        "slug": listing.slug,
        "category": cat_name,
        "category_id": listing.category_id,
        "category_slug": cat_slug,
        "price": listing.price,
        "min_offer": listing.net_price,
        "minOffer": listing.net_price,
        "netPrice": listing.net_price,
        "negotiable": listing.negotiable,
        "condition": listing.condition_grade,
        "condition_notes": listing.condition_notes,
        "conditionNotes": listing.condition_notes,
        "summary": listing.summary,
        "city": listing.city,
        "seller_id": listing.seller_id,
        "seller": seller_name,
        "sellerUsername": seller_username,
        "verifiedKyc": verified_kyc,
        "stock_qty": listing.stock_qty,
        "tag": listing.tag,
        "status": listing.status,
        "moderation_reason": listing.moderation_reason,
        "views": listing.views_count,
        "offersCount": listing.offers_count,
        "image": primary_url,
        "photos": photos,
        "version": listing.version,
        "created_at": listing.created_at.isoformat() + "Z",
        "updated_at": listing.updated_at.isoformat() + "Z",
    }


def list_public_catalog(
    db: Session,
    *,
    q: str | None = None,
    category: str | None = None,
    city: str | None = None,
    condition: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    negotiable: bool | None = None,
    sort: str = "newest",
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[dict[str, Any]], int]:
    stmt = (
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(
            Listing.status == "ACTIVE",
            Listing.stock_qty >= 1,
            Listing.seller.has(User.status == "ACTIVE"),
            Listing.seller.has(User.verified_kyc.is_(True)),
        )
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Listing.title.ilike(like),
                Listing.summary.ilike(like),
                Listing.condition_notes.ilike(like),
                Listing.city.ilike(like),
            )
        )
    if category:
        cat = _resolve_category(db, category)
        stmt = stmt.where(Listing.category_id == cat.id)
    if city:
        stmt = stmt.where(Listing.city.ilike(f"%{city.strip()}%"))
    if condition:
        stmt = stmt.where(Listing.condition_grade == condition.strip())
    if min_price is not None:
        stmt = stmt.where(Listing.price >= min_price)
    if max_price is not None:
        stmt = stmt.where(Listing.price <= max_price)
    if negotiable is not None:
        stmt = stmt.where(Listing.negotiable.is_(negotiable))

    total = int(db.execute(select(func.count()).select_from(stmt.subquery())).scalar_one())
    if sort == "price_asc":
        stmt = stmt.order_by(Listing.price.asc(), Listing.created_at.desc())
    elif sort == "price_desc":
        stmt = stmt.order_by(Listing.price.desc(), Listing.created_at.desc())
    elif sort == "popular":
        stmt = stmt.order_by(Listing.views_count.desc(), Listing.created_at.desc())
    else:
        stmt = stmt.order_by(desc(Listing.created_at))

    rows = db.execute(stmt.offset(max(0, (page - 1) * page_size)).limit(page_size)).scalars().all()
    return [serialize_listing(item) for item in rows], total


def get_public_listing(db: Session, listing_id: str, *, increment_views: bool = True) -> dict[str, Any]:
    listing = db.execute(
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(Listing.id == listing_id)
    ).scalar_one_or_none()
    if (
        listing is None
        or listing.status != "ACTIVE"
        or listing.stock_qty < 1
        or not seller_can_sell(listing.seller)
    ):
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    if increment_views:
        listing.views_count += 1
        db.commit()
    return serialize_listing(listing)


def list_seller_listings(db: Session, seller_id: str) -> list[dict[str, Any]]:
    rows = db.execute(
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(Listing.seller_id == seller_id)
        .order_by(desc(Listing.created_at))
    ).scalars().all()
    return [serialize_listing(r) for r in rows]


def _normalize_photos(photos: list[ListingPhotoInput | str]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for idx, item in enumerate(photos):
        if isinstance(item, str):
            url = item.strip()
            if not url:
                continue
            if url.startswith("data:"):
                raise ValidationAppError(
                    "Upload foto melalui /api/v1/user/uploads/image; jangan simpan Data URL base64 di database.",
                    code="DATA_URL_NOT_ALLOWED",
                )
            result.append({"url": url, "exif_stripped": True, "is_primary": idx == 0})
        else:
            if item.url.strip().startswith("data:"):
                raise ValidationAppError(
                    "Upload foto melalui /api/v1/user/uploads/image; jangan simpan Data URL base64 di database.",
                    code="DATA_URL_NOT_ALLOWED",
                )
            result.append(
                {
                    "url": item.url.strip(),
                    "mime_type": item.mime_type,
                    "width": item.width,
                    "height": item.height,
                    "exif_stripped": item.exif_stripped,
                    "is_primary": idx == 0,
                }
            )
    if not result:
        raise ValidationAppError("Minimal 1 foto barang wajib diunggah.", code="PHOTO_REQUIRED")
    return result


def create_listing(db: Session, seller: User, req: ListingCreateRequest) -> dict[str, Any]:
    if seller.status != "ACTIVE":
        raise ForbiddenError("Akun tidak diizinkan memasang iklan.", code="ACCOUNT_RESTRICTED")
    if not seller.verified_kyc:
        raise ForbiddenError(
            "Akun belum mendapat izin berjualan dari Admin. Ajukan izin berjualan terlebih dahulu.",
            code="SELLER_PERMISSION_REQUIRED",
        )

    photos = _normalize_photos(req.photos)
    fees = get_fee_config(db)
    combined = f"{req.title} {req.summary} {req.condition_notes}".lower()
    for word in fees["banned_keywords"]:
        if word and word.lower() in combined:
            raise ValidationAppError(f"Iklan mengandung kata terlarang ('{word}').", code="BANNED_CONTENT")

    category = _resolve_category(db, req.category)
    posting_fee = fees["posting_fee"]

    seller_locked = db.execute(select(User).where(User.id == seller.id).with_for_update()).scalar_one()
    if posting_fee > 0 and seller_locked.wallet_balance < posting_fee:
        raise ValidationAppError(
            f"Saldo dompet (Rp {seller_locked.wallet_balance:,}) kurang untuk biaya posting Rp {posting_fee:,}.",
            code="INSUFFICIENT_POSTING_BALANCE",
        )

    net_price = req.price
    if req.negotiable:
        raw_net = req.net_price if req.net_price is not None else int(req.price * 0.9)
        net_price = min(req.price, max(10_000, raw_net))

    initial_status = "PENDING_REVIEW" if fees["require_pre_moderation"] else "ACTIVE"
    listing_id = new_id("lst")
    listing = Listing(
        id=listing_id,
        seller_id=seller.id,
        category_id=category.id,
        title=req.title.strip(),
        slug=f"{_slugify(req.title)}-{listing_id[-6:]}",
        summary=req.summary.strip(),
        condition_grade=req.condition,
        condition_notes=req.condition_notes.strip(),
        price=req.price,
        net_price=net_price,
        negotiable=req.negotiable,
        stock_qty=req.stock_qty,
        city=(req.city or seller.city or "Jakarta Selatan").strip(),
        tag=(req.tag or f"{category.name.upper()} · CURATED").strip()[:64],
        photos_json=photos,
        status=initial_status,
        version=1,
    )
    db.add(listing)
    db.flush()

    if posting_fee > 0:
        from app.services.payout_service import credit_admin_pocket

        post_code = f"POST-{listing.id[-6:].upper()}"
        seller_locked.wallet_balance -= posting_fee
        db.add(
            WalletTransaction(
                id=new_id("wtx"),
                user_id=seller.id,
                order_code=post_code,
                tx_type="LISTING_FEE",
                amount=-posting_fee,
                status="SETTLED",
                description=f"Potongan Posting Iklan — {listing.title}",
            )
        )
        credit_admin_pocket(
            db,
            amount=posting_fee,
            order_code=post_code,
            description=f"Potongan pasang iklan Web — {listing.title}",
            actor_id=seller.id,
        )

    record_event(
        db,
        actor_id=seller.id,
        actor_role=seller.role,
        action="LISTING_CREATED",
        entity_type="listing",
        entity_id=listing.id,
        detail=f"Listing '{listing.title}' dibuat ({initial_status})",
        metadata={"status": initial_status, "title": listing.title},
        channel=["staff"] if initial_status == "PENDING_REVIEW" else ["public", "staff"],
    )
    db.commit()
    return get_seller_listing_detail(db, seller.id, listing.id)


def get_seller_listing_detail(db: Session, seller_id: str, listing_id: str) -> dict[str, Any]:
    listing = db.execute(
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(Listing.id == listing_id)
    ).scalar_one_or_none()
    if listing is None:
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    if listing.seller_id != seller_id:
        raise ForbiddenError("Anda bukan pemilik listing ini.", code="NOT_LISTING_OWNER")
    return serialize_listing(listing)


def mark_listing_sold(db: Session, seller: User, listing_id: str) -> dict[str, Any]:
    if seller.status != "ACTIVE":
        raise ForbiddenError("Akun tidak diizinkan mengubah iklan.", code="ACCOUNT_RESTRICTED")
    listing = db.execute(
        select(Listing).where(Listing.id == listing_id).with_for_update()
    ).scalar_one_or_none()
    if listing is None:
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    if listing.seller_id != seller.id:
        raise ForbiddenError("Anda bukan pemilik listing ini.", code="NOT_LISTING_OWNER")
    if listing.status == "SOLD":
        return serialize_listing(listing)
    if listing.status == "RESERVED":
        raise ConflictError(
            "Listing sedang menunggu pembayaran pembeli.", code="LISTING_RESERVED"
        )

    listing.status = "SOLD"
    listing.stock_qty = 0
    listing.reserved_until = None
    listing.reserved_by_user_id = None
    listing.version += 1
    for cart_item in db.execute(
        select(CartItem).where(CartItem.listing_id == listing.id)
    ).scalars():
        db.delete(cart_item)

    record_event(
        db,
        actor_id=seller.id,
        actor_role=seller.role,
        action="CATALOG_ITEM_SOLD",
        entity_type="listing",
        entity_id=listing.id,
        detail=f"Postingan '{listing.title}' ditandai terjual dan dihapus dari katalog.",
        channel="public",
    )
    db.commit()
    return get_seller_listing_detail(db, seller.id, listing.id)


def update_listing(db: Session, seller: User, listing_id: str, req: ListingUpdateRequest) -> dict[str, Any]:
    if seller.status != "ACTIVE":
        raise ForbiddenError("Akun tidak diizinkan mengubah iklan.", code="ACCOUNT_RESTRICTED")
    if not seller.verified_kyc:
        raise ForbiddenError(
            "Akun belum mendapat izin berjualan dari Admin.",
            code="SELLER_PERMISSION_REQUIRED",
        )
    listing = db.execute(
        select(Listing).where(Listing.id == listing_id).with_for_update()
    ).scalar_one_or_none()
    if listing is None:
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    if listing.seller_id != seller.id:
        raise ForbiddenError("Anda bukan pemilik listing ini.", code="NOT_LISTING_OWNER")
    if listing.status in ("RESERVED", "SOLD", "TAKEDOWN"):
        raise ConflictError(f"Listing berstatus {listing.status} tidak dapat diubah.", code="LISTING_LOCKED")
    if req.expected_version is not None and listing.version != req.expected_version:
        raise ConflictError("Versi listing berubah; muat ulang sebelum menyimpan.", code="VERSION_CONFLICT")

    high_risk = False
    if req.title is not None and req.title.strip() != listing.title:
        listing.title = req.title.strip()
        high_risk = True
    if req.category is not None:
        cat = _resolve_category(db, req.category)
        if cat.id != listing.category_id:
            listing.category_id = cat.id
            high_risk = True
    if req.summary is not None and req.summary.strip() != listing.summary:
        listing.summary = req.summary.strip()
        high_risk = True
    if req.condition is not None:
        listing.condition_grade = req.condition
        high_risk = True
    if req.condition_notes is not None:
        listing.condition_notes = req.condition_notes.strip()
    if req.price is not None:
        if req.price > int(listing.price * 1.2):
            high_risk = True
        listing.price = req.price
    if req.negotiable is not None:
        listing.negotiable = req.negotiable
    if req.net_price is not None:
        listing.net_price = min(listing.price, req.net_price)
    if req.stock_qty is not None:
        listing.stock_qty = req.stock_qty
        if req.stock_qty == 0 and listing.status == "ACTIVE":
            listing.status = "ARCHIVED"
    if req.city is not None:
        listing.city = req.city.strip()
    if req.photos is not None:
        listing.photos_json = _normalize_photos(req.photos)
        high_risk = True

    fees = get_fee_config(db)
    combined_updated = f"{listing.title} {listing.summary} {listing.condition_notes}".lower()
    for word in fees["banned_keywords"]:
        if word and word.lower() in combined_updated:
            raise ValidationAppError(
                f"Iklan mengandung kata terlarang ('{word}'). Hapus kata tersebut sebelum menyimpan.",
                code="BANNED_CONTENT",
            )
    if high_risk and fees["require_pre_moderation"] and listing.status in ("ACTIVE", "NEEDS_REVISION"):
        listing.status = "PENDING_REVIEW"

    listing.version += 1
    db.commit()
    return get_seller_listing_detail(db, seller.id, listing.id)


def activate_listing_dev_by_seller(db: Session, seller: User, listing_id: str) -> dict[str, Any]:
    """DEV-ONLY: allows seller to immediately publish a PENDING_REVIEW listing into live public catalog."""
    if not seller_can_sell(seller):
        raise ForbiddenError(
            "Akun belum aktif dan memiliki izin berjualan.",
            code="SELLER_PERMISSION_REQUIRED",
        )
    listing = db.execute(
        select(Listing).where(Listing.id == listing_id).with_for_update()
    ).scalar_one_or_none()
    if listing is None:
        raise NotFoundError("Barang tidak ditemukan.", code="LISTING_NOT_FOUND")
    if listing.seller_id != seller.id:
        raise ForbiddenError("Anda hanya dapat mengaktifkan barang milik sendiri.", code="LISTING_FORBIDDEN")
    if listing.status in ("PENDING_REVIEW", "DRAFT", "NEEDS_REVISION"):
        listing.status = "ACTIVE"
        listing.version += 1
        record_event(
            db,
            actor_id=seller.id,
            actor_role=seller.role,
            action="LISTING_PUBLISHED",
            entity_type="listing",
            entity_id=listing.id,
            detail=f"Iklan '{listing.title}' tayang di katalog publik.",
            channel=["public", "staff"],
        )
        db.commit()
    return get_seller_listing_detail(db, seller.id, listing.id)


def toggle_saved_listing(db: Session, user_id: str, listing_id: str) -> dict[str, Any]:
    if db.get(Listing, listing_id) is None:
        raise NotFoundError("Listing tidak ditemukan.", code="LISTING_NOT_FOUND")
    user = db.execute(select(User).where(User.id == user_id).with_for_update()).scalar_one_or_none()
    if user is None:
        raise NotFoundError("Pengguna tidak ditemukan.", code="USER_NOT_FOUND")
    current = [str(item) for item in (user.saved_listing_ids_json or [])]
    if listing_id in current:
        updated = [item for item in current if item != listing_id]
        saved = False
    else:
        updated = [listing_id, *current]
        saved = True
    user.saved_listing_ids_json = updated
    db.commit()
    return {"listing_id": listing_id, "saved": saved}


def list_saved_listings(db: Session, user_id: str) -> list[dict[str, Any]]:
    user = db.get(User, user_id)
    if user is None:
        return []
    saved_ids = [str(item) for item in (user.saved_listing_ids_json or [])]
    if not saved_ids:
        return []
    rows = db.execute(
        select(Listing)
        .options(joinedload(Listing.category), joinedload(Listing.seller))
        .where(
            Listing.id.in_(saved_ids),
            Listing.status == "ACTIVE",
            Listing.seller.has(User.status == "ACTIVE"),
            Listing.seller.has(User.verified_kyc.is_(True)),
        )
    ).scalars().all()
    order_map = {lid: idx for idx, lid in enumerate(saved_ids)}
    rows.sort(key=lambda r: order_map.get(r.id, len(saved_ids)))
    return [serialize_listing(r) for r in rows]


def create_user_report(db: Session, reporter: User, req: ReportCreateRequest) -> dict[str, Any]:
    log = record_event(
        db,
        actor_id=reporter.id,
        actor_role=reporter.role,
        action="USER_REPORT",
        entity_type=req.target_type.lower(),
        entity_id=req.target_id,
        detail=req.description or req.reason_code,
        metadata={"reason_code": req.reason_code, "status": "OPEN"},
        channel="staff",
    )
    db.commit()
    return {
        "id": str(log.id),
        "target_type": req.target_type,
        "target_id": req.target_id,
        "reason_code": req.reason_code,
        "status": "OPEN",
        "created_at": log.created_at.isoformat() + "Z",
    }
