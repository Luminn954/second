# Product Requirements Document (PRD): Platform Marketplace C2C Barang Bekas

> [!NOTE]
> **Status Dokumen:** Final v1.1 (Disusun oleh Antigravity & telah melalui *cross-review* arsitektur bersama OpenAI Codex)  
> **Model Bisnis:** Marketplace C2C Multi-Kategori (User bisa membeli sekaligus menjual barang bekas)  
> **Ekosistem Platform:** **Web App** (khusus User: Pembeli & Penjual) ↔ **App Pengelola** (khusus Admin & Petugas) melalui **1 Shared Backend API**

---

## 1. Ringkasan Eksekutif & Visi Produk

### 1.1 Latar Belakang Masalah
Transaksi jual-beli barang bekas antar-pengguna (C2C) di Indonesia sering terhambat oleh tiga masalah utama:
1. **Risiko penipuan & ketidaksesuaian kondisi barang:** Pembeli ragu transfer langsung tanpa rekening bersama (escrow), dan deskripsi kondisi barang bekas sering tidak jujur atau menyembunyikan minus.
2. **Proses tawar-menawar (nego) terpisah dari transaksi:** Di banyak platform iklan baris, chat nego terjadi di luar sistem sehingga harga deal tidak tersinkronisasi dengan checkout, ongkir, maupun bukti sengketa.
3. **Operasional moderasi, sengketa, & keuangan yang lambat:** Pengelola kesulitan memoderasi listing bermasalah, memverifikasi penjual, memproses retur/komplain, serta mengaudit escrow secara real-time tanpa aplikasi operasional khusus yang menyambung langsung ke web user.

### 1.2 Visi Solusi
Membangun ekosistem marketplace barang bekas lintas kategori yang **aman, transparan, dan terintegrasi secara real-time** terdiri dari dua klien terpisah yang tersambung ke satu backend terpusat (*Single Source of Truth*):
- **Web User:** Antarmuka utama bagi masyarakat untuk menjual barang bekas, mencari barang lintas kategori, bernegosiasi harga melalui chat, bertransaksi aman dengan sistem **Escrow (Rekening Bersama)**, dan melacak pengiriman.
- **App Pengelola (Petugas/Admin):** Aplikasi khusus tim operasional (`Super Admin`, `Moderator`, `CS/Dispute`, `Finance`) untuk memoderasi listing, memverifikasi penjual, menyelesaikan sengketa & retur, menyetujui pencairan dana (*dual-control*), serta memantau kesehatan transaksi secara real-time.

---

## 2. Tujuan Bisnis & Metrik Keberhasilan (KPI)

| Dimensi | Metrik Utama (KPI) | Target Awal (Fase MVP) |
| :--- | :--- | :--- |
| **Pertumbuhan** | Jumlah listing aktif terverifikasi & penjual aktif bulanan | Tumbuh konsisten dengan rasio listing lolos moderasi > 80% |
| **Konversi Transaksi** | Rasio *Chat/Nego* → *Checkout Dibayar* | ≥ 15% dari sesi nego aktif |
| **Kecepatan Operasional** | *Listing Pre-Moderation SLA* (App Pengelola) | < 30 menit pada jam operasional |
| **Kepercayaan & Keamanan** | Tingkat sengketa (*Dispute Rate*) & *Dispute Resolution SLA* | Dispute < 3% dari total order; selesai < 48 jam |
| **Akurasi Keuangan** | Akurasi rekonsiliasi *Escrow Ledger* & *Payout SLA* | 100% cocok (nol selisih); pencairan dana < 1×24 jam kerja |

---

## 3. Persona & Matriks Peran (RBAC)

Otorisasi ditegakkan ketat di **backend sampai level kepemilikan objek (*Object-Level Authorization*)**, bukan sekadar pemisahan UI atau prefix route. Akun `User` Web tidak pernah dapat mengakses endpoint `Staff/Admin`, dan antar-user tidak pernah dapat membaca/mengubah chat, order, penawaran, bukti dispute, maupun payout milik user lain.

### 3.1 Peran di Web (User)
- **Pengunjung (Guest):** Dapat mencari, memfilter, melihat detail barang bekas, profil publik penjual, dan estimasi ongkir tanpa login.
- **User Terdaftar (Pembeli & Penjual dalam 1 Akun):**
  - *Sebagai Pembeli:* Chat & menawar harga, keranjang & checkout via escrow, melacak paket, konfirmasi penerimaan, mengajukan komplain/retur, dan menerima pengembalian dana (*refund*).
  - *Sebagai Penjual:* Memasang iklan barang bekas, membalas chat & menerima/menolak/tawar balik penawaran, mengirim barang via kurir terintegrasi, menanggapi komplain, serta menarik saldo hasil penjualan.

### 3.2 Peran di App Pengelola (Petugas & Admin)
- **Super Admin:** Kelola akun petugas, peran, batas ambang *maker-checker*, konfigurasi biaya layanan, katalog kategori awal, dan akses audit log penuh.
- **Petugas Moderasi (Kurator):** Mengambil (*claim/lease*) antrean review *pre-moderation* listing baru/editan berisiko tinggi, memverifikasi KYC penjual (akses dokumen terbatas pada tiket yang sedang di-claim), dan menindak laporan user.
- **Petugas CS / Dispute:** Menangani tiket komplain transaksi, meninjau transkrip chat nego, bukti pengiriman, dan bukti foto/video unboxing; menentukan keputusan sengketa (termasuk alur retur barang).
- **Petugas Finance:** Memantau *Escrow Ledger*, melakukan rekonsiliasi Payment Gateway/refund/chargeback, serta memverifikasi dan mengeksekusi pencairan saldo (*payout*) penjual.

---

## 4. Arsitektur Sistem & Koneksi Web ↔ App Pengelola

Web User dan App Pengelola **tidak saling terhubung langsung**, melainkan tersambung ke **1 Shared Backend API + 1 Database Transaksional + 1 Real-time Hub**.

> [!IMPORTANT]
> **Prinsip Sinkronisasi Real-Time:** Kanal WebSocket/Push hanya berfungsi sebagai *event notification / trigger*. **Backend REST API & Database tetap menjadi satu-satunya sumber kebenaran (*Source of Truth*)**. Saat App Pengelola offline lalu tersambung kembali, klien wajib melakukan *delta/state sync* ke API sebelum mengeksekusi aksi.

```mermaid
flowchart LR
    subgraph Clients["Aplikasi Klien"]
        WEB["Web User (Pembeli & Penjual)"]
        APP["App Pengelola (Admin & Petugas)"]
    end

    subgraph Core["Shared Backend Platform"]
        GW["API Gateway & Object-Level RBAC (/api/v1/user/* & /api/v1/admin/*)"]
        RT["Realtime Event Hub (WebSocket & Push Hint)"]
        SVC["Core Services (Listing, Chat/Nego, Order/Escrow, Return/Dispute, Payout)"]
        DB[("PostgreSQL (Single Source of Truth)")]
        CACHE[("Redis (Queue, Lease Locks, Rate Limit)")]
        OBJ[("Object Storage (Foto Barang, KYC Terenkripsi, Bukti Dispute)")]
    end

    subgraph External["Integrasi Pihak Ketiga (MVP: 1 PG + 1 Kurir)"]
        PG["Payment Gateway & Disbursement (QRIS, VA, E-Wallet, Payout)"]
        SHIP["Shipping Aggregator / Kurir (Ongkir, Pickup/AWB, Signed Webhook)"]
        NOTIF["Notification Service (FCM Push App, Web Push, Email)"]
    end

    WEB <--> GW
    APP <--> GW
    WEB <--> RT
    APP <--> RT

    GW --> SVC
    SVC <--> RT
    SVC <--> DB
    SVC <--> CACHE
    SVC <--> OBJ

    SVC <--> PG
    SVC <--> SHIP
    SVC --> NOTIF
    NOTIF --> WEB
    NOTIF --> APP
```

### 4.1 Matriks Sinkronisasi Real-Time (Web ↔ App)

| Kejadian di Web User | Efek di App Pengelola | Aksi di App Pengelola | Efek di Web User |
| :--- | :--- | :--- | :--- |
| Penjual buat listing baru / edit berisiko tinggi | Masuk antrean *pre-moderation* (`PENDING_REVIEW`) + push notif Petugas Moderasi | Petugas `Approve` / `Minta Revisi` / `Reject` | Status listing langsung berubah (`ACTIVE` / `NEEDS_REVISION` / `REJECTED`) + alasan tampil di penjual |
| Pembeli bayar checkout via Payment Gateway | Order muncul di monitor transaksi & dana tercatat di *Escrow Ledger* (`PAID_IN_ESCROW`) | Finance pantau rekonsiliasi & anomali (*late payment* / *chargeback*) | Penjual dapat notifikasi segera kirim barang; status pembayaran & order ter-update |
| Pembeli buka komplain sebelum batas auto-complete | Dana escrow & payout otomatis `FROZEN`; tiket prioritas masuk antrean CS | CS investigasi → putuskan `Release`, `Refund`, atau `Return Required` (+ checker jika di atas ambang) | Status order/retur/refund berubah real-time + instruksi retur atau pencairan tampil di kedua pihak |
| Penjual ajukan tarik saldo (*payout*) | Masuk antrean verifikasi Finance (wajib *maker-checker* di atas ambang nominal) | Finance approve → disbursement dipicu | Status payout berubah `PROCESSING` → `COMPLETED` / `FAILED` dengan rincian mutasi |
| User laporkan barang ilegal / akun penipu | Masuk antrean moderasi prioritas dengan eskalasi SLA | Petugas `Takedown` listing atau `Suspend/Ban` akun | Listing langsung hilang dari katalog Web; akun ter-suspend diblokir transaksi |
| — | — | Super Admin update master kategori, aturan fee, atau daftar kata terlarang | Katalog, filter, & validasi pasang iklan di Web langsung menyesuaikan |

---

## 5. Ruang Lingkup Fitur — Platform 1: Web User

### 5.1 Autentikasi, Akun & Kepercayaan (Trust)
- Registrasi & login menggunakan Email atau Nomor HP (verifikasi OTP). *(Google OAuth dapat menyusul jika tidak menghambat rilis MVP.)*
- Profil publik penjual: nama, kota, foto profil, tanggal bergabung, jumlah terjual, tingkat respons chat, dan **Badge Terverifikasi** (jika KYC disetujui di App Pengelola).
- Manajemen alamat (pengiriman pembeli & pickup penjual) serta rekening bank tujuan pencairan/refund (ditampilkan tersamarkan `****1234` setelah tersimpan).
- Pengajuan **Verifikasi Identitas (KYC)** (KTP + selfie terenkripsi), wajib sebelum pencairan saldo pertama (atau di atas ambang nominal tertentu).

### 5.2 Katalog, Pencarian & Filter Multi-Kategori
- **Kategori Multi-Level Terkurasi (MVP):** Mendukung multi-kategori umum (Elektronik, Fashion, Furnitur, Hobi/Buku, Perlengkapan Rumah, dll.) dengan **skema atribut terstruktur yang ditetapkan tim** (mis. brand, kondisi, ukuran/spesifikasi utama, kelengkapan).
- **Standar Tingkat Kondisi Barang (*Condition Grading*):**
  1. `Seperti Baru` — Hampir tidak ada tanda pemakaian.
  2. `Sangat Baik` — Pemakaian ringan, fungsi 100% normal.
  3. `Baik` — Ada bekas pakai wajar yang terlihat, fungsi normal.
  4. `Layak Pakai (Ada Minus)` — Ada cacat fisik/fungsi yang wajib dijelaskan & difoto.
- Pencarian kata kunci, filter kategori, kota/lokasi, rentang harga, kondisi, opsi *"Bisa Nego"*, dan sorting (Terbaru, Termurah, Termahal).
- Tombol **Laporkan Iklan** pada setiap halaman produk.

### 5.3 Manajemen Listing Barang Bekas (Penjual)
- Upload **3–10 foto** (otomatis kompresi WebP & **penghapusan metadata EXIF/GPS** demi privasi lokasi rumah penjual).
- Detail barang: judul, kategori & atribut terstruktur, tingkat kondisi, deskripsi + kolom wajib *Catatan Minus/Kelengkapan*, harga jual, toggle **Bisa Nego** (opsional harga minimum otomatis tolak), kuantitas stok (default `1` untuk barang bekas unik), berat (gram), dimensi paket, dan alamat pickup.
- **Kebijakan Moderasi Ketat di MVP (Pre-Moderation):**
  - Seluruh listing baru **wajib melalui Pre-Moderation** di App Pengelola (`PENDING_REVIEW` → `ACTIVE`).
  - Edit minor (menurunkan harga dalam batas wajar atau menonaktifkan stok) langsung berlaku; edit berisiko tinggi (ganti foto, judul, kategori, deskripsi, atau lonjakan harga ekstrem) otomatis kembali ke `PENDING_REVIEW`.
  - Siklus status listing: `DRAFT` → `PENDING_REVIEW` → `ACTIVE` / `NEEDS_REVISION` / `REJECTED` → `RESERVED` → `SOLD` / `ARCHIVED` / `TAKEDOWN`.

### 5.4 Chat Real-Time & Fitur Nego (Offer Engine)
- Ruang chat terikat unik pada `(listing_id, buyer_id, seller_id)` sehingga kartu produk selalu terlihat di konteks percakapan.
- **Alur Penawaran (Nego):**
  1. Pembeli mengirim **Offer Card** dengan nominal tawaran.
  2. Penjual dapat memilih: **Terima**, **Tolak**, atau **Tawar Balik (Counter-Offer)**.
  3. Jika **Diterima**, sistem menerbitkan `AcceptedOffer` khusus untuk pembeli tersebut dengan masa berlaku (default **24 jam**).
  4. **Aturan Konkurensi Stok = 1:** `AcceptedOffer` *belum* mengunci stok dari pembeli lain sampai pembeli melakukan checkout (`RESERVED`). Jika barang dibeli orang lain atau listing berubah sebelum checkout, sistem memvalidasi ulang saat checkout dan menandai offer sebagai `EXPIRED_ITEM_SOLD` atau `INVALIDATED_PRICE_CHANGED`.
- Peringatan keamanan otomatis di ruang chat agar transaksi & pembayaran tetap melalui escrow platform.

### 5.5 Keranjang, Checkout, Payment, Refund & Escrow
- **Aturan Pemisahan Order Multi-Item / Multi-Penjual:**
  - Keranjang mengelompokkan barang berdasarkan penjual.
  - Setiap **1 penjual menghasilkan 1 `Order` terpisah** (jika pembeli checkout dari 2 penjual sekaligus dalam 1 sesi pembayaran, backend membuat 1 `PaymentTransaction` induk yang memecah menjadi 2 `Order` independen per penjual sehingga pengiriman, escrow, dan komplain per penjual tidak saling memblokir).
  - Saat tombol **Bayar** ditekan, transaksi database atomik (`SELECT ... FOR UPDATE`) melakukan **validasi ulang stok, status listing `ACTIVE`, dan masa berlaku `AcceptedOffer`**, lalu mengunci stok (`RESERVED`) selama **30 menit** dan menyimpan **immutable snapshot** (harga barang/nego, ongkir, biaya layanan, alamat, dan detail barang).
- **Pemisahan Status Pembayaran, Refund, & Order (Asinkron):**
  - `payment_status`: `PENDING`, `PAID`, `EXPIRED`, `FAILED`, `LATE_PAID_NEEDS_REFUND`.
  - **Penanganan Late Webhook:** Jika webhook `PAID` dari Payment Gateway datang terlambat setelah order berstatus `EXPIRED` (dan stok sudah dibuka kembali/terbeli orang lain), sistem tidak mengaktifkan order ganda, melainkan otomatis menandai `LATE_PAID_NEEDS_REFUND`, mencatat dana masuk di ledger, dan memicu alur refund + alert ke App Finance.
  - `refund_status`: `NOT_APPLICABLE`, `PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED_MANUAL_FALLBACK`. Karena kanal Indonesia (VA/QRIS) sering tidak mendukung *auto-reversal* ke sumber asal, refund diproses melalui **Saldo Refund User** (dapat dipakai belanja ulang atau ditarik ke rekening bank terverifikasi) atau *disbursement* langsung sesuai kapabilitas gateway.
- **Chargeback & Kewajiban Negatif (*Negative Balance Liability*):**
  - Jika terjadi *chargeback* atau koreksi gateway setelah dana terlanjur dicairkan ke penjual, *Escrow Ledger* mencatat entri kewajiban debit pada akun penjual, menahan payout berikutnya, dan menandai akun di App Finance untuk penagihan/penyelesaian.

#### State Machine Pesanan, Retur & Escrow

```mermaid
stateDiagram-v2
    [*] --> WAITING_PAYMENT: Checkout dibuat (Stok RESERVED 30m)
    WAITING_PAYMENT --> EXPIRED: Timeout bayar (Stok kembali ACTIVE)
    EXPIRED --> LATE_PAID_REFUND: Late Webhook PAID (Alert Finance)
    WAITING_PAYMENT --> PAID_IN_ESCROW: Webhook Payment PAID (Stok SOLD)

    PAID_IN_ESCROW --> CANCELLED_REFUNDED: Penjual batal / lewat SLA kirim 2x24j
    PAID_IN_ESCROW --> SHIPPED: Kurir pickup / AWB terverifikasi

    SHIPPED --> DELIVERED: Webhook kurir menyatakan terkirim
    DELIVERED --> COMPLETED: Konfirmasi buyer / Auto-complete H+2 (Server Time)
    DELIVERED --> DISPUTED: Komplain sebelum tenggat (Escrow FROZEN)

    DISPUTED --> COMPLETED: Putusan CS -> Release ke Penjual
    DISPUTED --> REFUNDED: Putusan CS -> Refund tanpa retur (mis. paket hilang/palsu berat)
    DISPUTED --> RETURN_REQUIRED: Putusan CS -> Wajib Retur Barang

    RETURN_REQUIRED --> RETURN_IN_TRANSIT: Buyer kirim balik dalam 3x24j (Resi Retur)
    RETURN_REQUIRED --> COMPLETED: Buyer lewat batas kirim retur -> Release ke Penjual
    RETURN_IN_TRANSIT --> RETURN_DELIVERED: Webhook kurir retur sampai ke Penjual
    RETURN_DELIVERED --> REFUNDED: Penjual konfirmasi / Auto-confirm retur H+2 -> Refund Buyer
    RETURN_DELIVERED --> DISPUTED: Penjual sanggah kondisi barang retur (CS Investigasi)

    COMPLETED --> [*]: Dana cair ke Saldo Penjual (minus fee)
    CANCELLED_REFUNDED --> [*]: Dana masuk Refund Ledger
    LATE_PAID_REFUND --> [*]: Dana masuk Refund Ledger
    REFUNDED --> [*]: Dana masuk Refund Ledger
```

### 5.6 Pengiriman, Pelacakan, Komplain & Retur Minimum
- **Pengiriman & Anti-Resi Palsu:**
  - Prioritas utama di MVP: **Generate AWB / Request Pickup langsung via 1 Shipping Aggregator** dengan *signed tracking webhook* sehingga nomor resi dan status pergerakan tervalidasi otomatis.
  - **Fallback Input Resi Manual (Terkontrol):** Jika kurir tertentu butuh input manual, sistem menyimpan `(courier_code, tracking_number)` dengan **validasi keunikan / deteksi resi ganda** (menolak nomor resi yang pernah dipakai order lain). Jika resi tidak menunjukkan pergerakan scan kurir dalam **48 jam**, sistem otomatis memberi peringatan & eskalasi tiket ke App CS.
  - SLA kirim penjual: **2×24 jam hari kerja** setelah pembayaran; jika lewat, order otomatis dibatalkan & dana di-refund.
- **Komplain vs Auto-Complete (Berbasis Waktu Server):**
  - Tenggat auto-complete adalah **H+2 (48 jam) setelah `delivered_at`** berdasarkan **waktu server UTC**.
  - Pembukaan komplain menggunakan transaksi DB atomik yang memeriksa `NOW() < auto_complete_at`: begitu tiket komplain terbuka, status order langsung berubah ke `DISPUTED`, escrow & payout langsung `FROZEN`, dan job auto-complete dibatalkan.
  - **Proteksi Upload Bukti Detik Terakhir:** Klik "Ajukan Komplain" langsung merekam `dispute_opened_at` dan membekukan escrow terlebih dahulu, lalu memberi jendela tambahan singkat (mis. **6 jam**) untuk menyelesaikan unggahan foto/video unboxing agar pembeli tidak kalah tenggat karena koneksi lambat.
- **Alur Retur Minimum di MVP:**
  - Untuk klaim barang rusak, salah kirim, atau tidak sesuai deskripsi, Petugas CS di App Pengelola dapat menetapkan status `RETURN_REQUIRED`.
  - **Aturan Retur:** Pembeli wajib mengirim balik barang dalam **3×24 jam** menggunakan resi retur terlacak; biaya ongkir retur ditanggung penjual (dipotong dari saldo/deposit atau ditanggung subsidi operasional MVP jika penjual bersalah); refund baru dieksekusi setelah paket retur berstatus `RETURN_DELIVERED` (dan dikonfirmasi penjual atau auto-confirm H+2, dengan opsi sanggahan penjual ke CS jika barang retur tidak sesuai).
- **Saldo Penjual & Payout:** Menampilkan *Dana di Escrow*, *Saldo Siap Tarik*, *Kewajiban/Hold* (jika ada), dan riwayat penarikan dana ke rekening bank terverifikasi.

---

## 6. Ruang Lingkup Fitur — Platform 2: App Pengelola (Petugas & Admin)

App Pengelola dirancang **queue-driven, tahan putus koneksi, dan menerapkan kontrol keuangan ketat**.

### 6.1 Autentikasi Staff, RBAC Ketat & Audit Trail
- Tabel & layanan autentikasi staff terpisah dari user biasa; akun hanya dibuat oleh `Super Admin`.
- Wajib **2FA (TOTP/OTP)** dan manajemen sesi perangkat (Super Admin dapat mencabut token perangkat seketika).
- **Akses Data Sensitif Terbatas (*Need-to-Know*):** Dokumen KYC (KTP/selfie) hanya bisa dibuka melalui *short-lived signed URL* oleh petugas yang sedang memegang *lease* tiket KYC/Dispute terkait, nomor rekening selalu tersamarkan (`****1234`), dan **setiap aksi melihat data PII dicatat di Audit Log**.
- **Immutable Audit Log:** Append-only untuk semua aksi penting (`APPROVE_LISTING`, `REJECT_LISTING`, `VIEW_KYC`, `RESOLVE_DISPUTE`, `APPROVE_PAYOUT`, `BAN_USER`, `CHANGE_CONFIG`) lengkap dengan `staff_id`, `timestamp`, `reason`, dan snapshot `before/after`.

### 6.2 Dashboard & Manajemen Antrean Tahan Konflik (*Queue Resilience*)
- Ringkasan real-time: antrean moderasi listing, tiket dispute aktif, antrean KYC & payout, alert *late payment / tracking macet*, serta indikator tiket mendekati batas SLA.
- **Expiring Lease & Optimistic Concurrency (`version`):**
  - Petugas mengambil item dengan *lease* berbatas waktu (mis. 15 menit, diperpanjang via *heartbeat* saat aktif).
  - Setiap aksi simpan/keputusan wajib menyertakan nomor versi (`If-Match` / `expected_version`). Jika petugas sempat offline dan tiket sudah diambil/diproses petugas lain, backend menolak dengan `409 Conflict` sehingga tidak ada keputusan ganda atau saling timpa.
- **Pemulihan Offline & Eskalasi SLA:**
  - Saat koneksi App Pengelola kembali online, klien otomatis menyinkronkan ulang state antrean dari REST API.
  - Jika tiket mendekati batas SLA (mis. 75% SLA terlewati) atau *lease* kedaluwarsa karena petugas tidak responsif, sistem otomatis melepas *lease*, mengembalikan ke antrean prioritas, dan mengirim notifikasi eskalasi ke supervisor/petugas cadangan.

### 6.3 Moderasi Listing, Laporan & Verifikasi KYC
- Layar review cepat: galeri foto (zoomable), judul, kategori & atribut kondisi, catatan minus, harga, dan riwayat reputasi penjual.
- Aksi cepat: **Approve**, **Minta Revisi** (template alasan terstruktur + catatan), atau **Reject / Takedown**.
- Antrean **Verifikasi KYC Penjual**: cek kecocokan KTP, selfie, dan nama pemilik rekening (`Approve` / `Reject` dengan alasan).

### 6.4 Dispute Center & Dual-Control (*Maker-Checker*)
- Satu layar investigasi terpadu: detail order (snapshot harga/nego/ongkir), **transkrip chat nego (read-only)**, timeline tracking kurir, bukti foto/video unboxing pembeli, tanggapan penjual, serta status pengiriman retur (jika ada).
- Pilihan keputusan CS:
  - **Release ke Penjual**
  - **Wajib Retur Barang (`RETURN_REQUIRED`)** — menetapkan tenggat retur & penanggung ongkir retur
  - **Refund Penuh ke Pembeli** (langsung jika barang hilang/terbukti penipuan, atau setelah `RETURN_DELIVERED`)
- **Dual-Control (*Maker-Checker*) Wajib:**
  - Keputusan dispute bernilai tinggi (mis. order > Rp 2.000.000 atau kasus sensitif) dan **payout di atas ambang nominal** (mis. > Rp 5.000.000) masuk status `PENDING_SECOND_APPROVAL`.
  - Backend menegakkan aturan keras `checker_staff_id != maker_staff_id`: pembuat keputusan/pengajuan tidak boleh menyetujui tindakannya sendiri.

### 6.5 Manajemen Keuangan, Escrow Ledger & Rekonsiliasi
- **Double-Entry Escrow Ledger:** Mencatat setiap pergerakan dana secara immutable (pembayaran masuk, *late payment*, penahanan escrow, potongan biaya platform, pencairan ke saldo penjual, refund ke pembeli, payout ke bank, dan *chargeback liability*).
- **Antrean Payout & Rekonsiliasi:**
  - Validasi kecocokan nama rekening dengan KYC, persetujuan tunggal atau *maker-checker* sesuai ambang nominal, pemicu disbursement Payment Gateway (dengan fallback ekspor manual tercatat jika gateway gangguan).
  - Halaman **Rekonsiliasi Harian** untuk membandingkan mutasi Payment Gateway vs Ledger sistem dan menindaklanjuti item `LATE_PAID_NEEDS_REFUND` / `FAILED_MANUAL_FALLBACK`.

### 6.6 Master Data & Manajemen User
- Pengelolaan daftar kategori terkurasi (aktif/nonaktif), daftar kata/barang terlarang, serta konfigurasi tarif biaya layanan dan ambang batas *maker-checker*.
- Pencarian user, riwayat transaksi & sengketa, serta aksi `Peringatan`, `Suspend`, atau `Ban` (otomatis menurunkan semua listing aktif dan menahan payout bermasalah).

---

## 7. Ringkasan Model Data Inti

```mermaid
erDiagram
    USERS ||--o{ LISTINGS : creates
    USERS ||--o{ ORDERS : buys
    USERS ||--o{ PAYOUT_REQUESTS : requests
    CATEGORIES ||--o{ LISTINGS : categorizes
    LISTINGS ||--o{ CONVERSATIONS : has
    CONVERSATIONS ||--o{ MESSAGES : contains
    CONVERSATIONS ||--o{ OFFERS : negotiates
    PAYMENT_TRANSACTIONS ||--|{ ORDERS : funds
    LISTINGS ||--o{ ORDERS : ordered_in
    ORDERS ||--|| SHIPMENTS : tracked_by
    ORDERS ||--o| DISPUTES : may_have
    DISPUTES ||--o| RETURN_SHIPMENTS : requires
    ORDERS ||--o{ ESCROW_LEDGER : records
    ORDERS ||--o{ REFUND_REQUESTS : refunds
    STAFF_USERS ||--o{ APPROVAL_REQUESTS : maker_checker
    STAFF_USERS ||--o{ AUDIT_LOGS : logs
```

Entitas kunci yang dibangun sejak MVP:
1. `users`, `user_addresses`, `user_bank_accounts` (terenkripsi), `user_kyc_submissions`.
2. `staff_users`, `staff_roles_permissions`, `staff_sessions`, `queue_leases`, `approval_requests` (maker-checker).
3. `categories`, `listings` (dengan kolom `version` untuk optimistic lock), `listing_media`, `listing_attributes_jsonb`.
4. `conversations`, `messages`, `offers`.
5. `payment_transactions`, `orders` (snapshot harga/ongkir/fee/alamat + `auto_complete_at`), `order_items`, `shipments` (indeks unik `(courier_code, tracking_number)`).
6. `disputes`, `dispute_evidence`, `return_shipments`, `user_reports`.
7. `escrow_ledger_entries` (immutable double-entry), `refund_requests`, `payout_requests`.
8. `audit_logs` (append-only, termasuk log akses PII/KYC).

---

## 8. Standar Integrasi & Kontrak API (Web ↔ App)

1. **Pemisahan Namespace & Object-Level Authorization:**
   - Web User: `/api/v1/public/*` dan `/api/v1/user/*` (`audience = "user"`), setiap resource memverifikasi kepemilikan `user_id` di layer service/query.
   - App Pengelola: `/api/v1/admin/*` (`audience = "staff"` + klaim role/permission granular + validasi lease/maker-checker).
2. **Idempotency & Transaksi Atomik:**
   - Wajib `Idempotency-Key` pada `POST /orders/checkout`, webhook Payment Gateway & Kurir, `POST /admin/disputes/:id/resolve`, `POST /admin/payouts/:id/approve`, dan eksekusi refund.
3. **Concurrency Control:**
   - Row-level lock (`SELECT ... FOR UPDATE`) saat checkout barang stok = 1 dan pembukaan komplain vs auto-complete.
   - Optimistic locking (`version` / `If-Match`) untuk seluruh aksi antrean petugas di App Pengelola.
4. **Real-Time Events & Reconciliation:**
   - WebSocket/FCM membawa payload minimal (ID entitas + tipe event + `version`); klien mengambil state terbaru dari REST API untuk menjamin konsistensi setelah reconnect.

---

## 9. Kebutuhan Non-Fungsional

- **Keamanan & Kepatuhan (UU PDP Indonesia):** TLS 1.3, enkripsi AES-256 at-rest untuk KTP/selfie KYC & rekening bank, masking nomor rekening, short-lived signed URL media sensitif, verifikasi HMAC/signature untuk seluruh webhook pihak ketiga, penghapusan EXIF foto upload, serta rate limiting pada login/OTP/nego/checkout.
- **Performa:** Muat halaman katalog Web < 2 detik (CDN + kompresi WebP + cursor pagination); pencarian teks dengan PostgreSQL Full-Text Search di MVP.
- **Reliabilitas & Background Jobs:** Antrean job terkelola (Redis Queue) untuk timeout bayar 30 menit, auto-cancel SLA kirim 2×24 jam, auto-complete H+2 berbasis server time, deteksi resi tidak bergerak 48 jam, timeout retur 3×24 jam, kadaluarsa *lease* petugas, dan rekonsiliasi pembayaran tertunda.

---

## 10. Roadmap Implementasi (Fokus MVP Ramping) & Rencana Kerja 2 AI

> [!TIP]
> **Prinsip Peluncuran MVP:** Utamakan keamanan transaksi, escrow, dan kendali operasional di App Pengelola terlebih dahulu dengan **1 Payment Gateway**, **1 Shipping Aggregator** (plus fallback manual terkontrol), dan **kategori awal terkurasi**. Tunda fitur pertumbuhan & kustomisasi generik ke Fase 2 agar MVP cepat rilis dan stabil.

### Fase 1 — MVP Inti (Siap Transaksi Aman)
- **Shared Backend:** Auth terpisah (User + Staff 2FA & Object-Level RBAC), Pre-Moderation Listing, Chat & Nego Engine, Split-Order Checkout + 1 Payment Gateway + Escrow Double-Entry Ledger (termasuk *late payment*, *refund*, *chargeback*), 1 Shipping Aggregator + Anti-Duplicate AWB, Dispute + Alur Retur Minimum + Server-Time Auto-Complete, Queue Lease/Versioning + Maker-Checker + Immutable Audit Log.
- **Web User:** Katalog multi-kategori terkurasi & filter, pasang/kelola listing, chat & kartu nego, keranjang & checkout escrow, lacak pengiriman, komplain & kirim retur, dompet saldo & tarik dana (dengan KYC).
- **App Pengelola:** Dashboard antrean + eskalasi SLA, Claim/Lease & Pre-Moderation Listing, Verifikasi KYC (akses terbatas), Dispute & Retur Center, Antrean Payout (*maker-checker*) & Rekonsiliasi Ledger, Manajemen User & Ban.

### Fase 2 — Ekspansi Fitur & Pengalaman Pengguna
- Pembuat skema atribut dinamis generik di UI Admin, Wishlist, Ulasan & Rating dua arah, Google OAuth, unggah media di chat, Refund parsial, Notifikasi WhatsApp otomatis, *Post-Moderation* bertingkat khusus *Trusted Seller*, dan dashboard analitik bisnis lanjutan.

### Fase 3 — Pertumbuhan & Skala Ekosistem
- Fitur *Boost/Sundul Iklan* berbayar, deteksi otomatis kontak luar platform di chat, mesin rekomendasi pencarian (Meilisearch/Typesense), multi-gateway/multi-aggregator kurir, dan ekspansi **Mobile App khusus User** (langsung terhubung ke `/api/v1/user/*`).

### Rencana Pembagian Kerja 2 AI Saat Coding (Antigravity + Codex)
1. **Tahap Kontrak Bersama:** Menyepakati skema database PostgreSQL, spesifikasi OpenAPI (`/user/*` & `/admin/*`), dan kontrak event WebSocket bersama-sama terlebih dahulu.
2. **Eksekusi Paralel (Git Worktree / Modul Terpisah):**
   - **AI 1 (Antigravity):** Membangun Core Backend & App Pengelola (atau Web User), sekaligus mengintegrasikan kontrak API.
   - **AI 2 (Codex via `codex-collab`):** Membangun modul paralel (mis. Web User atau test suite integrasi Escrow/Concurrency/RBAC) lalu melakukan *cross-review* (`codex exec review`) sebelum merge.

---

## 11. Keputusan Teknis Sebelum Masuk ke Tahap Coding
1. **Bentuk App Pengelola:** Apakah App Pengelola ini ingin dibuat sebagai **Mobile App** (Android/iOS via Flutter atau React Native) agar petugas bisa kerja dari HP, atau **Desktop/Web App khusus Pengelola**?
2. **Tech Stack Pilihan:** Apakah sudah ada preferensi stack (contoh rekomendasi yang solid untuk kerja 2 AI: **Web User** dengan Next.js + TypeScript, **Backend** dengan NestJS/TypeScript atau Go + PostgreSQL + Redis, **App Pengelola** dengan Flutter atau React Native/Expo)?
3. **Integrasi Pembayaran & Kurir di MVP:** Apakah langsung memakai mode sandbox penyedia Indonesia (mis. **Midtrans/Xendit** + **Biteship**), atau menggunakan *mock adapter* dulu yang siap ditukar ke gateway asli?
