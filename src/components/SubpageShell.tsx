import React, { useEffect } from "react";
import { User } from "firebase/auth";
import { Home as HomeIcon, MessageSquareText, LifeBuoy, Scale, LogIn, LogOut, MousePointer2 } from "lucide-react";
import BrandLogo from "@/src/components/BrandLogo";
import CustomCursor from "@/src/components/CustomCursor";
import GlobalTypingSound from "@/src/components/GlobalTypingSound";
import {
  SeasonalCanvasOverlay,
  SeasonalHeaderTrim,
} from "@/src/components/SeasonalOverlay";
import { initAccentTheme } from "@/src/lib/theme";
import { useCustomCursorPref } from "@/src/lib/cursorPref";
import { startSeasonalSync } from "@/src/lib/seasonal";
import { cn } from "@/src/lib/utils";

export type SubpageKey = "publicaciones" | "soporte" | "legal";

interface SubpageShellProps {
  active: SubpageKey;
  user?: User | null;
  onSignIn?: () => void;
  onSignOut?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  key: "home" | SubpageKey;
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "home", label: "Inicio", shortLabel: "Inicio", href: "./index.html", icon: HomeIcon },
  {
    key: "publicaciones",
    label: "Publicaciones",
    shortLabel: "Muro",
    href: "./publicaciones.html",
    icon: MessageSquareText,
  },
  {
    key: "soporte",
    label: "Soporte y FAQ",
    shortLabel: "Soporte",
    href: "./soporte.html",
    icon: LifeBuoy,
  },
  {
    key: "legal",
    label: "Políticas y Términos",
    shortLabel: "Legal",
    href: "./legal.html",
    icon: Scale,
  },
];

export default function SubpageShell({
  active,
  user,
  onSignIn,
  onSignOut,
  children,
}: SubpageShellProps) {
  const { enabled: customCursorEnabled, toggle: toggleCustomCursor } = useCustomCursorPref();

  useEffect(() => {
    initAccentTheme();
    startSeasonalSync();
  }, []);

  return (
    <div className="min-h-screen bg-black text-white relative overflow-x-clip pb-20 lg:pb-12">
      <SeasonalCanvasOverlay />
      <GlobalTypingSound />
      <CustomCursor />

      {/* Top 3-zone Navigation Header */}
      <header className="sticky top-0 z-50 bg-black/88 backdrop-blur-2xl border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="h-14 sm:h-16 max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Brand */}
          <a
            href="./index.html"
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap group"
          >
            <BrandLogo size="sm" className="group-hover:scale-105 transition-transform" />
            <div className="flex items-baseline gap-1.5">
              <span className="text-base sm:text-lg font-black tracking-tight text-white">
                StreamFlow
              </span>
              <span className="text-[11px] font-semibold text-zinc-500 hidden sm:inline">
                AuraCine
              </span>
            </div>
          </a>

          {/* Center: Single-line Nav Links */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Navegación principal">
            {NAV_ITEMS.map((item) => {
              const isActive = item.key === active;
              return (
                <a
                  key={item.key}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors",
                    isActive
                      ? "accent-bg accent-fg"
                      : "text-zinc-400 hover:text-white hover:bg-white/8"
                  )}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Right: Auth action */}
          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-2 pr-1">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "Usuario"}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-white/20"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full accent-bg accent-fg text-[11px] font-black flex items-center justify-center">
                      {(user.displayName || "U").charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="text-xs font-semibold text-zinc-200 max-w-[120px] truncate">
                    {user.displayName || "Usuario"}
                  </span>
                </div>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Salir</span>
                  </button>
                )}
              </div>
            ) : onSignIn ? (
              <button
                type="button"
                onClick={onSignIn}
                className="h-9 px-4 rounded-xl accent-btn text-xs font-black flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            ) : (
              <a
                href="./index.html"
                className="h-9 px-3.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-zinc-200 flex items-center gap-1.5"
              >
                <HomeIcon className="w-3.5 h-3.5" />
                <span>Catálogo</span>
              </a>
            )}
          </div>
        </div>
        <SeasonalHeaderTrim />
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10">
        {children}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 mt-14 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
        <p>© {new Date().getFullYear()} StreamFlow · AuraCine</p>
        <div className="flex items-center gap-4 flex-wrap justify-center">
          <a href="./index.html" className="hover:text-white transition-colors">
            Inicio
          </a>
          <a href="./publicaciones.html" className="hover:text-white transition-colors">
            Publicaciones
          </a>
          <a href="./soporte.html" className="hover:text-white transition-colors">
            Soporte y FAQ
          </a>
          <a href="./legal.html" className="hover:text-white transition-colors">
            Políticas y Términos
          </a>
          <button
            type="button"
            onClick={toggleCustomCursor}
            aria-pressed={customCursorEnabled}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            <span>
              Cursor personalizable: {customCursorEnabled ? "Sí" : "No"}
            </span>
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-black/94 backdrop-blur-2xl border-t border-white/12 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.key === active;
            return (
              <a
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors min-h-[44px]",
                  isActive ? "accent-solid-text" : "text-zinc-400"
                )}
              >
                <Icon className="w-5 h-5" />
                <span>{item.shortLabel}</span>
              </a>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
