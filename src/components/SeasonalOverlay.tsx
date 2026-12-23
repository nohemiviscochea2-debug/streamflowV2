import React, { useEffect, useRef, useState } from "react";
import { X, Sparkles } from "lucide-react";
import { getSeasonalEventMeta, useSeasonalEvent } from "@/src/lib/seasonal";
import { SeasonalEventId } from "@/src/types";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  rot: number;
  vRot: number;
  color: string;
  phase: number;
  depth: number;
  kind: "snow" | "sparkle" | "ember" | "heart" | "petal" | "leaf" | "confetti" | "mote";
}

interface FireworkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

function getParticleKind(eventId: SeasonalEventId): Particle["kind"] {
  switch (eventId) {
    case "christmas":
      return "snow";
    case "new_year":
    case "cinema_night":
    case "st_patrick":
      return "sparkle";
    case "halloween":
      return "ember";
    case "valentine":
      return "heart";
    case "autumn":
      return "leaf";
    case "carnival":
      return "confetti";
    case "day_of_dead":
    case "spring":
      return "petal";
    default:
      return "mote";
  }
}

function drawHeart(ctx: CanvasRenderingContext2D, size: number) {
  const s = size * 0.6;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.4);
  ctx.bezierCurveTo(-s, -s * 0.45, -s * 1.15, s * 0.75, 0, s * 1.3);
  ctx.bezierCurveTo(s * 1.15, s * 0.75, s, -s * 0.45, 0, s * 0.4);
  ctx.closePath();
  ctx.fill();
}

function drawSnowflake(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.fill();
  if (size > 2.2) {
    ctx.strokeStyle = "rgba(255,255,255,0.52)";
    ctx.lineWidth = 0.85;
    const arm = size * 1.85;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(-arm, 0);
      ctx.lineTo(arm, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawSparkle(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  const outer = size * 1.95;
  const inner = size * 0.5;
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
    else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function drawPetal(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.5, size * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLeaf(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(-size * 1.4, 0);
  ctx.quadraticCurveTo(0, -size * 1.15, size * 1.5, 0);
  ctx.quadraticCurveTo(0, size * 1.15, -size * 1.4, 0);
  ctx.closePath();
  ctx.fill();
}

function drawConfetti(ctx: CanvasRenderingContext2D, size: number) {
  ctx.fillRect(-size * 1.1, -size * 0.48, size * 2.2, size * 0.96);
}

/**
 * Enhanced GPU-friendly Canvas 2D ambient layer supporting all 12 celebrations:
 * depth-layered snowfall, fireworks + gold confetti, falling autumn leaves, carnival ribbons,
 * floating hearts, marigold petals, embers, and cinema starlight.
 */
export function SeasonalCanvasOverlay() {
  const { config, effectiveEventId, meta, isActive } = useSeasonalEvent();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isActive || !config.particlesEnabled) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const isLowPower = width < 768 || (navigator.hardwareConcurrency || 4) <= 4;
    const count =
      effectiveEventId === "christmas"
        ? isLowPower
          ? 38
          : 74
        : effectiveEventId === "carnival"
        ? isLowPower
          ? 30
          : 58
        : effectiveEventId === "new_year" || effectiveEventId === "cinema_night"
        ? isLowPower
          ? 28
          : 52
        : isLowPower
        ? 24
        : 42;

    const colors = meta.particleColors.length > 0 ? meta.particleColors : ["#ffffff"];
    const kind = getParticleKind(effectiveEventId);
    const upward = kind === "ember" || kind === "heart" || kind === "mote";

    const createParticle = (randomY: boolean): Particle => {
      const depth = 0.55 + Math.random() * 0.95;
      const baseSize =
        kind === "snow"
          ? 1.2 + Math.random() * 2.8
          : kind === "heart"
          ? 4.0 + Math.random() * 4.5
          : kind === "leaf"
          ? 4.2 + Math.random() * 4.0
          : kind === "confetti"
          ? 3.2 + Math.random() * 3.0
          : kind === "petal"
          ? 2.8 + Math.random() * 3.2
          : kind === "sparkle"
          ? 1.6 + Math.random() * 2.6
          : 1.7 + Math.random() * 2.8;
      const baseSpeed =
        kind === "snow"
          ? 0.4 + Math.random() * 1.0
          : kind === "confetti"
          ? 0.8 + Math.random() * 1.2
          : kind === "leaf"
          ? 0.55 + Math.random() * 0.9
          : kind === "petal"
          ? 0.5 + Math.random() * 0.85
          : kind === "ember"
          ? 0.45 + Math.random() * 0.9
          : kind === "heart"
          ? 0.35 + Math.random() * 0.65
          : 0.25 + Math.random() * 0.5;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : upward ? height + 24 : -24,
        vx: (Math.random() - 0.5) * 0.55 * depth,
        vy: (upward ? -baseSpeed : baseSpeed) * depth,
        size: baseSize * depth,
        alpha: (0.24 + Math.random() * 0.55) * Math.min(1, depth),
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * (kind === "confetti" ? 0.08 : 0.03),
        color: colors[Math.floor(Math.random() * colors.length)],
        phase: Math.random() * Math.PI * 2,
        depth,
        kind,
      };
    };

    const particles: Particle[] = Array.from({ length: count }, () => createParticle(true));
    const sparks: FireworkSpark[] = [];
    let fireworkTimer = 0;

    const spawnFirework = () => {
      const fx = width * (0.14 + Math.random() * 0.72);
      const fy = height * (0.1 + Math.random() * 0.3);
      const burstColor = colors[Math.floor(Math.random() * colors.length)];
      const secondaryColor = colors[Math.floor(Math.random() * colors.length)];
      const n = isLowPower ? 16 : 26;
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + Math.random() * 0.18;
        const speed = 1.3 + Math.random() * 2.4;
        sparks.push({
          x: fx,
          y: fy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 48 + Math.random() * 28,
          color: i % 2 === 0 ? burstColor : secondaryColor,
          size: 1.4 + Math.random() * 1.5,
        });
      }
    };

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize, { passive: true });

    let rafId = 0;
    let time = 0;
    const render = () => {
      time += 0.016;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx + Math.sin(time * (1.0 + p.depth * 0.3) + p.phase) * 0.42 * p.depth;
        p.y += p.vy;
        p.rot += p.vRot;

        if (upward ? p.y < -34 : p.y > height + 34) {
          particles[i] = createParticle(false);
          continue;
        }
        if (p.x < -34) p.x = width + 26;
        if (p.x > width + 34) p.x = -26;

        const twinkle =
          p.kind === "sparkle" || p.kind === "ember"
            ? 0.5 + Math.sin(time * 4.5 + p.phase) * 0.5
            : 1;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha * twinkle;
        ctx.fillStyle = p.color;

        if (p.kind === "snow") drawSnowflake(ctx, p.size);
        else if (p.kind === "sparkle") drawSparkle(ctx, p.size);
        else if (p.kind === "heart") drawHeart(ctx, p.size);
        else if (p.kind === "leaf") drawLeaf(ctx, p.size);
        else if (p.kind === "confetti") drawConfetti(ctx, p.size);
        else if (p.kind === "petal") drawPetal(ctx, p.size);
        else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (effectiveEventId === "new_year" || effectiveEventId === "carnival") {
        fireworkTimer += 1;
        if (fireworkTimer > 135) {
          fireworkTimer = 0;
          spawnFirework();
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.028;
          s.vx *= 0.982;
          s.life += 1;
          const progress = s.life / s.maxLife;
          if (progress >= 1) {
            sparks.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = (1 - progress) * 0.9;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * (1 - progress * 0.4), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [effectiveEventId, config.particlesEnabled, isActive, meta.particleColors]);

  if (!isActive || !config.particlesEnabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[28] opacity-85"
    />
  );
}

/**
 * Festive glowing lights garland (Christmas & Carnival) or luminous animated shimmer trim on top nav bar.
 */
export function SeasonalHeaderTrim({ previewEventId }: { previewEventId?: SeasonalEventId }) {
  const { config, effectiveEventId, isActive } = useSeasonalEvent();
  const targetId = previewEventId ?? effectiveEventId;
  const show = previewEventId ? previewEventId !== "none" : isActive && config.showGarland;
  if (!show) return null;

  const meta = getSeasonalEventMeta(targetId);

  if (targetId === "christmas" || targetId === "carnival") {
    const bulbCount = previewEventId ? 10 : 22;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-[9px] flex items-center justify-around px-3 overflow-hidden"
      >
        <div
          className="absolute top-[2px] inset-x-0 h-[1.5px]"
          style={{
            background:
              targetId === "christmas"
                ? "linear-gradient(90deg, transparent, rgba(16,185,129,0.75), transparent)"
                : `linear-gradient(90deg, transparent, ${meta.accentHex}, ${meta.accentSecondaryHex}, transparent)`,
          }}
        />
        {Array.from({ length: bulbCount }).map((_, idx) => {
          const color = meta.garlandColors[idx % meta.garlandColors.length];
          return (
            <span
              key={idx}
              className="season-light-bulb relative block w-2 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 10px ${color}, 0 0 18px ${color}`,
                animationDelay: `${(idx % 4) * 0.36}s`,
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
    >
      <div
        className="w-full h-full season-shimmer-line"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${meta.accentHex} 25%, ${meta.accentSecondaryHex} 50%, ${meta.accentHex} 75%, transparent 100%)`,
          boxShadow: `0 0 12px ${meta.accentHex}`,
        }}
      />
    </div>
  );
}

/**
 * Compact, dismissible festive greeting banner displayed beneath the top navigation bar.
 */
export function SeasonalGreetingBanner() {
  const { effectiveEventId, effectiveBanner, meta, isActive } = useSeasonalEvent();
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (!isActive) return null;
  const text = (effectiveBanner || meta.defaultBanner || "").trim();
  if (!text) return null;

  const key = `${effectiveEventId}:${text}`;
  if (dismissedKey === key) return null;

  return (
    <div className="relative z-20 mx-auto max-w-[1440px] px-3 sm:px-6 md:px-10 pt-2">
      <div className="season-banner aura-reveal-up flex items-center justify-between gap-3 px-4 py-2 rounded-2xl border backdrop-blur-xl">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-base leading-none shrink-0" aria-hidden="true">
            {meta.emoji}
          </span>
          <span className="text-[11px] font-black tracking-wide shrink-0 accent-text hidden sm:inline">
            {meta.badge}
          </span>
          <Sparkles className="w-3.5 h-3.5 shrink-0 accent-solid-text hidden sm:inline" />
          <p className="text-xs font-semibold text-white/95 truncate">{text}</p>
        </div>
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          aria-label="Ocultar aviso de temporada"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
