import { useEffect, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { SeasonalEventConfig, SeasonalEventId, SeasonalScheduleRule } from "@/src/types";

export const SEASONAL_STORAGE_KEY = "auracine_seasonal_event_v1";
export const SEASONAL_SETTINGS_DOC = "seasonal_event";

export interface SeasonalEventMeta {
  id: SeasonalEventId;
  label: string;
  badge: string;
  emoji: string;
  description: string;
  defaultBanner: string;
  accentHex: string;
  accentSecondaryHex: string;
  accentRgb: string;
  particleColors: string[];
  garlandColors: string[];
}

export const SEASONAL_EVENTS: SeasonalEventMeta[] = [
  {
    id: "none",
    label: "Normal",
    badge: "Estándar",
    emoji: "🎬",
    description: "Usa el diseño negro puro clásico y el color personal de cada usuario.",
    defaultBanner: "",
    accentHex: "#ef4444",
    accentSecondaryHex: "#a1a1aa",
    accentRgb: "239, 68, 68",
    particleColors: [],
    garlandColors: [],
  },
  {
    id: "christmas",
    label: "Navidad",
    badge: "Temporada Navideña",
    emoji: "🎄",
    description: "Rojo navideño, verde esmeralda y dorado con nieve suave en profundidad y luces festivas.",
    defaultBanner: "¡Feliz Navidad! Disfruta los mejores estrenos festivos en StreamFlow.",
    accentHex: "#dc2626",
    accentSecondaryHex: "#10b981",
    accentRgb: "220, 38, 38",
    particleColors: ["#ffffff", "#e0f2fe", "#fef3c7", "#fecaca"],
    garlandColors: ["#ef4444", "#22c55e", "#fbbf24", "#ffffff"],
  },
  {
    id: "new_year",
    label: "Año Nuevo",
    badge: "Gala de Año Nuevo",
    emoji: "🎆",
    description: "Negro gala con dorado champán, destellos, confeti brillante y fuegos artificiales.",
    defaultBanner: "¡Feliz Año Nuevo! Celebra nuevos estrenos y buena música en StreamFlow.",
    accentHex: "#f59e0b",
    accentSecondaryHex: "#fde68a",
    accentRgb: "245, 158, 11",
    particleColors: ["#fde68a", "#f59e0b", "#ffffff", "#fed7aa"],
    garlandColors: ["#fbbf24", "#ffffff", "#fde68a", "#d97706"],
  },
  {
    id: "halloween",
    label: "Halloween",
    badge: "Noche de Terror",
    emoji: "🎃",
    description: "Naranja calabaza y violeta profundo con brasas flotantes y atmósfera misteriosa.",
    defaultBanner: "¡Feliz Halloween! Atrévete con nuestra selección de terror y suspenso.",
    accentHex: "#f97316",
    accentSecondaryHex: "#9333ea",
    accentRgb: "249, 115, 22",
    particleColors: ["#fb923c", "#f97316", "#c084fc", "#fde047"],
    garlandColors: ["#f97316", "#a855f7", "#eab308", "#ea580c"],
  },
  {
    id: "valentine",
    label: "San Valentín",
    badge: "Especial Romántico",
    emoji: "💖",
    description: "Rosa terciopelo y carmesí cálido con corazones luminosos flotando suavemente.",
    defaultBanner: "Feliz San Valentín · Cine romántico y playlists para compartir.",
    accentHex: "#ec4899",
    accentSecondaryHex: "#fb7185",
    accentRgb: "236, 72, 153",
    particleColors: ["#f472b6", "#fb7185", "#fda4af", "#ffffff"],
    garlandColors: ["#ec4899", "#fb7185", "#f43f5e", "#fbcfe8"],
  },
  {
    id: "day_of_dead",
    label: "Día de Muertos",
    badge: "Tradición Viva",
    emoji: "🌼",
    description: "Cempasúchil naranja, magenta y turquesa con pétalos dorados cayendo en diagonal.",
    defaultBanner: "Día de Muertos · Celebrando nuestras historias, cine y música.",
    accentHex: "#f59e0b",
    accentSecondaryHex: "#ec4899",
    accentRgb: "245, 158, 11",
    particleColors: ["#fbbf24", "#f97316", "#f472b6", "#2dd4bf"],
    garlandColors: ["#f59e0b", "#ec4899", "#14b8a6", "#a855f7"],
  },
  {
    id: "st_patrick",
    label: "San Patricio",
    badge: "Suerte Esmeralda",
    emoji: "🍀",
    description: "Verde esmeralda vibrante y oro celta con destellos y motas brillantes.",
    defaultBanner: "¡Feliz San Patricio! Energía verde esmeralda y grandes clásicos hoy.",
    accentHex: "#10b981",
    accentSecondaryHex: "#fbbf24",
    accentRgb: "16, 185, 129",
    particleColors: ["#34d399", "#10b981", "#fde68a", "#a7f3d0"],
    garlandColors: ["#10b981", "#34d399", "#fbbf24", "#ffffff"],
  },
  {
    id: "carnival",
    label: "Carnaval / Fiesta",
    badge: "Edición Festiva",
    emoji: "🎭",
    description: "Fucsia, turquesa y dorado vibrante con confeti multicolor cayendo con movimiento.",
    defaultBanner: "¡Modo Carnaval! Música, ritmo y entretenimiento sin pausa.",
    accentHex: "#e879f9",
    accentSecondaryHex: "#22d3ee",
    accentRgb: "232, 121, 249",
    particleColors: ["#f472b6", "#22d3ee", "#facc15", "#a78bfa", "#34d399"],
    garlandColors: ["#ec4899", "#06b6d4", "#facc15", "#a855f7"],
  },
  {
    id: "spring",
    label: "Primavera / Pascua",
    badge: "Estación Floral",
    emoji: "🌸",
    description: "Verde menta y rosa cerezo con pétalos suaves cayendo por la pantalla.",
    defaultBanner: "¡Llegó la primavera! Nuevos estrenos y música fresca para ti.",
    accentHex: "#34d399",
    accentSecondaryHex: "#f9a8d4",
    accentRgb: "52, 211, 153",
    particleColors: ["#fbcfe8", "#f9a8d4", "#6ee7b7", "#ffffff"],
    garlandColors: ["#34d399", "#f472b6", "#fde047", "#a7f3d0"],
  },
  {
    id: "summer",
    label: "Verano",
    badge: "Energía Solar",
    emoji: "☀️",
    description: "Turquesa tropical y ámbar solar con motas luminosas cálidas en movimiento.",
    defaultBanner: "Especial de Verano · Películas, series y éxitos para disfrutar.",
    accentHex: "#06b6d4",
    accentSecondaryHex: "#fbbf24",
    accentRgb: "6, 182, 212",
    particleColors: ["#67e8f9", "#fde68a", "#22d3ee", "#ffffff"],
    garlandColors: ["#06b6d4", "#fbbf24", "#38bdf8", "#fef08a"],
  },
  {
    id: "autumn",
    label: "Otoño",
    badge: "Cosecha Cálida",
    emoji: "🍂",
    description: "Ámbar cobrizo y borgoña suave con hojas otoñales cayendo lentamente.",
    defaultBanner: "Tardes de Otoño · Maratones de series y cine acogedor en StreamFlow.",
    accentHex: "#d97706",
    accentSecondaryHex: "#b45309",
    accentRgb: "217, 119, 6",
    particleColors: ["#f59e0b", "#ea580c", "#b45309", "#fcd34d"],
    garlandColors: ["#d97706", "#ea580c", "#fbbf24", "#92400e"],
  },
  {
    id: "cinema_night",
    label: "Noche de Cine",
    badge: "Gala de Premios",
    emoji: "🏆",
    description: "Negro alfombra roja con oro cinematográfico y polvo estelar de gala.",
    defaultBanner: "Especial Noche de Cine · Joyas del séptimo arte en pantalla grande.",
    accentHex: "#eab308",
    accentSecondaryHex: "#f43f5e",
    accentRgb: "234, 179, 8",
    particleColors: ["#fef08a", "#eab308", "#ffffff", "#fda4af"],
    garlandColors: ["#eab308", "#fef08a", "#ef4444", "#ffffff"],
  },
];

export const DEFAULT_SEASONAL_SCHEDULES: SeasonalScheduleRule[] = [
  { id: "sched-new-year", eventId: "new_year", startMonthDay: "12-30", endMonthDay: "01-03", bannerText: "" },
  { id: "sched-valentine", eventId: "valentine", startMonthDay: "02-12", endMonthDay: "02-15", bannerText: "" },
  { id: "sched-st-patrick", eventId: "st_patrick", startMonthDay: "03-16", endMonthDay: "03-18", bannerText: "" },
  { id: "sched-halloween", eventId: "halloween", startMonthDay: "10-25", endMonthDay: "11-01", bannerText: "" },
  { id: "sched-day-dead", eventId: "day_of_dead", startMonthDay: "11-02", endMonthDay: "11-03", bannerText: "" },
  { id: "sched-christmas", eventId: "christmas", startMonthDay: "12-01", endMonthDay: "12-29", bannerText: "" },
];

export const DEFAULT_SEASONAL_CONFIG: SeasonalEventConfig = {
  eventId: "none",
  bannerText: "",
  particlesEnabled: true,
  showGarland: true,
  autoScheduleEnabled: false,
  schedules: [],
};

const VALID_EVENTS = new Set<SeasonalEventId>(SEASONAL_EVENTS.map((e) => e.id));
const MM_DD_REGEX = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

export function isValidSeasonalEventId(value: unknown): value is SeasonalEventId {
  return typeof value === "string" && VALID_EVENTS.has(value as SeasonalEventId);
}

export function getSeasonalEventMeta(id: SeasonalEventId): SeasonalEventMeta {
  return SEASONAL_EVENTS.find((e) => e.id === id) || SEASONAL_EVENTS[0];
}

function sanitizeSchedules(raw: unknown): SeasonalScheduleRule[] {
  if (!Array.isArray(raw)) return [];
  const out: SeasonalScheduleRule[] = [];
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<SeasonalScheduleRule>;
    const evId = obj.eventId as SeasonalEventId | undefined;
    if (!isValidSeasonalEventId(evId) || evId === "none") continue;
    if (typeof obj.startMonthDay !== "string" || !MM_DD_REGEX.test(obj.startMonthDay)) continue;
    if (typeof obj.endMonthDay !== "string" || !MM_DD_REGEX.test(obj.endMonthDay)) continue;
    out.push({
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.slice(0, 48) : `sched-${out.length}`,
      eventId: evId,
      startMonthDay: obj.startMonthDay,
      endMonthDay: obj.endMonthDay,
      bannerText: typeof obj.bannerText === "string" ? obj.bannerText.trim().slice(0, 160) : "",
    });
  }
  return out;
}

export function isMonthDayInRange(today: string, start: string, end: string): boolean {
  if (!MM_DD_REGEX.test(today) || !MM_DD_REGEX.test(start) || !MM_DD_REGEX.test(end)) {
    return false;
  }
  if (start <= end) {
    return today >= start && today <= end;
  }
  // Wrap across New Year (e.g. "12-30" to "01-03")
  return today >= start || today <= end;
}

export function getTodayMonthDay(date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${m}-${d}`;
}

export function resolveEffectiveSeason(config: SeasonalEventConfig): {
  effectiveEventId: SeasonalEventId;
  effectiveBanner: string;
  isScheduledMatch: boolean;
} {
  // Manual override always wins if admin picked a specific celebration
  if (config.eventId !== "none") {
    return {
      effectiveEventId: config.eventId,
      effectiveBanner: config.bannerText || getSeasonalEventMeta(config.eventId).defaultBanner,
      isScheduledMatch: false,
    };
  }

  // Otherwise check automatic date schedule if enabled
  if (config.autoScheduleEnabled && Array.isArray(config.schedules) && config.schedules.length > 0) {
    const today = getTodayMonthDay();
    const matched = config.schedules.find((rule) =>
      isMonthDayInRange(today, rule.startMonthDay, rule.endMonthDay)
    );
    if (matched) {
      return {
        effectiveEventId: matched.eventId,
        effectiveBanner: matched.bannerText || getSeasonalEventMeta(matched.eventId).defaultBanner,
        isScheduledMatch: true,
      };
    }
  }

  return {
    effectiveEventId: "none",
    effectiveBanner: "",
    isScheduledMatch: false,
  };
}

function sanitizeConfig(raw: any): SeasonalEventConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_SEASONAL_CONFIG;
  return {
    eventId: isValidSeasonalEventId(raw.eventId) ? raw.eventId : "none",
    bannerText: typeof raw.bannerText === "string" ? raw.bannerText.trim().slice(0, 160) : "",
    particlesEnabled: raw.particlesEnabled !== false,
    showGarland: raw.showGarland !== false,
    autoScheduleEnabled: raw.autoScheduleEnabled === true,
    schedules: sanitizeSchedules(raw.schedules),
    updatedBy: typeof raw.updatedBy === "string" ? raw.updatedBy : undefined,
    updatedAt: raw.updatedAt,
  };
}

export function getStoredSeasonalConfig(): SeasonalEventConfig {
  if (typeof window === "undefined") return DEFAULT_SEASONAL_CONFIG;
  try {
    const raw = localStorage.getItem(SEASONAL_STORAGE_KEY);
    if (!raw) return DEFAULT_SEASONAL_CONFIG;
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_SEASONAL_CONFIG;
  }
}

function writeStoredSeasonalConfig(config: SeasonalEventConfig) {
  if (typeof window === "undefined") return;
  try {
    const { effectiveEventId } = resolveEffectiveSeason(config);
    localStorage.setItem(
      SEASONAL_STORAGE_KEY,
      JSON.stringify({
        eventId: config.eventId,
        effectiveEventId,
        bannerText: config.bannerText || "",
        particlesEnabled: config.particlesEnabled,
        showGarland: config.showGarland,
        autoScheduleEnabled: Boolean(config.autoScheduleEnabled),
        schedules: config.schedules || [],
      })
    );
  } catch {
    // ignore storage failures
  }
}

export function applySeasonalToDom(config: SeasonalEventConfig) {
  if (typeof document === "undefined") return;
  const { effectiveEventId } = resolveEffectiveSeason(config);
  const root = document.documentElement;
  if (effectiveEventId === "none") {
    root.removeAttribute("data-season");
  } else {
    root.dataset.season = effectiveEventId;
  }
  window.dispatchEvent(
    new CustomEvent<SeasonalEventConfig>("auracine_season_changed", { detail: config })
  );
  window.dispatchEvent(new CustomEvent("auracine_theme_changed"));
}

let currentConfig: SeasonalEventConfig = getStoredSeasonalConfig();
let listenerActive = false;
let unsubscribeDoc: (() => void) | null = null;
const subscribers = new Set<(config: SeasonalEventConfig) => void>();

function emit(next: SeasonalEventConfig) {
  currentConfig = next;
  writeStoredSeasonalConfig(next);
  applySeasonalToDom(next);
  subscribers.forEach((cb) => cb(next));
}

export function startSeasonalSync() {
  if (listenerActive || typeof window === "undefined") return;
  listenerActive = true;
  applySeasonalToDom(currentConfig);

  try {
    const ref = doc(db, "app_settings", SEASONAL_SETTINGS_DOC);
    unsubscribeDoc = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          emit(DEFAULT_SEASONAL_CONFIG);
          return;
        }
        emit(sanitizeConfig(snap.data()));
      },
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("permission-denied") && !msg.includes("Missing or insufficient")) {
          handleFirestoreError(err, OperationType.GET, `app_settings/${SEASONAL_SETTINGS_DOC}`);
        }
      }
    );
  } catch {
    listenerActive = false;
  }
}

export function stopSeasonalSync() {
  if (unsubscribeDoc) {
    unsubscribeDoc();
    unsubscribeDoc = null;
  }
  listenerActive = false;
}

export function getSeasonalConfigSnapshot(): SeasonalEventConfig {
  return currentConfig;
}

export async function saveSeasonalEventConfig(input: {
  eventId: SeasonalEventId;
  bannerText?: string;
  particlesEnabled: boolean;
  showGarland: boolean;
  autoScheduleEnabled?: boolean;
  schedules?: SeasonalScheduleRule[];
}): Promise<SeasonalEventConfig> {
  const safeId: SeasonalEventId = isValidSeasonalEventId(input.eventId) ? input.eventId : "none";
  const safeBanner = (input.bannerText || "").trim().slice(0, 160);
  const safeSchedules = sanitizeSchedules(input.schedules ?? currentConfig.schedules ?? []);
  const autoScheduleEnabled = Boolean(input.autoScheduleEnabled ?? currentConfig.autoScheduleEnabled);
  const updatedBy = (auth.currentUser?.email || "admin").trim().slice(0, 150);

  const payload = {
    eventId: safeId,
    bannerText: safeBanner,
    particlesEnabled: Boolean(input.particlesEnabled),
    showGarland: Boolean(input.showGarland),
    autoScheduleEnabled,
    schedules: safeSchedules,
    updatedBy,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "app_settings", SEASONAL_SETTINGS_DOC), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `app_settings/${SEASONAL_SETTINGS_DOC}`);
    throw err;
  }

  const nextLocal: SeasonalEventConfig = {
    eventId: safeId,
    bannerText: safeBanner,
    particlesEnabled: Boolean(input.particlesEnabled),
    showGarland: Boolean(input.showGarland),
    autoScheduleEnabled,
    schedules: safeSchedules,
    updatedBy,
  };
  emit(nextLocal);
  return nextLocal;
}

export function useSeasonalEvent() {
  const [config, setConfig] = useState<SeasonalEventConfig>(() => currentConfig);

  useEffect(() => {
    startSeasonalSync();
    const handler = (next: SeasonalEventConfig) => setConfig(next);
    subscribers.add(handler);
    setConfig(currentConfig);
    return () => {
      subscribers.delete(handler);
    };
  }, []);

  const resolved = resolveEffectiveSeason(config);

  return {
    config,
    effectiveEventId: resolved.effectiveEventId,
    effectiveBanner: resolved.effectiveBanner,
    isScheduledMatch: resolved.isScheduledMatch,
    meta: getSeasonalEventMeta(resolved.effectiveEventId),
    isActive: resolved.effectiveEventId !== "none",
  };
}
