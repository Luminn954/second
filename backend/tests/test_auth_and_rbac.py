from __future__ import annotations

from tests.conftest import auth_headers


def test_health_and_meta_contract(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["data"]["database"] == "mysql"
    assert "8.4" in body["data"]["database_version"] or "10." in body["data"]["database_version"]

    meta = client.get("/api/v1/meta")
    assert meta.status_code == 200
    data = meta.json()["data"]
    assert data["fees"]["transaction_fee"] == 500
    assert data["fees"]["posting_fee"] == 1000
    assert data["fees"]["delivery_tax_fee"] == 10000
    assert data["fees"]["fee_cadence"] == "PER_ITEM"
    assert len(data["categories"]) == 7
    assert len(data["couriers"]) == 5


def test_production_guard_blocks_mock_payment_auto_settle(monkeypatch):
    import pytest
    from app.core.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_USER_SECRET", "prod-user-secret-32chars-abcdefghijk")
    monkeypatch.setenv("JWT_STAFF_SECRET", "prod-staff-secret-32chars-abcdefghij")
    monkeypatch.setenv("PII_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "prod-pay-secret-123456")
    monkeypatch.setenv("SHIPPING_WEBHOOK_SECRET", "prod-ship-secret-123456")
    monkeypatch.setenv("MOCK_PAYMENT_AUTO_SETTLE", "true")
    try:
        with pytest.raises(RuntimeError, match="MOCK_PAYMENT_AUTO_SETTLE"):
            get_settings()
    finally:
        get_settings.cache_clear()


def test_user_demo_login_register_and_refresh_rotation(client):
    # Seeded dev demo user: username='user', password='234'
    login_res = client.post("/api/v1/auth/login", json={"identifier": "user", "password": "234"})
    assert login_res.status_code == 200
    payload = login_res.json()["data"]
    assert payload["audience"] == "user"
    assert payload["user"]["username"] == "user"
    assert payload["user"]["wallet_balance"] == 7_215_000

    # Refresh token rotation
    old_refresh = payload["refresh_token"]
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert ref_res.status_code == 200
    assert ref_res.json()["data"]["refresh_token"] != old_refresh

    # Reusing rotated refresh token must fail
    reuse_res = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh})
    assert reuse_res.status_code == 401

    # Register brand new user
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "username": "pembeli.baru",
            "full_name": "Pembeli Baru",
            "password": "Password123!",
            "email": "baru@second.local",
            "city": "Bandung",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["data"]["user"]["username"] == "pembeli.baru"


def test_dual_audience_jwt_isolation_and_guest_cart_checkout_block(client):
    # Guest MUST get 401 on cart and checkout
    assert client.get("/api/v1/user/cart").status_code == 401
    assert client.post("/api/v1/user/checkout", json={}).status_code == 401

    user_hdr = auth_headers(client, "user", "234")
    staff_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)

    # User token rejected on Admin API
    assert client.get("/api/v1/admin/dashboard", headers=user_hdr).status_code == 401

    # Staff token rejected on User API
    assert client.get("/api/v1/user/me", headers=staff_hdr).status_code == 401

    # Granular staff permissions enforced
    mod_hdr = auth_headers(client, "moderator", "Staff1234!", staff=True)
    fin_hdr = auth_headers(client, "finance", "Staff1234!", staff=True)
    assert client.get("/api/v1/admin/listings", headers=mod_hdr).status_code == 200
    assert client.get("/api/v1/admin/ledger/reconciliation", headers=mod_hdr).status_code == 403
    assert client.get("/api/v1/admin/ledger/reconciliation", headers=fin_hdr).status_code == 200
    assert client.get("/api/v1/admin/listings", headers=fin_hdr).status_code == 403
