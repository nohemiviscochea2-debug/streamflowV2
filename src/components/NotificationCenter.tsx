import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Bell,
  BellRing,
  CheckCheck,
  Play,
  Music,
  Shield,
  X,
  ChevronRight,
  Trash2,
  Megaphone,
  MessageSquare,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ContentItem, NotificationPrefs } from "@/src/types";
import * as notificationsLib from "@/src/lib/notifications";
import {
  AppNotification,
  BrowserPermissionState,
  getBrowserNotificationPermission,
  getReadNotificationIds,
  getDismissedNotificationIds,
  markNotificationAsRead,
  dismissNotification,
  markAllNotificationsAsRead,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  dismissNotificationPrompt,
  isPromptDismissed,
  formatRelativeTime,
  getNotificationPrefs,
  setNotificationPrefs,
  subscribeToLiveToasts,
  LiveToastEvent,
} from "@/src/lib/notifications";
import { isNativePlatform } from "@/src/lib/apiConfig";
import { cn } from "@/src/lib/utils";

interface NotificationCenterProps {
  notifications: AppNotification[];
  onOpenContent: (item: ContentItem) => void;
  onOpenAccountNotifications: () => void;
  onOpenChatWith?: (friendUid?: string) => void;
}

type NotifFilter = "all" | "release" | "music" | "announcement" | "account";

export default function NotificationCenter({
  notifications,
  onOpenContent,
  onOpenAccountNotifications,
  onOpenChatWith,
}: NotificationCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<NotifFilter>("all");
  const [readIds, setReadIds] = useState<string[]>(() => getReadNotificationIds());
  const [dismissedIds, setDismissedIds] = useState<string[]>(() =>
    getDismissedNotificationIds()
  );
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => getNotificationPrefs());
  const [browserPerm, setBrowserPerm] = useState<BrowserPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [showFloatingPrompt, setShowFloatingPrompt] = useState(false);
  const [liveToast, setLiveToast] = useState<LiveToastEvent | null>(null);
  const [testSent, setTestSent] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncState = () => {
      setReadIds(getReadNotificationIds());
      setDismissedIds(getDismissedNotificationIds());
      setPrefs(getNotificationPrefs());
      setBrowserPerm(getBrowserNotificationPermission());
    };
    window.addEventListener("auracine_notifications_change", syncState);
    return () => window.removeEventListener("auracine_notifications_change", syncState);
  }, []);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeToLiveToasts((msg) => {
      if (
        typeof document !== "undefined" &&
        document.documentElement.dataset.watchingVideo === "true"
      ) {
        return;
      }
      setLiveToast(msg);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setLiveToast(null), 6500);
    });
    return () => {
      unsub();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkAndPrompt = async () => {
      const perm =
        isNativePlatform() && typeof notificationsLib.syncNativeNotificationPermission === "function"
          ? await notificationsLib.syncNativeNotificationPermission()
          : getBrowserNotificationPermission();
      if (cancelled) return;
      setBrowserPerm(perm);
      if (perm !== "default") return;
      if (!isPromptDismissed()) {
        setShowFloatingPrompt(true);
      }
    };
    const timer = setTimeout(() => {
      void checkAndPrompt();
    }, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const visibleNotifications = useMemo(() => {
    return notifications
      .filter((n) => !dismissedIds.includes(n.id))
      .filter((n) => {
        if (filter === "all") return true;
        return n.kind === filter;
      });
  }, [notifications, dismissedIds, filter]);

  const unreadCount = useMemo(
    () =>
      notifications.filter(
        (n) => !dismissedIds.includes(n.id) && !readIds.includes(n.id)
      ).length,
    [notifications, dismissedIds, readIds]
  );

  const handleRequestPermission = async () => {
    const next = await requestBrowserNotificationPermission();
    setBrowserPerm(next);
    setShowFloatingPrompt(false);
  };

  const handleTestNotification = async () => {
    if (browserPerm !== "granted") {
      const next = await requestBrowserNotificationPermission();
      setBrowserPerm(next);
      setShowFloatingPrompt(false);
      if (next !== "granted") return;
    }
    const ok = sendBrowserNotification(
      "StreamFlow · Prueba",
      "Las notificaciones instantáneas están funcionando correctamente.",
      `auracine-test-notif-${Date.now()}`
    );
    if (ok) {
      setTestSent(true);
      window.setTimeout(() => setTestSent(false), 2600);
    }
  };

  const togglePref = (key: keyof NotificationPrefs) => {
    const next = { ...prefs, [key]: !(prefs[key] ?? true) };
    setPrefs(next);
    setNotificationPrefs(next);
  };

  return (
    <>
      <div className="relative" ref={popoverRef}>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Notificaciones"
          title="Notificaciones"
          className={cn(
            "relative flex items-center justify-center w-9 h-9 sm:w-9 sm:h-9 rounded-xl border transition-colors cursor-pointer",
            isOpen
              ? "accent-bg accent-fg border-white"
              : "bg-[#0d0d10] hover:bg-zinc-900 text-zinc-200 border-white/12"
          )}
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full accent-bg accent-fg text-[10px] font-mono tabular-nums font-black flex items-center justify-center border border-black">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>

        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 z-[65] sm:w-96 bg-[#0a0a0c] border border-white/14 rounded-2xl shadow-[0_24px_70px_rgba(0,0,0,0.95)] overflow-hidden"
            >
              <div className="px-4 py-3 bg-black border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-white" />
                  <h3 className="text-sm font-bold text-white">Notificaciones</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTestNotification()}
                    className={cn(
                      "text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors px-2 py-0.5 rounded-lg border",
                      testSent
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/12 bg-white/5 hover:bg-white/10 text-zinc-200 hover:text-white"
                    )}
                    title="Enviar notificación de prueba"
                  >
                    <BellRing className="w-3 h-3" />
                    <span>{testSent ? "Enviada" : "Probar"}</span>
                  </button>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        markAllNotificationsAsRead(notifications.map((n) => n.id));
                        setReadIds(getReadNotificationIds());
                      }}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Marcar leídas</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="sm:hidden p-1 text-zinc-400 hover:text-white cursor-pointer"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="px-3 py-2 border-b border-white/8 flex items-center gap-1 overflow-x-auto no-scrollbar bg-black/60">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "release", label: "Estrenos" },
                    { id: "music", label: "Música" },
                    { id: "announcement", label: "Avisos" },
                    { id: "account", label: "Cuenta" },
                  ] as Array<{ id: NotifFilter; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilter(t.id)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer",
                      filter === t.id
                        ? "accent-bg accent-fg"
                        : "text-zinc-400 hover:text-white hover:bg-white/6"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {browserPerm === "default" && (
                <div className="p-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      Activa alertas de estrenos
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Recibe avisos reales en este dispositivo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestPermission}
                    className="accent-btn text-xs font-bold px-3 py-1.5 rounded-lg shrink-0 cursor-pointer"
                  >
                    Permitir
                  </button>
                </div>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-white/6 custom-scrollbar">
                {visibleNotifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    No hay notificaciones en esta categoría.
                  </div>
                ) : (
                  visibleNotifications.slice(0, 14).map((notif) => {
                    const isRead = readIds.includes(notif.id);
                    return (
                      <div
                        key={notif.id}
                        className={cn(
                          "group flex items-start gap-2 p-3 transition-colors",
                          isRead ? "opacity-65 hover:bg-white/4" : "bg-white/[0.03] hover:bg-white/[0.06]"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            markNotificationAsRead(notif.id);
                            setReadIds(getReadNotificationIds());
                            setIsOpen(false);
                            if (notif.contentItem) {
                              onOpenContent(notif.contentItem);
                            } else if (notif.kind === "chat") {
                              onOpenChatWith?.();
                            } else {
                              onOpenAccountNotifications();
                            }
                          }}
                          className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-white/8 border border-white/12 text-white flex items-center justify-center shrink-0 mt-0.5">
                            {notif.kind === "music" ? (
                              <Music className="w-3.5 h-3.5" />
                            ) : notif.kind === "announcement" ? (
                              <Megaphone className="w-3.5 h-3.5" />
                            ) : notif.kind === "chat" ? (
                              <MessageSquare className="w-3.5 h-3.5" />
                            ) : notif.kind === "account" ? (
                              <Shield className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-white line-clamp-1">
                                {notif.title}
                              </p>
                              {notif.timestamp ? (
                                <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">
                                  {formatRelativeTime(notif.timestamp)}
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                              {notif.body}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            dismissNotification(notif.id);
                            setDismissedIds(getDismissedNotificationIds());
                          }}
                          title="Descartar"
                          aria-label="Descartar notificación"
                          className="p-1.5 rounded-lg text-zinc-600 hover:text-white hover:bg-white/10 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick Category Prefs */}
              <div className="px-3.5 py-2.5 bg-black/60 border-t border-white/8 flex items-center justify-between gap-2 text-[10px] overflow-x-auto no-scrollbar">
                <span className="text-zinc-500 font-semibold shrink-0">Alertas:</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(
                    [
                      { key: "releases", label: "Estrenos" },
                      { key: "music", label: "Música" },
                      { key: "announcements", label: "Avisos" },
                      { key: "chat", label: "Chat" },
                    ] as Array<{ key: keyof NotificationPrefs; label: string }>
                  ).map((item) => {
                    const active = prefs[item.key] ?? true;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => togglePref(item.key)}
                        className={cn(
                          "px-2 py-1 rounded-md font-bold border transition-colors cursor-pointer whitespace-nowrap",
                          active
                            ? "accent-bg accent-fg border-white"
                            : "bg-transparent border-white/12 text-zinc-500 hover:text-zinc-300"
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-2 bg-black border-t border-white/8">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenAccountNotifications();
                  }}
                  className="w-full py-2 px-3 rounded-xl hover:bg-white/6 text-xs font-bold text-zinc-300 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>Configurar en Cuenta</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Live In-App Release/Chat Toast (positioned safely above mobile bottom nav) */}
      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="notif-floating-prompt fixed bottom-20 lg:bottom-5 left-3 right-3 sm:right-auto sm:left-5 z-[9985] sm:max-w-sm bg-[#0a0a0c]/95 border border-white/25 rounded-2xl p-3.5 shadow-2xl backdrop-blur-xl flex items-center gap-3"
          >
            <div className="w-9 h-9 rounded-xl accent-bg accent-fg flex items-center justify-center shrink-0">
              {liveToast.kind === "music" ? (
                <Music className="w-4 h-4" />
              ) : liveToast.kind === "chat" ? (
                <MessageSquare className="w-4 h-4" />
              ) : liveToast.kind === "announcement" ? (
                <Megaphone className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{liveToast.title}</p>
              <p className="text-[11px] text-zinc-400 truncate">{liveToast.body}</p>
            </div>
            {(liveToast.contentItem || liveToast.kind === "chat") && (
              <button
                type="button"
                onClick={() => {
                  const toast = liveToast;
                  setLiveToast(null);
                  if (toast.contentItem) onOpenContent(toast.contentItem);
                  else if (toast.kind === "chat") onOpenChatWith?.(toast.chatFriendUid);
                }}
                className="px-3 py-1.5 rounded-lg accent-btn text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Abrir
              </button>
            )}
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-zinc-500 hover:text-white p-1 cursor-pointer shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-blocking Floating Permission Prompt */}
      <AnimatePresence>
        {showFloatingPrompt && browserPerm === "default" && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="notif-floating-prompt fixed bottom-20 lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[9980] sm:max-w-sm bg-[#0a0a0c]/95 border border-white/18 rounded-2xl p-4 shadow-2xl backdrop-blur-xl space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-white">
                    ¿Permitir notificaciones de StreamFlow?
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Te avisaremos al instante de estrenos, música nueva, avisos y mensajes de amigos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissNotificationPrompt();
                  setShowFloatingPrompt(false);
                }}
                aria-label="Cerrar aviso"
                className="text-zinc-500 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  dismissNotificationPrompt();
                  setShowFloatingPrompt(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                Ahora no
              </button>
              <button
                type="button"
                onClick={handleRequestPermission}
                className="px-4 py-1.5 rounded-lg accent-btn text-xs font-bold cursor-pointer transition-colors"
              >
                Permitir notificaciones
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
