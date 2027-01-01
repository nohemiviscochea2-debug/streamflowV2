import { useEffect } from "react";
import { playMechanicalKeySound } from "@/src/lib/sfxEngine";

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/**
 * Plays mechanical keyboard audio everywhere the user types across the entire app
 * (search bar, login, admin panel, settings, chat, posts, comments, reviews).
 * Deduplication inside `playMechanicalKeySound` prevents double-firing with local typing FX.
 */
export default function GlobalTypingSound() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const tag = target.tagName;
      const isEditableInput =
        tag === "TEXTAREA" ||
        target.isContentEditable ||
        (tag === "INPUT" &&
          !NON_TEXT_INPUT_TYPES.has(((target as HTMLInputElement).type || "text").toLowerCase()));

      if (!isEditableInput) return;

      const isTrigger =
        e.key.length === 1 || e.key === "Backspace" || e.key === "Enter" || e.key === " ";
      if (!isTrigger) return;

      playMechanicalKeySound(undefined, e.key === " " || e.key === "Enter");
    };

    window.addEventListener("keydown", onKeyDown, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, []);

  return null;
}
