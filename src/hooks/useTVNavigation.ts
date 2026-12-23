import { useEffect } from "react";

type Direction = "up" | "down" | "left" | "right";

function getDirectionFromEvent(e: KeyboardEvent): Direction | null {
  switch (e.key) {
    case "ArrowUp":
    case "DPadUp":
    case "Up":
      return "up";
    case "ArrowDown":
    case "DPadDown":
    case "Down":
      return "down";
    case "ArrowLeft":
    case "DPadLeft":
    case "Left":
      return "left";
    case "ArrowRight":
    case "DPadRight":
    case "Right":
      return "right";
    default:
      break;
  }

  // Fallback for older Smart TV / Android TV remotes reporting keyCode
  switch (e.keyCode) {
    case 38:
      return "up";
    case 40:
      return "down";
    case 37:
      return "left";
    case 39:
      return "right";
    default:
      return null;
  }
}

function getActiveScope(): Document | HTMLElement {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"]')
  ).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : document;
}

function getFocusableElements(scope: Document | HTMLElement): HTMLElement[] {
  const selector = [
    "button:not([disabled])",
    "a[href]",
    "[role='button']:not([aria-disabled='true'])",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "[tabindex='0']",
  ].join(", ");

  return Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.tabIndex < 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  });
}

function findNextFocusable(
  current: HTMLElement,
  candidates: HTMLElement[],
  dir: Direction
): HTMLElement | null {
  const others = candidates.filter((el) => el !== current && !current.contains(el));
  if (others.length === 0) return null;

  const cRect = current.getBoundingClientRect();
  const cx = cRect.left + cRect.width / 2;
  const cy = cRect.top + cRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of others) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dx = x - cx;
    const dy = y - cy;

    const inDirection =
      (dir === "right" && dx > 6) ||
      (dir === "left" && dx < -6) ||
      (dir === "down" && dy > 6) ||
      (dir === "up" && dy < -6);

    if (!inDirection) continue;

    // Strongly favor elements aligned along the same shelf/row or column
    const aligned =
      dir === "left" || dir === "right"
        ? r.bottom >= cRect.top + 4 && r.top <= cRect.bottom - 4
        : r.right >= cRect.left + 4 && r.left <= cRect.right - 4;

    const primary = dir === "left" || dir === "right" ? Math.abs(dx) : Math.abs(dy);
    const secondary = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    const penalty = aligned ? 0.55 : 2.35;
    const score = primary + secondary * penalty;

    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function focusElementForTV(el: HTMLElement, dir: Direction) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({
    block: dir === "up" || dir === "down" ? "center" : "nearest",
    inline: dir === "left" || dir === "right" ? "center" : "nearest",
    behavior: "smooth",
  });
  window.dispatchEvent(new CustomEvent<HTMLElement>("auracine_tv_focus", { detail: el }));
}

/**
 * Enables smooth Android TV & Smart TV D-Pad spatial navigation with modal focus trapping,
 * row-alignment scoring, OK/Enter support for custom buttons, and live focus-reticle events.
 */
export function useTVNavigation(disabled = false) {
  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;

      // Let OK/Enter trigger custom role="button" elements reliably on TV remotes
      if (
        (e.key === "Enter" || e.key === "NumpadEnter" || e.keyCode === 13 || e.keyCode === 23) &&
        active &&
        active.getAttribute("role") === "button" &&
        active.tagName !== "BUTTON" &&
        active.tagName !== "A"
      ) {
        e.preventDefault();
        active.click();
        return;
      }

      const dir = getDirectionFromEvent(e);
      if (!dir) return;

      if (active) {
        const tag = active.tagName;
        if (tag === "TEXTAREA" || tag === "SELECT") return;
        if (tag === "INPUT") {
          const inputType = (active as HTMLInputElement).type;
          if (inputType === "range" || dir === "left" || dir === "right") return;
        }
        if (active.closest("[data-player-surface='true']")) return;
      }

      const scope = getActiveScope();
      const focusables = getFocusableElements(scope);
      if (focusables.length === 0) return;

      const activeInsideScope =
        active && active !== document.body && (scope === document || scope.contains(active));

      if (!activeInsideScope) {
        e.preventDefault();
        focusElementForTV(focusables[0], dir);
        return;
      }

      const next = findNextFocusable(active as HTMLElement, focusables, dir);
      if (next) {
        e.preventDefault();
        focusElementForTV(next, dir);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled]);
}
