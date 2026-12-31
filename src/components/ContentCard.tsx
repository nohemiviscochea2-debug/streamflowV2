import React, { useState, useEffect } from "react";
import { Play, Tv, Heart, Music, Lock, EyeOff, X } from "lucide-react";
import { motion } from "motion/react";
import { ContentItem } from "@/src/types";
import { parseImageUrl, extractGoogleDriveId, cn } from "@/src/lib/utils";
import { isInMyList, toggleMyList } from "@/src/lib/myList";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

interface ContentCardProps {
  item: ContentItem;
  onClick: (item: ContentItem) => void;
  isBookmarked?: boolean;
  onToggleBookmark?: (e: React.MouseEvent, item: ContentItem) => void;
  progressTime?: number;
  progressDuration?: number;
  onDismissProgress?: (e: React.MouseEvent, item: ContentItem) => void;
  isAdultLocked?: boolean;
  isAdultBlurred?: boolean;
  aspect?: "poster" | "square" | "youtube";
}

function formatDurationBadge(seconds?: number): string {
  if (!seconds || seconds <= 0 || !Number.isFinite(seconds)) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function ContentCard({
  item,
  onClick,
  isBookmarked: externalIsBookmarked,
  onToggleBookmark: externalOnToggleBookmark,
  progressTime,
  progressDuration,
  onDismissProgress,
  isAdultLocked = false,
  isAdultBlurred = false,
  aspect = "youtube",
}: ContentCardProps) {
  const isConcealed = isAdultLocked || isAdultBlurred;
  const isMusic = item.type === "music";
  const isYoutube = aspect === "youtube" && !isMusic;
  const fallbackPoster = isMusic ? musicVinylCover : cinemaDefaultPoster;
  const [imgErrorCount, setImgErrorCount] = useState(0);
  const [localBookmarked, setLocalBookmarked] = useState<boolean>(() =>
    isInMyList(item.id)
  );

  const isBookmarked =
    externalIsBookmarked !== undefined ? externalIsBookmarked : localBookmarked;

  const handleBookmarkClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isAdultLocked) {
      onClick(item);
      return;
    }
    if (externalOnToggleBookmark) {
      externalOnToggleBookmark(e, item);
    } else {
      const newState = toggleMyList(item.id);
      setLocalBookmarked(newState);
    }
  };

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 768px)").matches : true
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Prefer 16:9 backdrop thumbnail on desktop YouTube mode; keep classic posterUrl on phone
  const preferredRawUrl =
    isYoutube && isDesktop && item.backdropUrl?.trim()
      ? item.backdropUrl.trim()
      : item.posterUrl || "";
  const driveId = extractGoogleDriveId(preferredRawUrl);

  const getPosterSrc = () => {
    if (!preferredRawUrl) return fallbackPoster;
    if (preferredRawUrl.startsWith("data:image/")) return preferredRawUrl;

    if (driveId) {
      if (imgErrorCount === 0) return `https://lh3.googleusercontent.com/d/${driveId}`;
      if (imgErrorCount === 1)
        return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`;
      if (imgErrorCount === 2)
        return `https://drive.google.com/uc?export=view&id=${driveId}`;
      return fallbackPoster;
    }

    if (imgErrorCount === 0) {
      return parseImageUrl(preferredRawUrl);
    }
    // If backdrop failed in YouTube mode, try posterUrl before falling back to placeholder
    if (imgErrorCount === 1 && isYoutube && item.backdropUrl && item.posterUrl) {
      return parseImageUrl(item.posterUrl);
    }
    return fallbackPoster;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick(item);
    }
  };

  const getTypeLabel = () => {
    if (isAdultLocked) return "+18 Restringido";
    if (item.type === "music") return item.artist || "Música";
    if (item.type === "series") {
      const eps = item.episodes?.length || 0;
      return eps > 0 ? `${eps} ${eps === 1 ? "capítulo" : "capítulos"}` : "Serie";
    }
    return item.year ? String(item.year) : "Película";
  };

  const getCornerBadge = () => {
    if (isAdultLocked) return "+18";
    const dur = formatDurationBadge(item.durationSeconds);
    if (dur) return dur;
    if (item.type === "series") {
      const eps = item.episodes?.length || 0;
      if (eps > 0) return `${eps} EPS`;
      return "SERIE";
    }
    if (item.year) return String(item.year);
    return isMusic ? "AUDIO" : "HD";
  };

  const totalDur = progressDuration || item.durationSeconds || 0;
  const progressPercent =
    progressTime && progressTime > 0
      ? totalDur > 0
        ? Math.min(98, Math.max(4, Math.round((progressTime / totalDur) * 100)))
        : 22
      : 0;

  const badgeText = getCornerBadge();
  const initialLetter = isAdultLocked
    ? "+"
    : (item.category || item.title || "S").charAt(0).toUpperCase();

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={
        isAdultLocked
          ? "Contenido Adulto +18 bloqueado. Pulsa para verificar edad y desbloquear"
          : `${isMusic ? "Escuchar" : "Ver"} ${item.title}`
      }
      onClick={() => onClick(item)}
      onKeyDown={handleKeyDown}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="group flex flex-col cursor-pointer outline-none select-none"
    >
      {/* Thumbnail / Poster Container */}
      <div
        className={cn(
          "relative w-full overflow-hidden shadow-lg bg-[#0a0a0c] border transition-all duration-200",
          isYoutube
            ? "aspect-[2/3] rounded-2xl md:aspect-video md:rounded-xl"
            : aspect === "square"
            ? "aspect-square rounded-2xl"
            : "aspect-[2/3] rounded-2xl",
          isConcealed
            ? "border-rose-500/35 group-hover:border-rose-400/80 group-focus-visible:border-amber-400"
            : "border-white/10 group-hover:border-white/45 group-focus-visible:border-white"
        )}
      >
        <img
          src={getPosterSrc()}
          alt={isAdultLocked ? "Contenido +18 protegido" : item.title}
          referrerPolicy="no-referrer"
          className={cn(
            "w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
            isConcealed
              ? "blur-2xl scale-110 brightness-[0.44] contrast-110"
              : "group-hover:scale-105"
          )}
          loading="lazy"
          decoding="async"
          onError={() => setImgErrorCount((prev) => prev + 1)}
        />

        {/* Vignette Gradient */}
        <div
          className={cn(
            "absolute inset-0 transition-opacity duration-200",
            isConcealed
              ? "bg-gradient-to-t from-black/95 via-black/65 to-[#1b0816]/55 opacity-95"
              : isYoutube
              ? "bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-70 group-hover:opacity-90"
              : "bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-65 group-hover:opacity-85"
          )}
        />

        {isAdultLocked ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-2 z-10">
            <div className="w-11 h-11 rounded-2xl bg-rose-600/25 border border-rose-400/45 text-rose-200 flex items-center justify-center shadow-xl backdrop-blur-md group-hover:scale-105 transition-transform">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-black tracking-wide text-amber-300 uppercase">
                +18 · Adulto
              </p>
              <p className="text-[11px] text-zinc-300 font-medium leading-tight">
                Toca para activar
              </p>
            </div>
          </div>
        ) : (
          <>
            {isAdultBlurred && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-2 z-10 pointer-events-none">
                <div className="w-10 h-10 rounded-2xl bg-rose-600/30 border border-rose-400/45 text-rose-100 flex items-center justify-center shadow-xl backdrop-blur-md">
                  <EyeOff className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-black tracking-wide text-amber-300 uppercase">
                    +18 · Discreto
                  </p>
                </div>
              </div>
            )}

            {/* Center Hover Play/Listen Button */}
            {!isAdultBlurred && (
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200">
                <div className="w-12 h-12 rounded-full accent-bg accent-fg flex items-center justify-center shadow-2xl ring-2 ring-white/30 transform scale-90 group-hover:scale-100 transition-transform duration-200">
                  {isMusic ? (
                    <Music className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  )}
                </div>
              </div>
            )}

            {/* Top Controls */}
            <div className="absolute top-2 left-2 right-2 flex items-center justify-between z-10">
              <div className="w-7 h-7 rounded-lg bg-black/75 backdrop-blur-md border border-white/15 flex items-center justify-center text-zinc-200 pointer-events-none">
                {isMusic ? (
                  <Music className="w-3.5 h-3.5 text-zinc-200" />
                ) : item.type === "series" ? (
                  <Tv className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3 h-3 fill-current" />
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {onDismissProgress && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDismissProgress(e, item);
                    }}
                    aria-label={`Quitar ${item.title} de Continuar viendo`}
                    title="Quitar de Continuar viendo"
                    className="w-7 h-7 rounded-full bg-black/80 text-zinc-300 hover:text-white hover:bg-red-600/80 border border-white/20 flex items-center justify-center transition-all cursor-pointer opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleBookmarkClick}
                  aria-label={
                    isBookmarked
                      ? `Quitar ${item.title} de Favoritos`
                      : `Guardar ${item.title} en Favoritos`
                  }
                  title={isBookmarked ? "En Favoritos" : "Guardar en Favoritos"}
                  className={cn(
                    "w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer backdrop-blur-md shadow-md active:scale-90",
                    isBookmarked
                      ? "accent-btn"
                      : "bg-black/75 text-zinc-300 hover:text-white hover:bg-black/95 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 border border-white/20"
                  )}
                >
                  <Heart className={cn("w-3.5 h-3.5", isBookmarked && "fill-current")} />
                </button>
              </div>
            </div>

            {/* Bottom-right duration / episode badge (desktop YouTube style) */}
            {badgeText && (
              <span
                className={cn(
                  "absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 backdrop-blur-sm border border-white/10 text-[10px] font-mono font-bold text-white tracking-wide z-10 pointer-events-none",
                  isYoutube && "hidden md:inline-block"
                )}
              >
                {badgeText}
              </span>
            )}

            {/* Real Progress Bar */}
            {progressPercent > 0 && (
              <div className="absolute bottom-0 inset-x-0 h-1 bg-white/25 z-20">
                <div
                  className="h-full bg-red-500 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Metadata Row: YouTube style ONLY on desktop; classic compact style on mobile */}
      {isYoutube ? (
        <>
          <div className="hidden md:flex pt-2.5 px-0.5 items-start gap-2.5">
            <div className="w-8 h-8 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-[11px] font-black text-zinc-100 shrink-0 mt-0.5">
              {initialLetter}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3
                className={cn(
                  "font-bold text-sm transition-colors leading-snug line-clamp-2",
                  isAdultLocked
                    ? "text-zinc-500 blur-[4px] select-none"
                    : "text-white group-hover:text-zinc-200"
                )}
                title={isAdultLocked ? "Contenido +18 protegido" : item.title}
              >
                {isAdultLocked ? "Contenido Adulto +18" : item.title}
              </h3>
              <p className="text-[11px] text-zinc-400 font-medium truncate">
                {item.category || "Catálogo"} · {getTypeLabel()}
              </p>
            </div>
          </div>
          <div className="md:hidden pt-2.5 px-0.5 space-y-0.5">
            <h3
              className={cn(
                "font-bold text-xs sm:text-sm transition-colors leading-snug line-clamp-1",
                isAdultLocked
                  ? "text-zinc-500 blur-[4px] select-none"
                  : "text-white group-hover:text-zinc-200"
              )}
              title={isAdultLocked ? "Contenido +18 protegido" : item.title}
            >
              {isAdultLocked ? "Contenido Adulto +18" : item.title}
            </h3>
            <p className="text-[11px] text-zinc-400 font-medium truncate">
              {getTypeLabel()} · {item.category || "Catálogo"}
            </p>
          </div>
        </>
      ) : (
        <div className="pt-2.5 px-0.5 space-y-0.5">
          <h3
            className={cn(
              "font-bold text-xs sm:text-sm transition-colors leading-snug line-clamp-1",
              isAdultLocked
                ? "text-zinc-500 blur-[4px] select-none"
                : "text-white group-hover:text-zinc-200"
            )}
            title={isAdultLocked ? "Contenido +18 protegido" : item.title}
          >
            {isAdultLocked ? "Contenido Adulto +18" : item.title}
          </h3>

          <p className="text-[11px] text-zinc-400 font-medium truncate">
            {getTypeLabel()} · {item.category || "Catálogo"}
          </p>
        </div>
      )}
    </motion.div>
  );
}

export default React.memo(ContentCard);
