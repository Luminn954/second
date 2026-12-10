# SECOND (Barang Bekas) — Shared Python + MySQL REST JSON Backend

Satu database **MySQL (`second`, 8 tabel berbahasa Indonesia)** di Laragon dan satu backend **Python FastAPI** yang melayani **Web Pengguna** (`web/`) serta **App Pengelola Android**. Web dan APK membaca serta menulis ke backend dan database yang sama.

## Struktur Database MySQL (`second` — 8 Tabel)

Model aktif memakai delapan tabel. Saat backend menyala, sinkronisasi skema membuat tabel yang belum ada dan menambahkan kolom baru yang aman tanpa menghapus atau menimpa data. Kolom wajib baru tanpa nilai bawaan perlu migrasi backfill eksplisit sebelum backend menyala.

| # | Tabel | Fungsi |
| :--- | :--- | :--- |
| 1 | `pengguna` | Akun pengguna (pembeli/penjual) & petugas, profil, alamat, rekening, KYC (terenkripsi & masked), daftar **Favorit** (`favorit_json`), dan saldo dompet |
| 2 | `kategori` | Master 7 kategori katalog web (Elektronik, Fashion, Furnitur, Hobi, Otomotif, Olahraga, Koleksi) |
| 3 | `barang` | Iklan barang bekas di Katalog & Toko Saya, foto JSON (wajib `>= 1` foto asli, EXIF dihapus), status kurasi & stok |
| 4 | `keranjang` | Keranjang belanja pengguna (wajib login) |
| 5 | `chat_nego` | Ruang chat & tawar-menawar langsung per `(barang, pembeli, penjual)` beserta riwayat pesan (`pesan_json`) |
| 6 | `dompet` | Mutasi saldo, top up, pencairan, biaya, pembayaran dan catatan pesanan (`rekening_json`) |
| 7 | `pengaturan` | Konfigurasi biaya, kurir, moderasi, serta aturan marketplace yang dibaca bersama oleh semua server |
| 8 | `jejak_aktivitas` | Log audit permanen, laporan pengguna, kunci sinkronisasi, dan cursor delta untuk admin |

Rincian pesanan dan perjalanan pengiriman saat ini disimpan sebagai JSON pada baris transaksi terkait di `dompet`. Pesanan baru menambah saldo penjual saat pembayaran terkonfirmasi; order lama tetap mengikuti status yang tersimpan.

Pengaturan yang sebelumnya tersimpan lokal di `app_settings.json` diimpor ke MySQL saat backend mulai, tanpa menimpa nilai yang sudah ada di database. Perubahan berikutnya langsung disimpan dalam transaksi MySQL bersama log audit. Data audit dan cursor delta juga bertahan setelah backend dimulai ulang.

- DDL SQL untuk database kosong: [`sql/schema_mysql.sql`](./sql/schema_mysql.sql) (InnoDB, `utf8mb4_unicode_ci`, kompatibel MySQL 8.4 Laragon & MariaDB 10.4 XAMPP). Untuk database aktif, biarkan backend menyinkronkan skema; jangan impor DDL bootstrap ke database yang sudah berisi data.
- Backup database lokal dibuat dengan `.\backup_db.ps1` dan disimpan di `backups/`; backup berisi data dan tidak ikut commit. Berkas SQL bootstrap hanya untuk database kosong.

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
