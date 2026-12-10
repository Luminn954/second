from __future__ import annotations

import json

from app.core.config import get_settings
from app.core.security import sign_hmac_payload
from tests.conftest import auth_headers


def test_maker_checker_dual_control_on_high_value_payout(client):
    user_hdr = auth_headers(client, "user", "234")
    fin1_hdr = auth_headers(client, "finance", "Staff1234!", staff=True)
    fin2_hdr = auth_headers(client, "finance2", "Staff1234!", staff=True)

    # User requests Rp 5,500,000 payout (>= Rp 5,000,000 maker-checker threshold)
    po = client.post(
        "/api/v1/user/payouts",
        headers={**user_hdr, "Idempotency-Key": "payout-high-001"},
        json={"bank_account_id": "bank-demo-01", "amount": 5_500_000},
    )
    assert po.status_code == 201
    payout_id = po.json()["data"]["id"]

    # Finance Maker approves -> enters PENDING_SECOND_APPROVAL
    step1 = client.post(
        f"/api/v1/admin/payouts/{payout_id}/decide",
        headers=fin1_hdr,
        json={"decision": "APPROVE", "reason": "Verified bank matches KYC"},
    )
    assert step1.status_code == 200
    assert step1.json()["data"]["requires_second_approval"] is True

    # Maker CANNOT self-approve (checker_staff_id != maker_staff_id)
    self_check = client.post(
        f"/api/v1/admin/payouts/{payout_id}/decide",
        headers=fin1_hdr,
        json={"decision": "APPROVE", "reason": "Self approve attempt"},
    )
    assert self_check.status_code == 403
    assert self_check.json()["error"]["code"] == "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN"

    # Finance2 Checker approves -> COMPLETED
    step2 = client.post(
        f"/api/v1/admin/payouts/{payout_id}/decide",
        headers=fin2_hdr,
        json={"decision": "APPROVE", "reason": "Second-eye verified"},
    )
    assert step2.status_code == 200
    assert step2.json()["data"]["status"] == "COMPLETED"


def test_async_payment_webhook_late_paid_needs_refund_and_kyc_pii_audit(client):
    buyer_hdr = auth_headers(client, "user", "234")
    mod_hdr = auth_headers(client, "moderator", "Staff1234!", staff=True)
    fin_hdr = auth_headers(client, "finance", "Staff1234!", staff=True)
    admin_hdr = auth_headers(client, "admin", "Admin1234!", staff=True)

    # Checkout via VA -> WAITING_PAYMENT + listing RESERVED
    chk = client.post(
        "/api/v1/user/checkout",
        headers=buyer_hdr,
        json={
            "items": [{"listing_id": "lst-05"}],
            "fulfillment_method": "DELIVERY",
            "courier_code": "JNE",
            "payment_method": "va",
        },
    )
    assert chk.status_code == 201
    pay_ref = chk.json()["data"]["payment"]["provider_reference"]
    total_amt = chk.json()["data"]["payment"]["total_amount"]
    assert chk.json()["data"]["orders"][0]["stage"] == "WAITING_PAYMENT"

    secret = get_settings().payment_webhook_secret

    # Invalid HMAC signature rejected (401)
    bad_wh = client.post(
        "/api/v1/webhooks/payment",
        headers={"X-Webhook-Signature": "bad-sig"},
        json={"event_id": "ev-bad", "provider_reference": pay_ref, "status": "EXPIRED", "amount": total_amt},
    )
    assert bad_wh.status_code == 401

    # Valid EXPIRED webhook releases listing back to ACTIVE
    exp_body = json.dumps(
        {"event_id": "ev-exp-01", "provider_reference": pay_ref, "status": "EXPIRED", "amount": total_amt}
    ).encode()
    exp_res = client.post(
        "/api/v1/webhooks/payment",
        headers={"Content-Type": "application/json", "X-Webhook-Signature": sign_hmac_payload(exp_body, secret)},
        content=exp_body,
    )
    assert exp_res.status_code == 200
    assert client.get("/api/v1/public/listings/lst-05").json()["data"]["status"] == "ACTIVE"

    # Late PAID webhook on already EXPIRED payment -> LATE_PAID_NEEDS_REFUND
    late_body = json.dumps(
        {"event_id": "ev-late-01", "provider_reference": pay_ref, "status": "PAID", "amount": total_amt}
    ).encode()
    late_res = client.post(
        "/api/v1/webhooks/payment",
        headers={"Content-Type": "application/json", "X-Webhook-Signature": sign_hmac_payload(late_body, secret)},
        content=late_body,
    )
    assert late_res.status_code == 200
    assert late_res.json()["data"]["outcome"] == "LATE_PAID_NEEDS_REFUND"

    # Visible in Finance Reconciliation
    recon = client.get("/api/v1/admin/ledger/reconciliation", headers=fin_hdr).json()["data"]
    assert any(p["provider_reference"] == pay_ref for p in recon["late_paid_needs_refund"])

    # KYC submission + VIEW_KYC PII audit log + delta sync cursor
    kyc_sub = client.post(
        "/api/v1/user/kyc",
        headers=buyer_hdr,
        json={
            "id_card_number": "3174012345678901",
            "full_name_on_id": "Lutfi Sakhi",
            "id_card_image_path": "kyc/sample-ktp.webp",
            "selfie_image_path": "kyc/sample-selfie.webp",
        },
    )
    assert kyc_sub.status_code == 201
    user_id = kyc_sub.json()["data"]["user_id"]

    kyc_view = client.get(f"/api/v1/admin/kyc/{user_id}", headers=mod_hdr)
    assert kyc_view.status_code == 200
    assert kyc_view.json()["data"]["id_card_signed_url"].startswith("/api/v1/files/private/")

    audits = client.get("/api/v1/admin/audit-logs", headers=admin_hdr).json()["data"]
    assert any(a["action"] == "VIEW_KYC" and a["entity_id"] == user_id for a in audits)

    delta = client.get("/api/v1/admin/sync/delta?after_seq_id=0", headers=admin_hdr).json()["data"]
    assert delta["cursor"] > 0
    assert len(delta["events"]) > 0
