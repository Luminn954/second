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
import { readApiTokens } from "@/lib/apiClient";

export const STORE_SYNC_EVENT = "second-store-sync";
export const USER_SESSION_KEY = "bekas_user_session";
export const LISTINGS_STORAGE_KEY = "second_user_listings";
export const THREADS_STORAGE_KEY = "second_threads";
export const ORDERS_STORAGE_KEY = "second_orders";
export const LEDGER_STORAGE_KEY = "second_ledger";
export const BALANCE_STORAGE_KEY = "second_balance";
export const SAVED_STORAGE_KEY = "second_saved_ids";
export const REMOTE_CATALOG_KEY = "second_remote_catalog";
export const PLATFORM_META_KEY = "second_platform_meta";
export const DASHBOARD_TARGET_KEY = "second_dashboard_target";
export const INITIAL_BALANCE = 7215000;

export interface PlatformMetaSnapshot {
  fees: {
    transaction_fee: number;
    posting_fee: number;
    delivery_tax_fee: number;
    require_pre_moderation: boolean;
  };
  categories: Array<{ id: string; slug: string; name: string }>;
  banned_keywords: string[];
}

const DEFAULT_BANNED_KEYWORDS = [
  "narkoba",
  "senjata api",
  "barang curian",
  "uang palsu",
  "judi online",
];

const DEFAULT_PLATFORM_META: PlatformMetaSnapshot = {
  fees: {
    transaction_fee: TRANSACTION_FEE,
    posting_fee: POSTING_FEE,
    delivery_tax_fee: DELIVERY_TAX_FEE,
    require_pre_moderation: true,
  },
  categories: [
    { id: "cat-elektronik", slug: "elektronik", name: "Elektronik" },
    { id: "cat-fashion", slug: "fashion", name: "Fashion" },
    { id: "cat-furnitur", slug: "furnitur", name: "Furnitur" },
    { id: "cat-hobi", slug: "hobi", name: "Hobi" },
    { id: "cat-otomotif", slug: "otomotif", name: "Otomotif" },
    { id: "cat-olahraga", slug: "olahraga", name: "Olahraga" },
    { id: "cat-koleksi", slug: "koleksi", name: "Koleksi" },
  ],
  banned_keywords: DEFAULT_BANNED_KEYWORDS,
};

export function readPlatformMeta(): PlatformMetaSnapshot {
  if (typeof window === "undefined") return DEFAULT_PLATFORM_META;
  try {
    const raw = window.localStorage.getItem(PLATFORM_META_KEY);
    if (!raw) return DEFAULT_PLATFORM_META;
    const parsed = JSON.parse(raw) as Partial<PlatformMetaSnapshot>;
    return {
      fees: {
        transaction_fee: Number(parsed?.fees?.transaction_fee ?? TRANSACTION_FEE),
        posting_fee: Number(parsed?.fees?.posting_fee ?? POSTING_FEE),
        delivery_tax_fee: Number(parsed?.fees?.delivery_tax_fee ?? DELIVERY_TAX_FEE),
        require_pre_moderation: parsed?.fees?.require_pre_moderation !== false,
      },
      categories:
        Array.isArray(parsed?.categories) && parsed.categories.length > 0
          ? parsed.categories
          : DEFAULT_PLATFORM_META.categories,
      banned_keywords: Array.isArray(parsed?.banned_keywords)
        ? parsed.banned_keywords.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
        : DEFAULT_BANNED_KEYWORDS,
    };
  } catch {
    return DEFAULT_PLATFORM_META;
  }
}

export function writePlatformMeta(meta: PlatformMetaSnapshot): void {
  writeJsonValue(PLATFORM_META_KEY, meta);
}

export function getLivePlatformFees() {
  return readPlatformMeta().fees;
}

export function findBannedKeyword(text: string): string | null {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return null;
  const keywords = readPlatformMeta().banned_keywords;
  for (const word of keywords) {
    const clean = word.trim().toLowerCase();
    if (clean && normalized.includes(clean)) {
      return word.trim();
    }
  }
  return null;
}

export interface SellerPermissionSnapshot {
  can_sell: boolean;
  status: "NONE" | "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";
  store_name?: string;
  reason?: string;
  city?: string;
  rejection_reason?: string | null;
  requested_at?: string | null;
  decided_at?: string | null;
}

export interface StoredUserSession {
  name: string;
  username: string;
  city: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  canSell?: boolean;
  sellerPermission?: SellerPermissionSnapshot | null;
}

export interface DashboardTarget {
  tab?: "beranda" | "favorit" | "chat" | "transaksi" | "toko" | "dompet";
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
      const sp = parsed.seller_permission as SellerPermissionSnapshot | undefined;
      const canSell =
        typeof parsed.can_sell === "boolean"
          ? parsed.can_sell
          : typeof parsed.verified_kyc === "boolean"
          ? parsed.verified_kyc
          : true;
      return {
        name: parsed.name || parsed.username,
        username: parsed.username || "member.second",
        city: parsed.city || "Jakarta Selatan",
        email: parsed.email || undefined,
        phone: parsed.phone || undefined,
        avatarUrl: parsed.avatar_url || parsed.avatarUrl || undefined,
        canSell,
        sellerPermission: sp ?? null,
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
    summary: `Barang bekas terkurasi kategori ${item.category} (${item.condition}) dari ${item.city}. Siap ditawar atau dibayar melalui checkout SECOND®.`,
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

export async function publishListingToStore(input: {
  title: string;
  category: SellerListingItem["category"];
  condition: SellerListingItem["condition"];
  price: number;
  netPrice: number;
  negotiable: boolean;
  photo: string;
  city?: string;
}): Promise<
  | { ok: true; listing: SellerListingItem; balance: number; ledgerEntry?: LedgerEntry }
  | { ok: false; error: string }
> {
  const session = readUserSession();
  if (readApiTokens()?.access_token) {
    const result = await import("@/lib/backendSync").then((m) =>
      m.syncPublishListingToBackend({
        title: input.title.trim() || "Barang Preloved",
        category: input.category,
        condition: input.condition,
        price: Math.max(10000, Math.round(input.price)),
        netPrice: Math.round(input.netPrice),
        negotiable: input.negotiable,
        photo: input.photo,
        city: input.city || session?.city || "Jakarta Selatan",
      })
    );
    if (!result.ok) return result;
    return {
      ok: true,
      listing: result.listing,
      balance: readBalance(),
      ledgerEntry: readLedger().find(
        (entry) => entry.type === "LISTING_FEE" && entry.title.includes(result.listing.title)
      ),
    };
  }
  if (session) {
    return {
      ok: false,
      error: "Sesi akun belum tersambung ke server. Iklan belum disimpan; masuk ulang lalu coba lagi.",
    };
  }

  const meta = readPlatformMeta();
  const postingFee = Math.max(0, meta.fees.posting_fee);
  const requirePreMod = meta.fees.require_pre_moderation;
  const balance = readBalance();
  if (balance < postingFee) {
    return {
      ok: false,
      error: `Saldo (${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(balance)}) kurang untuk potongan posting ${new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(postingFee)}.`,
    };
  }
  const cleanTitle = input.title.trim() || "Barang Preloved";
  const bannedMatch = findBannedKeyword(cleanTitle);
  if (bannedMatch) {
    return {
      ok: false,
      error: `Iklan mengandung kata terlarang ("${bannedMatch}") sesuai aturan Admin. Hapus kata tersebut sebelum memasang iklan.`,
    };
  }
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
    status: requirePreMod ? "PENDING_REVIEW" : "ACTIVE",
    views: 0,
    offersCount: 0,
    negotiable: input.negotiable,
    city: input.city || "Jakarta Selatan",
    sellerUsername: "user",
    image: input.photo,
    updatedAt: requirePreMod ? "Menunggu review pengelola" : "Baru tayang",
  };
  const ledgerEntry: LedgerEntry = {
    id: `lg-post-${nowTs}`,
    date: "Hari ini",
    title: `Potongan Posting Iklan — ${cleanTitle}`,
    orderCode: `POST-${Math.floor(100 + Math.random() * 899)}`,
    type: "LISTING_FEE",
    amount: -postingFee,
    status: "SETTLED",
  };

  const nextBalance = balance - postingFee;
  writeListings([listing, ...readListings()]);
  writeBalance(nextBalance);
  if (postingFee > 0) {
    writeLedger([ledgerEntry, ...readLedger()]);
  }
  emitStoreSync();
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
      listingId: input.item.id,
      sellerName: input.item.seller || existing.sellerName,
      sellerCity: input.item.city || existing.sellerCity,
      myRole: "buyer",
      unread: false,
      unreadCount: 0,
      lastDateLabel: "Hari ini",
      offerAmount: input.offerAmount,
      offerState: input.offerState,
      messages: mappedMsgs,
    };
    threads[existingIdx] = updatedThread;
  } else {
    updatedThread = {
      id: `neg-${baseTs}`,
      listingId: input.item.id,
      buyerName: session ? session.name : "Kamu",
      buyerCity: session?.city || input.item.city,
      sellerName: input.item.seller || "Penjual SECOND",
      sellerCity: input.item.city,
      myRole: "buyer",
      listingTitle: input.item.title,
      listingPrice: input.item.price,
      netPrice: input.item.minOffer,
      listingImage: input.item.image,
      unread: false,
      unreadCount: 0,
      lastDateLabel: "Hari ini",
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
    platformEach: txFeeEach,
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
    platformFee: txFeeEach,
    fulfillmentMethod: input.fulfillment,
    meetupLocation: isMeetup ? place : undefined,
    courier: isMeetup ? "Ketemuan (COD)" : input.courier,
    awb: isMeetup
      ? place
      : item.note?.trim()
      ? `Catatan: ${item.note.trim()}`
      : "Menunggu pickup",
    stage: isMeetup ? "DELIVERED" : "PAID",
    escrowStatus: "NOT_USED",
    settlementMode: "DIRECT",
    updatedAt: isMeetup
      ? `Jadwal ketemuan · ${place} (${payLabel})`
      : `Dibayar via ${payLabel} (${input.courier})`,
    autoCompleteHint: isMeetup
      ? `Cek barang saat ketemuan • Pajak Rp 0 • Potongan ${idr(txFeeEach)}`
      : `Menunggu penjual kirim paket • Pajak ${idr(taxEach)} + Potongan ${idr(txFeeEach)}`,
  }));

  const newLedgerEntries: LedgerEntry[] = newOrders.map((ord) => ({
    id: `lg-cart-${ord.id}`,
    date: "Hari ini",
    title: isMeetup
      ? `Pembayaran Ketemuan (${payLabel}) — ${ord.itemTitle}`
      : `Pembayaran Delivery (${input.courier} · Pajak ${idr(taxEach)}) — ${ord.itemTitle}`,
    orderCode: ord.code,
    type: "ORDER_PAYMENT",
    amount: -(
      ord.amount +
      ord.shippingFee +
      (ord.taxFee ?? 0) +
      ord.platformFee
    ),
    status: "SETTLED",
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

export function clearUserAccountCache(initializeEmpty = false): void {
  if (typeof window === "undefined") return;
  try {
    if (initializeEmpty) {
      window.localStorage.setItem(LISTINGS_STORAGE_KEY, "[]");
      window.localStorage.setItem(THREADS_STORAGE_KEY, "[]");
      window.localStorage.setItem(ORDERS_STORAGE_KEY, "[]");
      window.localStorage.setItem(LEDGER_STORAGE_KEY, "[]");
      window.localStorage.setItem(SAVED_STORAGE_KEY, "[]");
      window.localStorage.setItem("second_cart_items", "[]");
      window.localStorage.removeItem("second_sold_items");
      window.localStorage.setItem(BALANCE_STORAGE_KEY, "0");
    } else {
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
    }
  } catch {
    // ignore
  }
  emitStoreSync();
}

export function resetDemoStore(): void {
  clearUserAccountCache(false);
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
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const supportedExtensions = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif"]);
    if (!file.type.startsWith("image/") && !supportedExtensions.has(extension)) {
      reject(new Error("Format file harus berupa gambar (JPG, PNG, atau WEBP)."));
      return;
    }
    const maxSourceBytes = 20 * 1024 * 1024;
    const maxUploadBytes = 5 * 1024 * 1024;
    if (file.size > maxSourceBytes) {
      reject(new Error("Ukuran foto maksimal 20 MB. Pilih foto yang lebih kecil."));
      return;
    }
    const rawUploadTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const canUploadRaw = rawUploadTypes.has(file.type.toLowerCase());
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
      img.onerror = () => {
        if (canUploadRaw && file.size <= maxUploadBytes) {
          resolve({ dataUrl: rawUrl, meta });
          return;
        }
        reject(new Error("Foto tidak bisa dibaca browser. Ubah ke JPG, PNG, atau WEBP lalu coba lagi."));
      };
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
            if (canUploadRaw && file.size <= maxUploadBytes) {
              resolve({ dataUrl: rawUrl, meta });
            } else {
              reject(new Error("Browser gagal mengecilkan foto. Pilih JPG, PNG, atau WEBP maksimal 5 MB."));
            }
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let compressed = canvas.toDataURL("image/jpeg", 0.84);
          const getDataUrlSize = (value: string) => {
            const comma = value.indexOf(",");
            return comma < 0 ? Number.POSITIVE_INFINITY : Math.ceil((value.length - comma - 1) * 0.75);
          };
          if (getDataUrlSize(compressed) > maxUploadBytes) {
            const smallerCanvas = document.createElement("canvas");
            smallerCanvas.width = Math.max(1, Math.round(w * 0.8));
            smallerCanvas.height = Math.max(1, Math.round(h * 0.8));
            const smallerContext = smallerCanvas.getContext("2d");
            if (!smallerContext) {
              reject(new Error("Browser gagal mengecilkan foto. Coba gunakan foto yang lebih kecil."));
              return;
            }
            smallerContext.drawImage(img, 0, 0, smallerCanvas.width, smallerCanvas.height);
            compressed = smallerCanvas.toDataURL("image/jpeg", 0.72);
          }
          if (getDataUrlSize(compressed) > maxUploadBytes) {
            reject(new Error("Foto masih terlalu besar setelah dikompres. Pilih foto lain."));
            return;
          }
          resolve({
            dataUrl:
              canUploadRaw && file.size <= maxUploadBytes && compressed.length >= rawUrl.length
                ? rawUrl
                : compressed,
            meta,
          });
        } catch {
          if (canUploadRaw && file.size <= maxUploadBytes) {
            resolve({ dataUrl: rawUrl, meta });
          } else {
            reject(new Error("Foto gagal dikompres. Pilih JPG, PNG, atau WEBP lalu coba lagi."));
          }
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
