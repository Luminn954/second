"use client";

import { useMemo, useState } from "react";
import { CHART_SERIES } from "@/data/dashboard";
import { formatRupiah } from "@/data/marketplace";

interface DashboardChartProps {
  theme: "dark" | "light";
}

export default function DashboardChart({ theme }: DashboardChartProps) {
  const [range, setRange] = useState<"7D" | "30D" | "90D">("7D");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const data = CHART_SERIES[range];
  const isDark = theme === "dark";

  const { linePath, areaPath, points, maxVal } = useMemo(() => {
    const w = 640;
    const h = 210;
    const padX = 28;
    const padTop = 22;
    const padBottom = 30;
    const maxV = Math.max(...data.map((d) => d.value)) * 1.12;
    const stepX =
      data.length > 1 ? (w - padX * 2) / (data.length - 1) : w - padX * 2;

    const pts = data.map((d, i) => ({
      ...d,
      x: padX + i * stepX,
      y: padTop + (1 - d.value / maxV) * (h - padTop - padBottom),
    }));

    // Smooth cubic bezier spline
    let dLine = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) * 0.5;
      dLine += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }

    const baseY = h - padBottom;
    const dArea = `${dLine} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
    return { linePath: dLine, areaPath: dArea, points: pts, maxVal: maxV };
  }, [data]);

  const activePoint =
    hoverIdx !== null && points[hoverIdx]
      ? points[hoverIdx]
      : points[points.length - 1];

  return (
    <div
      className={`rounded-2xl border p-5 sm:p-6 transition-colors duration-500 ${
        isDark
          ? "bg-[#0e1116]/90 border-white/[0.08] text-white"
          : "bg-[#dfddd9] border-black/10 text-[#111214]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <span
            className={`font-mono text-[10px] tracking-[0.14em] uppercase block ${
              isDark ? "text-[#2dd4bf]" : "text-[#d9432b]"
            }`}
          >
            PERFORMA TRANSAKSI ESCROW
          </span>
          <div className="mt-1.5 flex items-baseline gap-3">
            <span className="font-display text-[26px] sm:text-[30px] font-semibold tracking-[-0.035em] tabular-nums">
              {formatRupiah(activePoint.value)}
            </span>
            <span
              className={`font-mono text-[10px] tracking-[0.08em] uppercase ${
                isDark ? "text-white/50" : "text-[#111214]/55"
              }`}
            >
              {activePoint.label} • {activePoint.orders} order
            </span>
          </div>
        </div>

        {/* Range Pill Switcher */}
        <div
          className={`inline-flex p-1 rounded-full border ${
            isDark
              ? "bg-[#08090b] border-white/[0.08]"
              : "bg-[#d5d2cc] border-black/10"
          }`}
        >
          {(["7D", "30D", "90D"] as const).map((r) => {
            const active = range === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setRange(r);
                  setHoverIdx(null);
                }}
                className={`px-3 py-1 rounded-full font-mono text-[10px] tracking-[0.08em] uppercase transition-all cursor-pointer ${
                  active
                    ? isDark
                      ? "bg-white text-[#111214] font-medium"
                      : "bg-[#111214] text-white font-medium"
                    : isDark
                    ? "text-white/55 hover:text-white"
                    : "text-[#111214]/60 hover:text-[#111214]"
                }`}
              >
                {r === "7D" ? "7 Hari" : r === "30D" ? "30 Hari" : "90 Hari"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Animated Interactive SVG Spline Chart */}
      <div className="relative w-full">
        <svg
          key={range}
          viewBox="0 0 640 210"
          className="w-full h-[195px] sm:h-[220px] overflow-visible select-none"
        >
          <defs>
            <linearGradient id="secondChartFill" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isDark ? "#14b8a6" : "#d9432b"}
                stopOpacity="0.32"
              />
              <stop
                offset="100%"
                stopColor={isDark ? "#14b8a6" : "#d9432b"}
                stopOpacity="0"
              />
            </linearGradient>
          </defs>

          {/* Horizontal architectural gridlines */}
          {[0.25, 0.5, 0.75, 1].map((frac, i) => {
            const y = 22 + frac * (210 - 52);
            return (
              <g key={i}>
                <line
                  x1="28"
                  y1={y}
                  x2="612"
                  y2={y}
                  stroke={
                    isDark ? "rgba(255,255,255,0.06)" : "rgba(17,18,20,0.08)"
                  }
                  strokeDasharray="3 6"
                />
                {i === 0 && (
                  <text
                    x="612"
                    y={y - 5}
                    textAnchor="end"
                    fill={
                      isDark ? "rgba(255,255,255,0.3)" : "rgba(17,18,20,0.4)"
                    }
                    fontSize="9"
                    fontFamily="var(--font-inter), Inter, sans-serif"
                  >
                    {Math.round((maxVal * 0.75) / 1000000)}JT
                  </text>
                )}
              </g>
            );
          })}

          {/* Area Fill */}
          <path
            d={areaPath}
            fill="url(#secondChartFill)"
            className="animate-[fadeIn_0.65s_ease-out]"
          />

          {/* Main Animated Stroke Path */}
          <path
            d={linePath}
            fill="none"
            stroke={isDark ? "#2dd4bf" : "#d9432b"}
            strokeWidth="2.4"
            strokeLinecap="round"
            style={{
              strokeDasharray: 1200,
              strokeDashoffset: 0,
              animation: "chartDraw 900ms cubic-bezier(0.22, 1, 0.36, 1) both",
            }}
          />

          {/* Vertical Hover Scrubber Hairline */}
          <line
            x1={activePoint.x}
            y1="16"
            x2={activePoint.x}
            y2="180"
            stroke={isDark ? "rgba(45,212,191,0.35)" : "rgba(217,67,43,0.35)"}
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Interactive Data Points */}
          {points.map((pt, idx) => {
            const isSelected = pt.label === activePoint.label;
            return (
              <g
                key={pt.label}
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
                className="cursor-pointer"
              >
                {/* Wide hit area */}
                <rect
                  x={pt.x - 24}
                  y="10"
                  width="48"
                  height="185"
                  fill="transparent"
                />
                {isSelected && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="11"
                    fill={
                      isDark
                        ? "rgba(45, 212, 191, 0.22)"
                        : "rgba(217, 67, 43, 0.2)"
                    }
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? "4.8" : "3.2"}
                  fill={
                    isSelected
                      ? isDark
                        ? "#2dd4bf"
                        : "#d9432b"
                      : isDark
                      ? "#0e1116"
                      : "#e6e4e2"
                  }
                  stroke={isDark ? "#2dd4bf" : "#d9432b"}
                  strokeWidth="2"
                />
                <text
                  x={pt.x}
                  y="202"
                  textAnchor="middle"
                  fill={
                    isSelected
                      ? isDark
                        ? "#ffffff"
                        : "#111214"
                      : isDark
                      ? "rgba(255,255,255,0.42)"
                      : "rgba(17,18,20,0.48)"
                  }
                  fontSize="10"
                  fontFamily="var(--font-inter), Inter, sans-serif"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
