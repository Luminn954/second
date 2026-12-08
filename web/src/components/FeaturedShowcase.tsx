"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Check,
  Heart,
  ArrowLeft,
  ArrowRight,
  Play,
  Pause,
} from "lucide-react";
import {
  FEATURED_LISTINGS,
  MarketplaceListing,
  formatRupiah,
} from "@/data/marketplace";
import {
  EMPTY_SOLD_REGISTRY,
  SoldRegistry,
  isItemSold,
} from "@/lib/soldStorage";

interface FeaturedShowcaseProps {
  searchQuery: string;
  items?: MarketplaceListing[];
  cartIds?: string[];
  savedIds?: string[];
  soldRegistry?: SoldRegistry;
  onAddToCart?: (item: MarketplaceListing) => void;
  onToggleSave?: (id: string) => void;
  onClearSearch: () => void;
  onSelectListing: (item: MarketplaceListing) => void;
  onOpenSellModal: () => void;
}

const CATEGORIES = [
  "Semua",
  "Elektronik",
  "Fashion",
  "Furnitur",
  "Hobi",
  "Otomotif",
  "Olahraga",
  "Koleksi",
] as const;

export default function FeaturedShowcase({
  searchQuery,
  items = FEATURED_LISTINGS,
  cartIds = [],
  savedIds = [],
  soldRegistry = EMPTY_SOLD_REGISTRY,
  onAddToCart,
  onToggleSave,
  onClearSearch,
  onSelectListing,
  onOpenSellModal,
}: FeaturedShowcaseProps) {
  const [activeCategory, setActiveCategory] =
    useState<(typeof CATEGORIES)[number]>("Semua");
  const [autoSlide, setAutoSlide] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(12);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const isHoveringRef = useRef(false);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startLeft: 0,
  });

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase("id-ID");
  const filtered = items.filter((item) => {
    if (isItemSold(soldRegistry, item)) return false;
    const matchesCategory =
      activeCategory === "Semua" || item.category === activeCategory;
    const searchableText = [
      item.title,
      item.category,
      item.city,
      item.seller,
      item.condition,
      item.summary,
      item.conditionNotes,
    ]
      .join(" ")
      .toLocaleLowerCase("id-ID");

    return matchesCategory && (!normalizedQuery || searchableText.includes(normalizedQuery));
  });

  const syncProgress = () => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = Math.max(1, track.scrollWidth - track.clientWidth);
    const pct = Math.max(12, Math.round((track.scrollLeft / maxScroll) * 100));
    setScrollProgress(Math.min(100, pct));
  };

  const slideBy = (dir: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const step = Math.min(track.clientWidth * 0.78, 720);
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const target = Math.max(
      0,
      Math.min(maxScroll, track.scrollLeft + dir * step)
    );
    gsap.killTweensOf(track);
    gsap.to(track, {
      scrollLeft: target,
      duration: 0.65,
      ease: "power3.out",
      onUpdate: syncProgress,
    });
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    track.scrollLeft = 0;
    syncProgress();
  }, [activeCategory, searchQuery]);

  // Optional auto-glide right animation (never locks vertical up/down scroll)
  useEffect(() => {
    if (!autoSlide) return;
    const track = trackRef.current;
    if (!track) return;

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (!isHoveringRef.current && !dragRef.current.active) {
        const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
        if (maxScroll > 20) {
          const next = track.scrollLeft + dt * 110;
          track.scrollLeft = next >= maxScroll - 2 ? 0 : next;
          syncProgress();
        }
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [autoSlide]);

  return (
    <section
      id="katalog"
      data-polarity="light"
      className="relative bg-[#e6e4e2] text-[#111214] overflow-hidden min-h-screen flex flex-col justify-center py-24 lg:pt-24 lg:pb-10"
    >
      {/* Top Section Header */}
      <div className="px-5 sm:px-8 lg:px-10 mb-8 lg:mb-10 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55 block mb-2">
              KATALOG PILIHAN — SIAP DINEGO
            </span>
            <h2 className="text-[36px] sm:text-[52px] tracking-[-0.04em] leading-[1.02] font-normal">
              {searchQuery ? "Hasil pencarian" : "Pilihan terbaru"}
            </h2>
            {searchQuery && (
              <p className="mt-2 text-[13px] text-[#111214]/60">
                Untuk “{searchQuery}” · {filtered.length} barang
              </p>
            )}
          </div>

          {/* Optional Horizontal Scroll Controls (vertical scroll always free) */}
          <div className="flex items-center gap-2 self-start sm:self-end">
            <button
              type="button"
              onClick={() => setAutoSlide((v) => !v)}
              className={`h-9 px-3.5 rounded-full border font-mono text-[10px] tracking-[0.08em] uppercase inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                autoSlide
                  ? "bg-[#d9432b] border-[#d9432b] text-white"
                  : "border-black/15 text-[#111214]/75 hover:border-[#111214] hover:text-[#111214]"
              }`}
            >
              {autoSlide ? (
                <Pause className="w-3 h-3" />
              ) : (
                <Play className="w-3 h-3" />
              )}
              <span>{autoSlide ? "Hentikan Geser" : "Geser Kanan"}</span>
            </button>
            <button
              type="button"
              onClick={() => slideBy(-1)}
              aria-label="Geser kiri"
              className="w-9 h-9 rounded-full border border-black/15 text-[#111214] hover:bg-[#111214] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => slideBy(1)}
              aria-label="Geser kanan"
              className="w-9 h-9 rounded-full border border-black/15 text-[#111214] hover:bg-[#111214] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full font-mono text-[10px] tracking-[0.08em] uppercase transition-all duration-300 cursor-pointer ${
                  active
                    ? "bg-[#111214] text-white"
                    : "bg-black/6 text-[#111214]/75 hover:bg-black/14"
                }`}
              >
                {cat}
              </button>
            );
          })}
          {searchQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              className="px-2 py-1.5 font-mono text-[10px] tracking-[0.08em] uppercase text-[#d9432b] hover:text-[#111214] transition-colors cursor-pointer"
            >
              Hapus pencarian
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Showcase Track (Optional Drag / Arrow / Auto-Glide, Free Vertical Scroll) */}
      <div
        ref={trackRef}
        onScroll={syncProgress}
        onMouseEnter={() => {
          isHoveringRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveringRef.current = false;
          dragRef.current.active = false;
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !trackRef.current) return;
          gsap.killTweensOf(trackRef.current);
          dragRef.current = {
            active: true,
            moved: false,
            startX: e.clientX,
            startLeft: trackRef.current.scrollLeft,
          };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active || !trackRef.current) return;
          const dx = e.clientX - dragRef.current.startX;
          if (Math.abs(dx) > 6) dragRef.current.moved = true;
          if (dragRef.current.moved) {
            trackRef.current.scrollLeft = dragRef.current.startLeft - dx;
            syncProgress();
          }
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
          window.setTimeout(() => {
            dragRef.current.moved = false;
          }, 0);
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
          dragRef.current.moved = false;
        }}
        className="flex flex-row gap-6 lg:gap-10 px-5 sm:px-8 lg:px-10 overflow-x-auto pb-4 cursor-grab active:cursor-grabbing select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {filtered.length === 0 && (
          <p
            role="status"
            className="px-5 py-10 text-[15px] text-[#111214]/65 sm:px-8 lg:px-10"
          >
            Belum ada barang yang cocok. Coba kata kunci atau kategori lain.
          </p>
        )}
        {filtered.map((item) => (
          <article
            key={item.id}
            onClick={() => {
              if (dragRef.current.moved) return;
              onSelectListing(item);
            }}
            className="group w-[86vw] sm:w-[540px] lg:w-[680px] xl:w-[740px] shrink-0 cursor-pointer"
          >
            {/* Large Full-Bleed Rounded Card Image (exact Trionn Pulse Studio / Loftloom proportion) */}
            <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#131415] shadow-md">
              <img
                src={item.image}
                alt={item.title}
                draggable={false}
                className="w-full h-full object-cover transition-transform duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.045]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25" />

              {/* Top Overlay Badges */}
              <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-white font-mono text-[10px] tracking-[0.1em] uppercase">
                  {item.condition}
                </span>
                <div className="flex items-center gap-2">
                  {item.negotiable && (
                    <span className="px-3 py-1 rounded-full bg-[#d9432b] text-white font-mono text-[10px] tracking-[0.08em] uppercase">
                      BISA NEGO
                    </span>
                  )}
                  {item.verifiedKyc && (
                    <span className="px-2.5 py-1 rounded-full bg-white/90 text-[#111214] font-mono text-[9px] tracking-[0.08em] uppercase inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-[#d9432b]" />
                      TERVERIFIKASI
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom Price Overlay */}
              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between text-white">
                <div>
                  <span className="font-mono text-[9px] tracking-[0.14em] uppercase text-white/70 block">
                    {item.tag}
                  </span>
                  <span className="font-display font-semibold text-[24px] sm:text-[28px] tracking-[-0.03em]">
                    {formatRupiah(item.price)}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-white/80">
                  <MapPin className="w-3 h-3" />
                  {item.city}
                </span>
              </div>
            </div>

            {/* Clean Trionn Bottom Metadata Bar */}
            <div className="mt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-md">
                <h3 className="text-[22px] sm:text-[25px] tracking-[-0.03em] font-medium text-[#111214] group-hover:text-[#d9432b] transition-colors">
                  {item.title}
                </h3>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#111214]/65 line-clamp-2">
                  {item.summary}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-end">
                {onToggleSave && (
                  <button
                    type="button"
                    aria-label={savedIds.includes(item.id) ? "Hapus dari favorit" : "Simpan ke favorit"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSave(item.id);
                    }}
                    className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                      savedIds.includes(item.id)
                        ? "border-[#d9432b] bg-[#d9432b] text-white"
                        : "border-black/20 text-[#111214]/70 hover:border-[#111214] hover:text-[#111214]"
                    }`}
                  >
                    <Heart
                      className="w-3.5 h-3.5"
                      fill={savedIds.includes(item.id) ? "currentColor" : "none"}
                    />
                  </button>
                )}
                {onAddToCart && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToCart(item);
                    }}
                    className={`h-8 px-3.5 rounded-full font-mono text-[10px] tracking-[0.08em] uppercase inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      cartIds.includes(item.id)
                        ? "bg-emerald-600 text-white"
                        : "bg-[#111214] text-white hover:bg-[#d9432b]"
                    }`}
                  >
                    {cartIds.includes(item.id) ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>DI KERANJANG</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-3 h-3" />
                        <span>+ KERANJANG</span>
                      </>
                    )}
                  </button>
                )}
                <span className="mono-link text-[#111214]">
                  <span>NEGO / BELI</span>
                  <span className="mono-arrow">→</span>
                </span>
              </div>
            </div>
          </article>
        ))}

        {/* Ending Collection CTA Card (matching Trionn's "Discover our complete collection") */}
        <div className="w-[86vw] sm:w-[420px] shrink-0 rounded-xl border border-black/12 bg-[#dfddd9] p-8 sm:p-10 flex flex-col justify-between min-h-[320px]">
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55">
            JUAL BARANG BEKASMU
          </span>
          <div>
            <h3 className="text-[28px] sm:text-[34px] leading-[1.1] tracking-[-0.035em] font-normal text-[#111214]">
              Punya barang berkualitas yang jarang dipakai?
            </h3>
            <p className="mt-3 text-[13px] leading-[1.55] text-[#111214]/65">
              Pasang iklan hanya dalam 2 menit dengan biaya pasang Rp 1.000 per
              barang. Foto wajib asli, ditinjau cepat oleh petugas melalui App
              Pengelola, dan pembeli bisa langsung menawar dengan aman.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSellModal}
            className="inline-flex items-center justify-between w-full px-5 py-3.5 rounded-full bg-[#111214] text-white font-mono text-[11px] tracking-[0.08em] uppercase hover:bg-[#d9432b] transition-colors cursor-pointer"
          >
            <span>PASANG IKLAN SEKARANG</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle Horizontal Progress Bar */}
      <div className="px-5 sm:px-8 lg:px-10 mt-6 flex items-center gap-4">
        <div className="flex-1 h-[2px] rounded-full bg-black/10 overflow-hidden">
          <div
            className="h-full bg-[#111214] transition-all duration-150"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
        <span className="font-mono text-[9.5px] tracking-[0.12em] uppercase text-[#111214]/50 shrink-0">
          GESER KE SAMPING UNTUK MELIHAT LAINNYA
        </span>
      </div>
    </section>
  );
}
