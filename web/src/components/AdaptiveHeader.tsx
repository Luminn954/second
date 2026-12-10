"use client";

import { useEffect, useState } from "react";
import { ShoppingBag, User, X } from "lucide-react";
import BrandLogo from "@/components/BrandLogo";

interface AdaptiveHeaderProps {
  polarity: "dark" | "light";
  cartCount?: number;
  onOpenCart?: () => void;
  onOpenSellModal: () => void;
  onOpenLogin: () => void;
  onOpenAccount: () => void;
  onNavigate: (targetId: string) => void;
}

const NAV_ITEMS = [
  { label: "Katalog", target: "#katalog", tag: "01" },
  { label: "Cara Kerja", target: "#ekosistem", tag: "02" },
  { label: "Kurasi Pilihan", target: "#kurasi-motion", tag: "03" },
  { label: "Alur Transaksi", target: "#cerita", tag: "04" },
  { label: "Kontak", target: "#footer", tag: "05" },
];

export default function AdaptiveHeader({
  polarity,
  cartCount = 0,
  onOpenCart,
  onOpenSellModal,
  onOpenLogin,
  onOpenAccount,
  onNavigate,
}: AdaptiveHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("bekas_user_session");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name) setUserName(parsed.name);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const isDark = polarity === "dark";

  const handleLinkClick = (target: string) => {
    setMenuOpen(false);
    onNavigate(target);
  };

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 z-50 px-3.5 sm:px-8 lg:px-10 py-4 sm:py-5 flex items-center justify-between gap-2 pointer-events-none transition-colors duration-500"
      >
        {/* Brand Monogram */}
        <a
          href="#hero"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick("#hero");
          }}
          className={`pointer-events-auto inline-flex items-center gap-2 sm:gap-2.5 shrink-0 group transition-colors duration-500 ${
            isDark ? "text-white" : "text-[#111214]"
          }`}
        >
          <BrandLogo size={22} />
          <span className="font-display font-bold tracking-[-0.02em] text-[15px] sm:text-base">
            SECOND<sup className="text-[9px] ml-0.5 font-normal">®</sup>
          </span>
        </a>

        {/* Right Adaptive Action Cluster */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Dashboard Pill + Login / Signed-in User Pill */}
          {userName ? (
            <button
              type="button"
              onClick={onOpenAccount}
              title="Buka dasbor akun"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full font-mono text-[10px] tracking-[0.08em] uppercase border transition-all duration-300 cursor-pointer ${
                isDark
                  ? "border-white/25 bg-white/8 text-white hover:border-white/60"
                  : "border-[#111214]/25 bg-black/5 text-[#111214] hover:border-[#111214]"
              }`}
            >
              <User className="w-3 h-3 text-[#ff4b2f]" />
              <span className="max-w-[90px] truncate">{userName}</span>
              <span className="text-[9px] opacity-60">↗</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin}
              className={`hidden sm:inline-flex items-center px-3.5 h-9 rounded-full font-mono text-[10px] tracking-[0.08em] uppercase transition-all duration-300 cursor-pointer ${
                isDark
                  ? "text-white/85 hover:text-white hover:bg-white/10"
                  : "text-[#111214]/80 hover:text-[#111214] hover:bg-black/8"
              }`}
            >
              MASUK
            </button>
          )}

          {/* Cart Trigger with Live Badge */}
          {onOpenCart && (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Keranjang (${cartCount})`}
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition-all duration-300 cursor-pointer active:scale-95 ${
                isDark
                  ? "border-white/30 bg-white/[0.06] text-white hover:border-white"
                  : "border-[#111214]/30 bg-black/[0.05] text-[#111214] hover:border-[#111214]"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#d9432b] text-white font-mono text-[9px] font-medium flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </button>
          )}

          {/* Primary Solid Pill CTA */}
          <button
            type="button"
            onClick={onOpenSellModal}
            className={`px-3 sm:px-5 h-9 rounded-full font-mono text-[10px] sm:text-[11px] tracking-[0.06em] sm:tracking-[0.08em] uppercase font-medium whitespace-nowrap transition-all duration-300 cursor-pointer active:scale-95 ${
              isDark
                ? "bg-white text-[#111214] hover:bg-[#e6e4e2]"
                : "bg-[#111214] text-white hover:bg-[#272727]"
            }`}
          >
            JUAL BARANG
          </button>

          {/* Outlined Menu Pill */}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            className={`px-3 sm:px-4 h-9 rounded-full font-mono text-[10px] sm:text-[11px] tracking-[0.06em] sm:tracking-[0.08em] uppercase border transition-all duration-300 inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer active:scale-95 ${
              isDark
                ? "border-white/50 text-white hover:border-white hover:bg-white/10"
                : "border-[#111214]/45 text-[#111214] hover:border-[#111214] hover:bg-black/5"
            }`}
          >
            <span>MENU</span>
            <span className="text-xs leading-none">=</span>
          </button>
        </div>
      </header>

      {/* Backdrop */}
      <div
        onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 z-[60] bg-black/50 backdrop-blur-[2px] transition-opacity duration-500 ${
          menuOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Signature Trionn Crisp Pure-White Right Drawer */}
      <aside
        aria-hidden={!menuOpen}
        inert={!menuOpen}
        className={`fixed top-3 right-3 bottom-3 z-[70] w-[min(92vw,370px)] rounded-xl bg-white text-[#111214] shadow-2xl flex flex-col justify-between p-6 transition-transform duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          menuOpen ? "translate-x-0" : "translate-x-[110%]"
        }`}
      >
        {/* Top bar inside drawer matching Trionn screenshot */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenSellModal();
            }}
            className="px-4 h-9 rounded-full bg-[#111214] text-white font-mono text-[10px] tracking-[0.08em] uppercase hover:bg-[#272727] transition-colors cursor-pointer"
          >
            JUAL BARANG
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            className="px-3.5 h-9 rounded-full border border-[#111214]/40 text-[#111214] font-mono text-[10px] tracking-[0.08em] uppercase inline-flex items-center gap-1.5 hover:border-[#111214] transition-colors cursor-pointer"
          >
            <span>MENU</span>
            <X className="w-3 h-3" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="my-auto flex flex-col gap-3 pl-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.target}
              type="button"
              onClick={() => handleLinkClick(item.target)}
              className="group text-left flex items-baseline justify-between py-1.5 border-b border-black/6 hover:border-[#d9432b] transition-colors cursor-pointer"
            >
              <span className="text-[28px] sm:text-[32px] font-normal tracking-[-0.03em] text-[#111214]/65 group-hover:text-[#111214] group-hover:translate-x-2 transition-all duration-300">
                {item.label}
              </span>
              <span className="font-mono text-[10px] text-[#111214]/40 group-hover:text-[#d9432b] transition-colors">
                {item.tag}
              </span>
            </button>
          ))}
          {userName && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenAccount();
              }}
              className="group text-left flex items-baseline justify-between py-1.5 border-b border-black/6 hover:border-[#14b8a6] transition-colors cursor-pointer"
            >
              <span className="text-[28px] sm:text-[32px] font-normal tracking-[-0.03em] text-[#111214] group-hover:text-[#0f766e] group-hover:translate-x-2 transition-all duration-300">
                Dasbor Akun
              </span>
              <span className="font-mono text-[10px] text-[#0f766e]">06</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenLogin();
            }}
            className="group text-left flex items-baseline justify-between py-1.5 border-b border-black/6 hover:border-[#d9432b] transition-colors cursor-pointer"
          >
            <span className="text-[28px] sm:text-[32px] font-normal tracking-[-0.03em] text-[#d9432b] group-hover:translate-x-2 transition-all duration-300">
              {userName ? "Ganti Akun" : "Masuk / Daftar"}
            </span>
            <span className="font-mono text-[10px] text-[#d9432b]">
              {userName ? "07" : "06"}
            </span>
          </button>
        </nav>

        {/* Bottom metadata */}
        <div className="pt-4 border-t border-black/10 flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between font-mono text-[10px] tracking-[0.08em] uppercase text-[#111214]/55">
          <span>WEB PENGGUNA • JUAL BELI TERHUBUNG</span>
          <span className="text-[#d9432b]">TERHUBUNG APP PENGELOLA</span>
        </div>
      </aside>
    </>
  );
}
