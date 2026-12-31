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
  Flame,
  ListPlus,
  Plus,
  Trash2,
  Disc3,
  MessageSquare,
  Send,
  Home as HomeIcon,
  User as UserIcon,
  MessageSquareText,
  LifeBuoy,
  Globe,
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
  AppAnnouncement,
  ChatThread,
  ContentItem,
  Episode,
  FriendRequest,
  Friendship,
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
import ShareToFriendModal from "./ShareToFriendModal";
import BrandLogo from "./BrandLogo";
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
  emitLiveReleaseToast,
  getNotificationPrefs,
  loadNotificationPrefsFromCloud,
  registerNativeNotificationTapHandler,
  sendBrowserNotification,
} from "@/src/lib/notifications";
import { subscribeToAnnouncements } from "@/src/lib/announcements";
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
import {
  subscribeToFriendships,
  subscribeToIncomingRequests,
  subscribeToMyChats,
  subscribeToOutgoingRequests,
  syncMyPublicProfile,
  touchPresence,
} from "@/src/lib/social";
import { useNavigate } from "react-router-dom";
import { User } from "firebase/auth";
import { useTVNavigation } from "@/src/hooks/useTVNavigation";
import { PWAInstallButton } from "./PWAInstallButton";
import { SeasonalGreetingBanner, SeasonalHeaderTrim } from "./SeasonalOverlay";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicAmbientBackdrop from "@/src/assets/images/music_ambient_backdrop_1795705631530.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

const VideoPlayer = lazy(() => import("./VideoPlayer"));
const MusicPlayerModal = lazy(() => import("./MusicPlayerModal"));
const AccountModal = lazy(() => import("./AccountModal"));
const LegalModal = lazy(() => import("./LegalModal"));
const ChatFriendsModal = lazy(() => import("./ChatFriendsModal"));
const StreamFlow2HubModal = lazy(() => import("./StreamFlow2HubModal"));
const ContentReviewsSection = lazy(() => import("./ContentReviewsSection"));
import type { HubTabId } from "./StreamFlow2HubModal";
import { recordHistoryEntry } from "@/src/lib/history";
import { getActiveProfile, subscribeToActiveProfile } from "@/src/lib/profiles";
import ProfileAvatarBadge from "./ProfileAvatarBadge";

interface HomeProps {
  user?: User | null;
  initialLegalTab?: LegalTab | null;
  initialContentId?: string | null;
}

/**
 * Resolves the single authoritative home shelf for an item so titles never
 * duplicate between Anime/Doramas/Documentales/etc. and Movies/Series shelves.
 */
function getPrimaryShelfCategory(item: ContentItem): string {
  const cat = (item.category || "").trim();
  if (cat) return cat;
  if (item.type === "music") return "Música";
  if (item.type === "series") return "Series";
  return "Movies";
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

  // Social & Chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInitialTab, setChatInitialTab] = useState<"chats" | "friends" | "requests" | "search">("chats");
  const [chatInitialUid, setChatInitialUid] = useState<string | null>(null);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [shareItemToFriend, setShareItemToFriend] = useState<ContentItem | null>(null);

  // Centro StreamFlow state
  const [hubOpen, setHubOpen] = useState(false);
  const [hubTab, setHubTab] = useState<HubTabId>("profiles");
  const [hubPartyCode, setHubPartyCode] = useState<string | undefined>(undefined);
  const [activeProfileAvatar, setActiveProfileAvatar] = useState<string>(
    () => getActiveProfile().avatar || "film"
  );
  const [activeProfileName, setActiveProfileName] = useState<string>(
    () => getActiveProfile().name || "Principal"
  );
  const [activeServerUrl, setActiveServerUrl] = useState<string>("");

  // Global Announcements feed
  const [announcements, setAnnouncements] = useState<AppAnnouncement[]>([]);

  // Subtle GPU parallax on hero backdrop
  const heroRef = useRef<HTMLDivElement>(null);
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
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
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

  // Country filter (persisted across reloads)
  const [selectedCountryFilter, setSelectedCountryFilter] = useState<string>(() => {
    try {
      return localStorage.getItem("streamflow_country_filter") || "ALL";
    } catch {
      return "ALL";
    }
  });
  const handleCountryFilterChange = useCallback((code: string) => {
    setSelectedCountryFilter(code);
    try {
      localStorage.setItem("streamflow_country_filter", code);
    } catch {
      // ignore
    }
  }, []);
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
  const seenChatTimestampsRef = useRef<Record<string, number>>({});
  const seenReqIdsRef = useRef<Set<string> | null>(null);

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
    return subscribeToAnnouncements(setAnnouncements);
  }, []);

  useEffect(() => {
    fetchUserProgressMap().then(setProgressMap);
    if (user) {
      loadUserFavoritesFromCloud().then(setMyListIds);
      loadNotificationPrefsFromCloud();
      loadAdultAccessFromCloud().then(setAdultState);
      loadPlaylistsFromCloud().then(setPlaylists);
      void syncMyPublicProfile();
    }
  }, [user]);

  // Real-time social subscriptions & lightweight presence heartbeat
  useEffect(() => {
    if (!user) {
      setFriendships([]);
      setIncomingRequests([]);
      setOutgoingRequests([]);
      setChats([]);
      seenChatTimestampsRef.current = {};
      seenReqIdsRef.current = null;
      return;
    }

    const uid = user.uid;
    const unsubFriends = subscribeToFriendships(uid, setFriendships);
    const unsubIn = subscribeToIncomingRequests(uid, (reqs) => {
      if (seenReqIdsRef.current !== null) {
        const prefs = getNotificationPrefs();
        reqs.forEach((r) => {
          if (!seenReqIdsRef.current!.has(r.id) && prefs.chat !== false) {
            const title = `Solicitud de amistad`;
            const body = `${r.fromName} quiere agregarte en StreamFlow.`;
            sendBrowserNotification(title, body, `freq-${r.id}`);
            emitLiveReleaseToast({
              id: `freq-${r.id}`,
              title,
              body,
              kind: "chat",
            });
          }
        });
      }
      seenReqIdsRef.current = new Set(reqs.map((r) => r.id));
      setIncomingRequests(reqs);
    });
    const unsubOut = subscribeToOutgoingRequests(uid, setOutgoingRequests);
    const unsubChats = subscribeToMyChats(uid, (threads) => {
      const prefs = getNotificationPrefs();
      const firstRun = Object.keys(seenChatTimestampsRef.current).length === 0;
      threads.forEach((t) => {
        const ms = t.lastMessageAt?.seconds
          ? Number(t.lastMessageAt.seconds) * 1000
          : 0;
        const prevMs = seenChatTimestampsRef.current[t.id] || 0;
        const unread = Number(t.unreadBy?.[uid] || 0);
        if (!firstRun && ms > prevMs && t.lastSenderId !== uid && unread > 0 && prefs.chat !== false) {
          const otherUid = t.participants.find((id) => id !== uid);
          const title = "Nuevo mensaje en StreamFlow";
          const body = t.lastMessageText || "Tienes un mensaje nuevo.";
          sendBrowserNotification(title, body, `chat-${t.id}`, otherUid ? { chatFriendUid: otherUid } : undefined);
          emitLiveReleaseToast({
            id: `chat-${t.id}-${ms}`,
            title,
            body,
            kind: "chat",
            chatFriendUid: otherUid,
          });
        }
        if (ms > prevMs) seenChatTimestampsRef.current[t.id] = ms;
      });
      setChats(threads);
    });

    const presenceTimer = window.setInterval(() => {
      if (!document.hidden) void touchPresence();
    }, 120_000);

    return () => {
      unsubFriends();
      unsubIn();
      unsubOut();
      unsubChats();
      window.clearInterval(presenceTimer);
    };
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

  const openChatHub = useCallback(
    (tab: "chats" | "friends" | "requests" | "search" = "chats", friendUid?: string) => {
      setChatInitialTab(tab);
      setChatInitialUid(friendUid || null);
      setChatOpen(true);
    },
    []
  );

  // Global keyboard shortcuts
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

      if (e.key === "/" && !isTyping && !selectedVideoItem && !isMusicPlayerOpen && !accountOpen && !chatOpen) {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (e.key === "?" && !isTyping && !commandOpen && !selectedVideoItem && !isMusicPlayerOpen && !chatOpen) {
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
  }, [selectedVideoItem, isMusicPlayerOpen, accountOpen, commandOpen, shortcutsOpen, playlistMenuTrackId, chatOpen]);

  useEffect(() => {
    document.body.style.overflow =
      selectedVideoItem || isMusicPlayerOpen || commandOpen || chatOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [selectedVideoItem, isMusicPlayerOpen, commandOpen, chatOpen]);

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
      const cat = getPrimaryShelfCategory(item);
      if (cat && !base.includes(cat)) {
        custom.add(cat);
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
        return <Music className="w-4 h-4 text-zinc-200" />;
      case "Anime":
        return <Sparkles className="w-4 h-4 text-zinc-200" />;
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
        matchesCategory = getPrimaryShelfCategory(item) === "Movies" || item.type === "movie";
      } else if (activeFilter === "Series") {
        matchesCategory = getPrimaryShelfCategory(item) === "Series" || item.type === "series";
      } else if (activeFilter === "Música") {
        matchesCategory = item.type === "music" || getPrimaryShelfCategory(item) === "Música";
      } else if (activeFilter !== "All") {
        matchesCategory = getPrimaryShelfCategory(item) === activeFilter;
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

  // Hero Featured Item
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

  // Continue Watching (ONLY rendered INSIDE VideoPlayer — never on Home!)
  const continueWatchingItems = useMemo(() => {
    const entries = Object.values(progressMap)
      .filter((p) => p && p.lastTime >= 10 && !p.completed)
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

  // Estrenos (newest releases rail)
  const estrenosItems = useMemo(() => {
    return safeCatalog.filter((i) => i.type !== "music").slice(0, 14);
  }, [safeCatalog]);

  // Música Catalog & Playlists
  const musicCatalog = useMemo(
    () => safeCatalog.filter((i) => i.type === "music" || getPrimaryShelfCategory(i) === "Música"),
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
    () => buildCatalogNotifications(content, Boolean(user), adultState.unlocked, announcements),
    [content, user, adultState.unlocked, announcements]
  );

  const totalSocialBadge = useMemo(() => {
    if (!user) return 0;
    const unreadMsgs = chats.reduce((sum, c) => sum + Number(c.unreadBy?.[user.uid] || 0), 0);
    return unreadMsgs + incomingRequests.length;
  }, [chats, incomingRequests, user]);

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

  useEffect(() => {
    return subscribeToActiveProfile((p) => {
      setActiveProfileAvatar(p.avatar || "film");
      setActiveProfileName(p.name || "Principal");
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("party");
    if (code && code.trim().length >= 4) {
      setHubPartyCode(code.trim().toUpperCase());
      setHubTab("watchparty");
      setHubOpen(true);
    }
  }, []);

  const handleOpenHub = useCallback((tab: HubTabId = "profiles", partyCode?: string) => {
    setHubTab(tab);
    setHubPartyCode(partyCode);
    setHubOpen(true);
  }, []);

  const handleOpenItem = useCallback(
    (item: ContentItem, resumeTime?: number, episodeNumber?: number) => {
      if (isAdultContentItem(item) && !adultState.unlocked) {
        setPendingAdultItem(item);
        setAdultModalOpen(true);
        return;
      }
      if (typeof resumeTime === "number" || typeof episodeNumber === "number") {
        setSelectedVideoItem(item);
        if (item.type === "series" && item.episodes && item.episodes.length > 0) {
          const ep =
            typeof episodeNumber === "number"
              ? item.episodes.find((e) => e.number === episodeNumber) || item.episodes[0]
              : item.episodes[0];
          setActiveEpisode(ep);
        } else {
          setActiveEpisode(null);
        }
        setVideoInitialStartTime(Math.max(0, resumeTime || 0));
        return;
      }
      launchContentPlayer(item);
    },
    [adultState.unlocked, launchContentPlayer]
  );

  // Android APK notification tap deep-link handler
  useEffect(() => {
    return registerNativeNotificationTapHandler((extra) => {
      if (extra.contentId) {
        const found = content.find((c) => c.id === extra.contentId);
        if (found) handleOpenItem(found);
      } else if (extra.chatFriendUid) {
        openChatHub("chats", extra.chatFriendUid);
      }
    });
  }, [content, handleOpenItem, openChatHub]);

  // Open deep-linked `/ver/:contentId`
  useEffect(() => {
    if (!initialContentId || deepLinkOpenedRef.current === initialContentId) return;
    const target = content.find((c) => c.id === initialContentId);
    if (target) {
      deepLinkOpenedRef.current = initialContentId;
      handleOpenItem(target);
    }
  }, [initialContentId, content, handleOpenItem]);

  useEffect(() => {
    if (activeEpisode) {
      setSelectedSeason(activeEpisode.season && activeEpisode.season > 0 ? activeEpisode.season : 1);
    } else {
      setSelectedSeason(1);
    }
  }, [activeEpisode, selectedVideoItem?.id]);

  const handleSwitchEpisode = useCallback(
    (ep: Episode) => {
      setActiveEpisode(ep);
      setSelectedSeason(ep.season && ep.season > 0 ? ep.season : 1);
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

  const handleDismissProgressById = useCallback(async (contentId: string) => {
    setProgressMap((prev) => {
      const next = { ...prev };
      delete next[contentId];
      return next;
    });
    await dismissContinueWatching(contentId);
  }, []);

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
      void recordHistoryEntry({
        item: selectedVideoItem,
        lastTime: time,
        duration,
        lastEpisode: activeEpisode?.number,
      });
      const completed =
        typeof duration === "number" && duration >= 30 ? time / duration >= 0.93 : false;
      setProgressMap((prev) => ({
        ...prev,
        [selectedVideoItem.id]: {
          contentId: selectedVideoItem.id,
          lastTime: Math.floor(time),
          duration:
            duration && duration > 0
              ? Math.floor(duration)
              : prev[selectedVideoItem.id]?.duration,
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

  // Deduplicated non-music category shelves (each item appears in its EXACT primary category ONLY!)
  const groupedCategoryShelves = useMemo(() => {
    const nonMusicCats = categories.filter((c) => c !== "All" && c !== "Música");
    const bucket = new Map<string, ContentItem[]>();
    nonMusicCats.forEach((c) => bucket.set(c, []));

    const seenIds = new Set<string>();
    filteredContent.forEach((item) => {
      if (seenIds.has(item.id)) return;
      if (item.type === "music" || getPrimaryShelfCategory(item) === "Música") return;
      seenIds.add(item.id);
      const primaryCat = getPrimaryShelfCategory(item);
      if (!bucket.has(primaryCat)) bucket.set(primaryCat, []);
      bucket.get(primaryCat)!.push(item);
    });

    return Array.from(bucket.entries()).filter(([, items]) => items.length > 0);
  }, [categories, filteredContent]);

  return (
    <div className="min-h-screen bg-transparent text-white selection:bg-white/25 selection:text-white pb-mobile-nav overflow-x-hidden relative">
      {/* Compact Monochrome Top Navigation Bar */}
      <nav className="fixed top-0 inset-x-0 z-50 bg-black/82 backdrop-blur-2xl border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="h-14 sm:h-16 px-3 sm:px-6 md:px-10 flex items-center justify-between gap-2 sm:gap-4 max-w-[1440px] mx-auto">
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
              <BrandLogo size="sm" className="group-hover:scale-105 transition-transform" />
              <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-base sm:text-xl font-black tracking-tight text-white">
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
                    activeFilter === tab.id ? "text-white" : "text-zinc-400 hover:text-white"
                  )}
                >
                  {activeFilter === tab.id && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl accent-pill-active border -z-10"
                    />
                  )}
                  {tab.label}
                </button>
              ))}
              <a
                href="./publicaciones.html"
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition-colors whitespace-nowrap"
              >
                Publicaciones
              </a>
            </div>
          </div>

          {/* Wide, Clean Command Search Bar */}
          <div className="flex-1 max-w-md lg:max-w-xl min-w-0 mx-1 sm:mx-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full h-10 flex items-center justify-between gap-2.5 bg-[#101014] hover:bg-[#17171d] border border-white/15 hover:border-white/40 rounded-full px-3.5 sm:px-4 text-xs sm:text-[13px] text-zinc-300 hover:text-white transition-all cursor-pointer shadow-inner shadow-black/40"
              aria-label="Abrir buscador"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Search className="w-4 h-4 shrink-0 text-zinc-300" />
                <span className="truncate">
                  {searchQuery ? searchQuery : "Buscar títulos, artistas o año..."}
                </span>
              </span>
              <kbd className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md bg-black/80 border border-white/15 text-[10px] font-mono text-zinc-400 shrink-0">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* Right Controls (clean & uncluttered) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop Chat & Friends button */}
            <button
              type="button"
              onClick={() => openChatHub("chats")}
              className="hidden lg:flex relative items-center gap-1.5 h-9 px-3 rounded-xl bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-200 hover:text-white text-xs font-bold transition-colors cursor-pointer"
              title="Chat y Amigos"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden xl:inline">Chat</span>
              {totalSocialBadge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full accent-bg accent-fg text-[10px] font-mono font-black flex items-center justify-center border border-black">
                  {totalSocialBadge > 9 ? "9+" : totalSocialBadge}
                </span>
              )}
            </button>

            <NotificationCenter
              notifications={notifications}
              onOpenContent={handleOpenItem}
              onOpenChatWith={(friendUid) => openChatHub("chats", friendUid)}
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
          </div>
        </div>

        {loginError && (
          <div className="mx-3 sm:mx-8 mb-2.5 p-3 bg-red-950/90 border border-red-500/40 text-red-200 text-xs rounded-2xl flex items-center justify-between gap-3">
            <span>{loginError}</span>
            <button onClick={() => setLoginError(null)} className="text-red-300 hover:text-white p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <SeasonalHeaderTrim />
      </nav>

      {/* Festive seasonal greeting banner when enabled by admin */}
      <div className="pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))] -mb-14 sm:-mb-16 relative z-30 empty:hidden">
        <SeasonalGreetingBanner />
      </div>

      {/* Share confirmation toast */}
      <AnimatePresence>
        {shareFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full accent-bg accent-fg text-xs font-bold shadow-2xl flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{shareFeedback}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. HERO SHOWCASE */}
      <div ref={heroRef} className="relative w-full">
        {isLoading && content.length === 0 ? (
          <header className="relative w-full overflow-hidden flex flex-col justify-end pt-24 sm:pt-32 pb-10 sm:pb-16 px-4 sm:px-8 md:px-12 min-h-[54vh] sm:min-h-[66vh] bg-transparent">
            <div className="max-w-3xl mx-auto md:mx-0 md:ml-[max(0px,calc((100vw-80rem)/2))] space-y-4 w-full">
              <div className="h-3.5 w-44 rounded-md aura-shimmer" />
              <div className="h-12 sm:h-16 w-3/4 max-w-lg rounded-xl aura-shimmer" />
              <div className="h-4 w-full max-w-xl rounded-lg aura-shimmer" />
              <div className="flex items-center gap-3 pt-2">
                <div className="h-11 w-44 rounded-full aura-shimmer" />
                <div className="h-11 w-32 rounded-full aura-shimmer" />
              </div>
            </div>
          </header>
        ) : featuredItem ? (
          <header
            className="relative w-full overflow-hidden flex flex-col justify-end pt-24 sm:pt-32 pb-10 sm:pb-16 px-4 sm:px-8 md:px-12 min-h-[56vh] sm:min-h-[68vh] bg-transparent"
          >
          <motion.div
            style={{ y: heroImageY }}
            className="absolute inset-0 z-0 will-change-transform"
          >
            <img
              src={featuredBackdropSrc}
              className="w-full h-full object-cover object-center opacity-38 scale-105"
              alt={featuredItem.title}
              referrerPolicy="no-referrer"
              decoding="async"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = cinemaDefaultPoster;
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/62 to-black/18" />
            <div className="absolute inset-0 bg-gradient-to-r from-black via-black/52 to-transparent" />
          </motion.div>

          <motion.div
            style={{ opacity: heroContentOpacity }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 max-w-3xl mx-auto md:mx-0 md:ml-[max(0px,calc((100vw-80rem)/2))] space-y-3.5 sm:space-y-4 w-full"
          >
            <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.18em] text-zinc-300">
              <span className="text-white">StreamFlow</span> · AuraCine ·{" "}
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
                "Reproducción fluida en alta definición con optimización para redes lentas, cine, series, música y chat con amigos."}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => handleOpenItem(featuredItem)}
                className="relative accent-btn px-6 sm:px-7 py-3 rounded-full font-black text-xs sm:text-sm flex items-center gap-2 transition-colors shadow-2xl cursor-pointer min-h-[44px]"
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
              </motion.button>

              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => toggleMyList(featuredItem.id)}
                className={cn(
                  "px-4 sm:px-5 py-3 rounded-full font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors border cursor-pointer backdrop-blur-md min-h-[44px]",
                  myListIds.includes(featuredItem.id)
                    ? "bg-white/20 border-white/50 text-white"
                    : "bg-white/8 hover:bg-white/15 text-white border-white/18"
                )}
              >
                <Heart
                  className={cn(
                    "w-4 h-4",
                    myListIds.includes(featuredItem.id) && "fill-current text-white"
                  )}
                />
                <span>
                  {myListIds.includes(featuredItem.id) ? "En Favoritos" : "Favoritos"}
                </span>
              </motion.button>

              <button
                type="button"
                onClick={() => setShareItemToFriend(featuredItem)}
                className="w-11 h-11 rounded-full bg-white/8 hover:bg-white/16 border border-white/18 text-zinc-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-md"
                title="Enviar a un amigo"
                aria-label="Enviar a un amigo"
              >
                <Send className="w-4 h-4" />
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
        <header className="relative min-h-[44vh] w-full flex items-center justify-center p-6 pt-28 bg-transparent text-center">
          <div className="max-w-xl space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-white/6 border border-white/12 flex items-center justify-center text-white mx-auto">
              <Film className="w-8 h-8" />
            </div>
            <h1 className="text-3xl sm:text-5xl font-black text-white text-balance">
              StreamFlow · AuraCine
            </h1>
            <p className="text-zinc-400 text-sm">
              Películas, series, anime y música MP3 bajo un cielo estrellado.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin-portal-secure")}
                className="accent-btn px-7 py-3 rounded-full font-bold text-sm transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Settings className="w-4 h-4" /> Ir al Panel Admin
              </button>
            )}
          </div>
        </header>
        )}
      </div>

      {/* Main Content Flow (NO "Continuar viendo" on Home — moved inside players!) */}
      {/* Order: Hero → Estrenos → Categorías (deduplicated) → Música */}
      <main
        id="catalogo-secciones"
        className="px-3.5 sm:px-8 md:px-12 space-y-12 sm:space-y-14 relative z-20 pt-2 max-w-[1440px] mx-auto scroll-mt-20"
      >
        {selectedCountryFilter !== "ALL" && (
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#0a0a0c]/90 backdrop-blur-md border border-white/12 text-xs">
            <span className="flex items-center gap-2 text-zinc-200">
              <Globe className="w-4 h-4 text-zinc-300 shrink-0" />
              <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-white/10 text-white">
                {selectedCountryFilter}
              </span>
              <span>
                Disponible en{" "}
                <strong>
                  {SUPPORTED_COUNTRIES.find((c) => c.code === selectedCountryFilter)?.name}
                </strong>
              </span>
            </span>
            <button
              type="button"
              onClick={() => handleCountryFilterChange("ALL")}
              className="text-white hover:text-zinc-300 font-bold cursor-pointer"
            >
              Ver todos
            </button>
          </div>
        )}

        {/* Skeleton */}
        {isLoading && content.length === 0 ? (
          <div className="space-y-10">
            {[0, 1].map((shelf) => (
              <section key={shelf} className="space-y-4">
                <div className="h-6 w-48 rounded-lg aura-shimmer" />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5">
                  {[0, 1, 2, 3, 4, 5].map((card) => (
                    <div key={card} className="space-y-2.5">
                      <div className="aspect-[2/3] w-full rounded-2xl aura-shimmer" />
                      <div className="h-3.5 w-4/5 rounded aura-shimmer" />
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
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-white/6 border border-white/10 text-white shrink-0">
                  <Search className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] text-zinc-500 font-bold uppercase tracking-wider">
                    Resultados
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                    "{searchQuery}"
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="bg-[#111114] hover:bg-zinc-900 text-zinc-200 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-white/12 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" /> Limpiar
              </button>
            </div>

            {filteredContent.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
                {filteredContent.map((item) => (
                  <ContentCard
                    key={item.id}
                    item={item}
                    aspect={item.type === "music" ? "square" : "youtube"}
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
              <div className="text-center py-16 bg-[#0a0a0c]/90 border border-white/10 rounded-3xl p-8 space-y-3">
                <Search className="w-10 h-10 text-zinc-700 mx-auto" />
                <p className="text-white font-bold text-base">
                  Sin resultados para "{searchQuery}"
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="accent-btn text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer"
                >
                  Ver todo el catálogo
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* ESTRENOS */}
            {estrenosItems.length > 0 && activeFilter === "All" && (
              <motion.section
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.12 }}
                transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-white/8 border border-white/12 text-white">
                      <Flame className="w-4 h-4" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-white">
                      Estrenos
                    </h2>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-estrenos", "left")}
                      className="w-9 h-9 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-200 flex items-center justify-center cursor-pointer"
                      aria-label="Anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollRail("rail-estrenos", "right")}
                      className="w-9 h-9 rounded-full bg-[#0d0d10] hover:bg-zinc-900 border border-white/12 text-zinc-200 flex items-center justify-center cursor-pointer"
                      aria-label="Siguiente"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div
                  id="rail-estrenos"
                  className="flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
                >
                  {estrenosItems.map((item) => (
                    <div
                      key={item.id}
                      className="w-[44vw] sm:w-[175px] md:w-[300px] lg:w-[320px] shrink-0 snap-start"
                    >
                      <ContentCard
                        item={item}
                        aspect={item.type === "music" ? "square" : "youtube"}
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

            {/* CATEGORÍAS (strictly deduplicated per item's exact primary category) */}
            {safeCatalog.length > 0 && (
              <section id="seccion-categorias" className="space-y-8 scroll-mt-20">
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
                            "relative min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer border",
                            active
                              ? "text-black border-white"
                              : "bg-[#0d0d10]/90 text-zinc-400 hover:text-white border-white/10"
                          )}
                        >
                          {active && (
                            <motion.span
                              layoutId="category-active-pill"
                              transition={{ type: "spring", stiffness: 420, damping: 32 }}
                              className="absolute inset-0 bg-white rounded-xl -z-10"
                            />
                          )}
                          {getCategoryTitle(cat)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar">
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
                        "h-9 px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer",
                        adultState.unlocked
                          ? "bg-rose-600/20 hover:bg-rose-600/35 border-rose-500/45 text-rose-200"
                          : "bg-[#0d0d10]/90 hover:bg-zinc-900 border-white/12 text-zinc-300 hover:text-white"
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
                      className="h-9 px-3 rounded-xl bg-[#0d0d10]/90 hover:bg-zinc-900 border border-white/12 text-zinc-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      title="Cambiar orden"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5 text-zinc-300" />
                      <span>{sortBy === "recent" ? "Recientes" : "A–Z"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSurpriseMe}
                      className="h-9 px-3.5 rounded-xl accent-btn text-xs font-black flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-2 rounded-xl bg-white/6 border border-white/10 shrink-0">
                          {getCategoryIcon(activeFilter)}
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                            {getCategoryTitle(activeFilter)}
                          </h2>
                          <p className="text-xs text-zinc-500 tabular-nums">
                            {filteredContent.length}{" "}
                            {filteredContent.length === 1 ? "título" : "títulos"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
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
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
                        {filteredContent.map((item) => (
                          <ContentCard
                            key={item.id}
                            item={item}
                            aspect={item.type === "music" ? "square" : "youtube"}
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
                      <div className="text-center py-14 bg-[#0a0a0c]/90 border border-white/10 rounded-3xl space-y-3">
                        <p className="text-white font-bold text-sm">
                          No hay títulos en esta categoría todavía.
                        </p>
                      </div>
                    )}
                  </div>
                ) : activeFilter === "All" ? (
                  /* Deduplicated Category Shelves */
                  <div className="space-y-12">
                    {groupedCategoryShelves.map(([cat, uniqueContent]) => (
                      <motion.div
                        key={cat}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.08 }}
                        transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-4"
                      >
                        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-xl bg-white/6 border border-white/10 shrink-0">
                              {getCategoryIcon(cat)}
                            </div>
                            <h2 className="text-lg sm:text-xl font-black text-white truncate">
                              {getCategoryTitle(cat)}
                            </h2>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {isAdultCategory(cat) && (
                              <button
                                type="button"
                                onClick={() => toggleAdultBlurCovers()}
                                className="px-2.5 py-1 rounded-xl bg-rose-600/20 border border-rose-500/35 text-rose-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                {adultState.blurCovers ? (
                                  <>
                                    <Eye className="w-3 h-3" /> Mostrar
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3 h-3" /> Borrosas
                                  </>
                                )}
                              </button>
                            )}
                            <span className="text-xs text-zinc-500 font-mono tabular-nums">
                              {uniqueContent.length}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveFilter(cat)}
                              className="text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <span>Ver más</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
                          {uniqueContent.slice(0, 12).map((item) => (
                            <ContentCard
                              key={item.id}
                              item={item}
                              aspect={item.type === "music" ? "square" : "youtube"}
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
                    ))}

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

            {/* MÚSICA HUB (Pure Black Monochrome with Playlists) */}
            {(musicCatalog.length > 0 || activeFilter === "Música") && (
              <motion.section
                id="seccion-musica"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.08 }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                className="relative rounded-3xl p-4 sm:p-7 border border-white/12 overflow-hidden bg-[#070709]/92 backdrop-blur-md scroll-mt-20 space-y-6"
              >
                <img
                  src={musicAmbientBackdrop}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover opacity-10 grayscale pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/82 via-black/80 to-black/95 pointer-events-none" />

                {/* Music Header */}
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-white/8 border border-white/15 flex items-center justify-center text-white shrink-0">
                      <Disc3 className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                        Música
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Audio MP3 con listas personales, cola y pantalla bloqueada
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMusicGroupBy((prev) => (prev === "all" ? "artist" : "all"))}
                      className={cn(
                        "h-9 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer",
                        musicGroupBy === "artist"
                          ? "accent-bg accent-fg border-white"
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
                        className="h-9 px-4 rounded-xl accent-btn text-xs font-black flex items-center gap-1.5 cursor-pointer"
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
                        ? "accent-bg accent-fg border-white"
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
                            ? "accent-bg accent-fg border-white"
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
                        className="h-8 px-3 rounded-xl bg-black border border-white/20 text-xs text-white outline-none focus:border-white w-40"
                      />
                      <button
                        type="submit"
                        className="h-8 px-3 rounded-xl accent-bg accent-fg text-xs font-bold cursor-pointer"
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
                        ? "Esta lista está vacía. Toca + junto a cualquier canción para agregarla."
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
                            const cover = parseImageUrl(track.posterUrl) || musicVinylCover;
                            const isFav = myListIds.includes(track.id);
                            return (
                              <div
                                key={track.id}
                                className="relative group flex items-center gap-3 p-2.5 rounded-2xl bg-black/60 hover:bg-white/8 border border-white/8 hover:border-white/25 transition-all"
                              >
                                <button
                                  type="button"
                                  onClick={() => launchContentPlayer(track, visibleMusicTracks)}
                                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <span className="w-5 text-[11px] font-mono text-zinc-500 text-center shrink-0">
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
                                    <p className="text-sm font-bold text-white truncate">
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
                                    "p-2 rounded-lg cursor-pointer transition-colors",
                                    isFav ? "text-white" : "text-zinc-500 hover:text-white"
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
                            className="relative group flex items-center gap-3 p-2.5 rounded-2xl bg-black/60 hover:bg-white/8 border border-white/8 hover:border-white/25 transition-all"
                          >
                            <button
                              type="button"
                              onClick={() => launchContentPlayer(track, visibleMusicTracks)}
                              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <span className="w-5 text-[11px] font-mono text-zinc-500 text-center shrink-0">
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
                                <p className="text-sm font-bold text-white truncate">
                                  {track.title}
                                </p>
                                <p className="text-xs text-zinc-400 truncate">
                                  {track.artist || "Música"}
                                  {track.album ? ` · ${track.album}` : ""}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 shrink-0 relative">
                              <button
                                type="button"
                                onClick={() => setShareItemToFriend(track)}
                                title="Enviar a amigo"
                                aria-label="Enviar a amigo"
                                className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setPlaylistMenuTrackId((prev) =>
                                    prev === track.id ? null : track.id
                                  )
                                }
                                title="Agregar a lista"
                                aria-label="Agregar a lista"
                                className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/10 cursor-pointer"
                              >
                                <ListPlus className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleMyList(track.id)}
                                title={isFav ? "En Favoritos" : "Guardar"}
                                aria-label="Favorito"
                                className={cn(
                                  "p-2 rounded-lg cursor-pointer transition-colors",
                                  isFav ? "text-white" : "text-zinc-500 hover:text-white"
                                )}
                              >
                                <Heart className={cn("w-4 h-4", isFav && "fill-current")} />
                              </button>

                              {playlistMenuTrackId === track.id && (
                                <div className="absolute right-0 bottom-11 z-30 w-52 bg-[#0a0a0c] border border-white/18 rounded-2xl p-2 shadow-2xl space-y-1">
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
                                      className="w-full text-left px-2.5 py-2 rounded-xl text-xs text-white hover:bg-white/10 font-bold cursor-pointer"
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
                                          {inPl && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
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
          <div className="text-center py-20 space-y-5 bg-[#0a0a0c]/90 border border-white/10 rounded-3xl p-8 max-w-2xl mx-auto">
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
                className="accent-btn px-7 py-3 rounded-full font-bold text-xs cursor-pointer"
              >
                Abrir Panel de Administración
              </button>
            )}
          </div>
        )}

        {/* Connection Error */}
        {hasConnectionError && (
          <div className="text-center py-16 space-y-4 bg-[#0a0a0c]/90 border border-white/10 rounded-3xl p-8 max-w-xl mx-auto">
            <p className="text-zinc-200 text-sm font-bold">
              No se pudo conectar con la base de datos
            </p>
            <button
              type="button"
              onClick={refreshCatalog}
              className="accent-btn px-6 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reintentar
            </button>
          </div>
        )}

        {/* Footer */}
        <footer className="pt-12 pb-6 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-4 text-zinc-500 text-xs">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
            <BrandLogo size="xs" />
            <span className="font-black text-white">StreamFlow</span>
            <span>·</span>
            <span className="font-semibold text-zinc-300">AuraCine</span>
            <span>·</span>
            <span>© 2026 streamflow.edgeone.dev</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 font-semibold text-xs">
            <a
              href="./publicaciones.html"
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <MessageSquareText className="w-3.5 h-3.5 text-zinc-300" />
              <span>Publicaciones</span>
            </a>

            <a
              href="./soporte.html"
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-zinc-300" />
              <span>Soporte y FAQ</span>
            </a>

            <a
              href="./legal.html#privacidad"
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-zinc-300" />
              <span>Privacidad</span>
            </a>

            <a
              href="./legal.html#terminos"
              className="text-zinc-400 hover:text-white transition-colors flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-zinc-300" />
              <span>Términos</span>
            </a>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="text-zinc-400 hover:text-white transition-colors hidden sm:flex items-center gap-1.5 cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-zinc-400" />
              <span>Atajos</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate("/admin-portal-secure")}
                className="text-white hover:text-zinc-300 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Admin</span>
              </button>
            )}
          </div>
        </footer>
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (Inicio, Buscar, Chat, Cuenta) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-black/92 backdrop-blur-2xl border-t border-white/12 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => {
              setCommandOpen(false);
              setChatOpen(false);
              setAccountOpen(false);
              setActiveFilter("All");
              setSearchQuery("");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors cursor-pointer",
              !commandOpen && !chatOpen && !accountOpen ? "accent-text" : "text-zinc-500"
            )}
          >
            <HomeIcon className="w-5 h-5" />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors cursor-pointer",
              commandOpen ? "accent-text" : "text-zinc-500"
            )}
          >
            <Search className="w-5 h-5" />
            <span>Buscar</span>
          </button>

          <a
            href="./publicaciones.html"
            className="min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors text-zinc-500 hover:text-white"
          >
            <MessageSquareText className="w-5 h-5" />
            <span>Muro</span>
          </a>

          <button
            type="button"
            onClick={() => openChatHub("chats")}
            className={cn(
              "relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors cursor-pointer",
              chatOpen ? "accent-text" : "text-zinc-500"
            )}
          >
            <div className="relative">
              <MessageSquare className="w-5 h-5" />
              {totalSocialBadge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full accent-bg accent-fg text-[9px] font-black flex items-center justify-center border border-black tabular-nums">
                  {totalSocialBadge > 9 ? "9+" : totalSocialBadge}
                </span>
              )}
            </div>
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountSection("overview");
              setAccountOpen(true);
            }}
            className={cn(
              "min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors cursor-pointer",
              accountOpen ? "accent-text" : "text-zinc-500"
            )}
          >
            <Settings className="w-5 h-5" />
            <span>Ajustes</span>
          </button>
        </div>
      </nav>

      {/* Video Player Theater Modal (includes Continuar viendo inside the player!) */}
      <AnimatePresence>
        {selectedVideoItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-2xl flex items-end sm:items-center justify-center sm:p-4 md:p-6 overflow-y-auto"
            onClick={() => setSelectedVideoItem(null)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 16 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-5xl bg-[#0a0a0c] border-t sm:border border-white/14 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-[0_24px_90px_rgba(0,0,0,0.95)] flex flex-col max-h-[96dvh] sm:max-h-[94vh] relative"
            >
              {/* Modal Top Bar */}
              <div className="px-4 py-3 bg-black border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Film className="w-4 h-4 text-white shrink-0" />
                  <h3 className="font-bold text-white text-sm truncate">
                    {selectedVideoItem.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShareItemToFriend(selectedVideoItem)}
                    className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Enviar a amigo"
                    aria-label="Enviar a amigo"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareItem(selectedVideoItem)}
                    className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Compartir enlace"
                    aria-label="Compartir enlace"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedVideoItem(null)}
                    className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Cerrar (Esc)"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar pb-[env(safe-area-inset-bottom)]">
                <div
                  className="w-full bg-black relative select-none"
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <Suspense
                    fallback={
                      <div className="aspect-video w-full bg-black flex items-center justify-center">
                        <RefreshCw className="w-8 h-8 text-white animate-spin" />
                      </div>
                    }
                  >
                    <VideoPlayer
                      key={`${selectedVideoItem.id}-${activeEpisode?.season || 1}-${activeEpisode?.number || 0}`}
                      servers={activeVideoServers}
                      startTime={videoInitialStartTime}
                      onProgress={handleVideoProgress}
                      title={
                        activeEpisode
                          ? `${selectedVideoItem.title} · ${(activeEpisode.season || 1) > 1 ? `T${activeEpisode.season} ` : ""}Cap ${activeEpisode.number}: ${activeEpisode.title}`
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
                      continueWatchingItems={continueWatchingItems}
                      activeContentId={selectedVideoItem.id}
                      onResumeItem={(item) => handleOpenItem(item)}
                      onDismissContinueItem={(id) => void handleDismissProgressById(id)}
                      onActiveServerChange={(url) => setActiveServerUrl(url)}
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
                                className="h-10 px-3 rounded-xl bg-white/8 hover:bg-white/14 disabled:opacity-35 text-zinc-200 text-xs font-bold flex items-center gap-1 border border-white/12 transition-colors cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                <span>Anterior</span>
                              </button>
                              <button
                                type="button"
                                disabled={!nextEp}
                                onClick={() => nextEp && handleSwitchEpisode(nextEp)}
                                className="h-10 px-3 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-35 text-black text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
                              >
                                <span>Siguiente</span>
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
                            ? "accent-bg accent-fg border-white"
                            : "bg-white/6 text-zinc-300 hover:text-white border-white/12"
                        )}
                      >
                        <Heart
                          className={cn(
                            "w-3.5 h-3.5",
                            myListIds.includes(selectedVideoItem.id) && "fill-current"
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

                  {/* Enriched Anime / Series Metadata Chips */}
                  {selectedVideoItem.animeDetails && (
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedVideoItem.animeDetails.studio && (
                        <span className="px-2.5 py-1 rounded-lg bg-white/6 border border-white/10 text-[11px] font-bold text-zinc-200">
                          Estudio: {selectedVideoItem.animeDetails.studio}
                        </span>
                      )}
                      {selectedVideoItem.animeDetails.score && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/25 text-[11px] font-bold text-amber-200">
                          Nota: {selectedVideoItem.animeDetails.score}
                        </span>
                      )}
                      {selectedVideoItem.animeDetails.status && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-bold text-emerald-200">
                          {selectedVideoItem.animeDetails.status}
                        </span>
                      )}
                      {selectedVideoItem.animeDetails.totalEpisodes && (
                        <span className="px-2.5 py-1 rounded-lg bg-white/6 border border-white/10 text-[11px] font-bold text-zinc-300">
                          {selectedVideoItem.animeDetails.totalEpisodes}
                        </span>
                      )}
                      {selectedVideoItem.animeDetails.source && (
                        <span className="px-2.5 py-1 rounded-lg bg-white/6 border border-white/10 text-[11px] font-bold text-zinc-400">
                          Origen: {selectedVideoItem.animeDetails.source}
                        </span>
                      )}
                      {selectedVideoItem.animeDetails.hasSequel && (
                        <span className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-[11px] font-bold text-red-200">
                          Secuela: {selectedVideoItem.animeDetails.sequelTitle || "Temporada 2 disponible"}
                        </span>
                      )}
                    </div>
                  )}

                  {selectedVideoItem.description && (
                    <p className="text-sm text-zinc-300 leading-relaxed bg-[#111114] p-4 rounded-2xl border border-white/8">
                      {selectedVideoItem.description}
                    </p>
                  )}

                  {selectedVideoItem.type === "series" &&
                    selectedVideoItem.episodes &&
                    selectedVideoItem.episodes.length > 0 &&
                    (() => {
                      const allEps = selectedVideoItem.episodes || [];
                      const seasonNumsSet = new Set<number>(
                        allEps.map((e) => (e.season && e.season > 0 ? e.season : 1))
                      );
                      (selectedVideoItem.seasonInfo || []).forEach((s) => {
                        if (s.seasonNumber > 0) seasonNumsSet.add(s.seasonNumber);
                      });
                      const seasonNums = Array.from(seasonNumsSet).sort((a, b) => a - b);
                      const hasMultiSeasons = seasonNums.length > 1;
                      const currentSeasonNum = seasonNums.includes(selectedSeason)
                        ? selectedSeason
                        : seasonNums[0];
                      const visibleEps = hasMultiSeasons
                        ? allEps.filter(
                            (e) => (e.season && e.season > 0 ? e.season : 1) === currentSeasonNum
                          )
                        : allEps;

                      return (
                        <div className="space-y-3 pt-2 border-t border-white/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-bold text-white flex items-center gap-2">
                              <Layers className="w-4 h-4 text-zinc-300" />
                              Episodios ({visibleEps.length})
                            </h4>

                            {hasMultiSeasons && (
                              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                {seasonNums.map((sNum) => {
                                  const meta = selectedVideoItem.seasonInfo?.find(
                                    (s) => s.seasonNumber === sNum
                                  );
                                  const count = allEps.filter(
                                    (e) => (e.season && e.season > 0 ? e.season : 1) === sNum
                                  ).length;
                                  return (
                                    <button
                                      key={sNum}
                                      type="button"
                                      onClick={() => setSelectedSeason(sNum)}
                                      className={cn(
                                        "px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0",
                                        currentSeasonNum === sNum
                                          ? "bg-white text-black border-white"
                                          : "bg-white/6 text-zinc-300 border-white/12 hover:border-white/35"
                                      )}
                                      title={meta?.title || `Temporada ${sNum}`}
                                    >
                                      Temporada {sNum} ({count})
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 md:gap-3 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
                            {visibleEps.map((ep, idx) => {
                              const isEpActive =
                                activeEpisode?.number === ep.number &&
                                (activeEpisode?.season || 1) === (ep.season || 1);
                              const epThumb =
                                ep.thumbnailUrl?.trim() ||
                                selectedVideoItem.backdropUrl?.trim() ||
                                selectedVideoItem.posterUrl?.trim() ||
                                cinemaDefaultPoster;
                              return (
                                <button
                                  key={`${ep.season || 1}-${ep.number}-${idx}`}
                                  type="button"
                                  onClick={() => handleSwitchEpisode(ep)}
                                  className={cn(
                                    "group flex flex-row md:flex-col rounded-xl overflow-hidden border text-left transition-all cursor-pointer",
                                    isEpActive
                                      ? "bg-white/12 border-white/60 text-white"
                                      : "bg-[#111114] border-white/10 text-zinc-300 hover:border-white/30 hover:text-white"
                                  )}
                                >
                                  <div className="relative w-28 sm:w-32 md:w-full shrink-0 aspect-video bg-black overflow-hidden">
                                    <img
                                      src={parseImageUrl(epThumb)}
                                      alt={ep.title || `Capítulo ${ep.number}`}
                                      referrerPolicy="no-referrer"
                                      loading="lazy"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLImageElement).src =
                                          cinemaDefaultPoster;
                                      }}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
                                    <span
                                      className={cn(
                                        "absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-black",
                                        isEpActive
                                          ? "accent-bg accent-fg"
                                          : "bg-black/80 text-white border border-white/15"
                                      )}
                                    >
                                      {hasMultiSeasons ? `T${ep.season || 1}·` : ""}CAP. {ep.number}
                                    </span>
                                    {ep.durationLabel && (
                                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 text-[9px] font-mono font-bold text-white">
                                        {ep.durationLabel}
                                      </span>
                                    )}
                                    {isEpActive && (
                                      <div className="absolute inset-0 flex items-center justify-center">
                                        <div className="w-8 h-8 md:w-9 md:h-9 rounded-full accent-bg accent-fg flex items-center justify-center shadow-lg">
                                          <Play className="w-3.5 h-3.5 md:w-4 md:h-4 fill-current ml-0.5" />
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                  <div className="p-2.5 flex flex-col justify-center min-w-0 space-y-0.5">
                                    <p className="text-xs font-bold line-clamp-1 text-white">
                                      {ep.title || `Episodio ${ep.number}`}
                                    </p>
                                    {ep.description && (
                                      <p className="hidden md:line-clamp-1 text-[10px] text-zinc-400">
                                        {ep.description}
                                      </p>
                                    )}
                                    <span className="text-[10px] text-zinc-500">
                                      {ep.servers?.length || 1}{" "}
                                      {ep.servers?.length === 1 ? "servidor" : "servidores"}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                  <Suspense fallback={null}>
                    <ContentReviewsSection
                      item={selectedVideoItem}
                      activeSourceUrl={activeServerUrl || activeVideoServers[0]?.url || ""}
                    />
                  </Suspense>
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
            onShareToFriend={(track) => setShareItemToFriend(track)}
          />
        </Suspense>
      )}

      {/* Real-Time Chat & Friends Modal */}
      {chatOpen && (
        <Suspense fallback={null}>
          <ChatFriendsModal
            isOpen={chatOpen}
            onClose={() => setChatOpen(false)}
            user={user}
            catalog={safeCatalog}
            onOpenContent={handleOpenItem}
            onRequestSignIn={() => {
              setAccountSection("overview");
              setAccountOpen(true);
            }}
            friendships={friendships}
            incomingRequests={incomingRequests}
            outgoingRequests={outgoingRequests}
            chats={chats}
            initialTab={chatInitialTab}
            initialChatUid={chatInitialUid}
          />
        </Suspense>
      )}

      {/* Centro StreamFlow Modal */}
      {hubOpen && (
        <Suspense fallback={null}>
          <StreamFlow2HubModal
            isOpen={hubOpen}
            initialTab={hubTab}
            initialPartyCode={hubPartyCode}
            onClose={() => {
              setHubOpen(false);
              setHubPartyCode(undefined);
            }}
            content={safeCatalog}
            onPlayContent={(item, resumeTime, ep) => {
              setHubOpen(false);
              handleOpenItem(item, resumeTime, ep);
            }}
          />
        </Suspense>
      )}

      {/* Quick Share-to-Friend Modal */}
      <ShareToFriendModal
        isOpen={Boolean(shareItemToFriend)}
        onClose={() => setShareItemToFriend(null)}
        item={shareItemToFriend}
        user={user}
        friendships={friendships}
        onOpenChatWith={(uid) => openChatHub("chats", uid)}
      />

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

      {/* Account & Settings Hub Modal */}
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
            selectedCountryFilter={selectedCountryFilter}
            onChangeCountryFilter={handleCountryFilterChange}
            onOpenHub={handleOpenHub}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            activeProfileName={activeProfileName}
            activeProfileAvatar={activeProfileAvatar}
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
