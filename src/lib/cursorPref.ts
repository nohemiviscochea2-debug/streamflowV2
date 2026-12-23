import { useCallback, useEffect, useState } from "react";

export const CUSTOM_CURSOR_STORAGE_KEY = "auracine_custom_cursor_enabled_v1";
const CUSTOM_CURSOR_EVENT = "auracine_custom_cursor_pref_changed";

export function getCustomCursorEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(CUSTOM_CURSOR_STORAGE_KEY);
    if (raw === "0" || raw === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export function setCustomCursorEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_CURSOR_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
  if (!enabled && typeof document !== "undefined") {
    document.documentElement.removeAttribute("data-custom-cursor");
    document.documentElement.removeAttribute("data-tv-mode");
  }
  window.dispatchEvent(
    new CustomEvent<boolean>(CUSTOM_CURSOR_EVENT, { detail: enabled })
  );
}

export function useCustomCursorPref() {
  const [enabled, setEnabledState] = useState<boolean>(() => getCustomCursorEnabled());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === "boolean") {
        setEnabledState(detail);
      } else {
        setEnabledState(getCustomCursorEnabled());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CUSTOM_CURSOR_STORAGE_KEY) {
        setEnabledState(getCustomCursorEnabled());
      }
    };
    window.addEventListener(CUSTOM_CURSOR_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CUSTOM_CURSOR_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setCustomCursorEnabled(next);
    setEnabledState(next);
  }, []);

  const toggle = useCallback(() => {
    const next = !getCustomCursorEnabled();
    setCustomCursorEnabled(next);
    setEnabledState(next);
  }, []);

  return { enabled, setEnabled, toggle };
}
