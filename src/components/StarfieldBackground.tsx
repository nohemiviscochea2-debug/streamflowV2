import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  driftY: number;
  tint: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
}

/**
 * Lightweight animated starfield canvas rendered behind the pure-black UI.
 * Fine twinkling white/silver stars with occasional diagonal shooting stars.
 * Automatically lowers star count on mobile, pauses when hidden, and honors reduced-motion.
 */
export default function StarfieldBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let stars: Star[] = [];
    let shootingStar: ShootingStar | null = null;
    let nextShootAt = performance.now() + 4500 + Math.random() * 6000;
    let rafId = 0;
    let isPaused = document.hidden;

    let accentRgb = "239, 68, 68";
    const readAccentRgb = () => {
      const val = getComputedStyle(document.documentElement)
        .getPropertyValue("--aura-accent-rgb")
        .trim();
      if (val) accentRgb = val;
    };
    readAccentRgb();

    const tints = ["#ffffff", "#e4e4e7", "#d4d4d8", "#f4f4f5"];

    const initStars = () => {
      const isMobile = width < 768;
      const density = isMobile ? 0.00014 : 0.00016;
      const count = Math.min(isMobile ? 95 : 190, Math.max(48, Math.floor(width * height * density)));
      stars = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() < 0.14 ? 1.4 + Math.random() * 0.7 : 0.55 + Math.random() * 0.85,
        baseAlpha: 0.22 + Math.random() * 0.62,
        twinkleSpeed: 0.45 + Math.random() * 1.45,
        twinklePhase: Math.random() * Math.PI * 2,
        driftY: -0.02 - Math.random() * 0.06,
        tint: idx % 11 === 0 ? "__ACCENT__" : tints[Math.floor(Math.random() * tints.length)],
      }));
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initStars();
      if (reducedMotion) {
        drawFrame(0, false);
      }
    };

    const spawnShootingStar = () => {
      const startX = width * (0.15 + Math.random() * 0.75);
      const startY = Math.random() * height * 0.35;
      const speed = 7 + Math.random() * 4.5;
      const angle = Math.PI * (0.68 + Math.random() * 0.12);
      shootingStar = {
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 42 + Math.random() * 22,
        length: 90 + Math.random() * 65,
      };
    };

    const drawFrame = (timeMs: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);
      const t = timeMs * 0.001;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (animate) {
          s.y += s.driftY;
          if (s.y < -2) {
            s.y = height + 2;
            s.x = Math.random() * width;
          }
        }
        const twinkle = animate
          ? 0.55 + 0.45 * Math.sin(t * s.twinkleSpeed + s.twinklePhase)
          : 0.85;
        const alpha = s.baseAlpha * twinkle;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.tint === "__ACCENT__" ? `rgba(${accentRgb}, 0.92)` : s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();

        // Soft cross sparkle on larger stars
        if (s.radius > 1.45 && twinkle > 0.78) {
          ctx.globalAlpha = alpha * 0.35;
          ctx.fillRect(s.x - s.radius * 2.2, s.y - 0.35, s.radius * 4.4, 0.7);
          ctx.fillRect(s.x - 0.35, s.y - s.radius * 2.2, 0.7, s.radius * 4.4);
        }
      }

      if (animate) {
        if (!shootingStar && timeMs >= nextShootAt) {
          spawnShootingStar();
        }
        if (shootingStar) {
          shootingStar.x += shootingStar.vx;
          shootingStar.y += shootingStar.vy;
          shootingStar.life += 1;

          const progress = shootingStar.life / shootingStar.maxLife;
          const fade = Math.sin(progress * Math.PI);
          const norm = Math.hypot(shootingStar.vx, shootingStar.vy) || 1;
          const tailX = shootingStar.x - (shootingStar.vx / norm) * shootingStar.length;
          const tailY = shootingStar.y - (shootingStar.vy / norm) * shootingStar.length;

          const grad = ctx.createLinearGradient(shootingStar.x, shootingStar.y, tailX, tailY);
          grad.addColorStop(0, `rgba(255, 255, 255, ${0.92 * fade})`);
          grad.addColorStop(0.32, `rgba(${accentRgb}, ${0.5 * fade})`);
          grad.addColorStop(1, "rgba(255, 255, 255, 0)");

          ctx.globalAlpha = 1;
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(shootingStar.x, shootingStar.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 255, 255, ${fade})`;
          ctx.beginPath();
          ctx.arc(shootingStar.x, shootingStar.y, 1.5, 0, Math.PI * 2);
          ctx.fill();

          if (shootingStar.life >= shootingStar.maxLife) {
            shootingStar = null;
            nextShootAt = timeMs + 6500 + Math.random() * 9000;
          }
        }
      }

      ctx.globalAlpha = 1;
    };

    const tick = (timeMs: number) => {
      if (isPaused) return;
      drawFrame(timeMs, true);
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      isPaused = document.hidden;
      if (!isPaused && !reducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    const onThemeChange = () => {
      window.requestAnimationFrame(() => {
        readAccentRgb();
        if (reducedMotion) drawFrame(0, false);
      });
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("auracine_theme_changed", onThemeChange);
    document.addEventListener("visibilitychange", onVisibility);

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("auracine_theme_changed", onThemeChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none opacity-90"
    />
  );
}
