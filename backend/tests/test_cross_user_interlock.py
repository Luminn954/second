from __future__ import annotations

from tests.conftest import auth_headers


def test_full_multi_user_interlock_catalog_wa_chat_order_and_wallet(client):
    # 1. Three independent users register on the website
    r_seller = client.post(
        "/api/v1/auth/register",
        json={
            "username": "penjual_andi",
            "full_name": "Andi Pratama",
            "password": "password123",
            "city": "Bandung",
        },
    )
    assert r_seller.status_code == 201
    assert r_seller.json()["data"]["user"]["wallet_balance"] == 5_000_000
    seller_hdr = {"Authorization": f"Bearer {r_seller.json()['data']['access_token']}"}
    admin_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)
    client.post(
        f"/api/v1/admin/users/{r_seller.json()['data']['user']['id']}/seller-permission",
        headers=admin_hdr,
        json={"decision": "APPROVE", "reason": "Test seller approval"},
    )

    r_buyer_b = client.post(
        "/api/v1/auth/register",
        json={
            "username": "pembeli_budi",
            "full_name": "Budi Santoso",
            "password": "password123",
            "city": "Jakarta Selatan",
        },
    )
    assert r_buyer_b.status_code == 201
    buyer_b_hdr = {"Authorization": f"Bearer {r_buyer_b.json()['data']['access_token']}"}

    r_buyer_c = client.post(
        "/api/v1/auth/register",
        json={
            "username": "pembeli_citra",
            "full_name": "Citra Lestari",
            "password": "password123",
            "city": "Surabaya",
        },
    )
    assert r_buyer_c.status_code == 201
    buyer_c_hdr = {"Authorization": f"Bearer {r_buyer_c.json()['data']['access_token']}"}

    # 2. Seller Andi posts a new listing & activates it in dev mode
    create_res = client.post(
        "/api/v1/user/listings",
        headers=seller_hdr,
        json={
            "title": "Fujifilm X100V Silver Mulus",
            "category": "Elektronik",
            "condition": "Sangat Baik",
            "price": 2_800_000,
            "net_price": 2_400_000,
            "negotiable": True,
            "city": "Bandung",
            "photos": ["/images/camera-dark.jpg"],
        },
    )
    assert create_res.status_code == 201
    listing_id = create_res.json()["data"]["id"]

    act_res = client.post(
        f"/api/v1/user/listings/{listing_id}/activate-dev",
        headers=seller_hdr,
    )
    assert act_res.status_code == 200
    assert act_res.json()["data"]["status"] == "ACTIVE"

    # Immediately visible in public catalog for ALL users
    pub_ids = [item["id"] for item in client.get("/api/v1/public/listings?page_size=100").json()["data"]]
    assert listing_id in pub_ids

    # 3. Buyer B and Buyer C both chat & send offers on Andi's item
    conv_b_res = client.post(
        "/api/v1/user/conversations",
        headers=buyer_b_hdr,
        json={
            "listing_id": listing_id,
            "message": "Halo kak Andi, boleh nego di Rp 2.500.000?",
            "offer_amount": 2_500_000,
        },
    )
    assert conv_b_res.status_code == 201
    conv_b_id = conv_b_res.json()["data"]["id"]

    conv_c_res = client.post(
        "/api/v1/user/conversations",
        headers=buyer_c_hdr,
        json={
            "listing_id": listing_id,
            "message": "Saya tawar 2,4 juta ya kak",
            "offer_amount": 2_400_000,
        },
    )
    assert conv_c_res.status_code == 201
    conv_c_id = conv_c_res.json()["data"]["id"]

    # Seller Andi sees both unread WA conversations
    seller_convs = client.get("/api/v1/user/conversations", headers=seller_hdr).json()["data"]
    seller_conv_ids = {c["id"]: c for c in seller_convs}
    assert conv_b_id in seller_conv_ids and seller_conv_ids[conv_b_id]["unread"] is True
    assert conv_c_id in seller_conv_ids and seller_conv_ids[conv_c_id]["unread"] is True

    # 4. Seller Andi accepts Buyer B's offer
    acc_res = client.post(
        f"/api/v1/user/offers/{conv_b_id}/action",
        headers=seller_hdr,
        json={"action": "ACCEPT"},
    )
    assert acc_res.status_code == 200
    assert acc_res.json()["data"]["status"] == "ACCEPTED"

    # Buyer B sees unread update + ACCEPTED status
    b_convs = client.get("/api/v1/user/conversations", headers=buyer_b_hdr).json()["data"]
    conv_b_view = next(c for c in b_convs if c["id"] == conv_b_id)
    assert conv_b_view["offerState"] == "ACCEPTED"
    assert conv_b_view["unread"] is True

    # 5. Buyer B checks out at agreed offer price Rp 2.500.000 via QRIS + dev settle
    chk_res = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_b_hdr, "Idempotency-Key": "cross-user-test-chk-1"},
        json={
            "items": [{"listing_id": listing_id, "offer_id": conv_b_id}],
            "fulfillment_method": "DELIVERY",
            "courier_code": "J&T",
            "payment_method": "qris",
        },
    )
    assert chk_res.status_code == 201
    order = chk_res.json()["data"]["orders"][0]
    order_id = order["id"]
    assert order["amount"] == 2_500_000
    assert order["listing_id"] == listing_id

    pay_res = client.post(f"/api/v1/user/orders/{order_id}/pay-dev", headers=buyer_b_hdr)
    assert pay_res.status_code == 200
    assert pay_res.json()["data"]["stage"] == "PAID_IN_ESCROW"

    # Listing immediately disappears from public catalog for EVERYONE
    pub_ids_after = [item["id"] for item in client.get("/api/v1/public/listings?page_size=100").json()["data"]]
    assert listing_id not in pub_ids_after

    # Competing Buyer C's WA chat automatically gets notified that item sold!
    c_conv_after = client.get(f"/api/v1/user/conversations/{conv_c_id}", headers=buyer_c_hdr).json()["data"]
    assert c_conv_after["offerState"] == "EXPIRED_ITEM_SOLD"
    assert any("terjual ke pembeli lain" in m["text"] for m in c_conv_after["messages"])

    # Seller Andi sees order in Transaksi AND automatic paid system message in WA Chat
    seller_orders = client.get("/api/v1/user/orders", headers=seller_hdr).json()["data"]
    s_ord = next(o for o in seller_orders if o["id"] == order_id)
    assert s_ord["role"] == "seller"
    assert s_ord["stage"] == "PAID_IN_ESCROW"

    s_conv_b = client.get(f"/api/v1/user/conversations/{conv_b_id}", headers=seller_hdr).json()["data"]
    assert any("telah dibayar" in m["text"] for m in s_conv_b["messages"])

    # 6. Seller ships & delivers -> Buyer B receives WA chat updates
    ship_res = client.post(f"/api/v1/user/orders/{order_id}/ship", headers=seller_hdr, json={})
    assert ship_res.status_code == 200
    assert ship_res.json()["data"]["stage"] == "SHIPPED"

    deliv_res = client.post(f"/api/v1/user/orders/{order_id}/deliver", headers=seller_hdr, json={})
    assert deliv_res.status_code == 200
    assert deliv_res.json()["data"]["stage"] == "DELIVERED"

    b_conv_delivered = client.get(f"/api/v1/user/conversations/{conv_b_id}", headers=buyer_b_hdr).json()["data"]
    assert any("telah mengirim paket" in m["text"] for m in b_conv_delivered["messages"])
    assert any("telah tiba di alamat pembeli" in m["text"] for m in b_conv_delivered["messages"])

    # 7. Buyer B confirms receipt -> Seller Andi's wallet increases & WA chat logs completion
    seller_balance_before = client.get("/api/v1/auth/me", headers=seller_hdr).json()["data"]["wallet_balance"]
    conf_res = client.post(
        f"/api/v1/user/orders/{order_id}/confirm",
        headers=buyer_b_hdr,
        json={"note": "Mantap mulus sesuai deskripsi!"},
    )
    assert conf_res.status_code == 200
    assert conf_res.json()["data"]["stage"] == "COMPLETED"
    assert conf_res.json()["data"]["escrowStatus"] == "RELEASED"

    seller_balance_after = client.get("/api/v1/auth/me", headers=seller_hdr).json()["data"]["wallet_balance"]
    assert seller_balance_after == seller_balance_before + 2_500_000

    s_conv_done = client.get(f"/api/v1/user/conversations/{conv_b_id}", headers=seller_hdr).json()["data"]
    assert any("telah masuk ke Dompet penjual" in m["text"] for m in s_conv_done["messages"])


def test_wallet_topup_flexible_payout_and_uncapped_chat_deal(client):
    # Register two fresh users
    r_seller = client.post(
        "/api/v1/auth/register",
        json={"username": "toko_bebas", "full_name": "Raka Bebas", "password": "password123", "city": "Bandung"},
    )
    assert r_seller.status_code == 201
    seller_hdr = {"Authorization": f"Bearer {r_seller.json()['data']['access_token']}"}
    admin_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)
    client.post(
        f"/api/v1/admin/users/{r_seller.json()['data']['user']['id']}/seller-permission",
        headers=admin_hdr,
        json={"decision": "APPROVE", "reason": "Test seller approval"},
    )

    r_buyer = client.post(
        "/api/v1/auth/register",
        json={"username": "pembeli_bebas", "full_name": "Dina Bebas", "password": "password123", "city": "Jakarta"},
    )
    assert r_buyer.status_code == 201
    buyer_hdr = {"Authorization": f"Bearer {r_buyer.json()['data']['access_token']}"}

    # 1. Top Up Saldo via QRIS -> balance increases & recorded in dompet ledger
    bal0 = client.get("/api/v1/auth/me", headers=buyer_hdr).json()["data"]["wallet_balance"]
    tp = client.post(
        "/api/v1/user/wallet/topup",
        headers=buyer_hdr,
        json={"amount": 350_000, "method": "QRIS"},
    )
    assert tp.status_code == 201
    assert tp.json()["data"]["wallet_balance"] == bal0 + 350_000

    # 2. Withdraw / Tarik Uang directly with e-wallet details (even for fresh user with no saved bank)
    wd = client.post(
        "/api/v1/user/payouts",
        headers={**buyer_hdr, "Idempotency-Key": "wd-fresh-user-01"},
        json={
            "amount": 150_000,
            "bank_name": "GoPay",
            "account_number": "081234567890",
            "account_holder_name": "Dina Bebas",
        },
    )
    assert wd.status_code == 201
    assert wd.json()["data"]["wallet_balance"] == bal0 + 200_000
    wallet = client.get("/api/v1/user/wallet", headers=buyer_hdr).json()["data"]
    assert any(l["type"] == "WALLET_TOPUP" and l["amount"] == 350_000 for l in wallet["ledger"])
    assert any(l["type"] == "PAYOUT" and l["amount"] == -150_000 for l in wallet["ledger"])

    # 3. Seller posts item (Rp 1.500.000, even with negotiable=False) & activates it
    lst = client.post(
        "/api/v1/user/listings",
        headers=seller_hdr,
        json={
            "title": "Speaker Bluetooth Vintage",
            "category": "Elektronik",
            "condition": "Baik",
            "price": 1_500_000,
            "net_price": 1_200_000,
            "negotiable": False,
            "city": "Bandung",
            "photos": ["/images/camera-dark.jpg"],
        },
    ).json()["data"]
    client.post(f"/api/v1/user/listings/{lst['id']}/activate-dev", headers=seller_hdr)

    # 4. Buyer chats freely without any price floor (e.g. Rp 500) & they agree on custom Rp 0 (tukar tambah / gratis)
    conv = client.post(
        "/api/v1/user/conversations",
        headers=buyer_hdr,
        json={"listing_id": lst["id"], "message": "Halo kak, tukar barang aja ya?", "offer_amount": 500},
    )
    assert conv.status_code == 201
    conv_id = conv.json()["data"]["id"]
    assert conv.json()["data"]["offerAmount"] == 500

    acc = client.post(
        f"/api/v1/user/offers/{conv_id}/action",
        headers=seller_hdr,
        json={"action": "ACCEPT", "agreed_amount": 0},
    )
    assert acc.status_code == 200
    assert acc.json()["data"]["amount"] == 0
    assert acc.json()["data"]["status"] == "ACCEPTED"

    # Verify serialized conversation preserves Rp 0 (does NOT snap back to catalog Rp 1.500.000!)
    conv_after = client.get(f"/api/v1/user/conversations/{conv_id}", headers=buyer_hdr).json()["data"]
    assert conv_after["offerAmount"] == 0

    # Buyer checks out via MEETUP using the free Rp 0 agreed price
    chk = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_hdr, "Idempotency-Key": "free-deal-chk-01"},
        json={
            "items": [{"listing_id": lst["id"], "offer_id": conv_id}],
            "fulfillment_method": "MEETUP",
            "meetup_location": "Alun-Alun Bandung",
            "payment_method": "saldo",
        },
    )
    assert chk.status_code == 201
    ord_data = chk.json()["data"]["orders"][0]
    assert ord_data["subtotal_amount"] == 0
    assert ord_data["stage"] == "DELIVERED"

