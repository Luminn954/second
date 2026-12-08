"use client";

import { useRef, useState } from "react";

interface MagneticButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  strength?: number;
}

/**
 * Tactile magnetic pill button that physically pulls toward the cursor on hover
 * and springs back elastically on leave.
 */
export default function MagneticButton({
  children,
  className = "",
  strength = 0.26,
  onPointerMove,
  onPointerLeave,
  style,
  ...rest
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0, active: false });

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      onPointerMove?.(e);
      return;
    }
    const el = ref.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width * 0.5)) * strength;
      const dy = (e.clientY - (r.top + r.height * 0.5)) * strength;
      setOffset({
        x: Math.max(-8, Math.min(8, dx)),
        y: Math.max(-6, Math.min(6, dy)),
        active: true,
      });
    }
    onPointerMove?.(e);
  };

  const handleLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    setOffset({ x: 0, y: 0, active: false });
    onPointerLeave?.(e);
  };

  return (
    <button
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        ...style,
        transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
        transition: offset.active
          ? "transform 110ms ease-out"
          : "transform 480ms cubic-bezier(0.34, 1.56, 0.64, 1)",
      }}
      className={`btn-sheen will-change-transform ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
