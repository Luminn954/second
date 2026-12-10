"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ECOSYSTEM_PILLARS } from "@/data/marketplace";

gsap.registerPlugin(ScrollTrigger);

interface EcosystemMonolithProps {
  onNavigate: (target: string) => void;
}

function ConcentricEmblem({ index }: { index: number }) {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      fill="none"
      className="text-white/50 shrink-0 transition-transform duration-700 group-hover:rotate-45 group-hover:text-white/85"
    >
      <circle cx="32" cy="32" r="28" stroke="currentColor" strokeWidth="1" strokeDasharray={index % 2 === 0 ? "110 30" : "85 20"} />
      <circle cx="32" cy="32" r="21" stroke="currentColor" strokeWidth="1" strokeDasharray="75 24" />
      <circle cx="32" cy="32" r="14" stroke="currentColor" strokeWidth="1" strokeDasharray="55 16" />
      <circle cx="32" cy="32" r="7" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export default function EcosystemMonolith({
  onNavigate,
}: EcosystemMonolithProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const wordsRef = useRef<HTMLDivElement | null>(null);
  const monolithRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (wordsRef.current) {
        const rows = wordsRef.current.querySelectorAll(".stack-word");
        rows.forEach((row, i) => {
          gsap.fromTo(
            row,
            { xPercent: i % 2 === 0 ? -12 : 12, opacity: 0.25 },
            {
              xPercent: i % 2 === 0 ? 4 : -4,
              opacity: 1,
              ease: "none",
              scrollTrigger: {
                trigger: row,
                start: "top 92%",
                end: "bottom 30%",
                scrub: 0.7,
              },
            }
          );
        });
      }

      if (monolithRef.current) {
        gsap.fromTo(
          monolithRef.current,
          { scale: 0.88, rotate: -3 },
          {
            scale: 1.05,
            rotate: 3,
            ease: "none",
            scrollTrigger: {
              trigger: "#ekosistem-monolith",
              start: "top bottom",
              end: "bottom top",
              scrub: 0.9,
            },
          }
        );
      }
    }, wrapRef);

    return () => ctx.revert();
  }, []);

  return (
    <div id="ekosistem" ref={wrapRef}>
      {/* Giant Stacked Familjen Grotesk Light-to-Dark Wipe Intro */}
      <section
        data-polarity="light"
        className="bg-[#e6e4e2] text-[#111214] pt-24 pb-20 px-5 sm:px-8 lg:px-10 overflow-hidden"
      >
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between border-t border-black/12 pt-5 mb-12 font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55">
            <span>SATU EKOSISTEM TERPADU</span>
            <span>WEB PENGGUNA &amp; APP PENGELOLA</span>
          </div>

          <div
            ref={wordsRef}
            className="flex flex-col gap-1 sm:gap-2 font-display font-semibold uppercase tracking-[-0.045em] leading-[0.88] text-[48px] sm:text-[88px] lg:text-[124px] select-none"
          >
            <div className="stack-word">KATALOG</div>
            <div className="stack-word text-right text-[#111214]/80">CHAT NEGO</div>
            <div className="stack-word text-[#d9432b]">PEMBAYARAN</div>
            <div className="stack-word text-right">APP PENGELOLA</div>
          </div>
        </div>
      </section>

      {/* Signature Dark Foggy 3D Stone Monolith Showcase (exact Trionn Services vibe) */}
      <section
        id="ekosistem-monolith"
        data-polarity="dark"
        className="relative bg-[#07080a] text-white py-28 sm:py-36 px-5 sm:px-8 lg:px-10 overflow-hidden"
      >
        {/* Subtle smoky atmospheric radial glows */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 65% 48% at 50% 48%, rgba(255,255,255,0.065) 0%, rgba(20,22,28,0.3) 45%, rgba(7,8,10,0.98) 82%)",
          }}
        />

        <div className="relative z-10 max-w-6xl mx-auto">
          {/* Top centered eyebrow */}
          <div className="text-center mb-16">
            <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.18em] uppercase text-white/60">
              ALUR TERHUBUNG WEB PENGGUNA ↔ APP PENGELOLA
            </span>
          </div>

          {/* Centerpiece Sticky Monolith + Surrounding Translucent Cards */}
          <div className="relative">
            {/* Sticky Basalt Monolith Backdrop */}
            <div className="lg:sticky lg:top-24 flex justify-center items-center pointer-events-none mb-12 lg:mb-0 lg:h-[520px]">
              <div
                ref={monolithRef}
                className="relative w-[290px] h-[290px] sm:w-[400px] sm:h-[400px] lg:w-[460px] lg:h-[460px] will-change-transform"
              >
                <img
                  src="/images/stone-monolith.jpg"
                  alt="Ilustrasi alur pembayaran dan kurasi barang"
                  className="w-full h-full object-cover rounded-2xl opacity-90"
                  style={{
                    maskImage:
                      "radial-gradient(circle at center, black 48%, transparent 82%)",
                    WebkitMaskImage:
                      "radial-gradient(circle at center, black 48%, transparent 82%)",
                  }}
                />
              </div>
            </div>

            {/* Translucent Alternating Pillar Cards floating across the Monolith */}
            <div className="relative z-10 lg:-mt-[470px] flex flex-col gap-6 sm:gap-8">
              {ECOSYSTEM_PILLARS.map((pillar, idx) => (
                <div
                  key={pillar.id}
                  className={`flex ${
                    pillar.side === "right" ? "lg:justify-end" : "lg:justify-start"
                  }`}
                >
                  <div className="group w-full lg:w-[46%] rounded-xl bg-[#111214]/78 backdrop-blur-md border border-white/10 hover:border-white/25 p-6 sm:p-8 transition-all duration-500 hover:-translate-y-1 shadow-2xl">
                    <div className="flex items-start justify-between gap-5">
                      <div>
                        <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#ff4b2f] block mb-2">
                          {pillar.index} — {pillar.subtitle}
                        </span>
                        <h3 className="text-[24px] sm:text-[28px] tracking-[-0.03em] leading-[1.12] font-normal text-white">
                          {pillar.title}
                        </h3>
                      </div>
                      <ConcentricEmblem index={idx} />
                    </div>
                    <p className="mt-5 text-[13.5px] leading-[1.6] text-white/65">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Bar matching Trionn "DIFFERENT DISCIPLINES. ONE STANDARD OF CRAFT." */}
          <div className="mt-24 pt-8 border-t border-white/12 flex flex-col sm:flex-row items-center justify-between gap-6">
            <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.14em] uppercase text-white/70 text-center sm:text-left">
              ✦ WEB PENGGUNA &amp; APP PENGELOLA. SATU BASIS DATA, SATU STANDAR KEAMANAN.
            </span>
            <button
              type="button"
              onClick={() => onNavigate("#kurasi-motion")}
              className="mono-link text-white cursor-pointer"
            >
              <span>LIHAT GALERI KURASI</span>
              <span className="mono-arrow">→</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
