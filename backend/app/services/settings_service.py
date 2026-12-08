from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.db.models import Setting

DEFAULT_COURIERS: list[dict[str, Any]] = [
    {"code": "JNT", "display_name": "J&T", "awb_prefix": "JNT", "flat_fee": 25000, "estimated_days": "2-3 hari"},
    {"code": "SICEPAT", "display_name": "SiCepat", "awb_prefix": "SCP", "flat_fee": 24000, "estimated_days": "1-3 hari"},
    {"code": "JNE", "display_name": "JNE", "awb_prefix": "JNE", "flat_fee": 28000, "estimated_days": "1-3 hari"},
    {"code": "ANTERAJA", "display_name": "AnterAja", "awb_prefix": "ANT", "flat_fee": 22000, "estimated_days": "2-4 hari"},
    {"code": "GOSEND", "display_name": "GoSend", "awb_prefix": "GSD", "flat_fee": 30000, "estimated_days": "Same-Day"},
]


def get_setting_value(db: Session, key: str, default: Any) -> Any:
    row = db.get(Setting, key)
    return default if row is None else row.setting_value_json


def get_fee_config(db: Session) -> dict[str, Any]:
    cfg = get_settings()
    cadence = str(get_setting_value(db, "fee_cadence", cfg.default_fee_cadence)).upper()
    if cadence not in ("PER_ITEM", "PER_ORDER"):
        cadence = "PER_ITEM"
    return {
        "transaction_fee": int(get_setting_value(db, "transaction_fee", cfg.default_transaction_fee)),
        "posting_fee": int(get_setting_value(db, "posting_fee", cfg.default_posting_fee)),
        "delivery_tax_fee": int(get_setting_value(db, "delivery_tax_fee", cfg.default_delivery_tax_fee)),
        "fee_cadence": cadence,
        "dispute_maker_checker_threshold": int(
            get_setting_value(
                db, "dispute_maker_checker_threshold", cfg.default_dispute_maker_checker_threshold
            )
        ),
        "payout_maker_checker_threshold": int(
            get_setting_value(
                db, "payout_maker_checker_threshold", cfg.default_payout_maker_checker_threshold
            )
        ),
        "require_pre_moderation": bool(
            get_setting_value(db, "require_pre_moderation", cfg.default_require_pre_moderation)
        ),
        "banned_keywords": list(
            get_setting_value(
                db,
                "banned_keywords",
                ["narkoba", "senjata api", "barang curian", "uang palsu", "judi online"],
            )
        ),
    }


def get_couriers(db: Session) -> list[dict[str, Any]]:
    raw = get_setting_value(db, "couriers", DEFAULT_COURIERS)
    return list(raw) if isinstance(raw, list) else list(DEFAULT_COURIERS)


def get_courier_rate(db: Session, courier_code: str) -> dict[str, Any]:
    cleaned = courier_code.strip().lower()
    for c in get_couriers(db):
        if c["code"].lower() == cleaned or c["display_name"].lower() == cleaned:
            return c
    raise NotFoundError(f"Kurir '{courier_code}' tidak tersedia.", code="COURIER_NOT_FOUND")
