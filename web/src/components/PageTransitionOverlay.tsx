"use client";

import { useEffect, useState } from "react";

export type ShutterPhase = "idle" | "closing" | "revealing";

interface PageTransitionOverlayProps {
  phase: ShutterPhase;
  wordmark?: string;
  onRevealDone?: () => void;
}

const COLUMNS = [0, 1, 2, 3, 4];

/**
 * Silky 60fps 5-Column Architectural Shutter Wave transition.
 * - "closing": 5 obsidian vertical columns with crisp luminous teal leading hairlines
 *   sweep upward in a staggered wave to cover the current page.
 * - "revealing": Starts seamlessly closed on the destination page, then cascades
 *   upward off-screen in the exact same direction to unveil the new view.
 */
export default function PageTransitionOverlay({
  phase,
  wordmark = "SECOND®",
  onRevealDone,
}: PageTransitionOverlayProps) {
  const [revealStarted, setRevealStarted] = useState(false);

  useEffect(() => {
    if (phase !== "revealing") {
      setRevealStarted(false);
      return;
    }

    // Two rAFs guarantee the closed state is painted on frame 0 before cascading out
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setRevealStarted(true);
      });
    });

    const timer = setTimeout(() => {
      onRevealDone?.();
    }, 820);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(timer);
    };
  }, [phase, onRevealDone]);

  if (phase === "idle") return null;

  const isClosing = phase === "closing";

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[130] pointer-events-auto overflow-hidden select-none"
    >
      {/* 5 Vertical GPU-Accelerated Obsidian Shutter Columns */}
      <div className="grid grid-cols-5 w-full h-full">
        {COLUMNS.map((col) => {
          const delayMs = col * 42;
          // Closing: sweep from bottom (102%) -> center (0%)
          // Revealing: start closed (0%) -> sweep out top (-102%)
          const transform = isClosing
            ? "translate3d(0, 0%, 0)"
            : revealStarted
            ? "translate3d(0, -104%, 0)"
            : "translate3d(0, 0%, 0)";

          return (
            <div
              key={col}
              className="relative h-full w-full bg-[#07090b] border-r border-white/[0.03] last:border-r-0 will-change-transform"
              style={{
                transform,
                transitionProperty: "transform",
                transitionDuration: isClosing ? "560ms" : "640ms",
                transitionTimingFunction: "cubic-bezier(0.77, 0, 0.175, 1)",
                transitionDelay: `${delayMs}ms`,
                animation: isClosing
                  ? `shutterSweepIn 560ms cubic-bezier(0.77, 0, 0.175, 1) ${delayMs}ms both`
                  : undefined,
              }}
            >
              {/* Luminous ember-vermilion architectural hairline on leading edge */}
              <div
                className={`absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#ff4b2f]/80 to-transparent ${
                  isClosing ? "top-0" : "bottom-0"
                }`}
              />
              {/* Subtle vertical surface sheen */}
              <div
                className="absolute inset-0 opacity-45"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(217,67,43,0.08) 0%, rgba(7,8,10,0) 45%, rgba(255,75,47,0.06) 100%)",
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Masked Editorial Kinetic Wordmark gliding cleanly across the closed shutter */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div className="overflow-hidden py-2">
          <span
            className="block font-display font-semibold tracking-[-0.04em] text-[36px] sm:text-[54px] text-white/90 will-change-transform"
            style={{
              transform: isClosing
                ? "translate3d(0, 0, 0)"
                : revealStarted
                ? "translate3d(0, -120%, 0)"
                : "translate3d(0, 0, 0)",
              opacity: isClosing ? 1 : revealStarted ? 0 : 1,
              transition:
                "transform 480ms cubic-bezier(0.77, 0, 0.175, 1), opacity 360ms ease",
              animation: isClosing
                ? "shutterWordIn 460ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both"
                : undefined,
            }}
          >
            {wordmark}
          </span>
        </div>
      </div>
    </div>
  );
}
