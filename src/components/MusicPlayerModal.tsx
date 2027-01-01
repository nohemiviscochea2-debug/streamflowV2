import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward,
  Repeat,
  Shuffle,
  Music,
  X,
  Minimize2,
  Maximize2,
  Heart,
  RefreshCw,
  AlertCircle,
  Settings,
  ShieldCheck,
  WifiOff,
  ListMusic,
  Moon,
  Gauge,
  Info,
  ListPlus,
  Check,
  Zap,
  Send,
} from "lucide-react";
import { ContentItem, MusicPlaylist } from "@/src/types";
import { formatTime, parseImageUrl, cn } from "@/src/lib/utils";
import {
  resolveSecureMediaSource,
  ResolvedMediaSource,
  saveWatchProgress,
} from "@/src/lib/mediaSecurity";
import { useNetworkQuality } from "@/src/hooks/useNetworkQuality";
import {
  getPlaylists,
  subscribeToPlaylists,
  createPlaylist,
  toggleTrackInPlaylist,
} from "@/src/lib/playlists";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";
import musicAmbientBackdrop from "@/src/assets/images/music_ambient_backdrop_1795705631530.jpg";
import { isNativePlatform } from "@/src/lib/apiConfig";
import { LocalNotifications } from "@capacitor/local-notifications";

const AUDIO_SPEEDS = [0.75, 1, 1.25, 1.5];
const SLEEP_OPTIONS = [0, 15, 30, 45, 60];

interface MusicPlayerModalProps {
  item: ContentItem | null;
  playlist: ContentItem[];
  isOpen: boolean;
  onClose: () => void;
  onSelectTrack: (item: ContentItem) => void;
  myListIds: string[];
  onToggleMyList: (id: string) => void;
  onShareToFriend?: (track: ContentItem) => void;
}

export default function MusicPlayerModal({
  item,
  playlist,
  isOpen,
  onClose,
  onSelectTrack,
  myListIds,
  onToggleMyList,
  onShareToFriend,
}: MusicPlayerModalProps) {
  const { online, dataSaver, toggleDataSaver } = useNetworkQuality();

  const [serverIndex, setServerIndex] = useState(0);
  const [resolvedUrl, setResolvedUrl] = useState("");
  const [isEmbed, setIsEmbed] = useState(false);
  const [fallbackData, setFallbackData] = useState<ResolvedMediaSource | null>(null);
  const [fallbackStage, setFallbackStage] = useState<number>(0);
  const [isResolving, setIsResolving] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [showServers, setShowServers] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isShuffling, setIsShuffling] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  // Enhanced Audio Features
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<"none" | "queue" | "info" | "playlist">("none");
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() => getPlaylists());
  const [retryCountdown, setRetryCountdown] = useState<number | null>(null);

  const [networkState, setNetworkState] = useState<"idle" | "buffering" | "slow" | "offline">(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "idle"
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedRef = useRef<number>(0);
  const lastKnownAudioTimeRef = useRef<number>(0);
  const pendingAudioSeekRef = useRef<number | null>(null);
  const wasPlayingAudioRef = useRef<boolean>(false);
  const audioSlowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const servers = item?.servers || [];
  const activeServer = servers[serverIndex] || servers[0];

  const clearAudioTimers = useCallback(() => {
    if (audioSlowTimerRef.current) {
      clearTimeout(audioSlowTimerRef.current);
      audioSlowTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return subscribeToPlaylists((list) => setPlaylists(list));
  }, []);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepRemainingSec(null);
      return;
    }
    setSleepRemainingSec(sleepMinutes * 60);
  }, [sleepMinutes]);

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepMinutes(0);
      setSleepRemainingSec(null);
      if (audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      return;
    }
    const timer = setTimeout(() => {
      setSleepRemainingSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [sleepRemainingSec]);

  // Reset track-level state
  useEffect(() => {
    setServerIndex(0);
    setCoverFailed(false);
    setCurrentTime(0);
    setScrubTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setAudioError(false);
    setShowServers(false);
    setFallbackStage(0);
    setIsPlaying(false);
    setRetryCountdown(null);
    retryCountRef.current = 0;
    setNetworkState(!online ? "offline" : "idle");
    lastKnownAudioTimeRef.current = 0;
    pendingAudioSeekRef.current = null;
    clearAudioTimers();
  }, [item?.id, clearAudioTimers]);

  useEffect(() => {
    if (!online) {
      clearAudioTimers();
      setNetworkState("offline");
    } else if (networkState === "offline") {
      setNetworkState("buffering");
      const el = audioRef.current;
      if (el && !isEmbed && resolvedUrl) {
        pendingAudioSeekRef.current = lastKnownAudioTimeRef.current || el.currentTime || 0;
        wasPlayingAudioRef.current = true;
        el.load();
      }
    }
  }, [online]);

  // Resolve audio stream
  useEffect(() => {
    let active = true;
    const rawUrl = activeServer?.url || "";

    if (!item || !isOpen || !rawUrl.trim()) {
      setResolvedUrl("");
      setIsEmbed(false);
      setFallbackData(null);
      setFallbackStage(0);
      setIsResolving(false);
      return;
    }

    setIsResolving(true);
    setAudioError(false);
    setFallbackStage(0);
    setRetryCountdown(null);
    retryCountRef.current = 0;
    setNetworkState(!online ? "offline" : "idle");

    resolveSecureMediaSource(rawUrl, "audio")
      .then((res) => {
        if (!active) return;
        setFallbackData(res);
        setResolvedUrl(res.url);
        setIsEmbed(res.mode === "embed");
      })
      .catch(() => {
        if (!active) return;
        setAudioError(true);
      })
      .finally(() => {
        if (active) setIsResolving(false);
      });

    return () => {
      active = false;
    };
  }, [item?.id, isOpen, serverIndex, activeServer?.url]);

  // Auto-play audio element
  useEffect(() => {
    if (!isOpen || isEmbed || !resolvedUrl || !audioRef.current) return;
    const el = audioRef.current;
    el.volume = volume;
    el.muted = isMuted;
    el.playbackRate = playbackSpeed;
    wasPlayingAudioRef.current = true;
    el.play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
  }, [resolvedUrl, isEmbed, isOpen]);

  const scheduleAudioBackoff = useCallback(() => {
    if (!navigator.onLine) {
      setNetworkState("offline");
      return;
    }
    if (retryCountRef.current >= 3) {
      setRetryCountdown(null);
      setAudioError(true);
      return;
    }
    const attempt = retryCountRef.current + 1;
    retryCountRef.current = attempt;
    const delaySec = Math.min(8, Math.pow(2, attempt));
    setRetryCountdown(delaySec);

    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    let remaining = delaySec;
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) {
        setRetryCountdown(null);
        pendingAudioSeekRef.current = lastKnownAudioTimeRef.current || 0;
        wasPlayingAudioRef.current = true;
        audioRef.current?.load();
        return;
      }
      setRetryCountdown(remaining);
      retryTimerRef.current = setTimeout(tick, 1000);
    };
    retryTimerRef.current = setTimeout(tick, 1000);
  }, []);

  const togglePlay = useCallback(() => {
    if (isEmbed || !audioRef.current) return;
    if (isPlaying && !audioRef.current.paused) {
      wasPlayingAudioRef.current = false;
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      wasPlayingAudioRef.current = true;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [isEmbed, isPlaying]);

  const toggleMute = useCallback(() => {
    if (!audioRef.current) return;
    const next = !isMuted;
    setIsMuted(next);
    audioRef.current.muted = next;
  }, [isMuted]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (audioRef.current) {
      audioRef.current.volume = val;
      setIsMuted(val === 0);
    }
  };

  const commitAudioSeek = useCallback(
    (targetTime: number) => {
      const el = audioRef.current;
      if (!el || isEmbed) return;
      const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration - 0.1 : Infinity;
      const clamped = Math.max(0, Math.min(maxDur, targetTime));
      const shouldResume = wasPlayingAudioRef.current || !el.paused || isPlaying;

      wasPlayingAudioRef.current = shouldResume;
      pendingAudioSeekRef.current = clamped;
      lastKnownAudioTimeRef.current = clamped;
      setCurrentTime(clamped);
      setScrubTime(clamped);

      clearAudioTimers();
      setNetworkState(!navigator.onLine ? "offline" : "buffering");
      audioSlowTimerRef.current = setTimeout(() => {
        setNetworkState((prev) =>
          prev === "idle" ? prev : !navigator.onLine ? "offline" : "slow"
        );
      }, 2200);

      try {
        el.currentTime = clamped;
        if (shouldResume && el.paused) {
          el.play().catch(() => {});
        }
      } catch {
        // deferred seek handled in onLoadedMetadata
      }
    },
    [isEmbed, isPlaying, clearAudioTimers]
  );

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setScrubTime(time);
    setCurrentTime(time);
    if (!isScrubbing) {
      commitAudioSeek(time);
    }
  };

  const handleNext = useCallback(() => {
    if (!item || playlist.length <= 1) return;
    const currentIndex = playlist.findIndex((t) => t.id === item.id);
    if (isShuffling) {
      let randomIndex = Math.floor(Math.random() * playlist.length);
      if (randomIndex === currentIndex && playlist.length > 1) {
        randomIndex = (currentIndex + 1) % playlist.length;
      }
      onSelectTrack(playlist[randomIndex]);
    } else {
      onSelectTrack(playlist[(currentIndex + 1) % playlist.length]);
    }
  }, [item, playlist, isShuffling, onSelectTrack]);

  const handlePrev = useCallback(() => {
    if (!item || playlist.length <= 1) return;
    const currentIndex = playlist.findIndex((t) => t.id === item.id);
    onSelectTrack(playlist[(currentIndex - 1 + playlist.length) % playlist.length]);
  }, [item, playlist, onSelectTrack]);

  // Keyboard shortcuts when music modal open
  useEffect(() => {
    if (!isOpen || isEmbed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        commitAudioSeek((audioRef.current?.currentTime || 0) - 10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        commitAudioSeek((audioRef.current?.currentTime || 0) + 10);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isEmbed, togglePlay, commitAudioSeek, toggleMute]);

  // Media Session API (lockscreen / Android notification controls)
  useEffect(() => {
    if (!item || !isOpen || typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const cover = item.posterUrl ? parseImageUrl(item.posterUrl) : "";
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: item.title,
        artist: item.artist || "StreamFlow · AuraCine",
        album: item.album || item.category || "Música",
        artwork: cover ? [{ src: cover, sizes: "512x512" }] : [],
      });
      navigator.mediaSession.setActionHandler("play", () => {
        audioRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        audioRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", handlePrev);
      navigator.mediaSession.setActionHandler("nexttrack", handleNext);
      navigator.mediaSession.setActionHandler("seekbackward", (details) => {
        const offset = details.seekOffset || 10;
        commitAudioSeek(Math.max(0, (audioRef.current?.currentTime || 0) - offset));
      });
      navigator.mediaSession.setActionHandler("seekforward", (details) => {
        const offset = details.seekOffset || 10;
        commitAudioSeek((audioRef.current?.currentTime || 0) + offset);
      });
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") {
          commitAudioSeek(details.seekTime);
        }
      });
    } catch {
      // ignore unsupported handlers
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("previoustrack", null);
        navigator.mediaSession.setActionHandler("nexttrack", null);
        navigator.mediaSession.setActionHandler("seekbackward", null);
        navigator.mediaSession.setActionHandler("seekforward", null);
        navigator.mediaSession.setActionHandler("seekto", null);
      } catch {
        // ignore
      }
    };
  }, [item, isOpen, handlePrev, handleNext, commitAudioSeek]);

  // Keep phone lock-screen / OS media flyout playbackState & timeline bar in sync
  useEffect(() => {
    if (!item || !isOpen || typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
      if (
        typeof navigator.mediaSession.setPositionState === "function" &&
        Number.isFinite(duration) &&
        duration > 0 &&
        Number.isFinite(currentTime) &&
        currentTime >= 0 &&
        currentTime <= duration
      ) {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: audioRef.current?.playbackRate || 1,
          position: currentTime,
        });
      }
    } catch {
      // ignore unsupported MediaSession position calls
    }
  }, [item, isOpen, isPlaying, duration, currentTime]);

  // Keep a live native Android notification updated when music plays in background
  useEffect(() => {
    if (!isNativePlatform() || !item || !isOpen) return;
    const MUSIC_NOTIF_ID = 904201;

    const pushBgNotice = () => {
      if (!isPlaying) return;
      void LocalNotifications.schedule({
        notifications: [
          {
            id: MUSIC_NOTIF_ID,
            title: `🎵 ${item.title}`,
            body: `${item.artist || "StreamFlow"} · Reproduciendo en segundo plano`,
            ongoing: true,
            autoCancel: false,
            schedule: { at: new Date(Date.now() + 80) },
          },
        ],
      }).catch(() => {});
    };

    const clearBgNotice = () => {
      void LocalNotifications.cancel({ notifications: [{ id: MUSIC_NOTIF_ID }] }).catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden" && isPlaying) {
        pushBgNotice();
      } else if (document.visibilityState === "visible") {
        clearBgNotice();
      }
    };

    if (isPlaying && document.visibilityState === "hidden") {
      pushBgNotice();
    } else if (!isPlaying) {
      clearBgNotice();
    }

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearBgNotice();
    };
  }, [item, isOpen, isPlaying]);

  if (!item || !isOpen) return null;

  const isSaved = myListIds.includes(item.id);
  const customCover = item.posterUrl ? parseImageUrl(item.posterUrl) : "";
  const coverSrc = !coverFailed && customCover ? customCover : musicVinylCover;
  const displayTime = isScrubbing ? scrubTime : currentTime;
  const bufferedPercent =
    duration > 0 ? Math.min(100, Math.round((bufferedEnd / duration) * 100)) : 0;
  const playedPercent =
    duration > 0 ? Math.min(100, Math.round((displayTime / duration) * 100)) : 0;

  return (
    <>
      {!isEmbed && resolvedUrl && (
        <audio
          ref={audioRef}
          src={resolvedUrl}
          preload={dataSaver ? "none" : "metadata"}
          loop={isLooping}
          onPlay={() => {
            clearAudioTimers();
            setNetworkState("idle");
            setIsPlaying(true);
          }}
          onPlaying={() => {
            clearAudioTimers();
            pendingAudioSeekRef.current = null;
            retryCountRef.current = 0;
            setRetryCountdown(null);
            setNetworkState("idle");
            setIsPlaying(true);
          }}
          onPause={() => {
            if (!isScrubbing && pendingAudioSeekRef.current === null) {
              setIsPlaying(false);
            }
          }}
          onProgress={() => {
            const el = audioRef.current;
            if (!el || el.buffered.length === 0) return;
            try {
              setBufferedEnd(el.buffered.end(el.buffered.length - 1));
            } catch {
              // ignore
            }
          }}
          onWaiting={() => {
            clearAudioTimers();
            setNetworkState(!navigator.onLine ? "offline" : "buffering");
            audioSlowTimerRef.current = setTimeout(() => {
              setNetworkState(!navigator.onLine ? "offline" : "slow");
            }, 2200);
          }}
          onStalled={() => {
            clearAudioTimers();
            setNetworkState(!navigator.onLine ? "offline" : "slow");
          }}
          onSeeked={() => {
            clearAudioTimers();
            pendingAudioSeekRef.current = null;
            setNetworkState("idle");
            if (audioRef.current && wasPlayingAudioRef.current && audioRef.current.paused) {
              audioRef.current.play().catch(() => {});
            }
          }}
          onCanPlay={() => {
            clearAudioTimers();
            retryCountRef.current = 0;
            setRetryCountdown(null);
            setNetworkState(!navigator.onLine ? "offline" : "idle");
            if (audioRef.current && wasPlayingAudioRef.current && audioRef.current.paused) {
              audioRef.current.play().catch(() => {});
            }
          }}
          onTimeUpdate={() => {
            if (!audioRef.current) return;
            const t = audioRef.current.currentTime;
            const dur = Number.isFinite(audioRef.current.duration)
              ? audioRef.current.duration
              : 0;
            if (!isScrubbing) {
              setCurrentTime(t);
            }
            lastKnownAudioTimeRef.current = t;
            if (Math.abs(t - lastSavedRef.current) >= 5) {
              lastSavedRef.current = t;
              saveWatchProgress(item.id, t, undefined, dur > 0 ? dur : undefined);
            }
          }}
          onLoadedMetadata={() => {
            if (audioRef.current) {
              setDuration(audioRef.current.duration);
              audioRef.current.playbackRate = playbackSpeed;
              setAudioError(false);
              if (
                pendingAudioSeekRef.current !== null &&
                Number.isFinite(audioRef.current.duration) &&
                pendingAudioSeekRef.current < audioRef.current.duration - 0.2
              ) {
                try {
                  audioRef.current.currentTime = pendingAudioSeekRef.current;
                  setCurrentTime(pendingAudioSeekRef.current);
                } catch {
                  // ignore
                }
              }
              if (wasPlayingAudioRef.current && audioRef.current.paused) {
                audioRef.current.play().catch(() => {});
              }
            }
          }}
          onError={() => {
            clearAudioTimers();
            if (
              fallbackStage === 0 &&
              fallbackData?.directFallbackUrl &&
              fallbackData.directFallbackUrl !== resolvedUrl
            ) {
              pendingAudioSeekRef.current = lastKnownAudioTimeRef.current || currentTime || 0;
              setFallbackStage(1);
              setResolvedUrl(fallbackData.directFallbackUrl);
              setAudioError(false);
              return;
            }
            if (fallbackStage < 2 && fallbackData?.embedFallbackUrl) {
              setFallbackStage(2);
              setIsEmbed(true);
              setResolvedUrl(fallbackData.embedFallbackUrl);
              setAudioError(false);
              return;
            }
            scheduleAudioBackoff();
          }}
          onEnded={() => {
            if (!isLooping) handleNext();
          }}
        />
      )}

      {/* Floating Mini Player */}
      <AnimatePresence>
        {isMinimized && (
          <motion.div
            initial={{ y: 72, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 72, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-[4.5rem] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-6 sm:w-[400px] z-40 bg-[#0a0a0c]/96 border border-white/16 rounded-2xl p-3 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-3"
            onContextMenu={(e) => e.preventDefault()}
          >
            <div
              className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
              onClick={() => setIsMinimized(false)}
            >
              <div
                className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-white/25 relative animate-vinyl-spin"
                style={{ animationPlayState: isPlaying ? "running" : "paused" }}
              >
                <img
                  src={coverSrc}
                  alt={item.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setCoverFailed(true)}
                  draggable={false}
                />
                <div className="absolute inset-0 m-auto w-2.5 h-2.5 rounded-full bg-black border border-white/75" />
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-extrabold text-white truncate">{item.title}</h4>
                <p className="text-[11px] text-zinc-400 truncate">
                  {item.artist || "Música StreamFlow"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!isEmbed && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-8 h-8 rounded-full accent-btn flex items-center justify-center cursor-pointer"
                  aria-label={isPlaying ? "Pausar" : "Reproducir"}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                title="Expandir"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                title="Cerrar"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Pure-Black Music Player Modal */}
      <div
        className={
          isMinimized
            ? "hidden"
            : "fixed inset-0 z-50 bg-black/94 backdrop-blur-2xl flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        }
        onClick={onClose}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="fixed inset-0 pointer-events-none bg-cover bg-center opacity-16 scale-105"
          style={{ backgroundImage: `url(${musicAmbientBackdrop})` }}
        />
        {customCover && !coverFailed && (
          <div
            className="fixed inset-0 pointer-events-none bg-cover bg-center opacity-18 blur-3xl scale-110"
            style={{ backgroundImage: `url(${customCover})` }}
          />
        )}
        <div className="fixed inset-0 pointer-events-none bg-gradient-to-b from-black/70 via-black/75 to-black" />

        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 18 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 14 }}
          transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl bg-[#09090b]/94 border border-white/15 rounded-3xl p-5 sm:p-7 shadow-[0_28px_100px_rgba(0,0,0,0.96)] space-y-5 relative overflow-hidden backdrop-blur-2xl"
        >
          {/* Ambient Animated Blurred Cover Aura Backdrop */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={coverSrc}
              alt=""
              referrerPolicy="no-referrer"
              className={cn(
                "w-full h-full object-cover scale-125 blur-3xl transition-all duration-1000",
                isPlaying ? "opacity-30 saturate-150" : "opacity-12 saturate-100"
              )}
            />
            <div
              className={cn(
                "absolute -top-24 -left-20 w-72 h-72 rounded-full bg-fuchsia-500/25 blur-3xl transition-opacity duration-700",
                isPlaying ? "opacity-90 animate-pulse" : "opacity-25"
              )}
            />
            <div
              className={cn(
                "absolute -bottom-24 -right-20 w-72 h-72 rounded-full bg-cyan-400/25 blur-3xl transition-opacity duration-700",
                isPlaying ? "opacity-90 animate-pulse" : "opacity-25"
              )}
              style={{ animationDelay: "650ms" }}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/72 to-black/92" />
          </div>

          <div className="relative z-10 space-y-5">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-zinc-200">
                <Music className="w-4 h-4 text-white" />
                <span className="text-xs font-extrabold uppercase tracking-wider">
                  Música
                </span>
                <ShieldCheck className="w-3.5 h-3.5 text-zinc-500" />
              </div>

              <div className="flex items-center gap-1.5">
                {!isEmbed && (
                  <button
                    type="button"
                    onClick={toggleDataSaver}
                    className={cn(
                      "h-8 px-2.5 rounded-full border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors",
                      dataSaver
                        ? "bg-white border-white text-black"
                        : "bg-white/6 border-white/10 text-zinc-400 hover:text-white"
                    )}
                    title="Ahorro de datos para red lenta"
                  >
                    <Zap className="w-3 h-3" />
                    <span className="hidden xs:inline">{dataSaver ? "Ahorro" : "HD"}</span>
                  </button>
                )}

                {servers.length > 1 && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowServers(!showServers)}
                      className="h-8 px-2.5 rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-zinc-200" />
                    </button>
                    {showServers && (
                      <div className="absolute right-0 top-full mt-2 w-44 bg-[#0a0a0c] border border-white/14 rounded-2xl overflow-hidden shadow-2xl z-30">
                        {servers.map((srv, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setServerIndex(idx);
                              setShowServers(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-xs font-bold cursor-pointer hover:bg-white/10 ${
                              idx === serverIndex ? "text-white bg-white/12" : "text-zinc-300"
                            }`}
                          >
                            {srv.name || `Servidor ${idx + 1}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsMinimized(true)}
                  className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/14 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                  title="Minimizar"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/14 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Vinyl vs Queue vs Info vs Playlist */}
            {isResolving ? (
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <RefreshCw className="w-8 h-8 text-white animate-spin" />
                <span className="text-xs font-semibold text-zinc-400">
                  Conectando audio...
                </span>
              </div>
            ) : isEmbed && resolvedUrl ? (
              <div className="aspect-video w-full rounded-2xl overflow-hidden border border-white/12 bg-black">
                <iframe
                  src={resolvedUrl}
                  title={item.title}
                  className="w-full h-full border-0"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="autoplay; encrypted-media; picture-in-picture"
                />
              </div>
            ) : activePanel === "queue" ? (
              <div className="space-y-3 h-[280px] flex flex-col">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    A continuación ({playlist.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePanel("none")}
                    className="text-xs text-zinc-300 hover:text-white font-bold cursor-pointer"
                  >
                    Ver vinilo
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                  {playlist.map((track, i) => {
                    const active = track.id === item.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          onSelectTrack(track);
                          setActivePanel("none");
                        }}
                        className={cn(
                          "w-full flex items-center gap-3 p-2 rounded-xl text-left cursor-pointer border transition-colors",
                          active
                            ? "bg-white/12 border-white/45 text-white"
                            : "bg-black/50 border-white/6 text-zinc-300 hover:bg-white/8"
                        )}
                      >
                        <span className="w-5 text-[11px] font-mono text-zinc-500 text-center">
                          {i + 1}
                        </span>
                        <img
                          src={parseImageUrl(track.posterUrl) || musicVinylCover}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = musicVinylCover;
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold truncate">{track.title}</p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {track.artist || "Música"}
                          </p>
                        </div>
                        {active && <Play className="w-3.5 h-3.5 text-white fill-current shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : activePanel === "info" ? (
              <div className="space-y-4 h-[280px] overflow-y-auto custom-scrollbar p-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Información de la pista
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePanel("none")}
                    className="text-xs text-zinc-300 hover:text-white font-bold cursor-pointer"
                  >
                    Ver vinilo
                  </button>
                </div>
                <div className="space-y-3 bg-black/60 border border-white/10 rounded-2xl p-4 text-xs">
                  <div className="flex justify-between gap-4">
                    <span className="text-zinc-500">Título</span>
                    <span className="text-white font-bold text-right">{item.title}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-zinc-500">Artista</span>
                    <span className="text-zinc-200 font-semibold">{item.artist || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-zinc-500">Álbum</span>
                    <span className="text-zinc-200">{item.album || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-zinc-500">Año</span>
                    <span className="text-zinc-200 font-mono">{item.year || "—"}</span>
                  </div>
                  {item.description && (
                    <p className="pt-2 border-t border-white/8 text-zinc-400 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>
            ) : activePanel === "playlist" ? (
              <div className="space-y-3 h-[280px] flex flex-col">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Guardar en lista
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePanel("none")}
                    className="text-xs text-zinc-300 hover:text-white font-bold cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1.5">
                  {playlists.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        createPlaylist("Favoritas", item.id);
                        setActivePanel("none");
                      }}
                      className="w-full p-4 rounded-2xl border border-dashed border-white/25 text-xs font-bold text-zinc-200 hover:bg-white/6 cursor-pointer"
                    >
                      + Crear mi primera lista ("Favoritas")
                    </button>
                  ) : (
                    playlists.map((pl) => {
                      const exists = pl.trackIds.includes(item.id);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => toggleTrackInPlaylist(pl.id, item.id)}
                          className="w-full flex items-center justify-between p-3 rounded-2xl bg-black/60 hover:bg-white/8 border border-white/10 text-xs font-bold text-white cursor-pointer"
                        >
                          <span>
                            {pl.name}{" "}
                            <span className="text-zinc-500 font-normal">
                              ({pl.trackIds.length})
                            </span>
                          </span>
                          {exists && <Check className="w-4 h-4 text-white" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* Spinning Neon Vinyl Visualizer */
              <div className="flex flex-col items-center justify-center py-2 gap-5">
                <div className="relative">
                  {/* Expanding pulse rings while playing */}
                  {isPlaying && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute -inset-4 rounded-full border border-fuchsia-400/45 animate-ping"
                        style={{ animationDuration: "2.4s" }}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -inset-7 rounded-full border border-cyan-400/30 animate-ping"
                        style={{ animationDuration: "3.1s", animationDelay: "550ms" }}
                      />
                    </>
                  )}
                  {/* Glowing neon gradient aura ring */}
                  <div
                    className={cn(
                      "absolute -inset-2.5 rounded-full blur-md transition-opacity duration-700 bg-gradient-to-tr from-fuchsia-500 via-cyan-400 to-amber-400",
                      isPlaying ? "opacity-80 animate-vinyl-spin" : "opacity-15"
                    )}
                    style={{ animationPlayState: isPlaying ? "running" : "paused", animationDuration: "6s" }}
                  />
                  <div
                    className="w-48 h-48 sm:w-56 sm:h-56 rounded-full bg-[#050507] border-2 border-white/25 p-4 shadow-[0_0_55px_rgba(168,85,247,0.35)] relative flex items-center justify-center animate-vinyl-spin"
                    style={{ animationPlayState: isPlaying ? "running" : "paused" }}
                  >
                    <div className="absolute inset-2.5 rounded-full border border-white/14 pointer-events-none" />
                    <div className="absolute inset-6 rounded-full border border-cyan-300/15 pointer-events-none" />
                    <div className="absolute inset-10 rounded-full border border-fuchsia-300/22 pointer-events-none" />
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-2 border-white/45 relative shadow-2xl">
                      <img
                        src={coverSrc}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={() => setCoverFailed(true)}
                        draggable={false}
                      />
                      <div className="absolute inset-0 m-auto w-4 h-4 rounded-full bg-black border-2 border-white/90 shadow-inner" />
                    </div>
                  </div>
                </div>

                {/* Reactive 18-Bar Neon Frequency Spectrum Visualizer */}
                <div className="flex items-end justify-center gap-1 sm:gap-1.5 h-10 px-3">
                  {[
                    { d: 0, h: "h-6" },
                    { d: 90, h: "h-8" },
                    { d: 180, h: "h-10" },
                    { d: 45, h: "h-7" },
                    { d: 150, h: "h-9" },
                    { d: 240, h: "h-10" },
                    { d: 120, h: "h-7" },
                    { d: 30, h: "h-9" },
                    { d: 210, h: "h-10" },
                    { d: 75, h: "h-8" },
                    { d: 195, h: "h-10" },
                    { d: 15, h: "h-7" },
                    { d: 165, h: "h-9" },
                    { d: 255, h: "h-8" },
                    { d: 105, h: "h-10" },
                    { d: 60, h: "h-6" },
                    { d: 225, h: "h-8" },
                    { d: 135, h: "h-5" },
                  ].map((bar, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        "w-1.5 rounded-full bg-gradient-to-t from-fuchsia-500 via-cyan-300 to-white transition-all duration-300 shadow-[0_0_10px_rgba(34,211,238,0.55)]",
                        isPlaying ? `${bar.h} animate-eq-bar` : "h-1.5 opacity-25 shadow-none"
                      )}
                      style={isPlaying ? { animationDelay: `${bar.d}ms` } : undefined}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Slow / Offline / Auto-retry Notice */}
            {!audioError &&
              !isResolving &&
              !isEmbed &&
              (networkState === "slow" || networkState === "offline" || retryCountdown !== null) && (
                <div className="p-3 rounded-2xl bg-[#111114] border border-white/14 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-zinc-200">
                    {networkState === "offline" ? (
                      <WifiOff className="w-4 h-4 text-red-400 shrink-0" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-white animate-spin shrink-0" />
                    )}
                    <span>
                      {retryCountdown !== null
                        ? `Reintentando audio en ${retryCountdown}s...`
                        : networkState === "offline"
                        ? "Sin conexión a internet."
                        : "Red lenta. Cargando audio..."}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      retryCountRef.current = 0;
                      setRetryCountdown(null);
                      pendingAudioSeekRef.current = lastKnownAudioTimeRef.current || currentTime;
                      wasPlayingAudioRef.current = true;
                      audioRef.current?.load();
                    }}
                    className="px-3 py-1 rounded-lg accent-bg accent-fg font-bold cursor-pointer shrink-0"
                  >
                    Reintentar
                  </button>
                </div>
              )}

            {/* Error Notice */}
            {audioError && !isResolving && (
              <div className="p-3 rounded-2xl bg-[#111114] border border-white/25 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-zinc-200">
                  <AlertCircle className="w-4 h-4 text-zinc-200 shrink-0" />
                  <span>No se pudo reproducir desde esta fuente.</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {servers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setServerIndex((prev) => (prev + 1) % servers.length)}
                      className="px-3 py-1 rounded-lg accent-bg accent-fg font-bold cursor-pointer"
                    >
                      Probar otro
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAudioError(false);
                      retryCountRef.current = 0;
                      audioRef.current?.load();
                    }}
                    className="px-3 py-1 rounded-lg bg-white/10 text-white font-bold cursor-pointer"
                  >
                    Reintentar
                  </button>
                </div>
              </div>
            )}

            {/* Track Meta */}
            <div className="text-center space-y-1">
              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {item.title}
              </h3>
              <p className="text-xs sm:text-sm font-medium text-zinc-400">
                {item.artist || "Música"}
                {item.album ? ` · ${item.album}` : ` · ${item.category || "Audio"}`}
                {sleepRemainingSec !== null
                  ? ` · Apagado en ${Math.ceil(sleepRemainingSec / 60)}m`
                  : ""}
              </p>
            </div>

            {/* Scrubber & Controls */}
            {!isEmbed && (
              <>
                <div className="space-y-1.5">
                  <div className="relative h-4 flex items-center">
                    <div className="absolute inset-x-0 h-1 rounded-full bg-white/14 overflow-hidden pointer-events-none">
                      <div
                        className="h-full bg-white/28 transition-all duration-300"
                        style={{ width: `${bufferedPercent}%` }}
                      />
                    </div>
                    <div
                      className="absolute left-0 h-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 via-cyan-400 to-white pointer-events-none shadow-[0_0_12px_rgba(34,211,238,0.65)]"
                      style={{ width: `${playedPercent}%` }}
                    />
                    <input
                      type="range"
                      min="0"
                      max={duration || 100}
                      step="0.1"
                      value={displayTime}
                      onPointerDown={() => {
                        setIsScrubbing(true);
                        setScrubTime(currentTime);
                      }}
                      onMouseDown={() => {
                        setIsScrubbing(true);
                        setScrubTime(currentTime);
                      }}
                      onTouchStart={() => {
                        setIsScrubbing(true);
                        setScrubTime(currentTime);
                      }}
                      onChange={handleSeek}
                      onPointerUp={() => {
                        if (isScrubbing) {
                          setIsScrubbing(false);
                          commitAudioSeek(scrubTime);
                        }
                      }}
                      onMouseUp={() => {
                        if (isScrubbing) {
                          setIsScrubbing(false);
                          commitAudioSeek(scrubTime);
                        }
                      }}
                      onTouchEnd={() => {
                        if (isScrubbing) {
                          setIsScrubbing(false);
                          commitAudioSeek(scrubTime);
                        }
                      }}
                      className="relative z-10 w-full h-4 bg-transparent appearance-none cursor-pointer"
                      aria-label="Progreso de la canción"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                    <span>{formatTime(displayTime)}</span>
                    <span>{formatTime(duration)}</span>
                  </div>
                </div>

                {/* Main Transport */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsShuffling(!isShuffling)}
                    className={`p-2 rounded-full transition-colors cursor-pointer ${
                      isShuffling ? "text-black bg-white" : "text-zinc-500 hover:text-white"
                    }`}
                    title="Aleatorio"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={playlist.length <= 1}
                    className="p-2 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    title="Anterior"
                  >
                    <SkipBack className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-14 h-14 rounded-full accent-btn flex items-center justify-center transition-transform ring-2 ring-white/40 active:scale-95 cursor-pointer"
                    title={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
                  >
                    {isPlaying ? (
                      <Pause className="w-6 h-6 fill-current" />
                    ) : (
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={playlist.length <= 1}
                    className="p-2 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                    title="Siguiente"
                  >
                    <SkipForward className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsLooping(!isLooping)}
                    className={`p-2 rounded-full transition-colors cursor-pointer ${
                      isLooping ? "text-black bg-white" : "text-zinc-500 hover:text-white"
                    }`}
                    title="Repetir"
                  >
                    <Repeat className="w-4 h-4" />
                  </button>
                </div>

                {/* Extra Controls Bar: Volume, Speed, Sleep, Queue, Playlist, Info, Fav */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                  <div className="flex items-center gap-2 text-zinc-400">
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="hover:text-white cursor-pointer"
                      title="Silenciar (M)"
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={volume}
                      onChange={handleVolumeChange}
                      className="w-20 sm:w-24 h-1 bg-white/20 rounded-full appearance-none cursor-pointer"
                      aria-label="Volumen"
                    />
                  </div>

                  <div className="flex items-center gap-1">
                    {/* Speed */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSpeedMenu(!showSpeedMenu);
                          setShowSleepMenu(false);
                        }}
                        className="h-8 px-2 rounded-lg text-[11px] font-bold text-zinc-300 hover:text-white hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                        title="Velocidad"
                      >
                        <Gauge className="w-3.5 h-3.5" />
                        <span>{playbackSpeed}x</span>
                      </button>
                      {showSpeedMenu && (
                        <div className="absolute right-0 bottom-full mb-2 bg-[#0a0a0c] border border-white/15 rounded-xl p-1 shadow-2xl min-w-[68px] space-y-0.5 z-30">
                          {AUDIO_SPEEDS.map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => {
                                setPlaybackSpeed(spd);
                                if (audioRef.current) audioRef.current.playbackRate = spd;
                                setShowSpeedMenu(false);
                              }}
                              className={`w-full text-left px-2 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                                playbackSpeed === spd
                                  ? "accent-bg accent-fg"
                                  : "text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              {spd}x
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Sleep Timer */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSleepMenu(!showSleepMenu);
                          setShowSpeedMenu(false);
                        }}
                        className={cn(
                          "w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors",
                          sleepMinutes > 0
                            ? "text-black bg-white"
                            : "text-zinc-400 hover:text-white hover:bg-white/10"
                        )}
                        title="Temporizador de apagado"
                      >
                        <Moon className="w-3.5 h-3.5" />
                      </button>
                      {showSleepMenu && (
                        <div className="absolute right-0 bottom-full mb-2 bg-[#0a0a0c] border border-white/15 rounded-xl p-1 shadow-2xl min-w-[92px] space-y-0.5 z-30">
                          {SLEEP_OPTIONS.map((mins) => (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => {
                                setSleepMinutes(mins);
                                setShowSleepMenu(false);
                              }}
                              className={`w-full text-left px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                                sleepMinutes === mins
                                  ? "accent-bg accent-fg"
                                  : "text-zinc-300 hover:bg-white/10"
                              }`}
                            >
                              {mins === 0 ? "Desactivado" : `${mins} min`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActivePanel((p) => (p === "queue" ? "none" : "queue"))}
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer",
                        activePanel === "queue"
                          ? "accent-bg accent-fg"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title="Cola de reproducción"
                    >
                      <ListMusic className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActivePanel((p) => (p === "playlist" ? "none" : "playlist"))}
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer",
                        activePanel === "playlist"
                          ? "accent-bg accent-fg"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title="Guardar en lista"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActivePanel((p) => (p === "info" ? "none" : "info"))}
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer",
                        activePanel === "info"
                          ? "accent-bg accent-fg"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title="Información"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>

                    {onShareToFriend && (
                      <button
                        type="button"
                        onClick={() => onShareToFriend(item)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                        title="Enviar a amigo"
                        aria-label="Enviar canción a amigo"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleMyList(item.id)}
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer",
                        isSaved
                          ? "text-white bg-white/16"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title={isSaved ? "En Favoritos" : "Favorito"}
                    >
                      <Heart className={cn("w-3.5 h-3.5", isSaved && "fill-current")} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </>
  );
}
