"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Heart,
  Lock,
  MapPin,
  Send,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  ConditionGrade,
  ListingCategory,
  MarketplaceListing,
  formatRupiah,
} from "@/data/marketplace";
import {
  DashboardTarget,
  checkoutItemsToStore,
  processAndCompressPhotoFile,
  publishListingToStore,
  readBalance,
  upsertNegoThreadInStore,
} from "@/lib/appStore";
import {
  COURIER_FEES,
  CartCourier,
  CartPaymentMethod,
  DELIVERY_COURIERS,
  calculateFulfillmentTotals,
  getOrderJourneySteps,
} from "@/lib/cartStorage";
import {
  DELIVERY_TAX_FEE,
  POSTING_FEE,
  TRANSACTION_FEE,
} from "@/data/dashboard";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useDialogAccessibility(
  open: boolean,
  onClose: () => void,
  onEscape?: () => void,
) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
    onEscapeRef.current = onEscape;
  }, [onClose, onEscape]);

  useEffect(() => {
    if (!open) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialog = dialogRef.current;
    dialog?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onEscapeRef.current?.();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const currentDialog = dialogRef.current;
      if (!currentDialog) return;

      const focusable = Array.from(
        currentDialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (!first || !last) {
        event.preventDefault();
        currentDialog.focus();
      } else if (
        event.shiftKey &&
        (active === first ||
          active === currentDialog ||
          !currentDialog.contains(active))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (active === last ||
          active === currentDialog ||
          !currentDialog.contains(active))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  return dialogRef;
}

interface NegoModalProps {
  listing: MarketplaceListing | null;
  inCart?: boolean;
  saved?: boolean;
  isLoggedIn?: boolean;
  balance?: number;
  onAddToCart?: (item: MarketplaceListing) => void;
  onToggleSave?: (id: string) => void;
  onOpenCart?: () => void;
  onRequireLogin?: (intent?: "sell" | "dashboard" | "cart") => void;
  onOpenDashboardTarget?: (target: DashboardTarget) => void;
  onDealComplete?: (msg: string) => void;
  onClose: () => void;
}

export function NegoModal({
  listing,
  inCart = false,
  saved = false,
  isLoggedIn = false,
  balance = 0,
  onAddToCart,
  onToggleSave,
  onOpenCart,
  onRequireLogin,
  onOpenDashboardTarget,
  onDealComplete,
  onClose,
}: NegoModalProps) {
  const [offerAmount, setOfferAmount] = useState(0);
  const [status, setStatus] = useState<
    "idle" | "chatting" | "accepted" | "reserved"
  >("idle");
  const [chatMsgs, setChatMsgs] = useState<
    { sender: "buyer" | "seller"; text: string }[]
  >([]);
  const [chatDraft, setChatDraft] = useState("");
  const [fulfillment, setFulfillment] = useState<"delivery" | "meetup">("delivery");
  const [courier, setCourier] = useState<CartCourier>("J&T");
  const [meetupPlace, setMeetupPlace] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<CartPaymentMethod>("qris");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [orderCode, setOrderCode] = useState<string | null>(null);
  const [checkoutErr, setCheckoutErr] = useState<string | null>(null);
  const dialogRef = useDialogAccessibility(Boolean(listing), onClose);

  useEffect(() => {
    if (listing) {
      setOfferAmount(Math.round(listing.price * 0.92));
      setStatus("idle");
      setChatMsgs([]);
      setChatDraft("");
      setFulfillment("delivery");
      setCourier("J&T");
      setMeetupPlace("");
      setPaymentMethod("qris");
      setThreadId(null);
      setOrderCode(null);
      setCheckoutErr(null);
    }
  }, [listing]);

  if (!listing) return null;

  const persistChat = (
    msgs: { sender: "buyer" | "seller"; text: string }[],
    amt: number,
    offerState: "PENDING" | "COUNTERED" | "ACCEPTED"
  ) => {
    const savedThread = upsertNegoThreadInStore({
      item: listing,
      offerAmount: amt,
      offerState,
      messages: msgs,
    });
    setThreadId(savedThread.id);
  };

  const handleSubmitOffer = () => {
    if (offerAmount === listing.minOffer) {
      const agreedMsgs: { sender: "buyer" | "seller"; text: string }[] = [
        {
          sender: "buyer",
          text: `Halo kak, saya ambil pas di harga net ${formatRupiah(offerAmount)}.`,
        },
        {
          sender: "seller",
          text: `Siap kak! Harga pas ${formatRupiah(offerAmount)} disepakati dan siap checkout escrow.`,
        },
      ];
      setChatMsgs(agreedMsgs);
      persistChat(agreedMsgs, offerAmount, "ACCEPTED");
      setStatus("accepted");
      return;
    }
    const rel =
      offerAmount < listing.minOffer
        ? `di bawah harga net (${formatRupiah(listing.minOffer)})`
        : `di atas harga net (${formatRupiah(listing.minOffer)})`;
    const nextMsgs: { sender: "buyer" | "seller"; text: string }[] = [
      {
        sender: "buyer",
        text: `Halo kak, boleh nego di ${formatRupiah(offerAmount)}?`,
      },
      {
        sender: "seller",
        text: `Harga net / pas saya di ${formatRupiah(listing.minOffer)} ya kak. Karena tawaran ${rel}, yuk kita obrolin & tentukan harga sepakat di chat ini!`,
      },
    ];
    setChatMsgs(nextMsgs);
    persistChat(nextMsgs, offerAmount, offerAmount < listing.minOffer ? "COUNTERED" : "PENDING");
    setStatus("chatting");
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    const msg = chatDraft.trim();
    const numMatch = msg.replace(/\./g, "").match(/\d{5,}/);
    const nextPrice = numMatch ? Number(numMatch[0]) : offerAmount;
    if (numMatch) setOfferAmount(nextPrice);
    const nextMsgs: { sender: "buyer" | "seller"; text: string }[] = [
      ...chatMsgs,
      { sender: "buyer", text: msg },
      {
        sender: "seller",
        text: `Oke kak, kalau sepakat di ${formatRupiah(nextPrice)} + potongan transaksi ${formatRupiah(TRANSACTION_FEE)}, saya kunci harganya sekarang ya!`,
      },
    ];
    setChatMsgs(nextMsgs);
    persistChat(nextMsgs, nextPrice, "PENDING");
    setChatDraft("");
  };

  const handleReserveCheckout = (overridePrice?: number) => {
    if (!isLoggedIn) {
      if (onRequireLogin) {
        onClose();
        onRequireLogin();
      }
      return;
    }
    const finalAmt = overridePrice ?? offerAmount;
    const res = checkoutItemsToStore({
      items: [{ ...listing, finalAmount: finalAmt }],
      fulfillment,
      courier,
      meetupPlace,
      paymentMethod,
    });
    if (!res.ok) {
      setCheckoutErr(res.error);
      return;
    }
    if (overridePrice !== undefined) setOfferAmount(finalAmt);
    setCheckoutErr(null);
    setOrderCode(res.orders[0]?.code || null);
    setStatus("reserved");
    onDealComplete?.(
      `"${listing.title}" terjual (${res.orders[0]?.code || "Escrow"}) • postingan dihapus`
    );
  };

  const activeTotals = calculateFulfillmentTotals(
    fulfillment,
    courier,
    1,
    offerAmount
  );

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nego-dialog-title"
        tabIndex={-1}
        className="w-full max-w-2xl rounded-2xl bg-[#111214] text-white border border-white/12 overflow-hidden shadow-2xl"
      >
        {/* Top Image Strip */}
        <div className="relative h-52 sm:h-60 w-full bg-black">
          <img
            src={listing.image}
            alt={listing.title}
            className="w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111214] via-transparent to-black/40" />
          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(listing.id)}
              aria-label={saved ? "Hapus dari favorit" : "Simpan ke favorit"}
              className={`absolute top-4 right-14 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                saved
                  ? "bg-[#d9432b] text-white"
                  : "bg-black/60 text-white hover:bg-white hover:text-[#111214]"
              }`}
            >
              <Heart className="w-4 h-4" fill={saved ? "currentColor" : "none"} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/60 text-white hover:bg-white hover:text-[#111214] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-6 right-6 flex items-end justify-between gap-4">
            <div>
              <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#ff4b2f]">
                {listing.category} • {listing.condition}
              </span>
              <h3
                id="nego-dialog-title"
                className="text-[22px] sm:text-[26px] tracking-[-0.03em] font-medium leading-tight mt-0.5"
              >
                {listing.title}
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-white/75 shrink-0">
              <MapPin className="w-3 h-3" />
              {listing.city}
            </span>
          </div>
        </div>

        {/* Details & Live Nego Simulator */}
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/50 block">
                HARGA PENJUAL ({listing.seller})
              </span>
              <div className="flex items-baseline gap-3">
                <span className="font-display text-[26px] font-semibold tracking-[-0.03em]">
                  {formatRupiah(listing.price)}
                </span>
                <span className="text-[12px] text-[#2dd4bf] tabular-nums">
                  Net {formatRupiah(listing.minOffer)}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/8 font-mono text-[10px] uppercase tracking-[0.08em] text-white/85">
              <ShieldCheck className="w-3.5 h-3.5 text-[#ff4b2f]" />
              POTONGAN {formatRupiah(TRANSACTION_FEE)} · PAJAK KURIR {formatRupiah(DELIVERY_TAX_FEE)}
            </span>
          </div>

          <div className="rounded-xl bg-white/[0.04] border border-white/8 p-4 text-[13px] text-white/75 space-y-1">
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/45">
              CATATAN KONDISI &amp; MINUS
            </div>
            <p>{listing.conditionNotes}</p>
          </div>

          {/* Interactive Offer / Chat / Escrow State */}
          {status === "reserved" ? (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-emerald-300 font-mono text-[11px] uppercase tracking-[0.1em]">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  {fulfillment === "meetup"
                    ? "DEAL KETEMUAN (COD) TERJADWAL"
                    : "PESANAN ESCROW TERCATAT"}
                </span>
                {orderCode && <span>{orderCode}</span>}
              </div>
              <p className="text-[13px] text-white/80">
                Harga kesepakatan{" "}
                <strong className="text-white">
                  {formatRupiah(offerAmount)}
                </strong>{" "}
                + potongan transaksi{" "}
                <strong className="text-white">
                  {formatRupiah(TRANSACTION_FEE)}
                </strong>{" "}
                {fulfillment === "meetup"
                  ? `(Ongkir Rp 0 · Pajak Rp 0) · Total ${formatRupiah(activeTotals.grandTotal)} · Ketemuan di ${meetupPlace.trim() || `Area ${listing.city}`}`
                  : `+ ongkir ${courier} (${formatRupiah(COURIER_FEES[courier])}) + pajak pengiriman (${formatRupiah(DELIVERY_TAX_FEE)}) = Total ${formatRupiah(activeTotals.grandTotal)} · Tercatat ke Transaksi & Dompet`}
                . Postingan barang ini otomatis dihapus karena sudah terjual.
              </p>
              <div className="rounded-lg border border-white/10 bg-black/25 p-3 space-y-2">
                <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/55">
                  PROSES BARANG DARI PENJUAL → PEMBELI
                </div>
                <p className="text-[11px] text-white/55 leading-snug">
                  Pembaruan pengiriman dilakukan penjual; pantau status perjalananmu di Dashboard Pesanan.
                </p>
                <div className="grid grid-cols-4 gap-2 text-[10.5px]">
                  {getOrderJourneySteps({
                    stage: fulfillment === "meetup" ? "DELIVERED" : "PAID_IN_ESCROW",
                    fulfillmentMethod: fulfillment,
                    courier,
                    meetupLocation: meetupPlace.trim() || `Area ${listing.city}`,
                  }).map((step, i) => (
                    <div key={step.label} className="space-y-1">
                      <div
                        className={`h-1 rounded-full ${
                          step.status === "done"
                            ? "bg-emerald-400"
                            : step.status === "current"
                            ? "bg-[#d9432b]"
                            : "bg-white/15"
                        }`}
                      />
                      <div
                        className={`font-medium leading-tight ${
                          step.status === "done"
                            ? "text-emerald-300"
                            : step.status === "current"
                            ? "text-[#ff6b52]"
                            : "text-white/50"
                        }`}
                      >
                        {i + 1}. {step.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {onOpenDashboardTarget && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDashboardTarget({ tab: "transaksi", txSub: "pesanan" });
                  }}
                  className="px-4 h-9 rounded-full bg-white text-[#111214] font-mono text-[10.5px] uppercase tracking-[0.08em] font-medium hover:bg-[#e6e4e2] cursor-pointer"
                >
                  Lacak Pengiriman di Dashboard →
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-white/60">
                <span>TAWAR HARGA (NET PENJUAL: {formatRupiah(listing.minOffer)})</span>
                <span className="text-white text-xs tabular-nums">
                  {formatRupiah(offerAmount)}
                </span>
              </div>
              <input
                type="range"
                aria-label="Harga penawaran simulasi"
                min={Math.round(listing.price * 0.55)}
                max={Math.round(listing.price * 1.1)}
                step={50000}
                value={offerAmount}
                onChange={(e) => {
                  setOfferAmount(Number(e.target.value));
                  if (status === "accepted") setStatus("idle");
                }}
                className="w-full accent-[#d9432b] cursor-pointer"
              />

              {status === "chatting" && (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5">
                  <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                    {chatMsgs.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex ${
                          m.sender === "buyer" ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-3 py-2 text-[12px] leading-relaxed ${
                            m.sender === "buyer"
                              ? "bg-white text-[#111214]"
                              : "bg-white/10 text-white/90"
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendChat} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Chat penjual / ketik nominal kesepakatan..."
                      className="flex-1 h-9 rounded-full bg-black/40 border border-white/15 px-3.5 text-[12px] text-white placeholder:text-white/40 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Kirim pesan nego"
                      className="w-9 h-9 rounded-full bg-white text-[#111214] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setOfferAmount(listing.minOffer);
                        persistChat(
                          [
                            ...chatMsgs,
                            {
                              sender: "buyer",
                              text: `Saya sepakat ambil harga net ${formatRupiah(listing.minOffer)}.`,
                            },
                          ],
                          listing.minOffer,
                          "ACCEPTED"
                        );
                        setStatus("accepted");
                      }}
                      className="px-3 h-7 rounded-full border border-white/20 text-[11px] text-white/85 hover:border-white cursor-pointer"
                    >
                      Ambil Harga Net ({formatRupiah(listing.minOffer)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        persistChat(
                          [
                            ...chatMsgs,
                            {
                              sender: "buyer",
                              text: `Sepakat di harga ${formatRupiah(offerAmount)} kak.`,
                            },
                          ],
                          offerAmount,
                          "ACCEPTED"
                        );
                        setStatus("accepted");
                      }}
                      className="px-3 h-7 rounded-full bg-[#d9432b] text-white text-[11px] font-medium cursor-pointer"
                    >
                      Sepakati {formatRupiah(offerAmount)}
                    </button>
                    {isLoggedIn && onOpenDashboardTarget && threadId && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenDashboardTarget({
                            tab: "transaksi",
                            txSub: "nego",
                            threadId,
                          });
                        }}
                        className="ml-auto px-3 h-7 rounded-full border border-[#2dd4bf]/40 text-[#2dd4bf] text-[10.5px] hover:bg-[#2dd4bf]/10 cursor-pointer"
                      >
                        Lanjut di Dashboard Chat →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {status === "accepted" && (
                <div className="space-y-2.5">
                  <div className="text-[12.5px] text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 rounded-lg px-3.5 py-2.5">
                    Harga sepakat <strong>{formatRupiah(offerAmount)}</strong> siap diproses (+ potongan transaksi{" "}
                    <strong>{formatRupiah(TRANSACTION_FEE)}</strong>
                    {fulfillment === "delivery"
                      ? ` + ongkir ${courier} ${formatRupiah(COURIER_FEES[courier])} + pajak pengiriman ${formatRupiah(DELIVERY_TAX_FEE)}`
                      : " · bebas pajak pengiriman"}
                    ). Pilih cara deal:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFulfillment("delivery")}
                      className={`h-9 rounded-full border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        fulfillment === "delivery"
                          ? "bg-white text-[#111214] border-white"
                          : "border-white/20 text-white/75 hover:border-white/50"
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Delivery (Kurir)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFulfillment("meetup")}
                      className={`h-9 rounded-full border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        fulfillment === "meetup"
                          ? "bg-white text-[#111214] border-white"
                          : "border-white/20 text-white/75 hover:border-white/50"
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Ketemuan (COD)</span>
                    </button>
                  </div>
                  {fulfillment === "meetup" ? (
                    <input
                      type="text"
                      value={meetupPlace}
                      onChange={(e) => setMeetupPlace(e.target.value)}
                      placeholder={`Titik ketemuan (mis. Area ${listing.city} · 19:00)`}
                      className="w-full h-9 rounded-xl bg-black/40 border border-white/15 px-3.5 text-[12px] text-white placeholder:text-white/40 focus:outline-none"
                    />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] pt-0.5">
                      <span className="text-white/55">
                        Kurir (+pajak {formatRupiah(DELIVERY_TAX_FEE)})
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {DELIVERY_COURIERS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setCourier(c)}
                            className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                              courier === c
                                ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                                : "border-white/20 text-white/65"
                            }`}
                          >
                            {c} · {COURIER_FEES[c] / 1000}rb
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {isLoggedIn && (
                    <div className="flex items-center justify-between gap-2 text-[11.5px] pt-0.5">
                      <span className="text-white/55">Bayar via</span>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { id: "qris", label: "QRIS" },
                            { id: "va", label: "Transfer VA" },
                            { id: "saldo", label: `Saldo (${formatRupiah(balance)})` },
                          ] as const
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => {
                              setPaymentMethod(pm.id);
                              setCheckoutErr(null);
                            }}
                            className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                              paymentMethod === pm.id
                                ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                                : "border-white/20 text-white/65"
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {checkoutErr && (
                    <p role="alert" className="text-[11.5px] font-medium text-[#ff6b52]">
                      {checkoutErr}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {status !== "accepted" ? (
                  <button
                    type="button"
                    onClick={handleSubmitOffer}
                    className="flex-1 py-3 px-5 rounded-full bg-white text-[#111214] font-mono text-[11px] tracking-[0.08em] uppercase font-medium hover:bg-[#e6e4e2] transition-colors cursor-pointer"
                  >
                    {status === "chatting" ? "UPDATE TAWARAN DI CHAT" : "AJUKAN NEGO & CHAT"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleReserveCheckout()}
                    className="flex-1 py-3 px-5 rounded-full bg-[#d9432b] text-white font-mono text-[11px] tracking-[0.08em] uppercase font-medium hover:bg-[#ff4b2f] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {!isLoggedIn
                      ? "MASUK UNTUK CHECKOUT"
                      : fulfillment === "meetup"
                      ? `DEAL KETEMUAN (${formatRupiah(activeTotals.grandTotal)})`
                      : `DELIVERY ${courier} (${formatRupiah(activeTotals.grandTotal)})`}
                  </button>
                )}

                {onAddToCart && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isLoggedIn) {
                        onClose();
                        if (onRequireLogin) onRequireLogin("cart");
                        else onAddToCart(listing);
                        return;
                      }
                      if (inCart && onOpenCart) {
                        onClose();
                        onOpenCart();
                      } else {
                        onAddToCart(listing);
                      }
                    }}
                    className={`py-3 px-4 rounded-full border font-mono text-[11px] tracking-[0.08em] uppercase inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isLoggedIn && inCart
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        : "border-white/25 text-white hover:border-white"
                    }`}
                  >
                    {isLoggedIn && inCart ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>KERANJANG</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>+ KERANJANG</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOfferAmount(listing.price);
                    handleReserveCheckout(listing.price);
                  }}
                  className="py-3 px-5 rounded-full border border-white/25 text-white font-mono text-[11px] tracking-[0.08em] uppercase hover:border-white transition-colors cursor-pointer"
                >
                  {isLoggedIn ? "BELI LANGSUNG" : "MASUK & BELI"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SellModalProps {
  open: boolean;
  onPublished?: (title: string) => void;
  onViewInDashboard?: () => void;
  onClose: () => void;
}

export function SellModal({
  open,
  onPublished,
  onViewInDashboard,
  onClose,
}: SellModalProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ListingCategory>("Elektronik");
  const [condition, setCondition] = useState<ConditionGrade>("Sangat Baik");
  const [price, setPrice] = useState("2500000");
  const [netPrice, setNetPrice] = useState("2250000");
  const [negotiable, setNegotiable] = useState(true);
  const [photoData, setPhotoData] = useState<string | null>(null);
  const [photoMeta, setPhotoMeta] = useState<string>("");
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [publishedBalance, setPublishedBalance] = useState<number | null>(null);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoZoneRef = useRef<HTMLDivElement | null>(null);

  const liveBalance = open ? readBalance() : 0;

  const resetAndClose = () => {
    setSubmitted(false);
    setTitle("");
    setPhotoData(null);
    setPhotoMeta("");
    setPhotoError(null);
    setSubmitError(null);
    setPublishedBalance(null);
    setIsDraggingPhoto(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    onClose();
  };
  const dialogRef = useDialogAccessibility(open, resetAndClose);

  if (!open) return null;

  const processPhotoFile = async (file: File | undefined | null) => {
    if (!file) return;
    try {
      const { dataUrl, meta } = await processAndCompressPhotoFile(file);
      setPhotoData(dataUrl);
      setPhotoMeta(meta);
      setPhotoError(null);
      setSubmitError(null);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "Gagal membaca file foto."
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoData) {
      setPhotoError("Foto barang wajib diunggah sebelum menayangkan iklan.");
      photoZoneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const res = publishListingToStore({
      title: title.trim() || "Barang Preloved",
      category,
      condition,
      price: Number(price) || 2500000,
      netPrice: Number(netPrice) || Math.round((Number(price) || 2500000) * 0.9),
      negotiable,
      photo: photoData,
    });
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    setSubmitError(null);
    setPublishedBalance(res.balance);
    setSubmitted(true);
    onPublished?.(res.listing.title);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={resetAndClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sell-dialog-title"
        tabIndex={-1}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#e6e4e2] text-[#111214] p-6 sm:p-7 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/10">
          <div>
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#d9432b]">
              SECOND® · TERSINKRON KE TOKO &amp; KATALOG
            </span>
            <h3
              id="sell-dialog-title"
              className="text-[26px] tracking-[-0.03em] font-medium leading-tight mt-1"
            >
              Pasang iklan barang second
            </h3>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Tutup form jual"
            className="w-8 h-8 rounded-full bg-black/8 hover:bg-black/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-4">
            {photoData && (
              <div className="relative mx-auto w-full max-w-[260px] aspect-[16/10] rounded-xl overflow-hidden border border-black/12 shadow-sm">
                <img
                  src={photoData}
                  alt={title || "Foto barang"}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-white font-mono text-[9px] uppercase tracking-[0.1em]">
                  FOTO TERLAMPIR
                </span>
              </div>
            )}
            <div className="w-11 h-11 rounded-full bg-[#111214] text-white flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-5 h-5 text-[#ff4b2f]" />
            </div>
            <div className="space-y-1.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#d9432b]">
                AKTIF DI KATALOG &amp; TOKO SAYA
              </span>
              <h4 className="text-[22px] tracking-[-0.02em] font-medium">
                Iklan resmi ditayangkan!
              </h4>
              <p className="text-[13px] text-[#111214]/70 max-w-sm mx-auto">
                <strong>{title || "Barang Preloved"}</strong> (
                {formatRupiah(Number(price) || 0)} · Net{" "}
                {formatRupiah(negotiable ? Number(netPrice) || 0 : Number(price) || 0)}
                ) sudah tayang di Landing Page, Beranda, &amp; Toko Saya. Potongan{" "}
                <strong>{formatRupiah(POSTING_FEE)}</strong> sudah dicatat di Dompet
                {publishedBalance !== null
                  ? ` (sisa saldo ${formatRupiah(publishedBalance)})`
                  : ""}
                .
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {onViewInDashboard && (
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    onViewInDashboard();
                  }}
                  className="px-5 py-2.5 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white font-mono text-[11px] tracking-[0.08em] uppercase cursor-pointer"
                >
                  LIHAT DI TOKO SAYA →
                </button>
              )}
              <button
                type="button"
                onClick={resetAndClose}
                className="px-5 py-2.5 rounded-full bg-[#111214] text-white font-mono text-[11px] tracking-[0.08em] uppercase cursor-pointer"
              >
                TUTUP
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Mandatory Photo Upload */}
            <div ref={photoZoneRef}>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="sell-photo-input"
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65"
                >
                  FOTO BARANG YANG DIJUAL
                </label>
                <span className="px-2 py-0.5 rounded-full bg-[#d9432b]/12 text-[#d9432b] font-mono text-[9px] font-medium uppercase tracking-[0.1em]">
                  WAJIB
                </span>
              </div>
              <input
                ref={fileInputRef}
                id="sell-photo-input"
                type="file"
                accept="image/*"
                onChange={(e) => processPhotoFile(e.target.files?.[0])}
                className="sr-only"
              />
              {photoData ? (
                <div className="relative rounded-xl overflow-hidden border border-black/15 bg-black/5">
                  <img
                    src={photoData}
                    alt="Preview foto barang"
                    className="w-full h-40 object-cover"
                  />
                  <div className="px-3 py-2 bg-white/95 border-t border-black/10 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] text-[#111214]/75 truncate">
                      {photoMeta}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-full bg-black/8 hover:bg-black/15 text-[10.5px] font-medium cursor-pointer"
                      >
                        Ganti Foto
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus foto barang"
                        onClick={() => {
                          setPhotoData(null);
                          setPhotoMeta("");
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="w-7 h-7 rounded-full bg-black/8 hover:bg-[#d9432b] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingPhoto(true);
                  }}
                  onDragLeave={() => setIsDraggingPhoto(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingPhoto(false);
                    processPhotoFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                    photoError
                      ? "border-[#d9432b] bg-[#d9432b]/8"
                      : isDraggingPhoto
                      ? "border-[#111214] bg-white"
                      : "border-black/20 bg-white/75 hover:border-[#111214]/55 hover:bg-white"
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-black/8 text-[#111214] flex items-center justify-center mx-auto mb-2">
                    <Camera className="w-4 h-4" />
                  </div>
                  <p className="text-[13px] font-medium text-[#111214]">
                    Unggah foto barang yang mau dijual
                  </p>
                  <p className="text-[11.5px] text-[#111214]/60 mt-0.5">
                    Klik pilih file atau seret foto ke sini · JPG, PNG, WEBP (maks. 5 MB)
                  </p>
                </div>
              )}
              {photoError && (
                <p role="alert" className="mt-1.5 text-[12px] font-medium text-[#d9432b]">
                  {photoError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="sell-title"
                className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65 mb-1.5"
              >
                NAMA BARANG
              </label>
              <input
                type="text"
                id="sell-title"
                required
                placeholder="Contoh: Sony WH-1000XM5 Mulus Lengkap Dus"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg bg-white border border-black/12 px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#111214]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sell-category"
                  className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65 mb-1.5"
                >
                  KATEGORI
                </label>
                <select
                  id="sell-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ListingCategory)}
                  className="w-full rounded-lg bg-white border border-black/12 px-3 py-2.5 text-[13.5px] focus:outline-none focus:border-[#111214]"
                >
                  <option>Elektronik</option>
                  <option>Fashion</option>
                  <option>Furnitur</option>
                  <option>Hobi</option>
                  <option>Otomotif</option>
                  <option>Olahraga</option>
                  <option>Koleksi</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="sell-condition"
                  className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65 mb-1.5"
                >
                  KONDISI BARANG
                </label>
                <select
                  id="sell-condition"
                  value={condition}
                  onChange={(e) =>
                    setCondition(e.target.value as ConditionGrade)
                  }
                  className="w-full rounded-lg bg-white border border-black/12 px-3 py-2.5 text-[13.5px] focus:outline-none focus:border-[#111214]"
                >
                  <option value="Seperti Baru">Seperti Baru</option>
                  <option value="Sangat Baik">Sangat Baik</option>
                  <option value="Baik">Baik</option>
                  <option value="Layak Pakai">Layak Pakai</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sell-price"
                  className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65 mb-1.5"
                >
                  HARGA JUAL (RP)
                </label>
                <input
                  type="number"
                  id="sell-price"
                  min={10000}
                  step={1000}
                  required
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    const v = Number(e.target.value) || 0;
                    if (v > 0) setNetPrice(String(Math.round(v * 0.9)));
                  }}
                  className="w-full rounded-lg bg-white border border-black/12 px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#111214]"
                />
              </div>

              <div>
                <label
                  htmlFor="sell-net-price"
                  className="block font-mono text-[10px] uppercase tracking-[0.1em] text-[#111214]/65 mb-1.5"
                >
                  HARGA NET / PAS (RP)
                </label>
                <input
                  type="number"
                  id="sell-net-price"
                  min={10000}
                  step={1000}
                  disabled={!negotiable}
                  required={negotiable}
                  value={negotiable ? netPrice : price}
                  onChange={(e) => setNetPrice(e.target.value)}
                  className="w-full rounded-lg bg-white border border-black/12 px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#111214] disabled:opacity-55"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 rounded-lg bg-white/70 border border-black/10 px-3.5 py-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={negotiable}
                onChange={(e) => setNegotiable(e.target.checked)}
                className="accent-[#d9432b] w-4 h-4"
              />
              <span className="font-mono text-[10px] uppercase tracking-[0.08em]">
                AKTIFKAN NEGO &amp; CHAT HARGA
              </span>
            </label>

            <div className="rounded-xl bg-white/80 border border-black/10 px-3.5 py-2.5 text-[12px] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[#111214]/65">Potongan posting jualan</span>
                <strong className="text-[#d9432b] tabular-nums">{formatRupiah(POSTING_FEE)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#111214]/65">Potongan setiap transaksi</span>
                <strong className="tabular-nums">{formatRupiah(TRANSACTION_FEE)}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#111214]/65">Pajak pengiriman (Kurir)</span>
                <strong className="tabular-nums">{formatRupiah(DELIVERY_TAX_FEE)}</strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-black/8">
                <span className="text-[#111214]/65">Sisa saldo Dompet setelah tayang</span>
                <strong className="tabular-nums">
                  {formatRupiah(Math.max(0, liveBalance - POSTING_FEE))}
                </strong>
              </div>
            </div>
            {submitError && (
              <p role="alert" className="text-[12px] font-medium text-[#d9432b]">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-full bg-[#111214] text-white font-mono text-[11px] tracking-[0.1em] uppercase hover:bg-[#d9432b] transition-colors cursor-pointer"
            >
              TAYANGKAN IKLAN (-{formatRupiah(POSTING_FEE)}) →
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
