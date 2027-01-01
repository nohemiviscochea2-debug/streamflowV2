import { useCallback, useEffect, useState } from "react";
import type { CursorSoundType } from "@/src/lib/sfxEngine";

export type CursorThemeId =
  | "classic"
  | "spider"
  | "sponge"
  | "kitty"
  | "sakura"
  | "princess"
  | "galaxy"
  | "fire"
  | "lightning"
  | "hearts"
  | "rainbow"
  | "butterfly"
  | "dino"
  | "cat_dark"
  | "ninja"
  | "music_note"
  | "dragon"
  | "panda"
  | "unicorn"
  | "sword"
  | "diamond"
  | "astronaut";

export type CursorCategory = "clasico" | "ninos" | "ninas" | "gamer";
export type CursorTrailKind =
  | "dot"
  | "web"
  | "bubble"
  | "heart"
  | "petal"
  | "star"
  | "flame"
  | "bolt"
  | "sparkle"
  | "note";

export interface CursorThemeMeta {
  id: CursorThemeId;
  label: string;
  subtitle: string;
  category: CursorCategory;
  primaryColor: string;
  secondaryColor: string;
  trailKind: CursorTrailKind;
  sound: CursorSoundType;
  burstColors: string[];
  /** Custom SVG inner markup (viewBox="0 0 36 36") — copyright-safe inspired original art */
  hotspotX: number;
  hotspotY: number;
}

export const CURSOR_THEMES: CursorThemeMeta[] = [
  {
    id: "classic",
    label: "StreamFlow Glow",
    subtitle: "Puntero luminoso clásico",
    category: "clasico",
    primaryColor: "#ef4444",
    secondaryColor: "#ffffff",
    trailKind: "dot",
    sound: "soft_pop",
    burstColors: ["#ef4444", "#ffffff", "#fca5a5"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "spider",
    label: "Arácnido Rojo",
    subtitle: "Telaraña y salto heroico",
    category: "ninos",
    primaryColor: "#e11d48",
    secondaryColor: "#2563eb",
    trailKind: "web",
    sound: "web_zip",
    burstColors: ["#ef4444", "#3b82f6", "#ffffff"],
    hotspotX: 6,
    hotspotY: 6,
  },
  {
    id: "sponge",
    label: "Esponja Marina",
    subtitle: "Burbujas felices del océano",
    category: "ninos",
    primaryColor: "#facc15",
    secondaryColor: "#38bdf8",
    trailKind: "bubble",
    sound: "bubble_pop",
    burstColors: ["#facc15", "#38bdf8", "#fef08a", "#bae6fd"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "kitty",
    label: "Gatito Rosa",
    subtitle: "Moño tierno y destellos",
    category: "ninas",
    primaryColor: "#f472b6",
    secondaryColor: "#ffffff",
    trailKind: "heart",
    sound: "kitty_chime",
    burstColors: ["#f472b6", "#fbcfe8", "#ef4444", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "sakura",
    label: "Sakura Anime",
    subtitle: "Pétalos de cerezo flotando",
    category: "ninas",
    primaryColor: "#f9a8d4",
    secondaryColor: "#ec4899",
    trailKind: "petal",
    sound: "sparkle_ping",
    burstColors: ["#fbcfe8", "#f472b6", "#fde68a", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "princess",
    label: "Corona Mágica",
    subtitle: "Varita real con polvo estelar",
    category: "ninas",
    primaryColor: "#fbbf24",
    secondaryColor: "#f472b6",
    trailKind: "star",
    sound: "kitty_chime",
    burstColors: ["#fbbf24", "#fef08a", "#f472b6", "#ffffff"],
    hotspotX: 18,
    hotspotY: 10,
  },
  {
    id: "hearts",
    label: "Corazones Neon",
    subtitle: "Brillo romántico pulsante",
    category: "ninas",
    primaryColor: "#fb7185",
    secondaryColor: "#f43f5e",
    trailKind: "heart",
    sound: "kitty_chime",
    burstColors: ["#fb7185", "#f43f5e", "#fda4af", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "butterfly",
    label: "Mariposa Cristal",
    subtitle: "Alas luminosas pastel",
    category: "ninas",
    primaryColor: "#c084fc",
    secondaryColor: "#67e8f9",
    trailKind: "sparkle",
    sound: "sparkle_ping",
    burstColors: ["#c084fc", "#67e8f9", "#f9a8d4", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "rainbow",
    label: "Estrella Arcoíris",
    subtitle: "Explosión de colores alegres",
    category: "ninos",
    primaryColor: "#a855f7",
    secondaryColor: "#22d3ee",
    trailKind: "star",
    sound: "music_note",
    burstColors: ["#ef4444", "#f59e0b", "#facc15", "#22c55e", "#3b82f6", "#a855f7"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "fire",
    label: "Fuego Dragón",
    subtitle: "Llamas vivas y brasas",
    category: "gamer",
    primaryColor: "#f97316",
    secondaryColor: "#fde047",
    trailKind: "flame",
    sound: "flame_whoosh",
    burstColors: ["#ef4444", "#f97316", "#facc15", "#fef08a"],
    hotspotX: 18,
    hotspotY: 12,
  },
  {
    id: "lightning",
    label: "Rayo Eléctrico",
    subtitle: "Chispas de alta velocidad",
    category: "gamer",
    primaryColor: "#38bdf8",
    secondaryColor: "#fde047",
    trailKind: "bolt",
    sound: "zap",
    burstColors: ["#38bdf8", "#fde047", "#ffffff", "#0ea5e9"],
    hotspotX: 16,
    hotspotY: 6,
  },
  {
    id: "dino",
    label: "Rex Gamer",
    subtitle: "Dino esmeralda con poder",
    category: "ninos",
    primaryColor: "#10b981",
    secondaryColor: "#facc15",
    trailKind: "sparkle",
    sound: "arcade_blip",
    burstColors: ["#10b981", "#34d399", "#facc15", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "galaxy",
    label: "Galaxia Cósmica",
    subtitle: "Planeta neón y cometas",
    category: "gamer",
    primaryColor: "#8b5cf6",
    secondaryColor: "#22d3ee",
    trailKind: "star",
    sound: "sparkle_ping",
    burstColors: ["#8b5cf6", "#22d3ee", "#e879f9", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "cat_dark",
    label: "Gato Místico",
    subtitle: "Ojitos brillantes nocturnos",
    category: "clasico",
    primaryColor: "#a78bfa",
    secondaryColor: "#fef08a",
    trailKind: "sparkle",
    sound: "kitty_chime",
    burstColors: ["#a78bfa", "#fef08a", "#c4b5fd", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "ninja",
    label: "Shuriken Cyber",
    subtitle: "Estrella giratoria de acción",
    category: "gamer",
    primaryColor: "#06b6d4",
    secondaryColor: "#f43f5e",
    trailKind: "bolt",
    sound: "web_zip",
    burstColors: ["#06b6d4", "#f43f5e", "#e2e8f0", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "music_note",
    label: "Ritmo Musical",
    subtitle: "Notas vibrantes con sonido",
    category: "clasico",
    primaryColor: "#ec4899",
    secondaryColor: "#22d3ee",
    trailKind: "note",
    sound: "music_note",
    burstColors: ["#ec4899", "#22d3ee", "#facc15", "#ffffff"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "dragon",
    label: "Aura Dragón",
    subtitle: "Energía dorada y llamas místicas",
    category: "gamer",
    primaryColor: "#f59e0b",
    secondaryColor: "#ef4444",
    trailKind: "flame",
    sound: "flame_whoosh",
    burstColors: ["#fbbf24", "#f97316", "#ef4444", "#fef08a"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "panda",
    label: "Panda Kawaii",
    subtitle: "Tierno, suave y con bambú",
    category: "ninos",
    primaryColor: "#22c55e",
    secondaryColor: "#ffffff",
    trailKind: "sparkle",
    sound: "bubble_pop",
    burstColors: ["#ffffff", "#22c55e", "#bbf7d0", "#f472b6"],
    hotspotX: 18,
    hotspotY: 18,
  },
  {
    id: "unicorn",
    label: "Unicornio Mágico",
    subtitle: "Estrella pastel y arcoíris",
    category: "ninas",
    primaryColor: "#e879f9",
    secondaryColor: "#38bdf8",
    trailKind: "star",
    sound: "sparkle_ping",
    burstColors: ["#e879f9", "#38bdf8", "#facc15", "#f9a8d4"],
    hotspotX: 18,
    hotspotY: 14,
  },
  {
    id: "sword",
    label: "Espada Neon",
    subtitle: "Hoja cyber de energía pura",
    category: "gamer",
    primaryColor: "#22d3ee",
    secondaryColor: "#a855f7",
    trailKind: "bolt",
    sound: "zap",
    burstColors: ["#22d3ee", "#a855f7", "#ffffff", "#38bdf8"],
    hotspotX: 6,
    hotspotY: 6,
  },
  {
    id: "diamond",
    label: "Diamante Imperial",
    subtitle: "Cristal brillante premium",
    category: "clasico",
    primaryColor: "#38bdf8",
    secondaryColor: "#e0f2fe",
    trailKind: "sparkle",
    sound: "kitty_chime",
    burstColors: ["#38bdf8", "#7dd3fc", "#ffffff", "#c084fc"],
    hotspotX: 18,
    hotspotY: 14,
  },
  {
    id: "astronaut",
    label: "Astronauta Estelar",
    subtitle: "Explorador espacial con chispas",
    category: "ninos",
    primaryColor: "#60a5fa",
    secondaryColor: "#fbbf24",
    trailKind: "star",
    sound: "arcade_blip",
    burstColors: ["#60a5fa", "#fbbf24", "#e2e8f0", "#a855f7"],
    hotspotX: 18,
    hotspotY: 18,
  },
];

export interface CursorSettings {
  enabled: boolean;
  themeId: CursorThemeId;
  clickBurstEnabled: boolean;
  trailEnabled: boolean;
  size: "sm" | "md" | "lg";
}

export const CUSTOM_CURSOR_STORAGE_KEY = "auracine_custom_cursor_enabled_v1";
const CURSOR_SETTINGS_KEY = "auracine_cursor_settings_v2";
const CUSTOM_CURSOR_EVENT = "auracine_custom_cursor_pref_changed";

const VALID_THEME_IDS = new Set<CursorThemeId>(CURSOR_THEMES.map((t) => t.id));

export function getCursorThemeMeta(id: CursorThemeId): CursorThemeMeta {
  return CURSOR_THEMES.find((t) => t.id === id) || CURSOR_THEMES[0];
}

export function getCursorSettings(): CursorSettings {
  if (typeof window === "undefined") {
    return {
      enabled: true,
      themeId: "classic",
      clickBurstEnabled: true,
      trailEnabled: true,
      size: "md",
    };
  }
  try {
    const raw = window.localStorage.getItem(CURSOR_SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CursorSettings>;
      return {
        enabled: p.enabled !== false,
        themeId: p.themeId && VALID_THEME_IDS.has(p.themeId) ? p.themeId : "classic",
        clickBurstEnabled: p.clickBurstEnabled !== false,
        trailEnabled: p.trailEnabled !== false,
        size: p.size === "sm" || p.size === "lg" ? p.size : "md",
      };
    }
    const legacy = window.localStorage.getItem(CUSTOM_CURSOR_STORAGE_KEY);
    return {
      enabled: !(legacy === "0" || legacy === "false"),
      themeId: "classic",
      clickBurstEnabled: true,
      trailEnabled: true,
      size: "md",
    };
  } catch {
    return {
      enabled: true,
      themeId: "classic",
      clickBurstEnabled: true,
      trailEnabled: true,
      size: "md",
    };
  }
}

export function saveCursorSettings(patch: Partial<CursorSettings>): CursorSettings {
  const next = { ...getCursorSettings(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CURSOR_SETTINGS_KEY, JSON.stringify(next));
      window.localStorage.setItem(CUSTOM_CURSOR_STORAGE_KEY, next.enabled ? "1" : "0");
    } catch {
      // ignore storage errors
    }
    if (!next.enabled && typeof document !== "undefined") {
      document.documentElement.removeAttribute("data-custom-cursor");
      document.documentElement.removeAttribute("data-tv-mode");
    }
    window.dispatchEvent(new CustomEvent<CursorSettings>(CUSTOM_CURSOR_EVENT, { detail: next }));
  }
  return next;
}

export function getCustomCursorEnabled(): boolean {
  return getCursorSettings().enabled;
}

export function setCustomCursorEnabled(enabled: boolean): void {
  saveCursorSettings({ enabled });
}

export function useCustomCursorPref() {
  const [settings, setSettingsState] = useState<CursorSettings>(() => getCursorSettings());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<CursorSettings | boolean>).detail;
      if (detail && typeof detail === "object") {
        setSettingsState(detail);
      } else {
        setSettingsState(getCursorSettings());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CURSOR_SETTINGS_KEY || e.key === CUSTOM_CURSOR_STORAGE_KEY) {
        setSettingsState(getCursorSettings());
      }
    };
    window.addEventListener(CUSTOM_CURSOR_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CUSTOM_CURSOR_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<CursorSettings>) => {
    setSettingsState(saveCursorSettings(patch));
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setSettingsState(saveCursorSettings({ enabled: next }));
  }, []);

  const toggle = useCallback(() => {
    setSettingsState(saveCursorSettings({ enabled: !getCursorSettings().enabled }));
  }, []);

  return {
    enabled: settings.enabled,
    settings,
    updateSettings,
    setEnabled,
    toggle,
    themeMeta: getCursorThemeMeta(settings.themeId),
  };
}
