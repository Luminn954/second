"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

interface ManifestoMarqueeProps {
  onNavigate: (target: string) => void;
}

export default function ManifestoMarquee({
  onNavigate,
}: ManifestoMarqueeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const statementRef = useRef<HTMLParagraphElement | null>(null);
  const blindsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (statementRef.current) {
        const words = statementRef.current.querySelectorAll(".word-reveal");
        gsap.fromTo(
          words,
          { opacity: 0.16, filter: "blur(6px)", y: 8 },
          {
            opacity: 1,
            filter: "blur(0px)",
            y: 0,
            stagger: 0.04,
            duration: 0.8,
            ease: "power3.out",
            scrollTrigger: {
              trigger: statementRef.current,
              start: "top 82%",
              end: "bottom 55%",
              scrub: 0.6,
            },
          }
        );
      }

      if (blindsRef.current) {
        const bars = blindsRef.current.querySelectorAll(".blind-bar");
        gsap.fromTo(
          bars,
          { scaleY: 0 },
          {
            scaleY: 1,
            stagger: 0.06,
            ease: "power2.inOut",
            scrollTrigger: {
              trigger: blindsRef.current,
              start: "top 88%",
              end: "bottom 42%",
              scrub: 0.5,
            },
          }
        );
      }
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const manifestoWords =
    "SECOND adalah platform jual beli barang bekas terkurasi untuk memberi kesempatan kedua pada barang berkualitas — dari elektronik hingga furnitur — lengkap dengan chat nego langsung, pembayaran yang menambah saldo penjual, pilihan kurir atau ketemuan, serta pengawasan petugas secara langsung.".split(
      " "
    );

  return (
    <div ref={containerRef}>
      {/* Dark Manifesto Block */}
      <section
        id="tentang"
        data-polarity="dark"
        className="relative bg-[#040508] text-white px-5 sm:px-8 lg:px-10 pt-24 pb-28"
      >
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between border-t border-white/12 pt-6 mb-14">
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/50">
              TENTANG PLATFORM
            </span>
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/50">
              WEB PENGGUNA ↔ APP PENGELOLA
            </span>
          </div>

          <p
            ref={statementRef}
            className="text-[28px] sm:text-[42px] lg:text-[54px] leading-[1.12] tracking-[-0.03em] font-normal text-[#f2f3f5] max-w-5xl"
          >
            {manifestoWords.map((word, idx) => (
              <span
                key={`${word}-${idx}`}
                className="word-reveal inline-block mr-[0.26em] will-change-[opacity,filter,transform]"
              >
                {word}
              </span>
            ))}
          </p>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-6">
            <button
              type="button"
              onClick={() => onNavigate("#ekosistem")}
              className="mono-link text-white/90 hover:text-white cursor-pointer"
            >
              <span>LIHAT CARA KERJA PLATFORM</span>
              <span className="mono-arrow">→</span>
            </button>
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/45">
              KURASI KETAT. TRANSAKSI AMAN.
            </span>
          </div>
        </div>
      </section>

      {/* Signature Venetian Blind Wipe Transition (Dark -> Alabaster #E6E4E2) */}
      <div
        ref={blindsRef}
        data-polarity="light"
        className="relative bg-[#040508] overflow-hidden"
      >
        <div className="flex flex-col">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-5 sm:h-7 w-full overflow-hidden">
              <div className="blind-bar w-full h-full bg-[#e6e4e2] origin-bottom" />
            </div>
          ))}
        </div>

        {/* Kinetic Familjen Grotesk Marquee Band on Alabaster */}
        <div className="bg-[#e6e4e2] text-[#111214] pt-12 pb-16 border-b border-black/10 overflow-hidden">
          <div className="px-5 sm:px-8 lg:px-10 mb-5 flex items-center justify-between font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55">
            <span>NILAI BERKELANJUTAN. TRANSAKSI AMAN.</span>
            <span>7 KATEGORI • PEMBAYARAN LANGSUNG</span>
          </div>

          <div className="animate-marquee select-none">
            {[0, 1].map((dup) => (
              <div
                key={dup}
                className="flex items-center whitespace-nowrap font-display font-semibold uppercase tracking-[-0.04em] text-[64px] sm:text-[104px] lg:text-[138px] leading-[0.92] text-[#111214]"
              >
                <span className="mx-6 text-[#d9432b]">+</span>
                <span>KURASI</span>
                <span className="mx-6 text-[#d9432b]">+</span>
                <span>NEGO</span>
                <span className="mx-6 text-[#d9432b]">+</span>
                <span>PEMBAYARAN</span>
                <span className="mx-6 text-[#d9432b]">+</span>
                <span>TERJAGA</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
