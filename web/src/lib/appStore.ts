import {
  CURATED_MOTION_ITEMS,
  FEATURED_LISTINGS,
  MarketplaceListing,
} from "@/data/marketplace";
import {
  DELIVERY_TAX_FEE,
  DashboardOrder,
  FulfillmentMethod,
  INITIAL_LEDGER,
  INITIAL_NEGOTIATIONS,
  INITIAL_ORDERS,
  INITIAL_SELLER_LISTINGS,
  LedgerEntry,
  NegotiationThread,
  OfferState,
  POSTING_FEE,
  SellerListingItem,
  TRANSACTION_FEE,
} from "@/data/dashboard";
import {
  COURIER_FEES,
  CartCourier,
  CartEntry,
  CartPaymentMethod,
  calculateFulfillmentTotals,
  readStoredCart,
  writeStoredCart,
} from "@/lib/cartStorage";
import {
  DEFAULT_SOLD_ENTRIES,
  EMPTY_SOLD_REGISTRY,
  SoldRegistry,
  isItemSold,
  mergeSoldItems,
  normalizeItemTitle,
  readSoldRegistry,
  writeSoldRegistry,
} from "@/lib/soldStorage";

export const STORE_SYNC_EVENT = "second-store-sync";
export const USER_SESSION_KEY = "bekas_user_session";
export const LISTINGS_STORAGE_KEY = "second_user_listings";
export const THREADS_STORAGE_KEY = "second_threads";
export const ORDERS_STORAGE_KEY = "second_orders";
export const LEDGER_STORAGE_KEY = "second_ledger";
export const BALANCE_STORAGE_KEY = "second_balance";
export const SAVED_STORAGE_KEY = "second_saved_ids";
export const REMOTE_CATALOG_KEY = "second_remote_catalog";
export const DASHBOARD_TARGET_KEY = "second_dashboard_target";
export const INITIAL_BALANCE = 7215000;

export interface StoredUserSession {
  name: string;
  username: string;
  city: string;
}

export interface DashboardTarget {
  tab?: "beranda" | "favorit" | "transaksi" | "toko" | "dompet";
  txSub?: "pesanan" | "nego";
  threadId?: string;
  focusId?: string;
}

export function emitStoreSync(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(STORE_SYNC_EVENT));
  } catch {
    // ignore
  }
}

export function readUserSession(): StoredUserSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.username || parsed.name)) {
      return {
        name: parsed.name || parsed.username,
        username: parsed.username || "member.second",
        city: parsed.city || "Jakarta Selatan",
      };
    }
    return null;
  } catch {
    return null;
  }
}

function readJsonArray<T>(key: string, fallback: T[]): T[] {
  if (typeof window === "undefined") return [...fallback];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [...fallback];
  } catch {
    return [...fallback];
  }
}

function writeJsonValue(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function readBalance(): number {
  if (typeof window === "undefined") return INITIAL_BALANCE;
  try {
    const raw = window.localStorage.getItem(BALANCE_STORAGE_KEY);
    if (raw === null) return INITIAL_BALANCE;
    const num = Number(JSON.parse(raw));
    return Number.isFinite(num) && num >= 0 ? num : INITIAL_BALANCE;
  } catch {
    return INITIAL_BALANCE;
  }
}

export function writeBalance(val: number): void {
  writeJsonValue(BALANCE_STORAGE_KEY, Math.max(0, Math.round(val)));
}

export function readListings(): SellerListingItem[] {
  return readJsonArray<SellerListingItem>(
    LISTINGS_STORAGE_KEY,
    INITIAL_SELLER_LISTINGS
  );
}

export function writeListings(items: SellerListingItem[]): void {
  writeJsonValue(LISTINGS_STORAGE_KEY, items);
}

export function readThreads(): NegotiationThread[] {
  return readJsonArray<NegotiationThread>(
    THREADS_STORAGE_KEY,
    INITIAL_NEGOTIATIONS
  );
}

export function writeThreads(items: NegotiationThread[]): void {
  writeJsonValue(THREADS_STORAGE_KEY, items);
}

export function readOrders(): DashboardOrder[] {
  return readJsonArray<DashboardOrder>(ORDERS_STORAGE_KEY, INITIAL_ORDERS).map(
    (ord) => {
      const isMeetup = ord.fulfillmentMethod === "meetup";
      const taxFee = isMeetup
        ? 0
        : typeof ord.taxFee === "number"
        ? ord.taxFee
        : ord.shippingFee > 0
        ? DELIVERY_TAX_FEE
        : 0;
      return { ...ord, taxFee };
    }
  );
}

export function writeOrders(items: DashboardOrder[]): void {
  writeJsonValue(ORDERS_STORAGE_KEY, items);
}

export function readLedger(): LedgerEntry[] {
  return readJsonArray<LedgerEntry>(LEDGER_STORAGE_KEY, INITIAL_LEDGER);
}

export function writeLedger(items: LedgerEntry[]): void {
  writeJsonValue(LEDGER_STORAGE_KEY, items);
}

export function readSavedIds(): string[] {
  return readJsonArray<string>(SAVED_STORAGE_KEY, ["lst-01", "lst-03"]);
}

export function writeSavedIds(ids: string[]): void {
  writeJsonValue(SAVED_STORAGE_KEY, Array.from(new Set(ids)));
}

export function readRemoteCatalog(): MarketplaceListing[] {
  return readJsonArray<MarketplaceListing>(REMOTE_CATALOG_KEY, []);
}

export function writeRemoteCatalog(items: MarketplaceListing[]): void {
  writeJsonValue(REMOTE_CATALOG_KEY, items);
}

export function readEffectiveSoldRegistry(): SoldRegistry {
  const base = mergeSoldItems(EMPTY_SOLD_REGISTRY, DEFAULT_SOLD_ENTRIES);
  if (typeof window === "undefined") return base;
  return mergeSoldItems(readSoldRegistry(), DEFAULT_SOLD_ENTRIES);
}

export function setDashboardTarget(target: DashboardTarget): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DASHBOARD_TARGET_KEY, JSON.stringify(target));
  } catch {
    // ignore
  }
}

export function consumeDashboardTarget(): DashboardTarget | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DASHBOARD_TARGET_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(DASHBOARD_TARGET_KEY);
    return JSON.parse(raw) as DashboardTarget;
  } catch {
    return null;
  }
}

export function sellerListingToMarketplace(
  item: SellerListingItem,
  sellerName = "Penjual Second"
): MarketplaceListing {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    price: item.price,
    minOffer: item.netPrice || item.price,
    negotiable: item.negotiable,
    condition: item.condition,
    city: item.city,
    seller: sellerName,
    sellerUsername: item.sellerUsername,
    verifiedKyc: true,
    summary: `Barang bekas terkurasi kategori ${item.category} (${item.condition}) dari ${item.city}. Siap ditawar atau dibayar aman melalui rekening bersama SECOND®.`,
    conditionNotes: `Kondisi ${item.condition} · Harga pas ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(item.netPrice || item.price)}.`,
    image: item.image,
    tag: `${item.category.toUpperCase()} · BARU TAYANG`,
  };
}

/**
 * Merges active seller listings (from Toko Saya / SellModal) into any base catalog
 * while automatically filtering out sold items and deduplicating by title.
 */
export function buildCombinedCatalog(
  sellerListings: SellerListingItem[],
  baseItems: MarketplaceListing[] = FEATURED_LISTINGS,
  soldRegistry: SoldRegistry = EMPTY_SOLD_REGISTRY,
  sellerName?: string
): MarketplaceListing[] {
  const remoteCatalog = readRemoteCatalog();
  const effectiveBase = remoteCatalog.length > 0 ? remoteCatalog : baseItems;
  const seenTitles = new Set<string>();
  const baseNormalized = new Set(
    effectiveBase.map((b) => normalizeItemTitle(b.title))
  );
  const customActive: MarketplaceListing[] = [];

  for (const sl of sellerListings) {
    if (sl.status !== "ACTIVE" || isItemSold(soldRegistry, sl)) continue;
    const nt = normalizeItemTitle(sl.title);
    if (baseNormalized.has(nt) || seenTitles.has(nt)) continue;
    seenTitles.add(nt);
    customActive.push(sellerListingToMarketplace(sl, sellerName));
  }

  const baseFiltered: MarketplaceListing[] = [];
  for (const item of effectiveBase) {
    if (isItemSold(soldRegistry, item)) continue;
    const nt = normalizeItemTitle(item.title);
    if (seenTitles.has(nt)) continue;
    seenTitles.add(nt);
    baseFiltered.push(item);
  }

  return [...customActive, ...baseFiltered];
}

export function toggleSavedIdInStore(id: string): string[] {
  const curr = readSavedIds();
  const exists = curr.includes(id);
  const next = exists ? curr.filter((x) => x !== id) : [...curr, id];
  writeSavedIds(next);
  emitStoreSync();
  void import("@/lib/backendSync").then((m) => m.syncToggleSavedToBackend(id));
  return next;
}

export function publishListingToStore(input: {
  title: string;
  category: SellerListingItem["category"];
  condition: SellerListingItem["condition"];
  price: number;
  netPrice: number;
  negotiable: boolean;
  photo: string;
  city?: string;
}):
  | { ok: true; listing: SellerListingItem; balance: number; ledgerEntry: LedgerEntry }
  | { ok: false; error: string } {
  const balance = readBalance();
  if (balance < POSTING_FEE) {
    return {
      ok: false,
      error: `Saldo (${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(balance)}) kurang untuk potongan posting ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(POSTING_FEE)}.`,
    };
  }
  const session = readUserSession();
  const cleanTitle = input.title.trim() || "Barang Preloved";
  const price = Math.max(10000, Math.round(input.price));
  const netPrice = input.negotiable
    ? Math.min(price, Math.max(10000, Math.round(input.netPrice || price * 0.9)))
    : price;
  const nowTs = Date.now();
  const listing: SellerListingItem = {
    id: `sl-${nowTs}`,
    title: cleanTitle,
    category: input.category,
    price,
    netPrice,
    condition: input.condition,
    status: "ACTIVE",
    views: 1,
    offersCount: 0,
    negotiable: input.negotiable,
    city: input.city || session?.city || "Jakarta Selatan",
    sellerUsername: session?.username || "user",
    image: input.photo,
    updatedAt: "Baru tayang",
  };
  const ledgerEntry: LedgerEntry = {
    id: `lg-post-${nowTs}`,
    date: "Hari ini",
    title: `Potongan Posting Iklan — ${cleanTitle}`,
    orderCode: `POST-${Math.floor(100 + Math.random() * 899)}`,
    type: "LISTING_FEE",
    amount: -POSTING_FEE,
    status: "SETTLED",
  };

  const nextBalance = balance - POSTING_FEE;
  writeListings([listing, ...readListings()]);
  writeBalance(nextBalance);
  writeLedger([ledgerEntry, ...readLedger()]);
  emitStoreSync();
  void import("@/lib/backendSync").then((m) =>
    m.syncPublishListingToBackend({
      title: cleanTitle,
      category: input.category,
      condition: input.condition,
      price,
      netPrice,
      negotiable: input.negotiable,
      photo: input.photo,
      city: input.city || session?.city || "Jakarta Selatan",
    })
  );
  return { ok: true, listing, balance: nextBalance, ledgerEntry };
}

export function upsertNegoThreadInStore(input: {
  item: MarketplaceListing;
  offerAmount: number;
  offerState: OfferState;
  messages: { sender: "buyer" | "seller" | "system"; text: string; isNetPrice?: boolean }[];
}): NegotiationThread {
  const session = readUserSession();
  const threads = readThreads();
  const norm = normalizeItemTitle(input.item.title);
  const existingIdx = threads.findIndex(
    (t) => normalizeItemTitle(t.listingTitle) === norm
  );
  const nowTime = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const baseTs = Date.now();
  const mappedMsgs = input.messages.map((m, i) => ({
    id: `msg-${baseTs}-${i}`,
    sender: m.sender,
    text: m.text,
    time: nowTime,
    offerAmount: i === input.messages.length - 1 ? input.offerAmount : undefined,
    offerState: i === input.messages.length - 1 ? input.offerState : undefined,
    isNetPrice: m.isNetPrice,
  }));

  let updatedThread: NegotiationThread;
  if (existingIdx >= 0) {
    const existing = threads[existingIdx];
    updatedThread = {
      ...existing,
      unread: false,
      offerAmount: input.offerAmount,
      offerState: input.offerState,
      messages: mappedMsgs,
    };
    threads[existingIdx] = updatedThread;
  } else {
    updatedThread = {
      id: `neg-${baseTs}`,
      buyerName: session ? `${session.name} (Kamu)` : input.item.seller,
      buyerCity: session?.city || input.item.city,
      listingTitle: input.item.title,
      listingPrice: input.item.price,
      netPrice: input.item.minOffer,
      listingImage: input.item.image,
      unread: false,
      offerAmount: input.offerAmount,
      offerState: input.offerState,
      messages: mappedMsgs,
    };
    threads.unshift(updatedThread);
  }
  writeThreads(threads);
  emitStoreSync();
  const latestMsg = input.messages[input.messages.length - 1];
  void import("@/lib/backendSync").then((m) =>
    m.syncNegoStartToBackend({
      listingId: input.item.id,
      message: latestMsg?.text || `Penawaran Rp ${input.offerAmount}`,
      offerAmount: input.offerAmount,
    })
  );
  return updatedThread;
}

export function purgeSoldEntriesInStore(
  entries: { id?: string; title?: string }[]
): SoldRegistry {
  if (!entries.length) return readEffectiveSoldRegistry();
  const nextSold = mergeSoldItems(readEffectiveSoldRegistry(), entries);
  writeSoldRegistry(nextSold);

  const nextListings = readListings().filter(
    (x) => x.status !== "SOLD" && !isItemSold(nextSold, x)
  );
  writeListings(nextListings);

  const nextCart: CartEntry[] = readStoredCart().filter(
    (x) => !isItemSold(nextSold, x)
  );
  writeStoredCart(nextCart);

  const soldIds = new Set(nextSold.ids);
  const baseMatchedIds = new Set(
    [...FEATURED_LISTINGS, ...CURATED_MOTION_ITEMS]
      .filter((it) => isItemSold(nextSold, it))
      .map((it) => it.id)
  );
  const nextSaved = readSavedIds().filter(
    (id) => !soldIds.has(id) && !baseMatchedIds.has(id)
  );
  writeSavedIds(nextSaved);

  // Close/remove unaccepted pending negotiation threads on sold items so banners stay clean
  const nextThreads = readThreads().filter(
    (t) =>
      t.offerState === "ACCEPTED" ||
      !isItemSold(nextSold, { title: t.listingTitle })
  );
  writeThreads(nextThreads);

  emitStoreSync();
  return nextSold;
}

export function checkoutItemsToStore(input: {
  items: (MarketplaceListing & { note?: string; finalAmount?: number })[];
  fulfillment: FulfillmentMethod;
  courier: CartCourier;
  meetupPlace?: string;
  paymentMethod: CartPaymentMethod;
}):
  | { ok: true; orders: DashboardOrder[]; balance: number; total: number }
  | { ok: false; error: string } {
  if (!input.items.length) {
    return { ok: false, error: "Pilih minimal 1 barang." };
  }
  const subtotal = input.items.reduce(
    (s, x) => s + (x.finalAmount ?? x.price),
    0
  );
  const {
    isMeetup,
    shippingEach: shipEach,
    taxEach,
    grandTotal,
  } = calculateFulfillmentTotals(
    input.fulfillment,
    input.courier,
    input.items.length,
    subtotal
  );
  const idr = (n: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(n);

  const currBalance = readBalance();
  if (input.paymentMethod === "saldo" && currBalance < grandTotal) {
    return {
      ok: false,
      error: `Saldo dompet (${idr(currBalance)}) belum cukup untuk total ${idr(grandTotal)} — pilih QRIS atau Transfer VA.`,
    };
  }

  const session = readUserSession();
  const place =
    input.meetupPlace?.trim() ||
    `Area ${session?.city || input.items[0]?.city || "Jakarta"} · Hari ini 19:00`;
  const payLabel =
    input.paymentMethod === "saldo"
      ? "Saldo Dompet"
      : input.paymentMethod === "va"
      ? "Transfer VA"
      : "QRIS";
  const nowTs = Date.now();

  const newOrders: DashboardOrder[] = input.items.map((item, idx) => ({
    id: `ord-${nowTs}-${idx}`,
    code: `SCD-${Math.floor(8900 + Math.random() * 999)}`,
    role: "buyer",
    buyerUsername: session?.username,
    buyerName: session?.name,
    sellerUsername: item.sellerUsername,
    itemTitle: item.title,
    itemImage: item.image,
    counterparty: item.seller,
    city: item.city,
    amount: item.finalAmount ?? item.price,
    shippingFee: shipEach,
    taxFee: taxEach,
    platformFee: TRANSACTION_FEE,
    fulfillmentMethod: input.fulfillment,
    meetupLocation: isMeetup ? place : undefined,
    courier: isMeetup ? "Ketemuan (COD)" : input.courier,
    awb: isMeetup
      ? place
      : item.note?.trim()
      ? `Catatan: ${item.note.trim()}`
      : "Menunggu pickup",
    stage: isMeetup ? "DELIVERED" : "PAID_IN_ESCROW",
    escrowStatus: "HELD",
    updatedAt: isMeetup
      ? `Jadwal ketemuan · ${place} (${payLabel})`
      : `Dibayar via ${payLabel} (${input.courier})`,
    autoCompleteHint: isMeetup
      ? `Cek barang saat ketemuan • Pajak Rp 0 • Potongan ${idr(TRANSACTION_FEE)}`
      : `Menunggu penjual kirim paket • Pajak ${idr(taxEach)} + Potongan ${idr(TRANSACTION_FEE)}`,
  }));

  const newLedgerEntries: LedgerEntry[] = newOrders.map((ord) => ({
    id: `lg-cart-${ord.id}`,
    date: "Hari ini",
    title: isMeetup
      ? `Escrow Ketemuan (${payLabel}) — ${ord.itemTitle}`
      : `Escrow Delivery (${input.courier} · Pajak ${idr(taxEach)}) — ${ord.itemTitle}`,
    orderCode: ord.code,
    type: "ESCROW_HOLD",
    amount: -(
      ord.amount +
      ord.shippingFee +
      (ord.taxFee ?? 0) +
      ord.platformFee
    ),
    status: "HELD",
  }));

  writeOrders([...newOrders, ...readOrders()]);
  writeLedger([...newLedgerEntries, ...readLedger()]);

  const nextBalance =
    input.paymentMethod === "saldo"
      ? Math.max(0, currBalance - grandTotal)
      : currBalance;
  if (input.paymentMethod === "saldo") {
    writeBalance(nextBalance);
  }

  // Mark any pending thread on these items as ACCEPTED & purge sold postings everywhere
  const titleSet = new Set(input.items.map((x) => normalizeItemTitle(x.title)));
  const updatedThreads = readThreads().map((t) =>
    titleSet.has(normalizeItemTitle(t.listingTitle))
      ? { ...t, unread: false, offerState: "ACCEPTED" as OfferState }
      : t
  );
  writeThreads(updatedThreads);

  purgeSoldEntriesInStore(
    input.items.map((x) => ({ id: x.id, title: x.title }))
  );

  void import("@/lib/backendSync").then((m) =>
    m.syncCheckoutToBackend({
      listingIds: input.items.map((x) => x.id),
      fulfillment: input.fulfillment,
      courier: input.courier,
      meetupPlace: place,
      paymentMethod: input.paymentMethod,
    })
  );

  return { ok: true, orders: newOrders, balance: nextBalance, total: grandTotal };
}

export function resetDemoStore(): void {
  if (typeof window === "undefined") return;
  try {
    [
      LISTINGS_STORAGE_KEY,
      THREADS_STORAGE_KEY,
      ORDERS_STORAGE_KEY,
      LEDGER_STORAGE_KEY,
      BALANCE_STORAGE_KEY,
      SAVED_STORAGE_KEY,
      "second_cart_items",
      "second_sold_items",
    ].forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
  emitStoreSync();
}

/**
 * Validates and compresses an uploaded image file to a fast Data URL
 * suitable for shared localStorage persistence across Landing & Dashboard.
 */
export function processAndCompressPhotoFile(
  file: File | undefined | null
): Promise<{ dataUrl: string; meta: string }> {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("Pilih file foto terlebih dahulu."));
      return;
    }
    if (!file.type.startsWith("image/")) {
      reject(new Error("Format file harus berupa gambar (JPG, PNG, atau WEBP)."));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error("Ukuran foto maksimal 5 MB."));
      return;
    }
    const kb = Math.max(1, Math.round(file.size / 1024));
    const sizeText = kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
    const meta = `${file.name} · ${sizeText}`;

    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error("Gagal membaca file foto. Coba pilih foto lain."));
    };
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) {
        reject(new Error("Gagal memuat gambar."));
        return;
      }
      const img = new window.Image();
      img.onerror = () => resolve({ dataUrl: rawUrl, meta });
      img.onload = () => {
        try {
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({ dataUrl: rawUrl, meta });
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL("image/jpeg", 0.84);
          resolve({
            dataUrl: compressed.length < rawUrl.length ? compressed : rawUrl,
            meta,
          });
        } catch {
          resolve({ dataUrl: rawUrl, meta });
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
