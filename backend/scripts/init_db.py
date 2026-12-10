"""
Idempotent MySQL initializer & dev seeder for SECOND (Barang Bekas) — 8 Tabel Murni Bahasa Indonesia.
"""
from __future__ import annotations

import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import encrypt_pii, hash_password, mask_account_number, utcnow
from app.db.models import Category, Conversation, Listing, User, WalletTransaction
from app.db.schema_sync import ensure_database_schema
from app.db.session import SessionLocal, engine
from app.services.settings_service import migrate_settings_to_database

SEED_CATEGORIES = [
    ("cat-elektronik", "elektronik", "Elektronik", 1),
    ("cat-fashion", "fashion", "Fashion", 2),
    ("cat-furnitur", "furnitur", "Furnitur", 3),
    ("cat-hobi", "hobi", "Hobi", 4),
    ("cat-otomotif", "otomotif", "Otomotif", 5),
    ("cat-olahraga", "olahraga", "Olahraga", 6),
    ("cat-koleksi", "koleksi", "Koleksi", 7),
]

SEED_USERS = [
    # Demo Web User (username='user', password='234')
    ("usr-demo-user", "user", "user@second.local", "081200000001", "234", "Demo User", "Jakarta Selatan", "USER", True, 7_215_000),
    ("usr-rama", "rama.pratama", "rama@second.local", "081200000002", "Demo1234!", "Rama Pratama", "Jakarta Selatan", "USER", True, 2_500_000),
    ("usr-nadia", "nadia.putri", "nadia@second.local", "081200000003", "Demo1234!", "Nadia Putri", "Bandung", "USER", True, 1_500_000),
    ("usr-sinta", "sinta.wijaya", "sinta@second.local", "081200000004", "Demo1234!", "Sinta Wijaya", "Surabaya", "USER", True, 1_800_000),
    ("usr-dimas", "dimas.saputra", "dimas@second.local", "081200000005", "Demo1234!", "Dimas Saputra", "Yogyakarta", "USER", True, 1_200_000),
    ("usr-arya", "arya.pratama", "arya@second.local", "081200000006", "Demo1234!", "Arya Pratama", "Bekasi", "USER", True, 900_000),
    ("usr-bima", "bima.santoso", "bima@second.local", "081200000007", "Demo1234!", "Bima Santoso", "Jakarta Barat", "USER", True, 800_000),
    ("usr-fajar", "fajar.nugroho", "fajar@second.local", "081200000008", "Demo1234!", "Fajar Nugroho", "Jakarta Pusat", "USER", True, 3_000_000),
    ("usr-kevin", "kevin.halim", "kevin@second.local", "081200000009", "Demo1234!", "Kevin Halim", "Tangerang", "USER", True, 1_100_000),
    # Staff App Pengelola (stored cleanly in `users` with staff roles)
    ("stf-admin", "admin", "admin@second.local", None, "Admin1234!", "Super Admin SECOND", "Jakarta Selatan", "SUPER_ADMIN", True, 0),
    ("stf-mod", "moderator", "moderator@second.local", None, "Staff1234!", "Kurator Moderasi", "Jakarta Selatan", "MODERATOR", True, 0),
    ("stf-cs", "cs.dispute", "cs@second.local", None, "Staff1234!", "Petugas CS Dispute", "Jakarta Selatan", "CS_DISPUTE", True, 0),
    ("stf-fin1", "finance", "finance@second.local", None, "Staff1234!", "Petugas Finance Maker", "Jakarta Selatan", "FINANCE", True, 0),
    ("stf-fin2", "finance2", "finance2@second.local", None, "Staff1234!", "Petugas Finance Checker", "Jakarta Selatan", "FINANCE", True, 0),
]

SEED_LISTINGS = [
    ("lst-01", "usr-rama", "cat-elektronik", "Fujifilm X100V Silver + Headphone Studio", "fujifilm-x100v-silver", "Jumlah jepretan di bawah 3.200, lensa bersih tanpa jamur, lengkap kotak, pengisi daya asli, dan bonus tali kulit.", "Seperti Baru", "Bodi 98% mulus. Hanya goresan halus tipis di bagian bawah dudukan tripod.", 18_500_000, 16_800_000, True, 1, "Jakarta Selatan", "KURASI TERVERIFIKASI", "ACTIVE", "/images/camera-dark.jpg", 412),
    ("lst-02", "usr-nadia", "cat-fashion", "Jaket Kulit Klasik Calfskin & Tas Jinjing Minimalis", "jaket-kulit-vintage", "Kulit asli ukuran L dengan karakter patina alami yang rapi, resleting YKK kokoh, sudah dibersihkan profesional dan siap pakai.", "Sangat Baik", "Tekstur kulit alami melunak nyaman, tidak ada sobek atau bau apek.", 2_450_000, 2_100_000, True, 1, "Bandung", "PILIHAN FASHION", "ACTIVE", "/images/fashion-spotlight.jpg", 289),
    ("lst-03", "usr-sinta", "cat-furnitur", "Kursi Santai Kayu Walnut & Kain Bouclé", "kursi-lounge-walnut", "Rangka kayu walnut solid dan kokoh, kain bouclé krem baru dibersihkan uap, cocok untuk ruang baca atau ruang kerja minimalis.", "Sangat Baik", "Pemakaian dalam ruangan studio 1 tahun, bebas noda permanen.", 4_900_000, 4_300_000, True, 1, "Surabaya", "PILIHAN INTERIOR", "ACTIVE", "/images/furniture-sunlit.jpg", 198),
    ("lst-04", "usr-dimas", "cat-hobi", "Pemutar Piringan Hitam Aluminium & Speaker Walnut", "turntable-vinyl-aluminum", "Penggerak sabuk presisi dengan jarum Audio-Technica baru, keluaran suara jernih, termasuk sepasang speaker aktif kayu walnut.", "Seperti Baru", "Fungsi 100% normal, penutup akrilik bening hanya ada bekas lap tipis.", 6_200_000, 5_600_000, True, 1, "Yogyakarta", "AUDIO ANALOG", "ACTIVE", "/images/audio-desk.jpg", 241),
    ("lst-05", "usr-arya", "cat-otomotif", "Helm Full-Face Karbon Matte & Perangkat Interkom", "helm-full-face-carbon", "Cangkang karbon ringan ukuran M/L, kaca visor iridium bening bebas baret, busa baru dicuci bersih, bonus interkom terpasang.", "Sangat Baik", "Pemakaian perjalanan 4 kali, tidak pernah jatuh, kotak dan sarung asli lengkap.", 3_450_000, 3_100_000, True, 1, "Bekasi", "OTOMOTIF", "ACTIVE", "/images/stone-monolith.jpg", 164),
    ("lst-06", "usr-bima", "cat-olahraga", "Sepatu Lari Pelat Karbon & Paket Latihan", "sepatu-lari-carbon-plate", "Ukuran 42, baru dipakai 35 km di lintasan lari, sol bawah masih tebal dan responsif, lengkap kotak asli.", "Seperti Baru", "Bagian atas bersih tanpa sobek, alas dalam asli masih empuk.", 1_850_000, 1_650_000, True, 1, "Jakarta Barat", "OLAHRAGA", "ACTIVE", "/images/sneakers-blinds.jpg", 135),
    ("lst-07", "usr-fajar", "cat-koleksi", "Arloji Chronograph Klasik Edisi Matte", "arloji-chronograph-matte", "Seri kolektor berwarna hitam matte dengan kaca safir bebas gores, akurasi terjaga, lengkap kotak kayu & kartu garansi.", "Seperti Baru", "Bodi jam mulus 98%, tali kulit cadangan belum pernah dipakai.", 3_750_000, 3_400_000, True, 1, "Jakarta Pusat", "KOLEKSI", "ACTIVE", "/images/watch-stone.jpg", 209),
    ("sl-04", "usr-demo-user", "cat-fashion", "Jam Tangan Mekanik Chronograph Edisi Matte", "mechanical-chronograph-matte", "Jam tangan mekanik kolektor berwarna hitam matte dengan tali kulit asli dan kotak kayu.", "Seperti Baru", "Kaca safir mulus, akurasi mesin terjaga.", 3_750_000, 3_500_000, True, 1, "Jakarta Pusat", "MENUNGGU KURASI", "PENDING_REVIEW", "/images/watch-stone.jpg", 0),
    ("cm-05", "usr-kevin", "cat-elektronik", "Keyboard Mekanikal Aluminium 65% & Konsol Retro", "custom-aluminum-65-retro", "Keyboard mekanikal aluminium 65% bisa ganti sakelar + konsol gim retro genggam.", "Seperti Baru", "Tombol halus terawat, baterai konsol masih sangat sehat.", 2_950_000, 2_600_000, True, 0, "Tangerang", "ELEKTRONIK", "SOLD", "/images/keyboard-retro.jpg", 318),
]

SEED_CONVERSATIONS = [
    (
        "neg-demo-01",
        "lst-01",
        "usr-demo-user",
        "usr-rama",
        17_400_000,
        "PENDING",
        "usr-demo-user",
        1,
        0,
        [
            {
                "id": "msg-seed-01",
                "sender": "system",
                "sender_user_id": None,
                "text": "Setelah sepakat, lanjutkan pembayaran lewat checkout SECOND. Saldo penjual bertambah setelah pembayaran terkonfirmasi.",
                "offerAmount": None,
                "offerState": None,
                "isNetPrice": False,
                "time": "16:40",
                "created_at": "2026-12-08T09:40:00Z",
            },
            {
                "id": "msg-seed-02",
                "sender": "buyer",
                "sender_user_id": "usr-demo-user",
                "text": "Halo kak Rama, untuk Fujifilm X100V-nya shutter count aman ya? Lensa bebas jamur?",
                "offerAmount": None,
                "offerState": None,
                "isNetPrice": False,
                "time": "16:42",
                "created_at": "2026-12-08T09:42:00Z",
            },
            {
                "id": "msg-seed-03",
                "sender": "seller",
                "sender_user_id": "usr-rama",
                "text": "Aman banget kak, SC di bawah 3.200 dan selalu disimpan di dry box. Lengkap kotak + charger ori. Harga pas saya Rp 17.500.000 ya.",
                "offerAmount": 17_500_000,
                "offerState": "COUNTERED",
                "isNetPrice": True,
                "time": "16:45",
                "created_at": "2026-12-08T09:45:00Z",
            },
            {
                "id": "msg-seed-04",
                "sender": "buyer",
                "sender_user_id": "usr-demo-user",
                "text": "Mantap! Kalau saya tawar di Rp 17.400.000 lalu bayar lewat checkout malam ini boleh kak?",
                "offerAmount": 17_400_000,
                "offerState": "PENDING",
                "isNetPrice": False,
                "time": "16:48",
                "created_at": "2026-12-08T09:48:00Z",
            },
        ],
    ),
    (
        "neg-demo-02",
        "lst-03",
        "usr-demo-user",
        "usr-sinta",
        4_500_000,
        "COUNTERED",
        "usr-sinta",
        1,
        0,
        [
            {
                "id": "msg-seed-05",
                "sender": "system",
                "sender_user_id": None,
                "text": "Setelah sepakat, lanjutkan pembayaran lewat checkout SECOND. Saldo penjual bertambah setelah pembayaran terkonfirmasi.",
                "offerAmount": None,
                "offerState": None,
                "isNetPrice": False,
                "time": "15:05",
                "created_at": "2026-12-08T08:05:00Z",
            },
            {
                "id": "msg-seed-06",
                "sender": "buyer",
                "sender_user_id": "usr-demo-user",
                "text": "Halo kak Sinta, rangka kayu walnut kursinya kokoh tanpa goyang kan? Boleh nego ke Rp 4.400.000?",
                "offerAmount": 4_400_000,
                "offerState": "PENDING",
                "isNetPrice": False,
                "time": "15:10",
                "created_at": "2026-12-08T08:10:00Z",
            },
            {
                "id": "msg-seed-07",
                "sender": "seller",
                "sender_user_id": "usr-sinta",
                "text": "Kokoh banget kak, kain bouclé juga baru di-steam clean. Di Rp 4.500.000 saya lepas, bisa ketemuan COD juga kalau cocok.",
                "offerAmount": 4_500_000,
                "offerState": "COUNTERED",
                "isNetPrice": False,
                "time": "15:16",
                "created_at": "2026-12-08T08:16:00Z",
            },
        ],
    ),
    (
        "neg-demo-03",
        "lst-04",
        "usr-demo-user",
        "usr-dimas",
        5_850_000,
        "ACCEPTED",
        "usr-demo-user",
        0,
        0,
        [
            {
                "id": "msg-seed-08",
                "sender": "system",
                "sender_user_id": None,
                "text": "Setelah sepakat, lanjutkan pembayaran lewat checkout SECOND. Saldo penjual bertambah setelah pembayaran terkonfirmasi.",
                "offerAmount": None,
                "offerState": None,
                "isNetPrice": False,
                "time": "11:15",
                "created_at": "2026-12-07T04:15:00Z",
            },
            {
                "id": "msg-seed-09",
                "sender": "buyer",
                "sender_user_id": "usr-demo-user",
                "text": "Halo mas Dimas, pemutar vinyl & speakernya boleh Rp 5.850.000 sekalian kabel RCA bawaannya?",
                "offerAmount": 5_850_000,
                "offerState": "ACCEPTED",
                "isNetPrice": False,
                "time": "11:20",
                "created_at": "2026-12-07T04:20:00Z",
            },
            {
                "id": "msg-seed-10",
                "sender": "seller",
                "sender_user_id": "usr-dimas",
                "text": "Siap mas, boleh banget! Saya setujui harga Rp 5.850.000, paket nanti saya packing kayu & bubble wrap tebal.",
                "offerAmount": 5_850_000,
                "offerState": "ACCEPTED",
                "isNetPrice": False,
                "time": "11:23",
                "created_at": "2026-12-07T04:23:00Z",
            },
            {
                "id": "msg-seed-11",
                "sender": "system",
                "sender_user_id": None,
                "text": "Harga kesepakatan Rp 5.850.000 disetujui. Lanjutkan pembayaran lewat checkout (biaya layanan Rp 500).",
                "offerAmount": 5_850_000,
                "offerState": "ACCEPTED",
                "isNetPrice": False,
                "time": "11:24",
                "created_at": "2026-12-07T04:24:00Z",
            },
        ],
    ),
]


def seed_database(db: Session) -> dict[str, int]:
    for cid, slug, name, sort_idx in SEED_CATEGORIES:
        if db.get(Category, cid) is None:
            db.add(Category(id=cid, slug=slug, name=name, is_active=True, sort_order=sort_idx))

    db.flush()

    for uid, uname, email, phone, pw, full_name, city, role, kyc, opening_bal in SEED_USERS:
        user = db.get(User, uid)
        if user is None:
            addresses = (
                [
                    {
                        "id": "addr-demo-01",
                        "label": "Rumah Utama",
                        "recipient_name": full_name,
                        "phone": phone or "081200000001",
                        "address_line": "Jl. Contoh No. 1",
                        "city": city,
                        "province": "DKI Jakarta",
                        "postal_code": "12730",
                        "is_default_shipping": True,
                        "is_default_pickup": True,
                    }
                ]
                if uid == "usr-demo-user"
                else []
            )
            banks = (
                [
                    {
                        "id": "bank-demo-01",
                        "bank_code": "BCA",
                        "bank_name": "Bank Central Asia",
                        "account_holder_name": full_name,
                        "account_number_encrypted": encrypt_pii("0000000001"),
                        "account_number_masked": mask_account_number("0000000001"),
                        "is_verified": True,
                        "is_primary": True,
                    }
                ]
                if uid == "usr-demo-user"
                else []
            )
            user = User(
                id=uid,
                username=uname,
                email=email,
                phone=phone,
                password_hash=hash_password(pw),
                full_name=full_name,
                city=city,
                role=role,
                status="ACTIVE",
                verified_kyc=kyc,
                addresses_json=addresses,
                bank_accounts_json=banks,
                saved_listing_ids_json=["lst-01", "lst-03"] if uid == "usr-demo-user" else [],
                wallet_balance=opening_bal,
            )
            db.add(user)
            db.flush()
            if opening_bal > 0:
                db.add(
                    WalletTransaction(
                        id=f"wtx-open-{uid}",
                        user_id=uid,
                        order_code=f"OPEN-{uid[-4:].upper()}",
                        tx_type="OPENING_BALANCE",
                        amount=opening_bal,
                        status="SETTLED",
                        description=f"Saldo Awal Dev — {full_name}",
                    )
                )

    for (
        lid, seller_id, cat_id, title, slug, summary, cond, cond_notes,
        price, net_price, nego, stock, city, tag, status, img_url, views,
    ) in SEED_LISTINGS:
        if db.get(Listing, lid) is None:
            db.add(
                Listing(
                    id=lid,
                    seller_id=seller_id,
                    category_id=cat_id,
                    title=title,
                    slug=slug,
                    summary=summary,
                    condition_grade=cond,
                    condition_notes=cond_notes,
                    price=price,
                    net_price=net_price,
                    negotiable=nego,
                    stock_qty=stock,
                    city=city,
                    tag=tag,
                    photos_json=[{"url": img_url, "exif_stripped": True, "is_primary": True}],
                    status=status,
                    views_count=views,
                    offers_count=0,
                    version=1,
                )
            )
    db.flush()

    for (
        cid, lid, bid, sid, amt, st, by_uid, b_unread, s_unread, msgs,
    ) in SEED_CONVERSATIONS:
        if db.get(Conversation, cid) is None and db.get(Listing, lid) is not None:
            db.add(
                Conversation(
                    id=cid,
                    listing_id=lid,
                    buyer_id=bid,
                    seller_id=sid,
                    latest_offer_amount=amt,
                    latest_offer_status=st,
                    latest_offer_by_user_id=by_uid,
                    offer_listing_version=1,
                    buyer_unread_count=b_unread,
                    seller_unread_count=s_unread,
                    last_message_at=utcnow(),
                    messages_json=msgs,
                )
            )

    db.commit()
    return {
        "tables": 8,
        "categories": len(SEED_CATEGORIES),
        "users_and_staff": len(SEED_USERS),
        "listings": len(SEED_LISTINGS),
    }


def main() -> None:
    if get_settings().app_env.lower() == "production":
        raise SystemExit("Refusing to run the development demo seed in production.")

    ensure_database_schema(engine)
    with SessionLocal() as db:
        migrate_settings_to_database(db)
        counts = seed_database(db)
    print(f"SECOND MySQL (`second`) siap: {counts}")


if __name__ == "__main__":
    main()
