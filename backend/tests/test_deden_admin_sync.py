from __future__ import annotations

import io
from PIL import Image

from tests.conftest import auth_headers


def _make_sample_png() -> bytes:
    img = Image.new("RGB", (48, 48), color=(42, 128, 96))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_deden_admin_two_way_endpoints_ledger_categories_and_staff_profile(client):
    admin_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)
    user_hdr = auth_headers(client, "user", "234")

    # 1. Enriched dashboard KPIs & queues
    dash = client.get("/api/v1/admin/dashboard", headers=admin_hdr)
    assert dash.status_code == 200
    d_data = dash.json()["data"]
    assert "queues" in d_data and "summary" in d_data
    assert d_data["summary"]["total_users"] >= 1
    assert d_data["summary"]["total_wallet_balance"] > 0

    # 2. Live Web top-up immediately appears in Admin Ledger & enriched users
    tp = client.post(
        "/api/v1/user/wallet/topup",
        headers=user_hdr,
        json={"amount": 250_000, "method": "QRIS", "note": "Test sync Deden"},
    )
    assert tp.status_code == 201
    ledger_res = client.get("/api/v1/admin/ledger", headers=admin_hdr)
    assert ledger_res.status_code == 200
    ledger_data = ledger_res.json()["data"]
    assert ledger_data["summary"]["total_topup"] >= 250_000
    assert any(e["tx_type"] == "WALLET_TOPUP" and e["amount"] == 250_000 for e in ledger_data["entries"])

    users_res = client.get("/api/v1/admin/users", headers=admin_hdr)
    assert users_res.status_code == 200
    demo_user = next(u for u in users_res.json()["data"] if u["username"] == "user")
    assert "listings_count" in demo_user and "wallet_balance" in demo_user

    # 3. Admin category CRUD reflects directly in public /meta for Web
    cat_create = client.post(
        "/api/v1/admin/categories",
        headers=admin_hdr,
        json={"name": "Musik & Studio", "slug": "musik-studio", "sort_order": 9, "is_active": True},
    )
    assert cat_create.status_code == 201
    cat_id = cat_create.json()["data"]["id"]

    meta = client.get("/api/v1/meta").json()["data"]
    assert any(c["slug"] == "musik-studio" for c in meta["categories"])

    cat_upd = client.patch(
        f"/api/v1/admin/categories/{cat_id}",
        headers=admin_hdr,
        json={"is_active": False},
    )
    assert cat_upd.status_code == 200
    assert cat_upd.json()["data"]["is_active"] is False

    meta_after = client.get("/api/v1/meta").json()["data"]
    assert not any(c["slug"] == "musik-studio" for c in meta_after["categories"])

    cat_del = client.delete(f"/api/v1/admin/categories/{cat_id}", headers=admin_hdr)
    assert cat_del.status_code == 200

    # 4. Staff profile update, avatar upload & password change
    upd_prof = client.patch(
        "/api/v1/admin/auth/me",
        headers=admin_hdr,
        json={"full_name": "Super Admin Updated", "city": "Bandung"},
    )
    assert upd_prof.status_code == 200
    assert upd_prof.json()["data"]["full_name"] == "Super Admin Updated"

    ava = client.post(
        "/api/v1/admin/uploads/avatar",
        headers=admin_hdr,
        files={"file": ("avatar.png", _make_sample_png(), "image/png")},
    )
    assert ava.status_code == 201
    assert ava.json()["data"]["url"].startswith("/uploads/avatars/")

    chg_pw = client.post(
        "/api/v1/admin/auth/change-password",
        headers=admin_hdr,
        json={"current_password": "Admin1234!", "new_password": "NewAdminPassword1!"},
    )
    assert chg_pw.status_code == 200
    # Login works with new password
    relogin = client.post(
        "/api/v1/admin/auth/login",
        json={"identifier": "admin", "password": "NewAdminPassword1!"},
    )
    assert relogin.status_code == 200


def test_web_seller_requires_admin_permission_before_selling(client):
    admin_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)

    # Register a fresh Web user (starts with can_sell=False)
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "username": "penjualbaru",
            "email": "penjualbaru@second.local",
            "password": "Password123!",
            "full_name": "Penjual Baru",
            "city": "Bandung",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()["data"]
    assert reg_data["user"]["can_sell"] is False
    new_user_id = reg_data["user"]["id"]
    new_hdr = {"Authorization": f"Bearer {reg_data['access_token']}"}

    # Attempting to sell before admin approval is blocked
    blocked = client.post(
        "/api/v1/user/listings",
        headers=new_hdr,
        json={
            "title": "Kamera Mirrorless Bekas",
            "category": "Elektronik",
            "price": 3_500_000,
            "photos": ["/images/camera-dark.jpg"],
        },
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "SELLER_PERMISSION_REQUIRED"

    # Web user requests permission from Admin (no KTP needed)
    req_perm = client.post(
        "/api/v1/user/seller-permission",
        headers=new_hdr,
        json={"store_name": "Lapak Bandung", "reason": "Jual kamera & lensa preloved", "city": "Bandung"},
    )
    assert req_perm.status_code == 201
    assert req_perm.json()["data"]["status"] == "PENDING"
    assert req_perm.json()["data"]["can_sell"] is False

    # Admin approves via App Pengelola endpoint
    approve = client.post(
        f"/api/v1/admin/users/{new_user_id}/seller-permission",
        headers=admin_hdr,
        json={"decision": "APPROVE", "reason": "Disetujui berjualan"},
    )
    assert approve.status_code == 200
    assert approve.json()["data"]["can_sell"] is True

    # Now Web user can create listing
    allowed = client.post(
        "/api/v1/user/listings",
        headers=new_hdr,
        json={
            "title": "Kamera Mirrorless Bekas",
            "category": "Elektronik",
            "price": 3_500_000,
            "photos": ["/images/camera-dark.jpg"],
        },
    )
    assert allowed.status_code == 201


def test_bot_sellers_and_buyers_reply_automatically_in_web_chat(client):
    user_hdr = auth_headers(client, "user", "234")

    # 1. User chats with a bot seller (lst-01 owned by usr-rama) -> bot replies as seller
    conv_res = client.post(
        "/api/v1/user/conversations",
        headers=user_hdr,
        json={"listing_id": "lst-01", "message": "Halo kak, kondisinya masih aman dan bisa COD?"},
    )
    assert conv_res.status_code == 201
    conv = conv_res.json()["data"]
    assert any(m["sender"] == "seller" for m in conv["messages"])

    # Follow-up offer in chat -> bot seller responds with deal/counter
    reply_res = client.post(
        f"/api/v1/user/conversations/{conv['id']}/messages",
        headers=user_hdr,
        json={"body": "Boleh di 17 juta?", "offer_amount": 17_000_000},
    )
    assert reply_res.status_code == 201
    msgs = reply_res.json()["data"]["messages"]
    assert msgs[-1]["sender"] == "seller"

    # 2. Activate a user-owned listing (sl-04) -> buyer bot automatically engages & replies when seller responds
    client.post("/api/v1/user/listings/sl-04/activate-dev", headers=user_hdr)
    convs = client.get("/api/v1/user/conversations", headers=user_hdr).json()["data"]
    bot_buyer_conv = next(c for c in convs if c.get("listing_id") == "sl-04" and c.get("myRole") == "seller")
    assert len(bot_buyer_conv["messages"]) >= 2
    seller_reply = client.post(
        f"/api/v1/user/conversations/{bot_buyer_conv['id']}/messages",
        headers=user_hdr,
        json={"body": "Boleh kak, silakan checkout aja!"},
    )
    assert seller_reply.status_code == 201
    assert seller_reply.json()["data"]["messages"][-1]["sender"] == "buyer"
