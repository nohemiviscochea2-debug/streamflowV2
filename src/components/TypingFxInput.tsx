import React, { useCallback, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { playMechanicalKeySound, useSfxPrefs } from "@/src/lib/sfxEngine";
import { useCustomCursorPref } from "@/src/lib/cursorPref";
import { cn } from "@/src/lib/utils";

interface TypingSpark {
  id: number;
  x: number;
  color: string;
}

/**
 * Adds animated typing glow, rising spark bursts, and synthesized mechanical keyboard sound
 * to chat inputs, community post composers, and review boxes.
 */
export function useTypingFx() {
  const { prefs, update } = useSfxPrefs();
  const { themeMeta } = useCustomCursorPref();
  const [isTyping, setIsTyping] = useState(false);
  const [sparks, setSparks] = useState<TypingSpark[]>([]);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const isTrigger =
        e.key.length === 1 || e.key === "Backspace" || e.key === "Enter" || e.key === " ";
      if (!isTrigger) return;

      playMechanicalKeySound(undefined, e.key === " " || e.key === "Enter");

      setIsTyping(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setIsTyping(false), 380);

      const id = ++seqRef.current;
      const colors = themeMeta.burstColors;
      const spark: TypingSpark = {
        id,
        x: 12 + Math.random() * 76,
        color: colors[Math.floor(Math.random() * colors.length)] || themeMeta.primaryColor,
      };
      setSparks((prev) => [...prev.slice(-6), spark]);
      window.setTimeout(() => {
        setSparks((prev) => prev.filter((s) => s.id !== id));
      }, 460);
    },
    [themeMeta.burstColors, themeMeta.primaryColor]
  );

  const toggleKeyboardSound = useCallback(() => {
    update({
      keyboardSoundPack: prefs.keyboardSoundPack === "off" ? "thocky" : "off",
    });
  }, [prefs.keyboardSoundPack, update]);

  return {
    onKeyDown,
    isTyping,
    sparks,
    soundEnabled: prefs.keyboardSoundPack !== "off",
    toggleKeyboardSound,
    accentColor: themeMeta.primaryColor,
  };
}

export function TypingSparksOverlay({
  sparks,
}: {
  sparks: TypingSpark[];
}) {
  if (!sparks.length) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-2 h-6 overflow-visible">
      {sparks.map((s) => (
        <span
          key={s.id}
          className="typing-spark-pop absolute bottom-0 w-2 h-2 rounded-full"
          style={{
            left: `${s.x}%`,
            backgroundColor: s.color,
            boxShadow: `0 0 10px ${s.color}`,
          }}
        />
      ))}
    </div>
  );
}

export function KeyboardSoundToggle({
  enabled,
  onToggle,
  className,
}: {
  enabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={enabled ? "Silenciar teclado mecánico" : "Activar sonido de teclado mecánico"}
      aria-label={enabled ? "Silenciar teclado mecánico" : "Activar sonido de teclado mecánico"}
      className={cn(
        "w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors",
        enabled
          ? "bg-white/12 border-white/25 text-white hover:bg-white/20"
          : "bg-black/60 border-white/12 text-zinc-500 hover:text-zinc-200",
        className
      )}
    >
      {enabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
    </button>
  );
}
