import { useEffect, useRef, useState } from "react";

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], label, select, summary, input[type="range"], input[type="checkbox"], input[type="radio"], [data-cursor="interactive"]';

const TEXT_INPUT_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="password"], input[type="url"], input[type="number"], textarea, [contenteditable="true"]';

/**
 * Automatic desktop custom cursor (fine dot + smooth lagging outer ring).
 * Activates automatically on pointer-fine hover devices with zero toggle button.
 * Safely disabled on touchscreens, APK, TV D-pad, iframes, and reduced-motion.
 */
export default function CustomCursor() {
  const [enabled, setEnabled] = useState(false);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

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
    if (!dotEl || !ringEl) return;

    document.documentElement.setAttribute("data-custom-cursor", "active");

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let ringX = targetX;
    let ringY = targetY;
    let visible = false;
    let hovering = false;
    let pressed = false;
    let overText = false;
    let overIframe = false;
    let rafId = 0;

    const applyVisuals = () => {
      const showCursor = visible && !overIframe;
      dotEl.style.opacity = showCursor ? (overText ? "0.25" : "1") : "0";
      ringEl.style.opacity = showCursor ? (overText ? "0.18" : "1") : "0";

      const dotScale = pressed ? 0.65 : hovering ? 1.45 : 1;
      const ringScale = pressed ? 0.78 : hovering ? 1.45 : 1;

      dotEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) translate(-50%, -50%) scale(${dotScale})`;
      ringEl.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${ringScale})`;

      if (hovering || pressed) {
        ringEl.style.borderColor = pressed
          ? "rgba(192, 132, 252, 0.95)"
          : "rgba(168, 85, 247, 0.78)";
        ringEl.style.backgroundColor = pressed
          ? "rgba(168, 85, 247, 0.2)"
          : "rgba(168, 85, 247, 0.1)";
        dotEl.style.backgroundColor = hovering ? "#e9d5ff" : "#ffffff";
      } else {
        ringEl.style.borderColor = "rgba(228, 228, 231, 0.42)";
        ringEl.style.backgroundColor = "rgba(255, 255, 255, 0.02)";
        dotEl.style.backgroundColor = "#ffffff";
      }
    };

    const tick = () => {
      const ease = pressed ? 0.34 : 0.2;
      ringX += (targetX - ringX) * ease;
      ringY += (targetY - ringY) * ease;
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

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("mouseleave", onDocumentLeave);
    window.addEventListener("blur", onWindowBlur);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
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
      <div
        ref={ringRef}
        className="fixed top-0 left-0 h-8 w-8 rounded-full border will-change-transform transition-[opacity,border-color,background-color] duration-150 ease-out"
        style={{
          opacity: 0,
          borderColor: "rgba(228, 228, 231, 0.42)",
          boxShadow: "0 0 18px rgba(168, 85, 247, 0.16)",
        }}
      />
      <div
        ref={dotRef}
        className="fixed top-0 left-0 h-1.5 w-1.5 rounded-full bg-white will-change-transform transition-[opacity,background-color] duration-100 ease-out"
        style={{
          opacity: 0,
          boxShadow: "0 0 8px rgba(255, 255, 255, 0.85), 0 0 14px rgba(168, 85, 247, 0.55)",
        }}
      />
    </div>
  );
}
