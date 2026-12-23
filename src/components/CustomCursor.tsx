import { useEffect, useRef, useState } from "react";
import { useCustomCursorPref } from "@/src/lib/cursorPref";

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], label, select, summary, input[type="range"], input[type="checkbox"], input[type="radio"], [data-cursor="interactive"]';

const TEXT_INPUT_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="password"], input[type="url"], input[type="number"], textarea, [contenteditable="true"]';

const TRAIL_COUNT = 5;

interface Ripple {
  id: number;
  x: number;
  y: number;
}

/**
 * Detects Smart TV / Android TV / Capacitor WebView environments where hardware USB mice
 * MUST keep the native OS pointer visible (because many TV WebViews only fire pointermove
 * during mouse-button drags, making cursor:none appear "frozen unless clicking").
 */
function isNativePointerPreferred(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return true;
  const ua = navigator.userAgent || "";
  if (
    /Android TV|SmartTV|SMART-TV|GoogleTV|AFT[A-Z0-9]+|Tizen|Web0S|WebOS|HbbTV|NetCast|BRAVIA|AppleTV|Roku|Xbox|PlayStation|MiBox|Chromecast|; wv\)|Android/i.test(
      ua
    )
  ) {
    return true;
  }
  // Capacitor native bridge
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return false;
}

function readCssVar(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
}

/**
 * Safe Dual-Mode Cursor System:
 * 1) TV / Android / Capacitor APK / USB Mouse on TV: NEVER hides the native OS cursor so
 *    USB mouse movement works smoothly without holding click. Shows a sleek animated focus
 *    reticle strictly when navigating with D-pad / keyboard arrows.
 * 2) True Desktop Mouse Browsers: Activates the custom glowing cursor ONLY after confirming
 *    continuous free hover movement (buttons === 0), guaranteeing it can never trap any device.
 */
export default function CustomCursor() {
  const { enabled: cursorEnabled } = useCustomCursorPref();
  const [allowDesktopCustom, setAllowDesktopCustom] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef<HTMLDivElement | null>(null);
  const bracketsRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const trailRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rippleIdRef = useRef(0);

  const tvReticleRef = useRef<HTMLDivElement | null>(null);
  const tvGlowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;

    const finePointer = window.matchMedia("(pointer: fine) and (hover: hover)");
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const update = () => {
      const reduced = reduceQuery.matches;
      setReducedMotion(reduced);
      setAllowDesktopCustom(finePointer.matches && !reduced && !isNativePointerPreferred());
    };

    update();
    finePointer.addEventListener("change", update);
    reduceQuery.addEventListener("change", update);
    return () => {
      finePointer.removeEventListener("change", update);
      reduceQuery.removeEventListener("change", update);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || reducedMotion || !cursorEnabled) {
      document.documentElement.removeAttribute("data-custom-cursor");
      document.documentElement.removeAttribute("data-tv-mode");
      return;
    }

    let accentRgb = readCssVar("--aura-accent-rgb", "239, 68, 68");
    let secondaryColor = readCssVar("--aura-season-secondary", "");

    let tvMode = false;
    let verifiedFreeHover = false; // Only true on desktop after 3 hover moves with buttons === 0
    let freeHoverCount = 0;

    // Pointer tracking
    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let ringX = targetX;
    let ringY = targetY;
    let haloX = targetX;
    let haloY = targetY;
    let trailPoints = Array.from({ length: TRAIL_COUNT }, () => ({ x: targetX, y: targetY }));
    let pointerVisible = false;
    let hovering = false;
    let pressed = false;
    let overText = false;
    let overIframe = false;

    // TV focus reticle state
    let tvTargetEl: HTMLElement | null = null;
    let tvVisible = false;
    let tvPressed = false;
    let curLeft = 0;
    let curTop = 0;
    let curWidth = 0;
    let curHeight = 0;
    let curRadius = 14;
    let hasSnappedOnce = false;

    const syncAccent = () => {
      accentRgb = readCssVar("--aura-accent-rgb", "239, 68, 68");
      secondaryColor = readCssVar("--aura-season-secondary", "");

      const dotEl = dotRef.current;
      const haloEl = haloRef.current;
      if (dotEl) {
        dotEl.style.background = `radial-gradient(circle, #ffffff 0%, #ffffff 34%, rgb(${accentRgb}) 100%)`;
        dotEl.style.boxShadow = `0 0 12px rgba(${accentRgb}, 0.95), 0 0 22px rgba(${accentRgb}, 0.55)`;
      }
      if (haloEl) {
        const sec = secondaryColor || `rgba(${accentRgb}, 0.14)`;
        haloEl.style.background = `radial-gradient(circle, rgba(${accentRgb}, 0.34) 0%, ${sec}22 44%, transparent 74%)`;
      }
      trailRefs.current.forEach((node, idx) => {
        if (!node) return;
        const useSec = Boolean(secondaryColor && idx % 2 === 1);
        node.style.backgroundColor = useSec ? secondaryColor : `rgb(${accentRgb})`;
        node.style.boxShadow = useSec
          ? `0 0 8px ${secondaryColor}`
          : `0 0 8px rgba(${accentRgb}, 0.85)`;
      });
      const tvReticle = tvReticleRef.current;
      const tvGlow = tvGlowRef.current;
      if (tvReticle) {
        tvReticle.style.borderColor = `rgb(${accentRgb})`;
        tvReticle.style.boxShadow = `0 0 0 3px rgba(${accentRgb}, 0.24), 0 0 26px rgba(${accentRgb}, 0.52), inset 0 0 16px rgba(${accentRgb}, 0.12)`;
      }
      if (tvGlow) {
        tvGlow.style.background = `radial-gradient(circle, rgba(${accentRgb}, 0.30) 0%, transparent 72%)`;
      }
    };

    const applyModeAttributes = () => {
      if (tvMode) {
        document.documentElement.removeAttribute("data-custom-cursor");
        document.documentElement.setAttribute("data-tv-mode", "active");
      } else if (allowDesktopCustom && verifiedFreeHover) {
        document.documentElement.removeAttribute("data-tv-mode");
        document.documentElement.setAttribute("data-custom-cursor", "active");
      } else {
        // Keep native OS pointer 100% visible (fixes TV + USB mouse!)
        document.documentElement.removeAttribute("data-custom-cursor");
        document.documentElement.removeAttribute("data-tv-mode");
      }
    };

    syncAccent();
    applyModeAttributes();

    const activateTVMode = (el?: HTMLElement | null) => {
      if (!tvMode) {
        tvMode = true;
        pointerVisible = false;
        applyModeAttributes();
      }
      const next = el || (document.activeElement as HTMLElement | null);
      if (next && next !== document.body && next !== document.documentElement) {
        tvTargetEl = next;
        tvVisible = true;
      }
    };

    const tick = () => {
      const dotEl = dotRef.current;
      const ringEl = ringRef.current;
      const orbitEl = orbitRef.current;
      const bracketsEl = bracketsRef.current;
      const haloEl = haloRef.current;

      if (dotEl && ringEl && haloEl && orbitEl && bracketsEl) {
        const showDesktop =
          allowDesktopCustom && verifiedFreeHover && !tvMode && pointerVisible && !overIframe;

        const vx = targetX - ringX;
        const vy = targetY - ringY;
        const speed = Math.min(Math.hypot(vx, vy), 45);
        const angle = (Math.atan2(vy, vx) * 180) / Math.PI;
        const easeRing = pressed ? 0.42 : hovering ? 0.25 : 0.21;

        ringX += vx * easeRing;
        ringY += vy * easeRing;
        haloX += (targetX - haloX) * 0.11;
        haloY += (targetY - haloY) * 0.11;

        let prevX = targetX;
        let prevY = targetY;
        for (let i = 0; i < TRAIL_COUNT; i++) {
          const p = trailPoints[i];
          const ease = 0.34 - i * 0.045;
          p.x += (prevX - p.x) * ease;
          p.y += (prevY - p.y) * ease;
          prevX = p.x;
          prevY = p.y;

          const node = trailRefs.current[i];
          if (node) {
            const dist = Math.hypot(targetX - p.x, targetY - p.y);
            const showTrail = showDesktop && !overText && dist > 3.5;
            const scale = Math.max(0.25, 1 - i * 0.17);
            node.style.opacity = showTrail
              ? `${Math.max(0.08, (0.55 - i * 0.1) * Math.min(1, speed / 8))}`
              : "0";
            node.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) translate(-50%, -50%) scale(${scale})`;
          }
        }

        const dotScale = pressed ? 0.52 : hovering ? 1.4 : 1;
        const ringBaseScale = pressed ? 0.68 : hovering ? 1.52 : 1;
        const stretch = overText || hovering ? 0 : Math.min(0.24, speed * 0.0085);
        const scaleX = ringBaseScale * (1 + stretch);
        const scaleY = ringBaseScale * (1 - stretch * 0.55);

        dotEl.style.opacity = showDesktop ? (overText ? "0.25" : "1") : "0";
        ringEl.style.opacity = showDesktop ? (overText ? "0.14" : "1") : "0";
        orbitEl.style.opacity = showDesktop && hovering && !overText ? "0.85" : "0";
        bracketsEl.style.opacity = showDesktop && hovering && !overText ? "1" : "0";
        haloEl.style.opacity = showDesktop && !overText ? (hovering ? "0.62" : "0.28") : "0";

        dotEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${dotScale})`;
        ringEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) rotate(${angle}deg) scale(${scaleX}, ${scaleY})`;
        orbitEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0)`;
        bracketsEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${pressed ? 0.85 : 1})`;
        haloEl.style.transform = `translate3d(${haloX}px, ${haloY}px, 0) translate(-50%, -50%) scale(${hovering ? 1.3 : 1})`;

        if (pressed) {
          ringEl.style.borderColor = `rgb(${accentRgb})`;
          ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.22)`;
          ringEl.style.boxShadow = `0 0 26px rgba(${accentRgb}, 0.62)`;
        } else if (hovering) {
          ringEl.style.borderColor = secondaryColor || `rgba(${accentRgb}, 0.92)`;
          ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.11)`;
          ringEl.style.boxShadow = `0 0 22px rgba(${accentRgb}, 0.42), inset 0 0 12px rgba(${accentRgb}, 0.16)`;
        } else {
          ringEl.style.borderColor = `rgba(${accentRgb}, 0.58)`;
          ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.04)`;
          ringEl.style.boxShadow = `0 0 14px rgba(${accentRgb}, 0.22)`;
        }
      }

      const tvReticle = tvReticleRef.current;
      const tvGlow = tvGlowRef.current;
      if (tvReticle && tvGlow) {
        if (tvMode && tvVisible && tvTargetEl && document.body.contains(tvTargetEl)) {
          const rect = tvTargetEl.getBoundingClientRect();
          const isValid =
            rect.width > 4 &&
            rect.height > 4 &&
            rect.bottom > -20 &&
            rect.top < window.innerHeight + 20;

          if (isValid) {
            const pad = 5;
            const targetLeft = rect.left - pad;
            const targetTop = rect.top - pad;
            const targetWidth = rect.width + pad * 2;
            const targetHeight = rect.height + pad * 2;
            const computedRadius = parseFloat(getComputedStyle(tvTargetEl).borderRadius) || 12;
            const targetRadius = Math.min(28, computedRadius + 4);

            if (!hasSnappedOnce) {
              curLeft = targetLeft;
              curTop = targetTop;
              curWidth = targetWidth;
              curHeight = targetHeight;
              curRadius = targetRadius;
              hasSnappedOnce = true;
            } else {
              const spring = 0.28;
              curLeft += (targetLeft - curLeft) * spring;
              curTop += (targetTop - curTop) * spring;
              curWidth += (targetWidth - curWidth) * spring;
              curHeight += (targetHeight - curHeight) * spring;
              curRadius += (targetRadius - curRadius) * spring;
            }

            const pressScale = tvPressed ? 0.96 : 1;
            tvReticle.style.opacity = "1";
            tvReticle.style.transform = `translate3d(${curLeft}px, ${curTop}px, 0) scale(${pressScale})`;
            tvReticle.style.width = `${curWidth}px`;
            tvReticle.style.height = `${curHeight}px`;
            tvReticle.style.borderRadius = `${curRadius}px`;

            tvGlow.style.opacity = "0.85";
            tvGlow.style.transform = `translate3d(${curLeft + curWidth / 2}px, ${curTop + curHeight / 2}px, 0) translate(-50%, -50%)`;
            tvGlow.style.width = `${Math.max(curWidth, 120) * 1.4}px`;
            tvGlow.style.height = `${Math.max(curHeight, 90) * 1.5}px`;
          } else {
            tvReticle.style.opacity = "0";
            tvGlow.style.opacity = "0";
          }
        } else {
          tvReticle.style.opacity = "0";
          tvGlow.style.opacity = "0";
          hasSnappedOnce = false;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onMouseMove = (e: MouseEvent) => {
      // Only verify free-hover on true non-TV desktops when NO button is held down!
      if (!allowDesktopCustom) return;

      if (e.buttons === 0) {
        freeHoverCount += 1;
        if (!verifiedFreeHover && freeHoverCount >= 3) {
          verifiedFreeHover = true;
          applyModeAttributes();
        }
      }

      if (tvMode && e.buttons === 0) {
        tvMode = false;
        tvVisible = false;
        applyModeAttributes();
      }

      targetX = e.clientX;
      targetY = e.clientY;
      if (!pointerVisible) {
        ringX = targetX;
        ringY = targetY;
        haloX = targetX;
        haloY = targetY;
        trailPoints = Array.from({ length: TRAIL_COUNT }, () => ({ x: targetX, y: targetY }));
      }
      pointerVisible = true;

      const el = e.target as HTMLElement | null;
      if (!el || typeof el.closest !== "function") {
        hovering = false;
        overText = false;
        overIframe = false;
        return;
      }

      overIframe = el.tagName === "IFRAME" || Boolean(el.closest("iframe"));
      overText = Boolean(el.closest(TEXT_INPUT_SELECTOR));
      hovering = !overText && Boolean(el.closest(INTERACTIVE_SELECTOR));
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      // Exiting TV reticle cleanly if the user clicks with a USB mouse on TV
      if (tvMode) {
        tvMode = false;
        tvVisible = false;
        applyModeAttributes();
      }
      if (!allowDesktopCustom || !verifiedFreeHover) return;
      pressed = true;
      const id = ++rippleIdRef.current;
      const x = e.clientX;
      const y = e.clientY;
      setRipples((prev) => [...prev.slice(-3), { id, x, y }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 540);
    };

    const onPointerUp = () => {
      pressed = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      const isNavKey =
        k === "ArrowUp" ||
        k === "ArrowDown" ||
        k === "ArrowLeft" ||
        k === "ArrowRight" ||
        k === "Tab" ||
        k.startsWith("DPad") ||
        e.keyCode === 37 ||
        e.keyCode === 38 ||
        e.keyCode === 39 ||
        e.keyCode === 40;

      if (isNavKey) {
        activateTVMode();
        window.requestAnimationFrame(() => {
          const active = document.activeElement as HTMLElement | null;
          if (active && active !== document.body) {
            tvTargetEl = active;
            tvVisible = true;
          }
        });
      } else if ((k === "Enter" || k === "NumpadEnter" || k === " ") && tvMode) {
        tvPressed = true;
        window.setTimeout(() => {
          tvPressed = false;
        }, 160);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!tvMode) return;
      const target = e.target as HTMLElement | null;
      if (target && target !== document.body && target !== document.documentElement) {
        tvTargetEl = target;
        tvVisible = true;
      }
    };

    const onTVFocusEvent = (e: Event) => {
      const detail = (e as CustomEvent<HTMLElement | null>).detail;
      activateTVMode(detail);
    };

    const onDocumentLeave = () => {
      pointerVisible = false;
      pressed = false;
    };

    const onWindowBlur = () => {
      pointerVisible = false;
      pressed = false;
      tvPressed = false;
    };

    const onThemeChange = () => {
      window.requestAnimationFrame(syncAccent);
    };

    let rafId = window.requestAnimationFrame(tick);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("auracine_tv_focus", onTVFocusEvent);
    window.addEventListener("auracine_theme_changed", onThemeChange);
    window.addEventListener("auracine_season_changed", onThemeChange);
    document.addEventListener("mouseleave", onDocumentLeave);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("auracine_tv_focus", onTVFocusEvent);
      window.removeEventListener("auracine_theme_changed", onThemeChange);
      window.removeEventListener("auracine_season_changed", onThemeChange);
      document.removeEventListener("mouseleave", onDocumentLeave);
      window.removeEventListener("blur", onWindowBlur);
      document.documentElement.removeAttribute("data-custom-cursor");
      document.documentElement.removeAttribute("data-tv-mode");
    };
  }, [allowDesktopCustom, reducedMotion, cursorEnabled]);

  if (reducedMotion || !cursorEnabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {ripples.map((r) => (
        <div key={r.id}>
          <div
            className="cursor-ripple fixed top-0 left-0 h-11 w-11 rounded-full border-2 accent-border"
            style={{ left: r.x, top: r.y }}
          />
          <div
            className="cursor-ripple-inner fixed top-0 left-0 h-7 w-7 rounded-full border border-white/60"
            style={{ left: r.x, top: r.y }}
          />
        </div>
      ))}

      {allowDesktopCustom &&
        Array.from({ length: TRAIL_COUNT }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              trailRefs.current[i] = el;
            }}
            className="fixed top-0 left-0 h-1.5 w-1.5 rounded-full will-change-transform"
            style={{ opacity: 0 }}
          />
        ))}

      <div
        ref={haloRef}
        className="fixed top-0 left-0 h-24 w-24 rounded-full will-change-transform transition-opacity duration-200"
        style={{ opacity: 0 }}
      />

      <div
        ref={ringRef}
        className="fixed top-0 left-0 h-9 w-9 rounded-full border-[1.75px] will-change-transform transition-[opacity,border-color,background-color,box-shadow] duration-150 ease-out"
        style={{ opacity: 0 }}
      />

      <div
        ref={orbitRef}
        className="cursor-ring-orbit fixed top-0 left-0 h-14 w-14 rounded-full border border-dashed accent-border will-change-transform transition-opacity duration-200"
        style={{ opacity: 0 }}
      />

      <div
        ref={bracketsRef}
        className="fixed top-0 left-0 h-11 w-11 will-change-transform transition-opacity duration-150"
        style={{ opacity: 0 }}
      >
        <span className="absolute top-0 left-0 h-2 w-2 border-t-2 border-l-2 accent-border rounded-tl-[3px]" />
        <span className="absolute top-0 right-0 h-2 w-2 border-t-2 border-r-2 accent-border rounded-tr-[3px]" />
        <span className="absolute bottom-0 left-0 h-2 w-2 border-b-2 border-l-2 accent-border rounded-bl-[3px]" />
        <span className="absolute bottom-0 right-0 h-2 w-2 border-b-2 border-r-2 accent-border rounded-br-[3px]" />
      </div>

      <div
        ref={dotRef}
        className="fixed top-0 left-0 h-2 w-2 rounded-full will-change-transform transition-opacity duration-150"
        style={{ opacity: 0 }}
      />

      <div
        ref={tvGlowRef}
        className="fixed top-0 left-0 rounded-full blur-2xl will-change-transform transition-opacity duration-200"
        style={{ opacity: 0 }}
      />

      <div
        ref={tvReticleRef}
        className="tv-reticle-glow fixed top-0 left-0 border-[2.5px] will-change-transform transition-opacity duration-150"
        style={{ opacity: 0 }}
      >
        <span className="absolute -top-1 -left-1 h-3 w-3 border-t-[3px] border-l-[3px] border-white rounded-tl-md" />
        <span className="absolute -top-1 -right-1 h-3 w-3 border-t-[3px] border-r-[3px] border-white rounded-tr-md" />
        <span className="absolute -bottom-1 -left-1 h-3 w-3 border-b-[3px] border-l-[3px] border-white rounded-bl-md" />
        <span className="absolute -bottom-1 -right-1 h-3 w-3 border-b-[3px] border-r-[3px] border-white rounded-br-md" />
      </div>
    </div>
  );
}
