import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Users,
  History,
  Download,
  Sparkles,
  Tv2,
  Shield,
  Bell,
  ListChecks,
  Trash2,
  Pause,
  Play,
  Plus,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  AlertTriangle,
  FileJson,
  Send,
  UserMinus,
  Lock,
  Globe,
  ExternalLink,
} from "lucide-react";
import {
  ContentItem,
  HistoryEntry,
  OfflineDownloadItem,
  RecommendationList,
  UserNotificationItem,
  UserPrivacySettings,
  UserProfileDoc,
  WatchPartyDoc,
  WatchPartyMessage,
} from "@/src/types";
import { auth } from "@/src/lib/firebase";
import {
  MAX_PROFILES_PER_ACCOUNT,
  PROFILE_AVATARS,
  createSubProfile,
  deleteSubProfile,
  getActiveProfile,
  loadProfilesFromCloud,
  readCachedProfiles,
  setActiveProfile,
  updateProfileSettings,
} from "@/src/lib/profiles";
import {
  classifyHistoryGroup,
  clearAllProfileHistory,
  fetchProfileHistory,
  readLocalHistory,
  removeHistoryEntry,
  setHistoryPaused,
} from "@/src/lib/history";
import {
  clearAllOfflineDownloads,
  deleteOfflineDownload,
  formatBytes,
  getStorageQuotaInfo,
  pauseDownload,
  readOfflineItems,
  startOrResumeDownload,
  subscribeToOfflineLibrary,
  verifyAndRepairOfflineFiles,
} from "@/src/lib/offlineLibrary";
import {
  closeWatchParty,
  computeTargetPlaybackTime,
  createWatchParty,
  hostUpdatePlayback,
  inviteFriendToWatchParty,
  joinWatchPartyByCode,
  kickWatchPartyParticipant,
  leaveWatchParty,
  sendWatchPartyMessage,
  subscribeToWatchParty,
  subscribeToWatchPartyMessages,
} from "@/src/lib/watchParty";
import {
  DiscoveryRecommendation,
  askContentAssistant,
  getPersonalizedDiscovery,
} from "@/src/lib/gemini";
import {
  createRecommendationList,
  deleteRecommendationList,
  fetchPublicRecommendationLists,
} from "@/src/lib/reviews";
import {
  DEFAULT_PRIVACY,
  deleteAccountAndPersonalData,
  loadMyPrivacySettings,
  saveMyPrivacySettings,
  triggerPersonalDataDownload,
} from "@/src/lib/privacy";
import {
  deleteInboxNotification,
  markAllInboxNotificationsRead,
  markInboxNotificationRead,
  subscribeToUserInbox,
} from "@/src/lib/userInbox";
import { cn, formatTime } from "@/src/lib/utils";
import ProfileAvatarBadge, { getProfileAvatarLabel } from "./ProfileAvatarBadge";

export type HubTabId =
  | "profiles"
  | "history"
  | "offline"
  | "watchparty"
  | "ai"
  | "lists"
  | "notifications"
  | "privacy";

interface StreamFlow2HubModalProps {
  isOpen: boolean;
  initialTab?: HubTabId;
  initialPartyCode?: string;
  onClose: () => void;
  content: ContentItem[];
  onPlayContent: (item: ContentItem, resumeTime?: number, episode?: number) => void;
  onOpenWatchPartyContent?: (item: ContentItem, party: WatchPartyDoc) => void;
}

const GENRE_OPTIONS = [
  "Acción",
  "Aventura",
  "Anime",
  "Ciencia Ficción",
  "Comedia",
  "Dorama",
  "Drama",
  "Fantasía",
  "Misterio",
  "Música",
  "Romance",
  "Suspenso",
  "Terror",
  "Documentales",
];

const TAB_DEFS: {
  id: HubTabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "profiles", label: "Perfiles", subtitle: "Cuentas independientes y preferencias", icon: Users },
  { id: "history", label: "Historial", subtitle: "Progreso sincronizado y reanudación", icon: History },
  { id: "watchparty", label: "Watch Party", subtitle: "Salas sincronizadas en tiempo real", icon: Tv2 },
  { id: "offline", label: "Sin conexión", subtitle: "Descargas directas autorizadas en este dispositivo", icon: Download },
  { id: "ai", label: "IA Gemini", subtitle: "Recomendaciones y asistente del catálogo", icon: Sparkles },
  { id: "lists", label: "Listas", subtitle: "Colecciones personales y públicas", icon: ListChecks },
  { id: "notifications", label: "Buzón", subtitle: "Invitaciones, avisos y actividad", icon: Bell },
  { id: "privacy", label: "Privacidad", subtitle: "Control de datos, exportación y cuenta", icon: Shield },
];

export default function StreamFlow2HubModal({
  isOpen,
  initialTab = "profiles",
  initialPartyCode,
  onClose,
  content,
  onPlayContent,
}: StreamFlow2HubModalProps) {
  const [activeTab, setActiveTab] = useState<HubTabId>(initialTab);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Profiles state
  const [profiles, setProfiles] = useState<UserProfileDoc[]>(() => readCachedProfiles());
  const [selectedProfileId, setSelectedProfileId] = useState<string>(() => getActiveProfile().id);
  const [newProfileName, setNewProfileName] = useState("");
  const [newProfileAvatar, setNewProfileAvatar] = useState("tv");
  const [newProfileKids, setNewProfileKids] = useState(false);

  // History state
  const [historyItems, setHistoryItems] = useState<HistoryEntry[]>(() => readLocalHistory());
  const [historyFilter, setHistoryFilter] = useState<string>("Todos");
  const [historyPaused, setHistoryPausedState] = useState<boolean>(
    () => Boolean(getActiveProfile().pauseHistory)
  );

  // Offline state
  const [offlineItems, setOfflineItems] = useState<OfflineDownloadItem[]>(() => readOfflineItems());
  const [quotaInfo, setQuotaInfo] = useState({
    usageBytes: 0,
    quotaBytes: 0,
    offlineAppBytes: 0,
    supported: false,
  });

  // Watch Party state
  const [partyContentId, setPartyContentId] = useState<string>("");
  const [partyMaxParticipants, setPartyMaxParticipants] = useState(8);
  const [joinCodeInput, setJoinCodeInput] = useState(initialPartyCode || "");
  const [activeParty, setActiveParty] = useState<WatchPartyDoc | null>(null);
  const [partyMessages, setPartyMessages] = useState<WatchPartyMessage[]>([]);
  const [partyChatInput, setPartyChatInput] = useState("");
  const [inviteFriendUid, setInviteFriendUid] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  // AI state
  const [aiMood, setAiMood] = useState("");
  const [aiPrefType, setAiPrefType] = useState<
    "all" | "movie" | "series" | "anime" | "dorama" | "music"
  >("all");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState("");
  const [aiRecs, setAiRecs] = useState<DiscoveryRecommendation[]>([]);
  const [aiSource, setAiSource] = useState("");
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantReply, setAssistantReply] = useState<{
    reply: string;
    items: { id: string; reason: string }[];
  } | null>(null);

  // Public Lists state
  const [lists, setLists] = useState<RecommendationList[]>([]);
  const [listTitle, setListTitle] = useState("");
  const [listDesc, setListDesc] = useState("");
  const [listPublic, setListPublic] = useState(true);
  const [listSelectedIds, setListSelectedIds] = useState<string[]>([]);

  // Notifications Inbox state
  const [inbox, setInbox] = useState<UserNotificationItem[]>([]);

  // Privacy state
  const [privacy, setPrivacy] = useState<UserPrivacySettings>(DEFAULT_PRIVACY);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [busyPrivacy, setBusyPrivacy] = useState(false);

  const user = auth.currentUser;
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) || getActiveProfile(),
    [profiles, selectedProfileId]
  );

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    if (initialPartyCode) {
      setJoinCodeInput(initialPartyCode);
    }
    setFeedback(null);
  }, [isOpen, initialTab, initialPartyCode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    void loadProfilesFromCloud().then((list) => {
      setProfiles(list);
      const act = getActiveProfile();
      setSelectedProfileId(act.id);
      setHistoryPausedState(Boolean(act.pauseHistory));
    });
    void fetchProfileHistory().then(setHistoryItems);
    void getStorageQuotaInfo().then(setQuotaInfo);
    void fetchPublicRecommendationLists().then(setLists);
    void loadMyPrivacySettings().then(setPrivacy);
    const unsubOffline = subscribeToOfflineLibrary((items) => {
      setOfflineItems(items);
      void getStorageQuotaInfo().then(setQuotaInfo);
    });
    const unsubInbox = subscribeToUserInbox(setInbox);
    return () => {
      unsubOffline();
      unsubInbox();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!activeParty?.id) return;
    const unsubParty = subscribeToWatchParty(activeParty.id, (p) => {
      setActiveParty(p);
    });
    const unsubMsgs = subscribeToWatchPartyMessages(activeParty.id, setPartyMessages);
    return () => {
      unsubParty();
      unsubMsgs();
    };
  }, [activeParty?.id]);

  useEffect(() => {
    if (!partyContentId && content.length > 0) {
      setPartyContentId(content[0].id);
    }
  }, [content, partyContentId]);

  if (!isOpen) return null;

  const notify = (type: "ok" | "error", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const unreadInboxCount = inbox.filter((n) => !n.read).length;

  const filteredHistory =
    historyFilter === "Todos"
      ? historyItems
      : historyItems.filter((h) => classifyHistoryGroup(h) === historyFilter);

  const handleSelectProfile = (p: UserProfileDoc) => {
    setActiveProfile(p);
    setSelectedProfileId(p.id);
    setHistoryPausedState(Boolean(p.pauseHistory));
    void fetchProfileHistory().then(setHistoryItems);
    notify("ok", `Perfil activo cambiado a "${p.name}".`);
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await createSubProfile({
        name: newProfileName,
        avatar: newProfileAvatar,
        isKids: newProfileKids,
      });
      setProfiles((prev) => [...prev, created]);
      setNewProfileName("");
      setNewProfileKids(false);
      notify("ok", `Perfil "${created.name}" creado.`);
    } catch (err: any) {
      notify("error", err?.message || "No se pudo crear el perfil.");
    }
  };

  const handleDeleteProfile = async (id: string) => {
    try {
      await deleteSubProfile(id);
      const next = profiles.filter((p) => p.id !== id);
      setProfiles(next);
      setSelectedProfileId(getActiveProfile().id);
      notify("ok", "Perfil eliminado.");
    } catch (err: any) {
      notify("error", err?.message || "No se pudo eliminar el perfil.");
    }
  };

  const handleToggleGenre = async (genre: string, field: "favoriteGenres" | "excludedGenres") => {
    const currentList = activeProfile[field] || [];
    const nextList = currentList.includes(genre)
      ? currentList.filter((g) => g !== genre)
      : [...currentList, genre].slice(0, 10);
    await updateProfileSettings(activeProfile.id, { [field]: nextList });
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, [field]: nextList } : p))
    );
  };

  const handleToggleHistoryPause = async () => {
    const next = !historyPaused;
    await setHistoryPaused(next);
    setHistoryPausedState(next);
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, pauseHistory: next } : p))
    );
    notify("ok", next ? "Registro de historial pausado." : "Registro de historial reanudado.");
  };

  const handleCreateParty = async () => {
    const item = content.find((c) => c.id === partyContentId);
    if (!item) return;
    try {
      const created = await createWatchParty({
        content: item,
        maxParticipants: partyMaxParticipants,
      });
      setActiveParty(created);
      notify("ok", `Sala creada con código ${created.code}.`);
    } catch (err: any) {
      notify("error", err?.message || "No se pudo crear la sala.");
    }
  };

  const handleJoinParty = async (codeOverride?: string) => {
    try {
      const joined = await joinWatchPartyByCode(codeOverride ?? joinCodeInput);
      setActiveParty(joined);
      setActiveTab("watchparty");
      notify("ok", `Conectado a la sala ${joined.code}.`);
    } catch (err: any) {
      notify("error", err?.message || "No se pudo unir a la sala.");
    }
  };

  const handleCopyPartyCode = async () => {
    if (!activeParty?.code) return;
    await navigator.clipboard.writeText(activeParty.code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleRunAiDiscover = async () => {
    setAiLoading(true);
    try {
      const res = await getPersonalizedDiscovery({
        favoriteGenres: activeProfile.favoriteGenres || [],
        excludedGenres: activeProfile.excludedGenres || [],
        preferredType: aiPrefType,
        historyTitles: historyItems.slice(0, 8).map((h) => h.title),
        mood: aiMood,
        catalog: content,
      });
      setAiSummary(res.summary);
      setAiRecs(res.recommendations);
      setAiSource(res.source);
    } catch {
      notify("error", "No se pudieron obtener recomendaciones en este momento.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleAskAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assistantQuestion.trim()) return;
    setAiLoading(true);
    try {
      const res = await askContentAssistant({
        message: assistantQuestion,
        favoriteGenres: activeProfile.favoriteGenres || [],
        catalog: content,
      });
      setAssistantReply({ reply: res.reply, items: res.items });
    } catch {
      notify("error", "No se pudo consultar al asistente.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createRecommendationList({
        title: listTitle,
        description: listDesc,
        itemIds: listSelectedIds,
        isPublic: listPublic,
      });
      setListTitle("");
      setListDesc("");
      setListSelectedIds([]);
      const refreshed = await fetchPublicRecommendationLists();
      setLists(refreshed);
      notify("ok", "Lista guardada correctamente.");
    } catch (err: any) {
      notify("error", err?.message || "No se pudo guardar la lista.");
    }
  };

  const handleSavePrivacy = async () => {
    setBusyPrivacy(true);
    try {
      await saveMyPrivacySettings(privacy);
      notify("ok", "Ajustes de privacidad actualizados.");
    } catch (err: any) {
      notify("error", err?.message || "No se pudieron guardar los ajustes.");
    } finally {
      setBusyPrivacy(false);
    }
  };

  const handleExportData = async () => {
    setBusyPrivacy(true);
    try {
      await triggerPersonalDataDownload();
      notify("ok", "Archivo JSON con tus datos descargado.");
    } catch (err: any) {
      notify("error", err?.message || "Inicia sesión para exportar tus datos.");
    } finally {
      setBusyPrivacy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "ELIMINAR") {
      notify("error", 'Escribe "ELIMINAR" para confirmar la eliminación definitiva.');
      return;
    }
    setBusyPrivacy(true);
    try {
      await deleteAccountAndPersonalData();
      notify("ok", "Tu cuenta y datos asociados fueron eliminados.");
      onClose();
    } catch (err: any) {
      notify("error", err?.message || "No se pudo eliminar la cuenta.");
    } finally {
      setBusyPrivacy(false);
    }
  };

  const quotaPct =
    quotaInfo.quotaBytes > 0
      ? Math.min(100, Math.round((quotaInfo.usageBytes / quotaInfo.quotaBytes) * 100))
      : 0;

  const currentTabMeta = TAB_DEFS.find((t) => t.id === activeTab) || TAB_DEFS[0];

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centro StreamFlow"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[92vh] max-h-[820px] bg-[#07070a] border border-white/12 rounded-3xl overflow-hidden flex flex-col md:flex-row shadow-[0_32px_100px_rgba(0,0,0,0.9)]"
      >
        {/* Desktop Sidebar Rail */}
        <aside className="hidden md:flex md:w-64 shrink-0 flex-col bg-[#0a0a0e] border-r border-white/10">
          <div className="px-5 py-5 border-b border-white/8">
            <h2 className="text-base font-black tracking-tight text-white">
              Centro StreamFlow
            </h2>
            <div className="mt-3 flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.04] border border-white/8">
              <ProfileAvatarBadge
                avatar={activeProfile.avatar}
                name={activeProfile.name}
                size="sm"
                active
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{activeProfile.name}</p>
                <p className="text-[10px] text-zinc-400 truncate">
                  {activeProfile.isKids ? "Perfil infantil" : "Perfil activo"}
                </p>
              </div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1 custom-scrollbar" aria-label="Secciones de Centro StreamFlow">
            {TAB_DEFS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    "w-full min-h-[44px] px-3.5 rounded-xl text-left text-xs font-semibold flex items-center gap-3 transition-all cursor-pointer border",
                    active
                      ? "bg-white text-black border-white font-bold shadow-sm"
                      : "bg-transparent text-zinc-300 border-transparent hover:bg-white/[0.06] hover:text-white"
                  )}
                >
                  <Icon className={cn("w-4 h-4 shrink-0", active ? "text-black" : "text-zinc-400")} />
                  <span className="flex-1 truncate">{t.label}</span>
                  {t.id === "notifications" && unreadInboxCount > 0 && (
                    <span
                      className={cn(
                        "font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums",
                        active ? "bg-black/15 text-black" : "bg-red-600 text-white"
                      )}
                    >
                      {unreadInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Pane */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Top Header */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/10 bg-[#09090c]/95 shrink-0">
            <div className="min-w-0 flex items-center gap-3">
              <div className="md:hidden">
                <ProfileAvatarBadge
                  avatar={activeProfile.avatar}
                  name={activeProfile.name}
                  size="sm"
                  active
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                    <span className="md:hidden">Centro StreamFlow · </span>
                    {currentTabMeta.label}
                  </h2>
                </div>
                <p className="text-[11px] sm:text-xs text-zinc-400 truncate">
                  {currentTabMeta.subtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Centro StreamFlow"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-zinc-200 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mobile / Tablet Scrollable Tabs */}
          <div className="flex md:hidden items-center gap-1.5 px-3 py-2.5 border-b border-white/10 overflow-x-auto bg-[#0a0a0e] shrink-0 custom-scrollbar">
            {TAB_DEFS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    "min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer border",
                    active
                      ? "bg-white text-black border-white"
                      : "bg-transparent text-zinc-300 border-white/10 hover:bg-white/8"
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {t.id === "notifications" && unreadInboxCount > 0 && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-red-600 text-white">
                      {unreadInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {feedback && (
            <div
              className={cn(
                "mx-4 sm:mx-6 mt-3.5 px-4 py-2.5 rounded-xl text-xs font-semibold border shrink-0 flex items-center justify-between gap-2",
                feedback.type === "ok"
                  ? "bg-emerald-950/55 border-emerald-500/35 text-emerald-200"
                  : "bg-red-950/55 border-red-500/35 text-red-200"
              )}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Cerrar aviso"
                className="p-0.5 text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 custom-scrollbar">
          {/* ---------------- PROFILES TAB ---------------- */}
          {activeTab === "profiles" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {profiles.map((p) => {
                  const isActive = p.id === selectedProfileId;
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "rounded-2xl border p-4 flex flex-col items-center gap-2.5 text-center transition-all",
                        isActive
                          ? "bg-white/10 border-white/40"
                          : "bg-black/60 border-white/10 hover:border-white/25"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectProfile(p)}
                        className="flex flex-col items-center gap-2 w-full cursor-pointer"
                      >
                        <ProfileAvatarBadge
                          avatar={p.avatar}
                          name={p.name}
                          size="lg"
                          active={isActive}
                        />
                        <span className="text-sm font-bold text-white truncate max-w-full">
                          {p.name}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          {p.isKids ? "Infantil" : isActive ? "Activo" : p.privacyMode === "private" ? "Privado" : p.privacyMode === "friends" ? "Amigos" : "Público"}
                        </span>
                      </button>
                      {profiles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteProfile(p.id)}
                          className="text-[11px] text-zinc-400 hover:text-red-400 flex items-center gap-1 cursor-pointer min-h-[32px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Quitar</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {profiles.length < MAX_PROFILES_PER_ACCOUNT && (
                <form
                  onSubmit={handleCreateProfile}
                  className="bg-[#0d0d12] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-zinc-300" />
                      Crear nuevo perfil
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                      {profiles.length}/{MAX_PROFILES_PER_ACCOUNT}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      maxLength={32}
                      value={newProfileName}
                      onChange={(e) => setNewProfileName(e.target.value)}
                      placeholder="Nombre del perfil (ej. Sala TV, Ana, Infantil)"
                      className="min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm text-white outline-none focus:border-white/40"
                    />
                    <label className="min-h-[44px] flex items-center gap-2.5 px-3.5 bg-black border border-white/10 rounded-xl text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProfileKids}
                        onChange={(e) => setNewProfileKids(e.target.checked)}
                      />
                      <span>Perfil infantil (oculta contenido +18)</span>
                    </label>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-400">
                      Icono del perfil: <span className="text-zinc-200">{getProfileAvatarLabel(newProfileAvatar)}</span>
                    </p>
                    <div className="grid grid-cols-6 sm:grid-cols-12 gap-2">
                      {PROFILE_AVATARS.map((av) => {
                        const selected = newProfileAvatar === av;
                        return (
                          <button
                            key={av}
                            type="button"
                            onClick={() => setNewProfileAvatar(av)}
                            aria-label={getProfileAvatarLabel(av)}
                            className={cn(
                              "aspect-square rounded-xl border flex items-center justify-center cursor-pointer transition-all",
                              selected
                                ? "bg-white/14 border-white ring-1 ring-white/40 scale-[1.04]"
                                : "bg-black border-white/10 hover:border-white/30"
                            )}
                          >
                            <ProfileAvatarBadge avatar={av} size="sm" active={selected} className="border-0 bg-transparent bg-none" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-zinc-200 text-black font-black text-xs cursor-pointer"
                  >
                    Crear perfil
                  </button>
                </form>
              )}

              {/* Active Profile Genre & Language Prefs */}
              <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-black text-white">
                  Preferencias de {activeProfile.name}
                </h3>
                <div className="space-y-2">
                  <p className="text-xs text-zinc-400">Géneros favoritos (para IA y recomendaciones)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {GENRE_OPTIONS.map((g) => {
                      const active = (activeProfile.favoriteGenres || []).includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => handleToggleGenre(g, "favoriteGenres")}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[36px]",
                            active
                              ? "bg-white text-black border-white"
                              : "bg-black text-zinc-300 border-white/10 hover:border-white/30"
                          )}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs text-zinc-400">Géneros excluidos</p>
                  <div className="flex flex-wrap gap-1.5">
                    {GENRE_OPTIONS.map((g) => {
                      const active = (activeProfile.excludedGenres || []).includes(g);
                      return (
                        <button
                          key={`ex-${g}`}
                          type="button"
                          onClick={() => handleToggleGenre(g, "excludedGenres")}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[36px]",
                            active
                              ? "bg-red-600/30 text-red-200 border-red-500/50"
                              : "bg-black text-zinc-400 border-white/10 hover:border-white/30"
                          )}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------- HISTORY TAB ---------------- */}
          {activeTab === "history" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {["Todos", "Películas", "Series", "Anime", "Doramas", "Música"].map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setHistoryFilter(grp)}
                      className={cn(
                        "min-h-[40px] px-3 rounded-xl text-xs font-bold border cursor-pointer",
                        historyFilter === grp
                          ? "bg-white text-black border-white"
                          : "bg-black text-zinc-300 border-white/10"
                      )}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleHistoryPause}
                    className={cn(
                      "min-h-[44px] px-3.5 rounded-xl text-xs font-bold border flex items-center gap-2 cursor-pointer",
                      historyPaused
                        ? "bg-amber-600/20 border-amber-500/50 text-amber-200"
                        : "bg-black border-white/12 text-zinc-200"
                    )}
                  >
                    {historyPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    <span>{historyPaused ? "Reanudar registro" : "Pausar historial"}</span>
                  </button>
                  {historyItems.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await clearAllProfileHistory();
                        setHistoryItems([]);
                        notify("ok", "Historial completo eliminado.");
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold border border-red-500/30 bg-red-950/30 text-red-300 flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Vaciar</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-8 text-center text-sm text-zinc-400">
                  No hay títulos en el historial de <span className="text-white font-semibold">{activeProfile.name}</span>.
                </div>
              ) : (
                <div className="divide-y divide-white/8 border border-white/10 rounded-2xl overflow-hidden bg-[#0a0a0d]">
                  {filteredHistory.map((h) => {
                    const pct =
                      h.duration && h.duration > 0
                        ? Math.min(100, Math.round((h.lastTime / h.duration) * 100))
                        : 0;
                    const catalogMatch = content.find((c) => c.id === h.contentId);
                    return (
                      <div
                        key={h.contentId}
                        className="p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.03]"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white truncate">{h.title}</span>
                            <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                              {classifyHistoryGroup(h)}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono tabular-nums">
                            <span>
                              {formatTime(h.lastTime)}
                              {h.duration ? ` / ${formatTime(h.duration)}` : ""}
                            </span>
                            {typeof h.lastEpisode === "number" && (
                              <span>Ep. {h.lastEpisode}</span>
                            )}
                            {h.completed && <span className="text-emerald-400">Completado</span>}
                          </div>
                          {pct > 0 && (
                            <div className="w-full max-w-xs h-1 bg-white/10 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-white rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {catalogMatch && (
                            <button
                              type="button"
                              onClick={() => {
                                onPlayContent(catalogMatch, h.lastTime, h.lastEpisode);
                                onClose();
                              }}
                              className="min-h-[44px] px-3.5 rounded-xl bg-white text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>Reanudar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await removeHistoryEntry(h.contentId);
                              setHistoryItems((prev) =>
                                prev.filter((x) => x.contentId !== h.contentId)
                              );
                            }}
                            aria-label="Eliminar del historial"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-white/10 hover:border-red-500/40 text-zinc-400 hover:text-red-400 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- WATCH PARTY TAB ---------------- */}
          {activeTab === "watchparty" && (
            <div className="space-y-5">
              {!user ? (
                <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-6 text-center text-sm text-zinc-300">
                  Inicia sesión con tu cuenta para crear o unirte a salas Watch Party sincronizadas con Firestore.
                </div>
              ) : !activeParty ? (
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-5 space-y-4">
                    <h3 className="text-sm font-black text-white">Crear sala privada</h3>
                    <select
                      value={partyContentId}
                      onChange={(e) => setPartyContentId(e.target.value)}
                      className="w-full min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-sm text-white"
                    >
                      {content.slice(0, 80).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.category})
                        </option>
                      ))}
                    </select>
                    <label className="block space-y-1">
                      <span className="text-xs text-zinc-400">
                        Límite máximo de participantes: <span className="font-mono text-white">{partyMaxParticipants}</span>
                      </span>
                      <input
                        type="range"
                        min={2}
                        max={25}
                        value={partyMaxParticipants}
                        onChange={(e) => setPartyMaxParticipants(Number(e.target.value))}
                        className="w-full"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleCreateParty}
                      className="w-full min-h-[44px] rounded-xl bg-white hover:bg-zinc-200 text-black font-black text-xs cursor-pointer"
                    >
                      Crear sala sincronizada
                    </button>
                  </div>

                  <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-5 space-y-4">
                    <h3 className="text-sm font-black text-white">Unirse con código</h3>
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="Ej. A7K9P2"
                      maxLength={12}
                      className="w-full min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm font-mono tracking-widest text-white uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => handleJoinParty()}
                      className="w-full min-h-[44px] rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 text-white font-bold text-xs cursor-pointer"
                    >
                      Entrar a la sala
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-[#0d0d11] border border-white/15 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-white">{activeParty.contentTitle}</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-white/10 text-white">
                          {activeParty.code}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 font-mono tabular-nums">
                        {activeParty.isOpen ? "SALA ABIERTA" : "SALA CERRADA"} ·{" "}
                        {activeParty.participantUids.length}/{activeParty.maxParticipants} participantes ·{" "}
                        {activeParty.isPlaying ? "Reproduciendo" : "En pausa"} (
                        {formatTime(computeTargetPlaybackTime(activeParty))})
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopyPartyCode}
                        className="min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-black text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedCode ? "Copiado" : "Copiar código"}</span>
                      </button>
                      {activeParty.hostUid === user.uid && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              hostUpdatePlayback(activeParty.id, {
                                isPlaying: !activeParty.isPlaying,
                                playbackTime: computeTargetPlaybackTime(activeParty),
                              })
                            }
                            className="min-h-[44px] px-3.5 rounded-xl bg-white text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                          >
                            {activeParty.isPlaying ? (
                              <Pause className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                            <span>{activeParty.isPlaying ? "Pausar todos" : "Reproducir todos"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await closeWatchParty(activeParty.id);
                              setActiveParty(null);
                              notify("ok", "Sala cerrada.");
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl border border-red-500/40 bg-red-950/40 text-red-200 text-xs font-bold cursor-pointer"
                          >
                            Cerrar sala
                          </button>
                        </>
                      )}
                      {activeParty.hostUid !== user.uid && (
                        <button
                          type="button"
                          onClick={async () => {
                            await leaveWatchParty(activeParty.id);
                            setActiveParty(null);
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl border border-white/15 text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>Salir</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid md:grid-cols-3 gap-4">
                    {/* Participants & Invite */}
                    <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                        Participantes
                      </h4>
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {activeParty.participantUids.map((uid) => (
                          <div
                            key={uid}
                            className="flex items-center justify-between gap-2 text-xs bg-black/60 border border-white/8 rounded-xl px-3 py-2"
                          >
                            <span className="truncate text-white font-semibold">
                              {activeParty.participantNames?.[uid] || uid.slice(0, 8)}
                              {uid === activeParty.hostUid ? " (Anfitrión)" : ""}
                            </span>
                            {activeParty.hostUid === user.uid && uid !== user.uid && (
                              <button
                                type="button"
                                onClick={() => kickWatchPartyParticipant(activeParty.id, uid)}
                                title="Expulsar participante"
                                className="text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <UserMinus className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <input
                          type="text"
                          value={inviteFriendUid}
                          onChange={(e) => setInviteFriendUid(e.target.value)}
                          placeholder="UID del amigo a invitar"
                          className="w-full min-h-[40px] bg-black border border-white/15 rounded-xl px-3 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await inviteFriendToWatchParty({
                                friendUid: inviteFriendUid.trim(),
                                partyCode: activeParty.code,
                                contentTitle: activeParty.contentTitle,
                              });
                              setInviteFriendUid("");
                              notify("ok", "Invitación enviada al buzón del amigo.");
                            } catch (err: any) {
                              notify("error", err?.message || "No se pudo enviar la invitación.");
                            }
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                        >
                          Enviar invitación
                        </button>
                      </div>
                    </div>

                    {/* Room Chat */}
                    <div className="md:col-span-2 bg-[#0d0d11] border border-white/10 rounded-2xl p-4 flex flex-col h-72">
                      <h4 className="text-xs font-black uppercase tracking-wider text-zinc-400 mb-2">
                        Chat de sala
                      </h4>
                      <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                        {partyMessages.length === 0 ? (
                          <p className="text-xs text-zinc-500 py-4 text-center">
                            Escribe el primer mensaje para la sala.
                          </p>
                        ) : (
                          partyMessages.map((m) => (
                            <div key={m.id} className="text-xs bg-black/60 border border-white/8 rounded-xl px-3 py-2">
                              <span className="font-bold text-white mr-2">{m.senderName}:</span>
                              <span className="text-zinc-300">{m.text}</span>
                            </div>
                          ))
                        )}
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!partyChatInput.trim()) return;
                          await sendWatchPartyMessage(activeParty.id, partyChatInput);
                          setPartyChatInput("");
                        }}
                        className="flex gap-2 mt-3"
                      >
                        <input
                          type="text"
                          value={partyChatInput}
                          onChange={(e) => setPartyChatInput(e.target.value)}
                          placeholder="Mensaje a la sala..."
                          maxLength={500}
                          className="flex-1 min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-xs text-white"
                        />
                        <button
                          type="submit"
                          aria-label="Enviar mensaje"
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-white text-black flex items-center justify-center cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- OFFLINE LIBRARY TAB ---------------- */}
          {activeTab === "offline" && (
            <div className="space-y-4">
              <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 flex-1 min-w-[200px]">
                  <p className="text-xs font-bold text-white">
                    Almacenamiento local utilizado:{" "}
                    <span className="font-mono tabular-nums">{formatBytes(quotaInfo.offlineAppBytes)}</span>
                    {quotaInfo.quotaBytes > 0 && (
                      <span className="text-zinc-400 font-mono">
                        {" "}
                        / {formatBytes(quotaInfo.quotaBytes)} ({quotaPct}%)
                      </span>
                    )}
                  </p>
                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div className="h-full bg-white rounded-full" style={{ width: `${quotaPct}%` }} />
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Solo se permiten descargas de fuentes directas autorizadas (MP4, WebM, MP3, M4A, OGG). Las fuentes incrustadas o protegidas se bloquean automáticamente.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await verifyAndRepairOfflineFiles();
                      notify(
                        res.corrupted > 0 ? "error" : "ok",
                        `Revisados ${res.checked} archivo(s). Dañados detectados: ${res.corrupted}.`
                      );
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-black text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Verificar archivos</span>
                  </button>
                  {offlineItems.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await clearAllOfflineDownloads();
                        notify("ok", "Biblioteca sin conexión vaciada.");
                      }}
                      className="min-h-[44px] px-3.5 rounded-xl border border-red-500/40 bg-red-950/30 text-xs font-bold text-red-300 cursor-pointer"
                    >
                      Eliminar todo
                    </button>
                  )}
                </div>
              </div>

              {offlineItems.length === 0 ? (
                <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-8 text-center text-sm text-zinc-400">
                  Aún no tienes archivos guardados sin conexión. Usa el botón de descarga desde el reproductor en títulos con fuente directa autorizada.
                </div>
              ) : (
                <div className="divide-y divide-white/8 border border-white/10 rounded-2xl overflow-hidden bg-[#0a0a0d]">
                  {offlineItems.map((dl) => {
                    const pct =
                      dl.totalBytes > 0
                        ? Math.min(100, Math.round((dl.downloadedBytes / dl.totalBytes) * 100))
                        : dl.status === "completed"
                        ? 100
                        : 0;
                    return (
                      <div key={dl.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white truncate">{dl.title}</span>
                            <span
                              className={cn(
                                "text-[10px] font-mono uppercase",
                                dl.status === "completed"
                                  ? "text-emerald-400"
                                  : dl.status === "corrupted" || dl.status === "error"
                                  ? "text-red-400"
                                  : "text-amber-300"
                              )}
                            >
                              {dl.status}
                            </span>
                          </div>
                          <p className="text-xs font-mono text-zinc-400 tabular-nums">
                            {formatBytes(dl.downloadedBytes)}
                            {dl.totalBytes > 0 ? ` / ${formatBytes(dl.totalBytes)} (${pct}%)` : ""}
                            {dl.errorMessage ? ` · ${dl.errorMessage}` : ""}
                          </p>
                          <div className="w-full max-w-xs h-1 bg-white/10 rounded-full overflow-hidden">
                            <div className="h-full bg-white rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {dl.status === "downloading" && (
                            <button
                              type="button"
                              onClick={() => pauseDownload(dl.id)}
                              className="min-h-[44px] min-w-[44px] rounded-xl border border-white/15 bg-black text-white flex items-center justify-center cursor-pointer"
                            >
                              <Pause className="w-4 h-4" />
                            </button>
                          )}
                          {(dl.status === "paused" || dl.status === "error" || dl.status === "corrupted") && (
                            <button
                              type="button"
                              onClick={() =>
                                void startOrResumeDownload(
                                  {
                                    id: dl.contentId,
                                    title: dl.title,
                                    category: dl.category,
                                    type: dl.type,
                                    posterUrl: dl.posterUrl || "",
                                  },
                                  dl.sourceUrl
                                ).catch((err: any) =>
                                  notify("error", err?.message || "Error al reanudar.")
                                )
                              }
                              className="min-h-[44px] px-3 rounded-xl bg-white text-black text-xs font-bold cursor-pointer"
                            >
                              Reanudar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void deleteOfflineDownload(dl.id)}
                            aria-label="Eliminar descarga"
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-white/10 text-zinc-400 hover:text-red-400 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- GEMINI AI DISCOVERY TAB ---------------- */}
          {activeTab === "ai" && (
            <div className="space-y-5">
              <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  Recomendaciones personalizadas con explicación (Gemini en servidor)
                </h3>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={aiMood}
                    onChange={(e) => setAiMood(e.target.value)}
                    placeholder="¿Qué ambiente buscas hoy?"
                    className="sm:col-span-2 min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm text-white"
                  />
                  <select
                    value={aiPrefType}
                    onChange={(e) => setAiPrefType(e.target.value as any)}
                    className="min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-sm text-white"
                  >
                    <option value="all">Todo el catálogo</option>
                    <option value="movie">Películas</option>
                    <option value="series">Series</option>
                    <option value="anime">Anime</option>
                    <option value="dorama">Doramas</option>
                    <option value="music">Música</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-zinc-400">
                    Géneros del perfil:{" "}
                    <span className="text-zinc-200">
                      {(activeProfile.favoriteGenres || []).join(", ") || "Ninguno aún (edítalos en Perfiles)"}
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleRunAiDiscover}
                    className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-zinc-200 text-black font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {aiLoading ? "Analizando..." : "Descubrir para mí"}
                  </button>
                </div>
                {aiSummary && (
                  <div className="space-y-3 pt-2 border-t border-white/10">
                    <p className="text-xs text-zinc-300">
                      {aiSummary}{" "}
                      <span className="font-mono text-[10px] text-zinc-500">({aiSource})</span>
                    </p>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {aiRecs.map((rec) => {
                        const item = content.find((c) => c.id === rec.id);
                        if (!item) return null;
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => {
                              onPlayContent(item);
                              onClose();
                            }}
                            className="text-left bg-black/70 hover:bg-white/6 border border-white/10 rounded-xl p-3.5 space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-white truncate">{item.title}</span>
                              <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                                {rec.matchTag}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">{rec.reason}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <form
                onSubmit={handleAskAssistant}
                className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <h3 className="text-sm font-black text-white">Asistente inteligente de contenido</h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={assistantQuestion}
                    onChange={(e) => setAssistantQuestion(e.target.value)}
                    placeholder="Ej. Recomiéndame un anime corto con misterio..."
                    className="flex-1 min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading}
                    className="min-h-[44px] px-4 rounded-xl bg-white text-black font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    Preguntar
                  </button>
                </div>
                {assistantReply && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <p className="text-xs text-zinc-200">{assistantReply.reply}</p>
                    <div className="flex flex-wrap gap-2">
                      {assistantReply.items.map((it) => {
                        const match = content.find((c) => c.id === it.id);
                        if (!match) return null;
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => {
                              onPlayContent(match);
                              onClose();
                            }}
                            className="min-h-[40px] px-3 rounded-xl bg-black border border-white/15 hover:border-white/40 text-xs text-white cursor-pointer"
                            title={it.reason}
                          >
                            {match.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* ---------------- PUBLIC LISTS TAB ---------------- */}
          {activeTab === "lists" && (
            <div className="space-y-5">
              {user && (
                <form
                  onSubmit={handleCreateList}
                  className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3"
                >
                  <h3 className="text-sm font-black text-white">Crear lista de recomendaciones</h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={listTitle}
                      onChange={(e) => setListTitle(e.target.value)}
                      placeholder="Nombre de la lista"
                      maxLength={80}
                      className="min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm text-white"
                    />
                    <input
                      type="text"
                      value={listDesc}
                      onChange={(e) => setListDesc(e.target.value)}
                      placeholder="Descripción breve (opcional)"
                      maxLength={300}
                      className="min-h-[44px] bg-black border border-white/15 rounded-xl px-3.5 text-sm text-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {content.slice(0, 24).map((c) => {
                      const picked = listSelectedIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setListSelectedIds((prev) =>
                              picked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer",
                            picked
                              ? "bg-white text-black border-white"
                              : "bg-black text-zinc-300 border-white/10"
                          )}
                        >
                          {c.title}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs text-zinc-300 flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={listPublic}
                        onChange={(e) => setListPublic(e.target.checked)}
                      />
                      {listPublic ? (
                        <span className="flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> Pública</span>
                      ) : (
                        <span className="flex items-center gap-1"><Lock className="w-3.5 h-3.5" /> Privada</span>
                      )}
                    </label>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl bg-white text-black text-xs font-black cursor-pointer"
                    >
                      Guardar lista
                    </button>
                  </div>
                </form>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                {lists.length === 0 ? (
                  <p className="text-xs text-zinc-400">Aún no hay listas públicas de la comunidad.</p>
                ) : (
                  lists.map((l) => (
                    <div key={l.id} className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-white">{l.title}</h4>
                          <p className="text-[11px] text-zinc-400">por {l.ownerName}</p>
                        </div>
                        {user?.uid === l.ownerUid && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteRecommendationList(l.id);
                              setLists((prev) => prev.filter((x) => x.id !== l.id));
                            }}
                            className="text-zinc-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {l.description && <p className="text-xs text-zinc-300">{l.description}</p>}
                      <p className="text-[11px] font-mono text-zinc-500">
                        {l.itemIds.length} títulos
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ---------------- NOTIFICATIONS INBOX TAB ---------------- */}
          {activeTab === "notifications" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-400">
                  {unreadInboxCount} notificación(es) sin leer
                </p>
                {unreadInboxCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllInboxNotificationsRead(inbox)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-black text-xs font-bold text-white cursor-pointer"
                  >
                    Marcar todas como leídas
                  </button>
                )}
              </div>
              {inbox.length === 0 ? (
                <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-8 text-center text-sm text-zinc-400">
                  No tienes notificaciones nuevas en tu buzón personal.
                </div>
              ) : (
                <div className="divide-y divide-white/8 border border-white/10 rounded-2xl overflow-hidden bg-[#0a0a0d]">
                  {inbox.map((n) => (
                    <div
                      key={n.id}
                      className={cn(
                        "p-3.5 flex items-start justify-between gap-3",
                        !n.read && "bg-white/[0.04]"
                      )}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{n.title}</span>
                          {!n.read && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />}
                        </div>
                        <p className="text-xs text-zinc-300">{n.body}</p>
                        {n.partyCode && (
                          <button
                            type="button"
                            onClick={() => void handleJoinParty(n.partyCode)}
                            className="mt-1 min-h-[36px] px-3 rounded-lg bg-white text-black text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Unirse ({n.partyCode})</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => void markInboxNotificationRead(n.id)}
                            className="min-h-[40px] px-2.5 rounded-lg border border-white/12 text-[11px] text-zinc-200 cursor-pointer"
                          >
                            Leído
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteInboxNotification(n.id)}
                          aria-label="Eliminar notificación"
                          className="min-h-[40px] min-w-[40px] rounded-lg border border-white/10 text-zinc-400 hover:text-red-400 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ---------------- PRIVACY & PERSONAL DATA TAB ---------------- */}
          {activeTab === "privacy" && (
            <div className="space-y-5">
              {!user ? (
                <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-6 text-center text-sm text-zinc-300">
                  Inicia sesión para configurar tu privacidad, exportar tus datos o eliminar tu cuenta.
                </div>
              ) : (
                <>
                  <div className="bg-[#0d0d11] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
                    <h3 className="text-sm font-black text-white">Controles de privacidad</h3>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="text-zinc-400">Visibilidad del perfil</span>
                        <select
                          value={privacy.profileVisibility}
                          onChange={(e) =>
                            setPrivacy((p) => ({
                              ...p,
                              profileVisibility: e.target.value as any,
                            }))
                          }
                          className="w-full min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-white"
                        >
                          <option value="public">Público</option>
                          <option value="friends">Solo amigos</option>
                          <option value="private">Privado</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-zinc-400">Quién puede enviarte solicitudes</span>
                        <select
                          value={privacy.friendRequestsPolicy}
                          onChange={(e) =>
                            setPrivacy((p) => ({
                              ...p,
                              friendRequestsPolicy: e.target.value as any,
                            }))
                          }
                          className="w-full min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-white"
                        >
                          <option value="everyone">Todos</option>
                          <option value="nobody">Nadie</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-zinc-400">Mensajes privados</span>
                        <select
                          value={privacy.messagesPolicy}
                          onChange={(e) =>
                            setPrivacy((p) => ({
                              ...p,
                              messagesPolicy: e.target.value as any,
                            }))
                          }
                          className="w-full min-h-[44px] bg-black border border-white/15 rounded-xl px-3 text-white"
                        >
                          <option value="friends">Solo amigos</option>
                          <option value="everyone">Todos</option>
                          <option value="nobody">Nadie</option>
                        </select>
                      </label>
                      <div className="flex flex-col justify-end gap-2">
                        <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={privacy.hideLastActive}
                            onChange={(e) =>
                              setPrivacy((p) => ({ ...p, hideLastActive: e.target.checked }))
                            }
                          />
                          <span>Ocultar última conexión</span>
                        </label>
                        <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={privacy.showPhoto}
                            onChange={(e) =>
                              setPrivacy((p) => ({ ...p, showPhoto: e.target.checked }))
                            }
                          />
                          <span>Mostrar mi foto de perfil</span>
                        </label>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        disabled={busyPrivacy}
                        onClick={handleSavePrivacy}
                        className="min-h-[44px] px-5 rounded-xl bg-white text-black text-xs font-black cursor-pointer disabled:opacity-50"
                      >
                        Guardar privacidad
                      </button>
                      <button
                        type="button"
                        disabled={busyPrivacy}
                        onClick={handleExportData}
                        className="min-h-[44px] px-4 rounded-xl border border-white/15 bg-black text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <FileJson className="w-4 h-4" />
                        <span>Exportar mis datos (JSON)</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-red-950/20 border border-red-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
                    <h3 className="text-sm font-black text-red-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      Eliminar cuenta y política de retención
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Al eliminar tu cuenta se borran de inmediato tu perfil privado, perfil público, subperfiles, historial, notificaciones, ajustes de privacidad y descargas locales en este dispositivo.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder='Escribe "ELIMINAR" para confirmar'
                        className="flex-1 min-h-[44px] bg-black border border-red-500/30 rounded-xl px-3.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={busyPrivacy}
                        onClick={handleDeleteAccount}
                        className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                      >
                        Eliminar cuenta
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
