"use client";

import {
  SecondApiError,
  getApiOrigin,
  readApiTokens,
  secondApi,
  writeApiTokens,
} from "@/lib/apiClient";
import { EMPTY_SOLD_REGISTRY, writeSoldRegistry } from "@/lib/soldStorage";
import {
  ConditionGrade,
  ListingCategory,
  MarketplaceListing,
} from "@/data/marketplace";
import {
  DashboardOrder,
  FulfillmentMethod,
  LedgerEntry,
  ListingStatus,
  NegotiationThread,
  OfferState,
  OrderStage,
  SellerListingItem,
} from "@/data/dashboard";
import { CartCourier, CartEntry, CartPaymentMethod, writeStoredCart } from "@/lib/cartStorage";
import {
  USER_SESSION_KEY,
  clearUserAccountCache,
  emitStoreSync,
  readListings,
  writeBalance,
  writeLedger,
  writeListings,
  writeOrders,
  writePlatformMeta,
  writeRemoteCatalog,
  writeSavedIds,
  writeThreads,
} from "@/lib/appStore";

export function resolveBackendImage(url: string | undefined | null): string {
  if (!url) return "/images/camera-dark.jpg";
  if (url.startsWith("/uploads/")) return `${getApiOrigin()}${url}`;
  return url;
}

function normalizeCategory(raw: unknown): ListingCategory {
  const str = String(raw || "Elektronik").trim();
  return (str || "Elektronik") as ListingCategory;
}

function normalizeCondition(raw: unknown): ConditionGrade {
  const s = String(raw || "Sangat Baik");
  if (s === "Seperti Baru" || s === "Sangat Baik" || s === "Baik" || s === "Layak Pakai") {
    return s;
  }
  return "Sangat Baik";
}

const TAG_LABEL_MAP: Record<string, string> = {
  "VERIFIED CURATION": "KURASI TERVERIFIKASI",
  "PRELOVED ARCHIVE": "PILIHAN FASHION",
  "INTERIOR OBJECT": "PILIHAN INTERIOR",
  "ANALOG AUDIO": "AUDIO ANALOG",
};

function normalizeTag(raw: unknown): string {
  const value = String(raw || "KURASI TERVERIFIKASI").trim();
  return TAG_LABEL_MAP[value.toUpperCase()] ?? (value || "KURASI TERVERIFIKASI");
}

function mapBackendListingToMarketplace(row: Record<string, unknown>): MarketplaceListing {
  return {
    id: String(row.id || ""),
    title: String(row.title || "Barang Bekas"),
    category: normalizeCategory(row.category),
    price: Number(row.price || 0),
    minOffer: Number(row.minOffer ?? row.min_offer ?? row.netPrice ?? row.price ?? 0),
    negotiable: row.negotiable !== false,
    condition: normalizeCondition(row.condition),
    city: String(row.city || "Jakarta Selatan"),
    seller: String(row.seller || "Penjual Second"),
    sellerUsername: row.sellerUsername ? String(row.sellerUsername) : undefined,
    verifiedKyc: Boolean(row.verifiedKyc),
    summary: String(row.summary || ""),
    conditionNotes: String(row.conditionNotes ?? row.condition_notes ?? ""),
    image: resolveBackendImage(String(row.image || "")),
    tag: normalizeTag(row.tag),
  };
}

function mapBackendListingToSellerItem(row: Record<string, unknown>): SellerListingItem {
  const rawStatus = String(row.status || "ACTIVE");
  const status: ListingStatus =
    rawStatus === "ACTIVE" ||
    rawStatus === "PENDING_REVIEW" ||
    rawStatus === "NEEDS_REVISION" ||
    rawStatus === "REJECTED" ||
    rawStatus === "TAKEDOWN" ||
    rawStatus === "RESERVED" ||
    rawStatus === "SOLD"
      ? rawStatus
      : "PENDING_REVIEW";
  return {
    id: String(row.id || ""),
    title: String(row.title || "Barang Bekas"),
    category: normalizeCategory(row.category),
    price: Number(row.price || 0),
    netPrice: Number(row.netPrice ?? row.min_offer ?? row.price ?? 0),
    condition: normalizeCondition(row.condition),
    status,
    moderationReason: row.moderation_reason ? String(row.moderation_reason) : undefined,
    views: Number(row.views || 0),
    offersCount: Number(row.offersCount || 0),
    negotiable: row.negotiable !== false,
    city: String(row.city || "Jakarta Selatan"),
    sellerUsername: row.sellerUsername ? String(row.sellerUsername) : undefined,
    image: resolveBackendImage(String(row.image || "")),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toLocaleString("id-ID") : "Baru saja",
  };
}

function mapBackendOrder(row: Record<string, unknown>): DashboardOrder {
  const rawStage = String(row.stage || "PAID_IN_ESCROW");
  const stage: OrderStage =
    rawStage === "WAITING_PAYMENT" ||
    rawStage === "PAID" ||
    rawStage === "PAID_IN_ESCROW" ||
    rawStage === "SHIPPED" ||
    rawStage === "DELIVERED" ||
    rawStage === "COMPLETED" ||
    rawStage === "DISPUTED"
      ? rawStage
      : "PAID_IN_ESCROW";
  const settlementMode = row.settlementMode === "DIRECT" ? "DIRECT" : "LEGACY_ESCROW";
  const rawEscrow = String(row.escrowStatus || (settlementMode === "DIRECT" ? "NOT_USED" : "HELD"));
  const escrowStatus: DashboardOrder["escrowStatus"] =
    rawEscrow === "NOT_USED" || rawEscrow === "FROZEN" || rawEscrow === "RELEASED" ? rawEscrow : "HELD";
  const fm = String(row.fulfillmentMethod || row.fulfillment_method || "delivery").toLowerCase();
  return {
    id: String(row.id || ""),
    code: String(row.code || ""),
    role: row.role === "seller" ? "seller" : "buyer",
    buyerUsername: row.buyerUsername ? String(row.buyerUsername) : undefined,
    sellerUsername: row.sellerUsername ? String(row.sellerUsername) : undefined,
    buyerName: row.buyerName ? String(row.buyerName) : undefined,
    listingId: row.listing_id ? String(row.listing_id) : undefined,
    itemTitle: String(row.itemTitle || "Barang Bekas"),
    itemImage: resolveBackendImage(String(row.itemImage || "")),
    counterparty: String(row.counterparty || ""),
    city: String(row.city || "Jakarta"),
    amount: Number(row.amount ?? row.subtotal_amount ?? 0),
    shippingFee: Number(row.shippingFee || 0),
    taxFee: Number(row.taxFee || 0),
    platformFee: Number(row.platformFee || 500),
    fulfillmentMethod: fm === "meetup" ? "meetup" : "delivery",
    meetupLocation: row.meetupLocation ? String(row.meetupLocation) : undefined,
    courier: String(row.courier || "Kurir"),
    awb: String(row.awb || "MENUNGGU PICKUP"),
    stage,
    escrowStatus,
    settlementMode,
    updatedAt: row.updated_at
      ? `${rawStage} · ${new Date(String(row.updated_at)).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`
      : rawStage,
    autoCompleteHint:
      rawStage === "WAITING_PAYMENT"
        ? "Menunggu konfirmasi pembayaran gateway"
        : rawStage === "COMPLETED"
        ? settlementMode === "DIRECT"
          ? "Transaksi selesai; saldo penjual sudah diterima saat pembayaran"
          : "Order lama selesai dan dana tertahan sudah diteruskan ke penjual"
        : "Tersinkronisasi langsung dengan database MySQL SECOND",
  };
}

function formatDateLabel(iso?: unknown): string {
  if (!iso) return "Hari ini";
  const d = new Date(String(iso));
  if (Number.isNaN(d.getTime())) return "Hari ini";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return "Hari ini";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Kemarin";
  }
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
}

function mapBackendConversation(row: Record<string, unknown>): NegotiationThread {
  const rawState = String(row.offerState || "PENDING");
  const offerState: OfferState =
    rawState === "PENDING" ||
    rawState === "ACCEPTED" ||
    rawState === "COUNTERED" ||
    rawState === "REJECTED"
      ? rawState
      : "PENDING";
  const rawMsgs = Array.isArray(row.messages) ? (row.messages as Array<Record<string, unknown>>) : [];
  const rawMyRole = String(row.myRole || "");
  const myRole: "buyer" | "seller" | undefined =
    rawMyRole === "buyer" || rawMyRole === "seller" ? rawMyRole : undefined;
  return {
    id: String(row.id || ""),
    listingId: row.listing_id ? String(row.listing_id) : undefined,
    buyerName: String(row.buyerName || "Pembeli"),
    buyerCity: String(row.buyerCity || "Jakarta"),
    sellerName: row.sellerName ? String(row.sellerName) : undefined,
    sellerCity: row.sellerCity ? String(row.sellerCity) : undefined,
    myRole,
    listingTitle: String(row.listingTitle || ""),
    listingPrice: Number(row.listingPrice || 0),
    netPrice: Number(row.netPrice || 0),
    listingImage: resolveBackendImage(String(row.listingImage || "")),
    unread: Boolean(row.unread),
    unreadCount: typeof row.unread_count === "number" ? row.unread_count : row.unread ? 1 : 0,
    lastDateLabel: formatDateLabel(row.last_message_at),
    offerAmount: Number(row.offerAmount || 0),
    offerState,
    lastOfferByMe: Boolean(row.lastOfferByMe),
    messages: rawMsgs.map((m) => ({
      id: String(m.id || ""),
      sender: m.sender === "seller" || m.sender === "system" ? m.sender : "buyer",
      text: String(m.text || ""),
      time: String(m.time || ""),
      offerAmount: typeof m.offerAmount === "number" ? m.offerAmount : undefined,
      offerState:
        m.offerState === "PENDING" ||
        m.offerState === "ACCEPTED" ||
        m.offerState === "COUNTERED" ||
        m.offerState === "REJECTED"
          ? m.offerState
          : undefined,
      isNetPrice: Boolean(m.isNetPrice),
    })),
  };
}

function mapBackendLedger(row: Record<string, unknown>): LedgerEntry {
  const rawType = String(row.type || "ESCROW_HOLD");
  const type: LedgerEntry["type"] =
    rawType === "ORDER_PAYMENT" ||
    rawType === "SALE_CREDIT" ||
    rawType === "ESCROW_RELEASE" ||
    rawType === "ESCROW_HOLD" ||
    rawType === "PLATFORM_FEE" ||
    rawType === "LISTING_FEE" ||
    rawType === "PAYOUT" ||
    rawType === "WALLET_TOPUP"
      ? rawType
      : "OTHER";
  const rawStatus = String(row.status || "SETTLED");
  const rawTitle = String(row.title || "Mutasi Dompet");
  const status: LedgerEntry["status"] =
    rawStatus === "HELD" ||
    rawStatus === "PROCESSING" ||
    rawStatus === "PENDING" ||
    rawStatus === "PENDING_SECOND_APPROVAL" ||
    rawStatus === "REJECTED"
      ? rawStatus
      : "SETTLED";
  return {
    id: String(row.id || ""),
    date: String(row.date || "Hari ini"),
    title:
      rawType === "ESCROW_HOLD" || rawType === "ESCROW_RELEASE"
        ? rawTitle.replace(/escrow/gi, "order lama")
        : rawTitle,
    orderCode: String(row.orderCode || "-"),
    type,
    amount: Number(row.amount || 0),
    status,
  };
}

export async function hydratePublicCatalogFromBackend(): Promise<MarketplaceListing[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const [catRes, metaRes] = await Promise.allSettled([
      secondApi.listCatalog({ page_size: 100 }),
      secondApi.meta(),
    ]);
    if (metaRes.status === "fulfilled" && metaRes.value.success && metaRes.value.data) {
      writePlatformMeta({
        fees: metaRes.value.data.fees,
        categories: metaRes.value.data.categories || [],
        banned_keywords: Array.isArray(metaRes.value.data.banned_keywords)
          ? metaRes.value.data.banned_keywords
          : [],
      });
    }
    if (catRes.status === "fulfilled" && catRes.value.success && Array.isArray(catRes.value.data)) {
      const mapped = catRes.value.data.map(mapBackendListingToMarketplace);
      writeRemoteCatalog(mapped);
      writeSoldRegistry(EMPTY_SOLD_REGISTRY);
      emitStoreSync();
      return mapped;
    }
  } catch {
    // Backend offline fallback: keep existing cached catalog
  }
  return null;
}

export async function hydrateUserDataFromBackend(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const tokens = readApiTokens();
  if (!tokens?.access_token) return false;

  try {
    const [meRes, myLstRes, savedRes, cartRes, convRes, ordRes, walletRes] =
      await Promise.allSettled([
        secondApi.me(),
        secondApi.myListings(),
        secondApi.listSaved(),
        secondApi.getCart(),
        secondApi.listConversations(),
        secondApi.listOrders(),
        secondApi.wallet(),
      ]);

    if (meRes.status === "rejected" && meRes.reason instanceof SecondApiError) {
      if (meRes.reason.status === 403 && meRes.reason.code === "ACCOUNT_RESTRICTED") {
        kickRestrictedUserSession(meRes.reason.message);
        return false;
      }
    }

    if (meRes.status === "fulfilled" && meRes.value.data) {
      const u = meRes.value.data;
      if (typeof u.wallet_balance === "number") {
        writeBalance(u.wallet_balance);
      }
      try {
        const raw = window.localStorage.getItem(USER_SESSION_KEY);
        const existing = raw ? JSON.parse(raw) : {};
        window.localStorage.setItem(
          USER_SESSION_KEY,
          JSON.stringify({
            ...existing,
            id: u.id,
            name: String(u.full_name || u.name || existing.name || u.username),
            username: String(u.username || existing.username),
            city: String(u.city || existing.city || "Jakarta Selatan"),
            email: String(u.email || existing.email || ""),
            phone: String(u.phone || existing.phone || ""),
            avatar_url: String(u.avatar_url || existing.avatar_url || ""),
            verified_kyc: Boolean(u.verified_kyc),
            can_sell: Boolean(u.can_sell ?? u.verified_kyc),
            seller_permission: u.seller_permission ?? null,
          })
        );
        emitStoreSync();
      } catch {
        // ignore
      }
    }

    if (myLstRes.status === "fulfilled" && Array.isArray(myLstRes.value.data)) {
      writeListings(myLstRes.value.data.map(mapBackendListingToSellerItem));
    }

    if (savedRes.status === "fulfilled" && Array.isArray(savedRes.value.data)) {
      writeSavedIds(savedRes.value.data.map((x) => String(x.id || "")).filter(Boolean));
    }

    if (cartRes.status === "fulfilled" && Array.isArray(cartRes.value.data?.items)) {
      const mappedCart: CartEntry[] = cartRes.value.data.items.map((item) => ({
        ...mapBackendListingToMarketplace(item),
        selected: item.selected !== false,
        note: typeof item.note === "string" ? item.note : "",
      }));
      writeStoredCart(mappedCart);
    }

    if (convRes.status === "fulfilled" && Array.isArray(convRes.value.data)) {
      writeThreads(convRes.value.data.map(mapBackendConversation));
    }

    if (ordRes.status === "fulfilled" && Array.isArray(ordRes.value.data)) {
      writeOrders(ordRes.value.data.map(mapBackendOrder));
    }

    if (walletRes.status === "fulfilled" && walletRes.value.data) {
      const w = walletRes.value.data as Record<string, unknown>;
      if (typeof w.available_balance === "number") {
        writeBalance(w.available_balance);
      }
      if (Array.isArray(w.ledger)) {
        writeLedger((w.ledger as Array<Record<string, unknown>>).map(mapBackendLedger));
      }
    }

    emitStoreSync();
    return true;
  } catch {
    return false;
  }
}

export async function hydrateAllFromBackend(): Promise<void> {
  await Promise.allSettled([
    hydratePublicCatalogFromBackend(),
    hydrateUserDataFromBackend(),
  ]);
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function syncPublishListingToBackend(input: {
  title: string;
  category: string;
  condition: string;
  price: number;
  netPrice: number;
  negotiable: boolean;
  photo: string;
  city?: string;
}): Promise<{ ok: true; listing: SellerListingItem } | { ok: false; error: string }> {
  if (!readApiTokens()?.access_token) {
    return { ok: false, error: "Akun belum tersambung ke server SECOND." };
  }
  try {
    let photoUrl = input.photo;
    if (photoUrl.startsWith("data:")) {
      const blob = await dataUrlToBlob(photoUrl);
      const uploaded = await secondApi.uploadImage(blob, "listings");
      photoUrl = uploaded.data.url;
    }
    const created = await secondApi.createListing({
      title: input.title,
      category: input.category,
      condition: input.condition,
      price: input.price,
      net_price: input.netPrice,
      negotiable: input.negotiable,
      city: input.city,
      photos: [photoUrl],
    });
    // Note: backend respects `require_pre_moderation` setting managed in Deden Pengelola!
    // If ON -> enters PENDING_REVIEW for Admin Deden moderation; if OFF -> goes ACTIVE immediately.
    await hydrateAllFromBackend();
    const listing = mapBackendListingToSellerItem(created.data);
    if (!readListings().some((item) => item.id === listing.id)) {
      writeListings([listing, ...readListings()]);
      emitStoreSync();
    }
    return { ok: true, listing };
  } catch (err) {
    console.warn("[SECOND DB Sync] Publish listing sync notice:", err);
    return {
      ok: false,
      error:
        err instanceof SecondApiError
          ? err.message
          : "Iklan belum tersimpan ke database. Periksa koneksi server lalu coba lagi.",
    };
  }
}

export async function syncActivateListingToBackend(listingId: string): Promise<boolean> {
  if (!readApiTokens()?.access_token) return false;
  try {
    await secondApi.activateListingDev(listingId);
    await hydrateAllFromBackend();
    return true;
  } catch (err) {
    console.warn("[SECOND DB Sync] Activate listing notice:", err);
    return false;
  }
}

export async function syncMarkListingSoldToBackend(
  listingId: string
): Promise<boolean | null> {
  if (!readApiTokens()?.access_token) return null;
  try {
    await secondApi.markListingSold(listingId);
    await hydrateAllFromBackend();
    return true;
  } catch (err) {
    console.warn("[SECOND DB Sync] Mark listing sold notice:", err);
    return false;
  }
}

export async function requestSellerPermissionToBackend(payload: {
  store_name: string;
  reason: string;
  city?: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!readApiTokens()?.access_token) {
    return { ok: false, error: "Masuk ke akun Web terlebih dahulu untuk mengajukan izin berjualan." };
  }
  try {
    await secondApi.requestSellerPermission(payload);
    await hydrateUserDataFromBackend();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengirim pengajuan izin berjualan.",
    };
  }
}

export async function syncToggleSavedToBackend(listingId: string): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    await secondApi.toggleSaved(listingId);
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Toggle saved notice:", err);
  }
}

export async function syncAddToCartToBackend(listingId: string, note = ""): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    await secondApi.addToCart(listingId, note);
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Add to cart notice:", err);
  }
}

export async function syncRemoveCartToBackend(listingId: string): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    await secondApi.removeFromCart(listingId);
  } catch (err) {
    console.warn("[SECOND DB Sync] Remove cart notice:", err);
  }
}

export async function syncNegoStartToBackend(input: {
  listingId: string;
  message: string;
  offerAmount?: number;
}): Promise<NegotiationThread | null> {
  if (!readApiTokens()?.access_token) return null;
  try {
    const res = await secondApi.startConversation(
      input.listingId,
      input.message,
      input.offerAmount
    );
    await hydrateUserDataFromBackend();
    if (res.success && res.data) {
      return mapBackendConversation(res.data);
    }
    return null;
  } catch (err) {
    console.warn("[SECOND DB Sync] Nego sync notice:", err);
    return null;
  }
}

export async function syncOfferActionToBackend(
  conversationId: string,
  action: "ACCEPT" | "REJECT" | "COUNTER",
  counterAmount?: number,
  message?: string,
  agreedAmount?: number
): Promise<boolean> {
  if (!readApiTokens()?.access_token) return false;
  if (!conversationId.startsWith("neg-")) return false;
  try {
    await secondApi.offerAction(
      conversationId,
      action,
      counterAmount,
      message,
      agreedAmount
    );
    await hydrateUserDataFromBackend();
    return true;
  } catch (err) {
    console.warn(`[SECOND DB Sync] Offer ${action} notice:`, err);
    return false;
  }
}

export async function syncChatMessageToBackend(
  conversationId: string,
  body: string,
  offerAmount?: number,
  isNetPrice = false
): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  if (!conversationId.startsWith("neg-")) return;
  try {
    await secondApi.postMessage(conversationId, body, offerAmount, isNetPrice);
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Chat message notice:", err);
  }
}

export async function syncMarkConversationReadToBackend(
  conversationId: string
): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  if (!conversationId.startsWith("neg-")) return;
  try {
    await secondApi.getConversation(conversationId);
  } catch {
    // non-fatal
  }
}

export async function syncCheckoutToBackend(input: {
  listingIds: string[];
  offerIds?: Record<string, string>;
  fulfillment: FulfillmentMethod;
  courier: CartCourier;
  meetupPlace?: string;
  paymentMethod: CartPaymentMethod;
}): Promise<boolean> {
  if (!readApiTokens()?.access_token || input.listingIds.length === 0) return false;
  try {
    const res = await secondApi.checkout({
      items: input.listingIds.map((listing_id) => ({
        listing_id,
        offer_id: input.offerIds?.[listing_id],
      })),
      fulfillment_method: input.fulfillment === "meetup" ? "MEETUP" : "DELIVERY",
      courier_code: input.courier,
      meetup_location: input.meetupPlace,
      payment_method: input.paymentMethod,
    });
    const createdOrders = Array.isArray(res.data?.orders)
      ? (res.data.orders as Array<Record<string, unknown>>)
      : [];
    for (const ord of createdOrders) {
      const ordId = String(ord.id || "");
      const payStatus = String(ord.payment_status || "");
      if (ordId && payStatus === "PENDING") {
        try {
          await secondApi.payOrderDev(ordId);
        } catch {
          // Production mode awaits gateway webhook
        }
      }
    }
    await hydrateAllFromBackend();
    return true;
  } catch (err) {
    console.warn("[SECOND DB Sync] Checkout sync notice:", err);
    return false;
  }
}

export async function syncOrderActionToBackend(
  orderId: string,
  action: "ship" | "deliver" | "confirm",
  note?: string
): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    if (action === "ship") {
      await secondApi.shipOrderAsSeller(orderId, { note });
    } else if (action === "deliver") {
      await secondApi.deliverOrderAsSeller(orderId, note);
    } else {
      await secondApi.confirmOrderAsBuyer(orderId, note);
    }
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn(`[SECOND DB Sync] Order ${action} notice:`, err);
  }
}

export async function syncTopupToBackend(input: {
  amount: number;
  method: string;
  note?: string;
}): Promise<{
  ok: boolean;
  balance?: number;
  requiresAdminApproval?: boolean;
  status?: string;
  error?: string;
}> {
  if (!readApiTokens()?.access_token) return { ok: false };
  try {
    const res = await secondApi.topupWallet({
      amount: input.amount,
      method: input.method,
      note: input.note,
    });
    await hydrateUserDataFromBackend();
    const status = String(res.data?.status || "PENDING").toUpperCase();
    const approved = status === "SETTLED" || status === "COMPLETED";
    return {
      ok: true,
      requiresAdminApproval: !approved,
      status,
      balance: approved && typeof res.data?.wallet_balance === "number"
        ? res.data.wallet_balance
        : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal top up saldo.";
    console.warn("[SECOND DB Sync] Topup sync notice:", err);
    return { ok: false, error: msg };
  }
}

export async function syncPayoutToBackend(input: {
  amount: number;
  bankName?: string;
  accountNumber?: string;
  accountHolderName?: string;
}): Promise<{ ok: boolean; balance?: number; requiresAdminApproval?: boolean; status?: string; error?: string }> {
  if (!readApiTokens()?.access_token) return { ok: false };
  try {
    let bankAccountId: string | undefined;
    if (!input.bankName || !input.accountNumber) {
      const banksRes = await secondApi.listBankAccounts();
      const banks = banksRes.data || [];
      const primary = banks.find((b) => b.is_primary) || banks[0];
      if (primary?.id) bankAccountId = String(primary.id);
    }
    const res = await secondApi.requestPayout({
      bank_account_id: bankAccountId,
      bank_name: input.bankName,
      account_number: input.accountNumber,
      account_holder_name: input.accountHolderName,
      amount: input.amount,
    });
    await hydrateUserDataFromBackend();
    const status = String(res.data?.status || "PENDING").toUpperCase();
    return {
      ok: true,
      status,
      requiresAdminApproval: status !== "COMPLETED" && status !== "SETTLED",
      balance:
        typeof res.data?.wallet_balance === "number"
          ? res.data.wallet_balance
          : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal tarik saldo.";
    console.warn("[SECOND DB Sync] Payout sync notice:", err);
    return { ok: false, error: msg };
  }
}

function kickRestrictedUserSession(message: string): void {
  if (typeof window === "undefined") return;
  writeApiTokens(null);
  clearUserAccountCache(true);
  try {
    window.localStorage.removeItem(USER_SESSION_KEY);
    window.sessionStorage.setItem(
      "second_restricted_notice",
      message || "Akun kamu sedang dibatasi oleh Admin SECOND®."
    );
    emitStoreSync();
    window.dispatchEvent(
      new CustomEvent("second-account-restricted", {
        detail: { message },
      })
    );
    if (!window.location.pathname.startsWith("/login")) {
      window.location.replace("/login?restricted=1");
    }
  } catch {
    // ignore
  }
}

export function connectBackendRealtimeSync(): () => void {
  if (typeof window === "undefined") return () => {};
  let ws: WebSocket | null = null;
  let closed = false;
  let retryTimer: number | null = null;
  let pollTimer: number | null = null;
  let activeToken = readApiTokens()?.access_token || "";

  const open = () => {
    if (closed) return;
    const tokens = readApiTokens();
    activeToken = tokens?.access_token || "";
    const wsBase = getApiOrigin().replace(/^http/i, "ws");
    const url = activeToken
      ? `${wsBase}/ws/events?audience=user&token=${encodeURIComponent(activeToken)}`
      : `${wsBase}/ws/events?audience=public`;
    try {
      ws = new WebSocket(url);
      ws.onmessage = (event) => {
        try {
          const payload = typeof event.data === "string" ? JSON.parse(event.data) : null;
          const act = String(payload?.action || "").toUpperCase();
          if (act === "BAN_USER" || act === "SUSPEND_USER") {
            const rawSession = window.localStorage.getItem(USER_SESSION_KEY);
            const curr = rawSession ? JSON.parse(rawSession) : null;
            if (curr?.id && payload?.entity_id && String(curr.id) === String(payload.entity_id)) {
              const msg =
                act === "BAN_USER"
                  ? "Akun kamu telah diblokir oleh Admin SECOND®."
                  : "Akun kamu sedang ditangguhkan sementara oleh Admin SECOND®.";
              kickRestrictedUserSession(msg);
              return;
            }
          }
        } catch {
          // ignore parse error
        }
        void hydrateAllFromBackend();
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(open, 4000);
        }
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    } catch {
      if (!closed) {
        retryTimer = window.setTimeout(open, 6000);
      }
    }
  };

  // Visibility-aware periodic sync guarantees multi-browser / multi-device parity even if a WS frame drops
  pollTimer = window.setInterval(() => {
    if (closed) return;
    const latestToken = readApiTokens()?.access_token || "";
    if (latestToken !== activeToken) {
      try {
        ws?.close();
      } catch {
        // ignore
      }
    }
    if (document.visibilityState === "visible") {
      void hydrateAllFromBackend();
    }
  }, 4000);

  const onFocus = () => {
    if (!closed) void hydrateAllFromBackend();
  };
  window.addEventListener("focus", onFocus);

  open();
  return () => {
    closed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    if (pollTimer) window.clearInterval(pollTimer);
    window.removeEventListener("focus", onFocus);
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
