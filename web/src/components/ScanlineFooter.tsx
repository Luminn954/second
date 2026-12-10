"use client";

import { useEffect, useRef, useState } from "react";

interface ScanlineFooterProps {
  onOpenSellModal: () => void;
  onOpenLogin: () => void;
  onOpenDashboard?: () => void;
  onExploreCatalog: () => void;
}

export default function ScanlineFooter({
  onOpenSellModal,
  onOpenLogin,
  onOpenDashboard,
  onExploreCatalog,
}: ScanlineFooterProps) {
  const [jakartaTime, setJakartaTime] = useState("--:--");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: -999, y: -999, active: false });

  // Live WIB (Asia/Jakarta) Clock matching Trionn's "IST → 07:43"
  useEffect(() => {
    const updateClock = () => {
      try {
        const formatted = new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date());
        setJakartaTime(formatted.replace(".", ":"));
      } catch {
        const now = new Date();
        setJakartaTime(
          `${String(now.getHours()).padStart(2, "0")}:${String(
            now.getMinutes()
          ).padStart(2, "0")}`
        );
      }
    };
    updateClock();
    const id = setInterval(updateClock, 15000);
    return () => clearInterval(id);
  }, []);

  // Interactive Horizontal-Scanline Giant Wordmark Canvas (exact Trionn footer signature!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = canvas.parentElement?.clientWidth || window.innerWidth;
    let height = Math.max(150, Math.min(270, width * 0.2));
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Offscreen mask canvas containing solid bold wordmark "SECOND"
    const maskCanvas = document.createElement("canvas");
    const maskCtx = maskCanvas.getContext("2d");

    interface ScanRow {
      y: number;
      segments: { x1: number; x2: number }[];
      offsetX: number;
      velX: number;
      heat: number;
    }

    let rows: ScanRow[] = [];

    const buildScanlines = () => {
      width = canvas.parentElement?.clientWidth || window.innerWidth;
      height = Math.max(130, Math.min(260, Math.round(width * 0.195)));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!maskCtx) return;
      maskCanvas.width = width;
      maskCanvas.height = height;
      maskCtx.clearRect(0, 0, width, height);
      maskCtx.fillStyle = "#ffffff";
      maskCtx.textAlign = "center";
      maskCtx.textBaseline = "middle";

      // Fit giant bold "SECOND" cleanly edge-to-edge across full width
      const fontSize = Math.min(height * 1.16, width * 0.265);
      maskCtx.font = `700 ${fontSize}px "Inter", sans-serif`;
      maskCtx.fillText("SECOND", width / 2, height * 0.54);

      const img = maskCtx.getImageData(0, 0, width, height).data;
      const lineGap = Math.max(6, Math.round(height / 30));
      rows = [];

      for (let y = 4; y < height - 2; y += lineGap) {
        const segments: { x1: number; x2: number }[] = [];
        let inSeg = false;
        let segStart = 0;

        for (let x = 0; x < width; x += 2) {
          const alpha = img[(y * width + x) * 4 + 3];
          if (alpha > 110 && !inSeg) {
            inSeg = true;
            segStart = x;
          } else if (alpha <= 110 && inSeg) {
            inSeg = false;
            segments.push({ x1: segStart, x2: x });
          }
        }
        if (inSeg) {
          segments.push({ x1: segStart, x2: width });
        }

        if (segments.length > 0) {
          rows.push({ y, segments, offsetX: 0, velX: 0, heat: 0 });
        }
      }
    };

    buildScanlines();
    window.addEventListener("resize", buildScanlines);

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const p = pointerRef.current;

      rows.forEach((row, idx) => {
        if (p.active) {
          const dy = Math.abs(p.y - row.y);
          if (dy < 26) {
            const influence = 1 - dy / 26;
            const dir = p.x < width * 0.5 ? 1 : -1;
            row.velX += dir * influence * 3.8;
            row.heat = Math.min(1, row.heat + 0.14);
          }
        }

        // Smooth spring back
        row.velX += -row.offsetX * 0.11;
        row.velX *= 0.84;
        row.offsetX += row.velX;
        row.heat = Math.max(0, row.heat - 0.035);

        ctx.strokeStyle =
          row.heat > 0.05
            ? `rgba(255, 92, 56, ${0.38 + row.heat * 0.6})`
            : "rgba(255, 255, 255, 0.34)";
        ctx.lineWidth = row.heat > 0.05 ? 1.45 : 1.05;

        ctx.beginPath();
        row.segments.forEach((seg) => {
          ctx.moveTo(seg.x1 + row.offsetX, row.y);
          ctx.lineTo(seg.x2 + row.offsetX, row.y);
        });
        ctx.stroke();
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", buildScanlines);
    };
  }, []);

  return (
    <footer
      id="footer"
      data-polarity="dark"
      className="relative min-h-screen flex flex-col justify-between bg-[#040508] text-white pt-28 pb-8 px-5 sm:px-8 lg:px-10 overflow-hidden"
    >
      {/* Subtle dark atmospheric smoke gradient matching Trionn footer */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 72% 65%, rgba(255,255,255,0.045) 0%, rgba(4,5,8,0.96) 72%)",
        }}
      />

      <div className="relative z-10 max-w-6xl mx-auto">
        {/* Top Row: Eyebrow + Live Jakarta WIB Clock */}
        <div className="flex items-center justify-between font-mono text-[10px] sm:text-[11px] tracking-[0.12em] uppercase text-white/60 pb-8">
          <span>BERI KESEMPATAN KEDUA UNTUK BARANG BERKUALITAS.</span>
          <span className="tabular-nums">WIB → {jakartaTime}</span>
        </div>

        {/* Main CTA Split Row */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-10 items-end pb-14 border-b border-white/10">
          <h2 className="text-[42px] sm:text-[62px] lg:text-[72px] leading-[0.98] tracking-[-0.045em] font-normal text-[#f2f3f5]">
            Siap jual atau temukan
            <br />
            barang incaranmu?
          </h2>

          <div className="flex flex-col gap-5 lg:ml-auto lg:w-[290px]">
            <button
              type="button"
              onClick={onOpenSellModal}
              className="mono-link text-white w-full cursor-pointer"
            >
              <span>MULAI JUAL BARANG</span>
              <span className="mono-arrow">→</span>
            </button>
            <button
              type="button"
              onClick={onExploreCatalog}
              className="mono-link text-white/85 hover:text-white w-full cursor-pointer"
            >
              <span>JELAJAHI KATALOG TERBARU</span>
              <span className="mono-arrow">→</span>
            </button>
            {onOpenDashboard ? (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="mono-link text-[#2dd4bf] hover:text-white w-full cursor-pointer"
              >
                <span>BUKA DASBOR PENGGUNA</span>
                <span className="mono-arrow">→</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="mono-link text-white/75 hover:text-white w-full cursor-pointer"
              >
                <span>MASUK / DAFTAR AKUN</span>
                <span className="mono-arrow">→</span>
              </button>
            )}
          </div>
        </div>

        {/* Mid Metadata Grid matching Trionn Footer */}
        <div className="py-10 grid grid-cols-1 sm:grid-cols-3 gap-8 items-start text-[13px]">
          <div className="flex flex-col gap-5">
            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white/50">
              ©SECOND® 2026
            </span>
            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white/60">
              GERAKKAN KURSOR DI GARIS BAWAH.
            </span>
          </div>

          <div>
            <div className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/45 mb-3">
              TENTANG &amp; DUKUNGAN
            </div>
            <div className="max-w-[260px] text-white/70 leading-[1.55]">
              Platform jual beli barang bekas terkurasi dengan pembayaran yang
              menambah saldo penjual, chat nego, serta pilihan kurir dan ketemuan.
            </div>
          </div>

          <div>
            <div className="font-mono text-[10px] tracking-[0.14em] uppercase text-white/45 mb-3">
              JELAJAHI PLATFORM
            </div>
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-6 text-white/85">
              <a
                href="#katalog"
                className="hover:text-[#ff4b2f] transition-colors"
              >
                Katalog
              </a>
              <a
                href="#ekosistem"
                className="hover:text-[#ff4b2f] transition-colors"
              >
                Cara kerja
              </a>
              <a
                href="#cerita"
                className="hover:text-[#ff4b2f] transition-colors"
              >
                Alur transaksi
              </a>
              <a
                href="#kurasi-motion"
                className="hover:text-[#ff4b2f] transition-colors"
              >
                Galeri kurasi
              </a>
            </div>
          </div>
        </div>

        {/* Full-Width Interactive Horizontal-Scanline Wordmark "SECOND" */}
        <div
          className="mt-4 w-full cursor-crosshair"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            pointerRef.current.x = e.clientX - rect.left;
            pointerRef.current.y = e.clientY - rect.top;
            pointerRef.current.active = true;
          }}
          onPointerLeave={() => {
            pointerRef.current.active = false;
          }}
        >
          <canvas ref={canvasRef} className="w-full block" />
        </div>
      </div>
    </footer>
  );
}
