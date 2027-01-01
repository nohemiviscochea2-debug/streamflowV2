import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Settings,
  RefreshCw,
  AlertCircle,
  RotateCcw,
  RotateCw,
  Gauge,
  PictureInPicture2,
  ShieldCheck,
  WifiOff,
  History,
  X,
  Zap,
  SkipForward,
  SlidersHorizontal,
  Languages,
  Subtitles,
  Upload,
  Lock,
  Unlock,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Hls from "hls.js";
import { formatTime, parseImageUrl } from "@/src/lib/utils";
import { resolveSecureMediaSource, ResolvedMediaSource } from "@/src/lib/mediaSecurity";
import { useNetworkQuality } from "@/src/hooks/useNetworkQuality";
import { getProfilePlayerPrefs, saveProfilePlayerPrefs } from "@/src/lib/profiles";
import { SubtitleCue, parseSubtitles, getActiveSubtitleCue } from "@/src/lib/subtitles";
import { reportPlayerError } from "@/src/lib/telemetry";
import { ContentItem, Server, UserProgress } from "@/src/types";

const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

type NetworkBufferState = "idle" | "buffering" | "slow" | "offline";

interface HlsQualityLevel {
  index: number;
  label: string;
  height: number;
}

interface ContinueWatchingEntry {
  item: ContentItem;
  progress: UserProgress;
}

interface VideoPlayerProps {
  servers: Server[];
  onProgress?: (time: number, duration?: number) => void;
  startTime?: number;
  title?: string;
  nextEpisodeTitle?: string;
  onNextEpisode?: () => void;
  continueWatchingItems?: ContinueWatchingEntry[];
  activeContentId?: string;
  onResumeItem?: (item: ContentItem) => void;
  onDismissContinueItem?: (contentId: string) => void;
  onActiveServerChange?: (rawUrl: string) => void;
}

interface HlsAudioTrackOption {
  id: number;
  name: string;
  lang: string;
}

export default function VideoPlayer({
  servers,
  onProgress,
  startTime = 0,
  title,
  nextEpisodeTitle,
  onNextEpisode,
  continueWatchingItems = [],
  activeContentId,
  onResumeItem,
  onDismissContinueItem,
  onActiveServerChange,
}: VideoPlayerProps) {
  const { online, isSlowConnection, networkMode, dataSaver, toggleDataSaver, setNetworkMode } =
    useNetworkQuality();

  const [currentServerIndex, setCurrentServerIndex] = useState(0);
  const [resolvedUrl, setResolvedUrl] = useState("");
  const [isEmbed, setIsEmbed] = useState(false);
  const [isHls, setIsHls] = useState(false);
  const [fallbackData, setFallbackData] = useState<ResolvedMediaSource | null>(null);
  const [fallbackStage, setFallbackStage] = useState<number>(0);
  const [isResolving, setIsResolving] = useState(false);

  // Clean playback mode: hide custom cursors, tap circles, seasonal particles & prompts while watching video
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.watchingVideo = "true";
    return () => {
      delete document.documentElement.dataset.watchingVideo;
    };
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubTime, setScrubTime] = useState(0);

  const initialPrefs = useRef(getProfilePlayerPrefs());
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(initialPrefs.current.playbackRate || 1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const [showContinueDrawer, setShowContinueDrawer] = useState(false);
  const [isPlayerLocked, setIsPlayerLocked] = useState(false);
  const [showUnlockHint, setShowUnlockHint] = useState(false);
  const unlockHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revealUnlockHint = useCallback(() => {
    setShowUnlockHint(true);
    if (unlockHintTimerRef.current) clearTimeout(unlockHintTimerRef.current);
    unlockHintTimerRef.current = setTimeout(() => {
      setShowUnlockHint(false);
    }, 3200);
  }, []);

  const handleLockPlayer = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      setShowServerMenu(false);
      setShowContinueDrawer(false);
      setShowSpeedMenu(false);
      setShowQualityMenu(false);
      setShowAudioMenu(false);
      setShowSubtitleMenu(false);
      setIsPlayerLocked(true);
      revealUnlockHint();
    },
    [revealUnlockHint]
  );

  const handleUnlockPlayer = useCallback((e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (unlockHintTimerRef.current) clearTimeout(unlockHintTimerRef.current);
    setIsPlayerLocked(false);
    setShowUnlockHint(false);
    setShowControls(true);
  }, []);

  useEffect(() => {
    return () => {
      if (unlockHintTimerRef.current) clearTimeout(unlockHintTimerRef.current);
    };
  }, []);

  // HLS Quality Levels & Audio Tracks
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevel[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1); // -1 = Auto
  const [hlsAudioTracks, setHlsAudioTracks] = useState<HlsAudioTrackOption[]>([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState<number>(0);

  // Authorized local/parsed subtitles with sync offset
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [subtitleLabel, setSubtitleLabel] = useState<string>("");
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(
    initialPrefs.current.subtitleLang !== "off"
  );
  const [subtitleOffset, setSubtitleOffset] = useState<number>(
    initialPrefs.current.subtitleOffset || 0
  );
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const subtitleFileRef = useRef<HTMLInputElement>(null);

  // Slow network banner dismissal
  const [dismissedSlowHint, setDismissedSlowHint] = useState(false);

  // Exponential backoff retry state
  const [retryCountdown, setRetryCountdown] = useState<number | null>(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Next Episode countdown overlay
  const [nextCountdown, setNextCountdown] = useState<number | null>(null);
  const nextDismissedRef = useRef(false);

  // Buffering / slow internet detection
  const [bufferState, setBufferState] = useState<NetworkBufferState>(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "idle"
  );

  // In-player resume prompt
  const [resumePromptTime, setResumePromptTime] = useState<number | null>(() =>
    startTime > 5 ? Math.floor(startTime) : null
  );
  const resumePromptAnsweredRef = useRef(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoRecoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastSavedTimeRef = useRef<number>(0);
  const lastKnownTimeRef = useRef<number>(0);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const inFlightSeekTargetRef = useRef<{ time: number; at: number } | null>(null);
  const wasPlayingBeforeSeekRef = useRef<boolean>(false);

  const currentServer = servers?.[currentServerIndex] || {
    name: "Servidor Principal",
    url: "",
  };
  const serversKey = (servers || []).map((s) => `${s.name}:${s.url}`).join("|");

  const clearStallTimers = useCallback(() => {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
    if (autoRecoverTimerRef.current) {
      clearTimeout(autoRecoverTimerRef.current);
      autoRecoverTimerRef.current = null;
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!resumePromptAnsweredRef.current && startTime > 5) {
      setResumePromptTime(Math.floor(startTime));
    }
  }, [startTime]);

  useEffect(() => {
    setCurrentServerIndex(0);
    resumePromptAnsweredRef.current = false;
    setResumePromptTime(startTime > 5 ? Math.floor(startTime) : null);
    lastKnownTimeRef.current = 0;
    pendingSeekTimeRef.current = null;
    inFlightSeekTargetRef.current = null;
    retryCountRef.current = 0;
    setRetryCountdown(null);
    nextDismissedRef.current = false;
    setNextCountdown(null);
    setBufferedEnd(0);
  }, [serversKey]);

  // Listen to connectivity changes
  useEffect(() => {
    if (!online) {
      clearStallTimers();
      setBufferState("offline");
    } else {
      setBufferState((prev) => (prev === "offline" ? "buffering" : prev));
      const el = videoRef.current;
      if (el && !isEmbed && resolvedUrl && bufferState === "offline") {
        pendingSeekTimeRef.current = lastKnownTimeRef.current || el.currentTime || 0;
        wasPlayingBeforeSeekRef.current = true;
        if (hlsRef.current) {
          hlsRef.current.startLoad(pendingSeekTimeRef.current);
        } else {
          el.load();
        }
      }
    }
  }, [online]);

  // Resolve protected token URL whenever server changes
  useEffect(() => {
    let active = true;
    const rawUrl = currentServer.url || "";

    if (!rawUrl.trim()) {
      setResolvedUrl("");
      setIsEmbed(false);
      setIsHls(false);
      setFallbackData(null);
      setFallbackStage(0);
      setIsResolving(false);
      setBufferState("idle");
      return;
    }

    setIsResolving(true);
    setHasError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setBufferedEnd(0);
    setFallbackStage(0);
    setHlsLevels([]);
    setSelectedQuality(-1);
    setHlsAudioTracks([]);
    setSelectedAudioTrack(0);
    retryCountRef.current = 0;
    setRetryCountdown(null);
    setBufferState(!online ? "offline" : "idle");
    clearStallTimers();
    onActiveServerChange?.(rawUrl);

    resolveSecureMediaSource(rawUrl, "video")
      .then((res) => {
        if (!active) return;
        setFallbackData(res);
        setResolvedUrl(res.url);
        setIsEmbed(res.mode === "embed");
        setIsHls(Boolean(res.isHls));
      })
      .catch(() => {
        if (!active) return;
        setHasError(true);
      })
      .finally(() => {
        if (active) setIsResolving(false);
      });

    return () => {
      active = false;
    };
  }, [currentServerIndex, currentServer.url, clearStallTimers]);

  // Attach HLS.js with dataSaver adaptive tuning
  useEffect(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const videoEl = videoRef.current;
    if (!videoEl || isEmbed || !resolvedUrl) return;

    const looksLikeHls = isHls || /\.m3u8(\?|#|$)/i.test(resolvedUrl);
    if (!looksLikeHls) return;

    if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = resolvedUrl;
      return;
    }

    if (Hls.isSupported()) {
      const isUltra = networkMode === "ultra";
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startLevel: isUltra ? 0 : -1,
        maxBufferLength: isUltra ? 52 : dataSaver ? 28 : 36,
        maxMaxBufferLength: isUltra ? 110 : dataSaver ? 55 : 60,
        backBufferLength: isUltra ? 30 : 60,
        maxBufferHole: isUltra ? 1.5 : 0.5,
        fragLoadingMaxRetry: isUltra ? 8 : 4,
        manifestLoadingMaxRetry: isUltra ? 6 : 3,
        abrEwmaDefaultEstimate: isUltra ? 140000 : dataSaver ? 350000 : 1200000,
        abrBandWidthFactor: isUltra ? 0.6 : 0.9,
        capLevelToPlayerSize: true,
      });
      hlsRef.current = hls;
      hls.loadSource(resolvedUrl);
      hls.attachMedia(videoEl);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const levels: HlsQualityLevel[] = (data.levels || [])
          .map((lvl, idx) => ({
            index: idx,
            height: lvl.height || 0,
            label: lvl.height ? `${lvl.height}p` : `Nivel ${idx + 1}`,
          }))
          .filter((lvl) => lvl.height > 0);
        setHlsLevels(levels);

        if (isUltra && levels.length > 0) {
          const capLevel = levels.reduce(
            (best, lvl) =>
              lvl.height <= 360 && lvl.height >= best.height ? lvl : best,
            levels[0]
          );
          if (capLevel) {
            hls.autoLevelCapping = capLevel.index;
            hls.currentLevel = capLevel.index;
          }
        } else if (dataSaver && levels.length > 0) {
          const capLevel = levels.reduce(
            (best, lvl) =>
              lvl.height <= 480 && lvl.height >= best.height ? lvl : best,
            levels[0]
          );
          if (capLevel) {
            hls.autoLevelCapping = capLevel.index;
          }
        } else {
          hls.autoLevelCapping = -1;
        }

        // Apply saved preferred quality if available
        const prefQ = initialPrefs.current.preferredQuality;
        if (prefQ && prefQ !== "auto" && levels.length > 0) {
          const match = levels.find((l) => l.label === prefQ);
          if (match) {
            hls.currentLevel = match.index;
            setSelectedQuality(match.index);
          }
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event, data) => {
        const tracks: HlsAudioTrackOption[] = (data.audioTracks || []).map((t, idx) => ({
          id: idx,
          name: t.name || t.lang || `Audio ${idx + 1}`,
          lang: t.lang || "",
        }));
        setHlsAudioTracks(tracks);
        if (tracks.length > 0) {
          const prefLang = (initialPrefs.current.audioLang || "").toLowerCase();
          const preferred = prefLang
            ? tracks.find((t) => t.lang.toLowerCase().startsWith(prefLang))
            : undefined;
          if (preferred) {
            hls.audioTrack = preferred.id;
            setSelectedAudioTrack(preferred.id);
          } else {
            setSelectedAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : 0);
          }
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setBufferState(!navigator.onLine ? "offline" : "slow");
          if (data.fatal) {
            scheduleBackoffRetry(() => {
              hls.startLoad(lastKnownTimeRef.current || 0);
            });
          }
        } else if (data.fatal) {
          hls.destroy();
          setHasError(true);
          if (activeContentId) {
            void reportPlayerError({
              contentId: activeContentId,
              contentTitle: title,
              serverName: currentServer.name,
              errorCode: String(data.details || "HLS_FATAL"),
              message: `Error fatal de transmisión HLS (${data.type})`,
            });
          }
        }
      });
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [resolvedUrl, isEmbed, isHls, dataSaver, networkMode]);

  // Apply manual HLS quality selection dynamically
  const handleQualitySelect = (levelIndex: number) => {
    setSelectedQuality(levelIndex);
    setShowQualityMenu(false);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    const rawLabel =
      levelIndex === -1
        ? "auto"
        : hlsLevels.find((l) => l.index === levelIndex)?.label || "auto";
    const allowedQualities = ["auto", "1080p", "720p", "480p", "360p"] as const;
    const normalized = (allowedQualities as readonly string[]).includes(rawLabel)
      ? (rawLabel as (typeof allowedQualities)[number])
      : "auto";
    void saveProfilePlayerPrefs({ preferredQuality: normalized });
  };

  const handleAudioTrackSelect = (trackId: number) => {
    setSelectedAudioTrack(trackId);
    setShowAudioMenu(false);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
    }
    const track = hlsAudioTracks.find((t) => t.id === trackId);
    if (track?.lang) {
      void saveProfilePlayerPrefs({ audioLang: track.lang });
    }
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setSubtitleError("El archivo de subtítulos supera 2 MB.");
      return;
    }
    try {
      const text = await file.text();
      const cues = parseSubtitles(text);
      if (cues.length === 0) {
        setSubtitleError("Formato no reconocido. Usa archivos .vtt o .srt válidos.");
        return;
      }
      setSubtitleError(null);
      setSubtitleCues(cues);
      setSubtitleLabel(file.name.slice(0, 32));
      setSubtitlesEnabled(true);
      void saveProfilePlayerPrefs({ subtitleLang: "custom" });
    } catch {
      setSubtitleError("No se pudo leer el archivo de subtítulos.");
    }
  };

  const handleSubtitleOffsetChange = (nextOffset: number) => {
    const clamped = Math.max(-10, Math.min(10, Math.round(nextOffset * 2) / 2));
    setSubtitleOffset(clamped);
    void saveProfilePlayerPrefs({ subtitleOffset: clamped });
  };

  // Exponential backoff auto-retry (up to 3 attempts)
  const scheduleBackoffRetry = useCallback(
    (action: () => void) => {
      if (!navigator.onLine) {
        setBufferState("offline");
        return;
      }
      if (retryCountRef.current >= 3) {
        setRetryCountdown(null);
        setHasError(true);
        if (activeContentId) {
          void reportPlayerError({
            contentId: activeContentId,
            contentTitle: title,
            serverName: currentServer.name,
            errorCode: "RETRY_EXHAUSTED",
            message: "Se agotaron los 3 reintentos automáticos de reproducción.",
          });
        }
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
          action();
          return;
        }
        setRetryCountdown(remaining);
        retryTimerRef.current = setTimeout(tick, 1000);
      };
      retryTimerRef.current = setTimeout(tick, 1000);
    },
    []
  );

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      clearStallTimers();
    };
  }, [clearStallTimers]);

  // Next episode countdown tick
  useEffect(() => {
    if (nextCountdown === null || !onNextEpisode) return;
    if (nextCountdown <= 0) {
      setNextCountdown(null);
      onNextEpisode();
      return;
    }
    const timer = setTimeout(() => {
      setNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [nextCountdown, onNextEpisode]);

  // Media Session API for Android/APK & desktop lockscreen controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || isEmbed) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title || "StreamFlow",
        artist: "StreamFlow · AuraCine",
      });
      navigator.mediaSession.setActionHandler("play", () => {
        videoRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        videoRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler("seekbackward", () => {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        }
      });
      navigator.mediaSession.setActionHandler("seekforward", () => {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.min(
            videoRef.current.duration || Infinity,
            videoRef.current.currentTime + 10
          );
        }
      });
    } catch {
      // ignore unsupported handlers
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler("play", null);
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("seekbackward", null);
        navigator.mediaSession.setActionHandler("seekforward", null);
      } catch {
        // ignore
      }
    };
  }, [title, isEmbed]);

  const recoverPlaybackFromCurrentTime = useCallback(() => {
    const el = videoRef.current;
    if (!el || isEmbed) return;

    const target =
      pendingSeekTimeRef.current ??
      (lastKnownTimeRef.current > 0 ? lastKnownTimeRef.current : el.currentTime);

    setHasError(false);
    setRetryCountdown(null);
    retryCountRef.current = 0;
    setBufferState(!navigator.onLine ? "offline" : "buffering");
    wasPlayingBeforeSeekRef.current = true;
    pendingSeekTimeRef.current = target;

    if (
      fallbackStage === 0 &&
      fallbackData?.directFallbackUrl &&
      fallbackData.directFallbackUrl !== resolvedUrl
    ) {
      setFallbackStage(1);
      setResolvedUrl(fallbackData.directFallbackUrl);
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.startLoad(target);
      el.play().catch(() => {});
      return;
    }

    el.load();
  }, [isEmbed, fallbackStage, fallbackData, resolvedUrl]);

  const scheduleStallDetection = useCallback(
    (immediateSlow: boolean) => {
      clearStallTimers();
      if (!navigator.onLine) {
        setBufferState("offline");
        return;
      }

      setBufferState(immediateSlow ? "slow" : "buffering");

      if (!immediateSlow) {
        slowTimerRef.current = setTimeout(() => {
          setBufferState((prev) => {
            if (prev === "idle") return prev;
            return !navigator.onLine ? "offline" : "slow";
          });
        }, 2000);
      }

      autoRecoverTimerRef.current = setTimeout(() => {
        const el = videoRef.current;
        if (!el || el.readyState >= 3) return;
        if (
          fallbackStage === 0 &&
          fallbackData?.directFallbackUrl &&
          fallbackData.directFallbackUrl !== resolvedUrl
        ) {
          pendingSeekTimeRef.current =
            pendingSeekTimeRef.current ?? lastKnownTimeRef.current ?? el.currentTime;
          wasPlayingBeforeSeekRef.current =
            wasPlayingBeforeSeekRef.current || !el.paused || isPlaying;
          setFallbackStage(1);
          setResolvedUrl(fallbackData.directFallbackUrl);
        }
      }, 5500);
    },
    [clearStallTimers, fallbackStage, fallbackData, resolvedUrl, isPlaying]
  );

  const togglePlay = useCallback(() => {
    if (isEmbed || !videoRef.current) return;
    if (isPlaying && !videoRef.current.paused) {
      wasPlayingBeforeSeekRef.current = false;
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      wasPlayingBeforeSeekRef.current = true;
      videoRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [isEmbed, isPlaying]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    videoRef.current.muted = nextMuted;
  }, [isMuted]);

  const commitSeek = useCallback(
    (targetTime: number, forcePlay = false) => {
      const el = videoRef.current;
      if (!el || isEmbed) return;

      const maxDuration =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration - 0.1 : Infinity;
      const clamped = Math.max(0, Math.min(maxDuration, targetTime));

      const shouldResume =
        forcePlay || wasPlayingBeforeSeekRef.current || !el.paused || isPlaying;
      wasPlayingBeforeSeekRef.current = shouldResume;
      pendingSeekTimeRef.current = clamped;
      lastKnownTimeRef.current = clamped;
      inFlightSeekTargetRef.current = { time: clamped, at: Date.now() };

      setCurrentTime(clamped);
      setScrubTime(clamped);
      scheduleStallDetection(false);

      try {
        el.currentTime = clamped;
        if (shouldResume && el.paused) {
          el.play().catch(() => {});
        }
      } catch {
        // deferred seek handled in onLoadedMetadata
      }
    },
    [isEmbed, isPlaying, scheduleStallDetection]
  );

  const handleSkip = useCallback(
    (seconds: number) => {
      const el = videoRef.current;
      if (!el || isEmbed) return;
      const recentInFlight =
        inFlightSeekTargetRef.current && Date.now() - inFlightSeekTargetRef.current.at < 900
          ? inFlightSeekTargetRef.current.time
          : null;
      const baseTime = recentInFlight !== null ? recentInFlight : el.currentTime;
      commitSeek(baseTime + seconds);
    },
    [isEmbed, commitSeek]
  );

  const handleSpeedChange = useCallback((speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
    void saveProfilePlayerPrefs({ playbackRate: speed });
    setShowSpeedMenu(false);
  }, []);

  const togglePiP = useCallback(async () => {
    if (!videoRef.current || isEmbed) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await videoRef.current.requestPictureInPicture();
      }
    } catch {
      // ignore PiP error
    }
  }, [isEmbed]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (isPlayerLocked || isEmbed) return;

      switch (e.key) {
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          handleSkip(-10);
          break;
        case "ArrowRight":
          e.preventDefault();
          handleSkip(10);
          break;
        case "ArrowUp":
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.min(1, Math.round((prev + 0.1) * 10) / 10);
            if (videoRef.current) videoRef.current.volume = next;
            setIsMuted(false);
            return next;
          });
          break;
        case "ArrowDown":
          e.preventDefault();
          setVolume((prev) => {
            const next = Math.max(0, Math.round((prev - 0.1) * 10) / 10);
            if (videoRef.current) videoRef.current.volume = next;
            if (next === 0) setIsMuted(true);
            return next;
          });
          break;
        case "f":
        case "F":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "m":
        case "M":
          e.preventDefault();
          toggleMute();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isEmbed, isPlayerLocked, togglePlay, handleSkip, toggleFullscreen, toggleMute]);

  const updateBuffered = () => {
    const el = videoRef.current;
    if (!el || el.buffered.length === 0) return;
    try {
      const end = el.buffered.end(el.buffered.length - 1);
      setBufferedEnd(end);
    } catch {
      // ignore
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || isEmbed) return;
    const t = el.currentTime;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    if (!isScrubbing) {
      setCurrentTime(t);
    }
    lastKnownTimeRef.current = t;
    updateBuffered();

    if (Math.abs(t - lastSavedTimeRef.current) >= 5) {
      lastSavedTimeRef.current = t;
      onProgress?.(t, dur > 0 ? dur : undefined);
    }

    // Trigger next episode countdown near end of episode
    if (
      onNextEpisode &&
      nextEpisodeTitle &&
      !nextDismissedRef.current &&
      dur > 30 &&
      dur - t <= 12 &&
      nextCountdown === null
    ) {
      setNextCountdown(10);
    }
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el || isEmbed) return;
    const dur = el.duration;
    setDuration(dur);
    el.playbackRate = playbackSpeed;
    el.volume = volume;
    el.muted = isMuted;

    const pending = pendingSeekTimeRef.current;
    if (pending !== null && Number.isFinite(dur) && pending < dur - 0.2) {
      try {
        el.currentTime = pending;
        setCurrentTime(pending);
      } catch {
        // ignore seek error
      }
    }

    if (wasPlayingBeforeSeekRef.current && el.paused) {
      el.play().catch(() => {});
    }
  };

  const handleScrubInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setScrubTime(time);
    setCurrentTime(time);
    if (!isScrubbing) {
      commitSeek(time);
    }
  };

  const handleScrubStart = () => {
    setIsScrubbing(true);
    setScrubTime(currentTime);
  };

  const handleScrubEnd = () => {
    if (isScrubbing) {
      setIsScrubbing(false);
      commitSeek(scrubTime);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value);
    setVolume(v);
    if (videoRef.current) {
      videoRef.current.volume = v;
      setIsMuted(v === 0);
    }
  };

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying && !isEmbed && !isScrubbing) setShowControls(false);
    }, 3200);
  };

  const displayTime = isScrubbing ? scrubTime : currentTime;
  const bufferedPercent =
    duration > 0 ? Math.min(100, Math.round((bufferedEnd / duration) * 100)) : 0;
  const playedPercent =
    duration > 0 ? Math.min(100, Math.round((displayTime / duration) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      data-player-surface="true"
      className="relative group bg-black aspect-video rounded-2xl overflow-hidden shadow-2xl select-none border border-white/12 focus-within:ring-2 focus-within:ring-white/40 outline-none"
      onMouseMove={handleMouseMove}
      onTouchStart={handleMouseMove}
      onContextMenu={(e) => e.preventDefault()}
      onMouseLeave={() => {
        if (isPlaying && !isEmbed && !isScrubbing && !showContinueDrawer) setShowControls(false);
        setShowServerMenu(false);
        setShowSpeedMenu(false);
        setShowQualityMenu(false);
        setShowAudioMenu(false);
        setShowSubtitleMenu(false);
      }}
      tabIndex={0}
    >
      {/* Loading Token State */}
      {isResolving ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black gap-3 z-20">
          <RefreshCw className="w-8 h-8 text-white animate-spin" />
          <span className="text-xs font-semibold text-zinc-400">
            Preparando transmisión segura...
          </span>
        </div>
      ) : !resolvedUrl ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black p-6 text-center space-y-3 text-zinc-400">
          <AlertCircle className="w-11 h-11 text-zinc-700" />
          <div>
            <h4 className="text-white font-bold text-base">Enlace no configurado</h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm">
              Este título aún no tiene un enlace disponible en el servidor seleccionado.
            </p>
          </div>
        </div>
      ) : isEmbed ? (
        <div className="w-full h-full relative" onContextMenu={(e) => e.preventDefault()}>
          <iframe
            src={resolvedUrl}
            title={title || "Reproductor StreamFlow"}
            className="w-full h-full border-0 bg-black"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : (
        <video
          ref={videoRef}
          src={isHls ? undefined : resolvedUrl}
          preload={dataSaver ? "none" : "metadata"}
          className="w-full h-full object-contain cursor-pointer"
          onClick={togglePlay}
          onTimeUpdate={handleTimeUpdate}
          onProgress={updateBuffered}
          onLoadedMetadata={handleLoadedMetadata}
          onWaiting={() => scheduleStallDetection(false)}
          onStalled={() => scheduleStallDetection(true)}
          onSeeking={() => scheduleStallDetection(false)}
          onSeeked={() => {
            clearStallTimers();
            pendingSeekTimeRef.current = null;
            setBufferState("idle");
            const el = videoRef.current;
            if (el && wasPlayingBeforeSeekRef.current && el.paused) {
              el.play().catch(() => {});
            }
          }}
          onCanPlay={() => {
            clearStallTimers();
            retryCountRef.current = 0;
            setRetryCountdown(null);
            setBufferState((prev) => (prev === "offline" && !navigator.onLine ? "offline" : "idle"));
            const el = videoRef.current;
            if (el && wasPlayingBeforeSeekRef.current && el.paused) {
              el.play().catch(() => {});
            }
          }}
          onPlaying={() => {
            clearStallTimers();
            pendingSeekTimeRef.current = null;
            retryCountRef.current = 0;
            setRetryCountdown(null);
            setBufferState("idle");
            setIsPlaying(true);
            setHasError(false);
          }}
          onPause={() => {
            if (!isScrubbing && pendingSeekTimeRef.current === null) {
              setIsPlaying(false);
            }
          }}
          onEnded={() => {
            const dur = videoRef.current?.duration;
            if (dur && Number.isFinite(dur)) {
              onProgress?.(dur, dur);
            }
            if (onNextEpisode && nextEpisodeTitle && !nextDismissedRef.current) {
              setNextCountdown(5);
            }
          }}
          onError={() => {
            clearStallTimers();
            if (
              fallbackStage === 0 &&
              fallbackData?.directFallbackUrl &&
              fallbackData.directFallbackUrl !== resolvedUrl
            ) {
              pendingSeekTimeRef.current = lastKnownTimeRef.current || currentTime || 0;
              setFallbackStage(1);
              setResolvedUrl(fallbackData.directFallbackUrl);
              setHasError(false);
              return;
            }
            if (fallbackStage < 2 && fallbackData?.embedFallbackUrl) {
              setFallbackStage(2);
              setIsEmbed(true);
              setResolvedUrl(fallbackData.embedFallbackUrl);
              setHasError(false);
              return;
            }
            scheduleBackoffRetry(() => recoverPlaybackFromCurrentTime());
          }}
          onContextMenu={(e) => e.preventDefault()}
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture={false}
          playsInline
        />
      )}

      {/* Safe Parsed Subtitle Cue Overlay (rendered as plain text — never raw HTML) */}
      {!isEmbed && subtitlesEnabled && subtitleCues.length > 0 && (() => {
        const activeCue = getActiveSubtitleCue(subtitleCues, currentTime, subtitleOffset);
        if (!activeCue) return null;
        return (
          <div className="pointer-events-none absolute inset-x-4 bottom-20 sm:bottom-24 z-20 flex justify-center">
            <p className="max-w-2xl whitespace-pre-line rounded-lg bg-black/80 px-3.5 py-1.5 text-center text-sm sm:text-base font-semibold leading-snug text-white shadow-lg">
              {activeCue.text}
            </p>
          </div>
        );
      })()}

      {/* Slow Connection Suggestion Banner */}
      <AnimatePresence>
        {!isEmbed && isSlowConnection && !dataSaver && !dismissedSlowHint && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute top-14 left-4 right-4 sm:right-auto sm:max-w-sm z-30 bg-[#0a0a0c]/95 border border-white/25 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-[11px] backdrop-blur-xl"
          >
            <span className="text-zinc-200 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-white shrink-0" />
              Red lenta detectada. ¿Activar ahorro?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleDataSaver}
                className="px-2.5 py-1 rounded-lg accent-bg accent-fg font-bold cursor-pointer"
              >
                Activar
              </button>
              <button
                type="button"
                onClick={() => setDismissedSlowHint(true)}
                className="text-zinc-500 hover:text-white p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Buffering / Slow / Offline / Auto-Retry Overlay */}
      <AnimatePresence>
        {!isEmbed && !hasError && !isResolving && (bufferState !== "idle" || retryCountdown !== null) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 text-center z-20 pointer-events-none"
          >
            <div className="bg-[#0a0a0c]/95 border border-white/14 rounded-2xl px-5 py-4 shadow-2xl max-w-sm space-y-3 pointer-events-auto">
              <div className="flex items-center justify-center gap-2.5">
                {bufferState === "offline" ? (
                  <WifiOff className="w-5 h-5 text-red-400 shrink-0" />
                ) : (
                  <RefreshCw className="w-5 h-5 text-white animate-spin shrink-0" />
                )}
                <span className="text-sm font-extrabold text-white">
                  {retryCountdown !== null
                    ? `Reintentando en ${retryCountdown}s...`
                    : bufferState === "offline"
                    ? "Sin conexión a internet"
                    : bufferState === "slow"
                    ? "Internet lento o inestable"
                    : "Cargando video..."}
                </span>
              </div>

              {(bufferState === "slow" || bufferState === "offline" || retryCountdown !== null) && (
                <>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {bufferState === "offline"
                      ? "Verifica tu red para reanudar desde donde lo dejaste."
                      : networkMode === "ultra"
                      ? "Modo Ultra Lento activo (baja calidad y buffer profundo anti-cortes)."
                      : dataSaver
                      ? "Modo Ahorro 480p activo. Si se corta, prueba Ultra Lento."
                      : "Activa Red Súper Lenta para bajar calidad y evitar cortes."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        recoverPlaybackFromCurrentTime();
                      }}
                      className="px-4 py-2 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Reintentar aquí
                    </button>
                    {networkMode !== "ultra" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setNetworkMode("ultra");
                        }}
                        className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold cursor-pointer hover:bg-amber-500/30"
                      >
                        Red Súper Lenta
                      </button>
                    )}
                    {servers.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentServerIndex((prev) => (prev + 1) % servers.length);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                      >
                        Otro servidor
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Next Episode Countdown Overlay */}
      <AnimatePresence>
        {nextCountdown !== null && onNextEpisode && nextEpisodeTitle && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-20 right-4 sm:right-6 z-30 bg-[#0a0a0c]/95 border border-white/15 rounded-2xl p-4 shadow-2xl backdrop-blur-xl max-w-xs space-y-3"
          >
            <div className="space-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                Siguiente episodio en {nextCountdown}s
              </p>
              <p className="text-xs font-bold text-white line-clamp-1">{nextEpisodeTitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setNextCountdown(null);
                  onNextEpisode();
                }}
                className="flex-1 py-2 px-3 rounded-xl accent-btn text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5 fill-current" /> Reproducir
              </button>
              <button
                type="button"
                onClick={() => {
                  nextDismissedRef.current = true;
                  setNextCountdown(null);
                }}
                className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Resume Saved Position Prompt */}
      <AnimatePresence>
        {!isEmbed && !isResolving && !hasError && resumePromptTime !== null && resumePromptTime > 5 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-20 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-md z-30 bg-[#0a0a0c]/95 border border-white/15 rounded-2xl p-4 shadow-2xl backdrop-blur-xl space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">
                    ¿Continuar donde lo dejaste?
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Te quedaste en <span className="font-mono font-bold text-white">{formatTime(resumePromptTime)}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  resumePromptAnsweredRef.current = true;
                  setResumePromptTime(null);
                }}
                className="text-zinc-500 hover:text-white p-1 rounded-lg cursor-pointer"
                aria-label="Cerrar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = resumePromptTime;
                  resumePromptAnsweredRef.current = true;
                  setResumePromptTime(null);
                  commitSeek(target, true);
                }}
                className="flex-1 py-2 px-3 rounded-xl accent-btn text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Continuar ({formatTime(resumePromptTime)})
              </button>
              <button
                type="button"
                onClick={() => {
                  resumePromptAnsweredRef.current = true;
                  setResumePromptTime(null);
                  commitSeek(0, true);
                }}
                className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-zinc-200 text-xs font-bold cursor-pointer"
              >
                Desde el inicio
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error Fallback */}
      {hasError && !isEmbed && !isResolving && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/96 p-6 text-center space-y-4 z-20">
          {!online ? (
            <WifiOff className="w-11 h-11 text-red-400" />
          ) : (
            <AlertCircle className="w-11 h-11 text-zinc-200" />
          )}
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">
              {!online
                ? "Sin conexión a internet"
                : "No se pudo cargar este servidor"}
            </h3>
            <p className="text-zinc-400 text-xs max-w-sm">
              Reintenta desde este punto, activa el Modo Ahorro o cambia a otro servidor.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {servers.length > 1 && (
              <button
                type="button"
                onClick={() => setCurrentServerIndex((prev) => (prev + 1) % servers.length)}
                className="accent-btn px-5 py-2.5 rounded-full font-bold text-xs flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Siguiente servidor
              </button>
            )}
            <button
              type="button"
              onClick={recoverPlaybackFromCurrentTime}
              className="bg-white/10 hover:bg-white/20 text-white px-5 py-2.5 rounded-full font-bold text-xs flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reintentar
            </button>
          </div>
        </div>
      )}

      {/* Floating Top Bar */}
      <div
        className={`absolute top-0 left-0 right-0 p-3 sm:p-4 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 via-black/45 to-transparent transition-opacity duration-300 z-30 ${
          !isPlayerLocked && (showControls || showServerMenu || showContinueDrawer || !isPlaying)
            ? "opacity-100"
            : "opacity-0 pointer-events-none"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 pr-2">
          <ShieldCheck className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
          <span className="font-bold text-xs md:text-sm text-white truncate drop-shadow-md">
            {title || "Reproductor"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {continueWatchingItems.length > 0 && onResumeItem && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowContinueDrawer((prev) => !prev);
                setShowServerMenu(false);
              }}
              className={`flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
                showContinueDrawer
                  ? "accent-bg accent-fg accent-border"
                  : "bg-black/75 border-white/18 text-zinc-200 hover:text-white hover:border-white/35"
              }`}
              title="Continuar viendo"
            >
              <History className="w-3 h-3" />
              <span className="hidden sm:inline">Continuar</span>
              <span className="text-[10px] font-mono opacity-80">{continueWatchingItems.length}</span>
            </button>
          )}

          {!isEmbed && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleDataSaver();
              }}
              className={`flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
                networkMode === "ultra"
                  ? "bg-amber-500/25 border-amber-400/60 text-amber-200"
                  : dataSaver
                  ? "accent-bg accent-fg accent-border"
                  : "bg-black/75 border-white/15 text-zinc-300 hover:text-white"
              }`}
              title="Cambiar modo de red: Auto → Ahorro 480p → Ultra Lento (anti-cortes)"
            >
              <Zap className={`w-3 h-3 ${dataSaver ? "fill-current" : "text-zinc-400"}`} />
              <span className="hidden sm:inline">
                {networkMode === "ultra"
                  ? "Ultra Lento"
                  : dataSaver
                  ? "Ahorro 480p"
                  : "Red"}
              </span>
            </button>
          )}

          {/* Lock Player Controls Button (keeps video playing, hides overlays) */}
          <button
            type="button"
            onClick={handleLockPlayer}
            className="flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-full border backdrop-blur-md transition-colors cursor-pointer bg-black/75 border-white/15 text-zinc-200 hover:text-white hover:border-white/40"
            title="Bloquear pantalla y ocultar controles (el video sigue reproduciéndose)"
            aria-label="Bloquear reproductor"
          >
            <Lock className="w-3 h-3" />
            <span className="hidden sm:inline">Bloquear</span>
          </button>

          {servers && servers.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowServerMenu(!showServerMenu);
                  setShowContinueDrawer(false);
                }}
                className="flex items-center gap-1.5 bg-black/75 hover:bg-black/90 text-white text-[11px] font-bold px-3 py-1.5 rounded-full border border-white/15 backdrop-blur-md cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-200" />
                <span className="max-w-[100px] truncate">
                  {currentServer.name || `Servidor ${currentServerIndex + 1}`}
                </span>
              </button>

              <AnimatePresence>
                {showServerMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="absolute right-0 top-full mt-2 w-52 bg-[#0a0a0c]/96 backdrop-blur-xl border border-white/14 rounded-2xl overflow-hidden shadow-2xl z-40"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-3.5 py-2.5 border-b border-white/8 text-[10px] font-extrabold uppercase text-zinc-500 tracking-wider">
                      Servidores
                    </div>
                    <div className="max-h-48 overflow-y-auto custom-scrollbar">
                      {servers.map((server, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setCurrentServerIndex(idx);
                            setShowServerMenu(false);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 text-xs font-bold transition-colors flex items-center justify-between hover:bg-white/10 cursor-pointer ${
                            currentServerIndex === idx
                              ? "text-white bg-white/12"
                              : "text-zinc-300"
                          }`}
                        >
                          <span className="truncate">
                            {server.name || `Servidor ${idx + 1}`}
                          </span>
                          {currentServerIndex === idx && (
                            <span className="w-1.5 h-1.5 bg-white rounded-full" />
                          )}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      {/* In-Player Continue Watching Drawer */}
      <AnimatePresence>
        {showContinueDrawer && continueWatchingItems.length > 0 && onResumeItem && (
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-12 right-2 bottom-14 sm:top-14 sm:right-3 sm:bottom-16 w-[280px] sm:w-[320px] max-w-[calc(100%-1rem)] z-40 bg-[#070709]/96 border border-white/16 rounded-2xl shadow-2xl backdrop-blur-2xl flex flex-col overflow-hidden"
          >
            <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-3.5 h-3.5 text-white" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">
                  Continuar viendo
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowContinueDrawer(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar continuar viendo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1.5">
              {continueWatchingItems.map(({ item: cwItem, progress }) => {
                const isCurrent = activeContentId === cwItem.id;
                const dur = progress.duration || 0;
                const pct = dur > 0 ? Math.min(100, Math.round((progress.lastTime / dur) * 100)) : 0;
                const thumb = parseImageUrl(cwItem.posterUrl);
                return (
                  <div
                    key={cwItem.id}
                    className={`group/cw flex items-center gap-2.5 p-2 rounded-xl border transition-colors ${
                      isCurrent
                        ? "bg-white/12 border-white/30"
                        : "bg-black/60 border-white/8 hover:bg-white/8 hover:border-white/20"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowContinueDrawer(false);
                        onResumeItem(cwItem);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="relative w-14 h-9 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt=""
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Play className="w-3.5 h-3.5 text-zinc-500" />
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20">
                          <div className="h-full bg-white" style={{ width: `${Math.max(8, pct)}%` }} />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-white truncate">{cwItem.title}</p>
                        <p className="text-[10px] text-zinc-400 font-mono truncate">
                          {progress.lastEpisode ? `Ep. ${progress.lastEpisode} · ` : ""}
                          {formatTime(progress.lastTime)}
                          {isCurrent ? " · Actual" : ""}
                        </p>
                      </div>
                    </button>
                    {onDismissContinueItem && (
                      <button
                        type="button"
                        onClick={() => onDismissContinueItem(cwItem.id)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                        title="Quitar de continuar viendo"
                        aria-label={`Quitar ${cwItem.title}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Center Play Button */}
      <AnimatePresence>
        {!isPlayerLocked &&
          !isEmbed &&
          !isPlaying &&
          !hasError &&
          !isResolving &&
          bufferState === "idle" &&
          retryCountdown === null &&
          resolvedUrl && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 flex items-center justify-center cursor-pointer z-10"
              onClick={togglePlay}
            >
              <button
                type="button"
                className="accent-btn p-5 rounded-full ring-2 ring-white/35 shadow-2xl transition-transform active:scale-90 hover:scale-105 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                aria-label="Reproducir video"
              >
                <Play className="w-8 h-8 fill-current ml-1" />
              </button>
            </motion.div>
          )}
      </AnimatePresence>

      {/* Bottom Controls */}
      {!isEmbed && (
        <div
          className={`absolute bottom-0 left-0 right-0 p-3.5 sm:p-4 space-y-2 bg-gradient-to-t from-black/95 via-black/65 to-transparent transition-opacity duration-300 z-20 ${
            !isPlayerLocked && (showControls || !isPlaying)
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Scrubber with Buffered Range Indicator */}
          <div className="flex items-center gap-3">
            <span className="text-white text-[11px] font-mono font-bold tabular-nums w-11 text-right">
              {formatTime(displayTime)}
            </span>
            <div className="relative flex-1 h-4 flex items-center">
              <div className="absolute inset-x-0 h-1 rounded-full bg-white/15 overflow-hidden pointer-events-none">
                <div
                  className="h-full bg-white/30 transition-all duration-300"
                  style={{ width: `${bufferedPercent}%` }}
                />
              </div>
              <div
                className="absolute left-0 h-1 rounded-full bg-gradient-to-r from-zinc-300 to-white pointer-events-none"
                style={{ width: `${playedPercent}%` }}
              />
              <input
                type="range"
                min="0"
                max={duration || 0}
                step="0.1"
                value={displayTime}
                onPointerDown={handleScrubStart}
                onMouseDown={handleScrubStart}
                onTouchStart={handleScrubStart}
                onChange={handleScrubInput}
                onPointerUp={handleScrubEnd}
                onMouseUp={handleScrubEnd}
                onTouchEnd={handleScrubEnd}
                aria-label="Barra de progreso de video"
                className="relative z-10 w-full h-4 bg-transparent appearance-none cursor-pointer"
              />
            </div>
            <span className="text-zinc-400 text-[11px] font-mono font-bold tabular-nums w-11">
              {formatTime(duration)}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-0.5">
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="text-white hover:text-zinc-200 transition-colors p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                title={isPlaying ? "Pausar (Espacio)" : "Reproducir (Espacio)"}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSkip(-10)}
                className="text-zinc-300 hover:text-white transition-colors p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                title="Retroceder 10s"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleSkip(10)}
                className="text-zinc-300 hover:text-white transition-colors p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                title="Adelantar 10s"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="text-white hover:text-zinc-200 p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                  title={isMuted ? "Activar sonido" : "Silenciar"}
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
                  aria-label="Volumen"
                  className="w-14 sm:w-20 h-1 bg-white/30 rounded-lg appearance-none cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Hidden Subtitle File Input */}
              <input
                ref={subtitleFileRef}
                type="file"
                accept=".vtt,.srt,text/vtt,text/plain"
                onChange={handleSubtitleUpload}
                className="hidden"
              />

              {/* HLS Audio Track Selector */}
              {hlsAudioTracks.length > 1 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAudioMenu(!showAudioMenu);
                      setShowSubtitleMenu(false);
                      setShowQualityMenu(false);
                      setShowSpeedMenu(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-zinc-200 hover:text-white bg-white/10 border border-white/12 flex items-center gap-1 cursor-pointer"
                    title="Idioma de audio"
                  >
                    <Languages className="w-3 h-3 text-zinc-200" />
                    <span className="hidden sm:inline max-w-[68px] truncate">
                      {hlsAudioTracks.find((t) => t.id === selectedAudioTrack)?.lang?.toUpperCase() ||
                        "Audio"}
                    </span>
                  </button>

                  {showAudioMenu && (
                    <div
                      className="absolute right-0 bottom-full mb-2 bg-[#0a0a0c]/96 border border-white/14 rounded-xl p-1 shadow-2xl backdrop-blur-md z-40 min-w-[130px] space-y-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase text-zinc-500">
                        Audio
                      </div>
                      {hlsAudioTracks.map((trk) => (
                        <button
                          key={trk.id}
                          type="button"
                          onClick={() => handleAudioTrackSelect(trk.id)}
                          className={`w-full text-left px-2.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer ${
                            selectedAudioTrack === trk.id
                              ? "accent-bg accent-fg"
                              : "text-zinc-300 hover:bg-white/10"
                          }`}
                        >
                          {trk.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Subtitles & Sync Offset Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowSubtitleMenu(!showSubtitleMenu);
                    setShowAudioMenu(false);
                    setShowQualityMenu(false);
                    setShowSpeedMenu(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                    subtitlesEnabled && subtitleCues.length > 0
                      ? "accent-bg accent-fg accent-border"
                      : "text-zinc-200 hover:text-white bg-white/10 border-white/12"
                  }`}
                  title="Subtítulos y sincronización"
                >
                  <Subtitles className="w-3 h-3" />
                  <span className="hidden sm:inline">CC</span>
                </button>

                {showSubtitleMenu && (
                  <div
                    className="absolute right-0 bottom-full mb-2 w-60 bg-[#0a0a0c]/96 border border-white/14 rounded-xl p-2.5 shadow-2xl backdrop-blur-md z-40 space-y-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-zinc-400">
                        Subtítulos (.vtt / .srt)
                      </span>
                      {subtitleCues.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = !subtitlesEnabled;
                            setSubtitlesEnabled(next);
                            void saveProfilePlayerPrefs({
                              subtitleLang: next ? "custom" : "off",
                            });
                          }}
                          className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                        >
                          {subtitlesEnabled ? "Ocultar" : "Mostrar"}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => subtitleFileRef.current?.click()}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Cargar subtítulo autorizado</span>
                    </button>

                    {subtitleLabel && (
                      <div className="flex items-center justify-between text-[10px] text-zinc-300 bg-white/5 rounded-lg px-2 py-1">
                        <span className="truncate">{subtitleLabel}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSubtitleCues([]);
                            setSubtitleLabel("");
                            setSubtitlesEnabled(false);
                          }}
                          className="text-zinc-400 hover:text-white ml-2 cursor-pointer"
                          aria-label="Quitar subtítulo"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    {subtitleError && (
                      <p className="text-[10px] text-rose-300 leading-snug">{subtitleError}</p>
                    )}

                    <div className="space-y-1 pt-1 border-t border-white/10">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span>Sincronización</span>
                        <span className="font-mono font-bold text-white">
                          {subtitleOffset > 0 ? `+${subtitleOffset.toFixed(1)}s` : `${subtitleOffset.toFixed(1)}s`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSubtitleOffsetChange(subtitleOffset - 0.5)}
                          className="flex-1 py-1 rounded bg-white/8 hover:bg-white/16 text-white text-[10px] font-bold cursor-pointer"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSubtitleOffsetChange(0)}
                          className="px-2 py-1 rounded bg-white/8 hover:bg-white/16 text-zinc-300 text-[10px] font-bold cursor-pointer"
                        >
                          0s
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSubtitleOffsetChange(subtitleOffset + 0.5)}
                          className="flex-1 py-1 rounded bg-white/8 hover:bg-white/16 text-white text-[10px] font-bold cursor-pointer"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* HLS Quality Selector */}
              {hlsLevels.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowQualityMenu(!showQualityMenu);
                      setShowSpeedMenu(false);
                      setShowAudioMenu(false);
                      setShowSubtitleMenu(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-zinc-200 hover:text-white bg-white/10 border border-white/12 flex items-center gap-1 cursor-pointer"
                    title="Calidad de video"
                  >
                    <SlidersHorizontal className="w-3 h-3 text-zinc-200" />
                    <span>
                      {selectedQuality === -1
                        ? "Auto"
                        : hlsLevels.find((l) => l.index === selectedQuality)?.label || "Auto"}
                    </span>
                  </button>

                  {showQualityMenu && (
                    <div
                      className="absolute right-0 bottom-full mb-2 bg-[#0a0a0c]/96 border border-white/14 rounded-xl p-1 shadow-2xl backdrop-blur-md z-40 min-w-[88px] space-y-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleQualitySelect(-1)}
                        className={`w-full text-left px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                          selectedQuality === -1
                            ? "accent-bg accent-fg"
                            : "text-zinc-300 hover:bg-white/10"
                        }`}
                      >
                        Auto
                      </button>
                      {hlsLevels.map((lvl) => (
                        <button
                          key={lvl.index}
                          type="button"
                          onClick={() => handleQualitySelect(lvl.index)}
                          className={`w-full text-left px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
                            selectedQuality === lvl.index
                              ? "accent-bg accent-fg"
                              : "text-zinc-300 hover:bg-white/10"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Speed Selector */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowSpeedMenu(!showSpeedMenu);
                    setShowQualityMenu(false);
                    setShowAudioMenu(false);
                    setShowSubtitleMenu(false);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-zinc-200 hover:text-white bg-white/10 border border-white/12 flex items-center gap-1 cursor-pointer"
                >
                  <Gauge className="w-3 h-3 text-zinc-200" />
                  <span>{playbackSpeed}x</span>
                </button>

                {showSpeedMenu && (
                  <div
                    className="absolute right-0 bottom-full mb-2 bg-[#0a0a0c]/96 border border-white/14 rounded-xl p-1 shadow-2xl backdrop-blur-md z-40 min-w-[70px] space-y-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {PLAYBACK_SPEEDS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => handleSpeedChange(spd)}
                        className={`w-full text-left px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer ${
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

              <button
                type="button"
                onClick={togglePiP}
                className="text-zinc-300 hover:text-white transition-colors p-1.5 rounded-full hover:bg-white/10 cursor-pointer hidden sm:inline-block"
                title="Ventana flotante (PiP)"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="text-white hover:text-zinc-200 transition-colors p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
                title="Pantalla Completa"
              >
                {isFullscreen ? (
                  <Minimize className="w-5 h-5" />
                ) : (
                  <Maximize className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Protective Screen-Lock Overlay (blocks accidental clicks/taps while video keeps playing) */}
      {isPlayerLocked && (
        <div
          className="absolute inset-0 z-50 cursor-pointer select-none"
          onClick={(e) => {
            e.stopPropagation();
            revealUnlockHint();
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            revealUnlockHint();
          }}
          aria-label="Reproductor bloqueado. Toca para mostrar el botón de desbloqueo."
        >
          <AnimatePresence>
            {showUnlockHint && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="absolute top-4 right-4 flex items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleUnlockPlayer}
                  className="px-4 py-2 rounded-full bg-black/85 hover:bg-black text-white border border-white/30 backdrop-blur-md shadow-2xl flex items-center gap-2 text-xs font-bold cursor-pointer active:scale-95 transition-transform"
                  aria-label="Desbloquear reproductor"
                >
                  <Unlock className="w-4 h-4 text-emerald-400" />
                  <span>Desbloquear controles</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
