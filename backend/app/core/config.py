from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SECOND Marketplace API"
    app_env: str = "development"
    app_debug: bool = True
    api_v1_prefix: str = "/api/v1"
    host: str = "127.0.0.1"
    port: int = 8000

    mysql_host: str = "127.0.0.1"
    mysql_port: int = 3306
    mysql_user: str = "root"
    mysql_password: str = ""
    mysql_database: str = "second"
    database_url: str = Field(
        default="mysql+pymysql://root:@127.0.0.1:3306/second?charset=utf8mb4"
    )

    jwt_user_secret: str = "dev-only-user-jwt-secret-change-me-in-production-32chars"
    jwt_staff_secret: str = "dev-only-staff-jwt-secret-change-me-in-production-32chars"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14
    staff_access_token_expire_minutes: int = 30
    staff_refresh_token_expire_days: int = 7
    pii_encryption_key: str = ""

    payment_webhook_secret: str = "dev-payment-webhook-secret-change-me"
    shipping_webhook_secret: str = "dev-shipping-webhook-secret-change-me"

    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080"
    )

    upload_dir: str = "uploads"
    private_storage_dir: str = "private_storage"
    max_upload_mb: int = 5
    public_base_url: str = "http://127.0.0.1:8000"
    private_url_ttl_seconds: int = 300
    dev_pii_fallback_seed: str = "dev-only-pii-encryption-seed-separate-from-jwt"

    # Payment gateway mock settlement (SERVER-SIDE ONLY; NEVER client-controlled; forbidden in production)
    mock_payment_auto_settle: bool = False

    # Platform default financial rules (canonical source: web/src/data/dashboard.ts & cartStorage.ts;
    # overridable at runtime via platform_settings table)
    default_transaction_fee: int = 500
    default_posting_fee: int = 1000
    default_delivery_tax_fee: int = 10000
    default_fee_cadence: str = "PER_ITEM"
    default_dispute_maker_checker_threshold: int = 2_000_000
    default_payout_maker_checker_threshold: int = 5_000_000
    default_require_pre_moderation: bool = True

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.upload_dir)
        if not p.is_absolute():
            p = BACKEND_ROOT / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def private_storage_path(self) -> Path:
        p = Path(self.private_storage_dir)
        if not p.is_absolute():
            p = BACKEND_ROOT / p
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    if settings.app_env.lower() == "production":
        if "dev-only" in settings.jwt_user_secret or "dev-only" in settings.jwt_staff_secret:
            raise RuntimeError("Production environment requires explicit JWT secrets.")
        if not settings.pii_encryption_key.strip():
            raise RuntimeError("Production environment requires explicit PII_ENCRYPTION_KEY.")
        if "change-me" in settings.payment_webhook_secret or "change-me" in settings.shipping_webhook_secret:
            raise RuntimeError("Production environment requires explicit webhook secrets.")
        if settings.mock_payment_auto_settle:
            raise RuntimeError("MOCK_PAYMENT_AUTO_SETTLE cannot be enabled in production.")
    return settings
