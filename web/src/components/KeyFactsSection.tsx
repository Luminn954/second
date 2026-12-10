"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ShieldCheck } from "lucide-react";

gsap.registerPlugin(ScrollTrigger);

export default function KeyFactsSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const leftCardRef = useRef<HTMLDivElement | null>(null);
  const rightCardRef = useRef<HTMLDivElement | null>(null);
  const centerCircleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (leftCardRef.current) {
        gsap.fromTo(
          leftCardRef.current,
          { y: 50, rotate: -3.5, skewY: 2 },
          {
            y: 0,
            rotate: -1.5,
            skewY: 0,
            ease: "none",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 80%",
              end: "center 45%",
              scrub: 0.7,
            },
          }
        );
      }

      if (rightCardRef.current) {
        gsap.fromTo(
          rightCardRef.current,
          { y: 70, rotate: 3.5, skewY: -2 },
          {
            y: 0,
            rotate: 1.5,
            skewY: 0,
            ease: "none",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 80%",
              end: "center 45%",
              scrub: 0.7,
            },
          }
        );
      }

      if (centerCircleRef.current) {
        gsap.fromTo(
          centerCircleRef.current,
          { scale: 0.86, opacity: 0.5 },
          {
            scale: 1,
            opacity: 1,
            ease: "power2.out",
            scrollTrigger: {
              trigger: sectionRef.current,
              start: "top 75%",
              end: "center 50%",
              scrub: 0.6,
            },
          }
        );
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const safeguards = [
    { name: "CHAT & NEGO", note: "HARGA SEPAKAT TERCATAT" },
    { name: "BAYAR LANGSUNG", note: "SALDO PENJUAL BERTAMBAH" },
    { name: "KURASI PETUGAS", note: "IKLAN & FOTO ASLI DIVERIFIKASI" },
    { name: "KURIR & COD", note: "LACAK PAKET ATAU KETEMUAN" },
    { name: "KOMPLAIN & RETUR", note: "PENANGANAN SENGKETA TERSTRUKTUR" },
  ];

  return (
    <section
      ref={sectionRef}
      data-polarity="light"
      className="relative bg-[#e6e4e2] text-[#111214] px-5 sm:px-8 lg:px-10 pt-20 pb-20 overflow-hidden"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex items-end justify-between mb-12">
          <h2 className="text-[40px] sm:text-[56px] tracking-[-0.04em] leading-none font-normal">
            Perlindungan transaksi
          </h2>
          <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#111214]/55 hidden sm:inline">
            STANDAR KEAMANAN JUAL BELI
          </span>
        </div>

        {/* Exact Trionn 3-Column Skewed Triptych */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-7 items-stretch">
          {/* Left Skewed Dark Card */}
          <div
            ref={leftCardRef}
            className="relative min-h-[400px] sm:min-h-[440px] rounded-xl overflow-hidden bg-[#171717] text-white p-6 flex flex-col justify-between shadow-xl will-change-transform group"
          >
            <img
              src="/images/camera-dark.jpg"
              alt="Kamera dan perangkat elektronik bekas terkurasi"
              className="absolute inset-0 w-full h-full object-cover opacity-70 transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/55" />

            <div className="relative z-10 flex items-center justify-between">
              <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white/80">
                01 · KURASI IKLAN
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-sm font-mono text-[9px] uppercase tracking-[0.08em]">
                <ShieldCheck className="w-3 h-3 text-[#ff4b2f]" />
                APP PENGELOLA
              </span>
            </div>

            <div className="relative z-10 flex items-end justify-between gap-4">
              <p className="text-[13px] leading-[1.45] text-white/80 max-w-[195px]">
                Setiap iklan baru wajib foto asli dan ditinjau petugas sebelum
                tampil di katalog.
              </p>
              <span className="font-display font-semibold text-[46px] sm:text-[52px] leading-none tracking-[-0.04em] tabular-nums">
                01
              </span>
            </div>
          </div>

          {/* Center Card with Signature Pure-White Circular Odometer */}
          <div className="relative min-h-[400px] sm:min-h-[440px] rounded-xl bg-[#dfddd9] border border-black/8 p-6 flex flex-col justify-between items-center text-center">
            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#111214]/65">
              02 · PEMBAYARAN LANGSUNG
            </span>

            <div
              ref={centerCircleRef}
              className="w-44 h-44 sm:w-48 sm:h-48 rounded-full bg-white shadow-sm flex flex-col items-center justify-center will-change-transform"
            >
              <span className="font-display font-medium text-[34px] sm:text-[38px] tracking-[-0.04em] leading-none text-[#111214]">
                LANGSUNG
              </span>
              <span className="mt-1.5 font-mono text-[9px] tracking-[0.12em] uppercase text-[#111214]/50">
                KE SALDO PENJUAL
              </span>
            </div>

            <p className="text-[13px] leading-[1.5] text-[#111214]/70 max-w-[235px]">
              Setelah pembayaran terkonfirmasi, nilai penjualan langsung masuk
              ke saldo penjual. Status pengiriman tetap bisa dipantau di pesanan.
            </p>
          </div>

          {/* Right Skewed Charcoal Card (matching #2F3135 + venetian blind shadows) */}
          <div
            ref={rightCardRef}
            className="relative min-h-[400px] sm:min-h-[440px] rounded-xl overflow-hidden bg-[#2f3135] text-white p-6 flex flex-col justify-between shadow-xl will-change-transform group"
          >
            <div className="flex items-center justify-between relative z-10">
              <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white/75">
                03 · KOMPLAIN &amp; RETUR
              </span>
              <span className="w-2 h-2 rounded-full bg-[#ff4b2f] animate-pulse" />
            </div>

            <div className="relative my-4 flex-1 rounded-lg overflow-hidden bg-[#24262e]">
              <img
                src="/images/sneakers-blinds.jpg"
                alt="Sepatu koleksi bekas terkurasi"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            </div>

            <div className="relative z-10 flex items-end justify-between gap-4">
              <p className="text-[13px] leading-[1.45] text-white/75 max-w-[185px]">
                Jika barang tidak sesuai deskripsi, pembeli dapat mengajukan
                komplain beserta bukti langsung dari pesanan.
              </p>
              <span className="font-display font-semibold text-[42px] sm:text-[48px] leading-none tracking-[-0.04em] tabular-nums">
                03
              </span>
            </div>
          </div>
        </div>

        {/* Transaction safeguards */}
        <div className="mt-24 text-center">
          <p className="font-mono text-[10px] tracking-[0.18em] uppercase text-[#111214]/50 mb-8">
            SATU ALUR JELAS DARI TAWAR-MENAWAR HINGGA PESANAN SELESAI
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-10 sm:gap-x-14 gap-y-5">
            {safeguards.map((p) => (
              <div
                key={p.name}
                className="group flex flex-col items-center gap-0.5 transition-opacity hover:opacity-100 opacity-75"
              >
                <span className="font-display font-semibold text-[18px] sm:text-[21px] tracking-[-0.02em] text-[#111214]">
                  {p.name}
                </span>
                <span className="font-mono text-[8px] tracking-[0.14em] uppercase text-[#111214]/45">
                  {p.note}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Signature Trionn 1px Crosshair Divider */}
        <div className="mt-20 flex flex-col items-center">
          <div className="w-full max-w-xl flex items-center">
            <div className="flex-1 h-[1px] bg-black/12" />
            <span className="mx-3 font-mono text-xs text-black/45 leading-none">
              ×
            </span>
            <div className="flex-1 h-[1px] bg-black/12" />
          </div>
          <div className="w-[1px] h-16 bg-black/12" />
        </div>
      </div>
    </section>
  );
}
