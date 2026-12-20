import React from "react";
import { cn } from "@/src/lib/utils";

interface BrandLogoProps {
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  adaptive?: boolean;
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
 * (defaults to vivid crimson red when red theme is active).
 */
export default function BrandLogo({
  size = "sm",
  className,
  adaptive = true,
}: BrandLogoProps) {
  const accentFill = adaptive ? "var(--aura-accent)" : "#ef4444";
  const accentGlow = adaptive ? "rgba(var(--aura-accent-rgb), 0.42)" : "rgba(239, 68, 68, 0.42)";

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden bg-black flex items-center justify-center select-none",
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
        className="w-full h-full"
      >
        <rect width="120" height="120" fill="#050507" />
        {/* Soft radial theme aura */}
        <circle
          cx="60"
          cy="56"
          r="52"
          fill={accentFill}
          fillOpacity="0.24"
        />
        {/* Crisp outer accent hairline */}
        <rect
          x="3"
          y="3"
          width="114"
          height="114"
          rx="25"
          stroke={accentFill}
          strokeOpacity="0.62"
          strokeWidth="2.5"
        />
        {/* Subtle glass sheen */}
        <path d="M26 3H76L22 117H3V26C3 13.3 13.3 3 26 3Z" fill="#ffffff" fillOpacity="0.045" />
        {/* High-contrast white/silver SF monogram */}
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
        {/* Play disc badge anchored lower-right */}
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
    </div>
  );
}
