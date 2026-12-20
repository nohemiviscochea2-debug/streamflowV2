import { useEffect, useState } from "react";
import { AccentTheme } from "@/src/types";
import { auth } from "@/src/lib/firebase";
import { loadUserProfileFromCloud, patchUserProfileInCloud } from "@/src/lib/userProfileSync";

export const THEME_STORAGE_KEY = "auracine_accent_theme_v1";
export const DEFAULT_ACCENT_THEME: AccentTheme = "red";

export interface ThemeMeta {
  id: AccentTheme;
  label: string;
  description: string;
  hex: string;
  hoverHex: string;
  fgHex: string;
  rgb: string;
}

export const ACCENT_THEMES: ThemeMeta[] = [
  {
    id: "red",
    label: "Negro y Rojo",
    description: "Cine intenso en negro puro con carmesí",
    hex: "#ef4444",
    hoverHex: "#dc2626",
    fgHex: "#ffffff",
    rgb: "239, 68, 68",
  },
  {
    id: "blue",
    label: "Negro y Azul",
    description: "Negro profundo con acento azul zafiro",
    hex: "#3b82f6",
    hoverHex: "#2563eb",
    fgHex: "#ffffff",
    rgb: "59, 130, 246",
  },
  {
    id: "purple",
    label: "Negro y Morado",
    description: "Negro estelar con acento amatista",
    hex: "#a855f7",
    hoverHex: "#9333ea",
    fgHex: "#ffffff",
    rgb: "168, 85, 247",
  },
  {
    id: "silver",
    label: "Negro y Plata",
    description: "Monocromo clásico blanco y plata",
    hex: "#ffffff",
    hoverHex: "#e4e4e7",
    fgHex: "#000000",
    rgb: "255, 255, 255",
  },
];

const VALID_THEMES = new Set<AccentTheme>(["red", "blue", "purple", "silver"]);

export function isValidAccentTheme(value: unknown): value is AccentTheme {
  return typeof value === "string" && VALID_THEMES.has(value as AccentTheme);
}

export function getThemeMeta(theme: AccentTheme): ThemeMeta {
  return ACCENT_THEMES.find((t) => t.id === theme) || ACCENT_THEMES[0];
}

export function getStoredAccentTheme(): AccentTheme {
  if (typeof window === "undefined") return DEFAULT_ACCENT_THEME;
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidAccentTheme(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_ACCENT_THEME;
}

export function applyAccentTheme(theme: AccentTheme, persistLocal = true): void {
  const valid = isValidAccentTheme(theme) ? theme : DEFAULT_ACCENT_THEME;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = valid;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#000000");
  }
  if (persistLocal && typeof window !== "undefined") {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent<AccentTheme>("auracine_theme_changed", { detail: valid }));
  }
}

export async function setAccentTheme(theme: AccentTheme, syncCloud = true): Promise<void> {
  const valid = isValidAccentTheme(theme) ? theme : DEFAULT_ACCENT_THEME;
  applyAccentTheme(valid, true);
  if (syncCloud && auth.currentUser) {
    try {
      await patchUserProfileInCloud({ accentTheme: valid });
    } catch {
      // Keep local choice even if offline
    }
  }
}

export async function syncAccentThemeFromCloud(): Promise<AccentTheme> {
  const local = getStoredAccentTheme();
  if (!auth.currentUser) {
    applyAccentTheme(local, false);
    return local;
  }
  try {
    const profile = await loadUserProfileFromCloud(false);
    if (profile?.accentTheme && isValidAccentTheme(profile.accentTheme)) {
      applyAccentTheme(profile.accentTheme, true);
      return profile.accentTheme;
    }
    // Initialize cloud preference with current local choice
    await patchUserProfileInCloud({ accentTheme: local });
  } catch {
    // ignore offline error
  }
  applyAccentTheme(local, false);
  return local;
}

export function initAccentTheme(): AccentTheme {
  const theme = getStoredAccentTheme();
  applyAccentTheme(theme, false);
  return theme;
}

export function useAccentTheme() {
  const [theme, setThemeState] = useState<AccentTheme>(() => getStoredAccentTheme());

  useEffect(() => {
    const onThemeChange = (e: Event) => {
      const custom = e as CustomEvent<AccentTheme>;
      if (isValidAccentTheme(custom.detail)) {
        setThemeState(custom.detail);
      } else {
        setThemeState(getStoredAccentTheme());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && isValidAccentTheme(e.newValue)) {
        setThemeState(e.newValue);
        applyAccentTheme(e.newValue, false);
      }
    };
    window.addEventListener("auracine_theme_changed", onThemeChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("auracine_theme_changed", onThemeChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const updateTheme = (next: AccentTheme) => {
    setThemeState(next);
    void setAccentTheme(next, true);
  };

  return {
    theme,
    meta: getThemeMeta(theme),
    setTheme: updateTheme,
    themes: ACCENT_THEMES,
  };
}
