"use client";

import {
  API_ORIGIN,
  readApiTokens,
  secondApi,
} from "@/lib/apiClient";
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
  emitStoreSync,
  writeBalance,
  writeLedger,
  writeListings,
  writeOrders,
  writeRemoteCatalog,
  writeSavedIds,
  writeThreads,
} from "@/lib/appStore";

export function resolveBackendImage(url: string | undefined | null): string {
  if (!url) return "/images/camera-dark.jpg";
  if (url.startsWith("/uploads/")) return `${API_ORIGIN}${url}`;
  return url;
}

const VALID_CATEGORIES = new Set<ListingCategory>([
  "Elektronik",
  "Fashion",
  "Furnitur",
  "Hobi",
  "Otomotif",
  "Olahraga",
  "Koleksi",
]);

function normalizeCategory(raw: unknown): ListingCategory {
  const str = String(raw || "Elektronik") as ListingCategory;
  return VALID_CATEGORIES.has(str) ? str : "Elektronik";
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
    rawStage === "PAID_IN_ESCROW" ||
    rawStage === "SHIPPED" ||
    rawStage === "DELIVERED" ||
    rawStage === "COMPLETED" ||
    rawStage === "DISPUTED"
      ? rawStage
      : "PAID_IN_ESCROW";
  const rawEscrow = String(row.escrowStatus || "HELD");
  const escrowStatus: "HELD" | "FROZEN" | "RELEASED" =
    rawEscrow === "FROZEN" || rawEscrow === "RELEASED" ? rawEscrow : "HELD";
  const fm = String(row.fulfillmentMethod || row.fulfillment_method || "delivery").toLowerCase();
  return {
    id: String(row.id || ""),
    code: String(row.code || ""),
    role: row.role === "seller" ? "seller" : "buyer",
    buyerUsername: row.buyerUsername ? String(row.buyerUsername) : undefined,
    sellerUsername: row.sellerUsername ? String(row.sellerUsername) : undefined,
    buyerName: row.buyerName ? String(row.buyerName) : undefined,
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
    updatedAt: row.updated_at
      ? `${rawStage} · ${new Date(String(row.updated_at)).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`
      : rawStage,
    autoCompleteHint:
      rawStage === "WAITING_PAYMENT"
        ? "Menunggu konfirmasi pembayaran gateway"
        : rawStage === "COMPLETED"
        ? "Escrow telah dilepas ke dompet penjual"
        : "Tersinkronisasi langsung dengan database MySQL SECOND",
  };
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
  return {
    id: String(row.id || ""),
    buyerName: String(row.buyerName || "Pembeli"),
    buyerCity: String(row.buyerCity || "Jakarta"),
    listingTitle: String(row.listingTitle || ""),
    listingPrice: Number(row.listingPrice || 0),
    netPrice: Number(row.netPrice || 0),
    listingImage: resolveBackendImage(String(row.listingImage || "")),
    unread: Boolean(row.unread),
    offerAmount: Number(row.offerAmount || 0),
    offerState,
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
    rawType === "ESCROW_RELEASE" ||
    rawType === "ESCROW_HOLD" ||
    rawType === "PLATFORM_FEE" ||
    rawType === "LISTING_FEE" ||
    rawType === "PAYOUT"
      ? rawType
      : "ESCROW_HOLD";
  const rawStatus = String(row.status || "SETTLED");
  const status: LedgerEntry["status"] =
    rawStatus === "HELD" || rawStatus === "PROCESSING" ? rawStatus : "SETTLED";
  return {
    id: String(row.id || ""),
    date: String(row.date || "Hari ini"),
    title: String(row.title || "Mutasi Dompet"),
    orderCode: String(row.orderCode || "-"),
    type,
    amount: Number(row.amount || 0),
    status,
  };
}

export async function hydratePublicCatalogFromBackend(): Promise<MarketplaceListing[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await secondApi.listCatalog({ page_size: 100 });
    if (res.success && Array.isArray(res.data)) {
      const mapped = res.data.map(mapBackendListingToMarketplace);
      writeRemoteCatalog(mapped);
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
            verified_kyc: Boolean(u.verified_kyc),
          })
        );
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
      if (convRes.value.data.length > 0) {
        writeThreads(convRes.value.data.map(mapBackendConversation));
      }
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
}): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    let photoUrl = input.photo;
    if (photoUrl.startsWith("data:")) {
      const blob = await dataUrlToBlob(photoUrl);
      const uploaded = await secondApi.uploadImage(blob, "listings");
      photoUrl = uploaded.data.url;
    }
    await secondApi.createListing({
      title: input.title,
      category: input.category,
      condition: input.condition,
      price: input.price,
      net_price: input.netPrice,
      negotiable: input.negotiable,
      city: input.city,
      photos: [photoUrl],
    });
    await hydrateAllFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Publish listing sync notice:", err);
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
}): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    await secondApi.startConversation(input.listingId, input.message, input.offerAmount);
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Nego sync notice:", err);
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

export async function syncCheckoutToBackend(input: {
  listingIds: string[];
  fulfillment: FulfillmentMethod;
  courier: CartCourier;
  meetupPlace?: string;
  paymentMethod: CartPaymentMethod;
}): Promise<void> {
  if (!readApiTokens()?.access_token || input.listingIds.length === 0) return;
  try {
    await secondApi.checkout({
      items: input.listingIds.map((listing_id) => ({ listing_id })),
      fulfillment_method: input.fulfillment === "meetup" ? "MEETUP" : "DELIVERY",
      courier_code: input.courier,
      meetup_location: input.meetupPlace,
      payment_method: input.paymentMethod,
    });
    await hydrateAllFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Checkout sync notice:", err);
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

export async function syncPayoutToBackend(amount: number): Promise<void> {
  if (!readApiTokens()?.access_token) return;
  try {
    const banksRes = await secondApi.listBankAccounts();
    const banks = banksRes.data || [];
    const primary = banks.find((b) => b.is_primary) || banks[0];
    if (!primary?.id) return;
    await secondApi.requestPayout({
      bank_account_id: String(primary.id),
      amount,
    });
    await hydrateUserDataFromBackend();
  } catch (err) {
    console.warn("[SECOND DB Sync] Payout sync notice:", err);
  }
}

export function connectBackendRealtimeSync(): () => void {
  if (typeof window === "undefined") return () => {};
  let ws: WebSocket | null = null;
  let closed = false;
  let retryTimer: number | null = null;

  const open = () => {
    if (closed) return;
    const tokens = readApiTokens();
    const wsBase = API_ORIGIN.replace(/^http/i, "ws");
    const url = tokens?.access_token
      ? `${wsBase}/ws/events?audience=user&token=${encodeURIComponent(tokens.access_token)}`
      : `${wsBase}/ws/events?audience=public`;
    try {
      ws = new WebSocket(url);
      ws.onmessage = () => {
        void hydrateAllFromBackend();
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(open, 5000);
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
        retryTimer = window.setTimeout(open, 8000);
      }
    }
  };

  open();
  return () => {
    closed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    try {
      ws?.close();
    } catch {
      // ignore
    }
  };
}
