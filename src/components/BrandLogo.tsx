import React from "react";
import { cn } from "@/src/lib/utils";
import { SeasonalEventId } from "@/src/types";
import { getSeasonalEventMeta, useSeasonalEvent } from "@/src/lib/seasonal";

interface BrandLogoProps {
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  adaptive?: boolean;
  previewSeason?: SeasonalEventId;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps["size"]>, string> = {
  xs: "w-7 h-7 rounded-lg",
  sm: "w-8 h-8 rounded-xl",
  md: "w-10 h-10 rounded-xl",
  lg: "w-14 h-14 rounded-2xl",
  xl: "w-20 h-20 rounded-[22px]",
};

/**
 * Reusable StreamFlow SF emblem with Play accent.
 * Pure black obsidian crest with crisp white/silver SF monogram and theme-aware Play badge
 * (automatically adopts active seasonal celebration accents when enabled by an admin).
 */
export default function BrandLogo({
  size = "sm",
  className,
  adaptive = true,
  previewSeason,
}: BrandLogoProps) {
  const { effectiveEventId } = useSeasonalEvent();
  const activeSeason: SeasonalEventId = previewSeason ?? effectiveEventId;
  const seasonMeta = getSeasonalEventMeta(activeSeason);

  const accentFill = previewSeason
    ? seasonMeta.accentHex
    : adaptive
    ? "var(--aura-accent)"
    : "#ef4444";
  const accentGlow = previewSeason
    ? `rgba(${seasonMeta.accentRgb}, 0.48)`
    : adaptive
    ? "rgba(var(--aura-accent-rgb), 0.42)"
    : "rgba(239, 68, 68, 0.42)";

  return (
    <div
      className={cn(
        "relative shrink-0 bg-black flex items-center justify-center select-none",
        SIZE_CLASSES[size],
        className
      )}
      style={{
        boxShadow: `0 4px 18px ${accentGlow}, inset 0 0 0 1.25px rgba(255,255,255,0.14)`,
      }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full rounded-[inherit] overflow-hidden"
      >
        <rect width="120" height="120" fill="#050507" />
        <circle cx="60" cy="56" r="52" fill={accentFill} fillOpacity="0.24" />
        <rect
          x="3"
          y="3"
          width="114"
          height="114"
          rx="25"
          stroke={accentFill}
          strokeOpacity="0.68"
          strokeWidth="2.5"
        />
        <path d="M26 3H76L22 117H3V26C3 13.3 13.3 3 26 3Z" fill="#ffffff" fillOpacity="0.045" />
        <text
          x="53"
          y="78"
          textAnchor="middle"
          fill="#ffffff"
          fontFamily="'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif"
          fontSize="56"
          fontWeight="900"
          letterSpacing="-3.5"
        >
          SF
        </text>
        <circle
          cx="88"
          cy="82"
          r="17"
          fill="#09090b"
          stroke={accentFill}
          strokeWidth="2.8"
        />
        <path d="M83.5 74.5L96.5 82L83.5 89.5V74.5Z" fill={accentFill} />
      </svg>

      {activeSeason === "christmas" && (
        <svg
          viewBox="0 0 36 28"
          className="pointer-events-none absolute -top-[28%] -left-[18%] w-[68%] h-[54%] drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
          fill="none"
        >
          <path d="M4 22C8 8 20 2 31 12L26 22H4Z" fill="#dc2626" />
          <path d="M2 21.5C2 19.6 3.6 18 5.5 18H25.5C27.4 18 29 19.6 29 21.5C29 23.4 27.4 25 25.5 25H5.5C3.6 25 2 23.4 2 21.5Z" fill="#ffffff" />
          <circle cx="31.5" cy="13.5" r="4" fill="#ffffff" />
        </svg>
      )}
      {activeSeason === "new_year" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[11px] leading-none drop-shadow-[0_0_8px_rgba(251,191,36,0.9)]">
          ✨
        </span>
      )}
      {activeSeason === "valentine" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[10px] leading-none">
          💖
        </span>
      )}
      {activeSeason === "halloween" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[11px] leading-none">
          🎃
        </span>
      )}
      {activeSeason === "st_patrick" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[10px] leading-none">
          🍀
        </span>
      )}
      {activeSeason === "carnival" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[10px] leading-none">
          🎭
        </span>
      )}
      {activeSeason === "autumn" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[10px] leading-none">
          🍂
        </span>
      )}
      {activeSeason === "cinema_night" && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 text-[10px] leading-none">
          🏆
        </span>
      )}
    </div>
  );
}
