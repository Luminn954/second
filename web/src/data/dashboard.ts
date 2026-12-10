import { ConditionGrade, ListingCategory } from "@/data/marketplace";

export const TRANSACTION_FEE = 500;
export const POSTING_FEE = 1000;
export const DELIVERY_TAX_FEE = 10000;

export type ListingStatus =
  | "ACTIVE"
  | "PENDING_REVIEW"
  | "NEEDS_REVISION"
  | "REJECTED"
  | "TAKEDOWN"
  | "RESERVED"
  | "SOLD";

export interface SellerListingItem {
  id: string;
  title: string;
  category: ListingCategory;
  price: number;
  netPrice: number;
  condition: ConditionGrade;
  status: ListingStatus;
  moderationReason?: string;
  views: number;
  offersCount: number;
  negotiable: boolean;
  city: string;
  sellerUsername?: string;
  image: string;
  updatedAt: string;
}

export type OfferState = "PENDING" | "ACCEPTED" | "COUNTERED" | "REJECTED";

export interface ChatMessage {
  id: string;
  sender: "buyer" | "seller" | "system";
  text: string;
  time: string;
  offerAmount?: number;
  offerState?: OfferState;
  isNetPrice?: boolean;
}

export interface NegotiationThread {
  id: string;
  listingId?: string;
  buyerName: string;
  buyerCity: string;
  sellerName?: string;
  sellerCity?: string;
  myRole?: "buyer" | "seller";
  listingTitle: string;
  listingPrice: number;
  netPrice: number;
  listingImage: string;
  unread: boolean;
  unreadCount?: number;
  lastDateLabel?: string;
  offerAmount: number;
  offerState: OfferState;
  lastOfferByMe?: boolean;
  messages: ChatMessage[];
}

export interface ChatCounterpartyInfo {
  name: string;
  city: string;
  roleLabel: "Penjual" | "Pembeli";
  mySenderRole: "buyer" | "seller";
  initials: string;
}

export function getChatCounterparty(
  thread: NegotiationThread,
  currentUserName?: string
): ChatCounterpartyInfo {
  const cleanMe = (currentUserName || "").trim().toLowerCase();
  const buyerRaw = (thread.buyerName || "").trim();
  const sellerRaw = (thread.sellerName || "").trim();
  const buyerLooksLikeMe =
    buyerRaw.includes("(Kamu)") ||
    (cleanMe.length > 0 && buyerRaw.toLowerCase() === cleanMe);

  const isMeBuyer =
    thread.myRole === "buyer" ||
    (thread.myRole !== "seller" && buyerLooksLikeMe && sellerRaw.length > 0);

  const rawName = isMeBuyer
    ? sellerRaw || buyerRaw.replace(/\s*\(Kamu\)\s*/gi, "").trim() || "Penjual SECOND"
    : buyerRaw.replace(/\s*\(Kamu\)\s*/gi, "").trim() || "Pembeli SECOND";

  const city = isMeBuyer
    ? thread.sellerCity || thread.buyerCity || "Indonesia"
    : thread.buyerCity || thread.sellerCity || "Indonesia";

  const parts = rawName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : rawName.slice(0, 2).toUpperCase() || "SC";

  return {
    name: rawName,
    city,
    roleLabel: isMeBuyer ? "Penjual" : "Pembeli",
    mySenderRole: isMeBuyer ? "buyer" : "seller",
    initials,
  };
}

export type OrderStage =
  | "WAITING_PAYMENT"
  | "PAID"
  | "PAID_IN_ESCROW"
  | "SHIPPED"
  | "DELIVERED"
  | "COMPLETED"
  | "DISPUTED";

export type FulfillmentMethod = "delivery" | "meetup";

export interface DashboardOrder {
  id: string;
  code: string;
  role: "buyer" | "seller";
  buyerUsername?: string;
  sellerUsername?: string;
  buyerName?: string;
  listingId?: string;
  itemTitle: string;
  itemImage: string;
  counterparty: string;
  city: string;
  amount: number;
  shippingFee: number;
  taxFee?: number;
  platformFee: number;
  fulfillmentMethod?: FulfillmentMethod;
  meetupLocation?: string;
  courier: string;
  awb: string;
  stage: OrderStage;
  escrowStatus: "NOT_USED" | "HELD" | "FROZEN" | "RELEASED";
  settlementMode?: "DIRECT" | "LEGACY_ESCROW";
  updatedAt: string;
  autoCompleteHint: string;
}

export interface LedgerEntry {
  id: string;
  date: string;
  title: string;
  orderCode: string;
  type:
    | "ESCROW_RELEASE"
    | "ESCROW_HOLD"
    | "ORDER_PAYMENT"
    | "SALE_CREDIT"
    | "OTHER"
    | "PLATFORM_FEE"
    | "LISTING_FEE"
    | "PAYOUT"
    | "WALLET_TOPUP";
  amount: number;
  status:
    | "SETTLED"
    | "HELD"
    | "PROCESSING"
    | "PENDING"
    | "PENDING_SECOND_APPROVAL"
    | "REJECTED";
}

export interface SyncEvent {
  id: string;
  source: "APP PENGELOLA" | "COURIER WEBHOOK" | "TRANSACTION ENGINE";
  title: string;
  detail: string;
  time: string;
  tone: "teal" | "ember" | "neutral";
}

export const CHART_SERIES: Record<
  "7D" | "30D" | "90D",
  { label: string; value: number; orders: number }[]
> = {
  "7D": [
    { label: "Sen", value: 1850000, orders: 2 },
    { label: "Sel", value: 2450000, orders: 3 },
    { label: "Rab", value: 1920000, orders: 2 },
    { label: "Kam", value: 4900000, orders: 4 },
    { label: "Jum", value: 3750000, orders: 3 },
    { label: "Sab", value: 6200000, orders: 5 },
    { label: "Min", value: 5450000, orders: 4 },
  ],
  "30D": [
    { label: "M1", value: 6400000, orders: 7 },
    { label: "M2", value: 9800000, orders: 11 },
    { label: "M3", value: 8250000, orders: 9 },
    { label: "M4", value: 14850000, orders: 15 },
  ],
  "90D": [
    { label: "Okt", value: 18400000, orders: 19 },
    { label: "Nov", value: 24900000, orders: 26 },
    { label: "Des", value: 33200000, orders: 34 },
  ],
};

export const INITIAL_SELLER_LISTINGS: SellerListingItem[] = [
  {
    id: "sl-01",
    title: "Fujifilm X100V Silver + Headphone Studio",
    category: "Elektronik",
    price: 18500000,
    netPrice: 17500000,
    condition: "Seperti Baru",
    status: "ACTIVE",
    views: 412,
    offersCount: 2,
    negotiable: true,
    city: "Jakarta Selatan",
    image: "/images/camera-dark.jpg",
    updatedAt: "12 menit lalu",
  },
  {
    id: "sl-02",
    title: "Jaket Kulit Vintage Calfskin & Tote Minimalis",
    category: "Fashion",
    price: 2450000,
    netPrice: 2200000,
    condition: "Sangat Baik",
    status: "RESERVED",
    views: 289,
    offersCount: 1,
    negotiable: true,
    city: "Bandung",
    image: "/images/fashion-spotlight.jpg",
    updatedAt: "34 menit lalu",
  },
  {
    id: "sl-03",
    title: "Kursi Lounge Mid-Century Walnut & Bouclé",
    category: "Furnitur",
    price: 4900000,
    netPrice: 4600000,
    condition: "Sangat Baik",
    status: "ACTIVE",
    views: 198,
    offersCount: 1,
    negotiable: true,
    city: "Surabaya",
    image: "/images/furniture-sunlit.jpg",
    updatedAt: "2 jam lalu",
  },
  {
    id: "sl-04",
    title: "Mechanical Chronograph Matte Basalt Edition",
    category: "Fashion",
    price: 3750000,
    netPrice: 3500000,
    condition: "Seperti Baru",
    status: "PENDING_REVIEW",
    views: 0,
    offersCount: 0,
    negotiable: true,
    city: "Jakarta Pusat",
    image: "/images/watch-stone.jpg",
    updatedAt: "Baru dikirim • SLA < 30m",
  },
  {
    id: "sl-06",
    title: "Aluminum Turntable & Walnut Monitor",
    category: "Hobi",
    price: 6200000,
    netPrice: 5800000,
    condition: "Sangat Baik",
    status: "ACTIVE",
    views: 241,
    offersCount: 1,
    negotiable: true,
    city: "Yogyakarta",
    image: "/images/audio-desk.jpg",
    updatedAt: "3 jam lalu",
  },
];

export const INITIAL_NEGOTIATIONS: NegotiationThread[] = [
  {
    id: "neg-demo-01",
    listingId: "lst-01",
    buyerName: "Kamu",
    buyerCity: "Jakarta Selatan",
    sellerName: "Rama Pratama",
    sellerCity: "Jakarta Selatan",
    myRole: "buyer",
    listingTitle: "Fujifilm X100V Silver + Headphone Studio",
    listingPrice: 18500000,
    netPrice: 16800000,
    listingImage: "/images/camera-dark.jpg",
    unread: true,
    unreadCount: 1,
    lastDateLabel: "Hari ini",
    offerAmount: 17400000,
    offerState: "PENDING",
    messages: [
      {
        id: "m1",
        sender: "buyer",
        text: "Halo kak Rama, untuk Fujifilm X100V-nya shutter count aman ya? Lensa bebas jamur?",
        time: "16:42",
      },
      {
        id: "m2",
        sender: "seller",
        text: "Aman banget kak, SC di bawah 3.200 dan selalu disimpan di dry box. Lengkap kotak + pengisi daya asli. Harga pas saya Rp 17.500.000 ya.",
        time: "16:45",
        offerAmount: 17500000,
        isNetPrice: true,
      },
      {
        id: "m3",
        sender: "buyer",
        text: "Mantap! Kalau saya tawar di Rp 17.400.000 lalu bayar lewat checkout malam ini boleh kak?",
        time: "16:48",
        offerAmount: 17400000,
        offerState: "PENDING",
      },
    ],
  },
  {
    id: "neg-demo-02",
    listingId: "lst-03",
    buyerName: "Kamu",
    buyerCity: "Jakarta Selatan",
    sellerName: "Sinta Wijaya",
    sellerCity: "Surabaya",
    myRole: "buyer",
    listingTitle: "Kursi Santai Kayu Walnut & Kain Bouclé",
    listingPrice: 4900000,
    netPrice: 4300000,
    listingImage: "/images/furniture-sunlit.jpg",
    unread: true,
    unreadCount: 1,
    lastDateLabel: "Hari ini",
    offerAmount: 4500000,
    offerState: "COUNTERED",
    messages: [
      {
        id: "m4",
        sender: "buyer",
        text: "Halo kak Sinta, rangka kayu walnut kursinya kokoh tanpa goyang kan? Boleh nego ke Rp 4.400.000?",
        time: "15:10",
        offerAmount: 4400000,
        offerState: "PENDING",
      },
      {
        id: "m4b",
        sender: "seller",
        text: "Kokoh banget kak, kain bouclé juga baru di-steam clean. Di Rp 4.500.000 saya lepas, bisa ketemuan COD juga kalau cocok.",
        time: "15:16",
        offerAmount: 4500000,
        offerState: "COUNTERED",
      },
    ],
  },
  {
    id: "neg-demo-03",
    listingId: "lst-04",
    buyerName: "Kamu",
    buyerCity: "Jakarta Selatan",
    sellerName: "Dimas Saputra",
    sellerCity: "Yogyakarta",
    myRole: "buyer",
    listingTitle: "Pemutar Piringan Hitam Aluminium & Speaker Walnut",
    listingPrice: 6200000,
    netPrice: 5600000,
    listingImage: "/images/audio-desk.jpg",
    unread: false,
    unreadCount: 0,
    lastDateLabel: "Kemarin",
    offerAmount: 5850000,
    offerState: "ACCEPTED",
    messages: [
      {
        id: "m5",
        sender: "buyer",
        text: "Halo mas Dimas, pemutar vinyl & speakernya boleh Rp 5.850.000 sekalian kabel RCA bawaannya?",
        time: "11:20",
        offerAmount: 5850000,
        offerState: "ACCEPTED",
      },
      {
        id: "m5b",
        sender: "seller",
        text: "Siap mas, boleh banget! Saya setujui harga Rp 5.850.000, paket nanti saya packing kayu & bubble wrap tebal.",
        time: "11:23",
        offerAmount: 5850000,
        offerState: "ACCEPTED",
      },
      {
        id: "m6",
        sender: "system",
        text: "Harga kesepakatan Rp 5.850.000 disetujui. Lanjutkan pembayaran lewat checkout (biaya layanan Rp 500).",
        time: "11:24",
      },
    ],
  },
];

export const INITIAL_ORDERS: DashboardOrder[] = [
  {
    id: "ord-01",
    code: "SCD-2026-8841",
    role: "buyer",
    itemTitle: "Custom Aluminum 65% & Retro Handheld",
    itemImage: "/images/keyboard-retro.jpg",
    counterparty: "Kevin Halim",
    city: "Tangerang",
    amount: 2950000,
    shippingFee: 32000,
    taxFee: DELIVERY_TAX_FEE,
    platformFee: TRANSACTION_FEE,
    courier: "SiCepat REG",
    awb: "SCP-00498217402",
    stage: "DELIVERED",
    escrowStatus: "NOT_USED",
    settlementMode: "DIRECT",
    updatedAt: "Tiba hari ini 14:15 WIB",
    autoCompleteHint: "Auto-selesai H+2 jika tidak ada komplain",
  },
  {
    id: "ord-02",
    code: "SCD-2026-8837",
    role: "seller",
    itemTitle: "Jaket Kulit Vintage Calfskin & Tote Minimalis",
    itemImage: "/images/fashion-spotlight.jpg",
    counterparty: "Nadia Putri",
    city: "Bandung",
    amount: 2450000,
    shippingFee: 24000,
    taxFee: DELIVERY_TAX_FEE,
    platformFee: TRANSACTION_FEE,
    courier: "JNE YES",
    awb: "MENUNGGU PICKUP",
    stage: "PAID",
    escrowStatus: "NOT_USED",
    settlementMode: "DIRECT",
    updatedAt: "Dibayar QRIS 34 menit lalu",
    autoCompleteHint: "Batas kirim penjual: 47 jam tersisa",
  },
  {
    id: "ord-03",
    code: "SCD-2026-8812",
    role: "seller",
    itemTitle: "Aluminum Turntable & Walnut Monitor",
    itemImage: "/images/audio-desk.jpg",
    counterparty: "Dimas Saputra",
    city: "Yogyakarta",
    amount: 5850000,
    shippingFee: 68000,
    taxFee: DELIVERY_TAX_FEE,
    platformFee: TRANSACTION_FEE,
    courier: "JNE Cargo",
    awb: "JNE-9910482716",
    stage: "SHIPPED",
    escrowStatus: "NOT_USED",
    settlementMode: "DIRECT",
    updatedAt: "Transit Hub Semarang • Webhook terverifikasi",
    autoCompleteHint: "Estimasi tiba besok sore",
  },
  {
    id: "ord-04",
    code: "SCD-2026-8790",
    role: "seller",
    itemTitle: "Rangefinder 35mm Vintage Lens Kit",
    itemImage: "/images/camera-dark.jpg",
    counterparty: "Fajar Nugroho",
    city: "Jakarta Pusat",
    amount: 7400000,
    shippingFee: 28000,
    taxFee: DELIVERY_TAX_FEE,
    platformFee: TRANSACTION_FEE,
    courier: "AnterAja SameDay",
    awb: "ANT-7782910455",
    stage: "COMPLETED",
    escrowStatus: "NOT_USED",
    settlementMode: "DIRECT",
    updatedAt: "Selesai kemarin",
    autoCompleteHint: "Saldo penjual sudah bertambah saat pembayaran",
  },
];

export const INITIAL_LEDGER: LedgerEntry[] = [
  {
    id: "lg-01",
    date: "07 Des • 14:15",
    title: "Pembayaran Keyboard 65%",
    orderCode: "SCD-2026-8841",
    type: "ORDER_PAYMENT",
    amount: -2950000,
    status: "SETTLED",
  },
  {
    id: "lg-02",
    date: "07 Des • 13:40",
    title: "Hasil Penjualan Jaket Kulit Vintage",
    orderCode: "SCD-2026-8837",
    type: "SALE_CREDIT",
    amount: 2450000,
    status: "SETTLED",
  },
  {
    id: "lg-03",
    date: "06 Des • 19:08",
    title: "Hasil Penjualan Rangefinder Lens Kit",
    orderCode: "SCD-2026-8790",
    type: "SALE_CREDIT",
    amount: 7400000,
    status: "SETTLED",
  },
  {
    id: "lg-04",
    date: "06 Des • 19:08",
    title: "Potongan Transaksi (Rp 500)",
    orderCode: "SCD-2026-8790",
    type: "PLATFORM_FEE",
    amount: -TRANSACTION_FEE,
    status: "SETTLED",
  },
  {
    id: "lg-04b",
    date: "06 Des • 11:05",
    title: "Potongan Posting Iklan — Mechanical Chronograph",
    orderCode: "POST-404",
    type: "LISTING_FEE",
    amount: -POSTING_FEE,
    status: "SETTLED",
  },
  {
    id: "lg-05",
    date: "05 Des • 10:22",
    title: "Pencairan Saldo ke BCA •••• 8821",
    orderCode: "PAYOUT-319",
    type: "PAYOUT",
    amount: -4500000,
    status: "SETTLED",
  },
];

export const INITIAL_SYNC_EVENTS: SyncEvent[] = [
  {
    id: "se-01",
    source: "APP PENGELOLA",
    title: "Antrean Pre-Moderation Aktif",
    detail: "Listing Mechanical Chronograph Matte masuk antrean kurator (estimasi < 18 menit).",
    time: "Baru saja",
    tone: "ember",
  },
  {
    id: "se-02",
    source: "COURIER WEBHOOK",
    title: "Paket SCD-2026-8841 Terkirim",
    detail: "Signed webhook SiCepat menandai paket tiba; hitung mundur konfirmasi H+2 dimulai.",
    time: "14:15 WIB",
    tone: "teal",
  },
  {
    id: "se-03",
    source: "TRANSACTION ENGINE",
    title: "Pembayaran Jaket Kulit Terverifikasi",
    detail: "Pembayaran QRIS terverifikasi; Rp 2.450.000 langsung masuk ke saldo penjual.",
    time: "13:40 WIB",
    tone: "teal",
  },
  {
    id: "se-04",
    source: "APP PENGELOLA",
    title: "Verifikasi KYC & Rekening Lolos",
    detail: "Badge KYC Verified aktif di seluruh iklan dan batas payout instan dibuka.",
    time: "Kemarin",
    tone: "neutral",
  },
];
