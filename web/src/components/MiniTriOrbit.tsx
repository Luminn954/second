"use client";

import { useEffect, useRef } from "react";

interface MiniTriOrbitProps {
  theme: "dark" | "light";
}

/**
 * Compact 3D rigid orbiting triangle with axis-spinning metallic spheres
 * echoing the Login portal's TriCylinderSculpture inside the Dashboard hero.
 */
export default function MiniTriOrbit({ theme }: MiniTriOrbitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 186;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let hovering = false;
    let boost = 0;

    const onEnter = () => {
      hovering = true;
    };
    const onLeave = () => {
      hovering = false;
    };
    const onClick = () => {
      boost = Math.min(4, boost + 2.4);
    };

    canvas.addEventListener("pointerenter", onEnter);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);

    const rot3D = (
      v: { x: number; y: number; z: number },
      rx: number,
      ry: number,
      rz: number
    ) => {
      const cz = Math.cos(rz);
      const sz = Math.sin(rz);
      const x1 = v.x * cz - v.y * sz;
      const y1 = v.x * sz + v.y * cz;
      const z1 = v.z;
      const cy = Math.cos(ry);
      const sy = Math.sin(ry);
      const x2 = x1 * cy + z1 * sy;
      const y2 = y1;
      const z2 = -x1 * sy + z1 * cy;
      const cx = Math.cos(rx);
      const sx = Math.sin(rx);
      return { x: x2, y: y2 * cx - z2 * sx, z: y2 * sx + z2 * cx };
    };

    let rafId = 0;
    let t = 0;
    let orbit = 0;
    let last = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      boost *= Math.pow(0.25, dt);
      orbit += dt * (1.0 + (hovering ? 0.45 : 0) + boost * 1.4);

      const isDark = themeRef.current === "dark";
      const accentRgb = isDark ? "20, 184, 166" : "217, 67, 43";

      ctx.clearRect(0, 0, size, size);
      const cx = size * 0.5;
      const cy = size * 0.5 + Math.sin(t * 1.6) * 2;
      const triR = 54;
      const ballR = 14.5;

      // Ambient radial aura
      const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, 82);
      aura.addColorStop(0, `rgba(${accentRgb}, ${isDark ? 0.2 : 0.16})`);
      aura.addColorStop(1, `rgba(${accentRgb}, 0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, 82, 0, Math.PI * 2);
      ctx.fill();

      // Dashed orbital ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, triR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, ${isDark ? 0.26 : 0.34})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.lineDashOffset = -orbit * 14;
      ctx.stroke();
      ctx.restore();

      const rx = Math.sin(t * 0.45) * 0.22;
      const ry = Math.cos(t * 0.38) * 0.22;

      const verts = [0, 1, 2].map((i) => {
        const a = orbit + (i * Math.PI * 2) / 3;
        const v = rot3D(
          { x: Math.cos(a) * triR, y: Math.sin(a) * triR, z: 0 },
          rx,
          ry,
          0
        );
        const sc = 420 / (420 + v.z + 90);
        return { x: cx + v.x * sc, y: cy + v.y * sc, z: v.z, sc, i };
      });

      // Rigid triangular struts
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ].forEach(([a, b]) => {
        const va = verts[a];
        const vb = verts[b];
        const grad = ctx.createLinearGradient(va.x, va.y, vb.x, vb.y);
        if (isDark) {
          grad.addColorStop(0, "rgba(205, 224, 232, 0.5)");
          grad.addColorStop(0.5, "rgba(74, 96, 108, 0.38)");
          grad.addColorStop(1, "rgba(20, 184, 166, 0.32)");
        } else {
          grad.addColorStop(0, "rgba(17, 18, 20, 0.48)");
          grad.addColorStop(0.5, "rgba(85, 86, 90, 0.32)");
          grad.addColorStop(1, "rgba(217, 67, 43, 0.36)");
        }
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineWidth = 9.5;
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(va.x, va.y);
        ctx.lineTo(vb.x, vb.y);
        ctx.stroke();
        ctx.restore();
      });

      // Center monogram core
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? "rgba(14, 17, 22, 0.92)" : "rgba(17, 18, 20, 0.92)";
      ctx.fill();
      ctx.strokeStyle = `rgba(${accentRgb}, 0.55)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = isDark ? "#2dd4bf" : "#ff6b52";
      ctx.font = '700 13px "Inter", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("B®", cx, cy + 0.5);
      ctx.restore();

      // Depth-sorted axis-spinning 3D spheres
      [...verts]
        .sort((a, b) => b.z - a.z)
        .forEach((v) => {
          const r = ballR * v.sc;
          const yaw = t * 2.1 + orbit * 0.7 + v.i * 1.2;
          const pitch = 0.35 + Math.sin(t + v.i) * 0.25;

          ctx.save();
          ctx.beginPath();
          ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
          ctx.clip();

          const bg = ctx.createRadialGradient(
            v.x - r * 0.3,
            v.y - r * 0.32,
            r * 0.1,
            v.x,
            v.y,
            r * 1.08
          );
          if (isDark) {
            bg.addColorStop(0, "#f0fdfa");
            bg.addColorStop(0.55, "#94b5be");
            bg.addColorStop(1, "#232a32");
          } else {
            bg.addColorStop(0, "#ffffff");
            bg.addColorStop(0.55, "#c4c2be");
            bg.addColorStop(1, "#2f3135");
          }
          ctx.fillStyle = bg;
          ctx.fillRect(v.x - r - 1, v.y - r - 1, r * 2 + 2, r * 2 + 2);

          // Spinning equator & prime meridian
          const drawRing = (fn: (a: number) => { x: number; y: number; z: number }, accent: boolean) => {
            ctx.beginPath();
            let started = false;
            for (let s = 0; s <= 24; s++) {
              const a = (s / 24) * Math.PI * 2;
              const u = fn(a);
              const p = rot3D(u, pitch, yaw, v.i * 0.5);
              if (p.z >= -0.05) {
                const px = v.x + p.x * r;
                const py = v.y + p.y * r;
                if (!started) {
                  ctx.moveTo(px, py);
                  started = true;
                } else {
                  ctx.lineTo(px, py);
                }
              } else {
                started = false;
              }
            }
            ctx.strokeStyle = accent
              ? `rgba(${accentRgb}, 0.85)`
              : "rgba(17, 18, 20, 0.34)";
            ctx.lineWidth = accent ? 1.35 : 0.9;
            ctx.stroke();
          };

          drawRing((a) => ({ x: Math.cos(a), y: 0, z: Math.sin(a) }), true);
          drawRing((a) => ({ x: Math.cos(a), y: Math.sin(a), z: 0 }), false);
          drawRing((a) => ({ x: 0, y: Math.sin(a), z: Math.cos(a) }), false);

          // Equator dot
          const dot = rot3D({ x: 1, y: 0, z: 0 }, pitch, yaw, v.i * 0.5);
          if (dot.z > 0.05) {
            ctx.beginPath();
            ctx.arc(v.x + dot.x * r, v.y + dot.y * r, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = isDark ? "#2dd4bf" : "#d9432b";
            ctx.fill();
          }

          ctx.restore();

          ctx.save();
          ctx.beginPath();
          ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${accentRgb}, ${hovering ? 0.72 : 0.35})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        });

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerenter", onEnter);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <canvas
        ref={canvasRef}
        title="Klik untuk mempercepat orbit 3D"
        className="block cursor-pointer"
      />
      <span
        className={`mt-1 font-mono text-[8.5px] tracking-[0.16em] uppercase ${
          theme === "dark" ? "text-white/40" : "text-[#111214]/50"
        }`}
      >
        BUY • NEGO • ESCROW
      </span>
    </div>
  );
}
