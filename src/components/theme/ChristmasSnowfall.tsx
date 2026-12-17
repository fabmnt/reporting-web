import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

import { useChristmasSeason } from "./useChristmasSeason";

type Snowflake = {
  x: number;
  y: number;
  radius: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
};

function createFlakes(width: number, height: number): Snowflake[] {
  const count = Math.min(48, Math.max(22, Math.floor(width / 32)));
  return Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    radius: 1.1 + Math.random() * 2.1,
    vy: 0.45 + Math.random() * 0.55,
    vx: 0.25 + (Math.random() - 0.35) * 0.35,
    alpha: 0.25 + Math.random() * 0.45,
    phase: Math.random() * Math.PI * 2,
  }));
}

/**
 * Gentle background snowfall with a light horizontal breeze. Runs behind cards
 * and pauses automatically when the tab is hidden or reduced motion is active.
 */
export function ChristmasSnowfall({ className }: { className?: string }) {
  const isChristmas = useChristmasSeason();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isChristmas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let flakes: Snowflake[] = [];
    let frameId: number | null = null;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = createFlakes(width, height);
    };

    const stop = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains("dark");
      const rgb = isDark ? "248, 245, 236" : "148, 168, 184";

      for (const flake of flakes) {
        flake.phase += 0.016;
        flake.x += flake.vx + Math.sin(flake.phase) * 0.28;
        flake.y += flake.vy;

        if (flake.y > height + 6) {
          flake.y = -6;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + 6) flake.x = -6;
        if (flake.x < -6) flake.x = width + 6;

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${isDark ? flake.alpha : flake.alpha * 0.85})`;
        ctx.fill();
      }

      frameId = window.requestAnimationFrame(draw);
    };

    const syncMotion = () => {
      stop();
      if (reducedMotionQuery.matches || document.hidden) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      frameId = window.requestAnimationFrame(draw);
    };

    resize();
    syncMotion();

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", syncMotion);
    reducedMotionQuery.addEventListener("change", syncMotion);

    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", syncMotion);
      reducedMotionQuery.removeEventListener("change", syncMotion);
    };
  }, [isChristmas]);

  if (!isChristmas) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="christmas-snowfall"
      className={cn("pointer-events-none fixed inset-0 z-0 h-full w-full", className)}
    />
  );
}
