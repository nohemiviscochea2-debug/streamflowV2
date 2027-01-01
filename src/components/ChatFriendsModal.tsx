import React, { useEffect, useMemo, useRef, useState } from "react";
import { User } from "firebase/auth";
import { AnimatePresence, motion } from "motion/react";
import {
  MessageSquare,
  Users,
  UserPlus,
  Search,
  Send,
  X,
  ChevronLeft,
  Check,
  Copy,
  Film,
  Music,
  Tv,
  Play,
  ShieldBan,
  UserMinus,
  Trash2,
  Share2,
  Loader2,
  Clock,
  Reply,
  Pencil,
  Smile,
  ArrowDown,
  Globe,
} from "lucide-react";
import {
  ChatMessage,
  ChatReplySnapshot,
  ChatThread,
  CommunityMessage,
  ContentItem,
  FriendRequest,
  Friendship,
  PublicProfile,
} from "@/src/types";
import {
  acceptFriendRequest,
  buildPairId,
  cancelFriendRequest,
  declineFriendRequest,
  deleteChatMessage,
  deleteCommunityMessage,
  editChatMessage,
  editCommunityMessage,
  fetchPublicProfilesByUids,
  formatShortTimestamp,
  isUserOnline,
  markChatRead,
  removeFriend,
  searchPublicProfiles,
  sendCommunitySharedContentMessage,
  sendCommunityTextMessage,
  sendFriendRequest,
  sendSharedContentMessage,
  sendTextMessage,
  subscribeToChatMessages,
  subscribeToCommunityMessages,
  toggleBlockFriend,
  toggleCommunityReaction,
  toggleMessageReaction,
} from "@/src/lib/social";
import { formatUserPublicId } from "@/src/lib/firebase";
import { cn, parseImageUrl } from "@/src/lib/utils";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";
import { useTypingFx, TypingSparksOverlay, KeyboardSoundToggle } from "@/src/components/TypingFxInput";

interface ChatFriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null | undefined;
  catalog: ContentItem[];
  onOpenContent: (item: ContentItem) => void;
  onRequestSignIn: () => void;
  friendships: Friendship[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  chats: ChatThread[];
  initialTab?: "chats" | "community" | "friends" | "requests" | "search";
  initialChatUid?: string | null;
}

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥", "😮", "🎉"];
const COMPOSER_EMOJIS = [
  "😀", "😂", "😍", "🔥", "❤️", "👍", "👏", "🎉",
  "🎬", "🍿", "🎵", "📺", "😮", "😢", "💯", "✨",
  "🤩", "😎", "🙌", "🤯",
];

type TabId = "chats" | "community" | "friends" | "requests" | "search";

type UnifiedMsg = (ChatMessage | CommunityMessage) & {
  senderName?: string;
  senderPhotoURL?: string;
};

export default function ChatFriendsModal({
  isOpen,
  onClose,
  user,
  catalog,
  onOpenContent,
  onRequestSignIn,
  friendships,
  incomingRequests,
  outgoingRequests,
  chats,
  initialTab = "chats",
  initialChatUid = null,
}: ChatFriendsModalProps) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [activeFriendUid, setActiveFriendUid] = useState<string | null>(initialChatUid);
  const [isCommunityActive, setIsCommunityActive] = useState(initialTab === "community");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [communityMessages, setCommunityMessages] = useState<CommunityMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [showSharePicker, setShowSharePicker] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [shareQuery, setShareQuery] = useState("");
  const [actionTargetId, setActionTargetId] = useState<string | null>(null);

  // Reply & edit state
  const [replyTarget, setReplyTarget] = useState<ChatReplySnapshot | null>(null);
  const [editingMsg, setEditingMsg] = useState<{ id: string; text: string } | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Search users state
  const [userQuery, setUserQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [actionBusyUid, setActionBusyUid] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLInputElement>(null);
  const isNearBottomRef = useRef(true);
  const typingFx = useTypingFx();
  const myFriendCode = useMemo(() => formatUserPublicId(user?.uid), [user?.uid]);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (initialTab === "community") {
        setIsCommunityActive(true);
        setActiveFriendUid(null);
      } else if (initialChatUid) {
        setActiveFriendUid(initialChatUid);
        setIsCommunityActive(false);
      }
      setChatError(null);
    }
  }, [isOpen, initialTab, initialChatUid]);

  // Clear reply/edit when switching conversation
  useEffect(() => {
    setReplyTarget(null);
    setEditingMsg(null);
    setActionTargetId(null);
    setShowEmojiPicker(false);
    setShowSharePicker(false);
    setChatError(null);
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
  }, [activeFriendUid, isCommunityActive]);

  // Fetch public profiles for friends, chats & requests
  useEffect(() => {
    if (!isOpen || !user) return;
    const uids = new Set<string>();
    friendships.forEach((f) => f.participants.forEach((id) => id !== user.uid && uids.add(id)));
    chats.forEach((c) => c.participants.forEach((id) => id !== user.uid && uids.add(id)));
    incomingRequests.forEach((r) => uids.add(r.fromUid));
    outgoingRequests.forEach((r) => uids.add(r.toUid));
    if (activeFriendUid) uids.add(activeFriendUid);
    if (uids.size === 0) return;

    fetchPublicProfilesByUids(Array.from(uids)).then((map) => {
      setProfiles((prev) => ({ ...prev, ...map }));
    });
  }, [isOpen, user, friendships, chats, incomingRequests, outgoingRequests, activeFriendUid]);

  const activeChatId = useMemo(
    () => (user && activeFriendUid && !isCommunityActive ? buildPairId(user.uid, activeFriendUid) : null),
    [user, activeFriendUid, isCommunityActive]
  );

  // Subscribe to 1-to-1 chat messages
  useEffect(() => {
    if (!isOpen || !activeChatId || !user) {
      setMessages([]);
      return;
    }
    markChatRead(activeChatId);
    const unsub = subscribeToChatMessages(activeChatId, (list) => {
      setMessages(list);
      markChatRead(activeChatId);
    });
    return () => unsub();
  }, [isOpen, activeChatId, user]);

  // Subscribe to general community chat messages
  useEffect(() => {
    if (!isOpen || !user || !isCommunityActive) return;
    const unsub = subscribeToCommunityMessages(setCommunityMessages);
    return () => unsub();
  }, [isOpen, user, isCommunityActive]);

  const visibleMessages: UnifiedMsg[] = isCommunityActive ? communityMessages : messages;

  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [visibleMessages.length, activeFriendUid, isCommunityActive]);

  // Load user directory when opening Search tab
  useEffect(() => {
    if (!isOpen || !user || tab !== "search") return;
    let cancelled = false;
    setSearchingUsers(true);
    const timer = setTimeout(async () => {
      const hits = await searchPublicProfiles(userQuery);
      if (!cancelled) {
        setSearchResults(hits);
        setSearchingUsers(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, user, tab, userQuery]);

  const friendUidSet = useMemo(() => {
    const s = new Set<string>();
    if (!user) return s;
    friendships.forEach((f) => {
      const other = f.participants.find((id) => id !== user.uid);
      if (other) s.add(other);
    });
    return s;
  }, [friendships, user]);

  const incomingFromSet = useMemo(
    () => new Set(incomingRequests.map((r) => r.fromUid)),
    [incomingRequests]
  );
  const outgoingToSet = useMemo(
    () => new Set(outgoingRequests.map((r) => r.toUid)),
    [outgoingRequests]
  );

  const activeFriendship = useMemo(() => {
    if (!user || !activeFriendUid || isCommunityActive) return null;
    const pId = buildPairId(user.uid, activeFriendUid);
    return friendships.find((f) => f.id === pId) || null;
  }, [friendships, user, activeFriendUid, isCommunityActive]);

  const totalUnread = useMemo(() => {
    if (!user) return 0;
    return chats.reduce((acc, c) => acc + Number(c.unreadBy?.[user.uid] || 0), 0);
  }, [chats, user]);

  const shareableCatalog = useMemo(() => {
    const q = shareQuery.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            (i.artist || "").toLowerCase().includes(q) ||
            (i.category || "").toLowerCase().includes(q)
        )
      : catalog;
    return list.slice(0, 18);
  }, [catalog, shareQuery]);

  const activePaneOpen = isCommunityActive || Boolean(activeFriendUid);
  const activeProfile = activeFriendUid ? profiles[activeFriendUid] : null;
  const activeName = isCommunityActive
    ? "Sala General"
    : activeProfile?.displayName || "Amigo";

  const handleScrollMessages = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance < 90;
    isNearBottomRef.current = near;
    setShowScrollBottom(!near);
  };

  const scrollToBottom = () => {
    isNearBottomRef.current = true;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    setShowScrollBottom(false);
  };

  const jumpToMessage = (messageId: string) => {
    const node = document.getElementById(`sf-msg-${messageId}`);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedId(messageId);
    setTimeout(() => setHighlightedId((prev) => (prev === messageId ? null : prev)), 1400);
  };

  const startReply = (msg: UnifiedMsg) => {
    const senderName =
      msg.senderId === user?.uid
        ? "Tú"
        : isCommunityActive
        ? msg.senderName || "Usuario"
        : activeName;
    setReplyTarget({
      id: msg.id,
      senderName: senderName.slice(0, 60),
      text: (msg.text || "").slice(0, 240),
    });
    setEditingMsg(null);
    setActionTargetId(null);
    composerInputRef.current?.focus();
  };

  const startEdit = (msg: UnifiedMsg) => {
    setEditingMsg({ id: msg.id, text: msg.text });
    setDraft(msg.text);
    setReplyTarget(null);
    setActionTargetId(null);
    setShowEmojiPicker(false);
    setShowSharePicker(false);
    composerInputRef.current?.focus();
  };

  const cancelEditOrReply = () => {
    if (editingMsg) {
      setEditingMsg(null);
      setDraft("");
    }
    setReplyTarget(null);
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => `${prev}${emoji}`.slice(0, 1000));
    composerInputRef.current?.focus();
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePaneOpen || !draft.trim() || sending) return;
    if (!isCommunityActive && activeFriendship?.blockedBy) {
      setChatError("Esta conversación está bloqueada.");
      return;
    }

    const text = draft;
    setSending(true);
    setChatError(null);
    setShowEmojiPicker(false);

    try {
      if (editingMsg) {
        if (isCommunityActive) {
          await editCommunityMessage(editingMsg.id, text);
        } else if (activeChatId) {
          await editChatMessage(activeChatId, editingMsg.id, text);
        }
        setEditingMsg(null);
        setDraft("");
      } else {
        const replySnapshot = replyTarget;
        setDraft("");
        setReplyTarget(null);
        isNearBottomRef.current = true;
        if (isCommunityActive) {
          await sendCommunityTextMessage(text, replySnapshot);
        } else if (activeFriendUid) {
          await sendTextMessage(activeFriendUid, text, replySnapshot);
        }
      }
    } catch (err: any) {
      if (!editingMsg) setDraft(text);
      setChatError(err?.message || "No se pudo enviar el mensaje.");
    } finally {
      setSending(false);
    }
  };

  const handleShareCatalogItem = async (item: ContentItem) => {
    if (!activePaneOpen) return;
    const replySnapshot = replyTarget;
    setShowSharePicker(false);
    setShareQuery("");
    setReplyTarget(null);
    setChatError(null);
    isNearBottomRef.current = true;
    try {
      if (isCommunityActive) {
        await sendCommunitySharedContentMessage(item, undefined, replySnapshot);
      } else if (activeFriendUid) {
        await sendSharedContentMessage(activeFriendUid, item, undefined, replySnapshot);
      }
    } catch (err: any) {
      setChatError(err?.message || "No se pudo compartir el título.");
    }
  };

  const handleReact = async (msg: UnifiedMsg, emoji: string) => {
    setActionTargetId(null);
    try {
      if (isCommunityActive) {
        await toggleCommunityReaction(msg as CommunityMessage, emoji);
      } else if (activeChatId) {
        await toggleMessageReaction(activeChatId, msg as ChatMessage, emoji);
      }
    } catch (err: any) {
      setChatError(err?.message || "No se pudo agregar la reacción.");
    }
  };

  const handleDeleteMsg = async (msg: UnifiedMsg) => {
    setActionTargetId(null);
    try {
      if (isCommunityActive) {
        await deleteCommunityMessage(msg.id);
      } else if (activeChatId) {
        await deleteChatMessage(activeChatId, msg.id);
      }
    } catch (err: any) {
      setChatError(err?.message || "No se pudo borrar el mensaje.");
    }
  };

  const handleOpenShared = (sharedId: string, fallbackSnapshot: any) => {
    const found = catalog.find((c) => c.id === sharedId);
    if (found) {
      onClose();
      onOpenContent(found);
      return;
    }
    if (fallbackSnapshot?.title) {
      setChatError(`"${fallbackSnapshot.title}" ya no está disponible en tu catálogo visible.`);
    }
  };

  const copyMyCode = async () => {
    try {
      await navigator.clipboard.writeText(myFriendCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const renderAvatar = (name: string, photoURL?: string, online?: boolean, size = "md") => {
    const dim =
      size === "sm"
        ? "w-8 h-8 text-[11px]"
        : size === "lg"
        ? "w-11 h-11 text-sm"
        : "w-10 h-10 text-xs";
    const initial = (name || "U").trim().charAt(0).toUpperCase();
    return (
      <div
        className={cn(
          "relative rounded-full bg-zinc-900 border border-white/15 flex items-center justify-center font-bold text-white shrink-0 overflow-hidden",
          dim
        )}
      >
        {photoURL ? (
          <img
            src={photoURL}
            alt={name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initial}</span>
        )}
        {online && (
          <span
            title="En línea"
            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-black"
          />
        )}
      </div>
    );
  };

  const openFriendChat = (uid: string) => {
    setIsCommunityActive(false);
    setActiveFriendUid(uid);
    setTab("chats");
  };

  const openCommunityRoom = () => {
    setActiveFriendUid(null);
    setIsCommunityActive(true);
    setTab("community");
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-xl flex items-end sm:items-center justify-center sm:p-5"
        >
          <motion.div
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 32, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-5xl h-[92dvh] sm:h-[82vh] sm:max-h-[740px] bg-[#0a0a0c] border-t sm:border border-white/14 rounded-t-3xl sm:rounded-3xl shadow-[0_30px_90px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden"
          >
            {/* Mobile drag handle */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-[#0a0a0c] shrink-0">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {/* Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl accent-bg accent-fg flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-white leading-tight truncate">
                    Chat y Comunidad
                  </h2>
                  {user && (
                    <button
                      type="button"
                      onClick={copyMyCode}
                      className="flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <span>Tu código: {myFriendCode}</span>
                      {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href="./publicaciones.html"
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-xs font-bold text-zinc-200 hover:text-white transition-colors"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Publicaciones</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Cerrar chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!user ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/12 flex items-center justify-center text-zinc-300">
                  <Users className="w-8 h-8" />
                </div>
                <div className="space-y-1.5 max-w-sm">
                  <h3 className="text-lg font-black text-white">
                    Conecta con la comunidad
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Inicia sesión para entrar a la Sala General, responder mensajes con citas y emojis, agregar amigos y compartir películas, series o música.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestSignIn();
                  }}
                  className="px-6 py-3 rounded-full accent-btn text-xs font-black cursor-pointer transition-transform active:scale-95"
                >
                  Iniciar sesión
                </button>
              </div>
            ) : (
              <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Left Sidebar */}
                <div
                  className={cn(
                    "w-full md:w-80 border-r border-white/10 flex flex-col min-h-0 bg-black/40",
                    activePaneOpen ? "hidden md:flex" : "flex"
                  )}
                >
                  {/* Tabs */}
                  <div className="grid grid-cols-5 gap-1 p-2 border-b border-white/8 shrink-0">
                    {[
                      { id: "chats" as TabId, label: "Chats", icon: MessageSquare, count: totalUnread },
                      { id: "community" as TabId, label: "Sala", icon: Globe, count: 0 },
                      { id: "friends" as TabId, label: "Amigos", icon: Users, count: 0 },
                      { id: "requests" as TabId, label: "Solic.", icon: Clock, count: incomingRequests.length },
                      { id: "search" as TabId, label: "Buscar", icon: UserPlus, count: 0 },
                    ].map((t) => {
                      const Icon = t.icon;
                      const active = tab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (t.id === "community") {
                              openCommunityRoom();
                            } else {
                              setTab(t.id);
                              if (isCommunityActive) setIsCommunityActive(false);
                            }
                          }}
                          className={cn(
                            "relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold transition-colors cursor-pointer",
                            active
                              ? "accent-bg accent-fg"
                              : "text-zinc-400 hover:text-white hover:bg-white/6"
                          )}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{t.label}</span>
                          {t.count > 0 && (
                            <span
                              className={cn(
                                "absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-black flex items-center justify-center tabular-nums",
                                active ? "bg-black text-white" : "accent-bg accent-fg"
                              )}
                            >
                              {t.count > 9 ? "9+" : t.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Sidebar Content */}
                  <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1.5">
                    {tab === "chats" && (
                      <>
                        {/* Pinned entry to General Community Room */}
                        <button
                          type="button"
                          onClick={openCommunityRoom}
                          className={cn(
                            "w-full min-h-[60px] flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors cursor-pointer border",
                            isCommunityActive
                              ? "bg-white/10 border-white/25"
                              : "bg-white/[0.03] border-white/10 hover:bg-white/8"
                          )}
                        >
                          <div className="w-10 h-10 rounded-full accent-bg accent-fg flex items-center justify-center shrink-0">
                            <Globe className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="text-sm font-bold text-white truncate">
                              Sala General
                            </p>
                            <p className="text-xs text-zinc-400 truncate">
                              Chat abierto de la comunidad
                            </p>
                          </div>
                        </button>

                        {chats.length === 0 ? (
                          <div className="py-10 px-4 text-center space-y-3">
                            <MessageSquare className="w-8 h-8 text-zinc-700 mx-auto" />
                            <p className="text-xs text-zinc-400">
                              Aún no tienes chats privados. Agrega un amigo o habla en la Sala General.
                            </p>
                            <button
                              type="button"
                              onClick={() => setTab("search")}
                              className="px-4 py-2 rounded-xl accent-bg accent-fg text-xs font-bold cursor-pointer"
                            >
                              Buscar personas
                            </button>
                          </div>
                        ) : (
                          chats.map((thread) => {
                            const otherUid = thread.participants.find((id) => id !== user.uid) || "";
                            const prof = profiles[otherUid];
                            const unread = Number(thread.unreadBy?.[user.uid] || 0);
                            const isSelected = !isCommunityActive && activeFriendUid === otherUid;
                            return (
                              <button
                                key={thread.id}
                                type="button"
                                onClick={() => openFriendChat(otherUid)}
                                className={cn(
                                  "w-full min-h-[60px] flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors cursor-pointer border",
                                  isSelected
                                    ? "bg-white/10 border-white/25"
                                    : "bg-transparent border-transparent hover:bg-white/6"
                                )}
                              >
                                {renderAvatar(
                                  prof?.displayName || "Usuario",
                                  prof?.photoURL,
                                  isUserOnline(prof?.lastActiveAt)
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-bold text-white truncate">
                                      {prof?.displayName || "Cargando..."}
                                    </span>
                                    <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                                      {formatShortTimestamp(thread.lastMessageAt)}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-xs text-zinc-400 truncate">
                                      {thread.lastSenderId === user.uid ? "Tú: " : ""}
                                      {thread.lastMessageText}
                                    </p>
                                    {unread > 0 && (
                                      <span className="min-w-[18px] h-[18px] px-1 rounded-full accent-bg accent-fg text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                        {unread}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </>
                    )}

                    {tab === "community" && (
                      <div className="p-3 space-y-3">
                        <div className="p-3.5 rounded-2xl bg-[#111114] border border-white/12 space-y-2">
                          <div className="flex items-center gap-2 text-white font-bold text-sm">
                            <Globe className="w-4 h-4 accent-solid-text" />
                            <span>Sala General</span>
                          </div>
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            Conversa en tiempo real con todos los usuarios de StreamFlow. Puedes citar mensajes, reaccionar con emojis, editar tus mensajes y recomendar títulos del catálogo.
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                            {communityMessages.length} mensajes recientes
                          </p>
                        </div>
                        <a
                          href="./publicaciones.html"
                          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-white transition-colors"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Ir a Publicaciones</span>
                        </a>
                      </div>
                    )}

                    {tab === "friends" && (
                      <>
                        {friendships.length === 0 ? (
                          <div className="py-12 px-4 text-center space-y-3">
                            <Users className="w-8 h-8 text-zinc-700 mx-auto" />
                            <p className="text-xs text-zinc-400">
                              Todavía no tienes amigos agregados.
                            </p>
                            <button
                              type="button"
                              onClick={() => setTab("search")}
                              className="px-4 py-2 rounded-xl accent-bg accent-fg text-xs font-bold cursor-pointer"
                            >
                              Encontrar amigos
                            </button>
                          </div>
                        ) : (
                          friendships.map((f) => {
                            const otherUid = f.participants.find((id) => id !== user.uid) || "";
                            const prof = profiles[otherUid];
                            const online = isUserOnline(prof?.lastActiveAt);
                            return (
                              <div
                                key={f.id}
                                className="flex items-center gap-3 p-2.5 rounded-2xl bg-[#111114] border border-white/8"
                              >
                                {renderAvatar(prof?.displayName || "Amigo", prof?.photoURL, online)}
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-bold text-white truncate">
                                    {prof?.displayName || "Usuario"}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 font-mono truncate">
                                    {online ? "En línea" : prof?.friendCode || ""}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openFriendChat(otherUid)}
                                  className="min-h-[40px] px-3.5 rounded-xl accent-btn text-xs font-bold cursor-pointer shrink-0"
                                >
                                  Chat
                                </button>
                              </div>
                            );
                          })
                        )}
                      </>
                    )}

                    {tab === "requests" && (
                      <div className="space-y-4 p-1">
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-zinc-400 px-1">
                            Recibidas ({incomingRequests.length})
                          </p>
                          {incomingRequests.length === 0 ? (
                            <p className="text-xs text-zinc-500 px-1">
                              Sin solicitudes pendientes.
                            </p>
                          ) : (
                            incomingRequests.map((req) => (
                              <div
                                key={req.id}
                                className="p-3 rounded-2xl bg-[#111114] border border-white/10 space-y-2.5"
                              >
                                <div className="flex items-center gap-2.5">
                                  {renderAvatar(req.fromName, req.fromPhotoURL, false, "sm")}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-white truncate">
                                      {req.fromName}
                                    </p>
                                    <p className="text-[10px] font-mono text-zinc-400 truncate">
                                      {req.fromFriendCode || ""}
                                    </p>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    disabled={actionBusyUid === req.id}
                                    onClick={async () => {
                                      setActionBusyUid(req.id);
                                      try {
                                        await acceptFriendRequest(req);
                                      } finally {
                                        setActionBusyUid(null);
                                      }
                                    }}
                                    className="min-h-[40px] rounded-xl accent-btn text-xs font-bold cursor-pointer"
                                  >
                                    Aceptar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusyUid === req.id}
                                    onClick={async () => {
                                      setActionBusyUid(req.id);
                                      try {
                                        await declineFriendRequest(req.id);
                                      } finally {
                                        setActionBusyUid(null);
                                      }
                                    }}
                                    className="min-h-[40px] rounded-xl bg-white/8 hover:bg-white/14 text-zinc-200 text-xs font-bold cursor-pointer"
                                  >
                                    Rechazar
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>

                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-zinc-400 px-1">
                            Enviadas ({outgoingRequests.length})
                          </p>
                          {outgoingRequests.length === 0 ? (
                            <p className="text-xs text-zinc-500 px-1">
                              No has enviado solicitudes.
                            </p>
                          ) : (
                            outgoingRequests.map((req) => (
                              <div
                                key={req.id}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#111114] border border-white/8"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-white truncate">
                                    {req.toName || "Usuario"}
                                  </p>
                                  <p className="text-[10px] text-zinc-500">Pendiente</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => cancelFriendRequest(req.id)}
                                  className="min-h-[36px] px-3 rounded-lg bg-white/6 hover:bg-white/14 text-[11px] text-zinc-300 font-bold cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {tab === "search" && (
                      <div className="space-y-3 p-1">
                        <div className="relative">
                          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={userQuery}
                            onChange={(e) => setUserQuery(e.target.value)}
                            placeholder="Nombre o código AC-XXXX..."
                            className="w-full h-11 pl-9 pr-3 rounded-xl bg-black border border-white/15 focus:border-white/50 text-xs text-white outline-none"
                          />
                        </div>

                        {searchingUsers ? (
                          <div className="py-8 flex justify-center">
                            <Loader2 className="w-5 h-5 text-zinc-400 animate-spin" />
                          </div>
                        ) : searchResults.length === 0 ? (
                          <p className="text-xs text-zinc-500 text-center py-6">
                            No se encontraron personas con esa búsqueda.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {searchResults.map((person) => {
                              const isFriend = friendUidSet.has(person.uid);
                              const sentPending = outgoingToSet.has(person.uid);
                              const receivedPending = incomingFromSet.has(person.uid);
                              return (
                                <div
                                  key={person.uid}
                                  className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#111114] border border-white/8"
                                >
                                  {renderAvatar(
                                    person.displayName,
                                    person.photoURL,
                                    isUserOnline(person.lastActiveAt),
                                    "sm"
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-white truncate">
                                      {person.displayName}
                                    </p>
                                    <p className="text-[10px] font-mono text-zinc-500 truncate">
                                      {person.friendCode}
                                    </p>
                                  </div>

                                  {isFriend ? (
                                    <button
                                      type="button"
                                      onClick={() => openFriendChat(person.uid)}
                                      className="min-h-[36px] px-3 rounded-xl accent-bg accent-fg text-[11px] font-bold cursor-pointer"
                                    >
                                      Chat
                                    </button>
                                  ) : receivedPending ? (
                                    <button
                                      type="button"
                                      onClick={() => setTab("requests")}
                                      className="min-h-[36px] px-3 rounded-xl bg-white/15 text-white text-[11px] font-bold cursor-pointer"
                                    >
                                      Responder
                                    </button>
                                  ) : sentPending ? (
                                    <span className="text-[11px] text-zinc-500 font-semibold px-2">
                                      Enviada
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={actionBusyUid === person.uid}
                                      onClick={async () => {
                                        setActionBusyUid(person.uid);
                                        try {
                                          await sendFriendRequest(person);
                                        } catch (err: any) {
                                          setChatError(err?.message || "No se pudo enviar la solicitud.");
                                        } finally {
                                          setActionBusyUid(null);
                                        }
                                      }}
                                      className="min-h-[36px] px-3 rounded-xl accent-btn text-[11px] font-bold cursor-pointer flex items-center gap-1"
                                    >
                                      <UserPlus className="w-3 h-3" /> Agregar
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Pane: Active 1-to-1 or General Community Room */}
                <div
                  className={cn(
                    "relative flex-1 flex flex-col min-h-0 bg-black",
                    activePaneOpen ? "flex" : "hidden md:flex"
                  )}
                >
                  {!activePaneOpen ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                      <MessageSquare className="w-10 h-10 text-zinc-700" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-zinc-200">
                          Elige un amigo o entra a la Sala General
                        </p>
                        <p className="text-xs text-zinc-500 max-w-xs">
                          Responde con citas, usa emojis rápidos, edita tus mensajes y comparte películas, series o canciones.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openCommunityRoom}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full accent-btn text-xs font-black cursor-pointer"
                      >
                        <Globe className="w-4 h-4" />
                        <span>Entrar a la Sala General</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Thread Header */}
                      <div className="px-3 sm:px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0a0a0c] shrink-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveFriendUid(null);
                              setIsCommunityActive(false);
                            }}
                            className="md:hidden w-10 h-10 rounded-xl bg-white/6 flex items-center justify-center text-white shrink-0 cursor-pointer"
                            aria-label="Volver a la lista"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          {isCommunityActive ? (
                            <div className="w-9 h-9 rounded-full accent-bg accent-fg flex items-center justify-center shrink-0">
                              <Globe className="w-4 h-4" />
                            </div>
                          ) : (
                            renderAvatar(
                              activeName,
                              activeProfile?.photoURL,
                              isUserOnline(activeProfile?.lastActiveAt),
                              "sm"
                            )
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {activeName}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {isCommunityActive
                                ? "Conversación abierta con toda la comunidad"
                                : activeFriendship?.blockedBy
                                ? "Conversación bloqueada"
                                : isUserOnline(activeProfile?.lastActiveAt)
                                ? "En línea ahora"
                                : activeProfile?.friendCode || "StreamFlow"}
                            </p>
                          </div>
                        </div>

                        {!isCommunityActive && activeFriendship && activeFriendUid && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                toggleBlockFriend(
                                  activeFriendUid,
                                  activeFriendship.blockedBy !== user.uid
                                )
                              }
                              title={activeFriendship.blockedBy === user.uid ? "Desbloquear" : "Bloquear"}
                              aria-label="Bloquear o desbloquear"
                              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/12 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                            >
                              <ShieldBan className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await removeFriend(activeFriendUid);
                                setActiveFriendUid(null);
                              }}
                              title="Eliminar amigo"
                              aria-label="Eliminar amigo"
                              className="w-10 h-10 rounded-xl bg-white/5 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                            >
                              <UserMinus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {chatError && (
                        <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-red-950/60 border border-red-500/35 text-xs text-red-200 flex items-center justify-between gap-2 shrink-0">
                          <span>{chatError}</span>
                          <button type="button" onClick={() => setChatError(null)} className="cursor-pointer">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Messages List */}
                      <div
                        ref={messagesScrollRef}
                        onScroll={handleScrollMessages}
                        className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-3"
                      >
                        {visibleMessages.length === 0 ? (
                          <div className="py-16 text-center text-xs text-zinc-500">
                            {isCommunityActive
                              ? "Sé el primero en saludar o recomendar un título en la Sala General."
                              : "Envía el primer mensaje o comparte una película o canción."}
                          </div>
                        ) : (
                          visibleMessages.map((msg) => {
                            const mine = msg.senderId === user.uid;
                            const reactionValues = Object.values(msg.reactions || {}).filter(Boolean);
                            const reactionCounts: Record<string, number> = {};
                            reactionValues.forEach((em) => {
                              reactionCounts[em] = (reactionCounts[em] || 0) + 1;
                            });
                            const isHighlighted = highlightedId === msg.id;

                            return (
                              <motion.div
                                key={msg.id}
                                id={`sf-msg-${msg.id}`}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.16 }}
                                className={cn(
                                  "flex gap-2 items-end transition-colors rounded-2xl p-0.5",
                                  mine ? "flex-row-reverse" : "flex-row",
                                  isHighlighted && "bg-white/10"
                                )}
                              >
                                {isCommunityActive && !mine && (
                                  <div className="shrink-0 mb-5">
                                    {renderAvatar(msg.senderName || "U", msg.senderPhotoURL, false, "sm")}
                                  </div>
                                )}

                                <div
                                  className={cn(
                                    "flex flex-col gap-1 max-w-[82%] sm:max-w-[70%]",
                                    mine ? "items-end" : "items-start"
                                  )}
                                >
                                  {isCommunityActive && !mine && (
                                    <span className="text-[11px] font-bold text-zinc-400 px-1">
                                      {msg.senderName || "Usuario"}
                                    </span>
                                  )}

                                  <div
                                    onClick={() =>
                                      setActionTargetId((prev) => (prev === msg.id ? null : msg.id))
                                    }
                                    className={cn(
                                      "rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed cursor-pointer border transition-colors",
                                      mine
                                        ? "accent-bg accent-fg border-white/40 rounded-br-sm"
                                        : "bg-[#111114] text-white border-white/10 rounded-bl-sm hover:border-white/25"
                                    )}
                                  >
                                    {/* Quoted reply */}
                                    {msg.replyTo && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          jumpToMessage(msg.replyTo!.id);
                                        }}
                                        className={cn(
                                          "w-full mb-2 px-2.5 py-1.5 rounded-lg text-left border text-[11px] space-y-0.5 cursor-pointer",
                                          mine
                                            ? "bg-black/25 border-black/25 text-inherit"
                                            : "bg-black/55 border-white/15 text-zinc-300"
                                        )}
                                      >
                                        <p className="font-bold truncate">
                                          {msg.replyTo.senderName}
                                        </p>
                                        <p className="opacity-80 line-clamp-2 break-words">
                                          {msg.replyTo.text}
                                        </p>
                                      </button>
                                    )}

                                    {msg.kind === "share_content" && msg.sharedContent && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenShared(msg.sharedContent!.id, msg.sharedContent);
                                        }}
                                        className={cn(
                                          "w-full mb-2 flex items-center gap-3 p-2 rounded-xl text-left border transition-transform active:scale-[0.98] cursor-pointer",
                                          mine
                                            ? "bg-black text-white border-black/20"
                                            : "bg-black text-white border-white/12"
                                        )}
                                      >
                                        <img
                                          src={
                                            parseImageUrl(msg.sharedContent.posterUrl || "") ||
                                            (msg.sharedContent.type === "music"
                                              ? musicVinylCover
                                              : cinemaDefaultPoster)
                                          }
                                          alt={msg.sharedContent.title}
                                          referrerPolicy="no-referrer"
                                          className="w-11 h-14 rounded-lg object-cover shrink-0 bg-zinc-900"
                                        />
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <p className="text-[10px] text-zinc-400 flex items-center gap-1">
                                            {msg.sharedContent.type === "music" ? (
                                              <Music className="w-3 h-3" />
                                            ) : msg.sharedContent.type === "series" ? (
                                              <Tv className="w-3 h-3" />
                                            ) : (
                                              <Film className="w-3 h-3" />
                                            )}
                                            <span>{msg.sharedContent.category}</span>
                                          </p>
                                          <p className="text-xs font-bold text-white truncate">
                                            {msg.sharedContent.title}
                                          </p>
                                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-zinc-300">
                                            <Play className="w-3 h-3 fill-current" /> Reproducir
                                          </span>
                                        </div>
                                      </button>
                                    )}
                                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                                  </div>

                                  {/* Quick action bar: reactions, reply, edit, delete */}
                                  <AnimatePresence>
                                    {actionTargetId === msg.id && (
                                      <motion.div
                                        initial={{ opacity: 0, scale: 0.92, y: 4 }}
                                        animate={{ opacity: 1, scale: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.92 }}
                                        className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#141418] border border-white/15 shadow-xl"
                                      >
                                        {QUICK_REACTIONS.map((emoji) => (
                                          <button
                                            key={emoji}
                                            type="button"
                                            onClick={() => handleReact(msg, emoji)}
                                            className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-sm cursor-pointer"
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                        <span className="w-px h-4 bg-white/15 mx-0.5" />
                                        <button
                                          type="button"
                                          onClick={() => startReply(msg)}
                                          className="w-7 h-7 rounded-full hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                                          title="Responder citando"
                                          aria-label="Responder citando"
                                        >
                                          <Reply className="w-3.5 h-3.5" />
                                        </button>
                                        {mine && (
                                          <button
                                            type="button"
                                            onClick={() => startEdit(msg)}
                                            className="w-7 h-7 rounded-full hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                                            title="Editar mensaje"
                                            aria-label="Editar mensaje"
                                          >
                                            <Pencil className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                        {mine && (
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteMsg(msg)}
                                            className="w-7 h-7 rounded-full hover:bg-red-950 text-zinc-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                                            title="Borrar mensaje"
                                            aria-label="Borrar mensaje"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </motion.div>
                                    )}
                                  </AnimatePresence>

                                  <div className="flex items-center flex-wrap gap-1.5 px-1 text-[10px] text-zinc-500">
                                    {Object.entries(reactionCounts).map(([emoji, count]) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => handleReact(msg, emoji)}
                                        className="px-1.5 py-0.5 rounded-full bg-[#111114] border border-white/12 text-[11px] text-zinc-200 hover:border-white/30 tabular-nums cursor-pointer"
                                      >
                                        {emoji} {count > 1 ? count : ""}
                                      </button>
                                    ))}
                                    <span>{formatShortTimestamp(msg.createdAt)}</span>
                                    {msg.editedAt && <span className="italic">Editado</span>}
                                  </div>
                                </div>
                              </motion.div>
                            );
                          })
                        )}
                        <div ref={messagesEndRef} />
                      </div>

                      {/* Jump to bottom button */}
                      <AnimatePresence>
                        {showScrollBottom && (
                          <motion.button
                            type="button"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 8 }}
                            onClick={scrollToBottom}
                            className="absolute right-4 bottom-24 z-10 w-10 h-10 rounded-full accent-bg accent-fg shadow-xl flex items-center justify-center cursor-pointer"
                            aria-label="Ir al último mensaje"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </motion.button>
                        )}
                      </AnimatePresence>

                      {/* Emoji Picker Drawer */}
                      <AnimatePresence>
                        {showEmojiPicker && (
                          <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 10 }}
                            className="border-t border-white/10 bg-[#0d0d10] p-2.5 shrink-0"
                          >
                            <div className="grid grid-cols-10 gap-1 max-w-md">
                              {COMPOSER_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => handleInsertEmoji(em)}
                                  className="h-9 rounded-lg hover:bg-white/12 flex items-center justify-center text-lg cursor-pointer transition-transform active:scale-90"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Share Content Picker Drawer */}
                      <AnimatePresence>
                        {showSharePicker && (
                          <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 12 }}
                            className="border-t border-white/10 bg-[#0d0d10] p-3 space-y-2.5 max-h-60 overflow-y-auto custom-scrollbar shrink-0"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={shareQuery}
                                onChange={(e) => setShareQuery(e.target.value)}
                                placeholder="Buscar película, serie o canción para enviar..."
                                className="flex-1 h-9 px-3 rounded-xl bg-black border border-white/15 text-xs text-white outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowSharePicker(false)}
                                className="w-9 h-9 rounded-xl bg-white/6 flex items-center justify-center text-zinc-300 cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {shareableCatalog.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => handleShareCatalogItem(item)}
                                  className="flex items-center gap-2.5 p-2 rounded-xl bg-black hover:bg-white/10 border border-white/10 text-left cursor-pointer"
                                >
                                  <img
                                    src={
                                      parseImageUrl(item.posterUrl) ||
                                      (item.type === "music" ? musicVinylCover : cinemaDefaultPoster)
                                    }
                                    alt={item.title}
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-12 rounded-lg object-cover shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-white truncate">
                                      {item.title}
                                    </p>
                                    <p className="text-[10px] text-zinc-400 truncate">
                                      {item.category}
                                    </p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Active Reply / Edit Banner */}
                      <AnimatePresence>
                        {(replyTarget || editingMsg) && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="border-t border-white/10 bg-[#121216] px-3.5 py-2 flex items-center justify-between gap-3 shrink-0 overflow-hidden"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {editingMsg ? (
                                <Pencil className="w-3.5 h-3.5 accent-solid-text shrink-0" />
                              ) : (
                                <Reply className="w-3.5 h-3.5 accent-solid-text shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="text-[11px] font-bold text-white truncate">
                                  {editingMsg
                                    ? "Editando tu mensaje"
                                    : `Respondiendo a ${replyTarget?.senderName}`}
                                </p>
                                <p className="text-[11px] text-zinc-400 truncate">
                                  {editingMsg ? editingMsg.text : replyTarget?.text}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={cancelEditOrReply}
                              className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/16 text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
                              aria-label="Cancelar"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Composer */}
                      <form
                        onSubmit={handleSend}
                        className="relative p-2.5 sm:p-3 border-t border-white/10 bg-[#0a0a0c] flex items-center gap-1.5 sm:gap-2 pb-[calc(0.65rem+env(safe-area-inset-bottom))] sm:pb-3 shrink-0"
                      >
                        <TypingSparksOverlay sparks={typingFx.sparks} />
                        <button
                          type="button"
                          onClick={() => {
                            setShowEmojiPicker((prev) => !prev);
                            setShowSharePicker(false);
                          }}
                          title="Insertar emoji"
                          aria-label="Insertar emoji"
                          className={cn(
                            "w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors",
                            showEmojiPicker
                              ? "accent-bg accent-fg border-white"
                              : "bg-white/6 hover:bg-white/12 text-zinc-300 border-white/12"
                          )}
                        >
                          <Smile className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSharePicker((prev) => !prev);
                            setShowEmojiPicker(false);
                          }}
                          title="Compartir título del catálogo"
                          aria-label="Compartir título"
                          className={cn(
                            "w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors",
                            showSharePicker
                              ? "accent-bg accent-fg border-white"
                              : "bg-white/6 hover:bg-white/12 text-zinc-300 border-white/12"
                          )}
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <input
                          ref={composerInputRef}
                          type="text"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={typingFx.onKeyDown}
                          placeholder={
                            !isCommunityActive && activeFriendship?.blockedBy
                              ? "Conversación bloqueada"
                              : editingMsg
                              ? "Actualiza tu mensaje..."
                              : isCommunityActive
                              ? "Escribe en la Sala General..."
                              : "Escribe un mensaje..."
                          }
                          disabled={!isCommunityActive && Boolean(activeFriendship?.blockedBy)}
                          style={
                            typingFx.isTyping
                              ? {
                                  borderColor: typingFx.accentColor,
                                  boxShadow: `0 0 18px ${typingFx.accentColor}55`,
                                }
                              : undefined
                          }
                          className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/50 text-sm text-white placeholder:text-zinc-500 outline-none disabled:opacity-40 transition-all duration-150"
                        />
                        <KeyboardSoundToggle
                          enabled={typingFx.soundEnabled}
                          onToggle={typingFx.toggleKeyboardSound}
                          className="hidden sm:flex w-11 h-11"
                        />
                        <button
                          type="submit"
                          disabled={
                            sending ||
                            !draft.trim() ||
                            (!isCommunityActive && Boolean(activeFriendship?.blockedBy))
                          }
                          className="w-11 h-11 rounded-xl accent-btn disabled:opacity-35 flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95"
                          aria-label={editingMsg ? "Guardar edición" : "Enviar mensaje"}
                        >
                          {sending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : editingMsg ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
