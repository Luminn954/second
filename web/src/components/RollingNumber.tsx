"use client";

import { useEffect, useRef, useState } from "react";

interface RollingNumberProps {
  value: number;
  format?: "currency" | "integer";
  suffix?: string;
  duration?: number;
  className?: string;
}

export default function RollingNumber({
  value,
  format = "integer",
  suffix = "",
  duration = 950,
  className = "",
}: RollingNumberProps) {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const startVal = fromRef.current;
    const diff = value - startVal;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - startTime) / duration));
      // Silky easeOutExpo
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const current = Math.round(startVal + diff * eased);
      setDisplay(current);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        fromRef.current = value;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  const formatted =
    format === "currency"
      ? new Intl.NumberFormat("id-ID", {
          style: "currency",
          currency: "IDR",
          maximumFractionDigits: 0,
        }).format(display)
      : new Intl.NumberFormat("id-ID").format(display);

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}
