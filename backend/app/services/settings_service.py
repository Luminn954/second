from __future__ import annotations

import json
import os
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import BACKEND_ROOT, get_settings
from app.core.errors import NotFoundError
from app.db.models import PlatformSetting

SETTINGS_FILE = BACKEND_ROOT / "app_settings.json"

DEFAULT_COURIERS: list[dict[str, Any]] = [
    {"code": "JNT", "display_name": "J&T", "awb_prefix": "JNT", "flat_fee": 25000, "estimated_days": "2-3 hari"},
    {"code": "SICEPAT", "display_name": "SiCepat", "awb_prefix": "SCP", "flat_fee": 24000, "estimated_days": "1-3 hari"},
    {"code": "JNE", "display_name": "JNE", "awb_prefix": "JNE", "flat_fee": 28000, "estimated_days": "1-3 hari"},
    {"code": "ANTERAJA", "display_name": "AnterAja", "awb_prefix": "ANT", "flat_fee": 22000, "estimated_days": "2-4 hari"},
    {"code": "GOSEND", "display_name": "GoSend", "awb_prefix": "GSD", "flat_fee": 30000, "estimated_days": "Same-Day"},
]

DEFAULT_BANNED_KEYWORDS: list[str] = [
    "narkoba",
    "senjata api",
    "barang curian",
    "uang palsu",
    "judi online",
]

_RUNTIME_OVERRIDES: dict[str, Any] = {}


def _read_legacy_settings() -> dict[str, tuple[Any, str]]:
    """Read old per-machine settings once so startup can import them into MySQL."""
    if os.getenv("PYTEST_CURRENT_TEST") or not SETTINGS_FILE.is_file():
        return {}
    try:
        raw = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(raw, dict):
        return {}

    defaults = _default_settings_map()
    legacy: dict[str, tuple[Any, str]] = {}
    for key, entry in raw.items():
        if isinstance(entry, dict) and "value" in entry:
            value = entry["value"]
            description = str(entry.get("description") or defaults.get(key, (None, ""))[1])
        else:
            value = entry
            description = defaults.get(key, (None, ""))[1]
        legacy[str(key)] = (value, description)
    return legacy


def _default_settings_map() -> dict[str, tuple[Any, str]]:
    cfg = get_settings()
    return {
        "transaction_fee": (cfg.default_transaction_fee, "Biaya layanan platform per transaksi/item (IDR)"),
        "posting_fee": (cfg.default_posting_fee, "Biaya pasang iklan baru penjual (IDR)"),
        "delivery_tax_fee": (cfg.default_delivery_tax_fee, "Pajak pengiriman untuk metode DELIVERY; 0 untuk MEETUP (IDR)"),
        "fee_cadence": (cfg.default_fee_cadence, "Basis perhitungan biaya: PER_ITEM atau PER_ORDER"),
        "dispute_maker_checker_threshold": (
            cfg.default_dispute_maker_checker_threshold,
            "Ambang nominal komplain wajib persetujuan ganda (IDR)",
        ),
        "payout_maker_checker_threshold": (
            cfg.default_payout_maker_checker_threshold,
            "Ambang nominal pencairan wajib persetujuan ganda (IDR)",
        ),
        "require_pre_moderation": (
            cfg.default_require_pre_moderation,
            "Iklan baru wajib ditinjau sebelum tayang",
        ),
        "couriers": (list(DEFAULT_COURIERS), "Daftar kurir & tarif pengiriman"),
        "banned_keywords": (list(DEFAULT_BANNED_KEYWORDS), "Kata terlarang otomatis ditolak saat pasang iklan"),
    }


def reset_settings_overrides() -> None:
    _RUNTIME_OVERRIDES.clear()


def migrate_settings_to_database(db: Session) -> None:
    """Seed defaults and import existing local settings without overwriting DB values."""
    merged = _default_settings_map()
    merged.update(_read_legacy_settings())
    for key, (value, description) in merged.items():
        if db.get(PlatformSetting, key) is None:
            db.add(
                PlatformSetting(
                    key=key,
                    value_json=value,
                    description=description or "",
                )
            )
    db.flush()


def set_setting_value(
    key: str,
    value: Any,
    description: str | None = None,
    *,
    db: Session | None = None,
) -> dict[str, Any]:
    if db is None:
        # Keeps isolated callers usable; all API writes pass a DB session below.
        _RUNTIME_OVERRIDES[key] = value
        return {"key": key, "value": value}

    row = db.get(PlatformSetting, key)
    if row is None:
        default_description = _default_settings_map().get(key, (None, ""))[1]
        row = PlatformSetting(key=key, value_json=value, description=description or default_description)
        db.add(row)
    else:
        row.value_json = value
        if description is not None:
            row.description = description
    db.flush()
    return {"key": key, "value": value}


def list_all_settings(db: Session | None = None) -> list[dict[str, Any]]:
    merged = _default_settings_map()
    if db is not None:
        for row in db.execute(select(PlatformSetting)).scalars():
            merged[row.key] = (row.value_json, row.description)
    for key, value in _RUNTIME_OVERRIDES.items():
        description = merged.get(key, (None, ""))[1]
        merged[key] = (value, description)
    return [{"key": k, "value": v, "description": d} for k, (v, d) in merged.items()]


def get_setting_value(db: Session | None, key: str, default: Any) -> Any:
    if db is not None:
        row = db.get(PlatformSetting, key)
        if row is not None:
            return row.value_json
    if key in _RUNTIME_OVERRIDES:
        return _RUNTIME_OVERRIDES[key]
    defaults = _default_settings_map()
    if key in defaults:
        return defaults[key][0]
    return default


def get_fee_config(db: Session | None = None) -> dict[str, Any]:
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
        "banned_keywords": list(get_setting_value(db, "banned_keywords", DEFAULT_BANNED_KEYWORDS)),
    }


def get_couriers(db: Session | None = None) -> list[dict[str, Any]]:
    raw = get_setting_value(db, "couriers", DEFAULT_COURIERS)
    return list(raw) if isinstance(raw, list) else list(DEFAULT_COURIERS)


def get_courier_rate(db: Session | None, courier_code: str) -> dict[str, Any]:
    cleaned = courier_code.strip().lower()
    for c in get_couriers(db):
        if c["code"].lower() == cleaned or c["display_name"].lower() == cleaned:
            return c
    raise NotFoundError(f"Kurir '{courier_code}' tidak tersedia.", code="COURIER_NOT_FOUND")
