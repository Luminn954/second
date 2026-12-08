"use client";

import { useEffect, useLayoutEffect, useState } from "react";

interface PreloaderProps {
  onComplete: () => void;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export default function Preloader({ onComplete }: PreloaderProps) {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [done, setDone] = useState(false);

  useIsomorphicLayoutEffect(() => {
    try {
      if (window.sessionStorage.getItem("bekas_transition") === "to-home") {
        window.sessionStorage.removeItem("bekas_transition");
        setDone(true);
        onComplete();
        return;
      }
    } catch {
      // ignore
    }

    let rafId = 0;
    const start = performance.now();
    const duration = 980;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Smooth easeOutQuart
      const eased = 1 - Math.pow(1 - t, 4);
      const val = Math.round(eased * 100);
      setProgress(val);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setTimeout(() => {
          setExiting(true);
          onComplete();
          setTimeout(() => setDone(true), 760);
        }, 120);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  if (done) return null;

  return (
    <div
      aria-hidden={exiting}
      className={`fixed inset-0 z-[100] flex flex-col justify-between bg-[#c8c8c8] text-[#111214] px-7 py-6 transition-transform duration-[760ms] ease-[cubic-bezier(0.76,0,0.24,1)] ${
        exiting ? "-translate-y-full pointer-events-none" : "translate-y-0"
      }`}
    >
      {/* Top crosshairs */}
      <div className="flex items-center justify-between">
        <span className="crosshair text-[#111214]/70" />
        <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-[#111214]/65">
          SECOND® — PASAR BARANG BEKAS TERKURASI
        </span>
        <span className="crosshair text-[#111214]/70" />
      </div>

      {/* Center outlined geometric triangle monogram */}
      <div className="flex flex-col items-center justify-center gap-6">
        <svg
          width="88"
          height="88"
          viewBox="0 0 88 88"
          fill="none"
          className="transition-transform duration-500"
          style={{ transform: `scale(${0.92 + (progress / 100) * 0.08})` }}
        >
          <path
            d="M44 10L79 73H9L44 10Z"
            stroke="#111214"
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeDasharray="220"
            strokeDashoffset={220 - (220 * progress) / 100}
          />
          <path
            d="M44 35L59 62H29L44 35Z"
            fill="#d9432b"
            fillOpacity={0.18 + (progress / 100) * 0.82}
            stroke="#d9432b"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>

        <div className="w-56 h-[1px] bg-[#111214]/15 overflow-hidden">
          <div
            className="h-full bg-[#111214] transition-all duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Bottom crosshairs & monospace counter */}
      <div className="flex items-center justify-between">
        <span className="crosshair text-[#111214]/70" />
        <div className="flex items-baseline gap-2 font-mono text-xs tracking-[0.12em]">
          <span className="text-[#111214]/55">MEMUAT</span>
          <span className="text-lg font-medium tabular-nums">
            {String(progress).padStart(2, "0")}%
          </span>
        </div>
        <span className="crosshair text-[#111214]/70" />
      </div>
    </div>
  );
}
