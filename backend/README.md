# SECOND (Barang Bekas) — Shared Python + MySQL REST JSON Backend

Satu database **MySQL (`second`, 12 tabel inti)** di Laragon dan satu backend **Python FastAPI** yang melayani **Web User** (`web/`) saat ini sekaligus **App Pengelola** (Admin/Moderator/CS/Finance) & **Mobile App** di masa depan.

## Struktur Database MySQL (`second` — 12 Tabel Inti)

Dirampingkan khusus untuk tabel yang benar-benar penting & dipakai:

| # | Tabel | Fungsi |
| :--- | :--- | :--- |
| 1 | `users` | Akun User (pembeli/penjual) & Staff App Pengelola (`role`), profil, alamat/rekening/KYC (terenkripsi & masked), saldo dompet |
| 2 | `categories` | Master 7 kategori barang bekas |
| 3 | `listings` | Iklan barang bekas, foto JSON (wajib `>= 1` foto, EXIF stripped), status moderasi & stok |
| 4 | `saved_listings` | Wishlist / favorit user |
| 5 | `cart_items` | Keranjang belanja user (auth-only) |
| 6 | `conversations` | Ruang chat & status tawaran nego unik per `(listing, buyer, seller)` |
| 7 | `chat_messages` | Pesan chat & kartu tawaran nego |
| 8 | `orders` | Pesanan split per penjual, pembayaran, escrow, kurir & no. resi unik, snapshot item & biaya |
| 9 | `disputes` | Komplain pesanan, bukti, alur retur & putusan CS |
| 10 | `wallet_transactions` | Mutasi dompet, penahanan/pencairan escrow, biaya posting, refund & payout (maker-checker) |
| 11 | `audit_logs` | Jejak aksi penting admin/sistem, laporan user & cursor delta sync App Pengelola |
| 12 | `settings` | Pengaturan tarif fee (`500 / 1000 / 10000`, `fee_cadence: PER_ITEM`), kurir & kata terlarang |

- DDL SQL mandiri: [`sql/schema_mysql.sql`](./sql/schema_mysql.sql) (InnoDB, `utf8mb4_unicode_ci`, kompatibel MySQL 8.4 Laragon & MariaDB 10.4 XAMPP)
- Backup database lokal dibuat dengan `.\backup_db.ps1` dan disimpan di `backups/`; backup berisi data dan tidak ikut commit. Gunakan `schema_mysql.sql` untuk menyiapkan skema kosong.

## Cara Menjalankan (Windows PowerShell)

```powershell
cd backend
.\start_backend.ps1
```

Atau manual:
```powershell
.\.venv\Scripts\python.exe scripts\init_db.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
.\.venv\Scripts\python.exe -m pytest -v
```

Swagger UI: `http://127.0.0.1:8000/docs` · OpenAPI JSON: [`docs/openapi.json`](./docs/openapi.json)

## Akun Seed Lokal (Development Only)

`scripts/init_db.py` menolak berjalan saat `APP_ENV=production` agar akun demo tidak dibuat di database produksi.

- **Web User Demo:** `user` / `234` (plus penjual demo `nadia.putri`, `rama.pratama`, dll. — `Demo1234!`)
- **App Pengelola Staff:** `admin` (`Admin1234!`), `moderator`, `cs.dispute`, `finance`, `finance2` (`Staff1234!`)
