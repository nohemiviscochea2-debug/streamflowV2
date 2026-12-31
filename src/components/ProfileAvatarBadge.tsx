import React from "react";
import {
  Clapperboard,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Headphones,
  Moon,
  Music,
  Shield,
  Sparkles,
  Star,
  Tv,
  User,
} from "lucide-react";
import { cn } from "@/src/lib/utils";

type AvatarKey =
  | "film"
  | "tv"
  | "headphones"
  | "compass"
  | "moon"
  | "star"
  | "gamepad"
  | "flame"
  | "shield"
  | "music"
  | "sparkles"
  | "crown";

interface AvatarMeta {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}

const AVATAR_MAP: Record<AvatarKey, AvatarMeta> = {
  film: { label: "Cine", icon: Clapperboard, tone: "from-zinc-700 to-zinc-900 text-white" },
  tv: { label: "Series", icon: Tv, tone: "from-slate-600 to-slate-900 text-sky-200" },
  headphones: { label: "Audio", icon: Headphones, tone: "from-zinc-700 to-neutral-900 text-emerald-200" },
  compass: { label: "Explorar", icon: Compass, tone: "from-zinc-700 to-stone-900 text-amber-200" },
  moon: { label: "Noche", icon: Moon, tone: "from-indigo-900/90 to-zinc-950 text-indigo-200" },
  star: { label: "Favoritos", icon: Star, tone: "from-amber-700/70 to-zinc-950 text-amber-200" },
  gamepad: { label: "Arcade", icon: Gamepad2, tone: "from-violet-900/80 to-zinc-950 text-violet-200" },
  flame: { label: "Tendencias", icon: Flame, tone: "from-orange-800/75 to-zinc-950 text-orange-200" },
  shield: { label: "Familiar", icon: Shield, tone: "from-teal-900/80 to-zinc-950 text-teal-200" },
  music: { label: "Música", icon: Music, tone: "from-rose-900/75 to-zinc-950 text-rose-200" },
  sparkles: { label: "Estelar", icon: Sparkles, tone: "from-cyan-900/80 to-zinc-950 text-cyan-200" },
  crown: { label: "Principal", icon: Crown, tone: "from-yellow-800/65 to-zinc-950 text-yellow-200" },
};

// Map any previously stored legacy emoji avatars to clean icon keys so no emojis are rendered
const LEGACY_EMOJI_TO_KEY: Record<string, AvatarKey> = {
  "🎬": "film",
  "🍿": "tv",
  "🎧": "headphones",
  "🚀": "compass",
  "🌙": "moon",
  "🦊": "flame",
  "🐉": "crown",
  "⭐": "star",
  "🎮": "gamepad",
  "🌸": "sparkles",
  "⚡": "music",
  "🎭": "shield",
};

export function resolveProfileAvatarKey(raw?: string): AvatarKey {
  if (!raw) return "film";
  const trimmed = raw.trim();
  if (trimmed in AVATAR_MAP) return trimmed as AvatarKey;
  if (trimmed in LEGACY_EMOJI_TO_KEY) return LEGACY_EMOJI_TO_KEY[trimmed];
  return "film";
}

export function getProfileAvatarLabel(raw?: string): string {
  return AVATAR_MAP[resolveProfileAvatarKey(raw)].label;
}

interface ProfileAvatarBadgeProps {
  avatar?: string;
  name?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  active?: boolean;
}

export default function ProfileAvatarBadge({
  avatar,
  name,
  size = "md",
  className,
  active = false,
}: ProfileAvatarBadgeProps) {
  const key = resolveProfileAvatarKey(avatar);
  const meta = AVATAR_MAP[key];
  const Icon = meta?.icon || User;

  const sizeClass =
    size === "xs"
      ? "w-6 h-6 rounded-lg"
      : size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
      ? "w-14 h-14 rounded-2xl"
      : "w-10 h-10 rounded-xl";

  const iconClass =
    size === "xs"
      ? "w-3.5 h-3.5"
      : size === "sm"
      ? "w-3.5 h-3.5"
      : size === "lg"
      ? "w-6 h-6"
      : "w-4.5 h-4.5";

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center bg-gradient-to-br border shrink-0 transition-colors",
        meta.tone,
        active ? "border-white/55 ring-1 ring-white/25" : "border-white/15",
        sizeClass,
        className
      )}
      aria-label={name ? `Avatar de ${name}` : meta.label}
      title={meta.label}
    >
      <Icon className={iconClass} />
    </span>
  );
}
