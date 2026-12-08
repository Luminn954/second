from __future__ import annotations

import io
from PIL import Image

from tests.conftest import auth_headers


def _make_sample_jpeg_with_exif() -> bytes:
    img = Image.new("RGB", (64, 64), color=(180, 90, 40))
    exif = img.getexif()
    exif[0x010F] = "SecretCameraMake"
    exif[0x0110] = "GPSDeviceModel"
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


def test_public_catalog_filters_sold_and_pending(client):
    res = client.get("/api/v1/public/listings")
    assert res.status_code == 200
    ids = {item["id"] for item in res.json()["data"]}
    assert "lst-01" in ids
    assert "cm-05" not in ids  # Marked SOLD
    assert "sl-04" not in ids  # PENDING_REVIEW

    # Category & search filter
    elec = client.get("/api/v1/public/listings", params={"category": "Elektronik", "q": "Fujifilm"})
    assert elec.status_code == 200
    assert len(elec.json()["data"]) == 1
    assert elec.json()["data"][0]["id"] == "lst-01"


def test_image_upload_exif_strip_and_private_kyc_isolation(client):
    user_hdr = auth_headers(client, "user", "234")
    jpg_bytes = _make_sample_jpeg_with_exif()

    # Public listing upload -> WebP with EXIF stripped
    pub_res = client.post(
        "/api/v1/user/uploads/image?purpose=listings",
        headers=user_hdr,
        files={"file": ("camera.jpg", jpg_bytes, "image/jpeg")},
    )
    assert pub_res.status_code == 201
    pub_data = pub_res.json()["data"]
    assert pub_data["is_private"] is False
    assert pub_data["exif_stripped"] is True
    assert pub_data["url"].startswith("/uploads/listings/")

    # Verify uploaded file actually has zero EXIF metadata
    downloaded = client.get(pub_data["url"])
    assert downloaded.status_code == 200
    clean_img = Image.open(io.BytesIO(downloaded.content))
    assert len(clean_img.getexif()) == 0

    # Private KYC upload -> NEVER under /uploads/, accessible ONLY via signed URL
    kyc_res = client.post(
        "/api/v1/user/uploads/image?purpose=kyc",
        headers=user_hdr,
        files={"file": ("ktp.jpg", jpg_bytes, "image/jpeg")},
    )
    assert kyc_res.status_code == 201
    kyc_data = kyc_res.json()["data"]
    assert kyc_data["is_private"] is True
    assert kyc_data["url"].startswith("/api/v1/files/private/")
    assert client.get(f"/uploads/{kyc_data['storage_path']}").status_code == 404
    assert client.get(kyc_data["url"]).status_code == 200


def test_listing_mandatory_photo_posting_fee_and_premoderation(client):
    user_hdr = auth_headers(client, "user", "234")
    mod_hdr = auth_headers(client, "moderator", "Staff1234!", staff=True)

    # Empty photos rejected
    bad = client.post(
        "/api/v1/listings",
        headers=user_hdr,
        json={
            "title": "Lensa Leica 35mm Summicron",
            "category": "Elektronik",
            "price": 12_000_000,
            "photos": [],
        },
    )
    assert bad.status_code == 422

    # Data URL rejected
    bad_data_url = client.post(
        "/api/v1/listings",
        headers=user_hdr,
        json={
            "title": "Lensa Leica 35mm Summicron",
            "category": "Elektronik",
            "price": 12_000_000,
            "photos": ["data:image/png;base64,iVBORw0KGgo="],
        },
    )
    assert bad_data_url.status_code == 422

    # Valid listing creation deducts POSTING_FEE = 1000 and enters PENDING_REVIEW
    before_bal = client.get("/api/v1/user/me", headers=user_hdr).json()["data"]["wallet_balance"]
    created = client.post(
        "/api/v1/listings",
        headers=user_hdr,
        json={
            "title": "Lensa Leica 35mm Summicron M",
            "category": "Elektronik",
            "condition": "Seperti Baru",
            "price": 12_000_000,
            "net_price": 11_200_000,
            "photos": ["/images/camera-dark.jpg"],
        },
    )
    assert created.status_code == 201
    lst = created.json()["data"]
    assert lst["status"] == "PENDING_REVIEW"
    after_bal = client.get("/api/v1/user/me", headers=user_hdr).json()["data"]["wallet_balance"]
    assert after_bal == before_bal - 1000

    # Stale If-Match returns 409 Conflict
    stale = client.post(
        f"/api/v1/admin/listings/{lst['id']}/moderate",
        headers={**mod_hdr, "If-Match": "999"},
        json={"decision": "APPROVE"},
    )
    assert stale.status_code == 409

    # Moderator approves with correct version -> ACTIVE in public catalog
    approved = client.post(
        f"/api/v1/admin/listings/{lst['id']}/moderate",
        headers={**mod_hdr, "If-Match": str(lst["version"])},
        json={"decision": "APPROVE", "reason": "Lolos kurasi foto & kondisi"},
    )
    assert approved.status_code == 200
    assert approved.json()["data"]["status"] == "ACTIVE"

    pub = client.get(f"/api/v1/public/listings/{lst['id']}")
    assert pub.status_code == 200
    assert pub.json()["data"]["status"] == "ACTIVE"


def test_chat_and_offer_negotiation_engine(client):
    buyer_hdr = auth_headers(client, "user", "234")
    seller_hdr = auth_headers(client, "nadia.putri", "Demo1234!")
    outsider_hdr = auth_headers(client, "rama.pratama", "Demo1234!")

    # Buyer starts conversation with offer on Nadia's listing lst-02 (price 2,450,000)
    conv_res = client.post(
        "/api/v1/user/conversations",
        headers=buyer_hdr,
        json={
            "listing_id": "lst-02",
            "message": "Halo kak, boleh nego 2,2 juta langsung checkout?",
            "offer_amount": 2_200_000,
        },
    )
    assert conv_res.status_code == 201
    conv = conv_res.json()["data"]
    offer_id = conv["offer_id"]
    assert conv["offerState"] == "PENDING"

    # Outsider cannot read private conversation (object-level RBAC)
    assert client.get(f"/api/v1/user/conversations/{conv['id']}", headers=outsider_hdr).status_code == 403

    # Buyer cannot self-accept own offer
    assert (
        client.post(
            f"/api/v1/user/offers/{offer_id}/action",
            headers=buyer_hdr,
            json={"action": "ACCEPT"},
        ).status_code
        == 403
    )

    # Seller accepts offer
    acc = client.post(
        f"/api/v1/user/offers/{offer_id}/action",
        headers=seller_hdr,
        json={"action": "ACCEPT"},
    )
    assert acc.status_code == 200
    assert acc.json()["data"]["status"] == "ACCEPTED"

    # Buyer checks out using accepted offer_id with MEETUP (tax=0, shipping=0, platform=500)
    chk = client.post(
        "/api/v1/user/checkout",
        headers={**buyer_hdr, "Idempotency-Key": "nego-checkout-001"},
        json={
            "items": [{"listing_id": "lst-02", "offer_id": offer_id}],
            "fulfillment_method": "MEETUP",
            "meetup_location": "SCBD Jakarta Selatan",
            "payment_method": "qris",
        },
    )
    assert chk.status_code == 201
    order = chk.json()["data"]["orders"][0]
    assert order["subtotal_amount"] == 2_200_000
    assert order["shippingFee"] == 0
    assert order["taxFee"] == 0
    assert order["platformFee"] == 500
    assert order["total_amount"] == 2_200_500
