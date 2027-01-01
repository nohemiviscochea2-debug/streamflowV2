import React from "react";
import type { CursorThemeId } from "@/src/lib/cursorPref";

/**
 * Crisp original copyright-safe SVG artwork for all 16 themed cursors.
 * Used both on the live floating cursor and inside the Ajustes picker gallery.
 */
export function CursorThemeSvg({
  themeId,
  className = "w-8 h-8",
}: {
  themeId: CursorThemeId;
  className?: string;
}) {
  switch (themeId) {
    case "spider":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          {/* Web pointer arrow + red/blue spider emblem */}
          <path
            d="M6 5L29 14.5L18.5 19L14.5 29.5L6 5Z"
            fill="#e11d48"
            stroke="#1e3a8a"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M6 5L18.5 19M11.5 12.5L21 15M10.5 17L15 21.5" stroke="#fff" strokeWidth="1.2" opacity="0.85" />
          <circle cx="17" cy="17.5" r="3" fill="#0f172a" />
          <path d="M14.2 15.8L12 14.5M14 17.5L11.5 17.5M14.2 19.2L12.2 20.5M19.8 15.8L22 14.5M20 17.5L22.5 17.5M19.8 19.2L21.8 20.5" stroke="#0f172a" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );

    case "sponge":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <rect x="6" y="6" width="24" height="24" rx="5" fill="#facc15" stroke="#a16207" strokeWidth="2" />
          <circle cx="11" cy="11" r="1.8" fill="#ca8a04" opacity="0.7" />
          <circle cx="25" cy="10.5" r="1.4" fill="#ca8a04" opacity="0.7" />
          <circle cx="10" cy="24" r="1.5" fill="#ca8a04" opacity="0.7" />
          <circle cx="26" cy="23" r="1.9" fill="#ca8a04" opacity="0.7" />
          {/* Big happy eyes */}
          <circle cx="14" cy="16" r="4" fill="#fff" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="22" cy="16" r="4" fill="#fff" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="14.5" cy="16" r="1.9" fill="#0ea5e9" />
          <circle cx="21.5" cy="16" r="1.9" fill="#0ea5e9" />
          <circle cx="14.5" cy="16" r="0.9" fill="#000" />
          <circle cx="21.5" cy="16" r="0.9" fill="#000" />
          {/* Cheerful smile + cute teeth */}
          <path d="M12.5 22.5Q18 27 23.5 22.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="15.4" y="23.2" width="2.2" height="2.4" rx="0.4" fill="#fff" stroke="#0f172a" strokeWidth="0.7" />
          <rect x="18.4" y="23.2" width="2.2" height="2.4" rx="0.4" fill="#fff" stroke="#0f172a" strokeWidth="0.7" />
          {/* Bubble */}
          <circle cx="30" cy="8" r="3" fill="#bae6fd" opacity="0.85" stroke="#38bdf8" strokeWidth="1" />
        </svg>
      );

    case "kitty":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          {/* Cute kitty face */}
          <path
            d="M8 15L10.5 7L16 11.5H20L25.5 7L28 15C29.5 18 29.5 23.5 25.5 26.5C22.5 28.8 13.5 28.8 10.5 26.5C6.5 23.5 6.5 18 8 15Z"
            fill="#ffffff"
            stroke="#f472b6"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Pink bow */}
          <ellipse cx="22.5" cy="9.5" rx="3.5" ry="2.2" transform="rotate(-18 22.5 9.5)" fill="#ec4899" />
          <ellipse cx="27" cy="11.5" rx="3.3" ry="2.1" transform="rotate(24 27 11.5)" fill="#f43f5e" />
          <circle cx="24.5" cy="10.8" r="1.8" fill="#fbcfe8" stroke="#be185d" strokeWidth="0.8" />
          {/* Eyes & nose */}
          <ellipse cx="13.5" cy="18.5" rx="1.4" ry="1.9" fill="#0f172a" />
          <ellipse cx="22.5" cy="18.5" rx="1.4" ry="1.9" fill="#0f172a" />
          <ellipse cx="18" cy="21" rx="1.8" ry="1.3" fill="#facc15" />
          {/* Whiskers */}
          <path d="M5.5 19H9.5M6 22L9.5 21.3M26.5 19H30.5M26.5 21.3L30 22" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );

    case "sakura":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          {[0, 72, 144, 216, 288].map((deg) => (
            <path
              key={deg}
              transform={`rotate(${deg} 18 18)`}
              d="M18 18C13 13 12 6 18 4C24 6 23 13 18 18Z"
              fill={deg % 144 === 0 ? "#fbcfe8" : "#f9a8d4"}
              stroke="#ec4899"
              strokeWidth="1.2"
            />
          ))}
          <circle cx="18" cy="18" r="4" fill="#fde047" stroke="#db2777" strokeWidth="1.1" />
          <circle cx="18" cy="18" r="1.5" fill="#fff" />
        </svg>
      );

    case "princess":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M5 24L8 10L14.5 16L18 7L21.5 16L28 10L31 24H5Z"
            fill="#fbbf24"
            stroke="#b45309"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <rect x="6" y="23" width="24" height="5" rx="2" fill="#f59e0b" stroke="#b45309" strokeWidth="1.4" />
          <circle cx="18" cy="18" r="2.6" fill="#ec4899" stroke="#fff" strokeWidth="1" />
          <circle cx="12" cy="25.5" r="1.2" fill="#38bdf8" />
          <circle cx="24" cy="25.5" r="1.2" fill="#38bdf8" />
          <circle cx="18" cy="7" r="2.1" fill="#fef08a" />
          <circle cx="8" cy="10" r="1.7" fill="#fef08a" />
          <circle cx="28" cy="10" r="1.7" fill="#fef08a" />
        </svg>
      );

    case "hearts":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M18 30C18 30 5 21.5 5 12.8C5 8.6 8.3 5.5 12.3 5.5C15 5.5 17 7 18 9C19 7 21 5.5 23.7 5.5C27.7 5.5 31 8.6 31 12.8C31 21.5 18 30 18 30Z"
            fill="#f43f5e"
            stroke="#fbcfe8"
            strokeWidth="1.8"
          />
          <path d="M10.5 11.8C10.5 10 12 8.7 13.7 8.7" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
        </svg>
      );

    case "butterfly":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path d="M18 17C14 8 5 7 5 14C5 19 12 20 18 19" fill="#c084fc" stroke="#fff" strokeWidth="1.2" />
          <path d="M18 17C22 8 31 7 31 14C31 19 24 20 18 19" fill="#67e8f9" stroke="#fff" strokeWidth="1.2" />
          <path d="M18 19C12 20 7 24 9 28C12 31 17 26 18 22" fill="#f9a8d4" stroke="#fff" strokeWidth="1.1" />
          <path d="M18 19C24 20 29 24 27 28C24 31 19 26 18 22" fill="#a78bfa" stroke="#fff" strokeWidth="1.1" />
          <rect x="16.8" y="12" width="2.4" height="12" rx="1.2" fill="#1e1b4b" />
          <path d="M17 12L14 7M19 12L22 7" stroke="#fff" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      );

    case "rainbow":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <defs>
            <linearGradient id="sf-rainbow" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="25%" stopColor="#f59e0b" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="72%" stopColor="#22c55e" />
              <stop offset="88%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          <path
            d="M18 3L22.2 12.6L32.6 13.7L24.8 20.6L27 30.8L18 25.5L9 30.8L11.2 20.6L3.4 13.7L13.8 12.6L18 3Z"
            fill="url(#sf-rainbow)"
            stroke="#fff"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="18" r="3" fill="#fff" opacity="0.9" />
        </svg>
      );

    case "fire":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M18.5 3C19.5 9.5 28 12 28 21C28 27 23.5 32 18 32C12 32 8 27.2 8 21.5C8 16.5 11.5 13 13 10.5C13 14 14.8 15 15.8 15C14.5 10.5 15.2 6.5 18.5 3Z"
            fill="#f97316"
            stroke="#fef08a"
            strokeWidth="1.6"
          />
          <path
            d="M18 14C20.5 18 23.2 20 23.2 23.8C23.2 26.8 20.9 29 18 29C15.1 29 12.8 26.8 12.8 23.8C12.8 20.2 16 18 18 14Z"
            fill="#fde047"
          />
          <circle cx="18" cy="24.5" r="2.2" fill="#fff" />
        </svg>
      );

    case "lightning":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M20.5 3L7 20H16.5L14.5 33L29 15.5H19.5L20.5 3Z"
            fill="#38bdf8"
            stroke="#fef08a"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M19.5 9L12.5 18H18L17 26L23.5 17H18.5L19.5 9Z" fill="#fff" opacity="0.82" />
        </svg>
      );

    case "dino":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M10 14C10 8.5 14 6 20 6H26C29 6 30.5 8 30.5 11V15.5C30.5 17.5 29 19 26.5 19H21V24L25 27V30H19V25H14V30H9V23C9 19 10 17 10 14Z"
            fill="#10b981"
            stroke="#064e3b"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M7 11L10 9V14L7 12.5Z" fill="#facc15" />
          <path d="M6.5 17.5L9.5 16V20L6.5 19Z" fill="#facc15" />
          <circle cx="24" cy="11.5" r="2" fill="#0f172a" />
          <circle cx="24.6" cy="11" r="0.7" fill="#fff" />
          <path d="M22 15.5H28.5" stroke="#064e3b" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    case "galaxy":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <circle cx="18" cy="18" r="8.5" fill="#8b5cf6" stroke="#c4b5fd" strokeWidth="1.6" />
          <ellipse
            cx="18"
            cy="18"
            rx="15"
            ry="5"
            transform="rotate(-24 18 18)"
            stroke="#22d3ee"
            strokeWidth="2.4"
            fill="none"
          />
          <circle cx="29" cy="8" r="2" fill="#fef08a" />
          <circle cx="7" cy="27" r="1.6" fill="#e879f9" />
          <circle cx="15" cy="15" r="2.2" fill="#fff" opacity="0.35" />
        </svg>
      );

    case "cat_dark":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M8 14L10.5 6.5L16 11.5H20L25.5 6.5L28 14C29.5 17.5 29 23.5 25 26.8C22 29.2 14 29.2 11 26.8C7 23.5 6.5 17.5 8 14Z"
            fill="#1e1b4b"
            stroke="#a78bfa"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <ellipse cx="13.5" cy="18.5" rx="2.3" ry="2.6" fill="#fef08a" />
          <ellipse cx="22.5" cy="18.5" rx="2.3" ry="2.6" fill="#fef08a" />
          <rect x="13" y="16.8" width="1" height="3.4" rx="0.5" fill="#0f172a" />
          <rect x="22" y="16.8" width="1" height="3.4" rx="0.5" fill="#0f172a" />
          <polygon points="18,22 16.5,20.5 19.5,20.5" fill="#f472b6" />
        </svg>
      );

    case "ninja":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path
            d="M18 3L22.5 13.5L33 18L22.5 22.5L18 33L13.5 22.5L3 18L13.5 13.5L18 3Z"
            fill="#0f172a"
            stroke="#06b6d4"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="18" r="4.2" fill="#f43f5e" stroke="#fff" strokeWidth="1.4" />
          <circle cx="18" cy="18" r="1.5" fill="#0f172a" />
        </svg>
      );

    case "music_note":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path d="M15 24V10L29 6.5V20.5" stroke="#22d3ee" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 14.5L29 11" stroke="#ec4899" strokeWidth="2.2" />
          <ellipse cx="11.5" cy="25" rx="4.5" ry="3.4" transform="rotate(-15 11.5 25)" fill="#ec4899" stroke="#fff" strokeWidth="1.3" />
          <ellipse cx="25.5" cy="21.5" rx="4.5" ry="3.4" transform="rotate(-15 25.5 21.5)" fill="#22d3ee" stroke="#fff" strokeWidth="1.3" />
        </svg>
      );

    case "dragon":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <defs>
            <linearGradient id="sf-dragon" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="50%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
          </defs>
          <path
            d="M18 3L23 11L32 8L27 17L32 25L22 24L18 33L14 24L4 25L9 17L4 8L13 11L18 3Z"
            fill="url(#sf-dragon)"
            stroke="#fff7ed"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="18" r="4.2" fill="#fef08a" stroke="#b91c1c" strokeWidth="1.2" />
          <circle cx="18" cy="18" r="1.7" fill="#7c2d12" />
        </svg>
      );

    case "panda":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <circle cx="9.5" cy="10" r="4.6" fill="#0f172a" stroke="#22c55e" strokeWidth="1" />
          <circle cx="26.5" cy="10" r="4.6" fill="#0f172a" stroke="#22c55e" strokeWidth="1" />
          <circle cx="18" cy="19.5" r="11.5" fill="#ffffff" stroke="#0f172a" strokeWidth="1.8" />
          <ellipse cx="13" cy="18.5" rx="3.2" ry="2.6" transform="rotate(-14 13 18.5)" fill="#0f172a" />
          <ellipse cx="23" cy="18.5" rx="3.2" ry="2.6" transform="rotate(14 23 18.5)" fill="#0f172a" />
          <circle cx="13.4" cy="18.2" r="1.1" fill="#fff" />
          <circle cx="22.6" cy="18.2" r="1.1" fill="#fff" />
          <ellipse cx="18" cy="22.2" rx="1.9" ry="1.3" fill="#0f172a" />
          <circle cx="9.5" cy="23" r="1.6" fill="#fbcfe8" opacity="0.85" />
          <circle cx="26.5" cy="23" r="1.6" fill="#fbcfe8" opacity="0.85" />
        </svg>
      );

    case "unicorn":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <path d="M18 2L22 14H14L18 2Z" fill="#facc15" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M10 15C10 11 13.5 10 18 10C22.5 10 26 11 26 15V22C26 26.5 22.5 29.5 18 29.5C13.5 29.5 10 26.5 10 22V15Z" fill="#fff" stroke="#e879f9" strokeWidth="1.8" />
          <path d="M8 17C6 19 6 23 9 25" stroke="#38bdf8" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M28 17C30 19 30 23 27 25" stroke="#f472b6" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M13 19.5C13.8 18 15.2 18 16 19.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M20 19.5C20.8 18 22.2 18 23 19.5" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="12.5" cy="23" r="1.8" fill="#fbcfe8" />
          <circle cx="23.5" cy="23" r="1.8" fill="#fbcfe8" />
        </svg>
      );

    case "sword":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <defs>
            <linearGradient id="sf-blade" x1="5" y1="5" x2="26" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
          </defs>
          <path d="M5 5L14 7L26 19L19 26L7 14L5 5Z" fill="url(#sf-blade)" stroke="#e0f2fe" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M18 27L27 18" stroke="#fbbf24" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M24 24L31 31" stroke="#f43f5e" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="31" cy="31" r="2.2" fill="#fde047" />
        </svg>
      );

    case "diamond":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <defs>
            <linearGradient id="sf-gem" x1="6" y1="6" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="50%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#818cf8" />
            </linearGradient>
          </defs>
          <polygon points="10,7 26,7 32,15 18,31 4,15" fill="url(#sf-gem)" stroke="#ffffff" strokeWidth="1.6" strokeLinejoin="round" />
          <polyline points="4,15 32,15" stroke="#ffffff" strokeWidth="1.2" opacity="0.85" />
          <polyline points="10,7 14,15 18,31 22,15 26,7" stroke="#ffffff" strokeWidth="1.1" opacity="0.7" />
        </svg>
      );

    case "astronaut":
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <circle cx="18" cy="18" r="12" fill="#f1f5f9" stroke="#60a5fa" strokeWidth="2" />
          <rect x="10" y="12.5" width="16" height="10.5" rx="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.6" />
          <path d="M13 15.5C14.5 14.5 17 14.5 18.5 15.5" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
          <circle cx="29" cy="9" r="2.2" fill="#fbbf24" stroke="#fff" strokeWidth="0.9" />
          <circle cx="8" cy="27" r="1.5" fill="#a855f7" />
          <rect x="14.5" y="26.5" width="7" height="3" rx="1.2" fill="#38bdf8" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 36 36" className={className} fill="none">
          <circle cx="18" cy="18" r="12" stroke="#ef4444" strokeWidth="2.2" fill="rgba(239,68,68,0.16)" />
          <circle cx="18" cy="18" r="5" fill="#fff" />
          <circle cx="18" cy="18" r="2.2" fill="#ef4444" />
        </svg>
      );
  }
}
