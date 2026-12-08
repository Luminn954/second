"use client";

import { useRef, useState } from "react";

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: "teal" | "ember" | "neutral";
  maxTilt?: number;
}

/**
 * Interactive 60fps 3D perspective magnetic tilt card with live cursor spotlight glare.
 */
export default function TiltCard({
  children,
  className = "",
  glowColor = "teal",
  maxTilt = 4.5,
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState({
    transform: "perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0,0,0)",
    glowX: 50,
    glowY: 50,
    hovering: false,
  });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotY = (px - 0.5) * maxTilt * 2;
    const rotX = (0.5 - py) * maxTilt * 2;
    setStyle({
      transform: `perspective(1000px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translate3d(0,-2px,0)`,
      glowX: Math.round(px * 100),
      glowY: Math.round(py * 100),
      hovering: true,
    });
  };

  const handleLeave = () => {
    setStyle({
      transform: "perspective(1000px) rotateX(0deg) rotateY(0deg) translate3d(0,0,0)",
      glowX: 50,
      glowY: 50,
      hovering: false,
    });
  };

  const rgba =
    glowColor === "ember"
      ? "rgba(217, 67, 43, 0.16)"
      : glowColor === "neutral"
      ? "rgba(255, 255, 255, 0.08)"
      : "rgba(20, 184, 166, 0.16)";

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transform: style.transform,
        transition: style.hovering
          ? "transform 120ms ease-out"
          : "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className={`relative overflow-hidden will-change-transform ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: style.hovering ? 1 : 0,
          background: `radial-gradient(280px circle at ${style.glowX}% ${style.glowY}%, ${rgba}, transparent 70%)`,
        }}
      />
      {children}
    </div>
  );
}
