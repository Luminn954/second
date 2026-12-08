"use client";

import { useEffect, useRef } from "react";

interface TriCylinderSculptureProps {
  activeGlow?: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * A rigid three-sphere triangle travels around a shared orbital center.
 */
export default function TriCylinderSculpture({
  activeGlow = false,
}: TriCylinderSculptureProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glowRef = useRef(activeGlow);

  useEffect(() => {
    glowRef.current = activeGlow;
  }, [activeGlow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let size = 440;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : 440;
      size = Math.max(280, Math.min(460, w));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(size * dpr);
      canvas.height = Math.floor(size * dpr);
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const pointer = { tx: 0, ty: 0, x: 0, y: 0, hovering: false };
    let spinBoost = 0;

    const onMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    const onEnter = () => {
      pointer.hovering = true;
    };
    const onLeave = () => {
      pointer.hovering = false;
    };
    const onClick = () => {
      spinBoost = Math.min(4.2, spinBoost + 2.4);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    canvas.addEventListener("pointerenter", onEnter);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("click", onClick);

    const rotate3D = (v: Vec3, rx: number, ry: number, rz: number): Vec3 => {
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
      return {
        x: x2,
        y: y2 * cx - z2 * sx,
        z: y2 * sx + z2 * cx,
      };
    };

    const project = (v: Vec3, cx: number, cy: number, fov: number) => {
      const scale = fov / (fov + v.z + 240);
      return {
        x: cx + v.x * scale,
        y: cy + v.y * scale,
        scale,
        z: v.z,
      };
    };

    /**
     * Renders a true spinning 3D metallic sphere at (sx, sy) with radius r.
     * Projects rotating 3D meridian & latitude arcs + orbiting specular glints onto the sphere.
     */
    const drawSpinningSphere = (
      sx: number,
      sy: number,
      r: number,
      sphereYaw: number,
      spherePitch: number,
      sphereRoll: number,
      depthBright: number,
      tealMix: number
    ) => {
      // Elliptical drop shadow stays attached beneath each sphere as it orbits.
      ctx.save();
      ctx.translate(sx, sy + r * 0.5);
      ctx.scale(1, 0.55);
      const shadow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.65);
      shadow.addColorStop(0, "rgba(0, 0, 0, 0.72)");
      shadow.addColorStop(0.5, "rgba(0, 0, 0, 0.28)");
      shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.clip();

      // 1. Base 3D shaded sphere volume (warm titanium & obsidian shading)
      const lightX = sx - r * 0.32 + Math.cos(sphereYaw * 0.5) * r * 0.08;
      const lightY = sy - r * 0.34 + Math.sin(spherePitch * 0.5) * r * 0.06;
      const baseGrad = ctx.createRadialGradient(
        lightX,
        lightY,
        r * 0.06,
        sx,
        sy,
        r * 1.05
      );
      const bright = Math.round(236 + depthBright * 18);
      const mid = Math.round(166 + depthBright * 24);
      baseGrad.addColorStop(0, tealMix > 0.15 ? "#fff4f1" : `rgb(${bright}, ${bright - 2}, ${bright - 4})`);
      baseGrad.addColorStop(
        0.52,
        tealMix > 0.15 ? "#d8a89f" : `rgb(${mid}, ${mid - 2}, ${mid - 4})`
      );
      baseGrad.addColorStop(0.86, "#3a3c42");
      baseGrad.addColorStop(1, "#18191d");
      ctx.fillStyle = baseGrad;
      ctx.fillRect(sx - r - 2, sy - r - 2, r * 2 + 4, r * 2 + 4);

      // Helper to project a unit-sphere point rotated by the sphere's own live 3D spin
      const mapSpherePt = (ux: number, uy: number, uz: number) => {
        const p = rotate3D({ x: ux, y: uy, z: uz }, spherePitch, sphereYaw, sphereRoll);
        return { x: sx + p.x * r, y: sy + p.y * r, z: p.z };
      };

      // 2. Rotating 3D Meridian (Longitude) Curves across the sphere surface
      const numMeridians = 4;
      for (let m = 0; m < numMeridians; m++) {
        const phi = (m * Math.PI) / numMeridians;
        const steps = 28;
        ctx.beginPath();
        let started = false;
        for (let s = 0; s <= steps; s++) {
          const theta = -Math.PI / 2 + (s / steps) * Math.PI;
          const cosT = Math.cos(theta);
          const ux = cosT * Math.cos(phi);
          const uy = Math.sin(theta);
          const uz = cosT * Math.sin(phi);
          const pt = mapSpherePt(ux, uy, uz);
          if (pt.z >= -0.05) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        ctx.strokeStyle =
          m === 0
            ? `rgba(217, 67, 43, ${0.46 + tealMix * 0.44})`
            : `rgba(17, 18, 20, ${0.26 + depthBright * 0.14})`;
        ctx.lineWidth = m === 0 ? 1.5 : 1.05;
        ctx.stroke();
      }

      // 3. Rotating 3D Latitude Rings (including glowing teal equatorial groove)
      const latAngles = [-0.58, 0, 0.58];
      latAngles.forEach((lat) => {
        const y0 = Math.sin(lat);
        const rad0 = Math.cos(lat);
        const steps = 36;
        ctx.beginPath();
        let started = false;
        for (let s = 0; s <= steps; s++) {
          const a = (s / steps) * Math.PI * 2;
          const pt = mapSpherePt(rad0 * Math.cos(a), y0, rad0 * Math.sin(a));
          if (pt.z >= -0.05) {
            if (!started) {
              ctx.moveTo(pt.x, pt.y);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            started = false;
          }
        }
        const isEquator = lat === 0;
        ctx.strokeStyle = isEquator
          ? `rgba(255, 75, 47, ${0.52 + tealMix * 0.42})`
          : `rgba(17, 18, 20, ${0.24 + depthBright * 0.12})`;
        ctx.lineWidth = isEquator ? 1.6 : 1.0;
        ctx.stroke();
      });

      // 4. Orbiting surface marker nodes on the equator so rotation is unmistakably clear
      [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach((a, idx) => {
        const pt = mapSpherePt(Math.cos(a), 0, Math.sin(a));
        if (pt.z > 0.08) {
          const dotR = Math.max(1.4, r * 0.095 * (0.65 + pt.z * 0.45));
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
          ctx.fillStyle =
            idx % 2 === 0
              ? `rgba(255, 75, 47, ${0.76 + pt.z * 0.24})`
              : `rgba(255, 255, 255, ${0.7 + pt.z * 0.3})`;
          ctx.fill();
        }
      });

      // 5. Crisp Fresnel rim glow inside sphere edge
      const rim = ctx.createRadialGradient(sx, sy, r * 0.65, sx, sy, r);
      rim.addColorStop(0, "rgba(255, 255, 255, 0)");
      rim.addColorStop(
        1,
        tealMix > 0.1
          ? "rgba(255, 75, 47, 0.38)"
          : "rgba(255, 255, 255, 0.22)"
      );
      ctx.fillStyle = rim;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
      ctx.restore();

      // Outer crisp contour stroke
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        tealMix > 0.08
          ? `rgba(255, 75, 47, ${0.38 + tealMix * 0.46})`
          : `rgba(255, 255, 255, ${0.24 + depthBright * 0.14})`;
      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.restore();
    };

    const drawRigidArm = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      averageDepth: number,
      width: number,
      glow: number,
    ) => {
      const depth = Math.max(0.5, Math.min(1, 0.72 - averageDepth / 320));
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = width;
      const body = ctx.createLinearGradient(x1, y1, x2, y2);
      body.addColorStop(0, `rgba(218, 216, 214, ${0.58 * depth})`);
      body.addColorStop(0.42, `rgba(98, 92, 90, ${0.48 * depth})`);
      body.addColorStop(0.82, `rgba(42, 40, 42, ${0.36 * depth})`);
      body.addColorStop(1, "rgba(18, 18, 20, 0.18)");
      ctx.strokeStyle = body;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.lineWidth = Math.max(1, width * 0.045);
      ctx.strokeStyle = `rgba(255, 218, 208, ${0.14 + glow * 0.22})`;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };

    let rafId = 0;
    let t = 0;
    let triangleOrbit = 0;
    let glowAmount = 0;
    let last = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;

      pointer.x += (pointer.tx - pointer.x) * 0.07;
      pointer.y += (pointer.ty - pointer.y) * 0.07;
      spinBoost *= Math.pow(0.24, dt);

      const active = glowRef.current || pointer.hovering || spinBoost > 0.15;
      glowAmount += ((active ? 1 : 0) - glowAmount) * 0.07;

      triangleOrbit += dt * (1.05 + glowAmount * 0.14 + spinBoost * 1.25);

      ctx.clearRect(0, 0, size, size);

      const cx = size * 0.5 + pointer.x * 4;
      const cy = size * 0.5 + pointer.y * 4 + Math.sin(t * 1.3) * 2.5;
      const fov = 820;

      // Keep the warm ember light centered behind the orbiting triangular formation.
      const auraR = size * 0.46;
      const aura = ctx.createRadialGradient(cx, cy, 16, cx, cy, auraR);
      aura.addColorStop(0, `rgba(217, 67, 43, ${0.15 + glowAmount * 0.16})`);
      aura.addColorStop(0.5, `rgba(255, 75, 47, ${0.05 + glowAmount * 0.08})`);
      aura.addColorStop(1, "rgba(4, 5, 8, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Counter-rotating architectural orbital telemetry arcs
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.39, triangleOrbit * 0.35, triangleOrbit * 0.35 + Math.PI * 1.35);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.09 + glowAmount * 0.08})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.39, triangleOrbit * 0.35 + Math.PI * 1.5, triangleOrbit * 0.35 + Math.PI * 1.85);
      ctx.strokeStyle = `rgba(255, 75, 47, ${0.34 + glowAmount * 0.32})`;
      ctx.lineWidth = 1.35;
      ctx.stroke();
      ctx.restore();

      const rotX = Math.sin(t * 0.35) * 0.08 - pointer.y * 0.1;
      const rotY = Math.cos(t * 0.29) * 0.1 + pointer.x * 0.1;
      const triRadius = size * 0.285;
      const ballRadius = size * 0.076;

      // The ball centers travel around one circle with fixed 120-degree spacing.
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, triRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 75, 47, ${0.18 + glowAmount * 0.18})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 9]);
      ctx.lineDashOffset = -triangleOrbit * 18;
      ctx.stroke();
      ctx.restore();

      const localVertices: Vec3[] = [0, 1, 2].map((index) => {
        const angle = triangleOrbit + (index * Math.PI * 2) / 3;
        return {
          x: Math.cos(angle) * triRadius,
          y: Math.sin(angle) * triRadius,
          z: 0,
        };
      });
      const rotatedVertices = localVertices.map((vertex) =>
        rotate3D(vertex, rotX, rotY, 0),
      );
      const projectedVertices = rotatedVertices.map((vertex) =>
        project(vertex, cx, cy, fov),
      );

      const arms = [
        [0, 1],
        [1, 2],
        [2, 0],
      ]
        .map(([from, to]) => ({
          from,
          to,
          depth: (rotatedVertices[from].z + rotatedVertices[to].z) / 2,
        }))
        .sort((a, b) => b.depth - a.depth);

      arms.forEach(({ from, to, depth }) => {
        drawRigidArm(
          projectedVertices[from].x,
          projectedVertices[from].y,
          projectedVertices[to].x,
          projectedVertices[to].y,
          depth,
          size * 0.072,
          glowAmount,
        );
      });

      const spheres = projectedVertices
        .map((pv, i) => ({ pv, i, z: rotatedVertices[i].z }))
        .sort((a, b) => b.z - a.z);

      spheres.forEach(({ pv, i }) => {
        const depthBright = Math.max(0.24, Math.min(1, 0.72 - pv.z / 260));
        const sYaw = t * 1.9 + triangleOrbit * 0.65 + i * 1.1;
        const sPitch = 0.34 + Math.sin(t * 0.95 + i * 1.4) * 0.28;
        const sRoll = t * 0.8 + i * 0.6;
        drawSpinningSphere(
          pv.x,
          pv.y,
          ballRadius * pv.scale,
          sYaw,
          sPitch,
          sRoll,
          depthBright,
          glowAmount,
        );
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerenter", onEnter);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
    };
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center w-full max-w-[440px] mx-auto select-none">
      <canvas
        ref={canvasRef}
        title="Klik untuk mempercepat orbit segitiga 3D"
        className="block cursor-pointer"
      />
    </div>
  );
}
