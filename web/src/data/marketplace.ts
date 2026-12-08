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
  | "Koleksi";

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
      "Shutter count di bawah 3.200, lensa bersih tanpa jamur, lengkap dus, charger original, dan bonus strap kulit.",
    conditionNotes:
      "Body 98% mulus. Hanya goresan mikro tipis di dasar tripod mount.",
    image: "/images/camera-dark.jpg",
    tag: "VERIFIED CURATION",
  },
  {
    id: "lst-02",
    title: "Jaket Kulit Vintage Calfskin & Tote Minimalis",
    category: "Fashion",
    price: 2450000,
    minOffer: 2100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bandung",
    seller: "Nadia Putri",
    verifiedKyc: true,
    summary:
      "Kulit asli patinated rapi ukuran L, resleting YKK solid, sudah dibersihkan profesional dan siap pakai.",
    conditionNotes:
      "Tekstur kulit natural melunak, tidak ada sobek atau bau apek.",
    image: "/images/fashion-spotlight.jpg",
    tag: "PRELOVED ARCHIVE",
  },
  {
    id: "lst-03",
    title: "Kursi Lounge Mid-Century Walnut & Bouclé",
    category: "Furnitur",
    price: 4900000,
    minOffer: 4300000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Surabaya",
    seller: "Sinta Wijaya",
    verifiedKyc: true,
    summary:
      "Rangka kayu walnut solid tanpa goyang, kain bouclé krem baru di-steam clean, cocok untuk ruang baca minimalis.",
    conditionNotes:
      "Pemakaian indoor studio 1 tahun, tanpa noda permanen.",
    image: "/images/furniture-sunlit.jpg",
    tag: "INTERIOR OBJECT",
  },
  {
    id: "lst-04",
    title: "Turntable Vinyl Brushed Aluminum & Speaker",
    category: "Hobi",
    price: 6200000,
    minOffer: 5600000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Yogyakarta",
    seller: "Dimas Saputra",
    verifiedKyc: true,
    summary:
      "Belt-drive presisi dengan cartridge Audio-Technica baru, output jernih, termasuk sepasang speaker aktif walnut.",
    conditionNotes:
      "Fungsi 100% normal, tutup akrilik bening dengan bekas lap tipis.",
    image: "/images/audio-desk.jpg",
    tag: "ANALOG AUDIO",
  },
  {
    id: "lst-05",
    title: "Helm Full-Face Carbon Matte & Intercom Kit",
    category: "Otomotif",
    price: 3450000,
    minOffer: 3100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bekasi",
    seller: "Arya Pratama",
    verifiedKyc: true,
    summary:
      "Shell carbon ringan ukuran M/L, visor iridium bening bebas baret, busa baru dicuci bersih, bonus intercom terpasang.",
    conditionNotes:
      "Pemakaian touring 4 kali, tidak pernah jatuh, dus dan sarung asli lengkap.",
    image: "/images/stone-monolith.jpg",
    tag: "OTOMOTIF",
  },
  {
    id: "lst-06",
    title: "Sepatu Lari Carbon Plate & Training Kit",
    category: "Olahraga",
    price: 1850000,
    minOffer: 1650000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Barat",
    seller: "Bima Santoso",
    verifiedKyc: true,
    summary:
      "Size 42, baru dipakai 35 km di track lari, outsole masih tebal dan responsif, lengkap box original.",
    conditionNotes:
      "Upper bersih tanpa sobek, insole original masih empuk.",
    image: "/images/sneakers-blinds.jpg",
    tag: "OLAHRAGA",
  },
  {
    id: "lst-07",
    title: "Arloji Chronograph Vintage Matte Edition",
    category: "Koleksi",
    price: 3750000,
    minOffer: 3400000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Pusat",
    seller: "Fajar Nugroho",
    verifiedKyc: true,
    summary:
      "Seri kolektor dial matte basalt dengan kaca safir bebas gores, akurasi terjaga, lengkap box kayu & kartu garansi.",
    conditionNotes:
      "Case mulus 98%, strap kulit cadangan belum pernah dipakai.",
    image: "/images/watch-stone.jpg",
    tag: "KOLEKSI",
  },
];

export const CURATED_MOTION_ITEMS: MarketplaceListing[] = [
  {
    id: "cm-01",
    title: "Rangefinder 35mm & Audio Rig",
    category: "Elektronik",
    price: 18500000,
    minOffer: 16800000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Selatan",
    seller: "Rama Pratama",
    verifiedKyc: true,
    summary: "Set kamera rangefinder & monitor studio terverifikasi pre-moderation.",
    conditionNotes: "Optik bersih, fungsi tombol 100% responsif.",
    image: "/images/camera-dark.jpg",
    tag: "ELEKTRONIK",
  },
  {
    id: "cm-02",
    title: "Mid-Century Walnut Lounge",
    category: "Furnitur",
    price: 4900000,
    minOffer: 4300000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Surabaya",
    seller: "Sinta Wijaya",
    verifiedKyc: true,
    summary: "Kursi walnut solid berkarakter untuk ruang kerja atau sudut baca.",
    conditionNotes: "Konstruksi kokoh, kain bersih terawat.",
    image: "/images/furniture-sunlit.jpg",
    tag: "FURNITUR",
  },
  {
    id: "cm-03",
    title: "Archive Black Leather Edition",
    category: "Fashion",
    price: 2450000,
    minOffer: 2100000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Bandung",
    seller: "Nadia Putri",
    verifiedKyc: true,
    summary: "Outer kulit vintage terkurasi dengan detail jahitan arsip.",
    conditionNotes: "Patina natural, lining dalam mulus.",
    image: "/images/fashion-spotlight.jpg",
    tag: "FASHION",
  },
  {
    id: "cm-04",
    title: "Mechanical Chronograph Matte",
    category: "Fashion",
    price: 3750000,
    minOffer: 3400000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Jakarta Pusat",
    seller: "Fajar Nugroho",
    verifiedKyc: true,
    summary: "Jam tangan mekanik dial matte hitam dengan strap kulit asli.",
    conditionNotes: "Akurasi mesin terjaga, kaca safir bebas gores.",
    image: "/images/watch-stone.jpg",
    tag: "AKSESORIS",
  },
  {
    id: "cm-05",
    title: "Custom Aluminum 65% & Retro Handheld",
    category: "Elektronik",
    price: 2950000,
    minOffer: 2600000,
    negotiable: true,
    condition: "Seperti Baru",
    city: "Tangerang",
    seller: "Kevin Halim",
    verifiedKyc: true,
    summary: "Keyboard mekanikal CNC aluminum hot-swap + konsol retro handheld.",
    conditionNotes: "Switch terlubrikasi rapi, baterai handheld sehat.",
    image: "/images/keyboard-retro.jpg",
    tag: "GADGET",
  },
  {
    id: "cm-06",
    title: "Aluminum Turntable & Walnut Monitor",
    category: "Hobi",
    price: 6200000,
    minOffer: 5600000,
    negotiable: true,
    condition: "Sangat Baik",
    city: "Yogyakarta",
    seller: "Dimas Saputra",
    verifiedKyc: true,
    summary: "Pemutar piringan hitam minimalis dengan suara hangat dan akurat.",
    conditionNotes: "Jarum baru diganti, kelengkapan kabel original.",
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
    subtitle: "OFFER ENGINE TERINTEGRASI",
    description:
      "Kirim kartu tawaran langsung di ruang chat. Begitu penjual menyetujui, harga deal otomatis terkunci khusus untukmu menuju checkout.",
    side: "left",
  },
  {
    id: "escrow-guard",
    index: "02",
    title: "Rekening Bersama (Escrow)",
    subtitle: "DOUBLE-ENTRY LEDGER",
    description:
      "Dana pembayaran ditahan aman di escrow hingga paket tiba dan sesuai deskripsi. Mendukung alur retur 3×24 jam serta refund transparan.",
    side: "right",
  },
  {
    id: "pre-moderation",
    index: "03",
    title: "Kurasi App Pengelola",
    subtitle: "PRE-MODERATION REAL-TIME",
    description:
      "Setiap iklan barang second diverifikasi petugas lewat App Pengelola sebelum tayang di Web User—memangkas spam, barang terlarang, dan penipuan.",
    side: "left",
  },
  {
    id: "verified-shipping",
    index: "04",
    title: "Pelacakan Anti-Resi Palsu",
    subtitle: "SIGNED COURIER WEBHOOK",
    description:
      "Nomor resi terintegrasi dengan agregator kurir dan deteksi resi ganda. Jika paket macet > 48 jam, tiket eskalasi otomatis masuk ke App Petugas.",
    side: "right",
  },
  {
    id: "dual-control",
    index: "05",
    title: "Dual-Control & Audit Log",
    subtitle: "KEAMANAN TINGKAT OPERASIONAL",
    description:
      "Sengketa bernilai besar dan pencairan dana penjual memakai persetujuan maker-checker serta audit trail permanen di App Pengelola.",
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
    role: "Skenario pembelian",
    description:
      "Pembeli membandingkan kondisi dan kelengkapan, mengirim tawaran lewat chat, lalu checkout melalui escrow saat harga disepakati.",
    transaction: "SIMULASI · NEGO → CHECKOUT",
  },
  {
    id: "nadia",
    name: "PENJUAL PRELOVED",
    role: "Skenario memasang listing",
    description:
      "Penjual menambahkan foto kondisi barang dan catatan minus. Listing masuk antrean tinjauan sebelum tampil di katalog.",
    transaction: "SIMULASI · LISTING → MODERASI",
  },
  {
    id: "dimas",
    name: "PEMBELI AUDIO",
    role: "Skenario komplain",
    description:
      "Jika barang tidak sesuai deskripsi, pembeli mengirim bukti komplain yang terikat pada pesanan untuk ditinjau tim pengelola.",
    transaction: "SIMULASI · KOMPLAIN → TINJAUAN",
  },
  {
    id: "sinta",
    name: "PEMBELI FURNITUR",
    role: "Skenario pencarian",
    description:
      "Pembeli mencari furnitur berdasarkan kategori dan kondisi, lalu melihat rincian barang sebelum melanjutkan ke penjual.",
    transaction: "SIMULASI · KATALOG → DETAIL",
  },
  {
    id: "fajar",
    name: "PENJUAL GADGET",
    role: "Skenario status pesanan",
    description:
      "Penjual memantau status pembayaran, pengiriman, komplain, dan pencairan melalui satu rangkaian status pesanan.",
    transaction: "SIMULASI · PESANAN → PENYELESAIAN",
  },
];

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}
