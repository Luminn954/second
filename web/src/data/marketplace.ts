export type ConditionGrade =
  | "Seperti Baru"
  | "Sangat Baik"
  | "Baik"
  | "Layak Pakai";

export type ListingCategory =
  | "Elektronik"
  | "Fashion"
  | "Furnitur"
  | "Hobi"
  | "Otomotif"
  | "Olahraga"
  | "Koleksi"
  | (string & {});

export interface MarketplaceListing {
  id: string;
  title: string;
  category: ListingCategory;
  price: number;
  minOffer: number;
  negotiable: boolean;
  condition: ConditionGrade;
  city: string;
  seller: string;
  sellerUsername?: string;
  verifiedKyc: boolean;
  summary: string;
  conditionNotes: string;
  image: string;
  tag: string;
}

export const FEATURED_LISTINGS: MarketplaceListing[] = [
  {
    id: "lst-01",
    title: "Fujifilm X100V Silver + Headphone Studio",
    category: "Elektronik",
    price: 18500000,
    minOffer: 16800000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Selatan",
    seller: "Rama Pratama",
    verifiedKyc: true,
    summary:
      "Jumlah jepretan di bawah 3.200, lensa bersih tanpa jamur, lengkap kotak, pengisi daya asli, dan bonus tali kulit.",
    conditionNotes:
      "Bodi 98% mulus. Hanya goresan halus tipis di bagian bawah dudukan tripod.",
    image: "/images/camera-dark.jpg",
    tag: "KURASI TERVERIFIKASI",
  },
  {
    id: "lst-02",
    title: "Jaket Kulit Klasik Calfskin & Tas Jinjing Minimalis",
    category: "Fashion",
    price: 2450000,
    minOffer: 2100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bandung",
    seller: "Nadia Putri",
    verifiedKyc: true,
    summary:
      "Kulit asli ukuran L dengan karakter patina alami yang rapi, resleting YKK kokoh, sudah dibersihkan profesional dan siap pakai.",
    conditionNotes:
      "Tekstur kulit alami melunak nyaman, tidak ada sobek atau bau apek.",
    image: "/images/fashion-spotlight.jpg",
    tag: "PILIHAN FASHION",
  },
  {
    id: "lst-03",
    title: "Kursi Santai Kayu Walnut & Kain Bouclé",
    category: "Furnitur",
    price: 4900000,
    minOffer: 4300000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Surabaya",
    seller: "Sinta Wijaya",
    verifiedKyc: true,
    summary:
      "Rangka kayu walnut solid dan kokoh, kain bouclé krem baru dibersihkan uap, cocok untuk ruang baca atau ruang kerja minimalis.",
    conditionNotes:
      "Pemakaian dalam ruangan studio 1 tahun, bebas noda permanen.",
    image: "/images/furniture-sunlit.jpg",
    tag: "PILIHAN INTERIOR",
  },
  {
    id: "lst-04",
    title: "Pemutar Piringan Hitam Aluminium & Speaker Walnut",
    category: "Hobi",
    price: 6200000,
    minOffer: 5600000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Yogyakarta",
    seller: "Dimas Saputra",
    verifiedKyc: true,
    summary:
      "Penggerak sabuk presisi dengan jarum Audio-Technica baru, keluaran suara jernih, termasuk sepasang speaker aktif kayu walnut.",
    conditionNotes:
      "Fungsi 100% normal, penutup akrilik bening hanya ada bekas lap tipis.",
    image: "/images/audio-desk.jpg",
    tag: "AUDIO ANALOG",
  },
  {
    id: "lst-05",
    title: "Helm Full-Face Karbon Matte & Perangkat Interkom",
    category: "Otomotif",
    price: 3450000,
    minOffer: 3100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bekasi",
    seller: "Arya Pratama",
    verifiedKyc: true,
    summary:
      "Cangkang karbon ringan ukuran M/L, kaca visor iridium bening bebas baret, busa baru dicuci bersih, bonus interkom terpasang.",
    conditionNotes:
      "Pemakaian perjalanan 4 kali, tidak pernah jatuh, kotak dan sarung asli lengkap.",
    image: "/images/stone-monolith.jpg",
    tag: "OTOMOTIF",
  },
  {
    id: "lst-06",
    title: "Sepatu Lari Pelat Karbon & Paket Latihan",
    category: "Olahraga",
    price: 1850000,
    minOffer: 1650000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Barat",
    seller: "Bima Santoso",
    verifiedKyc: true,
    summary:
      "Ukuran 42, baru dipakai 35 km di lintasan lari, sol bawah masih tebal dan responsif, lengkap kotak asli.",
    conditionNotes:
      "Bagian atas bersih tanpa sobek, alas dalam asli masih empuk.",
    image: "/images/sneakers-blinds.jpg",
    tag: "OLAHRAGA",
  },
  {
    id: "lst-07",
    title: "Arloji Chronograph Klasik Edisi Matte",
    category: "Koleksi",
    price: 3750000,
    minOffer: 3400000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Pusat",
    seller: "Fajar Nugroho",
    verifiedKyc: true,
    summary:
      "Seri kolektor berwarna hitam matte dengan kaca safir bebas gores, akurasi terjaga, lengkap kotak kayu & kartu garansi.",
    conditionNotes:
      "Bodi jam mulus 98%, tali kulit cadangan belum pernah dipakai.",
    image: "/images/watch-stone.jpg",
    tag: "KOLEKSI",
  },
];

export const CURATED_MOTION_ITEMS: MarketplaceListing[] = [
  {
    id: "cm-01",
    title: "Kamera Rangefinder 35mm & Audio Studio",
    category: "Elektronik",
    price: 18500000,
    minOffer: 16800000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Selatan",
    seller: "Rama Pratama",
    verifiedKyc: true,
    summary: "Set kamera rangefinder & perangkat audio studio yang telah lolos kurasi petugas.",
    conditionNotes: "Optik bersih, seluruh tombol 100% responsif.",
    image: "/images/camera-dark.jpg",
    tag: "ELEKTRONIK",
  },
  {
    id: "cm-02",
    title: "Kursi Santai Kayu Walnut Minimalis",
    category: "Furnitur",
    price: 4900000,
    minOffer: 4300000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Surabaya",
    seller: "Sinta Wijaya",
    verifiedKyc: true,
    summary: "Kursi kayu walnut solid berkarakter untuk ruang kerja atau sudut baca.",
    conditionNotes: "Konstruksi kokoh, kain bersih dan terawat.",
    image: "/images/furniture-sunlit.jpg",
    tag: "FURNITUR",
  },
  {
    id: "cm-03",
    title: "Jaket Kulit Hitam Klasik Pilihan",
    category: "Fashion",
    price: 2450000,
    minOffer: 2100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bandung",
    seller: "Nadia Putri",
    verifiedKyc: true,
    summary: "Jaket kulit bekas terkurasi dengan detail jahitan rapi dan bahan terawat.",
    conditionNotes: "Patina alami, lapisan dalam mulus tanpa sobek.",
    image: "/images/fashion-spotlight.jpg",
    tag: "FASHION",
  },
  {
    id: "cm-04",
    title: "Jam Tangan Mekanik Chronograph Matte",
    category: "Fashion",
    price: 3750000,
    minOffer: 3400000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Pusat",
    seller: "Fajar Nugroho",
    verifiedKyc: true,
    summary: "Jam tangan mekanik berwajah hitam matte lengkap dengan tali kulit asli.",
    conditionNotes: "Akurasi mesin terjaga, kaca safir bebas gores.",
    image: "/images/watch-stone.jpg",
    tag: "AKSESORI",
  },
  {
    id: "cm-05",
    title: "Keyboard Mekanikal Aluminium 65% & Konsol Retro",
    category: "Elektronik",
    price: 2950000,
    minOffer: 2600000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Tangerang",
    seller: "Kevin Halim",
    verifiedKyc: true,
    summary: "Keyboard mekanikal aluminium 65% bisa ganti sakelar + konsol gim retro genggam.",
    conditionNotes: "Tombol halus terawat, baterai konsol masih sangat sehat.",
    image: "/images/keyboard-retro.jpg",
    tag: "ELEKTRONIK",
  },
  {
    id: "cm-06",
    title: "Pemutar Vinyl Aluminium & Speaker Walnut",
    category: "Hobi",
    price: 6200000,
    minOffer: 5600000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Yogyakarta",
    seller: "Dimas Saputra",
    verifiedKyc: true,
    summary: "Pemutar piringan hitam minimalis dengan karakter suara hangat dan jernih.",
    conditionNotes: "Jarum baru diganti, kelengkapan kabel asli tersedia.",
    image: "/images/audio-desk.jpg",
    tag: "HOBI & AUDIO",
  },
];

export interface EcosystemPillar {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  description: string;
  side: "left" | "right";
}

export const ECOSYSTEM_PILLARS: EcosystemPillar[] = [
  {
    id: "chat-nego",
    index: "01",
    title: "Chat & Nego Langsung",
    subtitle: "TAWAR-MENAWAR TERINTEGRASI",
    description:
      "Kirim penawaran harga langsung di ruang obrolan. Saat penjual menyetujui, harga kesepakatan otomatis terkunci khusus untukmu hingga proses pembayaran.",
    side: "left",
  },
  {
    id: "direct-seller-payment",
    index: "02",
    title: "Saldo Penjual Langsung",
    subtitle: "PEMBAYARAN TERCATAT",
    description:
      "Setelah pembayaran terkonfirmasi, nilai penjualan langsung masuk ke saldo penjual. Biaya transaksi tercatat transparan dan riwayat pembayaran tersedia di dompet.",
    side: "right",
  },
  {
    id: "pre-moderation",
    index: "03",
    title: "Kurasi via App Pengelola",
    subtitle: "TINJAUAN PETUGAS LANGSUNG",
    description:
      "Setiap iklan barang bekas wajib foto asli dan ditinjau petugas lewat App Pengelola sebelum tayang di Web Pengguna—mencegah spam, barang terlarang, dan penipuan.",
    side: "left",
  },
  {
    id: "verified-shipping",
    index: "04",
    title: "Lacak Paket & Opsi COD",
    subtitle: "PENGIRIMAN KURIR & KETEMUAN",
    description:
      "Pilih pengiriman kurir (J&T, SiCepat, JNE, AnterAja, GoSend) dengan pajak kirim Rp 10.000 atau ketemuan langsung (COD) tanpa pajak kirim, lengkap dengan pelacakan penjual ke pembeli.",
    side: "right",
  },
  {
    id: "dual-control",
    index: "05",
    title: "Verifikasi & Pengawasan Ganda",
    subtitle: "KEAMANAN & CATATAN AUDIT",
    description:
      "Verifikasi identitas (KYC), penanganan komplain terstruktur, serta pencairan dana penjual dicatat penuh dalam log audit di satu basis data terpusat bersama App Pengelola.",
    side: "left",
  },
];

export interface UserStory {
  id: string;
  name: string;
  role: string;
  description: string;
  transaction: string;
}

export const USER_STORIES: UserStory[] = [
  {
    id: "rama",
    name: "PEMBELI KAMERA",
    role: "Alur pembelian & nego",
    description:
      "Pembeli memeriksa foto dan kondisi barang, mengajukan tawaran lewat chat, lalu melanjutkan pembayaran di checkout. Setelah terkonfirmasi, nilai penjualan langsung masuk ke saldo penjual.",
    transaction: "ALUR 01 · TAWAR → BAYAR → SALDO PENJUAL",
  },
  {
    id: "nadia",
    name: "PENJUAL PAKAIAN",
    role: "Alur pasang iklan",
    description:
      "Penjual mengunggah foto asli barang, memilih kategori serta kondisi secara jujur, lalu membayar biaya pasang Rp 1.000. Iklan ditinjau petugas sebelum tampil di katalog.",
    transaction: "ALUR 02 · PASANG IKLAN → KURASI",
  },
  {
    id: "dimas",
    name: "PEMBELI AUDIO",
    role: "Alur komplain & retur",
    description:
      "Jika barang yang datang tidak sesuai deskripsi, pembeli cukup mengirim bukti foto atau video komplain dari halaman pesanan agar segera ditangani tim pengelola.",
    transaction: "ALUR 03 · KOMPLAIN → PENYELESAIAN",
  },
  {
    id: "sinta",
    name: "PEMBELI FURNITUR",
    role: "Alur cari & ketemuan",
    description:
      "Pembeli menyaring furnitur berdasarkan kategori dan kondisi, berdiskusi dengan penjual, lalu memilih opsi ketemuan langsung (COD) tanpa pajak pengiriman.",
    transaction: "ALUR 04 · CARI BARANG → KETEMUAN",
  },
  {
    id: "fajar",
    name: "PENJUAL ELEKTRONIK",
    role: "Alur kirim & cairkan dana",
    description:
      "Penjual memantau pesanan masuk, mengirim paket lewat kurir pilihan, melihat status pelacakan hingga barang diterima pembeli, lalu mencairkan saldo ke rekening.",
    transaction: "ALUR 05 · KIRIM PAKET → SALDO CAIR",
  },
];

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}
