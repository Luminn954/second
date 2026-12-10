"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  MapPin,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { MarketplaceListing, formatRupiah } from "@/data/marketplace";
import { DELIVERY_TAX_FEE, TRANSACTION_FEE } from "@/data/dashboard";
import {
  COURIER_FEES,
  CartCourier,
  CartEntry,
  CartPaymentMethod,
  DELIVERY_COURIERS,
  calculateFulfillmentTotals,
  getOrderJourneySteps,
} from "@/lib/cartStorage";
import { checkoutItemsToStore, getLivePlatformFees } from "@/lib/appStore";

interface CartDrawerProps {
  open: boolean;
  items: CartEntry[];
  isLoggedIn: boolean;
  balance?: number;
  onClose: () => void;
  onToggleItem: (id: string) => void;
  onToggleAll: () => void;
  onUpdateNote: (id: string, note: string) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onSelectForNego: (item: MarketplaceListing) => void;
  onExploreCatalog: () => void;
  onRequireLogin: () => void;
  onOpenDashboard: () => void;
  onCheckoutSelected: (ids: string[], summaryText?: string) => void;
}

export default function CartDrawer({
  open,
  items,
  isLoggedIn,
  balance = 0,
  onClose,
  onToggleItem,
  onToggleAll,
  onUpdateNote,
  onRemoveItem,
  onClearAll,
  onSelectForNego,
  onExploreCatalog,
  onRequireLogin,
  onOpenDashboard,
  onCheckoutSelected,
}: CartDrawerProps) {
  const [method, setMethod] = useState<"delivery" | "meetup">("delivery");
  const liveFees = getLivePlatformFees();
  const [courier, setCourier] = useState<CartCourier>("J&T");
  const [meetupPlace, setMeetupPlace] = useState("");
  const [payment, setPayment] = useState<CartPaymentMethod>("qris");
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    count: number;
    total: number;
    method: "delivery" | "meetup";
    detail: string;
    payLabel: string;
    codes: string[];
  } | null>(null);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    setReceipt(null);
    setCheckoutError(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected),
    [items]
  );
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const subtotal = useMemo(
    () => selectedItems.reduce((sum, x) => sum + x.price, 0),
    [selectedItems]
  );
  const {
    shippingTotal,
    taxTotal,
    feeTotal,
    grandTotal,
  } = calculateFulfillmentTotals(method, courier, selectedItems.length, subtotal);

  if (!open) return null;

  const handleCheckout = () => {
    if (selectedItems.length === 0) return;
    if (!isLoggedIn) {
      onRequireLogin();
      return;
    }
    const result = checkoutItemsToStore({
      items: selectedItems,
      fulfillment: method,
      courier,
      meetupPlace,
      paymentMethod: payment,
    });
    if (!result.ok) {
      setCheckoutError(result.error);
      return;
    }
    setCheckoutError(null);
    const place = meetupPlace.trim() || "Area Jakarta · Hari ini 19:00";
    const payLabel =
      payment === "saldo" ? "Saldo Dompet" : payment === "va" ? "Transfer VA" : "QRIS";
    setReceipt({
      count: selectedItems.length,
      total: result.total,
      method,
      detail: method === "meetup" ? place : courier,
      payLabel,
      codes: result.orders.map((o) => o.code),
    });
    onCheckoutSelected(
      selectedItems.map((x) => x.id),
      `${result.orders.length} pesanan (${result.orders.map((o) => o.code).join(", ")}) tercatat di Dashboard`
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[85] bg-black/65 backdrop-blur-xs flex justify-end"
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Keranjang belanja"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] h-full bg-[#111317] text-white border-l border-white/10 p-6 flex flex-col justify-between shadow-2xl"
      >
        {/* Header */}
        <div className="shrink-0">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div>
              <h2 className="font-display text-[24px] font-medium leading-none">
                Keranjang ({items.length})
              </h2>
              {items.length > 0 && !receipt && (
                <p className="text-[11.5px] text-white/55 mt-1">
                  {selectedItems.length} dari {items.length} barang dipilih
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup keranjang"
              className="w-8 h-8 rounded-full border border-white/15 hover:border-white/40 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {items.length > 0 && !receipt && (
            <div className="py-2.5 border-b border-white/10 flex items-center justify-between text-[12px]">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  className="accent-[#d9432b] w-4 h-4 cursor-pointer"
                />
                <span className="font-medium">Pilih Semua</span>
              </label>
              <button
                type="button"
                onClick={onClearAll}
                className="text-[11.5px] text-white/55 hover:text-[#ff6b52] transition-colors cursor-pointer"
              >
                Kosongkan
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {receipt ? (
            <div className="py-12 px-3 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-300">
                  {receipt.method === "meetup"
                    ? "DEAL KETEMUAN TERJADWAL"
                    : "PEMBAYARAN BERHASIL"}
                </span>
                <h3 className="text-[22px] font-medium tracking-[-0.02em]">
                  Checkout berhasil!
                </h3>
                <p className="text-[13px] text-white/65 leading-relaxed">
                  <strong>{receipt.count} barang</strong> total{" "}
                  <strong className="text-white">
                    {formatRupiah(receipt.total)}
                  </strong>{" "}
                  ({receipt.payLabel}) ·{" "}
                  {receipt.method === "meetup"
                    ? `Ketemuan di ${receipt.detail} · Pajak pengiriman Rp 0`
                    : `Delivery via ${receipt.detail} (termasuk pajak pengiriman ${formatRupiah(liveFees.delivery_tax_fee)} / transaksi)`}
                  .
                </p>
                {receipt.codes.length > 0 && (
                  <p className="font-mono text-[10.5px] text-emerald-300/90">
                    {receipt.codes.join(" · ")} · Postingan terjual otomatis dihapus
                  </p>
                )}
                <div className="pt-2 text-left rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/50 mb-1">
                      PROSES BARANG DARI PENJUAL → PEMBELI
                    </div>
                    <p className="text-[11px] text-white/55 mb-2.5 leading-snug">
                      Status perjalanan diperbarui penjual hingga sampai; kamu bisa pantau langsung di Pesanan.
                    </p>
                  <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                    {getOrderJourneySteps({
                      stage: receipt.method === "meetup" ? "DELIVERED" : "PAID",
                      settlementMode: "DIRECT",
                      fulfillmentMethod: receipt.method,
                      courier: receipt.detail,
                      meetupLocation: receipt.detail,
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
                              : "text-white/45"
                          }`}
                        >
                          {i + 1}. {step.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDashboard();
                  }}
                  className="w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13px] font-medium cursor-pointer"
                >
                  Lacak Pengiriman di Dashboard →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    onClose();
                  }}
                  className="w-full h-10 rounded-full border border-white/15 hover:border-white/40 text-[12.5px] font-medium cursor-pointer"
                >
                  Lanjut Belanja
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-14 px-4 text-center space-y-4">
              <div className="w-14 h-14 rounded-full border border-white/12 bg-white/[0.04] flex items-center justify-center mx-auto">
                <ShoppingBag className="w-6 h-6 text-white/55" />
              </div>
              <div className="space-y-1">
                <p className="text-[15px] font-medium">Keranjang masih kosong</p>
                <p className="text-[12.5px] text-white/55 leading-relaxed">
                  Tambahkan barang second incaranmu dari Katalog, otomatis tersinkron dengan Dashboard akunmu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExploreCatalog();
                }}
                className="w-full h-10 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[12.5px] font-medium cursor-pointer"
              >
                Jelajahi Katalog
              </button>
            </div>
          ) : (
            <div className="space-y-4 pb-3">
              <div className="divide-y divide-white/10">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className={`py-3.5 space-y-2.5 transition-opacity ${
                      item.selected ? "opacity-100" : "opacity-50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.title}`}
                        checked={item.selected}
                        onChange={() => onToggleItem(item.id)}
                        className="accent-[#d9432b] w-4 h-4 mt-1 shrink-0 cursor-pointer"
                      />
                      <img
                        src={item.image}
                        alt={item.title}
                        className="w-14 h-14 rounded-xl object-cover shrink-0 bg-black/40"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-medium leading-snug line-clamp-1">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-white/55 mt-0.5 truncate">
                          {item.seller} · {item.city} · {item.condition}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="font-display text-[14.5px] font-semibold tabular-nums">
                            {formatRupiah(item.price)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectForNego(item);
                              }}
                              className="px-2.5 h-6 rounded-full border border-white/15 hover:border-white/45 text-[10.5px] cursor-pointer"
                            >
                              Nego
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus ${item.title}`}
                              onClick={() => onRemoveItem(item.id)}
                              className="w-6 h-6 rounded-full border border-white/15 hover:bg-[#d9432b] hover:border-[#d9432b] flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={item.note || ""}
                      onChange={(e) => onUpdateNote(item.id, e.target.value)}
                      placeholder="Catatan untuk penjual (opsional)..."
                      className="w-full h-8 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11.5px] text-white placeholder:text-white/35 focus:outline-none focus:border-white/30"
                    />
                  </div>
                ))}
              </div>

              {/* Delivery / Payment options inside scroll area so item list never collapses */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-full border border-white/12 bg-white/[0.04]">
                  <button
                    type="button"
                    onClick={() => setMethod("delivery")}
                    className={`h-8 rounded-full text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      method === "delivery"
                        ? "bg-white text-[#111214]"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Delivery</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod("meetup")}
                    className={`h-8 rounded-full text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      method === "meetup"
                        ? "bg-white text-[#111214]"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Ketemuan</span>
                  </button>
                </div>

                {method === "meetup" ? (
                  <input
                    type="text"
                    value={meetupPlace}
                    onChange={(e) => setMeetupPlace(e.target.value)}
                    placeholder="Titik ketemuan (mis. Senopati · 19:00)"
                    className="w-full h-9 rounded-xl border border-white/12 bg-white/[0.04] px-3 text-[12px] text-white placeholder:text-white/40 focus:outline-none"
                  />
                ) : (
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-white/55">Kurir</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {DELIVERY_COURIERS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCourier(c)}
                          className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                            courier === c
                              ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                              : "border-white/12 text-white/60"
                          }`}
                        >
                          {c} · {COURIER_FEES[c] / 1000}rb
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="text-white/55">Bayar via</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {(
                      [
                        { id: "qris", label: "QRIS" },
                        { id: "va", label: "Transfer VA" },
                        ...(isLoggedIn
                          ? [{ id: "saldo" as const, label: "Saldo Dompet" }]
                          : []),
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setPayment(m.id);
                          setCheckoutError(null);
                        }}
                        className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                          payment === m.id
                            ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                            : "border-white/12 text-white/60"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                {isLoggedIn && payment === "saldo" && (
                  <div className="text-[11px] flex items-center justify-between px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04]">
                    <span className="text-white/55">Saldo Dompet</span>
                    <span
                      className={`font-medium tabular-nums ${
                        balance < grandTotal ? "text-[#ff6b52]" : "text-emerald-400"
                      }`}
                    >
                      {formatRupiah(balance)}
                    </span>
                  </div>
                )}
                {checkoutError && (
                  <p role="alert" className="text-[11.5px] font-medium text-[#ff6b52]">
                    {checkoutError}
                  </p>
                )}

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="text-white/55">
                      Subtotal ({selectedItems.length} barang)
                    </span>
                    <span className="tabular-nums">{formatRupiah(subtotal)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/55">
                      {method === "meetup"
                        ? "Ongkir (Ketemuan COD)"
                        : `Ongkir (${courier} × ${selectedItems.length})`}
                    </span>
                    <span className="tabular-nums">
                      {shippingTotal === 0 ? "Rp 0" : formatRupiah(shippingTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/55">
                      {method === "meetup"
                        ? "Pajak pengiriman (Ketemuan COD)"
                        : `Pajak pengiriman (${formatRupiah(liveFees.delivery_tax_fee)} × ${selectedItems.length})`}
                    </span>
                    <span className={`tabular-nums ${taxTotal > 0 ? "text-amber-300" : ""}`}>
                      {taxTotal === 0 ? "Rp 0" : formatRupiah(taxTotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/55">
                      Potongan transaksi ({formatRupiah(liveFees.transaction_fee)} ×{" "}
                      {selectedItems.length})
                    </span>
                    <span className="tabular-nums text-[#ff6b52]">
                      {formatRupiah(feeTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Compact Always-Visible Sticky Checkout Bar */}
        {items.length > 0 && !receipt && (
          <div className="shrink-0 pt-3 mt-2 border-t border-white/10 space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-[12.5px] text-white/60">Total Pembayaran</span>
              <strong className="font-display text-[20px] tabular-nums">
                {formatRupiah(grandTotal)}
              </strong>
            </div>

            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={handleCheckout}
              className="w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13px] font-medium cursor-pointer transition-colors"
            >
              {selectedItems.length === 0
                ? "Pilih minimal 1 barang"
                : !isLoggedIn
                ? `Masuk untuk Checkout (${selectedItems.length} barang)`
                : method === "meetup"
                ? `Konfirmasi Ketemuan (${selectedItems.length})`
                : `Bayar (${selectedItems.length} barang)`}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
