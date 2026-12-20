import { useEffect } from "react";

type Direction = "up" | "down" | "left" | "right";

function getDirectionFromKey(key: string): Direction | null {
  switch (key) {
    case "ArrowUp":
      return "up";
    case "ArrowDown":
      return "down";
    case "ArrowLeft":
      return "left";
    case "ArrowRight":
      return "right";
    default:
      return null;
  }
}

function getFocusableElements(): HTMLElement[] {
  const selector = [
    "button:not([disabled])",
    "a[href]",
    "[role='button'][tabindex='0']",
    "input:not([disabled]):not([type='hidden'])",
  ].join(", ");

  return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.offsetParent === null) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function findNextFocusable(current: HTMLElement, dir: Direction): HTMLElement | null {
  const candidates = getFocusableElements().filter((el) => el !== current);
  if (candidates.length === 0) return null;

  const cRect = current.getBoundingClientRect();
  const cx = cRect.left + cRect.width / 2;
  const cy = cRect.top + cRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dx = x - cx;
    const dy = y - cy;

    const inDirection =
      (dir === "right" && dx > 8) ||
      (dir === "left" && dx < -8) ||
      (dir === "down" && dy > 8) ||
      (dir === "up" && dy < -8);

    if (!inDirection) continue;

    const primary = dir === "left" || dir === "right" ? Math.abs(dx) : Math.abs(dy);
    const secondary = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = primary + secondary * 2.2;

    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

/**
 * Enables Android TV D-Pad & keyboard spatial navigation across cards, tabs, and menus,
 * while yielding cleanly inside text inputs, range scrubbers, and active video players.
 */
export function useTVNavigation(disabled = false) {
  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const dir = getDirectionFromKey(e.key);
      if (!dir) return;

      const active = document.activeElement as HTMLElement | null;
      if (active) {
        const tag = active.tagName;
        if (tag === "TEXTAREA" || tag === "SELECT") return;
        if (tag === "INPUT") {
          const inputType = (active as HTMLInputElement).type;
          if (inputType === "range" || dir === "left" || dir === "right") return;
        }
        if (active.closest("[data-player-surface='true']")) return;
      }

      const focusables = getFocusableElements();
      if (focusables.length === 0) return;

      if (!active || active === document.body) {
        e.preventDefault();
        focusables[0].focus();
        focusables[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
        return;
      }

      const next = findNextFocusable(active, dir);
      if (next) {
        e.preventDefault();
        next.focus();
        next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled]);
}
