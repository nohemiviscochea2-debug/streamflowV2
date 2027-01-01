import React, { useEffect, useState } from "react";
import {
  Check,
  Sparkles,
  Power,
  Snowflake,
  Lightbulb,
  Save,
  Eye,
  CalendarClock,
  Plus,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_SEASONAL_SCHEDULES,
  SEASONAL_EVENTS,
  getSeasonalEventMeta,
  getTodayMonthDay,
  saveSeasonalEventConfig,
  useSeasonalEvent,
} from "@/src/lib/seasonal";
import { SeasonalEventId, SeasonalScheduleRule } from "@/src/types";
import { cn } from "@/src/lib/utils";
import BrandLogo from "@/src/components/BrandLogo";
import { SeasonalEventIcon, SeasonalHeaderTrim } from "@/src/components/SeasonalOverlay";
import { getFirestoreErrorMessage } from "@/src/lib/firebase";

interface AdminSeasonalTabProps {
  showToast: (text: string, type: "success" | "error") => void;
}

export default function AdminSeasonalTab({ showToast }: AdminSeasonalTabProps) {
  const {
    config: liveConfig,
    effectiveEventId,
    isScheduledMatch,
  } = useSeasonalEvent();

  const [selectedId, setSelectedId] = useState<SeasonalEventId>(liveConfig.eventId);
  const [bannerText, setBannerText] = useState<string>(liveConfig.bannerText || "");
  const [particlesEnabled, setParticlesEnabled] = useState<boolean>(liveConfig.particlesEnabled);
  const [showGarland, setShowGarland] = useState<boolean>(liveConfig.showGarland);
  const [autoScheduleEnabled, setAutoScheduleEnabled] = useState<boolean>(
    Boolean(liveConfig.autoScheduleEnabled)
  );
  const [schedules, setSchedules] = useState<SeasonalScheduleRule[]>(
    Array.isArray(liveConfig.schedules) ? liveConfig.schedules : []
  );
  const [isSaving, setIsSaving] = useState(false);

  // Draft new rule inputs
  const [newRuleEventId, setNewRuleEventId] =
    useState<Exclude<SeasonalEventId, "none">>("christmas");
  const [newRuleStart, setNewRuleStart] = useState("12-01");
  const [newRuleEnd, setNewRuleEnd] = useState("12-26");
  const [newRuleBanner, setNewRuleBanner] = useState("");

  useEffect(() => {
    setSelectedId(liveConfig.eventId);
    setBannerText(liveConfig.bannerText || "");
    setParticlesEnabled(liveConfig.particlesEnabled);
    setShowGarland(liveConfig.showGarland);
    setAutoScheduleEnabled(Boolean(liveConfig.autoScheduleEnabled));
    setSchedules(Array.isArray(liveConfig.schedules) ? liveConfig.schedules : []);
  }, [
    liveConfig.eventId,
    liveConfig.bannerText,
    liveConfig.particlesEnabled,
    liveConfig.showGarland,
    liveConfig.autoScheduleEnabled,
    liveConfig.schedules,
  ]);

  const selectedMeta = getSeasonalEventMeta(selectedId);
  const effectiveMeta = getSeasonalEventMeta(effectiveEventId);
  const todayMd = getTodayMonthDay();

  const handleSelectEvent = (id: SeasonalEventId) => {
    setSelectedId(id);
    const meta = getSeasonalEventMeta(id);
    if (id === "none") {
      setBannerText("");
    } else if (
      !bannerText.trim() ||
      SEASONAL_EVENTS.some((e) => e.defaultBanner === bannerText.trim())
    ) {
      setBannerText(meta.defaultBanner);
    }
  };

  const handleAddRule = () => {
    const mmdd = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
    if (!mmdd.test(newRuleStart.trim()) || !mmdd.test(newRuleEnd.trim())) {
      showToast("Usa formato MM-DD válido (ejemplo: 12-01 a 12-26).", "error");
      return;
    }
    if (schedules.length >= 16) {
      showToast("Máximo 16 reglas programadas.", "error");
      return;
    }
    const rule: SeasonalScheduleRule = {
      id: `rule_${Date.now().toString(36)}`,
      eventId: newRuleEventId,
      startMonthDay: newRuleStart.trim(),
      endMonthDay: newRuleEnd.trim(),
      ...(newRuleBanner.trim() ? { bannerText: newRuleBanner.trim().slice(0, 160) } : {}),
    };
    setSchedules((prev) => [...prev, rule]);
    setNewRuleBanner("");
  };

  const handleRemoveRule = (id: string) => {
    setSchedules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleLoadPresetCalendar = () => {
    setSchedules(DEFAULT_SEASONAL_SCHEDULES);
    setAutoScheduleEnabled(true);
    showToast("Calendario sugerido cargado. Pulsa Guardar para aplicarlo.", "success");
  };

  const handleSave = async (overrideId?: SeasonalEventId) => {
    const targetId = overrideId ?? selectedId;
    const targetMeta = getSeasonalEventMeta(targetId);
    try {
      setIsSaving(true);
      await saveSeasonalEventConfig({
        eventId: targetId,
        bannerText: targetId === "none" ? "" : bannerText.trim(),
        particlesEnabled,
        showGarland,
        autoScheduleEnabled,
        schedules,
      });
      setSelectedId(targetId);
      if (targetId === "none") {
        setBannerText("");
        showToast(
          autoScheduleEnabled
            ? "Modo manual desactivado. La app usará el calendario automático."
            : "Celebración desactivada. Volviste al diseño clásico.",
          "success"
        );
      } else {
        showToast(
          `Celebración "${targetMeta.label}" guardada para Web, móvil, TV y APK.`,
          "success"
        );
      }
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live Status Header */}
      <div className="bg-[#0a0a0c] border border-white/12 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xl">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `rgba(${effectiveMeta.accentRgb}, 0.2)`,
                borderColor: `rgba(${effectiveMeta.accentRgb}, 0.48)`,
                color: effectiveMeta.accentHex,
              }}
            >
              <SeasonalEventIcon eventId={effectiveEventId} className="w-4 h-4" />
            </span>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Celebraciones y Calendario Automático
            </h2>
            <span
              className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border"
              style={{
                backgroundColor: `rgba(${effectiveMeta.accentRgb}, 0.16)`,
                borderColor: `rgba(${effectiveMeta.accentRgb}, 0.45)`,
                color: effectiveMeta.accentHex,
              }}
            >
              {effectiveEventId === "none"
                ? "Estilo clásico"
                : `${isScheduledMatch ? "Automático" : "Manual"}: ${effectiveMeta.label}`}
            </span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
            Activa cualquiera de las 12 celebraciones al instante o activa el calendario automático (hoy es{" "}
            <span className="font-mono text-zinc-200">{todayMd}</span>) para que toda la plataforma cambie colores, partículas y adornos sola.
          </p>
        </div>

        {liveConfig.eventId !== "none" && (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave("none")}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-red-950/50 border border-white/15 hover:border-red-500/40 text-zinc-200 hover:text-red-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Power className="w-3.5 h-3.5" />
            <span>Quitar manual</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 12 Event Selector Grid */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {SEASONAL_EVENTS.map((ev) => {
            const isSelected = selectedId === ev.id;
            const isLive = effectiveEventId === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => handleSelectEvent(ev.id)}
                className={cn(
                  "group relative text-left p-4 rounded-2xl border transition-all cursor-pointer overflow-hidden",
                  isSelected
                    ? "bg-[#121216] border-white/40 shadow-xl"
                    : "bg-[#0a0a0c] border-white/10 hover:border-white/25 hover:bg-[#101014]"
                )}
                style={
                  isSelected
                    ? {
                        borderColor: ev.accentHex,
                        boxShadow: `0 0 24px rgba(${ev.accentRgb}, 0.24)`,
                      }
                    : undefined
                }
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-25 transition-opacity group-hover:opacity-40"
                  style={{
                    background: `radial-gradient(circle, ${ev.accentHex}, ${ev.accentSecondaryHex}, transparent 70%)`,
                  }}
                />

                <div className="relative flex items-start justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `rgba(${ev.accentRgb}, 0.16)`,
                        borderColor: `rgba(${ev.accentRgb}, 0.4)`,
                        color: ev.accentHex,
                      }}
                    >
                      <SeasonalEventIcon eventId={ev.id} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-black text-white truncate">{ev.label}</p>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        {ev.badge}
                      </p>
                    </div>
                  </div>
                  {isLive ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                      En vivo
                    </span>
                  ) : isSelected ? (
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                      style={{ backgroundColor: ev.accentHex }}
                    >
                      <Check className="w-3 h-3 text-black" />
                    </span>
                  ) : null}
                </div>

                <p className="relative text-[11px] text-zinc-400 leading-relaxed line-clamp-2 mb-3">
                  {ev.description}
                </p>

                <div className="relative flex items-center gap-1.5">
                  <span
                    className="w-4 h-4 rounded-full border border-white/25"
                    style={{ backgroundColor: ev.accentHex }}
                  />
                  <span
                    className="w-4 h-4 rounded-full border border-white/25"
                    style={{ backgroundColor: ev.accentSecondaryHex }}
                  />
                  {ev.garlandColors.slice(2, 4).map((c, idx) => (
                    <span
                      key={idx}
                      className="w-3 h-3 rounded-full border border-white/20"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Preview & Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#0a0a0c] border border-white/12 rounded-3xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3.5">
              <Eye className="w-4 h-4 accent-solid-text" />
              <h3 className="text-sm font-black text-white">Vista Previa y Opciones</h3>
            </div>

            <div
              className="relative rounded-2xl border border-white/12 bg-black overflow-hidden p-4 pt-5 space-y-3"
              style={{
                backgroundImage:
                  selectedId === "none"
                    ? "none"
                    : `radial-gradient(ellipse at top, rgba(${selectedMeta.accentRgb}, 0.24), transparent 70%)`,
              }}
            >
              <div className="relative flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <BrandLogo size="xs" previewSeason={selectedId} />
                  <span className="text-sm font-black text-white">StreamFlow</span>
                </div>
                <span
                  className="px-2.5 py-1 rounded-lg text-[10px] font-black text-white shadow-lg"
                  style={{
                    backgroundColor: selectedMeta.accentHex,
                    boxShadow: `0 4px 14px rgba(${selectedMeta.accentRgb}, 0.45)`,
                  }}
                >
                  Ver ahora
                </span>
                {showGarland && selectedId !== "none" && (
                  <SeasonalHeaderTrim previewEventId={selectedId} />
                )}
              </div>

              {selectedId !== "none" && (bannerText.trim() || selectedMeta.defaultBanner) ? (
                <div
                  className="mt-4 px-3 py-2.5 rounded-xl border text-[11px] font-semibold text-white/95 flex items-center gap-2.5"
                  style={{
                    background: `linear-gradient(115deg, rgba(${selectedMeta.accentRgb}, 0.22), rgba(10,10,14,0.88))`,
                    borderColor: `rgba(${selectedMeta.accentRgb}, 0.48)`,
                    boxShadow: `0 6px 20px rgba(${selectedMeta.accentRgb}, 0.2)`,
                  }}
                >
                  <span
                    className="w-6 h-6 rounded-lg border flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `rgba(${selectedMeta.accentRgb}, 0.22)`,
                      borderColor: `rgba(${selectedMeta.accentRgb}, 0.5)`,
                      color: selectedMeta.accentHex,
                    }}
                  >
                    <SeasonalEventIcon eventId={selectedId} className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">
                    {bannerText.trim() || selectedMeta.defaultBanner}
                  </span>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500 text-center py-1">
                  Diseño clásico negro puro (o regido por calendario automático).
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="seasonal-banner-input"
                  className="text-xs font-bold uppercase tracking-wider text-zinc-400"
                >
                  Mensaje manual (opcional)
                </label>
                {selectedId !== "none" && (
                  <button
                    type="button"
                    onClick={() => setBannerText(selectedMeta.defaultBanner)}
                    className="text-[10px] font-bold accent-text hover:underline cursor-pointer"
                  >
                    Usar sugerido
                  </button>
                )}
              </div>
              <input
                id="seasonal-banner-input"
                type="text"
                maxLength={160}
                disabled={selectedId === "none"}
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
                placeholder={
                  selectedId === "none"
                    ? "Selecciona una celebración..."
                    : selectedMeta.defaultBanner
                }
                className="w-full bg-black border border-white/15 focus:border-white/40 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-600 outline-none disabled:opacity-45"
              />
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setParticlesEnabled((v) => !v)}
                className={cn(
                  "w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors cursor-pointer",
                  particlesEnabled ? "bg-white/6 border-white/25" : "bg-black border-white/10"
                )}
              >
                <div className="flex items-center gap-2.5 text-left">
                  <Snowflake className="w-4 h-4 accent-solid-text shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">Partículas animadas</p>
                    <p className="text-[10px] text-zinc-400">
                      Nieve, confeti, fuegos artificiales, hojas, corazones o pétalos.
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center",
                    particlesEnabled ? "accent-bg justify-end" : "bg-zinc-800 justify-start"
                  )}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowGarland((v) => !v)}
                className={cn(
                  "w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors cursor-pointer",
                  showGarland ? "bg-white/6 border-white/25" : "bg-black border-white/10"
                )}
              >
                <div className="flex items-center gap-2.5 text-left">
                  <Lightbulb className="w-4 h-4 accent-solid-text shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">Adorno luminoso superior</p>
                    <p className="text-[10px] text-zinc-400">
                      Guirnalda de luces o borde brillante en el menú.
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center",
                    showGarland ? "accent-bg justify-end" : "bg-zinc-800 justify-start"
                  )}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow" />
                </span>
              </button>
            </div>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="w-full accent-btn py-3.5 px-5 rounded-2xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.98]"
            >
              {isSaving ? (
                <Sparkles className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {isSaving
                  ? "Guardando..."
                  : selectedId === "none"
                  ? "Guardar (sin evento manual)"
                  : `Guardar y activar ${selectedMeta.label}`}
              </span>
            </button>
          </div>

          {/* Auto-Schedule Calendar Card */}
          <div className="bg-[#0a0a0c] border border-white/12 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 accent-solid-text" />
                <h3 className="text-sm font-black text-white">Programación Automática</h3>
              </div>
              <button
                type="button"
                onClick={handleLoadPresetCalendar}
                className="text-[11px] font-bold accent-solid-text hover:underline cursor-pointer"
              >
                Cargar calendario
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoScheduleEnabled((v) => !v)}
              className={cn(
                "w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors cursor-pointer",
                autoScheduleEnabled ? "bg-white/6 border-white/25" : "bg-black border-white/10"
              )}
            >
              <div className="text-left">
                <p className="text-xs font-bold text-white">Activar fechas automáticas</p>
                <p className="text-[10px] text-zinc-400">
                  Cuando el modo manual esté en Normal, se activará la regla que coincida con hoy.
                </p>
              </div>
              <span
                className={cn(
                  "w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center",
                  autoScheduleEnabled ? "accent-bg justify-end" : "bg-zinc-800 justify-start"
                )}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow" />
              </span>
            </button>

            {/* Existing rules */}
            <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
              {schedules.length === 0 ? (
                <p className="text-[11px] text-zinc-500 text-center py-3">
                  Sin fechas programadas aún.
                </p>
              ) : (
                schedules.map((rule) => {
                  const meta = getSeasonalEventMeta(rule.eventId);
                  return (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black border border-white/10"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {meta.emoji} {meta.label}
                        </p>
                        <p className="text-[10px] font-mono text-zinc-400">
                          {rule.startMonthDay} → {rule.endMonthDay}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveRule(rule.id)}
                        className="w-8 h-8 rounded-lg bg-white/5 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Eliminar regla"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Add new rule */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={newRuleEventId}
                  onChange={(e) =>
                    setNewRuleEventId(e.target.value as Exclude<SeasonalEventId, "none">)
                  }
                  className="sm:col-span-3 h-9 px-2.5 rounded-lg bg-black border border-white/15 text-xs text-white outline-none"
                >
                  {SEASONAL_EVENTS.filter((e) => e.id !== "none").map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.emoji} {ev.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newRuleStart}
                  onChange={(e) => setNewRuleStart(e.target.value)}
                  placeholder="MM-DD inicio"
                  className="h-9 px-2.5 rounded-lg bg-black border border-white/15 text-xs font-mono text-white outline-none"
                />
                <input
                  type="text"
                  value={newRuleEnd}
                  onChange={(e) => setNewRuleEnd(e.target.value)}
                  placeholder="MM-DD fin"
                  className="h-9 px-2.5 rounded-lg bg-black border border-white/15 text-xs font-mono text-white outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddRule}
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/16 text-xs font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir
                </button>
              </div>
              <input
                type="text"
                value={newRuleBanner}
                onChange={(e) => setNewRuleBanner(e.target.value)}
                placeholder="Mensaje opcional para estas fechas..."
                className="w-full h-9 px-2.5 rounded-lg bg-black border border-white/15 text-xs text-white outline-none"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
