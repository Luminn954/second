"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Flame, Search, Zap } from "lucide-react";

interface HeroSectionProps {
  ready: boolean;
  searchQuery: string;
  onSearch: (query: string) => void;
  onExploreCatalog: () => void;
  onOpenSellModal: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  ember: boolean;
}

interface TensionLine {
  yStartRatio: number;
  yEndRatio: number;
  ctrlYOffset: number;
  velocity: number;
  glow: number;
}

export default function HeroSection({
  ready,
  searchQuery,
  onSearch,
  onExploreCatalog,
  onOpenSellModal,
}: HeroSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [blastCount, setBlastCount] = useState(0);
  const [searchValue, setSearchValue] = useState(searchQuery);

  useEffect(() => {
    setSearchValue(searchQuery);
  }, [searchQuery]);

  const pointerRef = useRef({
    x: -999,
    y: -999,
    prevX: -999,
    prevY: -999,
    active: false,
    holding: false,
    holdCharge: 0,
    blastPulse: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    // Diagonal tension strings matching Trionn's hero hairlines
    const lines: TensionLine[] = [
      { yStartRatio: 0.86, yEndRatio: 0.08, ctrlYOffset: 0, velocity: 0, glow: 0 },
      { yStartRatio: 0.98, yEndRatio: 0.22, ctrlYOffset: 0, velocity: 0, glow: 0 },
      { yStartRatio: 1.08, yEndRatio: 0.42, ctrlYOffset: 0, velocity: 0, glow: 0 },
    ];

    const particles: Particle[] = [];
    // Ambient floating dust embers
    const ambientDust = Array.from({ length: 42 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.4,
      speedY: -0.12 - Math.random() * 0.25,
      speedX: (Math.random() - 0.5) * 0.16,
      ember: Math.random() > 0.55,
      alpha: 0.15 + Math.random() * 0.45,
    }));

    const triggerBlast = (cx: number, cy: number) => {
      pointerRef.current.blastPulse = 1;
      setBlastCount((c) => c + 1);
      for (let i = 0; i < 68; i++) {
        const angle = (Math.PI * 2 * i) / 68 + (Math.random() - 0.5) * 0.25;
        const speed = 2.4 + Math.random() * 8.5;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          maxLife: 0.7 + Math.random() * 0.65,
          size: 1.2 + Math.random() * 2.6,
          ember: Math.random() > 0.22,
        });
      }
      lines.forEach((line, idx) => {
        line.velocity += (idx % 2 === 0 ? 1 : -1) * 28;
        line.glow = 1;
      });
    };

    let angleY = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const drawMonolith = (
      cx: number,
      cy: number,
      rotY: number,
      charge: number,
      pulse: number
    ) => {
      const scale = Math.min(width, height) * 0.00092;
      const w = 78 * scale + charge * 10;
      const h = 235 * scale + charge * 14;
      const d = 64 * scale + charge * 8;
      const tiltX = 0.14 + (pointerRef.current.active ? (pointerRef.current.y / height - 0.5) * 0.22 : 0);

      // 8 vertices of sleek obsidian prism monolith
      const rawVerts = [
        [-w, -h, -d],
        [w, -h, -d],
        [w, h, -d],
        [-w, h, -d],
        [-w, -h, d],
        [w, -h, d],
        [w, h, d],
        [-w, h, d],
      ];

      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(tiltX);
      const sinX = Math.sin(tiltX);

      const proj = rawVerts.map(([x, y, z]) => {
        const rx = x * cosY - z * sinY;
        const rz1 = x * sinY + z * cosY;
        const ry = y * cosX - rz1 * sinX;
        const rz = y * sinX + rz1 * cosX;
        const fov = 760;
        const factor = fov / (fov + rz + 260);
        return { x: cx + rx * factor, y: cy + ry * factor, z: rz };
      });

      // Soft warm ember aura behind monolith
      const glowRadius = 190 + charge * 140 + pulse * 180;
      const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, glowRadius);
      aura.addColorStop(
        0,
        `rgba(217, 67, 43, ${0.08 + charge * 0.26 + pulse * 0.24})`
      );
      aura.addColorStop(0.55, `rgba(217, 67, 43, ${0.02 + charge * 0.08})`);
      aura.addColorStop(1, "rgba(4, 5, 8, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Draw faces sorted back-to-front
      const faces = [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [2, 3, 7, 6],
        [1, 2, 6, 5],
        [0, 3, 7, 4],
      ];

      const sortedFaces = faces
        .map((idxs) => ({
          idxs,
          avgZ: idxs.reduce((acc, i) => acc + proj[i].z, 0) / 4,
        }))
        .sort((a, b) => b.avgZ - a.avgZ);

      sortedFaces.forEach(({ idxs }, idx) => {
        ctx.beginPath();
        ctx.moveTo(proj[idxs[0]].x, proj[idxs[0]].y);
        for (let k = 1; k < 4; k++) {
          ctx.lineTo(proj[idxs[k]].x, proj[idxs[k]].y);
        }
        ctx.closePath();

        const grad = ctx.createLinearGradient(
          proj[idxs[0]].x,
          proj[idxs[0]].y,
          proj[idxs[2]].x,
          proj[idxs[2]].y
        );
        const shade = idx >= 3 ? 16 : 9;
        grad.addColorStop(0, `rgba(${shade}, ${shade + 1}, ${shade + 4}, 0.94)`);
        grad.addColorStop(1, `rgba(4, 5, 8, 0.97)`);
        ctx.fillStyle = grad;
        ctx.fill();

        // Warm metallic / ember edge rim
        const edgeAlpha = idx >= 3 ? 0.28 + charge * 0.45 + pulse * 0.4 : 0.08;
        ctx.strokeStyle =
          charge > 0.15 || pulse > 0.1
            ? `rgba(255, 118, 72, ${edgeAlpha})`
            : `rgba(235, 198, 130, ${edgeAlpha * 0.85})`;
        ctx.lineWidth = idx >= 3 ? 1.15 : 0.7;
        ctx.stroke();
      });

      // Horizontal precision gold/ember accent slits across the monolith (matching Trionn)
      const slitLevels = [-0.62, 0.22, 0.56];
      slitLevels.forEach((lvl) => {
        const yPos = cy + lvl * h * 0.82;
        const halfW = w * 0.54 * Math.abs(Math.cos(rotY)) + 16;
        const slitGrad = ctx.createLinearGradient(cx - halfW, yPos, cx + halfW, yPos);
        slitGrad.addColorStop(0, "rgba(255, 75, 47, 0)");
        slitGrad.addColorStop(
          0.5,
          `rgba(255, 196, 118, ${0.55 + charge * 0.4 + pulse * 0.3})`
        );
        slitGrad.addColorStop(1, "rgba(255, 75, 47, 0)");
        ctx.strokeStyle = slitGrad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - halfW, yPos);
        ctx.lineTo(cx + halfW, yPos);
        ctx.stroke();
      });
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      const p = pointerRef.current;
      const cx = width * 0.52;
      const cy = height * 0.5;

      // Handle hold-to-blast charging
      if (p.holding) {
        p.holdCharge = Math.min(1, p.holdCharge + dt * 1.15);
        setHoldProgress(Math.round(p.holdCharge * 100));
        if (p.holdCharge >= 1) {
          p.holding = false;
          p.holdCharge = 0;
          setHoldProgress(0);
          triggerBlast(cx, cy);
        }
      } else if (p.holdCharge > 0) {
        p.holdCharge = Math.max(0, p.holdCharge - dt * 2.2);
        setHoldProgress(Math.round(p.holdCharge * 100));
      }

      if (p.blastPulse > 0) {
        p.blastPulse = Math.max(0, p.blastPulse - dt * 1.4);
      }

      // Ambient embers
      ambientDust.forEach((d) => {
        d.x += d.speedX;
        d.y += d.speedY;
        if (d.y < -10) {
          d.y = height + 10;
          d.x = Math.random() * width;
        }
        if (d.x < -10) d.x = width + 10;
        if (d.x > width + 10) d.x = -10;

        ctx.fillStyle = d.ember
          ? `rgba(217, 67, 43, ${d.alpha * 0.75})`
          : `rgba(255, 255, 255, ${d.alpha * 0.35})`;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Interactive sweeping diagonal tension strings
      lines.forEach((line, idx) => {
        const x1 = -40;
        const y1 = height * line.yStartRatio;
        const x2 = width + 40;
        const y2 = height * line.yEndRatio;

        // Check pointer proximity to diagonal segment
        if (p.active) {
          const t = Math.max(0, Math.min(1, (p.x - x1) / (x2 - x1)));
          const lineYAtX = y1 + (y2 - y1) * t;
          const dist = Math.abs(p.y - lineYAtX);
          if (dist < 46) {
            const dy = p.y - p.prevY;
            const impulse = Math.max(-24, Math.min(24, dy * 0.85));
            line.velocity += impulse;
            line.glow = Math.min(1, line.glow + 0.16);
          }
        }

        // Spring physics
        const stiffness = 0.085;
        const damping = 0.89;
        line.velocity += -line.ctrlYOffset * stiffness;
        line.velocity *= damping;
        line.ctrlYOffset += line.velocity;
        line.glow = Math.max(0, line.glow - dt * 1.15);

        const midX = (x1 + x2) * 0.5;
        const midY = (y1 + y2) * 0.5 + line.ctrlYOffset;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(midX, midY, x2, y2);
        ctx.strokeStyle =
          line.glow > 0.04
            ? `rgba(255, 86, 52, ${0.14 + line.glow * 0.65})`
            : "rgba(255, 255, 255, 0.085)";
        ctx.lineWidth = 1 + line.glow * 0.9;
        ctx.stroke();
      });

      // 3D Rotating Monolith
      const mouseDrift = p.active ? (p.x / width - 0.5) * 0.45 : 0;
      angleY += dt * (0.42 + p.holdCharge * 3.8 + p.blastPulse * 2.5);
      drawMonolith(cx, cy, angleY + mouseDrift, p.holdCharge, p.blastPulse);

      // Blast particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vx *= 0.965;
        pt.vy *= 0.965;
        pt.life -= dt / pt.maxLife;
        if (pt.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = pt.ember
          ? `rgba(255, 92, 56, ${pt.life})`
          : `rgba(255, 232, 198, ${pt.life * 0.9})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
        ctx.fill();
      }

      // Blast shockwave ring
      if (p.blastPulse > 0.02) {
        const r = (1 - p.blastPulse) * Math.max(width, height) * 0.48;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 75, 47, ${p.blastPulse * 0.5})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      p.prevX = p.x;
      p.prevY = p.y;

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = sectionRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current.x = e.clientX - rect.left;
    pointerRef.current.y = e.clientY - rect.top;
    pointerRef.current.active = true;
  };

  const handlePointerLeave = () => {
    pointerRef.current.active = false;
    pointerRef.current.holding = false;
  };

  const startHold = () => {
    pointerRef.current.holding = true;
  };

  const endHold = () => {
    pointerRef.current.holding = false;
  };

  return (
    <section
      id="hero"
      ref={sectionRef}
      data-polarity="dark"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative min-h-screen w-full bg-[#040508] text-white overflow-hidden flex flex-col justify-between px-5 sm:px-8 lg:px-10 pt-28 pb-8 select-none"
    >
      {/* Full-bleed interactive Canvas (3D Monolith + Tension Strings + Blast) */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 pointer-events-none"
      />

      {/* Top-Left Editorial Hero Block (exact Trionn placement) */}
      <div className="relative z-10 max-w-2xl mt-2 sm:mt-6">
        <h1
          className={`font-sans font-normal tracking-[-0.045em] leading-[0.96] text-[46px] sm:text-[68px] lg:text-[84px] text-[#f2f3f5] transition-all duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            ready
              ? "opacity-100 translate-y-0 blur-0"
              : "opacity-0 translate-y-6 blur-md"
          }`}
        >
          Barang bekas,
          <br />
          bernilai lagi.
        </h1>

        <p
          className={`mt-5 max-w-lg text-[14px] sm:text-[15px] leading-[1.6] text-white/65 transition-all duration-1000 delay-100 ${
            ready ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
        >
          Jual beli barang bekas layak pakai lintas kategori dengan chat nego
          langsung, pembayaran ke saldo penjual, serta pilihan pengiriman kurir
          atau ketemuan.
        </p>

        <div
          className={`mt-9 flex flex-wrap items-center gap-7 sm:gap-9 transition-all duration-1000 delay-150 ${
            ready ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
        >
          <button
            type="button"
            onClick={onExploreCatalog}
            className="mono-link text-[#e1e4e7] hover:text-white cursor-pointer"
          >
            <span>JELAJAHI KATALOG</span>
            <span className="mono-arrow">→</span>
          </button>

          <button
            type="button"
            onClick={onOpenSellModal}
            className="mono-link text-[#e1e4e7] hover:text-white cursor-pointer"
          >
            <span>MULAI JUAL SEKARANG</span>
            <span className="mono-arrow">→</span>
          </button>
        </div>
      </div>

      <form
        aria-label="Cari barang di katalog"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(searchValue);
        }}
        className={`relative z-10 mt-8 flex w-full max-w-[440px] items-center gap-2 transition-all duration-1000 delay-300 ${
          ready ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <label htmlFor="hero-catalog-search" className="sr-only">
          Cari barang bekas
        </label>
        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-white/20 bg-white/[0.04] px-4 py-3 transition-colors focus-within:border-white/50">
          <Search className="h-4 w-4 shrink-0 text-white/55" aria-hidden="true" />
          <input
            id="hero-catalog-search"
            name="q"
            type="search"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder="Cari kamera, furnitur, jaket, dan lainnya"
            className="select-text min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/45"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-[#e6e4e2] px-5 font-mono text-[10px] font-medium tracking-[0.08em] text-[#111214] transition-colors hover:bg-white cursor-pointer"
        >
          CARI
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>

      {/* Bottom Interactive Row matching Trionn Hero Footer */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 items-end gap-6 pt-12">
        {/* Bottom-Left Scroll Button */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExploreCatalog}
            aria-label="Gulir ke katalog"
            className="w-9 h-9 rounded-full border border-white/25 hover:border-white/75 flex items-center justify-center text-white/70 hover:text-white transition-all duration-300 hover:translate-y-0.5 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-white/40 hidden sm:inline">
            GULIR UNTUK MENJELAJAH
          </span>
        </div>

        {/* Bottom-Center Interactive Hold-to-Blast Trigger */}
        <div className="flex flex-col items-center justify-center text-center">
          <button
            type="button"
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerCancel={endHold}
            onPointerLeave={endHold}
            className="group relative flex flex-col items-center gap-1.5 px-4 py-2 rounded-full cursor-pointer transition-transform active:scale-95"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.1em] uppercase text-white/90">
              <span>TAHAN UNTUK</span>
              <Flame className="w-3.5 h-3.5 text-[#ff4b2f] group-hover:scale-125 transition-transform" />
              <span>LEDAKKAN</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] uppercase text-white/60">
              <span>COBA</span>
              <Zap className="w-3 h-3 text-[#ff934f]" />
              <span>SENTUH GARISNYA.</span>
            </span>

            {/* Charge progress hairline */}
            <span className="mt-1 w-36 h-[2px] bg-white/10 rounded-full overflow-hidden block">
              <span
                className="block h-full bg-[#ff4b2f] transition-all duration-75"
                style={{ width: `${holdProgress}%` }}
              />
            </span>
          </button>
          {blastCount > 0 && (
            <span className="font-mono text-[9px] tracking-[0.12em] uppercase text-[#ff4b2f]/80 mt-0.5">
              GELOMBANG #{blastCount} TERPICU
            </span>
          )}
        </div>

        <div className="hidden md:block" aria-hidden />
      </div>
    </section>
  );
}
