"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCheck,
  CreditCard,
  Info,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Tag,
  Truck,
  X,
} from "lucide-react";
import {
  DashboardOrder,
  FulfillmentMethod,
  NegotiationThread,
  getChatCounterparty,
} from "@/data/dashboard";
import { MarketplaceListing, formatRupiah } from "@/data/marketplace";
import {
  COURIER_FEES,
  CartCourier,
  CartPaymentMethod,
  DELIVERY_COURIERS,
  calculateFulfillmentTotals,
} from "@/lib/cartStorage";
import { findBannedKeyword } from "@/lib/appStore";

type ChatFilter = "semua" | "belum_dibaca" | "penjual" | "pembeli";

interface WhatsAppChatHubProps {
  threads: NegotiationThread[];
  orders?: DashboardOrder[];
  catalogItems?: MarketplaceListing[];
  currentUserName: string;
  currentUserCity: string;
  balance?: number;
  isDark: boolean;
  selectedThreadId: string | null;
  onSelectThread: (threadId: string | null) => void;
  onMarkThreadRead: (threadId: string) => void;
  onSendMessage: (
    threadId: string,
    text: string,
    senderRole: "buyer" | "seller"
  ) => void;
  onProposePrice: (threadId: string, amount: number) => void;
  onSendNetPrice: (threadId: string, amount: number) => void;
  onAcceptOffer: (
    threadId: string,
    e?: React.MouseEvent,
    overridePrice?: number
  ) => void;
  onRejectOffer: (threadId: string) => void;
  onCheckoutDeal: (
    thread: NegotiationThread,
    method: FulfillmentMethod,
    courier: CartCourier,
    meetupPlace: string,
    paymentMethod: CartPaymentMethod,
    e?: React.MouseEvent
  ) => void;
  onStartNewChat?: (item: MarketplaceListing) => void;
  onOpenOrder?: (orderId: string) => void;
  onOpenTopup?: () => void;
}

const AVATAR_PALETTE = [
  "bg-[#00a884] text-white",
  "bg-[#2563eb] text-white",
  "bg-[#d9432b] text-white",
  "bg-[#7c3aed] text-white",
  "bg-[#0891b2] text-white",
  "bg-[#c2410c] text-white",
  "bg-[#0f766e] text-white",
];

function getAvatarTone(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_PALETTE.length;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

const QUICK_REPLIES = [
  "Halo kak, barangnya masih ada?",
  "Boleh kurang sedikit lagi?",
  "Bisa ketemuan COD?",
  "Minta foto kondisi detailnya ya",
];

// Subtle WhatsApp-inspired geometric doodle wallpaper data URI
const WA_WALLPAPER_DARK = `url("data:image/svg+xml,%3Csvg width='120' height='120' viewBox='0 0 120 120' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23ffffff' stroke-opacity='0.045' stroke-width='1.1'%3E%3Ccircle cx='22' cy='24' r='9'/%3E%3Cpath d='M78 18 l10 6 -10 6 z'/%3E%3Crect x='64' y='68' width='16' height='12' rx='3'/%3E%3Cpath d='M18 82 q10 -12 20 0 t20 0'/%3E%3Ccircle cx='96' cy='96' r='6'/%3E%3Cpath d='M42 32 h14 m-7 -7 v14'/%3E%3C/g%3E%3C/svg%3E")`;

const WA_WALLPAPER_LIGHT = `url("data:image/svg+xml,%3Csvg width='120' height='120' viewBox='0 0 120 120' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23111b21' stroke-opacity='0.055' stroke-width='1.1'%3E%3Ccircle cx='22' cy='24' r='9'/%3E%3Cpath d='M78 18 l10 6 -10 6 z'/%3E%3Crect x='64' y='68' width='16' height='12' rx='3'/%3E%3Cpath d='M18 82 q10 -12 20 0 t20 0'/%3E%3Ccircle cx='96' cy='96' r='6'/%3E%3Cpath d='M42 32 h14 m-7 -7 v14'/%3E%3C/g%3E%3C/svg%3E")`;

function renderHighlightedText(text: string, query: string) {
  const clean = query.trim();
  if (!clean) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === clean.toLowerCase() ? (
      <mark
        key={idx}
        className="bg-[#facc15] text-[#111b21] rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export default function WhatsAppChatHub({
  threads,
  orders = [],
  catalogItems = [],
  currentUserName,
  currentUserCity,
  balance = 0,
  isDark,
  selectedThreadId,
  onSelectThread,
  onMarkThreadRead,
  onSendMessage,
  onProposePrice,
  onSendNetPrice,
  onAcceptOffer,
  onRejectOffer,
  onCheckoutDeal,
  onStartNewChat,
  onOpenOrder,
  onOpenTopup,
}: WhatsAppChatHubProps) {
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [filter, setFilter] = useState<ChatFilter>("semua");
  const [messageInput, setMessageInput] = useState("");
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatSearch, setInChatSearch] = useState("");
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showOfferTray, setShowOfferTray] = useState(false);
  const [showNewChatPicker, setShowNewChatPicker] = useState(false);

  // Negotiation / Deal states inside active chat
  const [chatRole, setChatRole] = useState<"buyer" | "seller">("buyer");
  const [offerPriceInput, setOfferPriceInput] = useState("");
  const [dealMethod, setDealMethod] = useState<FulfillmentMethod>("delivery");
  const [dealCourier, setDealCourier] = useState<CartCourier>("J&T");
  const [dealMeetupPlace, setDealMeetupPlace] = useState("");
  const [dealPayment, setDealPayment] = useState<CartPaymentMethod>("qris");

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const enrichedThreads = useMemo(() => {
    return threads.map((t) => {
      const contact = getChatCounterparty(t, currentUserName);
      const lastMsg = t.messages[t.messages.length - 1];
      const lastTime = lastMsg?.time || t.lastDateLabel || "Hari ini";
      const lastPreview = lastMsg
        ? lastMsg.text
        : `Tawaran ${formatRupiah(t.offerAmount)}`;
      const lastIsMine = lastMsg?.sender === contact.mySenderRole;
      return {
        thread: t,
        contact,
        lastMsg,
        lastTime,
        lastPreview,
        lastIsMine,
      };
    });
  }, [threads, currentUserName]);

  // Auto-select first thread on desktop if none selected yet
  const activeEntry = useMemo(() => {
    if (!selectedThreadId) return null;
    return (
      enrichedThreads.find((e) => e.thread.id === selectedThreadId) || null
    );
  }, [enrichedThreads, selectedThreadId]);

  const linkedOrder = useMemo(() => {
    if (!activeEntry) return null;
    const t = activeEntry.thread;
    return (
      orders.find(
        (o) =>
          (t.listingId && o.listingId && o.listingId === t.listingId) ||
          o.itemTitle.trim().toLowerCase() === t.listingTitle.trim().toLowerCase()
      ) || null
    );
  }, [activeEntry, orders]);

  const latestOfferMessageId = activeEntry
    ? [...activeEntry.thread.messages]
        .reverse()
        .find((message) => message.offerAmount !== undefined)?.id
    : undefined;
  const dealTotals = activeEntry
    ? calculateFulfillmentTotals(
        dealMethod,
        dealCourier,
        1,
        activeEntry.thread.offerAmount
      )
    : null;

  useEffect(() => {
    setDealMethod("delivery");
    setDealCourier("J&T");
    setDealMeetupPlace("");
    setDealPayment("qris");
  }, [activeEntry?.thread.id]);

  const unreadTotal = useMemo(
    () => threads.filter((t) => t.unread).length,
    [threads]
  );

  const uniqueContactsCount = useMemo(() => {
    const names = new Set(
      enrichedThreads.map((e) => e.contact.name.toLowerCase())
    );
    return names.size;
  }, [enrichedThreads]);

  const filteredThreads = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return enrichedThreads.filter(({ thread, contact }) => {
      if (filter === "belum_dibaca" && !thread.unread) return false;
      if (filter === "penjual" && contact.roleLabel !== "Penjual") return false;
      if (filter === "pembeli" && contact.roleLabel !== "Pembeli") return false;
      if (!q) return true;
      const hay = [
        contact.name,
        contact.city,
        contact.roleLabel,
        thread.listingTitle,
        ...thread.messages.map((m) => m.text),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedThreads, sidebarSearch, filter]);

  // All threads with the currently open contact (for Contact Info panel)
  const sameContactThreads = useMemo(() => {
    if (!activeEntry) return [];
    const targetName = activeEntry.contact.name.toLowerCase();
    return enrichedThreads.filter(
      (e) => e.contact.name.toLowerCase() === targetName
    );
  }, [activeEntry, enrichedThreads]);

  // In-chat search match count
  const inChatMatchCount = useMemo(() => {
    if (!activeEntry || !inChatSearch.trim()) return 0;
    const q = inChatSearch.trim().toLowerCase();
    return activeEntry.thread.messages.filter((m) =>
      m.text.toLowerCase().includes(q)
    ).length;
  }, [activeEntry, inChatSearch]);

  useEffect(() => {
    if (activeEntry) {
      setChatRole(activeEntry.contact.mySenderRole);
      setOfferPriceInput(String(activeEntry.thread.offerAmount ?? ""));
      setInChatSearch("");
      setShowInChatSearch(false);
    }
  }, [activeEntry?.thread.id]);

  const parsedOfferAmount = (fallback: number) => {
    const trimmed = offerPriceInput.trim();
    if (trimmed === "") return Math.max(0, fallback);
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : Math.max(0, fallback);
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeEntry?.thread.id, activeEntry?.thread.messages.length]);

  const handleOpenThread = (threadId: string) => {
    onSelectThread(threadId);
    onMarkThreadRead(threadId);
    setShowNewChatPicker(false);
  };

  const [chatBannedWarning, setChatBannedWarning] = useState<string | null>(null);
  const liveBannedWord = findBannedKeyword(messageInput);
  const activeBannedNotice = liveBannedWord
    ? `Pesan mengandung kata terlarang ("${liveBannedWord}") sesuai aturan Admin SECOND®.`
    : chatBannedWarning;

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry || !messageInput.trim()) return;
    const banned = findBannedKeyword(messageInput);
    if (banned) {
      setChatBannedWarning(`Pesan diblokir karena mengandung kata terlarang ("${banned}") sesuai aturan Admin.`);
      return;
    }
    setChatBannedWarning(null);
    onSendMessage(activeEntry.thread.id, messageInput.trim(), chatRole);
    setMessageInput("");
  };

  // Authentic WhatsApp Web color tokens
  const wa = isDark
    ? {
        shell: "bg-[#111b21] border-[#222e35] text-[#e9edef]",
        sidebar: "bg-[#111b21] border-[#222e35]",
        header: "bg-[#202c33] border-[#222e35]",
        searchBox: "bg-[#202c33] text-[#e9edef] placeholder:text-[#8696a0]",
        chipIdle: "bg-[#202c33] text-[#8696a0] hover:bg-[#2a3942] hover:text-[#e9edef]",
        chipActive: "bg-[#0a332c] text-[#00a884] border border-[#00a884]/35",
        rowHover: "hover:bg-[#202c33]",
        rowActive: "bg-[#2a3942]",
        rowDivider: "border-[#222e35]",
        muted: "text-[#8696a0]",
        canvas: "bg-[#0b141a]",
        wallpaper: WA_WALLPAPER_DARK,
        bubbleMine: "bg-[#005c4b] text-[#e9edef]",
        bubbleOther: "bg-[#202c33] text-[#e9edef]",
        pillDate: "bg-[#182229] text-[#8696a0] border border-white/[0.04]",
        pillSystem: "bg-[#182229]/95 text-[#ffd279] border border-[#ffd279]/15",
        composerBg: "bg-[#202c33] border-[#222e35]",
        inputBg: "bg-[#2a3942] text-[#e9edef] placeholder:text-[#8696a0]",
        productStrip: "bg-[#182229]/95 border-[#222e35]",
        infoPanel: "bg-[#111b21] border-[#222e35]",
      }
    : {
        shell: "bg-white border-[#d1d7db] text-[#111b21]",
        sidebar: "bg-white border-[#d1d7db]",
        header: "bg-[#f0f2f5] border-[#d1d7db]",
        searchBox: "bg-[#f0f2f5] text-[#111b21] placeholder:text-[#667781]",
        chipIdle: "bg-[#f0f2f5] text-[#54656f] hover:bg-[#e9edef]",
        chipActive: "bg-[#e7fce3] text-[#008069] border border-[#00a884]/35",
        rowHover: "hover:bg-[#f5f6f6]",
        rowActive: "bg-[#f0f2f5]",
        rowDivider: "border-[#e9edef]",
        muted: "text-[#667781]",
        canvas: "bg-[#efeae2]",
        wallpaper: WA_WALLPAPER_LIGHT,
        bubbleMine: "bg-[#d9fdd3] text-[#111b21]",
        bubbleOther: "bg-white text-[#111b21]",
        pillDate: "bg-white/90 text-[#54656f] shadow-xs",
        pillSystem: "bg-[#fff5c4] text-[#54656f] shadow-xs",
        composerBg: "bg-[#f0f2f5] border-[#d1d7db]",
        inputBg: "bg-white text-[#111b21] placeholder:text-[#667781]",
        productStrip: "bg-white/95 border-[#d1d7db]",
        infoPanel: "bg-white border-[#d1d7db]",
      };

  const offerStateBadge = (state: NegotiationThread["offerState"]) => {
    if (state === "ACCEPTED") {
      return {
        label: "Sepakat",
        cls: "bg-[#00a884]/15 text-[#00a884] border-[#00a884]/30",
      };
    }
    if (state === "COUNTERED") {
      return {
        label: "Tawar Balik",
        cls: "bg-amber-500/15 text-amber-500 border-amber-500/30",
      };
    }
    if (state === "REJECTED") {
      return {
        label: "Ditolak",
        cls: "bg-rose-500/15 text-rose-400 border-rose-500/30",
      };
    }
    return {
      label: "Nego Aktif",
      cls: "bg-[#53bdeb]/15 text-[#53bdeb] border-[#53bdeb]/30",
    };
  };

  return (
    <div
      className={`w-full rounded-2xl border overflow-hidden shadow-2xl flex flex-col md:flex-row h-[calc(100vh-195px)] min-h-[560px] max-h-[820px] ${wa.shell}`}
    >
      {/* ==================== LEFT PANE: WHATSAPP CHAT LIST ==================== */}
      <aside
        className={`w-full md:w-[345px] lg:w-[385px] shrink-0 md:border-r flex flex-col h-full ${wa.sidebar} ${
          activeEntry ? "hidden md:flex" : "flex"
        }`}
      >
        {/* WA Sidebar Header */}
        <div
          className={`px-4 h-16 border-b flex items-center justify-between gap-2 shrink-0 ${wa.header}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#00a884] text-white font-display font-semibold text-[14px] flex items-center justify-center shrink-0 shadow-sm">
              {currentUserName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                Chat
              </h2>
              <p className={`text-[11px] truncate ${wa.muted}`}>
                {uniqueContactsCount} kontak pernah dichat · {threads.length} obrolan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onStartNewChat && catalogItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowNewChatPicker((v) => !v)}
                title="Mulai chat baru dengan penjual di katalog"
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  showNewChatPicker
                    ? "bg-[#00a884] text-white"
                    : `${wa.muted} ${wa.rowHover}`
                }`}
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* New Chat Picker Drawer inside Sidebar (WA New Chat style) */}
        {showNewChatPicker && onStartNewChat ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className={`px-4 py-3 border-b flex items-center gap-2.5 ${wa.rowDivider}`}>
              <button
                type="button"
                onClick={() => setShowNewChatPicker(false)}
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${wa.rowHover}`}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <div className="text-[14px] font-semibold">Chat Baru</div>
                <div className={`text-[11px] ${wa.muted}`}>
                  Pilih penjual dari katalog untuk mulai mengobrol
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-current/5">
              {catalogItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onStartNewChat(item);
                    setShowNewChatPicker(false);
                  }}
                  className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${wa.rowHover}`}
                >
                  <div
                    className={`w-11 h-11 rounded-full font-display font-semibold text-[13px] flex items-center justify-center shrink-0 ${getAvatarTone(
                      item.seller
                    )}`}
                  >
                    {item.seller
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join("")
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium truncate">
                      {item.seller}
                    </div>
                    <div className={`text-[12px] truncate ${wa.muted}`}>
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#00a884] font-medium mt-0.5">
                      {formatRupiah(item.price)} · {item.city}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* WA Search Bar */}
            <div className={`px-3 pt-2.5 pb-2 border-b ${wa.rowDivider}`}>
              <div
                className={`flex items-center gap-2.5 px-3.5 h-9 rounded-lg ${wa.searchBox}`}
              >
                <Search className={`w-4 h-4 shrink-0 ${wa.muted}`} />
                <input
                  type="text"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Cari nama kontak, barang, atau isi chat..."
                  className="flex-1 min-w-0 bg-transparent text-[13px] focus:outline-none"
                />
                {sidebarSearch && (
                  <button
                    type="button"
                    onClick={() => setSidebarSearch("")}
                    aria-label="Hapus pencarian chat"
                    className={`cursor-pointer ${wa.muted}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* WA Filter Chips — flex-wrap eliminates horizontal scrollbar cleanly */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "semua", label: "Semua" },
                    {
                      id: "belum_dibaca",
                      label:
                        unreadTotal > 0
                          ? `Belum dibaca (${unreadTotal})`
                          : "Belum dibaca",
                    },
                    { id: "penjual", label: "Penjual" },
                    { id: "pembeli", label: "Pembeli" },
                  ] as { id: ChatFilter; label: string }[]
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={`px-3 h-7 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      filter === chip.id ? wa.chipActive : wa.chipIdle
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Contact / Chat History List */}
            <div className="flex-1 overflow-y-auto">
              {filteredThreads.length === 0 ? (
                <div className="px-6 py-14 text-center space-y-2.5">
                  <MessageCircle className={`w-10 h-10 mx-auto opacity-30 ${wa.muted}`} />
                  <p className="text-[13.5px] font-medium">
                    Belum ada riwayat chat yang cocok
                  </p>
                  <p className={`text-[12px] leading-relaxed ${wa.muted}`}>
                    {sidebarSearch || filter !== "semua"
                      ? "Coba ubah kata kunci pencarian atau pilih filter Semua."
                      : "Mulai obrolan dengan penjual lewat tombol Nego di katalog, maka riwayat chatnya otomatis tercatat di sini."}
                  </p>
                </div>
              ) : (
                filteredThreads.map(
                  ({ thread, contact, lastTime, lastPreview, lastIsMine }) => {
                    const isSelected = activeEntry?.thread.id === thread.id;
                    const badge = offerStateBadge(thread.offerState);
                    const unreadCount = thread.unread
                      ? Math.max(1, thread.unreadCount || 1)
                      : 0;

                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => handleOpenThread(thread.id)}
                        className={`w-full px-3.5 py-3 border-b flex items-start gap-3 text-left transition-colors cursor-pointer ${
                          wa.rowDivider
                        } ${isSelected ? wa.rowActive : wa.rowHover}`}
                      >
                        {/* Avatar + WA Online Dot */}
                        <div className="relative shrink-0 mt-0.5">
                          <div
                            className={`w-12 h-12 rounded-full font-display font-semibold text-[14px] flex items-center justify-center ${getAvatarTone(
                              contact.name
                            )}`}
                          >
                            {contact.initials}
                          </div>
                          <span
                            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#00a884] ring-2 ${
                              isDark ? "ring-[#111b21]" : "ring-white"
                            }`}
                          />
                        </div>

                        {/* Contact Name, Preview, Time & Item Pill */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[15px] font-medium truncate">
                              {contact.name}
                            </span>
                            <span
                              className={`text-[11px] shrink-0 tabular-nums ${
                                thread.unread
                                  ? "text-[#00a884] font-semibold"
                                  : wa.muted
                              }`}
                            >
                              {lastTime}
                            </span>
                          </div>

                          {/* Last message line with WA blue double-check & green unread counter */}
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <div
                              className={`flex items-center gap-1 min-w-0 text-[12.5px] ${
                                thread.unread ? "font-medium" : wa.muted
                              }`}
                            >
                              {lastIsMine && (
                                <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] shrink-0" />
                              )}
                              <span className="truncate">{lastPreview}</span>
                            </div>
                            {unreadCount > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#00a884] text-[#111b21] text-[11px] font-bold flex items-center justify-center shrink-0">
                                {unreadCount}
                              </span>
                            )}
                          </div>

                          {/* Mini item context strip */}
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <div className="relative w-4 h-4 rounded overflow-hidden shrink-0">
                                <Image
                                  src={thread.listingImage}
                                  alt={thread.listingTitle}
                                  fill
                                  sizes="16px"
                                  className="object-cover"
                                />
                              </div>
                              <span className={`text-[11px] truncate ${wa.muted}`}>
                                {thread.listingTitle}
                              </span>
                            </div>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase border shrink-0 ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  }
                )
              )}
            </div>
          </>
        )}
      </aside>

      {/* ==================== RIGHT PANE: WHATSAPP CHAT ROOM ==================== */}
      <section
        className={`flex-1 flex flex-col min-w-0 h-full relative ${wa.canvas} ${
          activeEntry ? "flex" : "hidden md:flex"
        }`}
      >
        {!activeEntry ? (
          /* Authentic WhatsApp Web Empty Welcome Canvas */
          <div
            className="flex-1 flex flex-col items-center justify-center p-8 text-center relative"
            style={{ backgroundImage: wa.wallpaper }}
          >
            <div className="w-20 h-20 rounded-full bg-[#00a884]/12 border border-[#00a884]/25 flex items-center justify-center mb-5">
              <MessageCircle className="w-9 h-9 text-[#00a884]" />
            </div>
            <h3 className="font-display text-[26px] font-medium tracking-[-0.03em]">
              SECOND Chat
            </h3>
            <p className={`mt-2 max-w-md text-[13.5px] leading-relaxed ${wa.muted}`}>
              Lihat riwayat obrolan dengan siapa saja yang pernah kamu hubungi,
              pantau kesepakatan harga, dan lanjutkan tawar-menawar langsung
              seperti di WhatsApp.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11.5px]">
              <span className={`px-3 py-1 rounded-full ${wa.pillDate}`}>
                {uniqueContactsCount} kontak tersimpan
              </span>
              <span className={`px-3 py-1 rounded-full ${wa.pillDate}`}>
                {threads.length} riwayat obrolan
              </span>
              {unreadTotal > 0 && (
                <span className="px-3 py-1 rounded-full bg-[#00a884]/15 text-[#00a884] font-medium">
                  {unreadTotal} belum dibaca
                </span>
              )}
            </div>
            <div
              className={`absolute bottom-6 inline-flex items-center gap-1.5 text-[11.5px] ${wa.muted}`}
            >
              <Lock className="w-3 h-3" />
              <span>Terhubung ke chat dan database SECOND</span>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex min-h-0">
            {/* Active Conversation Column */}
            <div className="flex-1 flex flex-col min-w-0 h-full">
              {/* WA Top Conversation Header */}
              <div
                className={`px-3 sm:px-4 h-16 border-b flex items-center justify-between gap-3 shrink-0 ${wa.header}`}
              >
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectThread(null)}
                    aria-label="Kembali ke daftar chat"
                    className={`md:hidden w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${wa.rowHover}`}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowContactInfo((v) => !v)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="relative shrink-0">
                      <div
                        className={`w-10 h-10 rounded-full font-display font-semibold text-[13px] flex items-center justify-center ${getAvatarTone(
                          activeEntry.contact.name
                        )}`}
                      >
                        {activeEntry.contact.initials}
                      </div>
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#00a884] ring-2 ${
                          isDark ? "ring-[#202c33]" : "ring-[#f0f2f5]"
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold leading-tight truncate group-hover:text-[#00a884] transition-colors">
                        {activeEntry.contact.name}
                      </div>
                      <div className={`text-[11.5px] truncate ${wa.muted}`}>
                        <span className="text-[#00a884]">online</span> ·{" "}
                        {activeEntry.contact.roleLabel} ·{" "}
                        {activeEntry.contact.city}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Right Header Icons */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowInChatSearch((v) => !v);
                      setInChatSearch("");
                    }}
                    title="Cari pesan di obrolan ini"
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      showInChatSearch
                        ? "bg-[#00a884]/15 text-[#00a884]"
                        : `${wa.muted} ${wa.rowHover}`
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOfferTray((v) => !v)}
                    title="Tawar harga / atur nego"
                    className={`h-9 px-3 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      showOfferTray
                        ? "bg-[#00a884] text-white"
                        : `${wa.muted} ${wa.rowHover}`
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Nego</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowContactInfo((v) => !v)}
                    title="Info kontak & riwayat barang"
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      showContactInfo
                        ? "bg-[#00a884]/15 text-[#00a884]"
                        : `${wa.muted} ${wa.rowHover}`
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Optional In-Chat Search Bar */}
              {showInChatSearch && (
                <div
                  className={`px-4 py-2 border-b flex items-center gap-2.5 shrink-0 ${wa.productStrip}`}
                >
                  <Search className={`w-3.5 h-3.5 shrink-0 ${wa.muted}`} />
                  <input
                    type="text"
                    value={inChatSearch}
                    onChange={(e) => setInChatSearch(e.target.value)}
                    placeholder="Cari kata di dalam riwayat obrolan ini..."
                    autoFocus
                    className="flex-1 bg-transparent text-[12.5px] focus:outline-none"
                  />
                  {inChatSearch.trim() && (
                    <span className="text-[11px] font-mono text-[#00a884] shrink-0">
                      {inChatMatchCount} cocok
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowInChatSearch(false);
                      setInChatSearch("");
                    }}
                    className={`cursor-pointer ${wa.muted}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Pinned Product Context Bar */}
              <div
                className={`px-4 py-2.5 border-b flex items-center justify-between gap-3 shrink-0 ${wa.productStrip}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-current/10">
                    <Image
                      src={activeEntry.thread.listingImage}
                      alt={activeEntry.thread.listingTitle}
                      fill
                      sizes="40px"
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium truncate">
                      {activeEntry.thread.listingTitle}
                    </div>
                    <div className={`text-[11px] flex items-center gap-2 ${wa.muted}`}>
                      <span className="tabular-nums">
                        Katalog {formatRupiah(activeEntry.thread.listingPrice)}
                      </span>
                      <span>·</span>
                      <span className="text-[#00a884] font-semibold tabular-nums">
                        Aktif {formatRupiah(activeEntry.thread.offerAmount)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {linkedOrder && onOpenOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenOrder(linkedOrder.id)}
                      className="px-2.5 py-1 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[10.5px] font-medium cursor-pointer transition-colors"
                    >
                      Pesanan {linkedOrder.code} →
                    </button>
                  )}
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-mono uppercase border shrink-0 ${
                      offerStateBadge(activeEntry.thread.offerState).cls
                    }`}
                  >
                    {offerStateBadge(activeEntry.thread.offerState).label}
                  </span>
                </div>
              </div>

              {activeEntry.thread.offerState === "ACCEPTED" && !linkedOrder && (
                <section
                  className={`px-4 py-3 border-b space-y-2.5 shrink-0 ${
                    isDark
                      ? "bg-[#0a332c]/75 border-[#00a884]/25"
                      : "bg-[#e7fce3]/80 border-[#00a884]/25"
                  }`}
                >
                  {activeEntry.contact.mySenderRole === "buyer" && dealTotals ? (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#00a884]">
                            <Check className="w-4 h-4 shrink-0" />
                            Harga disepakati · lanjut ke pembayaran
                          </div>
                          <div className={`mt-0.5 text-[11px] ${wa.muted}`}>
                            {formatRupiah(activeEntry.thread.offerAmount)} · {dealMethod === "delivery" ? `Kirim dengan ${dealCourier}` : "Ketemuan (COD)"}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`text-[10px] uppercase tracking-wide ${wa.muted}`}>
                            Total
                          </div>
                          <div className="text-[14px] font-semibold tabular-nums">
                            {formatRupiah(dealTotals.grandTotal)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDealMethod("delivery")}
                          className={`px-3 h-7 rounded-full border text-[10.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            dealMethod === "delivery"
                              ? "bg-[#00a884] border-[#00a884] text-white"
                              : isDark
                              ? "border-white/15 text-white/70 hover:border-white/30"
                              : "border-black/10 text-[#54656f] hover:border-black/20"
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Dikirim
                        </button>
                        <button
                          type="button"
                          onClick={() => setDealMethod("meetup")}
                          className={`px-3 h-7 rounded-full border text-[10.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            dealMethod === "meetup"
                              ? "bg-[#00a884] border-[#00a884] text-white"
                              : isDark
                              ? "border-white/15 text-white/70 hover:border-white/30"
                              : "border-black/10 text-[#54656f] hover:border-black/20"
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Ketemuan
                        </button>

                        {dealMethod === "delivery" ? (
                          <div className="flex flex-wrap gap-1.5 sm:ml-auto">
                            {DELIVERY_COURIERS.map((courier) => (
                              <button
                                key={courier}
                                type="button"
                                onClick={() => setDealCourier(courier)}
                                className={`px-2.5 h-7 rounded-full border text-[10.5px] cursor-pointer transition-colors ${
                                  dealCourier === courier
                                    ? "border-[#00a884] bg-[#00a884]/12 text-[#00a884] font-semibold"
                                    : isDark
                                    ? "border-white/15 text-white/65 hover:border-white/30"
                                    : "border-black/10 text-[#667781] hover:border-black/20"
                                }`}
                              >
                                {courier} · {formatRupiah(COURIER_FEES[courier])}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={dealMeetupPlace}
                            onChange={(e) => setDealMeetupPlace(e.target.value)}
                            placeholder={`Titik ketemuan · ${activeEntry.contact.city}`}
                            className={`w-full sm:flex-1 sm:min-w-[220px] h-8 rounded-lg px-3 text-[11px] focus:outline-none ${wa.inputBg}`}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex flex-wrap items-center gap-x-2 text-[10.5px] ${wa.muted}`}>
                          <span>Harga {formatRupiah(activeEntry.thread.offerAmount)}</span>
                          <span>· Ongkir {formatRupiah(dealTotals.shippingEach)}</span>
                          <span>· Pajak {formatRupiah(dealTotals.taxEach)}</span>
                          <span>· Biaya layanan {formatRupiah(dealTotals.platformEach)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              { id: "qris", label: "QRIS" },
                              { id: "va", label: "Transfer VA" },
                              { id: "saldo", label: `Saldo ${formatRupiah(balance)}` },
                            ] as const
                          ).map((payment) => (
                            <button
                              key={payment.id}
                              type="button"
                              onClick={() => setDealPayment(payment.id)}
                              className={`px-2.5 h-7 rounded-full border text-[10.5px] cursor-pointer transition-colors ${
                                dealPayment === payment.id
                                  ? "border-[#00a884] bg-[#00a884]/12 text-[#00a884] font-semibold"
                                  : isDark
                                  ? "border-white/15 text-white/65 hover:border-white/30"
                                  : "border-black/10 text-[#667781] hover:border-black/20"
                              }`}
                            >
                              {payment.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) =>
                          onCheckoutDeal(
                            activeEntry.thread,
                            dealMethod,
                            dealCourier,
                            dealMeetupPlace,
                            dealPayment,
                            e
                          )
                        }
                        className="w-full h-9 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4" />
                        Lanjut ke pembayaran · {formatRupiah(dealTotals.grandTotal)}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <div className="flex items-start gap-2 text-[11.5px]">
                      <Check className="w-4 h-4 mt-0.5 shrink-0 text-[#00a884]" />
                      <div>
                        <div className="font-semibold text-[#00a884]">
                          Harga disepakati · menunggu pembayaran pembeli
                        </div>
                        <div className={wa.muted}>
                          Pembeli akan melanjutkan ke pembayaran dan pilihan kurir dari obrolan ini.
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* WA Doodle Wallpaper Messages Stream */}
              <div
                className="flex-1 overflow-y-auto px-3 sm:px-6 lg:px-10 py-4 space-y-2.5"
                style={{ backgroundImage: wa.wallpaper }}
              >
                {/* Date Divider Pill */}
                <div className="flex justify-center my-1">
                  <span
                    className={`px-3 py-1 rounded-lg text-[11px] font-medium uppercase tracking-[0.04em] ${wa.pillDate}`}
                  >
                    {activeEntry.thread.lastDateLabel || "Hari ini"}
                  </span>
                </div>

                {/* In-app payment guidance */}
                <div className="flex justify-center mb-3">
                  <div
                    className={`max-w-md px-3.5 py-2 rounded-xl text-[11.5px] leading-relaxed text-center inline-flex items-start gap-2 ${wa.pillSystem}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#00a884]" />
                    <span>
                      Pesan dan kesepakatan harga tercatat otomatis. Setelah deal,
                      lanjutkan pembayaran lewat checkout SECOND.
                    </span>
                  </div>
                </div>

                {activeEntry.thread.messages.map((m) => {
                  if (m.sender === "system") {
                    return (
                      <div key={m.id} className="flex justify-center py-1">
                        <div
                          className={`max-w-md px-3.5 py-1.5 rounded-xl text-[11.5px] text-center ${wa.pillDate}`}
                        >
                          {renderHighlightedText(m.text, inChatSearch)}
                        </div>
                      </div>
                    );
                  }

                  const isMine = m.sender === activeEntry.contact.mySenderRole;
                  const isLatestOffer =
                    m.id === latestOfferMessageId && m.offerAmount !== undefined;
                  const canAcceptOffer =
                    isLatestOffer &&
                    !isMine &&
                    !activeEntry.thread.lastOfferByMe &&
                    (activeEntry.thread.offerState === "PENDING" ||
                      activeEntry.thread.offerState === "COUNTERED");
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`relative max-w-[85%] sm:max-w-[72%] rounded-xl px-3.5 py-2 shadow-sm text-[13.5px] leading-[1.48] ${
                          isMine
                            ? `${wa.bubbleMine} rounded-tr-xs`
                            : `${wa.bubbleOther} rounded-tl-xs`
                        }`}
                      >
                        {!isMine && (
                          <div className="text-[11px] font-semibold text-[#00a884] mb-0.5">
                            {activeEntry.contact.name}
                          </div>
                        )}

                        <div className="whitespace-pre-wrap break-words">
                          {renderHighlightedText(m.text, inChatSearch)}
                        </div>

                        {m.offerAmount !== undefined && (
                          <div
                            className={`mt-2 px-3 py-2 rounded-lg border-l-[3px] border-[#00a884] ${
                              isDark ? "bg-black/20" : "bg-black/[0.04]"
                            }`}
                          >
                            <div className="text-[10px] uppercase tracking-[0.06em] opacity-70">
                              {m.isNetPrice
                                ? "Harga Pas Penjual"
                                : "Kesepakatan / Tawaran"}
                            </div>
                            <div className="font-display text-[16px] font-semibold tabular-nums mt-0.5">
                              {formatRupiah(m.offerAmount)}
                            </div>
                          </div>
                        )}

                        {canAcceptOffer && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={(e) =>
                                onAcceptOffer(
                                  activeEntry.thread.id,
                                  e,
                                  m.offerAmount
                                )
                              }
                              className="px-3 h-7 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Sepakati tawaran
                            </button>
                            <button
                              type="button"
                              onClick={() => onRejectOffer(activeEntry.thread.id)}
                              className={`px-3 h-7 rounded-full text-[11px] transition-colors cursor-pointer ${
                                isDark
                                  ? "bg-white/10 text-white/75 hover:bg-white/15"
                                  : "bg-black/[0.06] text-[#54656f] hover:bg-black/[0.1]"
                              }`}
                            >
                              Tolak
                            </button>
                          </div>
                        )}

                        <div className="mt-1 flex items-center justify-end gap-1 text-[10.5px] opacity-65 tabular-nums">
                          <span>{m.time}</span>
                          {isMine && (
                            <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Linked Order Status Strip (only when an order already exists for this listing) */}
              {linkedOrder && (
                <div
                  className={`px-4 py-3 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                    isDark
                      ? "bg-[#0a332c]/85 border-[#00a884]/30"
                      : "bg-[#e7fce3] border-[#00a884]/30"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#00a884]">
                      <Check className="w-4 h-4" />
                      <span>
                        Pesanan {linkedOrder.code} ·{" "}
                        {linkedOrder.stage === "COMPLETED"
                          ? "Selesai"
                          : linkedOrder.stage === "DELIVERED"
                          ? "Barang Tiba · Menunggu Konfirmasi"
                          : linkedOrder.stage === "SHIPPED"
                          ? `Dalam Pengiriman (${linkedOrder.awb})`
                          : linkedOrder.settlementMode === "DIRECT"
                          ? "Dibayar · Saldo penjual bertambah"
                          : "Order lama · menunggu proses selesai"}
                      </span>
                    </div>
                    <div className={`text-[11px] mt-0.5 truncate ${wa.muted}`}>
                      {linkedOrder.updatedAt}
                    </div>
                  </div>
                  {onOpenOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenOrder(linkedOrder.id)}
                      className="px-4 h-8 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[11.5px] font-semibold shrink-0 cursor-pointer transition-colors"
                    >
                      Pantau Pesanan →
                    </button>
                  )}
                </div>
              )}

              {/* Collapsible Nego Offer Tray — Free Price Discussion without Deal Lock */}
              {showOfferTray && !linkedOrder && (
                <div
                  className={`px-4 py-3 border-t space-y-2.5 shrink-0 ${wa.productStrip}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span className={wa.muted}>
                      Tawar-menawar bebas (tanpa patokan) · Kamu:{" "}
                      <strong className="text-[#00a884]">
                        {activeEntry.contact.mySenderRole === "seller"
                          ? "Penjual"
                          : "Pembeli"}
                      </strong>
                    </span>
                    <span className={`text-[10.5px] ${wa.muted}`}>
                      Tulis nominal berapa pun (mulai Rp 0)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={offerPriceInput}
                      onChange={(e) => setOfferPriceInput(e.target.value)}
                      placeholder="Nominal bebas (Rp)"
                      className={`w-44 h-8 rounded-lg px-3 text-[12px] tabular-nums focus:outline-none ${wa.inputBg}`}
                    />
                    {activeEntry.contact.mySenderRole === "seller" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onSendNetPrice(
                              activeEntry.thread.id,
                              parsedOfferAmount(activeEntry.thread.offerAmount)
                            );
                            setShowOfferTray(false);
                          }}
                          className="px-3.5 h-8 rounded-full bg-[#00a884] text-white text-[11px] font-semibold cursor-pointer hover:bg-[#029676]"
                        >
                          Kirim Tawar Balik
                        </button>
                        {!activeEntry.thread.lastOfferByMe && (
                          <button
                            type="button"
                            onClick={() => {
                              onRejectOffer(activeEntry.thread.id);
                              setShowOfferTray(false);
                            }}
                            className="px-3 h-8 rounded-full border border-rose-500/35 text-rose-400 text-[11px] cursor-pointer hover:bg-rose-500/10"
                          >
                            Tolak
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onProposePrice(
                            activeEntry.thread.id,
                            parsedOfferAmount(activeEntry.thread.offerAmount)
                          );
                          setShowOfferTray(false);
                        }}
                        className="px-3.5 h-8 rounded-full bg-[#00a884] text-white text-[11px] font-semibold cursor-pointer hover:bg-[#029676]"
                      >
                        Ajukan Tawaran
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Quick Reply Strip */}
              <div
                className={`px-3 pt-2 pb-1 flex flex-wrap items-center gap-1.5 ${wa.composerBg}`}
              >
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() =>
                      onSendMessage(activeEntry.thread.id, qr, chatRole)
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] whitespace-nowrap border border-current/12 transition-colors cursor-pointer ${wa.chipIdle}`}
                  >
                    {qr}
                  </button>
                ))}
              </div>

              {activeBannedNotice && (
                <div className="px-3 py-2 text-[11px] bg-[#ff4b2f]/15 text-[#ff6b52] border-t border-[#ff4b2f]/30 flex items-center justify-between gap-2">
                  <span>{activeBannedNotice}</span>
                  {chatBannedWarning && !liveBannedWord ? (
                    <button
                      type="button"
                      onClick={() => setChatBannedWarning(null)}
                      className="underline text-[10px] shrink-0 cursor-pointer"
                    >
                      Tutup
                    </button>
                  ) : null}
                </div>
              )}

              {/* Authentic WA Bottom Composer Bar */}
              <form
                onSubmit={handleComposerSubmit}
                className={`px-3 py-2.5 border-t flex items-center gap-2 shrink-0 ${wa.composerBg}`}
              >
                <button
                  type="button"
                  onClick={() => setShowOfferTray((v) => !v)}
                  title="Kirim penawaran harga"
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    showOfferTray
                      ? "bg-[#00a884] text-white"
                      : `${wa.muted} ${wa.rowHover}`
                  }`}
                >
                  <Tag className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder={`Ketik pesan ke ${activeEntry.contact.name}...`}
                  className={`flex-1 h-10 rounded-full px-4 text-[13.5px] focus:outline-none ${wa.inputBg}`}
                />

                <button
                  type="submit"
                  disabled={!messageInput.trim() || Boolean(liveBannedWord)}
                  aria-label="Kirim pesan"
                  className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#029676] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Optional Right Contact Info Panel (WA Contact Info Drawer) */}
            {showContactInfo && (
              <aside
                className={`hidden lg:flex w-[290px] shrink-0 border-l flex-col h-full ${wa.infoPanel}`}
              >
                <div
                  className={`px-4 h-16 border-b flex items-center justify-between shrink-0 ${wa.header}`}
                >
                  <span className="text-[14px] font-semibold">Info Kontak</span>
                  <button
                    type="button"
                    onClick={() => setShowContactInfo(false)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${wa.rowHover}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  <div className="flex flex-col items-center text-center">
                    <div
                      className={`w-20 h-20 rounded-full font-display font-semibold text-[26px] flex items-center justify-center shadow-md ${getAvatarTone(
                        activeEntry.contact.name
                      )}`}
                    >
                      {activeEntry.contact.initials}
                    </div>
                    <h4 className="mt-3 text-[17px] font-semibold">
                      {activeEntry.contact.name}
                    </h4>
                    <p className={`text-[12px] mt-0.5 ${wa.muted}`}>
                      {activeEntry.contact.roleLabel} · {activeEntry.contact.city}
                    </p>
                    <span className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#00a884]/15 text-[#00a884] text-[10.5px] font-medium">
                      <ShieldCheck className="w-3 h-3" />
                      Akun Terverifikasi SECOND
                    </span>
                  </div>

                  <div className={`pt-4 border-t space-y-2 ${wa.rowDivider}`}>
                    <div className={`text-[11px] font-mono uppercase ${wa.muted}`}>
                      Ringkasan Obrolan
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className={`p-2.5 rounded-xl ${wa.searchBox}`}>
                        <div className="font-display text-[18px] font-semibold">
                          {activeEntry.thread.messages.length}
                        </div>
                        <div className={`text-[10.5px] ${wa.muted}`}>Pesan</div>
                      </div>
                      <div className={`p-2.5 rounded-xl ${wa.searchBox}`}>
                        <div className="font-display text-[18px] font-semibold">
                          {sameContactThreads.length}
                        </div>
                        <div className={`text-[10.5px] ${wa.muted}`}>Barang</div>
                      </div>
                    </div>
                  </div>

                  <div className={`pt-4 border-t space-y-2.5 ${wa.rowDivider}`}>
                    <div className={`text-[11px] font-mono uppercase ${wa.muted}`}>
                      Barang yang Pernah Dibahas ({sameContactThreads.length})
                    </div>
                    {sameContactThreads.map(({ thread }) => (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => handleOpenThread(thread.id)}
                        className={`w-full p-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                          thread.id === activeEntry.thread.id
                            ? wa.rowActive
                            : wa.rowHover
                        }`}
                      >
                        <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0">
                          <Image
                            src={thread.listingImage}
                            alt={thread.listingTitle}
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px] font-medium truncate">
                            {thread.listingTitle}
                          </div>
                          <div className="text-[11px] text-[#00a884] font-semibold">
                            {formatRupiah(thread.offerAmount)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
