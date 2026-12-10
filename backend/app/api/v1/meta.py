from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.responses import ok
from app.core.security import utcnow
from app.db.models import Category
from app.db.session import get_db
from app.services.settings_service import get_couriers, get_fee_config

router = APIRouter(tags=["Health & Metadata"])


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    mysql_version = db.execute(text("SELECT VERSION()")).scalar_one()
    database_name = db.execute(text("SELECT DATABASE()")).scalar_one()
    return ok(
        {
            "status": "ok",
            "service": get_settings().app_name,
            "database": "mysql",
            "database_name": str(database_name),
            "database_version": str(mysql_version),
            "server_time_utc": utcnow().isoformat() + "Z",
        }
    )


@router.get("/meta")
def platform_metadata(db: Session = Depends(get_db)):
    categories = (
        db.execute(
            select(Category)
            .where(Category.is_active.is_(True))
            .order_by(Category.sort_order.asc(), Category.name.asc())
        )
        .scalars()
        .all()
    )
    fees = get_fee_config(db)
    return ok(
        {
            "fees": {
                "transaction_fee": fees["transaction_fee"],
                "posting_fee": fees["posting_fee"],
                "delivery_tax_fee": fees["delivery_tax_fee"],
                "fee_cadence": fees["fee_cadence"],
                "require_pre_moderation": fees["require_pre_moderation"],
            },
            "banned_keywords": fees["banned_keywords"],
            "condition_grades": ["Seperti Baru", "Sangat Baik", "Baik", "Layak Pakai"],
            "fulfillment_methods": ["DELIVERY", "MEETUP"],
            "payment_methods": ["qris", "va", "saldo"],
            "categories": [{"id": c.id, "slug": c.slug, "name": c.name} for c in categories],
            "couriers": get_couriers(db),
        }
    )
