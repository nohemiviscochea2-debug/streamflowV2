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
}

type NotifFilter = "all" | "release" | "music" | "account";

export default function NotificationCenter({
  notifications,
  onOpenContent,
  onOpenAccountNotifications,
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

  // Subscribe to live in-app release toasts
  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeToLiveToasts((msg) => {
      setLiveToast(msg);
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setLiveToast(null), 6500);
    });
    return () => {
      unsub();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  // Offer notification permission on Web, Phone, Tablet & Android TV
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
    }, 1000);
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

  const togglePref = (key: keyof NotificationPrefs) => {
    const next = { ...prefs, [key]: !prefs[key] };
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
            "relative flex items-center justify-center w-9 h-9 rounded-xl border transition-colors cursor-pointer",
            isOpen
              ? "bg-white text-black border-white"
              : "bg-[#0d0d10] hover:bg-zinc-900 text-zinc-200 border-white/12"
          )}
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-purple-600 text-white text-[10px] font-mono tabular-nums font-bold flex items-center justify-center border border-black">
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
              className="absolute right-0 mt-2 z-50 w-80 sm:w-96 bg-[#0a0a0c] border border-white/12 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 bg-black border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-purple-400" />
                  <h3 className="text-sm font-bold text-white">Notificaciones</h3>
                </div>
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
              </div>

              {/* Category Filter Tabs */}
              <div className="px-3 py-2 border-b border-white/8 flex items-center gap-1 bg-black/50">
                {(
                  [
                    { id: "all", label: "Todas" },
                    { id: "release", label: "Estrenos" },
                    { id: "music", label: "Música" },
                    { id: "account", label: "Cuenta" },
                  ] as Array<{ id: NotifFilter; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFilter(t.id)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer",
                      filter === t.id
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white hover:bg-white/6"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {browserPerm === "default" && (
                <div className="p-3 bg-purple-950/25 border-b border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white">
                      Activa alertas de estrenos
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Recibe avisos en tu dispositivo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestPermission}
                    className="bg-white hover:bg-zinc-200 text-black text-xs font-bold px-3 py-1.5 rounded-lg shrink-0 cursor-pointer"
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
                  visibleNotifications.slice(0, 10).map((notif) => {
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
                            } else {
                              onOpenAccountNotifications();
                            }
                          }}
                          className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-lg bg-white/6 border border-white/10 text-purple-300 flex items-center justify-center shrink-0 mt-0.5">
                            {notif.kind === "music" ? (
                              <Music className="w-3.5 h-3.5" />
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
                          className="p-1.5 rounded-lg text-zinc-600 hover:text-zinc-200 hover:bg-white/10 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quick Category Prefs */}
              <div className="px-3.5 py-2.5 bg-black/60 border-t border-white/8 flex items-center justify-between gap-2 text-[10px]">
                <span className="text-zinc-500 font-semibold">Alertas:</span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: "releases", label: "Estrenos" },
                      { key: "music", label: "Música" },
                      { key: "account", label: "Cuenta" },
                    ] as Array<{ key: keyof NotificationPrefs; label: string }>
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => togglePref(item.key)}
                      className={cn(
                        "px-2 py-0.5 rounded-md font-bold border transition-colors cursor-pointer",
                        prefs[item.key]
                          ? "bg-purple-600/20 border-purple-500/45 text-purple-200"
                          : "bg-transparent border-white/10 text-zinc-500 hover:text-zinc-300"
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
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

      {/* Live In-App Release Toast */}
      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-5 left-5 z-[9985] max-w-sm w-[calc(100vw-2.5rem)] bg-[#0a0a0c]/95 border border-purple-500/45 rounded-2xl p-3.5 shadow-2xl backdrop-blur-xl flex items-center gap-3"
          >
            <div className="w-9 h-9 rounded-xl bg-purple-600/25 border border-purple-400/40 flex items-center justify-center text-purple-300 shrink-0">
              {liveToast.kind === "music" ? (
                <Music className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{liveToast.title}</p>
              <p className="text-[11px] text-zinc-400 truncate">{liveToast.body}</p>
            </div>
            {liveToast.contentItem && (
              <button
                type="button"
                onClick={() => {
                  const item = liveToast.contentItem!;
                  setLiveToast(null);
                  onOpenContent(item);
                }}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Ver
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

      {/* Non-blocking Floating Permission Request Toast */}
      <AnimatePresence>
        {showFloatingPrompt && browserPerm === "default" && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-5 right-5 z-[9980] max-w-sm w-[calc(100vw-2.5rem)] bg-[#0a0a0c]/95 border border-white/15 rounded-2xl p-4 shadow-2xl backdrop-blur-xl space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/8 border border-white/15 flex items-center justify-center text-purple-300 shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-white">
                    ¿Permitir notificaciones de StreamFlow?
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Entérate al instante cuando se publiquen nuevas películas, series y canciones MP3.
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
                className="px-4 py-1.5 rounded-lg bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer transition-colors"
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
