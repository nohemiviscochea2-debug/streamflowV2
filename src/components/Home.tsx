import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from "react";
import {
  Search,
  Film,
  Tv,
  Sparkles,
  X,
  ChevronRight,
  ChevronLeft,
  Play,
  LayoutGrid,
  Settings,
  RefreshCw,
  Heart,
  BookOpen,
  Smile,
  Clapperboard,
  Shuffle,
  Layers,
  Check,
  ChevronDown,
  Music,
  Shield,
  FileText,
  ArrowUpDown,
  Lock,
  Unlock,
  ShieldAlert,
  Eye,
  EyeOff,
  Share2,
  Keyboard,
  Clock,
  Flame,
  ListPlus,
  Plus,
  Trash2,
  Disc3,
} from "lucide-react";
import { isAdminEmail, getAuthErrorMessage } from "@/src/lib/firebase";
import { signInOrLinkWithGoogleSmart } from "@/src/lib/nativeAuth";
import { isNativePlatform } from "@/src/lib/apiConfig";
import {
  AdultAccessState,
  readAdultAccessState,
  subscribeToAdultAccess,
  loadAdultAccessFromCloud,
  lockAdultMode,
  isAdultCategory,
  isAdultContentItem,
  toggleAdultBlurCovers,
} from "@/src/lib/adultAccess";
import {
  ContentItem,
  Episode,
  MusicPlaylist,
  SUPPORTED_COUNTRIES,
  UserProgress,
} from "@/src/types";
import ContentCard from "./ContentCard";
import UserProfileMenu from "./UserProfileMenu";
import NotificationCenter from "./NotificationCenter";
import AdultUnlockModal from "./AdultUnlockModal";
import SearchCommandModal from "./SearchCommandModal";
import KeyboardShortcutsModal from "./KeyboardShortcutsModal";
import type { AccountSection } from "./AccountModal";
import type { LegalTab } from "./LegalModal";
import { motion, AnimatePresence, useScroll, useTransform } from "motion/react";
import { cn, parseImageUrl } from "@/src/lib/utils";
import {
  getMyListIds,
  toggleMyList,
  subscribeToMyList,
  loadUserFavoritesFromCloud,
} from "@/src/lib/myList";
import {
  buildCatalogNotifications,
  loadNotificationPrefsFromCloud,
} from "@/src/lib/notifications";
import {
  fetchUserProgressMap,
  saveWatchProgress,
  dismissContinueWatching,
} from "@/src/lib/mediaSecurity";
import {
  getCatalogSnapshot,
  subscribeToCatalog,
  refreshCatalog,
  loadMoreCatalogItems,
  normalizeSearchText,
} from "@/src/lib/catalogCache";
import {
  getPlaylists,
  subscribeToPlaylists,
  loadPlaylistsFromCloud,
  createPlaylist,
  deletePlaylist,
  toggleTrackInPlaylist,
} from "@/src/lib/playlists";
import { useNavigate } from "react-router-dom";
import { User } from "firebase/auth";
import { useTVNavigation } from "@/src/hooks/useTVNavigation";
import { PWAInstallButton } from "./PWAInstallButton";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicAmbientBackdrop from "@/src/assets/images/music_ambient_backdrop_1795705631530.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

const VideoPlayer = lazy(() => import("./VideoPlayer"));
const MusicPlayerModal = lazy(() => import("./MusicPlayerModal"));
const AccountModal = lazy(() => import("./AccountModal"));
const LegalModal = lazy(() => import("./LegalModal"));

interface HomeProps {
  user?: User | null;
  initialLegalTab?: LegalTab | null;
  initialContentId?: string | null;
}

export default function Home({
  user,
  initialLegalTab = null,
  initialContentId = null,
}: HomeProps) {
  const navigate = useNavigate();
  const initialCatalog = useMemo(() => getCatalogSnapshot(), []);
  const [content, setContent] = useState<ContentItem[]>(initialCatalog.items);
  const [isLoading, setIsLoading] = useState<boolean>(initialCatalog.isLoading);
  const [hasConnectionError, setHasConnectionError] = useState<boolean>(
    initialCatalog.hasConnectionError
  );
  const [hasMore, setHasMore] = useState<boolean>(Boolean(initialCatalog.hasMore));
  const [loadingMore, setLoadingMore] = useState(false);

  const [sortBy, setSortBy] = useState<"recent" | "alpha">("recent");
  const [activeFilter, setActiveFilter] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Subtle GPU parallax on hero backdrop
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroImageY = useTransform(scrollYProgress, [0, 1], ["0%", "14%"]);
  const heroContentOpacity = useTransform(scrollYProgress, [0, 0.85], [1, 0.25]);

  useTVNavigation();

  // Separate Video vs Dedicated Music player states
  const [selectedVideoItem, setSelectedVideoItem] = useState<ContentItem | null>(null);
  const [activeEpisode, setActiveEpisode] = useState<Episode | null>(null);
  const [videoInitialStartTime, setVideoInitialStartTime] = useState<number>(0);

  const [selectedMusicTrack, setSelectedMusicTrack] = useState<ContentItem | null>(null);
  const [activeQueueOverride, setActiveQueueOverride] = useState<ContentItem[] | null>(null);
  const [isMusicPlayerOpen, setIsMusicPlayerOpen] = useState(false);

  // User data
  const [myListIds, setMyListIds] = useState<string[]>(() => getMyListIds());
  const [progressMap, setProgressMap] = useState<Record<string, UserProgress>>({});
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>(() => getPlaylists());
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [playlistMenuTrackId, setPlaylistMenuTrackId] = useState<string | null>(null);
  const [musicGroupBy, setMusicGroupBy] = useState<"all" | "artist">("all");

  // Country filter
  const [selectedCountryFilter, setSelectedCountryFilter] = useState<string>("ALL");
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Legal Modal
  const [legalOpen, setLegalOpen] = useState<boolean>(Boolean(initialLegalTab));
  const [legalTab, setLegalTab] = useState<LegalTab>(initialLegalTab || "privacy");

  // Account Hub Modal
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountSection, setAccountSection] = useState<AccountSection>("overview");

  // Adulto (+18) protection
  const [adultState, setAdultState] = useState<AdultAccessState>(() =>
    readAdultAccessState()
  );
  const [adultModalOpen, setAdultModalOpen] = useState(false);
  const [pendingAdultItem, setPendingAdultItem] = useState<ContentItem | null>(null);
  const deepLinkOpenedRef = useRef<string | null>(null);

  useEffect(() => {
    setAdultState(readAdultAccessState());
    return subscribeToAdultAccess((next) => setAdultState(next));
  }, []);

  useEffect(() => {
    if (!adultState.unlocked && isAdultCategory(activeFilter)) {
      setActiveFilter("All");
    }
  }, [adultState.unlocked, activeFilter]);

  useEffect(() => {
    if (initialLegalTab) {
      setLegalTab(initialLegalTab);
      setLegalOpen(true);
    }
  }, [initialLegalTab]);

  useEffect(() => {
    setMyListIds(getMyListIds());
    return subscribeToMyList((ids) => setMyListIds(ids));
  }, []);

  useEffect(() => {
    return subscribeToPlaylists((list) => setPlaylists(list));
  }, []);

  useEffect(() => {
    fetchUserProgressMap().then(setProgressMap);
    if (user) {
      loadUserFavoritesFromCloud().then(setMyListIds);
      loadNotificationPrefsFromCloud();
      loadAdultAccessFromCloud().then(setAdultState);
      loadPlaylistsFromCloud().then(setPlaylists);
    }
  }, [user]);

  useEffect(() => {
    return subscribeToCatalog((state) => {
      setContent(state.items);
      setIsLoading(state.isLoading);
      setHasConnectionError(state.hasConnectionError);
      setHasMore(Boolean(state.hasMore));
    });
  }, []);

  useEffect(() => {
    setSelectedVideoItem((prev) => {
      if (!prev) return prev;
      return content.find((c) => c.id === prev.id) || prev;
    });
    setSelectedMusicTrack((prev) => {
      if (!prev) return prev;
      return content.find((c) => c.id === prev.id) || prev;
    });
  }, [content]);

  // Honor `?q=...` URL search parameter (SEO SearchAction)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q && q.trim()) {
      setSearchQuery(q.trim());
    }
  }, []);

  const showShareToast = (text: string) => {
    setShareFeedback(text);
    setTimeout(() => setShareFeedback(null), 2600);
  };

  const handleShareItem = async (item: ContentItem) => {
    const shareUrl = `${window.location.origin}/ver/${encodeURIComponent(item.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${item.title} · StreamFlow`,
          text: item.description || `Mira ${item.title} en StreamFlow · AuraCine`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showShareToast("Enlace copiado");
    } catch {
      showShareToast("No se pudo copiar");
    }
  };

  const handleGoogleLogin = async () => {
    if (isNativePlatform()) {
      setAccountSection("overview");
      setAccountOpen(true);
      return;
    }
    try {
      setIsLoggingIn(true);
      setLoginError(null);
      const res = await signInOrLinkWithGoogleSmart("signin");
      if (res.status === "awaiting_browser") {
        setAccountSection("overview");
        setAccountOpen(true);
      }
    } catch (err: any) {
      console.error("Home login error:", err);
      setLoginError(getAuthErrorMessage(err));
      setTimeout(() => setLoginError(null), 7000);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const isAdmin = isAdminEmail(user?.email);

  // Global keyboard shortcuts: Ctrl+K / "/", "?", Escape
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (e.key === "/" && !isTyping && !selectedVideoItem && !isMusicPlayerOpen && !accountOpen) {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (e.key === "?" && !isTyping && !commandOpen && !selectedVideoItem && !isMusicPlayerOpen) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === "Escape") {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (playlistMenuTrackId) setPlaylistMenuTrackId(null);
        else if (selectedVideoItem) setSelectedVideoItem(null);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => window.removeEventListener("keydown", handleGlobalShortcuts);
  }, [selectedVideoItem, isMusicPlayerOpen, accountOpen, commandOpen, shortcutsOpen, playlistMenuTrackId]);

  useEffect(() => {
    document.body.style.overflow =
      selectedVideoItem || isMusicPlayerOpen || commandOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [selectedVideoItem, isMusicPlayerOpen, commandOpen]);

  const categories = useMemo(() => {
    const base = [
      "All",
      "Movies",
      "Series",
      "Música",
      "Anime",
      "Doramas",
      "Documentales",
      "Animación",
      "Videos Random",
      ...(adultState.unlocked ? ["Adulto"] : []),
    ];
    const custom = new Set<string>();
    content.forEach((item) => {
      if (!adultState.unlocked && (isAdultContentItem(item) || isAdultCategory(item.category))) {
        return;
      }
      if (item.category && !base.includes(item.category)) {
        custom.add(item.category);
      }
    });
    return [...base, ...Array.from(custom)];
  }, [content, adultState.unlocked]);

  const getCategoryTitle = (cat: string) => {
    switch (cat) {
      case "All":
        return "Todo";
      case "Movies":
        return "Películas";
      case "Series":
        return "Series";
      case "Música":
        return "Música";
      case "Anime":
        return "Anime";
      case "Doramas":
        return "Doramas";
      case "Videos Random":
        return "Videos Random";
      case "Documentales":
        return "Documentales";
      case "Animación":
        return "Animación";
      case "Adulto":
        return "Adulto (+18)";
      default:
        return cat;
    }
  };

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case "All":
        return <LayoutGrid className="w-4 h-4 text-zinc-200" />;
      case "Movies":
        return <Film className="w-4 h-4 text-zinc-200" />;
      case "Series":
        return <Tv className="w-4 h-4 text-zinc-200" />;
      case "Música":
        return <Music className="w-4 h-4 text-purple-300" />;
      case "Anime":
        return <Sparkles className="w-4 h-4 text-purple-300" />;
      case "Doramas":
        return <Heart className="w-4 h-4 text-zinc-200" />;
      case "Videos Random":
        return <Shuffle className="w-4 h-4 text-zinc-200" />;
      case "Documentales":
        return <BookOpen className="w-4 h-4 text-zinc-200" />;
      case "Animación":
        return <Smile className="w-4 h-4 text-zinc-200" />;
      case "Adulto":
        return <ShieldAlert className="w-4 h-4 text-rose-400" />;
      default:
        return <Clapperboard className="w-4 h-4 text-zinc-200" />;
    }
  };

  const safeCatalog = useMemo(
    () =>
      content.filter((item) => {
        if (!adultState.unlocked && isAdultContentItem(item)) return false;
        if (selectedCountryFilter !== "ALL") {
          const itemCountries = item.availableCountries;
          if (itemCountries && itemCountries.length > 0) {
            if (!itemCountries.includes(selectedCountryFilter)) return false;
          }
        }
        return true;
      }),
    [content, adultState.unlocked, selectedCountryFilter]
  );

  const filteredContent = useMemo(() => {
    const qNorm = normalizeSearchText(searchQuery);
    const filtered = safeCatalog.filter((item) => {
      const matchesSearch =
        !qNorm ||
        normalizeSearchText(item.title || "").includes(qNorm) ||
        normalizeSearchText(item.artist || "").includes(qNorm) ||
        normalizeSearchText(item.album || "").includes(qNorm) ||
        normalizeSearchText(item.description || "").includes(qNorm) ||
        normalizeSearchText(item.category || "").includes(qNorm) ||
        (item.tags || []).some((t) => normalizeSearchText(t).includes(qNorm)) ||
        (item.searchKeywords || []).some((k) => k.includes(qNorm));

      let matchesCategory = true;
      if (activeFilter === "Movies") {
        matchesCategory = item.type === "movie" || item.category === "Movies";
      } else if (activeFilter === "Series") {
        matchesCategory = item.type === "series" || item.category === "Series";
      } else if (activeFilter === "Música") {
        matchesCategory = item.type === "music" || item.category === "Música";
      } else if (activeFilter !== "All") {
        matchesCategory = item.category === activeFilter;
      }

      return matchesSearch && matchesCategory;
    });

    if (sortBy === "alpha") {
      return [...filtered].sort((a, b) =>
        (a.title || "").localeCompare(b.title || "", "es", { sensitivity: "base" })
      );
    }
    return filtered;
  }, [safeCatalog, searchQuery, activeFilter, sortBy]);

  // 1. Hero Featured Item (honors isFeatured flag first)
  const featuredItem = useMemo(() => {
    if (safeCatalog.length === 0) return null;
    const pinned = safeCatalog.find((i) => i.isFeatured);
    if (pinned) return pinned;
    return safeCatalog.find((i) => i.type !== "music") || safeCatalog[0];
  }, [safeCatalog]);

  const featuredBackdropSrc = useMemo(() => {
    if (!featuredItem) return cinemaDefaultPoster;
    if (featuredItem.backdropUrl) {
      return parseImageUrl(featuredItem.backdropUrl) || cinemaDefaultPoster;
    }
    if (featuredItem.type === "music") {
      return parseImageUrl(featuredItem.posterUrl) || musicAmbientBackdrop;
    }
    return parseImageUrl(featuredItem.posterUrl) || cinemaDefaultPoster;
  }, [featuredItem]);

  // 2. Continuar viendo (unfinished progress entries sorted by updatedAt desc)
  const continueWatchingItems = useMemo(() => {
    const entries = Object.values(progressMap)
      .filter((p) => p && p.lastTime >= 15 && !p.completed)
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

    const result: Array<{ item: ContentItem; progress: UserProgress }> = [];
    for (const p of entries) {
      const found = safeCatalog.find((c) => c.id === p.contentId);
      if (found && found.type !== "music") {
        result.push({ item: found, progress: p });
      }
      if (result.length >= 12) break;
    }
    return result;
  }, [progressMap, safeCatalog]);

  // 3. Estrenos (newest releases across non-adult/allowed catalog)
  const estrenosItems = useMemo(() => {
    return safeCatalog.filter((i) => i.type !== "music").slice(0, 14);
  }, [safeCatalog]);

  // 5. Música Catalog & Playlist Resolution
  const musicCatalog = useMemo(
    () => safeCatalog.filter((i) => i.type === "music" || i.category === "Música"),
    [safeCatalog]
  );

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  const visibleMusicTracks = useMemo(() => {
    if (!selectedPlaylist) return musicCatalog;
    const idSet = new Set(selectedPlaylist.trackIds);
    return musicCatalog.filter((t) => idSet.has(t.id));
  }, [musicCatalog, selectedPlaylist]);

  const musicByArtist = useMemo(() => {
    const groups = new Map<string, ContentItem[]>();
    visibleMusicTracks.forEach((track) => {
      const key = (track.artist || "Artista desconocido").trim();
      const prev = groups.get(key) || [];
      prev.push(track);
      groups.set(key, prev);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], "es"));
  }, [visibleMusicTracks]);

  const notifications = useMemo(
    () => buildCatalogNotifications(content, Boolean(user), adultState.unlocked),
    [content, user, adultState.unlocked]
  );

  const launchContentPlayer = useCallback(
    (item: ContentItem, queueOverride?: ContentItem[]) => {
      if (item.type === "music" || item.category === "Música") {
        setSelectedVideoItem(null);
        setActiveQueueOverride(queueOverride || null);
        setSelectedMusicTrack(item);
        setIsMusicPlayerOpen(true);
        return;
      }

      const saved = progressMap[item.id];
      setSelectedVideoItem(item);
      if (item.type === "series" && item.episodes && item.episodes.length > 0) {
        const savedEp =
          saved?.lastEpisode !== undefined
            ? item.episodes.find((ep) => ep.number === saved.lastEpisode)
            : undefined;
        const chosenEp = savedEp || item.episodes[0];
        setActiveEpisode(chosenEp);
        setVideoInitialStartTime(
          saved?.lastEpisode === chosenEp.number ? saved?.lastTime || 0 : 0
        );
      } else {
        setActiveEpisode(null);
        setVideoInitialStartTime(saved?.lastTime || 0);
      }
    },
    [progressMap]
  );

  const handleOpenItem = useCallback(
    (item: ContentItem) => {
      if (isAdultContentItem(item) && !adultState.unlocked) {
        setPendingAdultItem(item);
        setAdultModalOpen(true);
        return;
      }
      launchContentPlayer(item);
    },
    [adultState.unlocked, launchContentPlayer]
  );

  // Open deep-linked `/ver/:contentId` once content loads
  useEffect(() => {
    if (!initialContentId || deepLinkOpenedRef.current === initialContentId) return;
    const target = content.find((c) => c.id === initialContentId);
    if (target) {
      deepLinkOpenedRef.current = initialContentId;
      handleOpenItem(target);
    }
  }, [initialContentId, content, handleOpenItem]);

  const handleSwitchEpisode = useCallback(
    (ep: Episode) => {
      setActiveEpisode(ep);
      if (selectedVideoItem) {
        const saved = progressMap[selectedVideoItem.id];
        setVideoInitialStartTime(
          saved?.lastEpisode === ep.number ? saved?.lastTime || 0 : 0
        );
      } else {
        setVideoInitialStartTime(0);
      }
    },
    [selectedVideoItem, progressMap]
  );

  const handleToggleFavorite = useCallback((_e: React.MouseEvent, item: ContentItem) => {
    toggleMyList(item.id);
  }, []);

  const handleDismissProgress = useCallback(
    async (_e: React.MouseEvent, item: ContentItem) => {
      setProgressMap((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await dismissContinueWatching(item.id);
    },
    []
  );

  const handleSurpriseMe = useCallback(() => {
    const pool = filteredContent.length > 0 ? filteredContent : safeCatalog;
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    handleOpenItem(picked);
  }, [filteredContent, safeCatalog, handleOpenItem]);

  const handleVideoProgress = useCallback(
    (time: number, duration?: number) => {
      if (!selectedVideoItem) return;
      saveWatchProgress(selectedVideoItem.id, time, activeEpisode?.number, duration);
      const completed =
        typeof duration === "number" && duration >= 30 ? time / duration >= 0.93 : false;
      setProgressMap((prev) => ({
        ...prev,
        [selectedVideoItem.id]: {
          contentId: selectedVideoItem.id,
          lastTime: Math.floor(time),
          duration: duration && duration > 0 ? Math.floor(duration) : prev[selectedVideoItem.id]?.duration,
          completed,
          lastEpisode: activeEpisode?.number,
          updatedAt: Date.now(),
        },
      }));
    },
    [selectedVideoItem, activeEpisode]
  );

  const activeVideoServers = useMemo(() => {
    if (!selectedVideoItem) return [{ name: "Servidor Principal", url: "" }];
    if (activeEpisode) {
      return activeEpisode.servers && activeEpisode.servers.length > 0
        ? activeEpisode.servers
        : [{ name: "Servidor Principal", url: "" }];
    }
    return selectedVideoItem.servers && selectedVideoItem.servers.length > 0
      ? selectedVideoItem.servers
      : [{ name: "Servidor Principal", url: "" }];
  }, [selectedVideoItem, activeEpisode]);

  const nextEpisodeInfo = useMemo(() => {
    if (!selectedVideoItem || selectedVideoItem.type !== "series" || !activeEpisode) {
      return null;
    }
    const eps = selectedVideoItem.episodes || [];
    const idx = eps.findIndex((e) => e.number === activeEpisode.number);
    if (idx < 0 || idx >= eps.length - 1) return null;
    return eps[idx + 1];
  }, [selectedVideoItem, activeEpisode]);

  const handleLoadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      await loadMoreCatalogItems();
    } finally {
      setLoadingMore(false);
    }
  };

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim()) return;
    const pl = createPlaylist(newPlaylistName.trim());
    setNewPlaylistName("");
    setCreatingPlaylist(false);
    setSelectedPlaylistId(pl.id);
  };

  const scrollRail = (id: string, dir: "left" | "right") => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollBy({
      left: dir === "left" ? -el.clientWidth * 0.75 : el.clientWidth * 0.75,
      behavior: "smooth",
    });
  };

  const nonMusicCategories = useMemo(
    () => categories.filter((c) => c !== "All" && c !== "Música"),
    [categories]
  );

  return (
    <div className="min-h-screen bg-black text-white selection:bg-purple-600/50 selection:text-white pb-24 overflow-x-hidden">
      {/* Top Navigation Bar */}
      <nav className="fixed top-0 inset-x-0 z-50 bg-black/82 backdrop-blur-2xl border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="px-3 sm:px-6 md:px-10 py-3 flex items-center justify-between gap-3 max-w-[1440px] mx-auto">
          {/* Brand */}
          <div className="flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveFilter("All");
                setSearchQuery("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex items-center gap-2.5 cursor-pointer group shrink-0"
              title="StreamFlow · AuraCine - Inicio"
            >
              <div className="w-8 h-8 rounded-xl bg-white text-black flex items-center justify-center font-black text-xs tracking-tighter ring-1 ring-purple-500/50 group-hover:scale-105 transition-transform">
                SF
              </div>
              <div className="hidden xs:flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-lg sm:text-xl font-black tracking-tight text-white">
                  StreamFlow
                </span>
                <span className="text-[11px] font-semibold text-zinc-500 hidden md:inline">
                  AuraCine
                </span>
              </div>
            </button>

            <div className="hidden lg:flex items-center gap-1">
              {[
                { id: "All", label: "Inicio" },
                { id: "Movies", label: "Películas" },
                { id: "Series", label: "Series" },
                { id: "Música", label: "Música" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveFilter(tab.id);
                    setSearchQuery("");
                    if (tab.id === "Música") {
                      setTimeout(() => {
                        document.getElementById("seccion-musica")?.scrollIntoView({ behavior: "smooth" });
                      }, 60);
                    }
                  }}
                  className={cn(
                    "relative px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer",
                    activeFilter === tab.id
                      ? "text-white"
                      : "text-zinc-400 hover:text-white"
                  )}
                >
                  {activeFilter === tab.id && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-white/10 border border-white/15 -z-10"
                    />
                  )}
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Command Palette Trigger */}
          <div className="flex-1 max-w-xs sm:max-w-sm md:max-w-md min-w-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full flex items-center justify-between gap-2 bg-[#0d0d10] hover:bg-[#141418] border border-white/12 hover:border-purple-400/50 rounded-full py-1.5 sm:py-2 px-3.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
              aria-label="Abrir buscador inteligente"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                <span className="truncate">
                  {searchQuery ? searchQuery : "Buscar títulos o preguntar a la IA..."}
                </span>
              </span>
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-black border border-white/15 text-[10px] font-mono text-zinc-400 shrink-0">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden xl:flex items-center justify-center w-9 h-9 rounded-xl bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Atajos de teclado (?)"
              aria-label="Atajos de teclado"
            >
              <Keyboard className="w-4 h-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCountryPicker(!showCountryPicker)}
                className="flex items-center gap-1.5 bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-white py-1.5 sm:py-2 px-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Filtrar por país"
              >
                <span className="text-sm">
                  {selectedCountryFilter === "ALL"
                    ? "🌎"
                    : SUPPORTED_COUNTRIES.find((c) => c.code === selectedCountryFilter)
                        ?.flag || "🌎"}
                </span>
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>

              {showCountryPicker && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowCountryPicker(false)}
                  />
                  <div className="absolute right-0 mt-2 z-50 w-56 bg-[#0a0a0c] border border-white/12 rounded-2xl shadow-2xl p-1.5 space-y-0.5 max-h-64 overflow-y-auto custom-scrollbar">
                    <p className="text-[10px] uppercase font-bold text-zinc-500 px-3 py-1.5">
                      País de Disponibilidad
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCountryFilter("ALL");
                        setShowCountryPicker(false);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-left cursor-pointer",
                        selectedCountryFilter === "ALL"
                          ? "bg-white text-black"
                          : "text-zinc-300 hover:bg-white/8 hover:text-white"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <span>🌎</span>
                        <span>Todos los países</span>
                      </span>
                      {selectedCountryFilter === "ALL" && <Check className="w-3.5 h-3.5" />}
                    </button>

                    {SUPPORTED_COUNTRIES.map((cty) => (
                      <button
                        key={cty.code}
                        type="button"
                        onClick={() => {
                          setSelectedCountryFilter(cty.code);
                          setShowCountryPicker(false);
                        }}
                        className={cn(
                          "w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-left cursor-pointer",
                          selectedCountryFilter === cty.code
                            ? "bg-white text-black"
                            : "text-zinc-300 hover:bg-white/8 hover:text-white"
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span>{cty.flag}</span>
                          <span className="truncate">{cty.name}</span>
                        </span>
                        {selectedCountryFilter === cty.code && (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <PWAInstallButton />

            <NotificationCenter
              notifications={notifications}
              onOpenContent={handleOpenItem}
              onOpenAccountNotifications={() => {
                setAccountSection("notifications");
                setAccountOpen(true);
              }}
            />

            <UserProfileMenu
              user={user}
              onOpenAccount={() => {
                setAccountSection("overview");
                setAccountOpen(true);
              }}
            />

            {!user && (
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isLoggingIn}
                className="flex items-center gap-1.5 bg-white hover:bg-zinc-200 text-black px-3 py-1.5 sm:py-2 rounded-xl text-xs font-black transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                {isLoggingIn ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-black" />
                ) : (
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.04h3.88c2.27-2.09 3.665-5.17 3.665-9.14z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.04c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.24v3.13C3.26 21.36 7.33 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.28c-.25-.72-.38-1.49-.38-2.28s.13-1.56.38-2.28V6.57H1.24C.45 8.14 0 9.92 0 12s.45 3.86 1.24 5.43l4.04-3.15z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.24 6.57l4.04 3.15c.95-2.83 3.6-4.97 6.72-4.97z" />
                  </svg>
                )}
                <span className="hidden xs:inline">{isLoggingIn ? "Accediendo..." : "Acceder"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Quick Filter Bar */}
        <div className="lg:hidden px-3 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: "All", label: "Inicio" },
            { id: "Movies", label: "Películas" },
            { id: "Series", label: "Series" },
            { id: "Música", label: "Música" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveFilter(tab.id);
                setSearchQuery("");
              }}
              className={cn(
                "px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                activeFilter === tab.id
                  ? "bg-white text-black"
                  : "bg-[#111114] text-zinc-400"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loginError && (
          <div className="mx-4 sm:mx-8 mb-3 p-3 bg-red-950/90 border border-red-500/40 text-red-200 text-xs rounded-2xl flex items-center justify-between gap-3">
            <span>{loginError}</span>
            <button onClick={() => setLoginError(null)} className="text-red-300 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </nav>

      {/* Share confirmation toast */}
      <AnimatePresence>
        {shareFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-white text-black text-xs font-bold shadow-2xl flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5 text-purple-600" />
            <span>{shareFeedback}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. HERO SHOWCASE */}
      {isLoading && content.length === 0 ? (
        <header className="relative w-full overflow-hidden flex flex-col justify-end pt-32 sm:pt-36 pb-12 sm:pb-16 px-4 sm:px-8 md:px-12 min-h-[58vh] sm:min-h-[68vh] bg-black">
          <div className="max-w-3xl mx-auto md:mx-0 md:ml-[max(0px,calc((100vw-80rem)/2))] space-y-4 w-full">
            <div className="h-3.5 w-44 rounded-md aura-shimmer" />
            <div className="h-12 sm:h-16 w-3/4 max-w-lg rounded-xl aura-shimmer" />
            <div className="h-4 w-full max-w-xl rounded-lg aura-shimmer" />
            <div className="h-4 w-2/3 max-w-md rounded-lg aura-shimmer" />
            <div className="flex items-center gap-3 pt-2">
              <div className="h-11 w-44 rounded-full aura-shimmer" />
              <div className="h-11 w-32 rounded-full aura-shimmer" />
            </div>
          </div>
        </header>
      ) : featuredItem ? (
        <header
          ref={heroRef}
          className="relative w-full overflow-hidden flex flex-col justify-end pt-32 sm:pt-36 pb-12 sm:pb-16 px-4 sm:px-8 md:px-12 min-h-[60vh] sm:min-h-[70vh] bg-black"
        >
          <motion.div
            style={{ y: heroImageY }}
            className="absolute inset-0 z-0 will-change-transform"
          >
            <img
              src={featuredBackdropSrc}
              className="w-full h-full object-cover object-center opacity-42 scale-105"
              alt={featuredItem.title}
              referrerPolicy="no-referrer"
              decoding="async"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = cinemaDefaultPoster;
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/62 to-black/28" />
            <div className="absolute inset-0 bg-gradient-to-r from-black via-black/58 to-transparent" />
            <div className="absolute -bottom-12 left-1/4 w-[420px] h-[220px] bg-purple-700/14 rounded-full blur-[110px] pointer-events-none" />
          </motion.div>

          <motion.div
            style={{ opacity: heroContentOpacity }}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 max-w-3xl mx-auto md:mx-0 md:ml-[max(0px,calc((100vw-80rem)/2))] space-y-4"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-zinc-300">
              <span className="text-purple-300">StreamFlow</span> · AuraCine ·{" "}
              {featuredItem.type === "music"
                ? "Música"
                : featuredItem.type === "series"
                ? "Serie"
                : "Película"}
              {featuredItem.year ? ` · ${featuredItem.year}` : ""}
            </p>

            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black leading-[1.04] tracking-tight text-white text-balance">
              {featuredItem.title}
            </h1>

            <p className="text-zinc-300 text-sm sm:text-base line-clamp-3 max-w-2xl leading-relaxed">
              {featuredItem.description ||
                "Reproducción fluida en alta definición con optimización para redes lentas, cine, series y música."}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleOpenItem(featuredItem)}
                className="bg-white hover:bg-zinc-200 text-black px-7 py-3 rounded-full font-black text-sm flex items-center gap-2 transition-all active:scale-95 shadow-2xl cursor-pointer"
              >
                {featuredItem.type === "music" ? (
                  <>
                    <Music className="w-4 h-4" /> Escuchar ahora
                  </>
                ) : (
                  <>
                    <Play className="fill-current w-4 h-4" /> Reproducir ahora
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => toggleMyList(featuredItem.id)}
                className={cn(
                  "px-5 py-3 rounded-full font-bold text-sm flex items-center gap-2 transition-colors border cursor-pointer backdrop-blur-md",
                  myListIds.includes(featuredItem.id)
                    ? "bg-purple-600/25 border-purple-400/60 text-white"
                    : "bg-white/8 hover:bg-white/15 text-white border-white/18"
                )}
              >
                <Heart
                  className={cn(
                    "w-4 h-4",
                    myListIds.includes(featuredItem.id) && "fill-current text-purple-300"
                  )}
                />
                <span>
                  {myListIds.includes(featuredItem.id) ? "En Favoritos" : "Favoritos"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleShareItem(featuredItem)}
                className="w-11 h-11 rounded-full bg-white/8 hover:bg-white/16 border border-white/18 text-zinc-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-md"
                title="Compartir enlace directo"
                aria-label="Compartir enlace directo"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </header>
      ) : (
        <header className="relative min-h-[44vh] w-full flex items-center justify-center p-8 pt-32 bg-black text-center">
          <div className="max-w-xl space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-white/6 border border-white/12 flex items-center justify-center text-purple-400 mx-auto">
              <Film className="w-8 h-8" />
            </div>
            <h1 className="text-3xl sm:text-5xl font-black text-white text-balance">
              StreamFlow · AuraCine
            </h1>
            <p className="text-zinc-400 text-sm">
              Películas, series, anime y música MP3 en un entorno puro y rápido.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin-portal-secure")}
                className="bg-white hover:bg-zinc-200 text-black px-7 py-3 rounded-full font-bold text-sm transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Settings className="w-4 h-4" /> Ir al Panel Admin
              </button>
            )}
          </div>
        </header>
      )}

      {/* Main Content Flow: Continuar viendo → Estrenos → Categorías → Música */}
      <main
        id="catalogo-secciones"
        className="px-4 sm:px-8 md:px-12 space-y-14 relative z-20 pt-2 max-w-[1440px] mx-auto scroll-mt-24"
      >
        {selectedCountryFilter !== "ALL" && (
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0a0a0c] border border-white/12 text-xs">
            <span className="flex items-center gap-2 text-zinc-200">
              <span>{SUPPORTED_COUNTRIES.find((c) => c.code === selectedCountryFilter)?.flag}</span>
              <span>
                Disponible en{" "}
                <strong>
                  {SUPPORTED_COUNTRIES.find((c) => c.code === selectedCountryFilter)?.name}
                </strong>
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedCountryFilter("ALL")}
              className="text-purple-300 hover:text-white font-bold cursor-pointer"
            >
              Ver todos
            </button>
          </div>
        )}

        {/* Skeleton */}
        {isLoading && content.length === 0 ? (
          <div className="space-y-12">
            {[0, 1].map((shelf) => (
              <section key={shelf} className="space-y-4">
                <div className="h-6 w-48 rounded-lg aura-shimmer" />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
                  {[0, 1, 2, 3, 4, 5].map((card) => (
                    <div key={card} className="space-y-2.5">
                      <div className="aspect-[2/3] w-full rounded-2xl aura-shimmer" />
                      <div className="h-3.5 w-4/5 rounded aura-shimmer" />
                      <div className="h-3 w-1/2 rounded aura-shimmer" />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : searchQuery.trim() !== "" ? (
          /* Filtered Search Results View */
          <section className="space-y-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-white/6 border border-white/10 text-purple-300">
                  <Search className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">
                    Resultados
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-white">
                    "{searchQuery}"
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="bg-[#111114] hover:bg-zinc-900 text-zinc-200 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-white/12 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Limpiar
              </button>
            </div>

            {filteredContent.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
                {filteredContent.map((item) => (
                  <ContentCard
                    key={item.id}
                    item={item}
                    onClick={handleOpenItem}
                    isBookmarked={myListIds.includes(item.id)}
                    onToggleBookmark={handleToggleFavorite}
                    progressTime={progressMap[item.id]?.lastTime}
                    progressDuration={progressMap[item.id]?.duration}
                    isAdultLocked={isAdultContentItem(item) && !adultState.unlocked}
                    isAdultBlurred={isAdultContentItem(item) && adultState.unlocked && adultState.blurCovers}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-16 bg-[#0a0a0c] border border-white/10 rounded-3xl p-8 space-y-3">
                <Search className="w-10 h-10 text-zinc-700 mx-auto" />
                <p className="text-white font-bold text-base">
                  Sin resultados para "{searchQuery}"
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="bg-white hover:bg-zinc-200 text-black text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer"
                >
                  Ver todo el catálogo
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* 2. CONTINUAR VIENDO */}
            {continueWatchingItems.length > 0 && activeFilter === "All" && (
              <motion.section
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-white/6 border border-white/10 text-purple-300">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-xl sm:text-2xl font-black text-white">
                        Continuar viendo
                      </h2>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-continuar", "left")}
                      className="w-8 h-8 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-continuar", "right")}
                      className="w-8 h-8 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Siguiente"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
                  id="rail-continuar"
                  className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
                >
                  {continueWatchingItems.map(({ item, progress }) => (
                    <div
                      key={item.id}
                      className="w-[44vw] xs:w-[34vw] sm:w-[24vw] md:w-[19vw] lg:w-[15vw] max-w-[205px] shrink-0 snap-start"
                    >
                      <ContentCard
                        item={item}
                        onClick={handleOpenItem}
                        isBookmarked={myListIds.includes(item.id)}
                        onToggleBookmark={handleToggleFavorite}
                        progressTime={progress.lastTime}
                        progressDuration={progress.duration}
                        onDismissProgress={handleDismissProgress}
                        isAdultBlurred={isAdultContentItem(item) && adultState.unlocked && adultState.blurCovers}
                      />
                    </div>
                  ))}
                </div>
              </motion.section>
            )}

            {/* 3. ESTRENOS */}
            {estrenosItems.length > 0 && activeFilter === "All" && (
              <motion.section
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-white/6 border border-white/10 text-purple-300">
                      <Flame className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-xl sm:text-2xl font-black text-white">
                        Estrenos
                      </h2>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-estrenos", "left")}
                      className="w-8 h-8 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-estrenos", "right")}
                      className="w-8 h-8 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Siguiente"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
                  id="rail-estrenos"
                  className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
                >
                  {estrenosItems.map((item) => (
                    <div
                      key={item.id}
                      className="w-[44vw] xs:w-[34vw] sm:w-[24vw] md:w-[19vw] lg:w-[15vw] max-w-[205px] shrink-0 snap-start"
                    >
                      <ContentCard
                        item={item}
                        onClick={handleOpenItem}
                        isBookmarked={myListIds.includes(item.id)}
                        onToggleBookmark={handleToggleFavorite}
                        progressTime={progressMap[item.id]?.lastTime}
                        progressDuration={progressMap[item.id]?.duration}
                        isAdultLocked={isAdultContentItem(item) && !adultState.unlocked}
                        isAdultBlurred={isAdultContentItem(item) && adultState.unlocked && adultState.blurCovers}
                      />
                    </div>
                  ))}
                </div>
              </motion.section>
            )}

            {/* 4. CATEGORÍAS */}
            {safeCatalog.length > 0 && (
              <section id="seccion-categorias" className="space-y-8 scroll-mt-24">
                {/* Category Filter Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                    {categories.map((cat) => {
                      const active = activeFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setActiveFilter(cat)}
                          className={cn(
                            "relative px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border",
                            active
                              ? "text-black border-white"
                              : "bg-[#0d0d10] text-zinc-400 hover:text-white border-white/10"
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="category-active-pill"
                              transition={{ type: "spring", stiffness: 400, damping: 32 }}
                              className="absolute inset-0 bg-white rounded-xl -z-10"
                            />
                          )}
                          {getCategoryTitle(cat)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (adultState.unlocked) {
                          lockAdultMode();
                        } else {
                          setPendingAdultItem(null);
                          setAdultModalOpen(true);
                        }
                      }}
                      className={cn(
                        "h-8 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        adultState.unlocked
                          ? "bg-rose-600/20 hover:bg-rose-600/35 border-rose-500/45 text-rose-200"
                          : "bg-[#0d0d10] hover:bg-zinc-900 border-white/12 text-zinc-300 hover:text-white"
                      )}
                      title={
                        adultState.unlocked
                          ? "Desactivar categoría Adulto (+18)"
                          : "Activar categoría Adulto (+18)"
                      }
                    >
                      {adultState.unlocked ? (
                        <Unlock className="w-3.5 h-3.5 text-rose-300" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{adultState.unlocked ? "+18 Activo" : "+18"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSortBy((prev) => (prev === "recent" ? "alpha" : "recent"))
                      }
                      className="h-8 px-3 rounded-xl bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Cambiar orden"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-purple-300" />
                      <span>{sortBy === "recent" ? "Recientes" : "A–Z"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSurpriseMe}
                      className="h-8 px-3.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-100 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Reproducir algo aleatorio"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Sorpréndeme</span>
                    </button>
                  </div>
                </div>

                {/* Filtered Single Category Grid */}
                {activeFilter !== "All" && activeFilter !== "Música" ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-white/6 border border-white/10">
                          {getCategoryIcon(activeFilter)}
                        </div>
                        <div>
                          <h2 className="text-xl sm:text-2xl font-black text-white">
                            {getCategoryTitle(activeFilter)}
                          </h2>
                          <p className="text-xs text-zinc-500 tabular-nums">
                            {filteredContent.length}{" "}
                            {filteredContent.length === 1 ? "título" : "títulos"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {isAdultCategory(activeFilter) && (
                          <button
                            type="button"
                            onClick={() => toggleAdultBlurCovers()}
                            className="bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-100 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            {adultState.blurCovers ? (
                              <>
                                <Eye className="w-3.5 h-3.5" /> Mostrar
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5" /> Borrosas
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveFilter("All")}
                          className="bg-white/8 hover:bg-white/15 text-white px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Ver todo
                        </button>
                      </div>
                    </div>

                    {filteredContent.length > 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
                        {filteredContent.map((item) => (
                          <ContentCard
                            key={item.id}
                            item={item}
                            onClick={handleOpenItem}
                            isBookmarked={myListIds.includes(item.id)}
                            onToggleBookmark={handleToggleFavorite}
                            progressTime={progressMap[item.id]?.lastTime}
                            progressDuration={progressMap[item.id]?.duration}
                            isAdultLocked={isAdultContentItem(item) && !adultState.unlocked}
                            isAdultBlurred={isAdultContentItem(item) && adultState.unlocked && adultState.blurCovers}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-14 bg-[#0a0a0c] border border-white/10 rounded-3xl space-y-3">
                        <p className="text-white font-bold text-sm">
                          No hay títulos en esta categoría todavía.
                        </p>
                      </div>
                    )}
                  </div>
                ) : activeFilter === "All" ? (
                  /* Non-music Category Shelves */
                  <div className="space-y-12">
                    {nonMusicCategories.map((cat) => {
                      const catContent = filteredContent.filter(
                        (i) =>
                          i.category === cat ||
                          (cat === "Movies" && i.type === "movie") ||
                          (cat === "Series" && i.type === "series")
                      );
                      const uniqueContent = Array.from(
                        new Map(catContent.map((i) => [i.id, i])).values()
                      );
                      if (uniqueContent.length === 0) return null;

                      return (
                        <motion.div
                          key={cat}
                          initial={{ opacity: 0, y: 14 }}
                          whileInView={{ opacity: 1, y: 0 }}
                          viewport={{ once: true, amount: 0.1 }}
                          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                          className="space-y-4"
                        >
                          <div className="flex items-center justify-between border-b border-white/8 pb-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                                {getCategoryIcon(cat)}
                              </div>
                              <h2 className="text-lg sm:text-xl font-black text-white">
                                {getCategoryTitle(cat)}
                              </h2>
                            </div>

                            <div className="flex items-center gap-3">
                              {isAdultCategory(cat) && (
                                <button
                                  type="button"
                                  onClick={() => toggleAdultBlurCovers()}
                                  className="px-2.5 py-1 rounded-xl bg-rose-600/20 border border-rose-500/35 text-rose-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  {adultState.blurCovers ? (
                                    <><Eye className="w-3 h-3" /> Mostrar</>
                                  ) : (
                                    <><EyeOff className="w-3 h-3" /> Borrosas</>
                                  )}
                                </button>
                              )}
                              <span className="text-xs text-zinc-500 font-mono tabular-nums">
                                {uniqueContent.length}
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveFilter(cat)}
                                className="text-xs font-bold text-zinc-300 hover:text-purple-300 flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <span>Ver más</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-4 sm:gap-5">
                            {uniqueContent.slice(0, 14).map((item) => (
                              <ContentCard
                                key={item.id}
                                item={item}
                                onClick={handleOpenItem}
                                isBookmarked={myListIds.includes(item.id)}
                                onToggleBookmark={handleToggleFavorite}
                                progressTime={progressMap[item.id]?.lastTime}
                                progressDuration={progressMap[item.id]?.duration}
                                isAdultLocked={isAdultContentItem(item) && !adultState.unlocked}
                                isAdultBlurred={isAdultContentItem(item) && adultState.unlocked && adultState.blurCovers}
                              />
                            ))}
                          </div>
                        </motion.div>
                      );
                    })}

                    {hasMore && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          onClick={handleLoadMore}
                          disabled={loadingMore}
                          className="px-6 py-2.5 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/15 text-xs font-bold text-zinc-200 hover:text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          {loadingMore ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : null}
                          <span>{loadingMore ? "Cargando..." : "Cargar más títulos"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </section>
            )}

            {/* 5. MÚSICA HUB (Pure Black Dedicated Showcase with Playlists & Quick-Play Rows) */}
            {(musicCatalog.length > 0 || activeFilter === "Música") && (
              <motion.section
                id="seccion-musica"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                className="relative rounded-3xl p-5 sm:p-7 border border-white/12 overflow-hidden bg-[#070709] scroll-mt-24 space-y-6"
              >
                <img
                  src={musicAmbientBackdrop}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-14 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/85 via-black/78 to-black/95 pointer-events-none" />
                <div className="absolute -top-20 -right-16 w-80 h-80 bg-purple-700/16 rounded-full blur-[110px] pointer-events-none" />

                {/* Music Header */}
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-white/6 border border-white/12 flex items-center justify-center text-purple-300 shrink-0">
                      <Disc3 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                        Música
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Audio MP3 con listas personales, cola y controles de pantalla bloqueada
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMusicGroupBy((prev) => (prev === "all" ? "artist" : "all"))}
                      className={cn(
                        "h-8 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer",
                        musicGroupBy === "artist"
                          ? "bg-white text-black border-white"
                          : "bg-black/70 text-zinc-300 border-white/12 hover:text-white"
                      )}
                    >
                      {musicGroupBy === "artist" ? "Por artista" : "Lista directa"}
                    </button>

                    {visibleMusicTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          launchContentPlayer(
                            visibleMusicTracks[0],
                            visibleMusicTracks
                          )
                        }
                        className="h-8 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Reproducir todo</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Personal Playlists Bar */}
                <div className="relative z-10 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistId(null)}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer",
                      selectedPlaylistId === null
                        ? "bg-white text-black border-white"
                        : "bg-black/60 text-zinc-400 hover:text-white border-white/10"
                    )}
                  >
                    Todas ({musicCatalog.length})
                  </button>

                  {playlists.map((pl) => (
                    <div key={pl.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedPlaylistId(pl.id)}
                        className={cn(
                          "px-3 py-1.5 rounded-l-xl text-xs font-bold border transition-colors cursor-pointer",
                          selectedPlaylistId === pl.id
                            ? "bg-purple-600 text-white border-purple-500"
                            : "bg-black/60 text-zinc-300 hover:text-white border-white/10"
                        )}
                      >
                        {pl.name} ({pl.trackIds.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedPlaylistId === pl.id) setSelectedPlaylistId(null);
                          deletePlaylist(pl.id);
                        }}
                        title={`Eliminar lista ${pl.name}`}
                        aria-label={`Eliminar lista ${pl.name}`}
                        className="px-2 py-1.5 rounded-r-xl bg-black/60 border border-l-0 border-white/10 text-zinc-500 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}

                  {creatingPlaylist ? (
                    <form onSubmit={handleCreatePlaylist} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newPlaylistName}
                        onChange={(e) => setNewPlaylistName(e.target.value)}
                        placeholder="Nombre de lista..."
                        autoFocus
                        className="h-8 px-3 rounded-xl bg-black border border-white/20 text-xs text-white outline-none focus:border-purple-400 w-40"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3 rounded-xl bg-white text-black text-xs font-bold cursor-pointer"
                      >
                        Crear
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreatingPlaylist(false)}
                        className="h-8 px-2 text-zinc-500 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCreatingPlaylist(true)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-dashed border-white/20 text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Nueva lista
                    </button>
                  )}
                </div>

                {/* Tracks List */}
                <div className="relative z-10 space-y-6">
                  {visibleMusicTracks.length === 0 ? (
                    <div className="py-12 text-center text-xs text-zinc-500 bg-black/50 rounded-2xl border border-white/8">
                      {selectedPlaylist
                        ? "Esta lista está vacía. Toca el botón + junto a cualquier canción para agregarla."
                        : "Aún no hay pistas musicales publicadas."}
                    </div>
                  ) : musicGroupBy === "artist" ? (
                    musicByArtist.map(([artist, tracks]) => (
                      <div key={artist} className="space-y-2.5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 px-1">
                          {artist} · {tracks.length}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {tracks.map((track, idx) => {
                            const cover =
                              parseImageUrl(track.posterUrl) || musicVinylCover;
                            const isFav = myListIds.includes(track.id);
                            return (
                              <div
                                key={track.id}
                                className="relative group flex items-center gap-3 p-2.5 rounded-2xl bg-black/60 hover:bg-white/8 border border-white/8 hover:border-purple-400/45 transition-all"
                              >
                                <button
                                  type="button"
                                  onClick={() => launchContentPlayer(track, visibleMusicTracks)}
                                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <span className="w-5 text-[11px] font-mono text-zinc-600 text-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <img
                                    src={cover}
                                    alt={track.title}
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLImageElement).src = musicVinylCover;
                                    }}
                                    className="w-11 h-11 rounded-xl object-cover shrink-0 border border-white/10"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-white truncate group-hover:text-purple-200">
                                      {track.title}
                                    </p>
                                    <p className="text-xs text-zinc-400 truncate">
                                      {track.album || track.artist || "Música"}
                                    </p>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleMyList(track.id)}
                                  className={cn(
                                    "p-1.5 rounded-lg cursor-pointer transition-colors",
                                    isFav ? "text-purple-400" : "text-zinc-500 hover:text-white"
                                  )}
                                  aria-label="Favorito"
                                >
                                  <Heart className={cn("w-4 h-4", isFav && "fill-current")} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {visibleMusicTracks.map((track, idx) => {
                        const cover = parseImageUrl(track.posterUrl) || musicVinylCover;
                        const isFav = myListIds.includes(track.id);
                        return (
                          <div
                            key={track.id}
                            className="relative group flex items-center gap-3 p-2.5 rounded-2xl bg-black/60 hover:bg-white/8 border border-white/8 hover:border-purple-400/45 transition-all"
                          >
                            <button
                              type="button"
                              onClick={() => launchContentPlayer(track, visibleMusicTracks)}
                              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <span className="w-5 text-[11px] font-mono text-zinc-600 text-center shrink-0">
                                {idx + 1}
                              </span>
                              <div className="relative w-11 h-11 shrink-0">
                                <img
                                  src={cover}
                                  alt={track.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = musicVinylCover;
                                  }}
                                  className="w-11 h-11 rounded-xl object-cover border border-white/10"
                                />
                                <div className="absolute inset-0 rounded-xl bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Play className="w-4 h-4 text-white fill-current" />
                                </div>
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-white truncate group-hover:text-purple-200">
                                  {track.title}
                                </p>
                                <p className="text-xs text-zinc-400 truncate">
                                  {track.artist || "Música"}
                                  {track.album ? ` · ${track.album}` : ""}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0 relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setPlaylistMenuTrackId((prev) =>
                                    prev === track.id ? null : track.id
                                  )
                                }
                                title="Agregar a lista"
                                aria-label="Agregar a lista"
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer"
                              >
                                <ListPlus className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleMyList(track.id)}
                                title={isFav ? "En Favoritos" : "Guardar"}
                                aria-label="Favorito"
                                className={cn(
                                  "p-1.5 rounded-lg cursor-pointer transition-colors",
                                  isFav ? "text-purple-400" : "text-zinc-500 hover:text-white"
                                )}
                              >
                                <Heart className={cn("w-4 h-4", isFav && "fill-current")} />
                              </button>

                              {playlistMenuTrackId === track.id && (
                                <div className="absolute right-0 bottom-10 z-30 w-52 bg-[#0a0a0c] border border-white/15 rounded-2xl p-2 shadow-2xl space-y-1">
                                  <p className="text-[10px] font-bold uppercase text-zinc-500 px-2 py-1">
                                    Añadir a lista
                                  </p>
                                  {playlists.length === 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const pl = createPlaylist("Favoritas", track.id);
                                        setPlaylistMenuTrackId(null);
                                        showShareToast(`Añadida a ${pl.name}`);
                                      }}
                                      className="w-full text-left px-2.5 py-2 rounded-xl text-xs text-purple-200 hover:bg-white/10 font-bold cursor-pointer"
                                    >
                                      + Crear lista "Favoritas"
                                    </button>
                                  ) : (
                                    playlists.map((pl) => {
                                      const inPl = pl.trackIds.includes(track.id);
                                      return (
                                        <button
                                          key={pl.id}
                                          type="button"
                                          onClick={() => {
                                            toggleTrackInPlaylist(pl.id, track.id);
                                            setPlaylistMenuTrackId(null);
                                          }}
                                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
                                        >
                                          <span className="truncate">{pl.name}</span>
                                          {inPl && <Check className="w-3.5 h-3.5 text-purple-400 shrink-0" />}
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </>
        )}

        {/* Empty Catalog */}
        {!isLoading && content.length === 0 && !hasConnectionError && (
          <div className="text-center py-20 space-y-5 bg-[#0a0a0c] border border-white/10 rounded-3xl p-8 max-w-2xl mx-auto">
            <LayoutGrid className="w-12 h-12 text-zinc-700 mx-auto" />
            <div className="space-y-1.5">
              <p className="text-white text-lg font-bold">
                El catálogo está listo para tus estrenos
              </p>
              <p className="text-zinc-500 text-xs">
                Próximamente se publicarán películas, series y música.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin-portal-secure")}
                className="bg-white hover:bg-zinc-200 text-black px-7 py-3 rounded-full font-bold text-xs cursor-pointer"
              >
                Abrir Panel de Administración
              </button>
            )}
          </div>
        )}

        {/* Connection Error */}
        {hasConnectionError && (
          <div className="text-center py-16 space-y-4 bg-[#0a0a0c] border border-white/10 rounded-3xl p-8 max-w-xl mx-auto">
            <p className="text-zinc-200 text-sm font-bold">
              No se pudo conectar con la base de datos
            </p>
            <button
              type="button"
              onClick={refreshCatalog}
              className="bg-white hover:bg-zinc-200 text-black px-6 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reintentar
            </button>
          </div>
        )}

        {/* Footer */}
        <footer className="pt-14 pb-8 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-zinc-500 text-xs">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-white text-black flex items-center justify-center font-black text-[11px] tracking-tighter ring-1 ring-purple-500/40">
              SF
            </div>
            <span className="font-black text-white">StreamFlow</span>
            <span>·</span>
            <span className="font-semibold text-zinc-300">AuraCine</span>
            <span>·</span>
            <span>© 2026 streamflow.edgeone.dev</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-semibold text-xs">
            <button
              type="button"
              onClick={() => {
                setLegalTab("privacy");
                setLegalOpen(true);
              }}
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 text-purple-400" />
              <span>Política de Privacidad</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLegalTab("terms");
                setLegalOpen(true);
              }}
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-purple-400" />
              <span>Términos y Condiciones</span>
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-zinc-400" />
              <span>Atajos</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin-portal-secure")}
                className="text-purple-300 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}
          </div>
        </footer>
      </main>

      {/* Video Player Theater Modal */}
      <AnimatePresence>
        {selectedVideoItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-black/94 backdrop-blur-2xl flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto"
            onClick={() => setSelectedVideoItem(null)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 16 }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl bg-[#0a0a0c] border border-white/12 rounded-3xl overflow-hidden shadow-[0_24px_90px_rgba(0,0,0,0.95)] flex flex-col max-h-[94vh] relative"
            >
              {/* Modal Top Bar */}
              <div className="px-4 py-3 bg-black border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Film className="w-4 h-4 text-purple-400 shrink-0" />
                  <h3 className="font-bold text-white text-sm truncate">
                    {selectedVideoItem.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleShareItem(selectedVideoItem)}
                    className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/14 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Compartir enlace"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedVideoItem(null)}
                    className="w-8 h-8 rounded-full bg-white/6 hover:bg-white/14 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Cerrar (Esc)"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <div
                  className="w-full bg-black relative select-none"
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Suspense
                    fallback={
                      <div className="aspect-video w-full bg-black flex items-center justify-center">
                        <RefreshCw className="w-8 h-8 text-purple-400 animate-spin" />
                      </div>
                    }
                  >
                    <VideoPlayer
                      key={`${selectedVideoItem.id}-${activeEpisode?.number || 0}`}
                      servers={activeVideoServers}
                      startTime={videoInitialStartTime}
                      onProgress={handleVideoProgress}
                      title={
                        activeEpisode
                          ? `${selectedVideoItem.title} · Cap ${activeEpisode.number}: ${activeEpisode.title}`
                          : selectedVideoItem.title
                      }
                      nextEpisodeTitle={
                        nextEpisodeInfo
                          ? `Cap ${nextEpisodeInfo.number}: ${nextEpisodeInfo.title}`
                          : undefined
                      }
                      onNextEpisode={
                        nextEpisodeInfo
                          ? () => handleSwitchEpisode(nextEpisodeInfo)
                          : undefined
                      }
                    />
                  </Suspense>
                </div>

                {/* Info & Episodes */}
                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                        {selectedVideoItem.title}
                      </h2>
                      <p className="text-xs text-zinc-400 font-medium">
                        {selectedVideoItem.type === "series" ? "Serie" : "Película"} ·{" "}
                        {selectedVideoItem.category}
                        {selectedVideoItem.year ? ` · ${selectedVideoItem.year}` : ""}
                        {activeEpisode
                          ? ` · Cap ${activeEpisode.number}: ${activeEpisode.title}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                      {selectedVideoItem.type === "series" &&
                        selectedVideoItem.episodes &&
                        selectedVideoItem.episodes.length > 1 &&
                        activeEpisode &&
                        (() => {
                          const eps = selectedVideoItem.episodes;
                          const idx = eps.findIndex((e) => e.number === activeEpisode.number);
                          const prevEp = idx > 0 ? eps[idx - 1] : null;
                          const nextEp = idx >= 0 && idx < eps.length - 1 ? eps[idx + 1] : null;
                          return (
                            <>
                              <button
                                type="button"
                                disabled={!prevEp}
                                onClick={() => prevEp && handleSwitchEpisode(prevEp)}
                                className="h-10 px-3 rounded-xl bg-white/6 hover:bg-white/14 disabled:opacity-35 text-zinc-200 text-xs font-bold flex items-center gap-1 border border-white/12 transition-colors cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                <span className="hidden xs:inline">Anterior</span>
                              </button>
                              <button
                                type="button"
                                disabled={!nextEp}
                                onClick={() => nextEp && handleSwitchEpisode(nextEp)}
                                className="h-10 px-3 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-35 text-black text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
                              >
                                <span className="hidden xs:inline">Siguiente</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </>
                          );
                        })()}

                      <button
                        type="button"
                        onClick={() => toggleMyList(selectedVideoItem.id)}
                        className={cn(
                          "flex items-center gap-2 h-10 px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer border shrink-0",
                          myListIds.includes(selectedVideoItem.id)
                            ? "bg-purple-600/25 text-white border-purple-400/60"
                            : "bg-white/6 text-zinc-300 hover:text-white border-white/12"
                        )}
                      >
                        <Heart
                          className={cn(
                            "w-3.5 h-3.5",
                            myListIds.includes(selectedVideoItem.id) &&
                              "fill-current text-purple-300"
                          )}
                        />
                        <span>
                          {myListIds.includes(selectedVideoItem.id)
                            ? "En Favoritos"
                            : "Favoritos"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {selectedVideoItem.description && (
                    <p className="text-sm text-zinc-300 leading-relaxed bg-[#111114] p-4 rounded-2xl border border-white/8">
                      {selectedVideoItem.description}
                    </p>
                  )}

                  {selectedVideoItem.type === "series" &&
                    selectedVideoItem.episodes &&
                    selectedVideoItem.episodes.length > 0 && (
                      <div className="space-y-3 pt-2 border-t border-white/10">
                        <h4 className="text-sm font-bold text-white flex items-center gap-2">
                          <Layers className="w-4 h-4 text-purple-400" />
                          Episodios ({selectedVideoItem.episodes.length})
                        </h4>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                          {selectedVideoItem.episodes.map((ep) => (
                            <button
                              key={ep.number}
                              type="button"
                              onClick={() => handleSwitchEpisode(ep)}
                              className={cn(
                                "flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors cursor-pointer",
                                activeEpisode?.number === ep.number
                                  ? "bg-white/12 border-purple-400/70 text-white"
                                  : "bg-[#111114] border-white/8 text-zinc-400 hover:border-white/20 hover:text-white"
                              )}
                            >
                              <span
                                className={cn(
                                  "w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0",
                                  activeEpisode?.number === ep.number
                                    ? "bg-white text-black"
                                    : "bg-black text-zinc-300 border border-white/10"
                                )}
                              >
                                #{ep.number}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate text-white">
                                  {ep.title}
                                </p>
                                <span className="text-[10px] text-zinc-500">
                                  {ep.servers?.length || 1}{" "}
                                  {ep.servers?.length === 1 ? "servidor" : "servidores"}
                                </span>
                              </div>
                              {activeEpisode?.number === ep.number && (
                                <Play className="w-3.5 h-3.5 text-purple-300 fill-current shrink-0" />
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dedicated Music Player Modal */}
      {isMusicPlayerOpen && selectedMusicTrack && (
        <Suspense fallback={null}>
          <MusicPlayerModal
            item={selectedMusicTrack}
            playlist={activeQueueOverride || musicCatalog}
            isOpen={isMusicPlayerOpen}
            onClose={() => {
              setIsMusicPlayerOpen(false);
              setSelectedMusicTrack(null);
              setActiveQueueOverride(null);
            }}
            onSelectTrack={(track) => setSelectedMusicTrack(track)}
            myListIds={myListIds}
            onToggleMyList={(id) => toggleMyList(id)}
          />
        </Suspense>
      )}

      {/* Command Palette Search Modal */}
      <SearchCommandModal
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        content={safeCatalog}
        onSelectContent={handleOpenItem}
        initialQuery={searchQuery}
      />

      {/* Keyboard Shortcuts Modal */}
      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Privacy Policy & Terms Modal */}
      {legalOpen && (
        <Suspense fallback={null}>
          <LegalModal
            isOpen={legalOpen}
            activeTab={legalTab}
            onTabChange={setLegalTab}
            onClose={() => setLegalOpen(false)}
          />
        </Suspense>
      )}

      {/* Large Account Hub Modal */}
      {accountOpen && (
        <Suspense fallback={null}>
          <AccountModal
            isOpen={accountOpen}
            initialSection={accountSection}
            onClose={() => setAccountOpen(false)}
            user={user}
            content={content}
            favoriteIds={myListIds}
            notifications={notifications}
            onOpenContent={handleOpenItem}
            onOpenLegal={(tab) => {
              setLegalTab(tab);
              setLegalOpen(true);
            }}
            onRequestAdultUnlock={() => {
              setPendingAdultItem(null);
              setAdultModalOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* Adulto (+18) Age & PIN Verification Modal */}
      <AdultUnlockModal
        isOpen={adultModalOpen}
        onClose={() => {
          setAdultModalOpen(false);
          setPendingAdultItem(null);
        }}
        onUnlocked={(nextState) => {
          setAdultState(nextState);
          if (pendingAdultItem) {
            const target = pendingAdultItem;
            setPendingAdultItem(null);
            launchContentPlayer(target);
          }
        }}
      />
    </div>
  );
}
