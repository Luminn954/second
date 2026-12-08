from __future__ import annotations

from tests.conftest import auth_headers, settle_payment_via_webhook


def test_atomic_split_order_checkout_idempotency_and_sold_lock(client):
    buyer_hdr = auth_headers(client, "user", "234")
    other_buyer_hdr = auth_headers(client, "bima.santoso", "Demo1234!")
    rama_hdr = auth_headers(client, "rama.pratama", "Demo1234!")

    # Seller cannot buy own listing
    self_buy = client.post(
        "/api/v1/user/checkout",
        headers=rama_hdr,
        json={"items": [{"listing_id": "lst-01"}], "fulfillment_method": "DELIVERY", "courier_code": "JNT"},
    )
    assert self_buy.status_code == 422

    # Multi-seller checkout via QRIS (even if client injects auto_pay_mock=True, server ignores it!)
    payload = {
        "items": [{"listing_id": "lst-02"}, {"listing_id": "lst-06"}],
        "fulfillment_method": "DELIVERY",
        "courier_code": "J&T",
        "payment_method": "qris",
        "auto_pay_mock": True,
    }
    res1 = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_hdr, "Idempotency-Key": "idem-split-001"},
        json=payload,
    )
    assert res1.status_code == 201
    data1 = res1.json()["data"]
    assert data1["payment"]["status"] == "PENDING"
    assert len(data1["orders"]) == 2
    for o in data1["orders"]:
        assert o["shippingFee"] == 25000
        assert o["taxFee"] == 10000
        assert o["platformFee"] == 500
        assert o["fee_config_snapshot"]["fee_cadence"] == "PER_ITEM"
        assert o["stage"] == "WAITING_PAYMENT"

    # Identical Idempotency-Key returns same orders cleanly
    res2 = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_hdr, "Idempotency-Key": "idem-split-001"},
        json=payload,
    )
    assert res2.status_code == 201
    assert res2.json()["data"]["payment"]["provider_reference"] == data1["payment"]["provider_reference"]

    # Same Idempotency-Key with DIFFERENT payload -> 409 Conflict
    mismatch = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_hdr, "Idempotency-Key": "idem-split-001"},
        json={"items": [{"listing_id": "lst-03"}], "fulfillment_method": "MEETUP", "payment_method": "qris"},
    )
    assert mismatch.status_code == 409

    # Settle via signed HMAC Payment Webhook -> PAID_IN_ESCROW & listings SOLD
    settle_payment_via_webhook(
        client,
        provider_reference=data1["payment"]["provider_reference"],
        amount=data1["payment"]["total_amount"],
        event_id="ev-split-paid-001",
    )
    for o in data1["orders"]:
        refreshed = client.get(f"/api/v1/user/orders/{o['id']}", headers=buyer_hdr).json()["data"]
        assert refreshed["stage"] == "PAID_IN_ESCROW"

    # Another buyer trying to buy already-SOLD lst-02 -> 409 Conflict
    race = client.post(
        "/api/v1/user/checkout",
        headers=other_buyer_hdr,
        json={"items": [{"listing_id": "lst-02"}], "fulfillment_method": "DELIVERY", "courier_code": "JNE"},
    )
    assert race.status_code == 409


def test_strict_buyer_vs_seller_journey_and_escrow_release_only_to_seller(client):
    buyer_hdr = auth_headers(client, "user", "234")
    seller_hdr = auth_headers(client, "nadia.putri", "Demo1234!")

    buyer_start_bal = client.get("/api/v1/user/me", headers=buyer_hdr).json()["data"]["wallet_balance"]
    seller_start_bal = client.get("/api/v1/user/me", headers=seller_hdr).json()["data"]["wallet_balance"]

    # Checkout lst-02 (Rp 2,450,000) via DELIVERY + QRIS, settled via signed payment webhook
    chk = client.post(
        "/api/v1/user/checkout",
        headers=buyer_hdr,
        json={
            "items": [{"listing_id": "lst-02"}],
            "fulfillment_method": "DELIVERY",
            "courier_code": "SiCepat",
            "payment_method": "qris",
        },
    )
    assert chk.status_code == 201
    pay = chk.json()["data"]["payment"]
    order_id = chk.json()["data"]["orders"][0]["id"]

    settle_payment_via_webhook(
        client,
        provider_reference=pay["provider_reference"],
        amount=pay["total_amount"],
        event_id="ev-journey-paid-001",
    )

    # Buyer timeline is read-only before DELIVERED
    tl = client.get(f"/api/v1/user/orders/{order_id}/timeline", headers=buyer_hdr).json()["data"]
    assert tl["permissions"]["can_ship"] is False
    assert tl["permissions"]["can_deliver"] is False
    assert tl["permissions"]["can_confirm"] is False

    # STRICT RBAC: Buyer CANNOT ship (403)
    assert (
        client.post(
            f"/api/v1/user/orders/{order_id}/ship",
            headers=buyer_hdr,
            json={"tracking_number": "SCP-FAKE-BUYER-1"},
        ).status_code
        == 403
    )

    # Seller ships with unique tracking number -> SHIPPED
    ship = client.post(
        f"/api/v1/user/orders/{order_id}/ship",
        headers=seller_hdr,
        json={"courier_code": "SICEPAT", "tracking_number": "SCP-9988776655"},
    )
    assert ship.status_code == 200
    assert ship.json()["data"]["stage"] == "SHIPPED"

    # Anti-duplicate AWB check on a second order (paid via saldo)
    chk2 = client.post(
        "/api/v1/user/checkout",
        headers=buyer_hdr,
        json={
            "items": [{"listing_id": "lst-06"}],
            "fulfillment_method": "DELIVERY",
            "courier_code": "SiCepat",
            "payment_method": "saldo",
        },
    )
    assert chk2.status_code == 201
    ord2_id = chk2.json()["data"]["orders"][0]["id"]
    bima_hdr = auth_headers(client, "bima.santoso", "Demo1234!")
    dup_awb = client.post(
        f"/api/v1/user/orders/{ord2_id}/ship",
        headers=bima_hdr,
        json={"courier_code": "SICEPAT", "tracking_number": "SCP-9988776655"},
    )
    assert dup_awb.status_code == 409

    # STRICT RBAC: Buyer CANNOT mark DELIVERED (403)
    assert (
        client.post(
            f"/api/v1/user/orders/{order_id}/deliver",
            headers=buyer_hdr,
            json={"note": "Buyer trying to deliver"},
        ).status_code
        == 403
    )

    # Seller marks DELIVERED
    deliv = client.post(
        f"/api/v1/user/orders/{order_id}/deliver",
        headers=seller_hdr,
        json={"note": "Paket tiba di alamat pembeli"},
    )
    assert deliv.status_code == 200
    assert deliv.json()["data"]["stage"] == "DELIVERED"

    # STRICT RBAC: Seller CANNOT confirm receipt (403)
    assert (
        client.post(
            f"/api/v1/user/orders/{order_id}/confirm",
            headers=seller_hdr,
            json={"note": "Seller self-confirm"},
        ).status_code
        == 403
    )

    # Buyer confirms receipt -> COMPLETED; ONLY seller wallet credited, NEVER buyer!
    buyer_before_confirm = client.get("/api/v1/user/me", headers=buyer_hdr).json()["data"]["wallet_balance"]
    conf = client.post(
        f"/api/v1/user/orders/{order_id}/confirm",
        headers=buyer_hdr,
        json={"note": "Barang sesuai deskripsi"},
    )
    assert conf.status_code == 200
    assert conf.json()["data"]["stage"] == "COMPLETED"
    assert conf.json()["data"]["escrowStatus"] == "RELEASED"

    buyer_end_bal = client.get("/api/v1/user/me", headers=buyer_hdr).json()["data"]["wallet_balance"]
    seller_end_bal = client.get("/api/v1/user/me", headers=seller_hdr).json()["data"]["wallet_balance"]
    assert buyer_end_bal == buyer_before_confirm
    assert buyer_end_bal < buyer_start_bal
    assert seller_end_bal == seller_start_bal + 2_450_000
