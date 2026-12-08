"use client";

import { useRef, useState } from "react";

interface EditorialPhotoFrameProps {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  cursorView?: boolean;
}

/**
 * Tactile 3D Art-Print frame with palpable ±8.5deg tilt, dynamic moving warm shadow,
 * glowing rim highlight, and glossy cursor specular sweep.
 */
export default function EditorialPhotoFrame({
  children,
  onClick,
  className = "",
  cursorView = true,
}: EditorialPhotoFrameProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [motion, setMotion] = useState({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
    sx: 0,
    sy: 18,
    active: false,
  });

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 16.5;
    const ry = (px - 0.5) * 16.5;
    setMotion({
      rx,
      ry,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      sx: Math.round((0.5 - px) * 26),
      sy: Math.round(24 + (0.5 - py) * 18),
      active: true,
    });
  };

  const onLeave = () => {
    setMotion({
      rx: 0,
      ry: 0,
      gx: 50,
      gy: 50,
      sx: 0,
      sy: 18,
      active: false,
    });
  };

  return (
    <div
      ref={ref}
      onClick={onClick}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      data-cursor={cursorView ? "view" : undefined}
      style={{
        transform: motion.active
          ? `perspective(900px) rotateX(${motion.rx.toFixed(2)}deg) rotateY(${motion.ry.toFixed(2)}deg) translate3d(0,-7px,0) scale(1.015)`
          : "perspective(900px) rotateX(0deg) rotateY(0deg) translate3d(0,0,0) scale(1)",
        boxShadow: motion.active
          ? `${motion.sx}px ${motion.sy}px 44px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.22)`
          : "0 10px 24px rgba(0, 0, 0, 0.16), 0 0 0 1px rgba(255, 255, 255, 0.06)",
        transition: motion.active
          ? "transform 110ms ease-out, box-shadow 140ms ease-out"
          : "transform 580ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 520ms ease",
      }}
      className={`relative overflow-hidden will-change-transform ${className}`}
    >
      {children}
      {/* Dramatic glossy diagonal light sweep tracking cursor */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-250"
        style={{
          opacity: motion.active ? 1 : 0,
          background: `radial-gradient(320px circle at ${motion.gx}% ${motion.gy}%, rgba(255,255,255,0.28), rgba(255,107,82,0.08) 42%, transparent 72%)`,
        }}
      />
    </div>
  );
}
