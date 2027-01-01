import { useCallback, useEffect, useState } from "react";

export type KeyboardSoundPack = "off" | "cherry_blue" | "thocky" | "tactile" | "typewriter";
export type CursorSoundType =
  | "soft_pop"
  | "web_zip"
  | "bubble_pop"
  | "kitty_chime"
  | "sparkle_ping"
  | "zap"
  | "flame_whoosh"
  | "arcade_blip"
  | "music_note";

export interface SfxPrefs {
  cursorSoundEnabled: boolean;
  keyboardSoundPack: KeyboardSoundPack;
  volume: number; // 0..1
}

export const KEYBOARD_SOUND_OPTIONS: {
  id: KeyboardSoundPack;
  label: string;
  description: string;
}[] = [
  { id: "off", label: "Silencio", description: "Sin sonido al escribir" },
  { id: "cherry_blue", label: "Clicky Azul", description: "Mecánico crujiente clásico" },
  { id: "thocky", label: "Thocky Pro", description: "Grave, suave y satisfactorio" },
  { id: "tactile", label: "Táctil Brown", description: "Equilibrado y discreto" },
  { id: "typewriter", label: "Máquina", description: "Toque metálico vintage" },
];

const SFX_STORAGE_KEY = "auracine_sfx_prefs_v1";
const SFX_EVENT = "auracine_sfx_prefs_changed";

const DEFAULT_SFX_PREFS: SfxPrefs = {
  cursorSoundEnabled: true,
  keyboardSoundPack: "thocky",
  volume: 0.45,
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function getStoredSfxPrefs(): SfxPrefs {
  if (typeof window === "undefined") return DEFAULT_SFX_PREFS;
  try {
    const raw = window.localStorage.getItem(SFX_STORAGE_KEY);
    if (!raw) return DEFAULT_SFX_PREFS;
    const parsed = JSON.parse(raw) as Partial<SfxPrefs>;
    const validPack: KeyboardSoundPack =
      parsed.keyboardSoundPack &&
      ["off", "cherry_blue", "thocky", "tactile", "typewriter"].includes(parsed.keyboardSoundPack)
        ? parsed.keyboardSoundPack
        : DEFAULT_SFX_PREFS.keyboardSoundPack;
    return {
      cursorSoundEnabled:
        typeof parsed.cursorSoundEnabled === "boolean"
          ? parsed.cursorSoundEnabled
          : DEFAULT_SFX_PREFS.cursorSoundEnabled,
      keyboardSoundPack: validPack,
      volume:
        typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0.05, parsed.volume))
          : DEFAULT_SFX_PREFS.volume,
    };
  } catch {
    return DEFAULT_SFX_PREFS;
  }
}

export function saveSfxPrefs(next: Partial<SfxPrefs>): SfxPrefs {
  const merged = { ...getStoredSfxPrefs(), ...next };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SFX_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage failure
    }
    window.dispatchEvent(new CustomEvent<SfxPrefs>(SFX_EVENT, { detail: merged }));
  }
  return merged;
}

export function useSfxPrefs() {
  const [prefs, setPrefs] = useState<SfxPrefs>(() => getStoredSfxPrefs());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<SfxPrefs>).detail;
      setPrefs(detail || getStoredSfxPrefs());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === SFX_STORAGE_KEY) {
        setPrefs(getStoredSfxPrefs());
      }
    };
    window.addEventListener(SFX_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SFX_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = useCallback((patch: Partial<SfxPrefs>) => {
    setPrefs(saveSfxPrefs(patch));
  }, []);

  return { prefs, update };
}

function playNoiseBurst(
  ctx: AudioContext,
  now: number,
  duration: number,
  filterFreq: number,
  q: number,
  gainPeak: number,
  filterType: BiquadFilterType = "bandpass"
) {
  const sampleCount = Math.max(128, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now);
  src.stop(now + duration + 0.01);
}

let lastKeySoundAt = 0;

/**
 * Plays a realistic synthesized mechanical keyboard sound effect on keystroke.
 */
export function playMechanicalKeySound(
  packOverride?: KeyboardSoundPack,
  isSpaceOrEnter = false
): void {
  const prefs = getStoredSfxPrefs();
  const pack = packOverride ?? prefs.keyboardSoundPack;
  if (pack === "off") return;

  const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (nowMs - lastKeySoundAt < 28) return;
  lastKeySoundAt = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const vol = prefs.volume * (isSpaceOrEnter ? 1.15 : 1);
  const pitchJitter = 0.92 + Math.random() * 0.16;

  try {
    if (pack === "cherry_blue") {
      // Crisp high click + bottom-out snap
      playNoiseBurst(ctx, now, 0.022, (isSpaceOrEnter ? 2200 : 3400) * pitchJitter, 2.2, 0.18 * vol);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime((isSpaceOrEnter ? 540 : 880) * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.028);
      g.gain.setValueAtTime(0.11 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    } else if (pack === "thocky") {
      // Deep warm PBT keycap thud
      const base = isSpaceOrEnter ? 135 : 185;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(base * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.055);
      g.gain.setValueAtTime(0.24 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.065);
      playNoiseBurst(ctx, now, 0.028, (isSpaceOrEnter ? 650 : 980) * pitchJitter, 1.4, 0.11 * vol);
    } else if (pack === "tactile") {
      // Balanced soft brown switch bump
      playNoiseBurst(ctx, now, 0.018, (isSpaceOrEnter ? 1100 : 1750) * pitchJitter, 1.6, 0.1 * vol);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime((isSpaceOrEnter ? 240 : 340) * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.03);
      g.gain.setValueAtTime(0.09 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (pack === "typewriter") {
      // Metallic vintage clack
      playNoiseBurst(ctx, now, 0.035, (isSpaceOrEnter ? 1800 : 4200) * pitchJitter, 3.0, 0.2 * vol);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime((isSpaceOrEnter ? 980 : 1640) * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.022);
      g.gain.setValueAtTime(0.04 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.032);
    }
  } catch {
    // ignore audio engine failures gracefully
  }
}

let lastCursorSoundAt = 0;

/**
 * Plays a themed sound effect matching the selected custom cursor on click/tap.
 */
export function playCursorClickSound(
  sound: CursorSoundType = "soft_pop",
  force = false
): void {
  const prefs = getStoredSfxPrefs();
  if (!force && !prefs.cursorSoundEnabled) return;

  const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (!force && nowMs - lastCursorSoundAt < 45) return;
  lastCursorSoundAt = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const vol = prefs.volume;

  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    if (sound === "web_zip") {
      playNoiseBurst(ctx, now, 0.09, 2600, 1.8, 0.14 * vol, "highpass");
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.065);
      g.gain.setValueAtTime(0.06 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (sound === "bubble_pop") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.07);
      g.gain.setValueAtTime(0.16 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (sound === "kitty_chime" || sound === "sparkle_ping") {
      const f1 = sound === "kitty_chime" ? 1046 : 880;
      const f2 = sound === "kitty_chime" ? 1568 : 1318;
      osc.type = "sine";
      osc.frequency.setValueAtTime(f1, now);
      osc.frequency.setValueAtTime(f2, now + 0.04);
      g.gain.setValueAtTime(0.11 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (sound === "zap") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);
      g.gain.setValueAtTime(0.08 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } else if (sound === "flame_whoosh") {
      playNoiseBurst(ctx, now, 0.12, 920, 0.9, 0.16 * vol, "bandpass");
      osc.type = "triangle";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
      g.gain.setValueAtTime(0.09 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (sound === "arcade_blip") {
      osc.type = "square";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(780, now + 0.032);
      g.gain.setValueAtTime(0.055 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } else if (sound === "music_note") {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const freq = notes[Math.floor(Math.random() * notes.length)];
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.12 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.05);
      g.gain.setValueAtTime(0.09 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  } catch {
    // ignore audio engine failures gracefully
  }
}
