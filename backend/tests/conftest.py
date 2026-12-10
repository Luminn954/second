from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

TEST_DB_NAME = os.getenv("TEST_MYSQL_DATABASE", "second_test")
TEST_DB_URL = f"mysql+pymysql://root:@127.0.0.1:3306/{TEST_DB_NAME}?charset=utf8mb4"

from app.core.config import get_settings
from app.core.rate_limit import rate_limiter
from app.core.security import sign_hmac_payload
from app.db.base import Base
import app.db.models  # noqa: F401
from app.db.session import build_engine, get_db
from app.main import create_app
from app.services.outbox_service import reset_events
from app.services.settings_service import reset_settings_overrides
from scripts.init_db import seed_database


@pytest.fixture(scope="session")
def test_engine():
    admin_engine = create_engine("mysql+pymysql://root:@127.0.0.1:3306/?charset=utf8mb4", future=True)
    with admin_engine.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS `{TEST_DB_NAME}`"))
        conn.execute(
            text(f"CREATE DATABASE `{TEST_DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        )
        conn.commit()
    admin_engine.dispose()

    eng = build_engine(TEST_DB_URL)
    Base.metadata.create_all(bind=eng)
    yield eng
    eng.dispose()

    # Clean up temporary test DB after pytest finishes so Laragon phpMyAdmin stays clean!
    cleanup_engine = create_engine("mysql+pymysql://root:@127.0.0.1:3306/?charset=utf8mb4", future=True)
    with cleanup_engine.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS `{TEST_DB_NAME}`"))
        conn.commit()
    cleanup_engine.dispose()


@pytest.fixture()
def db_session(test_engine):
    with test_engine.connect() as conn:
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        for tbl in reversed(Base.metadata.sorted_tables):
            conn.execute(text(f"TRUNCATE TABLE `{tbl.name}`"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS = 1"))
        conn.commit()

    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    with TestingSessionLocal() as db:
        seed_database(db)

    rate_limiter.reset()
    reset_events()
    reset_settings_overrides()
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(test_engine, db_session):
    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    app = create_app()

    def _override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as tc:
        yield tc


def auth_headers(client: TestClient, identifier: str, password: str, *, staff: bool = False) -> dict[str, str]:
    url = "/api/v1/admin/auth/login" if staff else "/api/v1/auth/login"
    res = client.post(url, json={"identifier": identifier, "password": password})
    assert res.status_code == 200, f"Login failed for {identifier}: {res.text}"
    token = res.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


def settle_payment_via_webhook(
    client: TestClient,
    *,
    provider_reference: str,
    amount: int,
    event_id: str,
    status: str = "PAID",
) -> dict:
    body = json.dumps(
        {
            "event_id": event_id,
            "provider_reference": provider_reference,
            "status": status,
            "amount": amount,
        }
    ).encode("utf-8")
    sig = sign_hmac_payload(body, get_settings().payment_webhook_secret)
    res = client.post(
        "/api/v1/webhooks/payment",
        headers={"Content-Type": "application/json", "X-Webhook-Signature": sig},
        content=body,
    )
    assert res.status_code == 200, f"Webhook failed: {res.text}"
    return res.json()
