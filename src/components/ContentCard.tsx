import React, { useState } from "react";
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
  aspect?: "poster" | "square";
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
  aspect = "poster",
}: ContentCardProps) {
  const isConcealed = isAdultLocked || isAdultBlurred;
  const isMusic = item.type === "music";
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

  const driveId = extractGoogleDriveId(item.posterUrl || "");

  const getPosterSrc = () => {
    if (!item.posterUrl) return fallbackPoster;
    if (item.posterUrl.startsWith("data:image/")) return item.posterUrl;

    if (driveId) {
      if (imgErrorCount === 0) return `https://lh3.googleusercontent.com/d/${driveId}`;
      if (imgErrorCount === 1)
        return `https://drive.google.com/thumbnail?id=${driveId}&sz=w1200`;
      if (imgErrorCount === 2)
        return `https://drive.google.com/uc?export=view&id=${driveId}`;
      return fallbackPoster;
    }

    if (imgErrorCount === 0) {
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
      return eps > 0 ? `${eps} ${eps === 1 ? "ep." : "eps."}` : "Serie";
    }
    return item.year ? String(item.year) : "Película";
  };

  const totalDur = progressDuration || item.durationSeconds || 0;
  const progressPercent =
    progressTime && progressTime > 0
      ? totalDur > 0
        ? Math.min(98, Math.max(4, Math.round((progressTime / totalDur) * 100)))
        : 22
      : 0;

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
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="group flex flex-col cursor-pointer outline-none select-none"
    >
      {/* Poster Image Container */}
      <div
        className={cn(
          "relative w-full rounded-2xl overflow-hidden shadow-lg bg-[#0a0a0c] border transition-all duration-200",
          aspect === "square" ? "aspect-square" : "aspect-[2/3]",
          isConcealed
            ? "border-rose-500/35 group-hover:border-rose-400/80 group-focus-visible:border-amber-400"
            : "border-white/10 group-hover:border-purple-400/70 group-focus-visible:border-white"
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
              : "bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-65 group-hover:opacity-85"
          )}
        />

        {isAdultLocked ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center gap-2.5 z-10">
            <div className="w-12 h-12 rounded-2xl bg-rose-600/25 border border-rose-400/45 text-rose-200 flex items-center justify-center shadow-xl backdrop-blur-md group-hover:scale-105 transition-transform">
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
                <div className="w-11 h-11 rounded-2xl bg-rose-600/30 border border-rose-400/45 text-rose-100 flex items-center justify-center shadow-xl backdrop-blur-md group-hover:scale-105 transition-transform">
                  <EyeOff className="w-5 h-5" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-black tracking-wide text-amber-300 uppercase">
                    +18 · Discreto
                  </p>
                  <p className="text-[11px] text-zinc-200 font-medium leading-tight">
                    Toca para reproducir
                  </p>
                </div>
              </div>
            )}

            {/* Center Hover Play/Listen Button */}
            {!isAdultBlurred && (
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200">
                <div className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center shadow-2xl ring-2 ring-purple-500/60 transform scale-90 group-hover:scale-100 transition-transform duration-200">
                  {isMusic ? (
                    <Music className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  )}
                </div>
              </div>
            )}

            {/* Subtle Top Controls */}
            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between z-10">
              <div className="w-7 h-7 rounded-lg bg-black/75 backdrop-blur-md border border-white/15 flex items-center justify-center text-zinc-200 pointer-events-none">
                {isMusic ? (
                  <Music className="w-3.5 h-3.5 text-purple-300" />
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
                      ? "bg-purple-600 text-white hover:bg-purple-500"
                      : "bg-black/75 text-zinc-300 hover:text-white hover:bg-black/95 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 border border-white/20"
                  )}
                >
                  <Heart className={cn("w-3.5 h-3.5", isBookmarked && "fill-current")} />
                </button>
              </div>
            </div>

            {/* Real Progress Bar */}
            {progressPercent > 0 && (
              <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                <div
                  className="h-full bg-gradient-to-r from-white to-purple-400 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* Zero-Pill Clean Metadata Typography */}
      <div className="pt-2.5 px-0.5 space-y-0.5">
        <h3
          className={cn(
            "font-bold text-xs sm:text-sm transition-colors leading-snug line-clamp-1",
            isAdultLocked
              ? "text-zinc-500 blur-[4px] select-none"
              : "text-white group-hover:text-purple-300"
          )}
          title={isAdultLocked ? "Contenido +18 protegido" : item.title}
        >
          {isAdultLocked ? "Contenido Adulto +18" : item.title}
        </h3>

        <p className="text-[11px] text-zinc-400 font-medium truncate">
          {getTypeLabel()} · {item.category || "Catálogo"}
        </p>
      </div>
    </motion.div>
  );
}

export default React.memo(ContentCard);
