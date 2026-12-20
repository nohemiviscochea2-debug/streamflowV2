import { useEffect, useRef, useState } from "react";

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], label, select, summary, input[type="range"], input[type="checkbox"], input[type="radio"], [data-cursor="interactive"]';

const TEXT_INPUT_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="password"], input[type="url"], input[type="number"], textarea, [contenteditable="true"]';

interface Ripple {
  id: number;
  x: number;
  y: number;
}

/**
 * Upgraded automatic desktop custom cursor (pure white dot + silver trailing ring + click ripple).
 * Activates automatically on pointer-fine desktops with zero toggle buttons and zero purple.
 * Safely disabled on touchscreens, APK, TV D-pad, iframes, and reduced-motion.
 */
export default function CustomCursor() {
  const [enabled, setEnabled] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const rippleIdRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;

    const finePointer = window.matchMedia("(pointer: fine) and (hover: hover)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const updateEnabled = () => {
      setEnabled(finePointer.matches && !reducedMotion.matches);
    };

    updateEnabled();
    finePointer.addEventListener("change", updateEnabled);
    reducedMotion.addEventListener("change", updateEnabled);

    return () => {
      finePointer.removeEventListener("change", updateEnabled);
      reducedMotion.removeEventListener("change", updateEnabled);
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      document.documentElement.removeAttribute("data-custom-cursor");
      return;
    }

    const dotEl = dotRef.current;
    const ringEl = ringRef.current;
    const haloEl = haloRef.current;
    if (!dotEl || !ringEl || !haloEl) return;

    document.documentElement.setAttribute("data-custom-cursor", "active");

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let ringX = targetX;
    let ringY = targetY;
    let haloX = targetX;
    let haloY = targetY;
    let visible = false;
    let hovering = false;
    let pressed = false;
    let overText = false;
    let overIframe = false;
    let rafId = 0;

    let accentRgb = "239, 68, 68";
    const readAccentRgb = () => {
      const val = getComputedStyle(document.documentElement)
        .getPropertyValue("--aura-accent-rgb")
        .trim();
      if (val) accentRgb = val;
      haloEl.style.background = `radial-gradient(circle, rgba(${accentRgb}, 0.28) 0%, rgba(${accentRgb}, 0.06) 45%, transparent 72%)`;
      dotEl.style.backgroundColor = `rgb(${accentRgb})`;
      dotEl.style.boxShadow = `0 0 12px rgba(${accentRgb}, 0.95)`;
    };
    readAccentRgb();

    const applyVisuals = () => {
      const showCursor = visible && !overIframe;
      dotEl.style.opacity = showCursor ? (overText ? "0.2" : "1") : "0";
      ringEl.style.opacity = showCursor ? (overText ? "0.14" : "1") : "0";
      haloEl.style.opacity = showCursor && !overText ? (hovering ? "0.48" : "0.22") : "0";

      const dotScale = pressed ? 0.55 : hovering ? 1.35 : 1;
      const ringScale = pressed ? 0.72 : hovering ? 1.55 : 1;

      dotEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${dotScale})`;
      ringEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${ringScale})`;
      haloEl.style.transform = `translate3d(${haloX}px, ${haloY}px, 0) translate(-50%, -50%) scale(${hovering ? 1.25 : 1})`;

      if (pressed) {
        ringEl.style.borderColor = `rgba(${accentRgb}, 0.95)`;
        ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.16)`;
        ringEl.style.boxShadow = `0 0 22px rgba(${accentRgb}, 0.42)`;
      } else if (hovering) {
        ringEl.style.borderColor = `rgba(${accentRgb}, 0.85)`;
        ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.09)`;
        ringEl.style.boxShadow = `0 0 20px rgba(${accentRgb}, 0.30)`;
      } else {
        ringEl.style.borderColor = `rgba(${accentRgb}, 0.48)`;
        ringEl.style.backgroundColor = `rgba(${accentRgb}, 0.03)`;
        ringEl.style.boxShadow = `0 0 12px rgba(${accentRgb}, 0.14)`;
      }
    };

    const tick = () => {
      const easeRing = pressed ? 0.36 : hovering ? 0.24 : 0.19;
      ringX += (targetX - ringX) * easeRing;
      ringY += (targetY - ringY) * easeRing;
      haloX += (targetX - haloX) * 0.09;
      haloY += (targetY - haloY) * 0.09;
      applyVisuals();
      rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") {
        visible = false;
        return;
      }
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        ringX = targetX;
        ringY = targetY;
        haloX = targetX;
        haloY = targetY;
      }
      visible = true;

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
      pressed = true;
      const id = ++rippleIdRef.current;
      const x = e.clientX;
      const y = e.clientY;
      setRipples((prev) => [...prev.slice(-3), { id, x, y }]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 460);
    };

    const onPointerUp = () => {
      pressed = false;
    };

    const onDocumentLeave = () => {
      visible = false;
      pressed = false;
    };

    const onWindowBlur = () => {
      visible = false;
      pressed = false;
    };

    const onThemeChange = () => {
      window.requestAnimationFrame(readAccentRgb);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("auracine_theme_changed", onThemeChange);
    document.addEventListener("mouseleave", onDocumentLeave);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("auracine_theme_changed", onThemeChange);
      document.removeEventListener("mouseleave", onDocumentLeave);
      window.removeEventListener("blur", onWindowBlur);
      document.documentElement.removeAttribute("data-custom-cursor");
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {/* Click expansion ripples */}
      {ripples.map((r) => (
        <div
          key={r.id}
          className="cursor-ripple fixed top-0 left-0 h-10 w-10 rounded-full border accent-border"
          style={{ left: r.x, top: r.y }}
        />
      ))}

      {/* Soft ambient accent halo following gently */}
      <div
        ref={haloRef}
        className="fixed top-0 left-0 h-20 w-20 rounded-full will-change-transform transition-opacity duration-200"
        style={{
          opacity: 0,
        }}
      />

      {/* Smooth trailing outer ring */}
      <div
        ref={ringRef}
        className="fixed top-0 left-0 h-8 w-8 rounded-full border will-change-transform transition-[opacity,border-color,background-color,box-shadow] duration-150 ease-out"
        style={{
          opacity: 0,
        }}
      />

      {/* Precision center dot */}
      <div
        ref={dotRef}
        className="fixed top-0 left-0 h-1.5 w-1.5 rounded-full will-change-transform transition-[opacity,background-color,box-shadow] duration-150 ease-out"
        style={{
          opacity: 0,
        }}
      />
    </div>
  );
}
