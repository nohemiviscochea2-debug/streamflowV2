import React, { useEffect, useRef, useState } from "react";
import { useCustomCursorPref, getCursorThemeMeta, CursorTrailKind } from "@/src/lib/cursorPref";
import { playCursorClickSound } from "@/src/lib/sfxEngine";
import { CursorThemeSvg } from "@/src/components/CursorArtwork";

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], label, select, summary, input[type="range"], input[type="checkbox"], input[type="radio"], [data-cursor="interactive"]';

const TEXT_INPUT_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="password"], input[type="url"], input[type="number"], textarea, [contenteditable="true"]';

interface BurstParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: string;
  size: number;
  rot: number;
  kind: CursorTrailKind;
}

interface ClickBurst {
  id: number;
  x: number;
  y: number;
  color: string;
  secondary: string;
  particles: BurstParticle[];
}

interface TrailItem {
  id: number;
  x: number;
  y: number;
  color: string;
  kind: CursorTrailKind;
  size: number;
}

function renderTrailShape(kind: CursorTrailKind, color: string, size: number) {
  const s = Math.max(8, size);
  switch (kind) {
    case "heart":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} fill={color}>
          <path d="M8 14s-6-4-6-8a3.5 3.5 0 016-2.4A3.5 3.5 0 0114 6c0 4-6 8-6 8z" />
        </svg>
      );
    case "star":
    case "sparkle":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} fill={color}>
          <path d="M8 1l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
        </svg>
      );
    case "bubble":
      return (
        <span
          className="block rounded-full border"
          style={{
            width: s,
            height: s,
            borderColor: color,
            background: `radial-gradient(circle at 30% 30%, #ffffffcc, ${color}33 60%, transparent)`,
          }}
        />
      );
    case "web":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} stroke={color} strokeWidth="1.5" fill="none">
          <line x1="8" y1="1" x2="8" y2="15" />
          <line x1="1" y1="8" x2="15" y2="8" />
          <line x1="3" y1="3" x2="13" y2="13" />
          <line x1="13" y1="3" x2="3" y2="13" />
        </svg>
      );
    case "bolt":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} fill={color}>
          <path d="M9 1L3 9h5l-1 6 6-8H8l1-6z" />
        </svg>
      );
    case "flame":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} fill={color}>
          <path d="M8 1c2 3 5 4.5 5 8.5a5 5 0 11-10 0c0-2.5 1.5-4.5 2.5-5.5 0 2 1 2.5 1.5 2.5C6.5 4 7 2 8 1z" />
        </svg>
      );
    case "petal":
      return (
        <span
          className="block rounded-full"
          style={{
            width: s * 1.15,
            height: s * 0.65,
            backgroundColor: color,
            boxShadow: `0 0 6px ${color}`,
          }}
        />
      );
    case "note":
      return (
        <svg viewBox="0 0 16 16" style={{ width: s, height: s }} fill={color}>
          <path
            d="M6 12V3l7-1.5V10.5M6 12a2 2 0 11-4 0 2 2 0 014 0zm7-1.5a2 2 0 11-4 0 2 2 0 014 0z"
            stroke={color}
            strokeWidth="1.2"
          />
        </svg>
      );
    default:
      return (
        <span
          className="block rounded-full"
          style={{
            width: Math.max(6, s * 0.7),
            height: Math.max(6, s * 0.7),
            backgroundColor: color,
            boxShadow: `0 0 8px ${color}`,
          }}
        />
      );
  }
}

/**
 * Universal Themed Custom Cursor & FX Engine (v27.02):
 * - Renders above ALL modals (`z-[2147483000]`) so switching cursors in Ajustes is visible immediately.
 * - Never hidden by `prefers-reduced-motion` or quirky `(pointer: fine)` media queries on Windows/WebView2/APK.
 * - Persistent pointer refs so React re-renders (trails/bursts/theme switch) NEVER reset opacity or position.
 * - Works smoothly with mouse, pen, and touch (on phones, shows sprite above finger while tapping/dragging and fades out after 1.8s).
 * - Hides 100% during video playback (`html[data-watching-video="true"]`).
 */
export default function CustomCursor() {
  const { settings, themeMeta } = useCustomCursorPref();
  const [watchingVideo, setWatchingVideo] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [bursts, setBursts] = useState<ClickBurst[]>([]);
  const [trails, setTrails] = useState<TrailItem[]>([]);

  const spriteRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const tvReticleRef = useRef<HTMLDivElement | null>(null);

  const settingsRef = useRef(settings);
  const activeMetaRef = useRef(themeMeta);
  const reducedMotionRef = useRef(reducedMotion);
  const watchingVideoRef = useRef(watchingVideo);
  const seqRef = useRef(0);
  const lastTrailAtRef = useRef(0);
  const prevThemeIdRef = useRef(themeMeta.id);

  // Persistent pointer state across React re-renders & theme switches
  const pointerRef = useRef({
    targetX: -200,
    targetY: -200,
    curX: -200,
    curY: -200,
    visible: false,
    isTouch: false,
    lastTouchAt: 0,
    hovering: false,
    pressed: false,
    overText: false,
    overIframe: false,
    tvMode: false,
    tvTargetEl: null as HTMLElement | null,
    tvLeft: 0,
    tvTop: 0,
    tvW: 0,
    tvH: 0,
    hasSnapped: false,
    lastMoveAt: 0,
  });

  const sizePx = settings.size === "sm" ? 30 : settings.size === "lg" ? 46 : 38;
  const sizePxRef = useRef(sizePx);

  settingsRef.current = settings;
  activeMetaRef.current = getCursorThemeMeta(settings.themeId);
  reducedMotionRef.current = reducedMotion;
  watchingVideoRef.current = watchingVideo;
  sizePxRef.current = sizePx;

  // Watch video playback attribute + reduced motion preference
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncEnv = () => {
      setReducedMotion(reduceMq.matches);
      setWatchingVideo(document.documentElement.dataset.watchingVideo === "true");
    };
    syncEnv();

    const observer = new MutationObserver(syncEnv);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-watching-video"],
    });
    reduceMq.addEventListener("change", syncEnv);
    return () => {
      observer.disconnect();
      reduceMq.removeEventListener("change", syncEnv);
    };
  }, []);

  const spawnTrail = (x: number, y: number) => {
    const s = settingsRef.current;
    const meta = activeMetaRef.current;
    if (!s.trailEnabled || reducedMotionRef.current || watchingVideoRef.current) return;
    const now = performance.now();
    if (now - lastTrailAtRef.current < 42) return;
    lastTrailAtRef.current = now;
    const id = ++seqRef.current;
    const color =
      meta.burstColors[Math.floor(Math.random() * meta.burstColors.length)] ||
      meta.primaryColor;
    const item: TrailItem = {
      id,
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      color,
      kind: meta.trailKind,
      size: 10 + Math.random() * 8,
    };
    setTrails((prev) => [...prev.slice(-11), item]);
    window.setTimeout(() => {
      setTrails((prev) => prev.filter((t) => t.id !== id));
    }, 480);
  };

  const spawnBurst = (x: number, y: number, count = 10) => {
    const s = settingsRef.current;
    const meta = activeMetaRef.current;
    if (!s.clickBurstEnabled || watchingVideoRef.current) return;
    const burstId = ++seqRef.current;
    const particles: BurstParticle[] = Array.from({ length: count }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.35;
      const dist = 34 + Math.random() * 34;
      return {
        id: ++seqRef.current,
        x,
        y,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        color: meta.burstColors[idx % meta.burstColors.length],
        size: 10 + Math.random() * 7,
        rot: Math.floor(Math.random() * 360),
        kind: meta.trailKind,
      };
    });
    setBursts((prev) => [
      ...prev.slice(-3),
      {
        id: burstId,
        x,
        y,
        color: meta.primaryColor,
        secondary: meta.secondaryColor,
        particles,
      },
    ]);
    window.setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 620);
  };

  // Fire a joyful preview burst & keep cursor visible right when switching themes in Ajustes
  useEffect(() => {
    if (prevThemeIdRef.current !== themeMeta.id) {
      prevThemeIdRef.current = themeMeta.id;
      const p = pointerRef.current;
      if (settings.enabled && !watchingVideo) {
        if (!p.visible && typeof window !== "undefined") {
          p.targetX = Math.round(window.innerWidth * 0.5);
          p.targetY = Math.round(window.innerHeight * 0.42);
          p.curX = p.targetX;
          p.curY = p.targetY;
          p.visible = true;
          p.lastTouchAt = performance.now();
        }
        spawnBurst(p.targetX, p.targetY, 10);
      }
    }
  }, [themeMeta.id, settings.enabled, watchingVideo]);

  // Single long-lived event loop & RAF ticker (never torn down when switching themes!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;

    const updateTargetMeta = (el: EventTarget | null) => {
      const p = pointerRef.current;
      const htmlEl = el as HTMLElement | null;
      p.overIframe = Boolean(htmlEl && (htmlEl.tagName === "IFRAME" || htmlEl.closest?.("iframe")));
      p.overText = Boolean(htmlEl?.closest?.(TEXT_INPUT_SELECTOR));
      p.hovering = Boolean(htmlEl && !p.overText && htmlEl.closest?.(INTERACTIVE_SELECTOR));
    };

    const syncCursorAttr = () => {
      const p = pointerRef.current;
      const active =
        settingsRef.current.enabled &&
        !watchingVideoRef.current &&
        p.visible &&
        !p.isTouch &&
        !p.tvMode &&
        !p.overIframe &&
        !p.overText;
      if (active) {
        root.setAttribute("data-custom-cursor", "active");
      } else {
        root.removeAttribute("data-custom-cursor");
      }
    };

    const handleMove = (x: number, y: number, target: EventTarget | null, isTouch: boolean) => {
      if (!settingsRef.current.enabled || watchingVideoRef.current) return;
      const p = pointerRef.current;
      p.lastMoveAt = performance.now();
      p.isTouch = isTouch;

      if (p.tvMode) {
        p.tvMode = false;
        root.removeAttribute("data-tv-mode");
      }

      const drawY = isTouch ? Math.max(24, y - 22) : y;
      p.targetX = x;
      p.targetY = drawY;
      if (!p.visible) {
        p.curX = x;
        p.curY = drawY;
      }
      p.visible = true;
      if (isTouch) {
        p.lastTouchAt = p.lastMoveAt;
      }

      updateTargetMeta(target);
      syncCursorAttr();
      spawnTrail(x, drawY);
    };

    const onPointerMove = (e: PointerEvent) => {
      handleMove(e.clientX, e.clientY, e.target, e.pointerType === "touch");
    };

    // Fallback for WebViews/browsers that emit mousemove without pointermove
    const onMouseMove = (e: MouseEvent) => {
      if (performance.now() - pointerRef.current.lastMoveAt < 30) return;
      handleMove(e.clientX, e.clientY, e.target, false);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!settingsRef.current.enabled || watchingVideoRef.current) return;
      const htmlEl = e.target as HTMLElement | null;
      if (htmlEl?.closest?.("iframe")) return;

      const isTouch = e.pointerType === "touch";
      const p = pointerRef.current;
      p.isTouch = isTouch;
      p.pressed = true;
      p.lastMoveAt = performance.now();
      const drawY = isTouch ? Math.max(24, e.clientY - 22) : e.clientY;
      p.targetX = e.clientX;
      p.targetY = drawY;
      if (!p.visible) {
        p.curX = e.clientX;
        p.curY = drawY;
      }
      p.visible = true;
      if (isTouch) {
        p.lastTouchAt = p.lastMoveAt;
      }
      updateTargetMeta(e.target);
      syncCursorAttr();

      spawnBurst(e.clientX, e.clientY, isTouch ? 8 : 10);
      playCursorClickSound(activeMetaRef.current.sound);
    };

    const onMouseDownFallback = (e: MouseEvent) => {
      if (!settingsRef.current.enabled || watchingVideoRef.current) return;
      if (performance.now() - pointerRef.current.lastMoveAt < 30) return;
      spawnBurst(e.clientX, e.clientY, 10);
      playCursorClickSound(activeMetaRef.current.sound);
    };

    const onPointerUp = () => {
      pointerRef.current.pressed = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!settingsRef.current.enabled || watchingVideoRef.current) return;
      const isNav =
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "Tab";
      if (!isNav) return;
      const p = pointerRef.current;
      p.tvMode = true;
      p.visible = false;
      root.removeAttribute("data-custom-cursor");
      root.setAttribute("data-tv-mode", "active");
      window.requestAnimationFrame(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body) {
          p.tvTargetEl = active;
        }
      });
    };

    const onLeave = () => {
      const p = pointerRef.current;
      if (!p.isTouch) {
        p.visible = false;
      }
      p.pressed = false;
      root.removeAttribute("data-custom-cursor");
    };

    const tick = () => {
      const p = pointerRef.current;
      const s = settingsRef.current;
      const meta = activeMetaRef.current;
      const sz = sizePxRef.current;
      const now = performance.now();

      // Auto-fade touch cursor sprite after 1.8s of inactivity so screen stays clean
      if (p.isTouch && p.visible && now - p.lastTouchAt > 1800) {
        p.visible = false;
      }

      p.curX += (p.targetX - p.curX) * 0.36;
      p.curY += (p.targetY - p.curY) * 0.36;

      const showSprite =
        s.enabled &&
        !watchingVideoRef.current &&
        p.visible &&
        !p.tvMode &&
        !p.overIframe &&
        !p.overText;

      const spriteEl = spriteRef.current;
      const haloEl = haloRef.current;
      const ringEl = ringRef.current;

      if (spriteEl && haloEl && ringEl) {
        const scale = p.pressed ? 0.8 : p.hovering ? 1.18 : 1;
        const spin =
          meta.id === "ninja" && !reducedMotionRef.current
            ? (now / 6) % 360
            : p.hovering
            ? -8
            : 0;
        const offsetX = (meta.hotspotX / 36) * sz;
        const offsetY = (meta.hotspotY / 36) * sz;

        spriteEl.style.opacity = showSprite ? "1" : "0";
        spriteEl.style.transform = `translate3d(${p.targetX - offsetX}px, ${p.targetY - offsetY}px, 0) scale(${scale}) rotate(${spin}deg)`;

        ringEl.style.opacity = showSprite ? (p.hovering ? "0.95" : "0.62") : "0";
        ringEl.style.transform = `translate3d(${p.curX}px, ${p.curY}px, 0) translate(-50%, -50%) scale(${p.pressed ? 0.72 : p.hovering ? 1.38 : 1})`;
        ringEl.style.borderColor = p.hovering ? meta.secondaryColor : meta.primaryColor;
        ringEl.style.boxShadow = `0 0 18px ${meta.primaryColor}88`;

        haloEl.style.opacity = showSprite ? (p.hovering ? "0.52" : "0.28") : "0";
        haloEl.style.transform = `translate3d(${p.curX}px, ${p.curY}px, 0) translate(-50%, -50%)`;
        haloEl.style.background = `radial-gradient(circle, ${meta.primaryColor}60 0%, transparent 72%)`;
      }

      const tvEl = tvReticleRef.current;
      if (tvEl) {
        if (s.enabled && !watchingVideoRef.current && p.tvMode && p.tvTargetEl && document.body.contains(p.tvTargetEl)) {
          const r = p.tvTargetEl.getBoundingClientRect();
          if (r.width > 4 && r.height > 4) {
            const tx = r.left - 4;
            const ty = r.top - 4;
            const tw = r.width + 8;
            const th = r.height + 8;
            if (!p.hasSnapped) {
              p.tvLeft = tx;
              p.tvTop = ty;
              p.tvW = tw;
              p.tvH = th;
              p.hasSnapped = true;
            } else {
              p.tvLeft += (tx - p.tvLeft) * 0.28;
              p.tvTop += (ty - p.tvTop) * 0.28;
              p.tvW += (tw - p.tvW) * 0.28;
              p.tvH += (th - p.tvH) * 0.28;
            }
            tvEl.style.opacity = "1";
            tvEl.style.transform = `translate3d(${p.tvLeft}px, ${p.tvTop}px, 0)`;
            tvEl.style.width = `${p.tvW}px`;
            tvEl.style.height = `${p.tvH}px`;
            tvEl.style.borderColor = meta.primaryColor;
            tvEl.style.boxShadow = `0 0 20px ${meta.primaryColor}80`;
          } else {
            tvEl.style.opacity = "0";
          }
        } else {
          tvEl.style.opacity = "0";
          p.hasSnapped = false;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    let rafId = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
    window.addEventListener("mousemove", onMouseMove, { capture: true, passive: true });
    window.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    window.addEventListener("mousedown", onMouseDownFallback, { capture: true, passive: true });
    window.addEventListener("pointerup", onPointerUp, { capture: true, passive: true });
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove, { capture: true });
      window.removeEventListener("mousemove", onMouseMove, { capture: true });
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("mousedown", onMouseDownFallback, { capture: true });
      window.removeEventListener("pointerup", onPointerUp, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      root.removeAttribute("data-custom-cursor");
      root.removeAttribute("data-tv-mode");
    };
  }, []);

  if (!settings.enabled || watchingVideo) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2147483000] overflow-hidden"
    >
      {/* Animated Trail Particles (move + touch drag) */}
      {trails.map((t) => (
        <div
          key={t.id}
          className="cursor-trail-fade fixed top-0 left-0 will-change-transform"
          style={{
            left: t.x,
            top: t.y,
            transform: "translate(-50%, -50%)",
          }}
        >
          {renderTrailShape(t.kind, t.color, t.size)}
        </div>
      ))}

      {/* Click / Tap Burst Shockwave + Radial Themed Particles */}
      {bursts.map((b) => (
        <div key={b.id}>
          <div
            className="cursor-ripple fixed top-0 left-0 h-11 w-11 rounded-full border-2"
            style={{ left: b.x, top: b.y, borderColor: b.color }}
          />
          <div
            className="cursor-ripple-inner fixed top-0 left-0 h-7 w-7 rounded-full border"
            style={{ left: b.x, top: b.y, borderColor: b.secondary }}
          />
          {b.particles.map((p) => (
            <div
              key={p.id}
              className="cursor-burst-particle fixed top-0 left-0"
              style={
                {
                  left: p.x,
                  top: p.y,
                  "--burst-dx": `${p.dx}px`,
                  "--burst-dy": `${p.dy}px`,
                  "--burst-rot": `${p.rot}deg`,
                } as React.CSSProperties
              }
            >
              {renderTrailShape(p.kind, p.color, p.size)}
            </div>
          ))}
        </div>
      ))}

      {/* Soft Glowing Halo — opacity controlled strictly via RAF ref so React never resets it */}
      <div
        ref={haloRef}
        className="fixed top-0 left-0 h-20 w-20 rounded-full will-change-transform transition-opacity duration-150"
      />

      {/* Reactive Follow Ring */}
      <div
        ref={ringRef}
        className="fixed top-0 left-0 h-10 w-10 rounded-full border-[1.75px] will-change-transform transition-opacity duration-150"
      />

      {/* Chosen Custom Themed SVG Sprite */}
      <div
        ref={spriteRef}
        className="fixed top-0 left-0 will-change-transform transition-opacity duration-100 drop-shadow-[0_4px_14px_rgba(0,0,0,0.75)]"
        style={{ width: sizePx, height: sizePx }}
      >
        <CursorThemeSvg themeId={themeMeta.id} className="w-full h-full" />
      </div>

      {/* TV / D-Pad Focus Reticle */}
      <div
        ref={tvReticleRef}
        className="tv-reticle-glow fixed top-0 left-0 rounded-xl border-[2.5px] will-change-transform transition-opacity duration-150"
      />
    </div>
  );
}
