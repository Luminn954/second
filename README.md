# Barang Bekas — Marketplace C2C Platform

Ekosistem Marketplace C2C barang bekas multi-kategori yang terdiri dari:
- **Web User:** Antarmuka bagi pengguna (Pembeli & Penjual) untuk katalog, pasang iklan, chat & nego, checkout, saldo penjual, dan pelacakan pengiriman.
- **App Pengelola:** Aplikasi khusus Admin & Petugas untuk moderasi listing, verifikasi KYC, pengelolaan pengguna, mutasi dompet, dan payout.
- **Shared Backend API:** Satu backend & database terpusat sebagai *Single Source of Truth* yang menyambungkan Web User dan App Pengelola secara real-time.

Pembayaran order baru yang terkonfirmasi langsung menambah saldo penjual. Order lama yang masih memiliki dana tertahan tetap diselesaikan dengan alur sebelumnya.

## Struktur Target Web
- **`web/` (Source Utama):** Aplikasi Next.js yang dipakai sebagai target utama untuk pengembangan halaman landing, login, dan deployment.
- **`index.html` & `login.html` (Root):** Preview statis mandiri untuk dibuka langsung di browser (`file:///`) tanpa menjalankan dev server; bukan source aplikasi utama maupun target deployment.

## Menjalankan Web

```powershell
cd web
npm ci
npm run dev
```

Login akun demo `user` dapat diaktifkan khusus untuk pengembangan lokal dengan mengisi `NEXT_PUBLIC_DEMO_PASSWORD` di `web/.env.local`. Salin format dari `.env.example`, lalu isi sendiri nilainya. Jangan gunakan akun demo atau autentikasi browser lokal ini untuk produksi; autentikasi produksi harus memakai backend.

## Dokumen
- [docs/PRD.md](./docs/PRD.md) — Product Requirements Document (Final v1.1, direview bersama Antigravity & OpenAI Codex).
