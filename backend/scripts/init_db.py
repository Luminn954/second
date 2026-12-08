"""
Idempotent MySQL initializer & dev seeder for SECOND (Barang Bekas) — 12 Essential Tables.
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
from app.core.security import encrypt_pii, hash_password, mask_account_number
from app.db.base import Base
from app.db.models import AuditLog, Category, Listing, Setting, User, WalletTransaction
from app.db.session import SessionLocal, engine
from app.services.settings_service import DEFAULT_COURIERS

SEED_SETTINGS = {
    "transaction_fee": (500, "Biaya layanan platform per transaksi/item (IDR)"),
    "posting_fee": (1000, "Biaya posting iklan baru penjual (IDR)"),
    "delivery_tax_fee": (10000, "Pajak pengiriman untuk metode DELIVERY; 0 untuk MEETUP (IDR)"),
    "fee_cadence": ("PER_ITEM", "Basis perhitungan biaya: PER_ITEM atau PER_ORDER"),
    "dispute_maker_checker_threshold": (2_000_000, "Ambang nominal dispute wajib dual-control (IDR)"),
    "payout_maker_checker_threshold": (5_000_000, "Ambang nominal payout wajib dual-control (IDR)"),
    "require_pre_moderation": (True, "Listing baru wajib melewati pre-moderation App Pengelola"),
    "couriers": (DEFAULT_COURIERS, "Daftar kurir & tarif pengiriman"),
    "banned_keywords": (
        ["narkoba", "senjata api", "barang curian", "uang palsu", "judi online"],
        "Kata terlarang otomatis ditolak saat pasang iklan",
    ),
}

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
    ("lst-01", "usr-rama", "cat-elektronik", "Fujifilm X100V Silver + Headphone Studio", "fujifilm-x100v-silver", "Shutter count di bawah 3.200, lensa bersih tanpa jamur, lengkap dus, charger original, dan bonus strap kulit.", "Seperti Baru", "Body 98% mulus. Hanya goresan mikro tipis di dasar tripod mount.", 18_500_000, 16_800_000, True, 1, "Jakarta Selatan", "VERIFIED CURATION", "ACTIVE", "/images/camera-dark.jpg", 412),
    ("lst-02", "usr-nadia", "cat-fashion", "Jaket Kulit Vintage Calfskin & Tote Minimalis", "jaket-kulit-vintage", "Kulit asli patinated rapi ukuran L, resleting YKK solid, sudah dibersihkan profesional dan siap pakai.", "Sangat Baik", "Tekstur kulit natural melunak, tidak ada sobek atau bau apek.", 2_450_000, 2_100_000, True, 1, "Bandung", "PRELOVED ARCHIVE", "ACTIVE", "/images/fashion-spotlight.jpg", 289),
    ("lst-03", "usr-sinta", "cat-furnitur", "Kursi Lounge Mid-Century Walnut & Bouclé", "kursi-lounge-walnut", "Rangka kayu walnut solid tanpa goyang, kain bouclé krem baru di-steam clean, cocok untuk ruang baca minimalis.", "Sangat Baik", "Pemakaian indoor studio 1 tahun, tanpa noda permanen.", 4_900_000, 4_300_000, True, 1, "Surabaya", "INTERIOR OBJECT", "ACTIVE", "/images/furniture-sunlit.jpg", 198),
    ("lst-04", "usr-dimas", "cat-hobi", "Turntable Vinyl Brushed Aluminum & Speaker", "turntable-vinyl-aluminum", "Belt-drive presisi dengan cartridge Audio-Technica baru, output jernih, termasuk sepasang speaker aktif walnut.", "Seperti Baru", "Fungsi 100% normal, tutup akrilik bening dengan bekas lap tipis.", 6_200_000, 5_600_000, True, 1, "Yogyakarta", "ANALOG AUDIO", "ACTIVE", "/images/audio-desk.jpg", 241),
    ("lst-05", "usr-arya", "cat-otomotif", "Helm Full-Face Carbon Matte & Intercom Kit", "helm-full-face-carbon", "Shell carbon ringan ukuran M/L, visor iridium bening bebas baret, busa baru dicuci bersih, bonus intercom terpasang.", "Sangat Baik", "Pemakaian touring 4 kali, tidak pernah jatuh, dus dan sarung asli lengkap.", 3_450_000, 3_100_000, True, 1, "Bekasi", "OTOMOTIF", "ACTIVE", "/images/stone-monolith.jpg", 164),
    ("lst-06", "usr-bima", "cat-olahraga", "Sepatu Lari Carbon Plate & Training Kit", "sepatu-lari-carbon-plate", "Size 42, baru dipakai 35 km di track lari, outsole masih tebal dan responsif, lengkap box original.", "Seperti Baru", "Upper bersih tanpa sobek, insole original masih empuk.", 1_850_000, 1_650_000, True, 1, "Jakarta Barat", "OLAHRAGA", "ACTIVE", "/images/sneakers-blinds.jpg", 135),
    ("lst-07", "usr-fajar", "cat-koleksi", "Arloji Chronograph Vintage Matte Edition", "arloji-chronograph-matte", "Seri kolektor dial matte basalt dengan kaca safir bebas gores, akurasi terjaga, lengkap box kayu & kartu garansi.", "Seperti Baru", "Case mulus 98%, strap kulit cadangan belum pernah dipakai.", 3_750_000, 3_400_000, True, 1, "Jakarta Pusat", "KOLEKSI", "ACTIVE", "/images/watch-stone.jpg", 209),
    ("sl-04", "usr-demo-user", "cat-fashion", "Mechanical Chronograph Matte Basalt Edition", "mechanical-chronograph-matte", "Jam tangan mekanik kolektor dial matte hitam dengan strap kulit asli dan box kayu.", "Seperti Baru", "Kaca safir mulus, akurasi mesin terjaga.", 3_750_000, 3_500_000, True, 1, "Jakarta Pusat", "PRE-MODERATION", "PENDING_REVIEW", "/images/watch-stone.jpg", 0),
    ("cm-05", "usr-kevin", "cat-elektronik", "Custom Aluminum 65% & Retro Handheld", "custom-aluminum-65-retro", "Keyboard mekanikal CNC aluminum hot-swap + konsol retro handheld.", "Seperti Baru", "Switch terlubrikasi rapi, baterai handheld sehat.", 2_950_000, 2_600_000, True, 0, "Tangerang", "GADGET", "SOLD", "/images/keyboard-retro.jpg", 318),
]


def seed_database(db: Session) -> dict[str, int]:
    for key, (val, desc) in SEED_SETTINGS.items():
        if db.get(Setting, key) is None:
            db.add(Setting(setting_key=key, setting_value_json=val, description=desc))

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

    if db.execute(select(AuditLog).limit(1)).scalar_one_or_none() is None:
        db.add(
            AuditLog(
                actor_id="stf-admin",
                actor_role="SUPER_ADMIN",
                action="SYSTEM_INITIALIZED",
                entity_type="database",
                entity_id="second",
                detail="Database SECOND (12 tabel inti) siap melayani Web User & App Pengelola.",
            )
        )

    db.commit()
    return {
        "tables": 12,
        "categories": len(SEED_CATEGORIES),
        "users_and_staff": len(SEED_USERS),
        "listings": len(SEED_LISTINGS),
    }


def main() -> None:
    if get_settings().app_env.lower() == "production":
        raise SystemExit("Refusing to run the development demo seed in production.")

    Base.metadata.create_all(bind=engine, checkfirst=True)
    with SessionLocal() as db:
        counts = seed_database(db)
    print(f"SECOND MySQL (`second`, 12 essential tables) ready: {counts}")


if __name__ == "__main__":
    main()
