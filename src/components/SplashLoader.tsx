import React, { useEffect, useState } from "react";
import BrandLogo from "./BrandLogo";

interface SplashLoaderProps {
  ready: boolean;
}

/**
 * Short, bulletproof intro splash with animated SF emblem and glowing progress bar.
 * Uses pure GPU CSS animations so it renders on frame 0 and never traps or crashes the app.
 */
export default function SplashLoader({ ready }: SplashLoaderProps) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [forceDone, setForceDone] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinElapsed(true), 480);
    // Hard safety cap so slow networks or EdgeOne cold starts always reveal the app promptly
    const maxTimer = window.setTimeout(() => setForceDone(true), 1600);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  const visible = !forceDone && !(ready && minElapsed);

  useEffect(() => {
    if (!visible) {
      const unmountTimer = window.setTimeout(() => setRemoved(true), 380);
      return () => window.clearTimeout(unmountTimer);
    }
  }, [visible]);

  if (removed) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] bg-black flex flex-col items-center justify-center p-6 overflow-hidden select-none transition-[opacity,transform] duration-300 ease-out ${
        visible ? "opacity-100 scale-100" : "opacity-0 scale-[1.03] pointer-events-none"
      }`}
      aria-live="polite"
      aria-label="Cargando StreamFlow"
    >
      {/* Ambient radial glow matching active theme */}
      <div className="pointer-events-none absolute w-[360px] h-[360px] rounded-full blur-[96px] opacity-35 splash-ambient-glow" />

      <div className="relative flex flex-col items-center gap-5 splash-content-in">
        <div className="relative splash-logo-breath">
          <div className="absolute -inset-3 rounded-[28px] opacity-50 blur-xl animate-soft-pulse accent-bg" />
          <BrandLogo size="xl" className="relative" />
        </div>

        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            StreamFlow
          </span>
          <span className="text-[11px] font-bold uppercase tracking-[0.26em] accent-text">
            AuraCine
          </span>
        </div>

        {/* Glowing theme-aware progress bar */}
        <div className="relative w-44 sm:w-52 h-1 rounded-full bg-white/10 overflow-hidden mt-1">
          <div className="absolute inset-y-0 w-2/3 rounded-full splash-progress-bar" />
        </div>
      </div>
    </div>
  );
}
