import React, { useState } from "react";
import { MousePointer2, Sparkles, Volume2, VolumeX, Keyboard, RefreshCw } from "lucide-react";
import {
  CURSOR_THEMES,
  CursorCategory,
  useCustomCursorPref,
} from "@/src/lib/cursorPref";
import {
  KEYBOARD_SOUND_OPTIONS,
  playCursorClickSound,
  playMechanicalKeySound,
  useSfxPrefs,
} from "@/src/lib/sfxEngine";
import {
  APP_VERSION,
  applyAppUpdateNow,
  checkForAppUpdate,
} from "@/src/lib/appVersion";
import { CursorThemeSvg } from "@/src/components/CursorArtwork";
import { cn } from "@/src/lib/utils";

const CATEGORY_TABS: { id: "all" | CursorCategory; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "ninos", label: "Niños" },
  { id: "ninas", label: "Niñas" },
  { id: "gamer", label: "Gamer" },
  { id: "clasico", label: "Clásico" },
];

export default function CursorSettingsCard() {
  const { settings, updateSettings, themeMeta } = useCustomCursorPref();
  const { prefs: sfx, update: updateSfx } = useSfxPrefs();
  const [cat, setCat] = useState<"all" | CursorCategory>("all");
  const [testText, setTestText] = useState("");
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const visibleThemes =
    cat === "all" ? CURSOR_THEMES : CURSOR_THEMES.filter((t) => t.category === cat);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    const info = await checkForAppUpdate();
    setCheckingUpdate(false);
    if (info) {
      setUpdateMsg(`Nueva versión ${info.version} lista. Pulsa Actualizar ahora.`);
    } else {
      setUpdateMsg(`Tienes la versión ${APP_VERSION} al día. Si ves algo antiguo, puedes limpiar caché.`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Main Cursor Control Panel */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 bg-black"
              style={{
                borderColor: `${themeMeta.primaryColor}88`,
                boxShadow: `0 0 18px ${themeMeta.primaryColor}40`,
              }}
            >
              <CursorThemeSvg themeId={themeMeta.id} className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm sm:text-base font-black text-white flex items-center gap-2 flex-wrap">
                <span>Cursores temáticos y efectos</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-zinc-200">
                  {themeMeta.label}
                </span>
              </h4>
              <p className="text-xs text-zinc-400">
                Funciona en PC, teléfono y APK con animaciones al hacer clic/tocar, estelas y sonido. Se oculta automáticamente al ver videos.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => updateSettings({ enabled: !settings.enabled })}
            aria-pressed={settings.enabled}
            className={cn(
              "px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 min-h-[42px]",
              settings.enabled
                ? "accent-bg accent-fg"
                : "bg-white/10 hover:bg-white/18 border border-white/15 text-white"
            )}
          >
            {settings.enabled ? "Activado" : "Activar cursor"}
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCat(tab.id)}
              className={cn(
                "px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border transition-colors",
                cat === tab.id
                  ? "bg-white text-black border-white"
                  : "bg-black/60 text-zinc-300 border-white/12 hover:bg-white/10"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 16 Themed Cursor Gallery */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {visibleThemes.map((t) => {
            const selected = settings.themeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  updateSettings({ enabled: true, themeId: t.id });
                  playCursorClickSound(t.sound, true);
                }}
                className={cn(
                  "group relative p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col items-center text-center gap-2",
                  selected
                    ? "bg-[#15151c] border-white/60 shadow-lg"
                    : "bg-black border-white/10 hover:border-white/30 hover:bg-[#111116]"
                )}
                style={
                  selected
                    ? {
                        borderColor: t.primaryColor,
                        boxShadow: `0 0 20px ${t.primaryColor}38`,
                      }
                    : undefined
                }
              >
                <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <CursorThemeSvg themeId={t.id} className="w-9 h-9" />
                </div>
                <div className="min-w-0 w-full">
                  <p className="text-xs font-black text-white truncate">{t.label}</p>
                  <p className="text-[10px] text-zinc-400 truncate">{t.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Quick toggles: Trails, Click Bursts, Sound, Size */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => updateSettings({ clickBurstEnabled: !settings.clickBurstEnabled })}
            className={cn(
              "p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer",
              settings.clickBurstEnabled
                ? "bg-white/10 border-white/35 text-white"
                : "bg-black border-white/10 text-zinc-400"
            )}
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5" /> Explosión clic
            </span>
            <span>{settings.clickBurstEnabled ? "Sí" : "No"}</span>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ trailEnabled: !settings.trailEnabled })}
            className={cn(
              "p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer",
              settings.trailEnabled
                ? "bg-white/10 border-white/35 text-white"
                : "bg-black border-white/10 text-zinc-400"
            )}
          >
            <span className="flex items-center gap-2">
              <MousePointer2 className="w-3.5 h-3.5" /> Estela móvil
            </span>
            <span>{settings.trailEnabled ? "Sí" : "No"}</span>
          </button>

          <button
            type="button"
            onClick={() => updateSfx({ cursorSoundEnabled: !sfx.cursorSoundEnabled })}
            className={cn(
              "p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer",
              sfx.cursorSoundEnabled
                ? "bg-white/10 border-white/35 text-white"
                : "bg-black border-white/10 text-zinc-400"
            )}
          >
            <span className="flex items-center gap-2">
              {sfx.cursorSoundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              Sonido clic
            </span>
            <span>{sfx.cursorSoundEnabled ? "Sí" : "No"}</span>
          </button>

          <div className="p-2 rounded-xl border border-white/12 bg-black flex items-center justify-between gap-1">
            {(["sm", "md", "lg"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => updateSettings({ size: sz })}
                className={cn(
                  "flex-1 py-1.5 rounded-lg text-[11px] font-black cursor-pointer",
                  settings.size === sz
                    ? "accent-bg accent-fg"
                    : "text-zinc-400 hover:text-white"
                )}
              >
                {sz === "sm" ? "Pequeño" : sz === "md" ? "Medio" : "Grande"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mechanical Keyboard Sound & Chat Typing FX */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-black text-white">
                Teclado mecánico y efectos al escribir
              </h4>
              <p className="text-xs text-zinc-400">
                Suena y anima con destellos cada tecla que pulses en el chat, publicaciones y reseñas.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {KEYBOARD_SOUND_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                updateSfx({ keyboardSoundPack: opt.id });
                if (opt.id !== "off") playMechanicalKeySound(opt.id, true);
              }}
              className={cn(
                "p-2.5 rounded-xl border text-left cursor-pointer transition-colors",
                sfx.keyboardSoundPack === opt.id
                  ? "bg-white text-black border-white"
                  : "bg-black border-white/12 text-zinc-200 hover:bg-white/10"
              )}
            >
              <p className="text-xs font-black truncate">{opt.label}</p>
              <p
                className={cn(
                  "text-[10px] truncate",
                  sfx.keyboardSoundPack === opt.id ? "text-zinc-700" : "text-zinc-500"
                )}
              >
                {opt.description}
              </p>
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-[11px] font-bold text-zinc-400 shrink-0">
            Volumen ({Math.round(sfx.volume * 100)}%)
          </label>
          <input
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={sfx.volume}
            onChange={(e) => updateSfx({ volume: Number(e.target.value) })}
            className="flex-1 accent-red-500 cursor-pointer"
          />
          <input
            type="text"
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter") {
                playMechanicalKeySound(undefined, e.key === " " || e.key === "Enter");
              }
            }}
            placeholder="Prueba escribir aquí..."
            className="sm:w-56 h-10 px-3 rounded-xl bg-black border border-white/15 focus:border-white/50 text-xs text-white outline-none"
          />
        </div>
      </div>

      {/* App Version & Update Card (Fixes stale PWA/APK caches!) */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h4 className="text-sm font-black text-white">
            Actualizaciones y caché · Versión {APP_VERSION}
          </h4>
          <p className="text-xs text-zinc-400">
            {updateMsg ||
              "Si la aplicación no se actualiza sola, pulsa Buscar o Forzar recarga limpia."}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
          >
            {checkingUpdate ? "Buscando..." : "Buscar"}
          </button>
          <button
            type="button"
            onClick={() => void applyAppUpdateNow()}
            className="px-3.5 py-2.5 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar ahora</span>
          </button>
        </div>
      </div>
    </div>
  );
}
