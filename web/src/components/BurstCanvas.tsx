"use client";

import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";

export interface BurstCanvasHandle {
  burst: (
    x: number,
    y: number,
    kind?: "celebrate" | "heart",
    floatingText?: string
  ) => void;
  flyOrb: (
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color?: string,
    onArrive?: () => void
  ) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  decay: number;
  color: string;
  shape: "dot" | "ring" | "streak";
  rot?: number;
}

interface FlyOrb {
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
  t: number;
  color: string;
  trail: { x: number; y: number }[];
  onArrive?: () => void;
}

interface FloatingLabel {
  x: number;
  y: number;
  vy: number;
  text: string;
  alpha: number;
  color: string;
}

/**
 * 60fps tactile physics FX engine:
 * - 50-particle celebratory ember/gold/emerald fountain + double shockwave rings
 * - Parabolic Fly-to-Navbar glowing orbs with luminous comet tails (Heart -> Favorit, Buy -> Keranjang)
 * - Rising floating "+Rp ..." score feedback
 */
const BurstCanvas = forwardRef<BurstCanvasHandle>(function BurstCanvas(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const orbsRef = useRef<FlyOrb[]>([]);
  const labelsRef = useRef<FloatingLabel[]>([]);
  const rafRef = useRef<number>(0);

  const spawnRingAndSparks = (
    x: number,
    y: number,
    kind: "celebrate" | "heart" | "arrive"
  ) => {
    const palette =
      kind === "heart"
        ? ["#ff4b2f", "#fb7185", "#ffffff", "#fda4af"]
        : kind === "arrive"
        ? ["#ff4b2f", "#ffffff", "#fbbf24"]
        : ["#ff4b2f", "#ffffff", "#34d399", "#fbbf24", "#ff8a5b"];
    const count = kind === "celebrate" ? 48 : kind === "heart" ? 20 : 16;

    // Double shockwave ripple
    particlesRef.current.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 10,
      alpha: 0.85,
      decay: 0.032,
      color: kind === "celebrate" ? "#34d399" : "#ff4b2f",
      shape: "ring",
    });
    if (kind === "celebrate") {
      particlesRef.current.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 4,
        alpha: 0.7,
        decay: 0.022,
        color: "#ff4b2f",
        shape: "ring",
      });
    }

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed =
        kind === "celebrate"
          ? 3.8 + Math.random() * 8.2
          : 2.6 + Math.random() * 4.4;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (kind === "celebrate" ? 3.2 : 1.0),
        size:
          kind === "celebrate"
            ? 2.4 + Math.random() * 3.4
            : 2 + Math.random() * 2.4,
        alpha: 1,
        decay: 0.015 + Math.random() * 0.014,
        color: palette[i % palette.length],
        shape: i % 3 === 0 ? "streak" : "dot",
        rot: angle,
      });
    }
  };

  const runLoop = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (
      canvas.width !== Math.floor(window.innerWidth * dpr) ||
      canvas.height !== Math.floor(window.innerHeight * dpr)
    ) {
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // 1. Parabolic Flying Orbs (Heart -> Favorit, Buy -> Cart)
    const aliveOrbs: FlyOrb[] = [];
    for (const o of orbsRef.current) {
      o.t = Math.min(1, o.t + 0.036);
      // Cubic ease-in-out
      const e =
        o.t < 0.5 ? 4 * o.t * o.t * o.t : 1 - Math.pow(-2 * o.t + 2, 3) / 2;
      const u = 1 - e;
      const x = u * u * o.sx + 2 * u * e * o.cx + e * e * o.ex;
      const y = u * u * o.sy + 2 * u * e * o.cy + e * e * o.ey;
      o.trail.push({ x, y });
      if (o.trail.length > 14) o.trail.shift();

      // Luminous comet tail
      for (let i = 1; i < o.trail.length; i++) {
        const frac = i / o.trail.length;
        ctx.save();
        ctx.strokeStyle = o.color;
        ctx.globalAlpha = frac * 0.7;
        ctx.lineWidth = frac * 7.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(o.trail[i - 1].x, o.trail[i - 1].y);
        ctx.lineTo(o.trail[i].x, o.trail[i].y);
        ctx.stroke();
        ctx.restore();
      }

      // Glowing core orb
      ctx.save();
      ctx.shadowColor = o.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = o.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      if (o.t >= 1) {
        spawnRingAndSparks(o.ex, o.ey, "arrive");
        o.onArrive?.();
      } else {
        aliveOrbs.push(o);
      }
    }
    orbsRef.current = aliveOrbs;

    // 2. Particles & Shockwave Rings
    const aliveP: Particle[] = [];
    for (const p of particlesRef.current) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.945;
      p.vy = p.vy * 0.945 + (p.shape === "ring" ? 0 : 0.17);
      p.alpha -= p.decay;
      if (p.shape === "ring") p.size += 3.2;

      if (p.alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        if (p.shape === "ring") {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.shape === "streak") {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.7;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        aliveP.push(p);
      }
    }
    particlesRef.current = aliveP;

    // 3. Rising Floating Score Labels ("+Rp 2.876.250")
    const aliveL: FloatingLabel[] = [];
    for (const l of labelsRef.current) {
      l.y += l.vy;
      l.vy *= 0.96;
      l.alpha -= 0.014;
      if (l.alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, l.alpha);
        ctx.font = '700 18px "Inter", sans-serif';
        ctx.textAlign = "center";
        ctx.shadowColor = "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 12;
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, l.x, l.y);
        ctx.restore();
        aliveL.push(l);
      }
    }
    labelsRef.current = aliveL;

    if (aliveP.length > 0 || aliveOrbs.length > 0 || aliveL.length > 0) {
      rafRef.current = requestAnimationFrame(runLoop);
    } else {
      rafRef.current = 0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  };

  useImperativeHandle(ref, () => ({
    burst(
      x: number,
      y: number,
      kind: "celebrate" | "heart" = "celebrate",
      floatingText?: string
    ) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      spawnRingAndSparks(x, y, kind);
      if (floatingText) {
        labelsRef.current.push({
          x,
          y: y - 16,
          vy: -2.1,
          text: floatingText,
          alpha: 1,
          color: kind === "heart" ? "#ff6b52" : "#34d399",
        });
      }
      if (!rafRef.current) rafRef.current = requestAnimationFrame(runLoop);
    },
    flyOrb(
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      color = "#ff4b2f",
      onArrive?: () => void
    ) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        onArrive?.();
        return;
      }
      const midX = (fromX + toX) * 0.5 + (fromX > toX ? -70 : 70);
      const midY = Math.min(fromY, toY) - 110;
      orbsRef.current.push({
        sx: fromX,
        sy: fromY,
        cx: midX,
        cy: midY,
        ex: toX,
        ey: toY,
        t: 0,
        color,
        trail: [{ x: fromX, y: fromY }],
        onArrive,
      });
      if (!rafRef.current) rafRef.current = requestAnimationFrame(runLoop);
    },
  }));

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-[122] pointer-events-none"
    />
  );
});

export default BurstCanvas;
