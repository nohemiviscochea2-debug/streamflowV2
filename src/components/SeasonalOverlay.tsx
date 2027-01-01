import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Sparkles,
  TreePine,
  PartyPopper,
  Flame,
  Heart,
  Flower2,
  Leaf,
  Sun,
  Trophy,
  Film,
  Music,
  Star,
} from "lucide-react";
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
  kind: "snow" | "bokeh" | "sparkle" | "ember" | "heart" | "petal" | "leaf" | "confetti" | "mote";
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
  trail: { x: number; y: number }[];
}

export function SeasonalEventIcon({
  eventId,
  className = "w-4 h-4",
}: {
  eventId: SeasonalEventId;
  className?: string;
}) {
  switch (eventId) {
    case "christmas":
      return <TreePine className={className} />;
    case "new_year":
      return <PartyPopper className={className} />;
    case "halloween":
      return <Flame className={className} />;
    case "valentine":
      return <Heart className={className} />;
    case "day_of_dead":
    case "spring":
      return <Flower2 className={className} />;
    case "st_patrick":
      return <Star className={className} />;
    case "carnival":
      return <Music className={className} />;
    case "summer":
      return <Sun className={className} />;
    case "autumn":
      return <Leaf className={className} />;
    case "cinema_night":
      return <Trophy className={className} />;
    default:
      return <Film className={className} />;
  }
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
  // Soft inner glow core
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.1, size * 0.48), 0, Math.PI * 2);
  ctx.fill();

  if (size > 2.6) {
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 0.9;
    const arm = size * 1.9;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(arm, 0);
      if (size > 3.6) {
        const b = arm * 0.62;
        ctx.moveTo(b, 0);
        ctx.lineTo(b + arm * 0.28, -arm * 0.24);
        ctx.moveTo(b, 0);
        ctx.lineTo(b + arm * 0.28, arm * 0.24);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawBokehOrb(ctx: CanvasRenderingContext2D, size: number, color: string) {
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.1);
  grad.addColorStop(0, color);
  grad.addColorStop(0.55, "rgba(255,255,255,0.22)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawSparkle(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  const outer = size * 2.15;
  const inner = size * 0.45;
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
  ctx.moveTo(-size * 1.4, 0);
  ctx.bezierCurveTo(-size * 0.6, -size * 1.1, size * 0.9, -size * 0.95, size * 1.55, 0);
  ctx.bezierCurveTo(size * 0.9, size * 0.95, -size * 0.6, size * 1.1, -size * 1.4, 0);
  ctx.closePath();
  ctx.fill();
}

function drawLeaf(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  ctx.moveTo(-size * 1.55, 0);
  ctx.quadraticCurveTo(0, -size * 1.25, size * 1.6, 0);
  ctx.quadraticCurveTo(0, size * 1.25, -size * 1.55, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(120, 53, 15, 0.48)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-size * 1.35, 0);
  ctx.lineTo(size * 1.35, 0);
  ctx.stroke();
}

function drawConfetti(ctx: CanvasRenderingContext2D, size: number, spinPhase: number) {
  const w = Math.max(1.2, Math.abs(Math.cos(spinPhase)) * size * 2.4);
  ctx.fillRect(-w * 0.5, -size * 0.52, w, size * 1.04);
}

/**
 * Corner atmospheric accents strictly behind modals and pointer-events-none.
 */
function SeasonalCornerAccents({ eventId }: { eventId: SeasonalEventId }) {
  const meta = getSeasonalEventMeta(eventId);
  return (
    <div aria-hidden="true" className="season-corner-accents pointer-events-none fixed inset-0 z-[27] overflow-hidden">
      {/* Breathing festive aurora ribbon across top edge */}
      <div
        className="season-aurora-ribbon absolute -top-16 -inset-x-[12%] h-44 blur-3xl"
        style={{
          background: `radial-gradient(ellipse 65% 70% at 30% 40%, rgba(${meta.accentRgb}, 0.34), transparent 72%), radial-gradient(ellipse 60% 65% at 72% 45%, ${meta.accentSecondaryHex}38, transparent 70%)`,
        }}
      />
      {eventId === "christmas" && (
        <>
        {/* Top-left frosted pine & holly silhouette */}
        <svg
          viewBox="0 0 220 140"
          className="hidden sm:block absolute top-0 left-0 w-44 md:w-56 opacity-75 drop-shadow-[0_4px_14px_rgba(16,185,129,0.28)]"
        >
          <path
            d="M0 0 C55 24, 108 38, 178 16 C126 52, 82 62, 16 82 C38 56, 36 30, 0 0Z"
            fill="#065f46"
            opacity="0.72"
          />
          <path
            d="M0 10 C42 36, 95 54, 152 38 C110 66, 62 76, 8 96Z"
            fill="#10b981"
            opacity="0.45"
          />
          <path
            d="M6 12 C48 34, 88 42, 134 28"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
          {/* Holly berries */}
          <circle cx="54" cy="36" r="5" fill="#ef4444" />
          <circle cx="65" cy="40" r="4.5" fill="#dc2626" />
          <circle cx="58" cy="47" r="4" fill="#b91c1c" />
          <circle cx="53" cy="34.5" r="1.4" fill="rgba(255,255,255,0.65)" />
          {/* Golden ribbon sparkle */}
          <circle cx="118" cy="30" r="3" fill="#fbbf24" opacity="0.9" />
          <circle cx="146" cy="24" r="2.2" fill="#fef3c7" opacity="0.85" />
        </svg>

        {/* Top-right mirrored frosted pine & holly silhouette */}
        <svg
          viewBox="0 0 220 140"
          className="hidden sm:block absolute top-0 right-0 w-44 md:w-56 opacity-75 -scale-x-100 drop-shadow-[0_4px_14px_rgba(220,38,38,0.24)]"
        >
          <path
            d="M0 0 C55 24, 108 38, 178 16 C126 52, 82 62, 16 82 C38 56, 36 30, 0 0Z"
            fill="#065f46"
            opacity="0.72"
          />
          <path
            d="M0 10 C42 36, 95 54, 152 38 C110 66, 62 76, 8 96Z"
            fill="#10b981"
            opacity="0.45"
          />
          <path
            d="M6 12 C48 34, 88 42, 134 28"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="54" cy="36" r="5" fill="#ef4444" />
          <circle cx="65" cy="40" r="4.5" fill="#dc2626" />
          <circle cx="58" cy="47" r="4" fill="#b91c1c" />
          <circle cx="53" cy="34.5" r="1.4" fill="rgba(255,255,255,0.65)" />
          <circle cx="118" cy="30" r="3" fill="#fbbf24" opacity="0.9" />
          <circle cx="146" cy="24" r="2.2" fill="#fef3c7" opacity="0.85" />
        </svg>
        </>
      )}

      {eventId === "halloween" && (
        <>
          <svg viewBox="0 0 180 180" className="hidden sm:block absolute top-0 left-0 w-36 md:w-44 opacity-45">
            <g stroke="#c084fc" strokeWidth="1" fill="none">
              <line x1="0" y1="0" x2="170" y2="30" />
              <line x1="0" y1="0" x2="145" y2="95" />
              <line x1="0" y1="0" x2="95" y2="145" />
              <line x1="0" y1="0" x2="32" y2="170" />
              <path d="M40 8 Q34 22 25 32 Q14 38 7 40" />
              <path d="M84 15 Q72 44 52 68 Q30 82 15 84" />
              <path d="M128 23 Q110 66 80 100 Q46 122 24 128" />
            </g>
          </svg>
          <svg
            viewBox="0 0 180 180"
            className="hidden sm:block absolute top-0 right-0 w-36 md:w-44 opacity-45 -scale-x-100"
          >
            <g stroke="#fb923c" strokeWidth="1" fill="none">
              <line x1="0" y1="0" x2="170" y2="30" />
              <line x1="0" y1="0" x2="145" y2="95" />
              <line x1="0" y1="0" x2="95" y2="145" />
              <line x1="0" y1="0" x2="32" y2="170" />
              <path d="M40 8 Q34 22 25 32 Q14 38 7 40" />
              <path d="M84 15 Q72 44 52 68 Q30 82 15 84" />
              <path d="M128 23 Q110 66 80 100 Q46 122 24 128" />
            </g>
          </svg>
        </>
      )}

      {(eventId === "new_year" || eventId === "cinema_night") && (
        <>
          <div
            className="season-spotlight absolute -top-10 left-[14%] w-48 h-[52vh]"
            style={{
              background: `linear-gradient(180deg, ${eventId === "new_year" ? "rgba(253,230,138,0.2)" : "rgba(234,179,8,0.2)"} 0%, transparent 90%)`,
              clipPath: "polygon(40% 0%, 60% 0%, 100% 100%, 0% 100%)",
            }}
          />
          <div
            className="season-spotlight absolute -top-10 right-[14%] w-48 h-[52vh]"
            style={{
              background: `linear-gradient(180deg, ${eventId === "new_year" ? "rgba(253,230,138,0.2)" : "rgba(234,179,8,0.2)"} 0%, transparent 90%)`,
              clipPath: "polygon(40% 0%, 60% 0%, 100% 100%, 0% 100%)",
              animationDelay: "2.8s",
            }}
          />
        </>
      )}

      {eventId === "spring" && (
        <svg viewBox="0 0 220 120" className="hidden sm:block absolute top-0 right-0 w-48 opacity-65">
          <path d="M220 12 C168 22, 120 42, 72 68" stroke="#831843" strokeWidth="2.5" fill="none" opacity="0.65" />
          <circle cx="176" cy="24" r="6" fill="#f9a8d4" />
          <circle cx="144" cy="36" r="7" fill="#fbcfe8" />
          <circle cx="116" cy="48" r="5.5" fill="#f472b6" />
          <circle cx="88" cy="60" r="6.5" fill="#fbcfe8" />
          <circle cx="144" cy="36" r="2" fill="#fde047" />
          <circle cx="176" cy="24" r="1.8" fill="#fef08a" />
        </svg>
      )}
    </div>
  );
}

/**
 * Upgraded GPU-friendly Canvas 2D ambient layer supporting all 12 celebrations:
 * crystalline depth snowfall + bokeh, comet-trail fireworks + metallic confetti,
 * veined autumn leaves, glowing hearts, marigold/sakura petals, embers, and starlight.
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
          ? 42
          : 82
        : effectiveEventId === "carnival"
        ? isLowPower
          ? 34
          : 64
        : effectiveEventId === "new_year" || effectiveEventId === "cinema_night"
        ? isLowPower
          ? 30
          : 58
        : isLowPower
        ? 24
        : 44;

    const colors = meta.particleColors.length > 0 ? meta.particleColors : ["#ffffff"];
    const baseKind = getParticleKind(effectiveEventId);
    const upward = baseKind === "ember" || baseKind === "heart" || baseKind === "mote";

    const createParticle = (randomY: boolean): Particle => {
      const depth = 0.52 + Math.random() * 1.0;
      const isBokehSnow = baseKind === "snow" && Math.random() < 0.22;
      const kind: Particle["kind"] = isBokehSnow ? "bokeh" : baseKind;
      const baseSize =
        kind === "bokeh"
          ? 4.5 + Math.random() * 4.5
          : kind === "snow"
          ? 1.6 + Math.random() * 3.1
          : kind === "heart"
          ? 4.2 + Math.random() * 4.6
          : kind === "leaf"
          ? 4.6 + Math.random() * 4.2
          : kind === "confetti"
          ? 3.4 + Math.random() * 3.2
          : kind === "petal"
          ? 3.0 + Math.random() * 3.2
          : kind === "sparkle"
          ? 1.8 + Math.random() * 2.8
          : 1.8 + Math.random() * 2.8;
      const baseSpeed =
        kind === "bokeh"
          ? 0.28 + Math.random() * 0.45
          : kind === "snow"
          ? 0.45 + Math.random() * 1.05
          : kind === "confetti"
          ? 0.85 + Math.random() * 1.25
          : kind === "leaf"
          ? 0.55 + Math.random() * 0.92
          : kind === "petal"
          ? 0.52 + Math.random() * 0.88
          : kind === "ember"
          ? 0.48 + Math.random() * 0.95
          : kind === "heart"
          ? 0.36 + Math.random() * 0.68
          : 0.26 + Math.random() * 0.52;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : upward ? height + 28 : -28,
        vx: (Math.random() - 0.5) * 0.62 * depth,
        vy: (upward ? -baseSpeed : baseSpeed) * depth,
        size: baseSize * depth,
        alpha:
          kind === "bokeh"
            ? 0.14 + Math.random() * 0.18
            : (0.28 + Math.random() * 0.55) * Math.min(1, depth),
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * (kind === "confetti" ? 0.095 : 0.028),
        color: colors[Math.floor(Math.random() * colors.length)],
        phase: Math.random() * Math.PI * 2,
        depth,
        kind,
      };
    };

    const particles: Particle[] = Array.from({ length: count }, () => createParticle(true));
    const sparks: FireworkSpark[] = [];
    let fireworkTimer = 60;

    const spawnFirework = () => {
      const fx = width * (0.14 + Math.random() * 0.72);
      const fy = height * (0.1 + Math.random() * 0.32);
      const burstColor = colors[Math.floor(Math.random() * colors.length)];
      const secondaryColor = colors[Math.floor(Math.random() * colors.length)];
      const ringOuter = isLowPower ? 16 : 28;
      for (let i = 0; i < ringOuter; i++) {
        const angle = (Math.PI * 2 * i) / ringOuter + (Math.random() - 0.5) * 0.14;
        const speed = 1.6 + Math.random() * 2.5;
        sparks.push({
          x: fx,
          y: fy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 54 + Math.random() * 28,
          color: i % 2 === 0 ? burstColor : secondaryColor,
          size: 1.6 + Math.random() * 1.4,
          trail: [],
        });
      }
      // Inner shimmering ring
      if (!isLowPower) {
        for (let i = 0; i < 12; i++) {
          const angle = (Math.PI * 2 * i) / 12;
          const speed = 0.85 + Math.random() * 0.7;
          sparks.push({
            x: fx,
            y: fy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            maxLife: 42 + Math.random() * 18,
            color: "#ffffff",
            size: 1.3,
            trail: [],
          });
        }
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

      const breeze =
        effectiveEventId === "christmas" || effectiveEventId === "autumn"
          ? Math.sin(time * 0.35) * 0.32
          : 0;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x +=
          p.vx +
          breeze * p.depth +
          Math.sin(time * (1.05 + p.depth * 0.28) + p.phase) * 0.44 * p.depth;
        p.y += p.vy;
        p.rot += p.vRot;

        if (upward ? p.y < -38 : p.y > height + 38) {
          particles[i] = createParticle(false);
          continue;
        }
        if (p.x < -38) p.x = width + 30;
        if (p.x > width + 38) p.x = -30;

        const twinkle =
          p.kind === "sparkle" || p.kind === "ember"
            ? 0.46 + Math.sin(time * 4.8 + p.phase) * 0.54
            : 1;

        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.kind !== "bokeh") ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha * twinkle;
        ctx.fillStyle = p.color;

        if (p.kind === "snow") drawSnowflake(ctx, p.size);
        else if (p.kind === "bokeh") drawBokehOrb(ctx, p.size, p.color);
        else if (p.kind === "sparkle") drawSparkle(ctx, p.size);
        else if (p.kind === "heart") drawHeart(ctx, p.size);
        else if (p.kind === "leaf") drawLeaf(ctx, p.size);
        else if (p.kind === "confetti") drawConfetti(ctx, p.size, time * 5.2 + p.phase);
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
        if (fireworkTimer > (isLowPower ? 145 : 112)) {
          fireworkTimer = 0;
          spawnFirework();
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 5) s.trail.shift();
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.026;
          s.vx *= 0.984;
          s.life += 1;
          const progress = s.life / s.maxLife;
          if (progress >= 1) {
            sparks.splice(i, 1);
            continue;
          }

          // Comet trail
          if (s.trail.length > 1) {
            ctx.save();
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.size * 0.85;
            ctx.lineCap = "round";
            ctx.globalAlpha = (1 - progress) * 0.42;
            ctx.beginPath();
            ctx.moveTo(s.trail[0].x, s.trail[0].y);
            for (let t = 1; t < s.trail.length; t++) {
              ctx.lineTo(s.trail[t].x, s.trail[t].y);
            }
            ctx.stroke();
            ctx.restore();
          }

          ctx.save();
          ctx.globalAlpha = (1 - progress) * 0.95;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * (1 - progress * 0.35), 0, Math.PI * 2);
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
    <>
      <SeasonalCornerAccents eventId={effectiveEventId} />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="seasonal-canvas-layer pointer-events-none fixed inset-0 z-[28] opacity-90"
      />
    </>
  );
}

/**
 * Handcrafted SVG seasonal header trims:
 * - Christmas: sculpted evergreen pine garland festoon + crimson bows + hanging glass baubles & fairy bulbs
 * - Día de Muertos: colorful Papel Picado pennant strip
 * - New Year: champagne gold gala bunting + diamond stars
 * - Carnival: multi-color fiesta pennants with glowing bulbs
 * - Others: bespoke luminous marquee / shimmer border
 */
export function SeasonalHeaderTrim({ previewEventId }: { previewEventId?: SeasonalEventId }) {
  const { config, effectiveEventId, isActive } = useSeasonalEvent();
  const targetId = previewEventId ?? effectiveEventId;
  const show = previewEventId ? previewEventId !== "none" : isActive && config.showGarland;
  if (!show) return null;

  const meta = getSeasonalEventMeta(targetId);

  if (targetId === "christmas") {
    const swags = previewEventId ? 3 : 7;
    const width = 1000;
    const swagW = width / swags;
    const bulbPalette = ["#ef4444", "#fbbf24", "#22c55e", "#fef3c7"];
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-[22px] h-[24px] overflow-hidden"
      >
        <svg
          viewBox={`0 0 ${width} 28`}
          preserveAspectRatio="none"
          className="w-full h-full overflow-visible"
        >
          {/* Draped dark-pine evergreen festoon arcs */}
          {Array.from({ length: swags }).map((_, i) => {
            const x0 = i * swagW;
            const xMid = x0 + swagW / 2;
            const x1 = x0 + swagW;
            return (
              <g key={i}>
                <path
                  d={`M ${x0} 2 Q ${xMid} 16 ${x1} 2`}
                  stroke="#064e3b"
                  strokeWidth="6.5"
                  fill="none"
                  strokeLinecap="round"
                />
                <path
                  d={`M ${x0} 2 Q ${xMid} 16 ${x1} 2`}
                  stroke="#10b981"
                  strokeWidth="2.8"
                  strokeDasharray="6 4"
                  fill="none"
                  opacity="0.72"
                />
                <path
                  d={`M ${x0} 2 Q ${xMid} 15 ${x1} 2`}
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="1"
                  strokeDasharray="3 9"
                  fill="none"
                />
                {/* Tiny golden star / bow knot at swag join */}
                {i > 0 && (
                  <g transform={`translate(${x0}, 3)`}>
                    <polygon
                      points="0,-3.5 1,-1 3.5,-1 1.5,0.7 2.2,3.2 0,1.7 -2.2,3.2 -1.5,0.7 -3.5,-1 -1,-1"
                      fill="#fbbf24"
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* Hanging warm fairy bulbs & glass baubles along the swags */}
          {Array.from({ length: swags * 2 }).map((_, idx) => {
            const swagIdx = Math.floor(idx / 2);
            const sub = idx % 2;
            const x = swagIdx * swagW + (sub === 0 ? swagW * 0.3 : swagW * 0.7);
            const y = sub === 0 ? 11 : 12;
            const color = bulbPalette[idx % bulbPalette.length];
            const isBauble = idx % 3 === 1;
            return (
              <g
                key={idx}
                className={idx % 2 === 0 ? "season-light-bulb" : "season-light-bulb-alt"}
                style={{ animationDelay: `${(idx % 5) * 0.28}s` }}
              >
                <line x1={x} y1={y - 4} x2={x} y2={y + 1} stroke="rgba(251,191,36,0.55)" strokeWidth="0.9" />
                {isBauble ? (
                  <>
                    <rect x={x - 1.6} y={y} width="3.2" height="1.8" rx="0.5" fill="#fbbf24" />
                    <circle
                      cx={x}
                      cy={y + 5.2}
                      r="4"
                      fill={color}
                      style={{ filter: `drop-shadow(0 0 6px ${color})` }}
                    />
                    <circle cx={x - 1.4} cy={y + 3.8} r="1.1" fill="rgba(255,255,255,0.68)" />
                  </>
                ) : (
                  <ellipse
                    cx={x}
                    cy={y + 3}
                    rx="2.3"
                    ry="3.4"
                    fill={color}
                    style={{ filter: `drop-shadow(0 0 7px ${color})` }}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  if (targetId === "day_of_dead") {
    const flags = previewEventId ? 8 : 18;
    const width = 1000;
    const fw = width / flags;
    const palette = ["#f59e0b", "#ec4899", "#14b8a6", "#a855f7", "#ef4444"];
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-[17px] h-[18px] overflow-hidden"
      >
        <svg viewBox={`0 0 ${width} 22`} preserveAspectRatio="none" className="w-full h-full">
          <line x1="0" y1="1.5" x2={width} y2="1.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
          {Array.from({ length: flags }).map((_, i) => {
            const x = i * fw;
            const c = palette[i % palette.length];
            const mid = x + fw / 2;
            return (
              <g key={i}>
                <path
                  d={`M ${x + 3} 2 L ${x + fw - 3} 2 L ${x + fw - 3} 14 L ${mid} 19 L ${x + 3} 14 Z`}
                  fill={c}
                  opacity="0.88"
                />
                <polygon
                  points={`${mid},6 ${mid + 5},10 ${mid},14 ${mid - 5},10`}
                  fill="#0a0a0c"
                  opacity="0.45"
                />
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  if (targetId === "carnival") {
    const flags = previewEventId ? 8 : 16;
    const width = 1000;
    const fw = width / flags;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-[15px] h-[16px] overflow-hidden"
      >
        <svg viewBox={`0 0 ${width} 20`} preserveAspectRatio="none" className="w-full h-full">
          <line x1="0" y1="1.5" x2={width} y2="1.5" stroke="rgba(250,204,21,0.7)" strokeWidth="1.4" />
          {Array.from({ length: flags }).map((_, i) => {
            const x = i * fw;
            const c = meta.garlandColors[i % meta.garlandColors.length];
            return (
              <g key={i}>
                <polygon points={`${x + 2},2 ${x + fw - 2},2 ${x + fw / 2},16`} fill={c} opacity="0.88" />
                <circle
                  cx={x + fw / 2}
                  cy={16}
                  r="2.1"
                  fill="#fef08a"
                  className={i % 2 === 0 ? "season-light-bulb" : "season-light-bulb-alt"}
                  style={{
                    animationDelay: `${(i % 4) * 0.25}s`,
                    filter: "drop-shadow(0 0 5px #facc15)",
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>
    );
  }

  if (targetId === "new_year" || targetId === "cinema_night") {
    const bulbs = previewEventId ? 10 : 24;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-[6px] overflow-hidden"
      >
        <div
          className="w-full h-[2px] season-shimmer-line"
          style={{
            background: `linear-gradient(90deg, transparent, ${meta.accentHex}, #fef9c3, ${meta.accentHex}, transparent)`,
            boxShadow: `0 0 12px ${meta.accentHex}`,
          }}
        />
        <div className="flex items-center justify-around px-3 -mt-[3px]">
          {Array.from({ length: bulbs }).map((_, idx) => {
            const color = meta.garlandColors[idx % meta.garlandColors.length];
            return (
              <span
                key={idx}
                className={
                  idx % 2 === 0
                    ? "season-light-bulb block w-1.5 h-1.5 rounded-full"
                    : "season-light-bulb-alt block w-1.5 h-1.5 rounded-full"
                }
                style={{
                  backgroundColor: color,
                  boxShadow: `0 0 8px ${color}, 0 0 14px ${color}`,
                  animationDelay: `${(idx % 4) * 0.3}s`,
                }}
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] overflow-hidden"
    >
      <div
        className="w-full h-full season-shimmer-line"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${meta.accentHex} 22%, ${meta.accentSecondaryHex} 50%, ${meta.accentHex} 78%, transparent 100%)`,
          boxShadow: `0 0 14px ${meta.accentHex}`,
        }}
      />
    </div>
  );
}

/**
 * Dismissible frosted-velvet festive greeting banner displayed beneath the top navigation bar.
 * Uses crisp Lucide iconography rather than raw emojis for a unified native look on Windows, Android & Web.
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
    <div className="relative z-20 mx-auto max-w-[1440px] px-3 sm:px-6 md:px-10 pt-4">
      <div className="season-banner aura-reveal-up flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border backdrop-blur-xl">
        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <span
            className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `rgba(${meta.accentRgb}, 0.2)`,
              borderColor: `rgba(${meta.accentRgb}, 0.55)`,
              color: meta.accentSecondaryHex === "#a1a1aa" ? meta.accentHex : "#fef3c7",
              boxShadow: `0 0 16px rgba(${meta.accentRgb}, 0.35)`,
            }}
          >
            <SeasonalEventIcon eventId={effectiveEventId} className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] accent-text">
                {meta.badge}
              </span>
              <Sparkles className="w-3 h-3 shrink-0 accent-solid-text" />
            </div>
            <p className="text-xs font-semibold text-white/95 truncate">{text}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          className="relative z-10 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          aria-label="Ocultar aviso de temporada"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
