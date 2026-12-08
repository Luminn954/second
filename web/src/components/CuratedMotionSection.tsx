"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import {
  CURATED_MOTION_ITEMS,
  MarketplaceListing,
  formatRupiah,
} from "@/data/marketplace";
import {
  EMPTY_SOLD_REGISTRY,
  SoldRegistry,
  isItemSold,
} from "@/lib/soldStorage";

gsap.registerPlugin(ScrollTrigger);

interface CuratedMotionSectionProps {
  soldRegistry?: SoldRegistry;
  onSelectListing: (item: MarketplaceListing) => void;
  onExploreCatalog: () => void;
}

export default function CuratedMotionSection({
  soldRegistry = EMPTY_SOLD_REGISTRY,
  onSelectListing,
  onExploreCatalog,
}: CuratedMotionSectionProps) {
  const visibleItems = CURATED_MOTION_ITEMS.filter(
    (item) => !isItemSold(soldRegistry, item)
  );
  const sectionRef = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastPhaseRef = useRef<"TAMPILAN 3D" | "KISI 3×2">("TAMPILAN 3D");
  const manualProgressRef = useRef<number | null>(null);
  const applyMorphRef = useRef<((p: number) => void) | null>(null);
  const tweenObjRef = useRef({ p: 0 });
  const [phaseLabel, setPhaseLabel] = useState<"TAMPILAN 3D" | "KISI 3×2">(
    "TAMPILAN 3D"
  );
  const [manualMode, setManualMode] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    const grid = gridRef.current;
    if (!section || !grid) return;
    cardRefs.current = cardRefs.current.slice(0, visibleItems.length);
    if (visibleItems.length === 0) return;

    const mm = gsap.matchMedia();

    mm.add("(min-width: 1024px)", () => {
      // Precompute natural 3x2 grid slot centers relative to the grid container
      let offsets: { dx: number; dy: number; col: number; row: number }[] = [];

      const measureGrid = () => {
        const cards = cardRefs.current.filter(Boolean) as HTMLButtonElement[];
        // Reset transforms briefly to read exact layout slot rects
        cards.forEach((el) => {
          el.style.transform = "none";
        });
        const gridRect = grid.getBoundingClientRect();
        const gridCx = gridRect.left + gridRect.width * 0.5;
        const gridCy = gridRect.top + gridRect.height * 0.5;

        offsets = cards.map((el, idx) => {
          const r = el.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          return {
            dx: gridCx - cx,
            dy: gridCy - cy,
            col: idx % 3,
            row: Math.floor(idx / 3),
          };
        });
      };

      measureGrid();

      const applyMorph = (progress: number) => {
        const cards = cardRefs.current.filter(Boolean) as HTMLButtonElement[];
        if (offsets.length !== cards.length) measureGrid();

        // Phase 1 (0 -> 0.55): Curved 3D ribbon sweeping smoothly across "CURATED IN MOTION"
        // Phase 2 (0.48 -> 1.0): Ribbon seamlessly untwists & snaps into crisp 3x2 flat grid
        const ribbonTravel = Math.min(1, progress / 0.55);
        const flattenRaw = Math.max(0, Math.min(1, (progress - 0.42) / 0.52));
        // Smooth cubic easeInOut for silky settling
        const flatten =
          flattenRaw < 0.5
            ? 4 * flattenRaw * flattenRaw * flattenRaw
            : 1 - Math.pow(-2 * flattenRaw + 2, 3) / 2;
        const ribbonWeight = 1 - flatten;

        const nextPhase: "TAMPILAN 3D" | "KISI 3×2" =
          flatten > 0.72 ? "KISI 3×2" : "TAMPILAN 3D";
        if (lastPhaseRef.current !== nextPhase) {
          lastPhaseRef.current = nextPhase;
          setPhaseLabel(nextPhase);
        }

        const vw = window.innerWidth;
        const arcSpan = Math.min(vw * 0.88, 1180);

        cards.forEach((el, idx) => {
          const slot = offsets[idx];
          if (!slot) return;

          // Parameter along the sweeping 3D arc (-1.25 to +1.25)
          const normalizedIndex = (idx - 2.5) / 2.5; // -1 to +1
          const sweepShift = (0.5 - ribbonTravel) * 0.65;
          const t = normalizedIndex + sweepShift;

          // Sweeping upward diagonal cylindrical curve (free-scrolling, never collides with bottom bar)
          const arcX = t * (arcSpan * 0.44);
          const arcY =
            96 - t * 48 + Math.pow(t, 2) * 52;
          const arcZ = -Math.pow(t, 2) * 240 + (idx === 5 ? 85 : 0);
          const rotY = -t * 36;
          const rotZ = -t * 7.5 - 4;
          const ribbonScale = 0.8 + Math.max(0, 1 - Math.abs(t) * 0.35) * 0.16;

          // Interpolate from Ribbon pose (relative to grid center -> offset back to slot) to final 3x2 Grid (0,0,0)
          const tx = (slot.dx + arcX) * ribbonWeight;
          const ty = (slot.dy + arcY) * ribbonWeight;
          const tz = arcZ * ribbonWeight;
          const ry = rotY * ribbonWeight;
          const rz = rotZ * ribbonWeight;
          const sc = 1 + (ribbonScale - 1) * ribbonWeight;

          el.style.transform = `perspective(1450px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
          el.style.zIndex = String(Math.round(50 + tz * 0.1 + idx));
        });

        // Fade & recess the giant "CURATED IN MOTION" display text as grid settles
        if (headlineRef.current) {
          const headOpacity = Math.max(0, 1 - flatten * 1.45);
          const headScale = 1 - flatten * 0.08;
          headlineRef.current.style.opacity = headOpacity.toFixed(3);
          headlineRef.current.style.transform = `translateY(-42px) scale(${headScale.toFixed(4)})`;
        }

        // Reveal Trionn's crisp 1px horizontal divider between rows as 3x2 grid locks
        if (dividerRef.current) {
          const divOpacity = Math.max(0, (flatten - 0.55) / 0.45);
          dividerRef.current.style.opacity = divOpacity.toFixed(3);
        }
      };

      applyMorphRef.current = applyMorph;
      applyMorph(0);

      const st = ScrollTrigger.create({
        trigger: section,
        start: "top 88%",
        end: "center 45%",
        scrub: 0.6,
        invalidateOnRefresh: true,
        onRefresh: (self) => {
          measureGrid();
          applyMorph(manualProgressRef.current ?? self.progress);
        },
        onUpdate: (self) => {
          if (manualProgressRef.current === null) {
            tweenObjRef.current.p = self.progress;
            applyMorph(self.progress);
          }
        },
      });

      return () => {
        st.kill();
        applyMorphRef.current = null;
        const cards = cardRefs.current.filter(Boolean) as HTMLButtonElement[];
        cards.forEach((el) => {
          el.style.transform = "";
          el.style.zIndex = "";
        });
      };
    });

    return () => mm.revert();
  }, [visibleItems.length]);

  const scrubRibbonTo = (target: number) => {
    const clamped = Math.max(0, Math.min(1, target));
    manualProgressRef.current = clamped;
    setManualMode(true);
    gsap.killTweensOf(tweenObjRef.current);
    gsap.to(tweenObjRef.current, {
      p: clamped,
      duration: 0.65,
      ease: "power3.out",
      onUpdate: () => {
        applyMorphRef.current?.(tweenObjRef.current.p);
      },
    });
  };

  const stepRibbon = (delta: number) => {
    const base = manualProgressRef.current ?? tweenObjRef.current.p;
    scrubRibbonTo(base + delta);
  };

  return (
    <section
      id="kurasi-motion"
      ref={sectionRef}
      data-polarity="light"
      className="relative bg-[#c3c3c3] text-[#111214] min-h-screen w-full overflow-hidden flex flex-col justify-between px-5 sm:px-8 lg:px-10 pt-24 pb-8"
    >
      {/* Delicate Sweeping Curved Hairlines (matching Trionn's exact top-left SVG strokes) */}
      <svg
        aria-hidden
        viewBox="0 0 600 420"
        fill="none"
        className="pointer-events-none absolute top-14 left-4 w-[420px] sm:w-[560px] opacity-35"
      >
        <path
          d="M280 85 C 120 75, 20 35, 85 12 C 135 -4, 195 10, 210 18"
          stroke="#111214"
          strokeWidth="0.9"
        />
        <path
          d="M360 220 C 170 225, 45 255, 40 310"
          stroke="#111214"
          strokeWidth="0.9"
        />
      </svg>

      {/* Top Subtle Status Indicator + Optional Horizontal Ribbon Controls */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55">
        <span>GALERI BARANG TERKURASI</span>
        <div className="hidden lg:inline-flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 rounded-full border border-black/15 bg-black/[0.04]">
            <button
              type="button"
              onClick={() => scrubRibbonTo(0.18)}
              className={`px-2.5 h-6 rounded-full text-[9.5px] transition-colors cursor-pointer ${
                phaseLabel === "TAMPILAN 3D"
                  ? "bg-[#111214] text-white"
                  : "text-[#111214]/65 hover:text-[#111214]"
              }`}
            >
              TAMPILAN 3D
            </button>
            <button
              type="button"
              onClick={() => scrubRibbonTo(1)}
              className={`px-2.5 h-6 rounded-full text-[9.5px] transition-colors cursor-pointer ${
                phaseLabel === "KISI 3×2"
                  ? "bg-[#111214] text-white"
                  : "text-[#111214]/65 hover:text-[#111214]"
              }`}
            >
              KISI 3×2
            </button>
          </div>
          <button
            type="button"
            onClick={() => stepRibbon(-0.28)}
            aria-label="Geser tampilan 3D ke kiri"
            className="w-7 h-7 rounded-full border border-black/15 text-[#111214] hover:bg-[#111214] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => stepRibbon(0.28)}
            aria-label="Geser tampilan 3D ke kanan"
            className="w-7 h-7 rounded-full border border-black/15 text-[#111214] hover:bg-[#111214] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowRight className="w-3 h-3" />
          </button>
          {manualMode && (
            <button
              type="button"
              onClick={() => {
                manualProgressRef.current = null;
                setManualMode(false);
              }}
              className="text-[9.5px] text-[#d9432b] hover:underline cursor-pointer"
            >
              Otomatis
            </button>
          )}
        </div>
      </div>

      {/* Main Centered Stage: Giant Display Type Behind + 3D Curved Ribbon -> 3x2 Grid */}
      <div className="relative flex-1 flex items-center justify-center my-6">
        {/* Giant Centered Familjen Grotesk "CURATED IN / MOTION" Typography */}
        <div
          ref={headlineRef}
          className="pointer-events-none select-none lg:absolute lg:inset-0 flex flex-col items-center justify-center text-center z-0 mb-8 lg:mb-0 lg:-translate-y-10 will-change-[opacity,transform]"
        >
          <div className="font-display font-semibold uppercase tracking-[-0.045em] leading-[0.86] text-[52px] sm:text-[92px] lg:text-[132px] text-[#2a2b2e]/90">
            PILIHAN
          </div>
          <p className="my-2 sm:my-3 font-mono text-[9px] sm:text-[10px] tracking-[0.16em] uppercase text-[#111214]/65 max-w-xs">
            MENJELAJAHI BARANG BEKAS TERBAIK SETIAP HARI.
          </p>
          <div className="font-display font-semibold uppercase tracking-[-0.045em] leading-[0.86] text-[52px] sm:text-[92px] lg:text-[132px] text-[#2a2b2e]/90">
            TERKURASI
          </div>
        </div>

        {/* 6-Card Stage (Morphs from Sweeping 3D Ribbon into Crisp 3x2 Grid!) */}
        <div
          ref={gridRef}
          className="relative z-10 w-full max-w-[1160px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-7"
          style={{ transformStyle: "preserve-3d" }}
        >
          {/* Trionn Signature 1px Horizontal Rule Between Row 1 & Row 2 (fades in when 3x2 locks) */}
          <div
            ref={dividerRef}
            aria-hidden
            className="hidden lg:block pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1px] bg-[#111214]/18 opacity-0"
          />

          {visibleItems.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelectListing(item)}
              className="group relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#151618] shadow-[0_24px_50px_rgba(0,0,0,0.22)] text-left cursor-pointer will-change-transform focus:outline-none focus:ring-2 focus:ring-[#d9432b]"
            >
              <img
                src={item.image}
                alt={item.title}
                className="w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25 opacity-90 group-hover:opacity-95 transition-opacity" />

              {/* Top Category & Condition Micro Labels */}
              <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between">
                <span className="font-mono text-[9px] tracking-[0.12em] uppercase text-white/80 bg-black/45 backdrop-blur-sm px-2.5 py-1 rounded-full">
                  {item.tag}
                </span>
                <span className="font-mono text-[9px] tracking-[0.1em] uppercase text-white/90 bg-[#d9432b]/90 px-2.5 py-1 rounded-full">
                  {item.condition}
                </span>
              </div>

              {/* Bottom Editorial Caption Overlay */}
              <div className="absolute bottom-3.5 left-4 right-4 text-white">
                <div className="font-display font-medium text-[17px] sm:text-[18px] leading-tight tracking-[-0.02em] group-hover:text-[#ffd2c8] transition-colors">
                  {item.title}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-white font-semibold">
                    {formatRupiah(item.price)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-white/70 text-[10px]">
                    <MapPin className="w-2.5 h-2.5" />
                    {item.city}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Footer Bar matching Trionn "Concepts, explorations... / VIEW ON DRIBBBLE →" */}
      <div className="relative z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-4">
        <p className="text-[12.5px] leading-[1.5] text-[#111214]/75 max-w-[290px]">
          Kurasi harian barang bekas berkualitas tinggi yang lolos verifikasi
          petugas dan siap dinego langsung.
        </p>

        <button
          type="button"
          onClick={onExploreCatalog}
          className="mono-link text-[#111214] self-start sm:self-end cursor-pointer"
        >
          <span>JELAJAHI SEMUA KATEGORI</span>
          <span className="mono-arrow">→</span>
        </button>
      </div>
    </section>
  );
}
