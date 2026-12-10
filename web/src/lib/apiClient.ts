/**
 * Typed REST JSON client for the shared SECOND® Python FastAPI + MySQL backend.
 * Designed to match backend/app/api/v1/* and { success, data, meta, error } envelope
 * so Web User (Next.js) and future Mobile/Admin clients share one Single Source of Truth.
 */

const CONFIGURED_API_URL =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "")) ||
  "";

export function getApiOrigin(): string {
  if (
    CONFIGURED_API_URL &&
    !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(CONFIGURED_API_URL)
  ) {
    return CONFIGURED_API_URL.replace(/\/api\/v1$/, "");
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      const proto = window.location.protocol === "https:" ? "https:" : "http:";
      return `${proto}//${host}:8000`;
    }
  }
  return (CONFIGURED_API_URL || "http://127.0.0.1:8000/api/v1").replace(
    /\/api\/v1$/,
    ""
  );
}

export function getApiBaseUrl(): string {
  return `${getApiOrigin()}/api/v1`;
}

export const API_BASE_URL =
  CONFIGURED_API_URL || "http://127.0.0.1:8000/api/v1";

export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, "");

export const API_TOKEN_STORAGE_KEY = "second_api_tokens_v1";

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta: Record<string, unknown>;
  error: ApiErrorDetail | null;
}

export interface ApiTokenBundle {
  access_token: string;
  refresh_token: string;
  token_type?: string;
}

export class SecondApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "SecondApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function readApiTokens(): ApiTokenBundle | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(API_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.access_token === "string") {
      return parsed as ApiTokenBundle;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeApiTokens(tokens: ApiTokenBundle | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!tokens) {
      window.localStorage.removeItem(API_TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(API_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
    }
  } catch {
    // ignore storage errors
  }
}

function createIdempotencyKey(prefix = "web"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function rawRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    idempotencyKey?: string;
    retryOn401?: boolean;
  } = {}
): Promise<ApiEnvelope<T>> {
  const {
    method = "GET",
    body,
    auth = false,
    idempotencyKey,
    retryOn401 = true,
  } = options;

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  if (auth) {
    const tokens = readApiTokens();
    if (tokens?.access_token) {
      headers.Authorization = `Bearer ${tokens.access_token}`;
    }
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && auth && retryOn401) {
    const tokens = readApiTokens();
    if (tokens?.refresh_token) {
      try {
        const refreshed = await rawRequest<{
          access_token: string;
          refresh_token: string;
        }>("/auth/refresh", {
          method: "POST",
          body: { refresh_token: tokens.refresh_token },
          auth: false,
          retryOn401: false,
        });
        if (refreshed.success && refreshed.data?.access_token) {
          writeApiTokens({
            access_token: refreshed.data.access_token,
            refresh_token: refreshed.data.refresh_token || tokens.refresh_token,
          });
          return rawRequest<T>(path, { ...options, retryOn401: false });
        }
      } catch {
        writeApiTokens(null);
      }
    }
  }

  const json = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !json || json.success === false) {
    const err = json?.error;
    throw new SecondApiError(
      res.status,
      err?.code || `HTTP_${res.status}`,
      err?.message || `Permintaan gagal (${res.status}).`,
      err?.details
    );
  }
  return json;
}

export const secondApi = {
  // --- Health & Platform Metadata ---
  health: () =>
    rawRequest<{
      status: string;
      service: string;
      database: string;
      database_version: string;
      server_time_utc: string;
    }>("/health"),

  meta: () =>
    rawRequest<{
      fees: {
        transaction_fee: number;
        posting_fee: number;
        delivery_tax_fee: number;
        require_pre_moderation: boolean;
      };
      banned_keywords?: string[];
      condition_grades: string[];
      fulfillment_methods: string[];
      payment_methods: string[];
      categories: Array<{ id: string; slug: string; name: string }>;
      couriers: Array<{
        code: string;
        display_name: string;
        awb_prefix: string;
        flat_fee: number;
        estimated_days: string;
      }>;
    }>("/meta"),

  // --- Auth (User) ---
  register: async (payload: {
    username: string;
    full_name: string;
    password: string;
    city?: string;
    email?: string;
    phone?: string;
  }) => {
    const res = await rawRequest<{
      access_token: string;
      refresh_token: string;
      user: Record<string, unknown>;
    }>("/auth/register", { method: "POST", body: { ...payload, device_label: "Web Browser" } });
    writeApiTokens({
      access_token: res.data.access_token,
      refresh_token: res.data.refresh_token,
    });
    return res;
  },

  login: async (identifier: string, password: string) => {
    const res = await rawRequest<{
      access_token: string;
      refresh_token: string;
      user: Record<string, unknown>;
    }>("/auth/login", {
      method: "POST",
      body: { identifier, password, device_label: "Web Browser" },
    });
    writeApiTokens({
      access_token: res.data.access_token,
      refresh_token: res.data.refresh_token,
    });
    return res;
  },

  logout: async () => {
    const tokens = readApiTokens();
    try {
      await rawRequest("/auth/logout", {
        method: "POST",
        auth: true,
        body: { refresh_token: tokens?.refresh_token ?? null },
      });
    } finally {
      writeApiTokens(null);
    }
  },

  me: () => rawRequest<Record<string, unknown>>("/auth/me", { auth: true }),

  updateProfile: (payload: {
    full_name: string;
    city: string;
    email?: string | null;
    phone?: string | null;
    avatar_url?: string;
  }) =>
    rawRequest<Record<string, unknown>>("/user/me", {
      method: "PATCH",
      auth: true,
      body: payload,
    }),

  // --- Public Catalog ---
  listCatalog: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return rawRequest<Array<Record<string, unknown>>>(`/public/listings${suffix}`);
  },

  getListing: (listingId: string) =>
    rawRequest<Record<string, unknown>>(`/public/listings/${encodeURIComponent(listingId)}`),

  // --- User Listings & Wishlist ---
  myListings: () => rawRequest<Array<Record<string, unknown>>>("/user/listings", { auth: true }),

  createListing: (payload: {
    title: string;
    category: string;
    condition?: string;
    price: number;
    net_price?: number;
    negotiable?: boolean;
    city?: string;
    summary?: string;
    condition_notes?: string;
    photos: Array<string | { url: string }>;
  }) => rawRequest<Record<string, unknown>>("/user/listings", { method: "POST", auth: true, body: payload }),

  activateListingDev: (listingId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/listings/${encodeURIComponent(listingId)}/activate-dev`,
      { method: "POST", auth: true }
    ),

  markListingSold: (listingId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/listings/${encodeURIComponent(listingId)}/sold`,
      { method: "POST", auth: true }
    ),

  toggleSaved: (listingId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/saved/${encodeURIComponent(listingId)}/toggle`,
      { method: "POST", auth: true }
    ),

  listSaved: () => rawRequest<Array<Record<string, unknown>>>("/user/saved", { auth: true }),

  listBankAccounts: () =>
    rawRequest<Array<Record<string, unknown>>>("/user/bank-accounts", { auth: true }),

  getSellerPermission: () =>
    rawRequest<Record<string, unknown>>("/user/seller-permission", { auth: true }),

  requestSellerPermission: (payload: {
    store_name?: string;
    reason?: string;
    city?: string;
  }) =>
    rawRequest<Record<string, unknown>>("/user/seller-permission", {
      method: "POST",
      auth: true,
      body: payload,
    }),

  uploadImage: async (
    file: File | Blob,
    purpose: "listings" | "kyc" | "disputes" | "avatars" = "listings"
  ): Promise<ApiEnvelope<{ url: string; absolute_url?: string }>> => {
    const tokens = readApiTokens();
    const form = new FormData();
    form.append("file", file, file instanceof File ? file.name : "photo.jpg");
    const headers: Record<string, string> = {};
    if (tokens?.access_token) {
      headers.Authorization = `Bearer ${tokens.access_token}`;
    }
    const res = await fetch(`${getApiBaseUrl()}/user/uploads/image?purpose=${purpose}`, {
      method: "POST",
      headers,
      body: form,
    });
    const json = (await res.json().catch(() => null)) as ApiEnvelope<{
      url: string;
      absolute_url?: string;
    }> | null;
    if (!res.ok || !json || json.success === false) {
      throw new SecondApiError(
        res.status,
        json?.error?.code || `HTTP_${res.status}`,
        json?.error?.message || "Gagal mengunggah foto ke server."
      );
    }
    return json;
  },

  // --- Cart (Auth-Only — Guest gets 401) ---
  getCart: () => rawRequest<{ items: Array<Record<string, unknown>> }>("/user/cart", { auth: true }),

  addToCart: (listing_id: string, note = "") =>
    rawRequest<Record<string, unknown>>("/user/cart", {
      method: "POST",
      auth: true,
      body: { listing_id, selected: true, note },
    }),

  updateCartItem: (listingId: string, patch: { selected?: boolean; note?: string }) =>
    rawRequest<Record<string, unknown>>(`/user/cart/${encodeURIComponent(listingId)}`, {
      method: "PATCH",
      auth: true,
      body: patch,
    }),

  removeFromCart: (listingId: string) =>
    rawRequest<Record<string, unknown>>(`/user/cart/${encodeURIComponent(listingId)}`, {
      method: "DELETE",
      auth: true,
    }),

  // --- Checkout & Buyer/Seller Delivery Journey ---
  checkout: (payload: {
    items?: Array<{ listing_id: string; offer_id?: string; note?: string }>;
    fulfillment_method: "DELIVERY" | "MEETUP";
    courier_code?: string;
    meetup_location?: string;
    payment_method: "qris" | "va" | "saldo";
  }) =>
    rawRequest<Record<string, unknown>>("/user/checkout", {
      method: "POST",
      auth: true,
      idempotencyKey: createIdempotencyKey("chk"),
      body: payload,
    }),

  listOrders: (role?: "buyer" | "seller") =>
    rawRequest<Array<Record<string, unknown>>>(
      role ? `/user/orders?role=${role}` : "/user/orders",
      { auth: true }
    ),

  orderTimeline: (orderId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/orders/${encodeURIComponent(orderId)}/timeline`,
      { auth: true }
    ),

  shipOrderAsSeller: (orderId: string, body: { courier_code?: string; tracking_number?: string; note?: string } = {}) =>
    rawRequest<Record<string, unknown>>(
      `/user/orders/${encodeURIComponent(orderId)}/ship`,
      { method: "POST", auth: true, body }
    ),

  deliverOrderAsSeller: (orderId: string, note = "Paket tiba di alamat tujuan.") =>
    rawRequest<Record<string, unknown>>(
      `/user/orders/${encodeURIComponent(orderId)}/deliver`,
      { method: "POST", auth: true, body: { note } }
    ),

  confirmOrderAsBuyer: (orderId: string, note = "Barang diterima sesuai deskripsi.") =>
    rawRequest<Record<string, unknown>>(
      `/user/orders/${encodeURIComponent(orderId)}/confirm`,
      { method: "POST", auth: true, body: { note } }
    ),

  payOrderDev: (orderId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/orders/${encodeURIComponent(orderId)}/pay-dev`,
      { method: "POST", auth: true }
    ),

  // --- Chat & Negotiations ---
  listConversations: () =>
    rawRequest<Array<Record<string, unknown>>>("/user/conversations", { auth: true }),

  getConversation: (conversationId: string) =>
    rawRequest<Record<string, unknown>>(
      `/user/conversations/${encodeURIComponent(conversationId)}`,
      { auth: true }
    ),

  startConversation: (listing_id: string, message: string, offer_amount?: number) =>
    rawRequest<Record<string, unknown>>("/user/conversations", {
      method: "POST",
      auth: true,
      body: { listing_id, message, offer_amount },
    }),

  postMessage: (
    conversationId: string,
    body: string,
    offer_amount?: number,
    is_net_price = false
  ) =>
    rawRequest<Record<string, unknown>>(
      `/user/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        auth: true,
        body: { body, offer_amount, is_net_price },
      }
    ),

  offerAction: (
    offerId: string,
    action: "ACCEPT" | "REJECT" | "COUNTER",
    counter_amount?: number,
    message?: string,
    agreed_amount?: number
  ) =>
    rawRequest<Record<string, unknown>>(
      `/user/offers/${encodeURIComponent(offerId)}/action`,
      {
        method: "POST",
        auth: true,
        body: { action, counter_amount, message, agreed_amount },
      }
    ),

  // --- Wallet, Top Up & Payouts ---
  wallet: () => rawRequest<Record<string, unknown>>("/user/wallet", { auth: true }),

  topupWallet: (payload: { amount: number; method?: string; note?: string }) =>
    rawRequest<Record<string, unknown>>("/user/wallet/topup", {
      method: "POST",
      auth: true,
      body: payload,
    }),

  requestPayout: (payload: {
    bank_account_id?: string;
    bank_name?: string;
    account_number?: string;
    account_holder_name?: string;
    amount: number;
  }) =>
    rawRequest<Record<string, unknown>>("/user/payouts", {
      method: "POST",
      auth: true,
      idempotencyKey: createIdempotencyKey("po"),
      body: payload,
    }),
};
