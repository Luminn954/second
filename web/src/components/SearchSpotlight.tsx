"use client";

import Image from "next/image";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Heart,
  MessageSquare,
  Package,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Wallet,
  X,
} from "lucide-react";
import { MarketplaceListing, formatRupiah } from "@/data/marketplace";
import {
  DashboardOrder,
  LedgerEntry,
  NegotiationThread,
  SellerListingItem,
  getChatCounterparty,
} from "@/data/dashboard";

export type SearchScope =
  | "semua"
  | "katalog"
  | "favorit"
  | "transaksi"
  | "toko"
  | "dompet";

type SortMode = "relevan" | "termurah" | "termahal";

interface SearchSpotlightProps {
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  allCatalog: MarketplaceListing[];
  savedIds: string[];
  orders: DashboardOrder[];
  threads: NegotiationThread[];
  listings: SellerListingItem[];
  ledger: LedgerEntry[];
  cartCount: number;
  balance: number;
  initialQuery?: string;
  onOpenProduct: (item: MarketplaceListing) => void;
  onToggleSave: (id: string, e: React.MouseEvent) => void;
  onAddToCart: (item: MarketplaceListing, e: React.MouseEvent) => void;
  onOpenThread: (threadId: string) => void;
  onJumpOrder: (orderId: string) => void;
  onJumpListing: (listingId: string) => void;
  onJumpLedger: (ledgerId: string) => void;
  onApplyToBeranda: (query: string) => void;
  onQuickSell: () => void;
  onQuickCart: () => void;
  onQuickWithdraw: () => void;
  onQuickFavorit: () => void;
}

interface ParsedQuery {
  textTokens: string[];
  cleanText: string;
  maxPrice: number | null;
  minPrice: number | null;
}

const POPULAR_CHIPS = [
  "Kamera",
  "Keyboard",
  "J&T",
  "< 3jt",
  "SiCepat",
  "BCA",
];

const RECENT_STORAGE_KEY = "bekas_recent_searches";

function parseAmount(rawNum: string, unit?: string): number | null {
  const cleaned = rawNum.replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (unit || "").toLowerCase();
  if (u === "jt" || u === "juta") return Math.round(n * 1_000_000);
  if (u === "rb" || u === "ribu" || u === "k") return Math.round(n * 1_000);
  return Math.round(n);
}

export function parseSmartQuery(raw: string): ParsedQuery {
  let working = raw.trim();
  let maxPrice: number | null = null;
  let minPrice: number | null = null;

  const maxRegex =
    /(?:<=?|dibawah|di\s+bawah|maks(?:imal)?|max|under)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/gi;
  working = working.replace(maxRegex, (_, num: string, unit?: string) => {
    const val = parseAmount(num, unit);
    if (val !== null) maxPrice = val;
    return " ";
  });

  const minRegex =
    /(?:>=?|diatas|di\s+atas|min(?:imal)?|over)\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/gi;
  working = working.replace(minRegex, (_, num: string, unit?: string) => {
    const val = parseAmount(num, unit);
    if (val !== null) minPrice = val;
    return " ";
  });

  const cleanText = working.replace(/\s+/g, " ").trim();
  const textTokens = cleanText
    ? cleanText
        .toLowerCase()
        .split(" ")
        .filter((t) => t.length > 0)
    : [];

  return { textTokens, cleanText, maxPrice, minPrice };
}

const SYNONYM_MAP: Record<string, string[]> = {
  kamera: ["camera", "fujifilm", "rangefinder", "lensa", "shutter"],
  camera: ["kamera", "fujifilm", "rangefinder", "lensa"],
  jam: ["watch", "chronograph", "safir"],
  watch: ["jam", "chronograph"],
  audio: ["turntable", "speaker", "headphone", "vinyl", "hi-fi"],
  headphone: ["audio", "studio"],
  jaket: ["leather", "calfskin", "fashion"],
  kursi: ["lounge", "chair", "walnut", "bouclé", "furnitur"],
  meja: ["desk", "furnitur", "walnut"],
  keyboard: ["65%", "switch", "aluminum"],
  handheld: ["retro", "keyboard", "gaming"],
  sepatu: ["fashion", "leather"],
  tas: ["tote", "fashion"],
};

export function matchesTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const lower = haystack.toLowerCase();
  return tokens.every((tok) => {
    if (lower.includes(tok)) return true;
    const alts = SYNONYM_MAP[tok];
    return alts ? alts.some((alt) => lower.includes(alt)) : false;
  });
}

function matchesPrice(
  price: number,
  minPrice: number | null,
  maxPrice: number | null
): boolean {
  const abs = Math.abs(price);
  if (maxPrice !== null && abs > maxPrice) return false;
  if (minPrice !== null && abs < minPrice) return false;
  return true;
}

function HighlightText({
  text,
  tokens,
  isDark,
}: {
  text: string;
  tokens: string[];
  isDark: boolean;
}) {
  if (!tokens.length) return <>{text}</>;
  const escaped = tokens
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return <>{text}</>;

  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) => {
        const hit = escaped.some(
          (e) => new RegExp(`^${e}$`, "i").test(part)
        );
        if (!hit) return <React.Fragment key={idx}>{part}</React.Fragment>;
        return (
          <mark
            key={idx}
            className={`rounded px-0.5 font-medium ${
              isDark
                ? "bg-[#d9432b]/30 text-white"
                : "bg-[#d9432b]/18 text-[#111214]"
            }`}
          >
            {part}
          </mark>
        );
      })}
    </>
  );
}

type FlatAction = {
  id: string;
  run: () => void;
};

export default function SearchSpotlight({
  open,
  onClose,
  isDark,
  allCatalog,
  savedIds,
  orders,
  threads,
  listings,
  ledger,
  cartCount,
  balance,
  initialQuery = "",
  onOpenProduct,
  onToggleSave,
  onAddToCart,
  onOpenThread,
  onJumpOrder,
  onJumpListing,
  onJumpLedger,
  onApplyToBeranda,
  onQuickSell,
  onQuickCart,
  onQuickWithdraw,
  onQuickFavorit,
}: SearchSpotlightProps) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<SearchScope>("semua");
  const [sortMode, setSortMode] = useState<SortMode>("relevan");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Load persisted recent searches
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecent(parsed.slice(0, 5));
      }
    } catch {
      // ignore
    }
  }, []);

  // Reset focus & sync initial query when opening
  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    setScope("semua");
    setSortMode("relevan");
    setQuery(initialQuery);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, initialQuery]);

  const saveRecent = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecent((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const parsed = useMemo(() => parseSmartQuery(query), [query]);
  const hasQuery = query.trim().length > 0;
  const isBrowsingScope = scope !== "semua";
  const showResults = hasQuery || isBrowsingScope;

  // Multi-scope matches
  const matchedCatalog = useMemo(() => {
    const list = allCatalog.filter((it) => {
      const hay = `${it.title} ${it.category} ${it.city} ${it.seller} ${it.condition} ${it.summary} ${it.tag}`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(it.price, parsed.minPrice, parsed.maxPrice)
      );
    });
    if (sortMode === "termurah") return [...list].sort((a, b) => a.price - b.price);
    if (sortMode === "termahal") return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [allCatalog, parsed, sortMode]);

  const matchedFavorit = useMemo(() => {
    const favs = allCatalog.filter((it) => savedIds.includes(it.id));
    const list = favs.filter((it) => {
      const hay = `${it.title} ${it.category} ${it.city} ${it.seller} ${it.condition}`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(it.price, parsed.minPrice, parsed.maxPrice)
      );
    });
    if (sortMode === "termurah") return [...list].sort((a, b) => a.price - b.price);
    if (sortMode === "termahal") return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [allCatalog, savedIds, parsed, sortMode]);

  const matchedThreads = useMemo(() => {
    return threads.filter((t) => {
      const msgs = t.messages.map((m) => m.text).join(" ");
      const stateWord =
        t.offerState === "ACCEPTED"
          ? "deal diterima"
          : t.offerState === "PENDING"
          ? "menunggu nego tawaran"
          : "ditolak";
      const cp = getChatCounterparty(t);
      const hay = `${cp.name} ${t.buyerName} ${t.sellerName || ""} ${t.listingTitle} ${stateWord} ${msgs}`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(t.offerAmount, parsed.minPrice, parsed.maxPrice)
      );
    });
  }, [threads, parsed]);

  const matchedOrders = useMemo(() => {
    return orders.filter((o) => {
      const stageWord =
        o.stage === "WAITING_PAYMENT"
          ? "menunggu pembayaran"
          : o.stage === "PAID" || o.stage === "PAID_IN_ESCROW"
          ? "dibayar"
          : o.stage === "SHIPPED"
          ? "dikirim resi perjalanan"
          : o.stage === "DELIVERED"
          ? "tiba terima"
          : "selesai";
      const hay = `${o.code} ${o.itemTitle} ${o.counterparty} ${o.courier} ${o.awb} ${o.city} ${stageWord}`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(o.amount, parsed.minPrice, parsed.maxPrice)
      );
    });
  }, [orders, parsed]);

  const matchedListings = useMemo(() => {
    return listings.filter((l) => {
      const statusWord =
        l.status === "ACTIVE"
          ? "aktif"
          : l.status === "PENDING_REVIEW"
          ? "ditinjau"
          : l.status === "RESERVED"
          ? "dipesan"
          : "terjual";
      const hay = `${l.title} ${l.category} ${l.condition} ${l.city} ${statusWord} toko`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(l.price, parsed.minPrice, parsed.maxPrice)
      );
    });
  }, [listings, parsed]);

  const matchedLedger = useMemo(() => {
    return ledger.filter((r) => {
      const dirWord = r.amount > 0 ? "masuk saldo penjualan" : "keluar tarik pembayaran";
      const hay = `${r.title} ${r.orderCode} ${r.date} ${dirWord} dompet mutasi`;
      return (
        matchesTokens(hay, parsed.textTokens) &&
        matchesPrice(r.amount, parsed.minPrice, parsed.maxPrice)
      );
    });
  }, [ledger, parsed]);

  // Visible slices based on active scope
  const visibleCatalog =
    scope === "semua" ? matchedCatalog.slice(0, 5) : scope === "katalog" ? matchedCatalog : [];
  const visibleFavorit = scope === "favorit" ? matchedFavorit : [];
  const visibleThreads =
    scope === "semua"
      ? matchedThreads.slice(0, 3)
      : scope === "transaksi"
      ? matchedThreads
      : [];
  const visibleOrders =
    scope === "semua"
      ? matchedOrders.slice(0, 3)
      : scope === "transaksi"
      ? matchedOrders
      : [];
  const visibleListings =
    scope === "semua" ? matchedListings.slice(0, 3) : scope === "toko" ? matchedListings : [];
  const visibleLedger =
    scope === "semua" ? matchedLedger.slice(0, 3) : scope === "dompet" ? matchedLedger : [];

  const totalMatches =
    matchedCatalog.length +
    matchedThreads.length +
    matchedOrders.length +
    matchedListings.length +
    matchedLedger.length;

  const visibleCount =
    visibleCatalog.length +
    visibleFavorit.length +
    visibleThreads.length +
    visibleOrders.length +
    visibleListings.length +
    visibleLedger.length;

  // Build ordered navigable items for keyboard Up/Down/Enter
  const flatActions = useMemo<FlatAction[]>(() => {
    if (!showResults) {
      return [
        {
          id: "qa-sell",
          run: () => {
            onClose();
            onQuickSell();
          },
        },
        {
          id: "qa-cart",
          run: () => {
            onClose();
            onQuickCart();
          },
        },
        {
          id: "qa-wd",
          run: () => {
            onClose();
            onQuickWithdraw();
          },
        },
        {
          id: "qa-fav",
          run: () => {
            onClose();
            onQuickFavorit();
          },
        },
      ];
    }

    const list: FlatAction[] = [];
    visibleCatalog.forEach((item) =>
      list.push({
        id: `cat-${item.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onOpenProduct(item);
        },
      })
    );
    visibleFavorit.forEach((item) =>
      list.push({
        id: `fav-${item.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onOpenProduct(item);
        },
      })
    );
    visibleThreads.forEach((t) =>
      list.push({
        id: `th-${t.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onOpenThread(t.id);
        },
      })
    );
    visibleOrders.forEach((o) =>
      list.push({
        id: `ord-${o.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onJumpOrder(o.id);
        },
      })
    );
    visibleListings.forEach((l) =>
      list.push({
        id: `lst-${l.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onJumpListing(l.id);
        },
      })
    );
    visibleLedger.forEach((r) =>
      list.push({
        id: `lg-${r.id}`,
        run: () => {
          saveRecent(query);
          onClose();
          onJumpLedger(r.id);
        },
      })
    );
    return list;
  }, [
    showResults,
    visibleCatalog,
    visibleFavorit,
    visibleThreads,
    visibleOrders,
    visibleListings,
    visibleLedger,
    query,
    onClose,
    onQuickSell,
    onQuickCart,
    onQuickWithdraw,
    onQuickFavorit,
    onOpenProduct,
    onOpenThread,
    onJumpOrder,
    onJumpListing,
    onJumpLedger,
  ]);

  // Keep activeIndex in bounds
  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope, sortMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) =>
          flatActions.length ? (i + 1) % flatActions.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          flatActions.length ? (i - 1 + flatActions.length) % flatActions.length : 0
        );
      } else if (e.key === "Enter" && flatActions[activeIndex]) {
        e.preventDefault();
        flatActions[activeIndex].run();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, flatActions, activeIndex]);

  // Keep highlighted row scrolled into view
  useEffect(() => {
    const activeId = flatActions[activeIndex]?.id;
    if (!activeId || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(
      `[data-sr-id="${activeId}"]`
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, flatActions]);

  if (!open) return null;

  const hairline = isDark ? "border-white/[0.1]" : "border-black/[0.1]";
  const subtleBg = isDark ? "bg-white/[0.04]" : "bg-black/[0.035]";
  const muted = isDark ? "text-white/50" : "text-[#111214]/50";
  const panelBg = isDark
    ? "bg-[#171a20] text-[#f3f4f6] border-white/[0.12]"
    : "bg-[#f3f1ed] text-[#111214] border-black/[0.12]";
  const activeRowBg = isDark ? "bg-white/[0.07]" : "bg-black/[0.055]";

  const scopes: { id: SearchScope; label: string; count: number }[] = [
    { id: "semua", label: "Semua", count: totalMatches },
    { id: "katalog", label: "Katalog", count: matchedCatalog.length },
    { id: "favorit", label: "Favorit", count: matchedFavorit.length },
    {
      id: "transaksi",
      label: "Transaksi",
      count: matchedOrders.length + matchedThreads.length,
    },
    { id: "toko", label: "Toko", count: matchedListings.length },
    { id: "dompet", label: "Dompet", count: matchedLedger.length },
  ];

  const activeItemId = flatActions[activeIndex]?.id;
  const idxOf = (id: string) => flatActions.findIndex((a) => a.id === id);

  const stageLabel = (stage: DashboardOrder["stage"]) => {
    if (stage === "WAITING_PAYMENT") return "Menunggu pembayaran";
    if (stage === "PAID" || stage === "PAID_IN_ESCROW") return "Dibayar";
    if (stage === "SHIPPED") return "Dikirim";
    if (stage === "DELIVERED") return "Tiba";
    if (stage === "DISPUTED") return "Komplain";
    return "Selesai";
  };

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat dashboard"
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-start justify-center px-4 pt-[7vh] sm:pt-[9vh] animate-[backdropFade_0.18s_ease-out]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[680px] rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[78vh] animate-[viewEnter_0.22s_cubic-bezier(0.22,1,0.36,1)] ${panelBg}`}
      >
        {/* Top Search Input Row */}
        <div className={`px-5 h-[62px] border-b flex items-center gap-3 shrink-0 ${hairline}`}>
          <Search className="w-4 h-4 opacity-50 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari barang, kota, resi, chat nego, atau ketik < 3jt..."
            className="w-full bg-transparent text-[15px] placeholder:opacity-45 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Hapus pencarian"
              className="w-7 h-7 rounded-full flex items-center justify-center opacity-55 hover:opacity-100 hover:bg-current/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`px-2 py-1 rounded-lg border text-[10px] font-medium tracking-[0.04em] cursor-pointer shrink-0 ${hairline} ${muted} hover:text-current`}
          >
            ESC
          </button>
        </div>

        {/* Scope Filter Pills + Sort Controls */}
        <div className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 shrink-0 ${hairline}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            {scopes.map((s) => {
              const active = scope === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScope(s.id)}
                  className={`px-3 h-7 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? isDark
                        ? "bg-white text-[#111214]"
                        : "bg-[#111214] text-white"
                      : `${subtleBg} ${muted} hover:text-current`
                  }`}
                >
                  <span>{s.label}</span>
                  {(hasQuery || s.id !== "semua") && (
                    <span
                      className={`text-[10px] tabular-nums ${
                        active ? "opacity-70" : "opacity-60"
                      }`}
                    >
                      {s.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {showResults &&
            (scope === "semua" || scope === "katalog" || scope === "favorit") && (
              <div className="inline-flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3 opacity-45 mr-0.5" />
                {(
                  [
                    { id: "relevan", label: "Relevan" },
                    { id: "termurah", label: "Termurah" },
                    { id: "termahal", label: "Termahal" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortMode(opt.id)}
                    className={`px-2.5 h-6 rounded-full text-[11px] transition-colors cursor-pointer ${
                      sortMode === opt.id
                        ? "bg-[#d9432b] text-white font-medium"
                        : `${muted} hover:text-current`
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
        </div>

        {/* Parsed Smart Price Filter Banner (if user typed e.g. "< 3jt" or "dibawah 5jt") */}
        {(parsed.maxPrice !== null || parsed.minPrice !== null) && (
          <div className={`px-5 py-2 border-b text-[11.5px] flex items-center justify-between gap-2 shrink-0 ${hairline} ${subtleBg}`}>
            <span className="inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#d9432b]" />
              <span className={muted}>Filter harga aktif:</span>
              <strong className="font-medium tabular-nums">
                {parsed.minPrice !== null ? `≥ ${formatRupiah(parsed.minPrice)}` : ""}
                {parsed.minPrice !== null && parsed.maxPrice !== null ? " – " : ""}
                {parsed.maxPrice !== null ? `≤ ${formatRupiah(parsed.maxPrice)}` : ""}
              </strong>
            </span>
            {parsed.cleanText && (
              <span className={`text-[11px] ${muted}`}>
                Kata kunci: &ldquo;{parsed.cleanText}&rdquo;
              </span>
            )}
          </div>
        )}

        {/* Scrollable Body */}
        <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {!showResults ? (
            <div className="px-2 space-y-6 py-1">
              {/* Recent Searches */}
              {recent.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Terakhir dicari
                    </span>
                    <button
                      type="button"
                      onClick={clearRecent}
                      className={`text-[11px] hover:text-current cursor-pointer ${muted}`}
                    >
                      Hapus
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className={`px-3 h-8 rounded-full border text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${hairline} ${subtleBg} hover:border-current/35`}
                      >
                        <Clock className="w-3 h-3 opacity-50" />
                        <span>{term}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Popular / Smart Query Chips */}
              <div>
                <span className={`block text-[11px] font-medium uppercase tracking-[0.08em] mb-2.5 ${muted}`}>
                  Cari cepat
                </span>
                <div className="flex flex-wrap gap-2">
                  {POPULAR_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setQuery(chip)}
                      className={`px-3.5 h-8 rounded-full border text-[12px] transition-colors cursor-pointer ${hairline} ${subtleBg} hover:border-[#d9432b]/60 hover:text-[#d9432b]`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Actions */}
              <div>
                <span className={`block text-[11px] font-medium uppercase tracking-[0.08em] mb-2 ${muted}`}>
                  Aksi cepat
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      id: "qa-sell",
                      icon: Plus,
                      title: "Jual Barang Baru",
                      sub: "Pasang iklan kurasi di Toko",
                    },
                    {
                      id: "qa-cart",
                      icon: ShoppingBag,
                      title: `Buka Keranjang${cartCount > 0 ? ` (${cartCount})` : ""}`,
                      sub: "Bayar lewat checkout SECOND",
                    },
                    {
                      id: "qa-wd",
                      icon: Wallet,
                      title: "Tarik Saldo Dompet",
                      sub: `Tersedia ${formatRupiah(balance)}`,
                    },
                    {
                      id: "qa-fav",
                      icon: Heart,
                      title: `Lihat Favorit (${savedIds.length})`,
                      sub: "Pantau & nego barang incaran",
                    },
                  ].map((qa) => {
                    const Icon = qa.icon;
                    const isAct = activeItemId === qa.id;
                    const idx = idxOf(qa.id);
                    return (
                      <button
                        key={qa.id}
                        type="button"
                        data-sr-id={qa.id}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-3 rounded-2xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${hairline} ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${subtleBg}`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-medium truncate">
                            {qa.title}
                          </div>
                          <div className={`text-[11.5px] truncate ${muted}`}>
                            {qa.sub}
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : visibleCount === 0 ? (
            <div className="py-14 px-6 text-center space-y-4">
              <p className="text-[15px] font-medium">
                Nggak ada hasil untuk &ldquo;{query.trim() || scope}&rdquo;
              </p>
              <p className={`text-[12.5px] ${muted}`}>
                Coba kata kunci lain seperti nama barang, kota, kurir, kode pesanan, atau budget (contoh: &lt; 3jt).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setScope("semua");
                    inputRef.current?.focus();
                  }}
                  className={`px-4 h-8 rounded-full border text-[12px] font-medium cursor-pointer ${hairline} hover:border-current/40`}
                >
                  Reset pencarian
                </button>
                {scope !== "semua" && totalMatches > 0 && (
                  <button
                    type="button"
                    onClick={() => setScope("semua")}
                    className="px-4 h-8 rounded-full bg-[#d9432b] text-white text-[12px] font-medium cursor-pointer"
                  >
                    Lihat {totalMatches} hasil di Semua
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* 1. KATALOG KURASI */}
              {visibleCatalog.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1 flex items-center justify-between">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Katalog Kurasi ({matchedCatalog.length})
                    </span>
                    {hasQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          saveRecent(query);
                          onApplyToBeranda(query.trim());
                          onClose();
                        }}
                        className="text-[11.5px] text-[#d9432b] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Filter di Beranda</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {visibleCatalog.map((item) => {
                    const rowId = `cat-${item.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    const saved = savedIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-black/20">
                          <Image
                            src={item.image}
                            alt={item.title}
                            fill
                            sizes="48px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13.5px] font-medium truncate">
                              <HighlightText
                                text={item.title}
                                tokens={parsed.textTokens}
                                isDark={isDark}
                              />
                            </span>
                            {saved && (
                              <Heart
                                className="w-3 h-3 text-[#d9432b] shrink-0"
                                fill="currentColor"
                              />
                            )}
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            {item.category} · {item.city} · {item.condition}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[13.5px] font-semibold tabular-nums">
                            {formatRupiah(item.price)}
                          </div>
                          <div className={`text-[10.5px] tabular-nums ${muted}`}>
                            Nego ~{formatRupiah(item.minOffer)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={saved ? "Hapus favorit" : "Simpan favorit"}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSave(item.id, e);
                            }}
                            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                              saved
                                ? "bg-[#d9432b] border-[#d9432b] text-white"
                                : `${hairline} opacity-65 hover:opacity-100`
                            }`}
                          >
                            <Heart
                              className="w-3.5 h-3.5"
                              fill={saved ? "currentColor" : "none"}
                            />
                          </button>
                          <button
                            type="button"
                            aria-label="Tambah ke keranjang"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddToCart(item, e);
                            }}
                            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${hairline} opacity-65 hover:opacity-100 hover:border-[#d9432b] hover:text-[#d9432b]`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {scope === "semua" && matchedCatalog.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setScope("katalog")}
                      className={`w-full py-2 text-[12px] rounded-xl hover:bg-current/[0.04] cursor-pointer ${muted}`}
                    >
                      Lihat semua {matchedCatalog.length} barang di Katalog →
                    </button>
                  )}
                </section>
              )}

              {/* 2. FAVORIT (when Favorit scope selected) */}
              {visibleFavorit.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1 flex items-center justify-between">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Favorit ({matchedFavorit.length})
                    </span>
                  </div>
                  {visibleFavorit.map((item) => {
                    const rowId = `fav-${item.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    return (
                      <div
                        key={item.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-black/20">
                          <Image
                            src={item.image}
                            alt={item.title}
                            fill
                            sizes="48px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium truncate">
                            <HighlightText
                              text={item.title}
                              tokens={parsed.textTokens}
                              isDark={isDark}
                            />
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            {item.condition} · {item.city}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[13.5px] font-semibold tabular-nums">
                            {formatRupiah(item.price)}
                          </div>
                          <div className="text-[10.5px] text-emerald-400 tabular-nums">
                            Hemat ~{formatRupiah(item.price - item.minOffer)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* 3. NEGOSIASI & CHAT */}
              {visibleThreads.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Chat &amp; Negosiasi ({matchedThreads.length})
                    </span>
                  </div>
                  {visibleThreads.map((t) => {
                    const rowId = `th-${t.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    return (
                      <div
                        key={t.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-black/20">
                          <Image
                            src={t.listingImage}
                            alt={t.listingTitle}
                            fill
                            sizes="44px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <MessageSquare className="w-3.5 h-3.5 opacity-50 shrink-0" />
                            <span className="text-[13.5px] font-medium truncate">
                              <HighlightText
                                text={getChatCounterparty(t).name}
                                tokens={parsed.textTokens}
                                isDark={isDark}
                              />
                            </span>
                            {t.unread && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#00a884]" />
                            )}
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            <HighlightText
                              text={t.listingTitle}
                              tokens={parsed.textTokens}
                              isDark={isDark}
                            />
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[13px] font-semibold tabular-nums">
                            {formatRupiah(t.offerAmount)}
                          </div>
                          <div
                            className={`text-[10.5px] uppercase font-medium ${
                              t.offerState === "ACCEPTED"
                                ? "text-emerald-400"
                                : t.offerState === "PENDING"
                                ? "text-[#d9432b]"
                                : muted
                            }`}
                          >
                            {t.offerState === "ACCEPTED"
                              ? "Deal"
                              : t.offerState === "PENDING"
                              ? "Menunggu"
                              : "Ditolak"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* 4. PESANAN & RESI */}
              {visibleOrders.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Pesanan &amp; Resi ({matchedOrders.length})
                    </span>
                  </div>
                  {visibleOrders.map((ord) => {
                    const rowId = `ord-${ord.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    return (
                      <div
                        key={ord.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-black/20">
                          <Image
                            src={ord.itemImage}
                            alt={ord.itemTitle}
                            fill
                            sizes="44px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Package className="w-3.5 h-3.5 opacity-50 shrink-0" />
                            <span className="text-[13.5px] font-medium truncate">
                              <HighlightText
                                text={ord.itemTitle}
                                tokens={parsed.textTokens}
                                isDark={isDark}
                              />
                            </span>
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            <HighlightText
                              text={`${ord.code} · ${ord.courier} · ${ord.awb}`}
                              tokens={parsed.textTokens}
                              isDark={isDark}
                            />
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[13px] font-semibold tabular-nums">
                            {formatRupiah(ord.amount)}
                          </div>
                          <div
                            className={`text-[10.5px] uppercase font-medium ${
                              ord.stage === "COMPLETED"
                                ? "text-emerald-400"
                                : "text-[#d9432b]"
                            }`}
                          >
                            {stageLabel(ord.stage)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* 5. TOKO SAYA */}
              {visibleListings.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Toko Saya ({matchedListings.length})
                    </span>
                  </div>
                  {visibleListings.map((item) => {
                    const rowId = `lst-${item.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    return (
                      <div
                        key={item.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <div className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-black/20">
                          <Image
                            src={item.image}
                            alt={item.title}
                            fill
                            sizes="44px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <Store className="w-3.5 h-3.5 opacity-50 shrink-0" />
                            <span className="text-[13.5px] font-medium truncate">
                              <HighlightText
                                text={item.title}
                                tokens={parsed.textTokens}
                                isDark={isDark}
                              />
                            </span>
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            {item.category} · {item.views} dilihat
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[13px] font-semibold tabular-nums">
                            {formatRupiah(item.price)}
                          </div>
                          <div className={`text-[10.5px] uppercase ${muted}`}>
                            {item.status === "ACTIVE"
                              ? "Aktif"
                              : item.status === "PENDING_REVIEW"
                              ? "Ditinjau"
                              : item.status === "RESERVED"
                              ? "Dipesan"
                              : "Terjual"}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* 6. RIWAYAT DOMPET */}
              {visibleLedger.length > 0 && (
                <section className="space-y-1">
                  <div className="px-2.5 pb-1">
                    <span className={`text-[11px] font-medium uppercase tracking-[0.08em] ${muted}`}>
                      Riwayat Dompet ({matchedLedger.length})
                    </span>
                  </div>
                  {visibleLedger.map((row) => {
                    const rowId = `lg-${row.id}`;
                    const isAct = activeItemId === rowId;
                    const idx = idxOf(rowId);
                    const pos = row.amount > 0;
                    return (
                      <div
                        key={row.id}
                        data-sr-id={rowId}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => flatActions[idx]?.run()}
                        className={`p-2.5 rounded-2xl flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isAct ? activeRowBg : "hover:bg-current/[0.04]"
                        }`}
                      >
                        <span
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${subtleBg}`}
                        >
                          {pos ? (
                            <ArrowDownLeft className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4 opacity-65" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium truncate">
                            <HighlightText
                              text={row.title}
                              tokens={parsed.textTokens}
                              isDark={isDark}
                            />
                          </div>
                          <div className={`text-[11.5px] truncate mt-0.5 ${muted}`}>
                            {row.date} · {row.orderCode}
                          </div>
                        </div>
                        <span
                          className={`text-[13.5px] font-semibold tabular-nums shrink-0 ${
                            pos ? "text-emerald-400" : ""
                          }`}
                        >
                          {pos ? "+" : ""}
                          {formatRupiah(row.amount)}
                        </span>
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer Status & Shortcuts */}
        <div className={`px-5 py-2.5 border-t flex items-center justify-between text-[11px] shrink-0 ${hairline} ${muted}`}>
          <div className="flex items-center gap-3">
            <span>↑↓ Pilih</span>
            <span>Enter Buka</span>
            <span>Esc Tutup</span>
          </div>
          <span className="tabular-nums">
            {showResults
              ? `${visibleCount} dari ${totalMatches} hasil`
              : "Tekan ⌘K / Ctrl+K kapan saja"}
          </span>
        </div>
      </div>
    </div>
  );
}
