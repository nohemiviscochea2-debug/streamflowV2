import { auth } from "@/src/lib/firebase";
import { loadUserProfileFromCloud, patchUserProfileInCloud } from "@/src/lib/userProfileSync";
import { isNativePlatform } from "@/src/lib/apiConfig";
import { isAdultContentItem } from "@/src/lib/adultAccess";
import { ContentItem, NotificationPrefs } from "@/src/types";
import { LocalNotifications } from "@capacitor/local-notifications";

export type BrowserPermissionState = NotificationPermission | "unsupported";

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  kind: "release" | "music" | "account" | "chat" | "announcement";
  timestamp: number;
  contentItem?: ContentItem;
  contentId?: string;
}

export interface LiveToastEvent {
  id: string;
  title: string;
  body: string;
  kind: "release" | "music" | "account" | "chat" | "announcement";
  contentItem?: ContentItem;
  chatFriendUid?: string;
}

const NOTIF_ENABLED_KEY = "auracine_notifications_enabled";
const NOTIF_PREFS_KEY = "auracine_notification_prefs_v1";
const READ_IDS_KEY = "auracine_read_notification_ids";
const DISMISSED_IDS_KEY = "auracine_dismissed_notification_ids";
const PROMPT_DISMISSED_KEY = "auracine_notif_prompt_dismissed";
const NOTIF_EVENT = "auracine_notifications_change";
const LIVE_TOAST_EVENT = "auracine_live_toast";
const ANDROID_CHANNEL_ID = "auracine_releases";

const DEFAULT_PREFS: NotificationPrefs = {
  releases: true,
  music: true,
  account: true,
  chat: true,
  announcements: true,
};

let nativePermissionCache: BrowserPermissionState = "default";
let channelInitialized = false;

function mapNativePermission(display: string | undefined): BrowserPermissionState {
  if (display === "granted") return "granted";
  if (display === "denied") return "denied";
  return "default";
}

async function ensureAndroidNotificationChannel(): Promise<void> {
  if (!isNativePlatform() || channelInitialized) return;
  try {
    await LocalNotifications.createChannel({
      id: ANDROID_CHANNEL_ID,
      name: "Estrenos StreamFlow · AuraCine",
      description: "Avisos de nuevas películas, series, anime y música MP3 en StreamFlow",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    channelInitialized = true;
  } catch {
    // Some Android TV builds omit channels or restrict custom vibration; ignore safely
  }
}

export async function syncNativeNotificationPermission(): Promise<BrowserPermissionState> {
  if (!isNativePlatform()) {
    return getBrowserNotificationPermission();
  }
  try {
    await ensureAndroidNotificationChannel();
    const status = await LocalNotifications.checkPermissions();
    nativePermissionCache = mapNativePermission(status.display);
    emitNotificationChange();
    return nativePermissionCache;
  } catch {
    return nativePermissionCache;
  }
}

let nativeSyncRequested = false;

export function getBrowserNotificationPermission(): BrowserPermissionState {
  if (typeof window === "undefined") return "unsupported";
  if (isNativePlatform()) {
    if (!nativeSyncRequested) {
      nativeSyncRequested = true;
      void syncNativeNotificationPermission();
    }
    return nativePermissionCache;
  }
  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export function isPromptDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function dismissNotificationPrompt(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, "true");
  } catch {
    // ignore
  }
}

export function getNotificationsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(NOTIF_ENABLED_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function getNotificationPrefs(): NotificationPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const uid = auth.currentUser?.uid;
    const raw = localStorage.getItem(uid ? `${NOTIF_PREFS_KEY}_${uid}` : NOTIF_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      releases: typeof parsed?.releases === "boolean" ? parsed.releases : true,
      music: typeof parsed?.music === "boolean" ? parsed.music : true,
      account: typeof parsed?.account === "boolean" ? parsed.account : true,
      chat: typeof parsed?.chat === "boolean" ? parsed.chat : true,
      announcements: typeof parsed?.announcements === "boolean" ? parsed.announcements : true,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setNotificationPrefs(next: NotificationPrefs): void {
  if (typeof window === "undefined") return;
  try {
    const uid = auth.currentUser?.uid;
    localStorage.setItem(uid ? `${NOTIF_PREFS_KEY}_${uid}` : NOTIF_PREFS_KEY, JSON.stringify(next));
    emitNotificationChange();
    if (auth.currentUser) {
      void patchUserProfileInCloud({ notificationPrefs: next });
    }
  } catch {
    // ignore
  }
}

export function getReadNotificationIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const uid = auth.currentUser?.uid;
    const raw = localStorage.getItem(uid ? `${READ_IDS_KEY}_${uid}` : READ_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getDismissedNotificationIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const uid = auth.currentUser?.uid;
    const raw = localStorage.getItem(uid ? `${DISMISSED_IDS_KEY}_${uid}` : DISMISSED_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function emitNotificationChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(NOTIF_EVENT));
}

export function emitLiveReleaseToast(toast: LiveToastEvent): void {
  if (typeof window === "undefined" || !getNotificationsEnabled()) return;
  const prefs = getNotificationPrefs();
  if (toast.kind === "music" && !prefs.music) return;
  if (toast.kind === "release" && !prefs.releases) return;
  if (toast.kind === "account" && !prefs.account) return;
  if (toast.kind === "chat" && prefs.chat === false) return;
  if (toast.kind === "announcement" && prefs.announcements === false) return;
  window.dispatchEvent(new CustomEvent(LIVE_TOAST_EVENT, { detail: toast }));
}

export function subscribeToLiveToasts(cb: (toast: LiveToastEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<LiveToastEvent>;
    if (custom.detail) cb(custom.detail);
  };
  window.addEventListener(LIVE_TOAST_EVENT, handler);
  return () => window.removeEventListener(LIVE_TOAST_EVENT, handler);
}

async function syncNotificationPrefsToCloud(
  enabled?: boolean,
  readIds?: string[],
  dismissedIds?: string[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const patch: {
    notificationsEnabled?: boolean;
    readNotificationIds?: string[];
    dismissedNotificationIds?: string[];
  } = {};
  if (typeof enabled === "boolean") patch.notificationsEnabled = enabled;
  if (Array.isArray(readIds)) patch.readNotificationIds = readIds.slice(0, 100);
  if (Array.isArray(dismissedIds)) patch.dismissedNotificationIds = dismissedIds.slice(0, 100);
  await patchUserProfileInCloud(patch);
}

export async function loadNotificationPrefsFromCloud(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const data = await loadUserProfileFromCloud();
    if (data) {
      if (typeof data.notificationsEnabled === "boolean") {
        localStorage.setItem(NOTIF_ENABLED_KEY, String(data.notificationsEnabled));
      }
      if (data.notificationPrefs && typeof data.notificationPrefs === "object") {
        const merged: NotificationPrefs = {
          releases: data.notificationPrefs.releases ?? true,
          music: data.notificationPrefs.music ?? true,
          account: data.notificationPrefs.account ?? true,
          chat: data.notificationPrefs.chat ?? true,
          announcements: data.notificationPrefs.announcements ?? true,
        };
        localStorage.setItem(`${NOTIF_PREFS_KEY}_${user.uid}`, JSON.stringify(merged));
      }
      if (Array.isArray(data.readNotificationIds)) {
        const clean = data.readNotificationIds.filter((id): id is string => typeof id === "string");
        localStorage.setItem(`${READ_IDS_KEY}_${user.uid}`, JSON.stringify(clean.slice(0, 100)));
      }
      if (Array.isArray(data.dismissedNotificationIds)) {
        const clean = data.dismissedNotificationIds.filter((id): id is string => typeof id === "string");
        localStorage.setItem(`${DISMISSED_IDS_KEY}_${user.uid}`, JSON.stringify(clean.slice(0, 100)));
      }
      if (typeof data.dataSaverEnabled === "boolean") {
        localStorage.setItem("auracine_data_saver", String(data.dataSaverEnabled));
        window.dispatchEvent(new CustomEvent("auracine_data_saver_change", { detail: data.dataSaverEnabled }));
      }
      emitNotificationChange();
    }
  } catch {
    // Graceful fallback
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(NOTIF_ENABLED_KEY, String(enabled));
    emitNotificationChange();
    void syncNotificationPrefsToCloud(enabled);
  } catch {
    // ignore
  }
}

export function markNotificationAsRead(id: string): void {
  if (!id || typeof window === "undefined") return;
  const uid = auth.currentUser?.uid;
  const key = uid ? `${READ_IDS_KEY}_${uid}` : READ_IDS_KEY;
  const current = getReadNotificationIds();
  if (!current.includes(id)) {
    const next = [id, ...current].slice(0, 100);
    localStorage.setItem(key, JSON.stringify(next));
    emitNotificationChange();
    void syncNotificationPrefsToCloud(undefined, next);
  }
}

export function dismissNotification(id: string): void {
  if (!id || typeof window === "undefined") return;
  const uid = auth.currentUser?.uid;
  const key = uid ? `${DISMISSED_IDS_KEY}_${uid}` : DISMISSED_IDS_KEY;
  const current = getDismissedNotificationIds();
  if (!current.includes(id)) {
    const next = [id, ...current].slice(0, 100);
    localStorage.setItem(key, JSON.stringify(next));
    emitNotificationChange();
    void syncNotificationPrefsToCloud(undefined, undefined, next);
  }
}

export function markAllNotificationsAsRead(ids: string[]): void {
  if (typeof window === "undefined") return;
  const uid = auth.currentUser?.uid;
  const key = uid ? `${READ_IDS_KEY}_${uid}` : READ_IDS_KEY;
  const current = getReadNotificationIds();
  const next = Array.from(new Set([...ids, ...current])).slice(0, 100);
  localStorage.setItem(key, JSON.stringify(next));
  emitNotificationChange();
  void syncNotificationPrefsToCloud(undefined, next);
}

export function subscribeToNotificationsState(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener(NOTIF_EVENT, handler);
  return () => window.removeEventListener(NOTIF_EVENT, handler);
}

function stableNotificationId(tag?: string): number {
  if (!tag) return Math.floor((Date.now() % 2000000000) + 1);
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 2000000000) + 1;
}

export function sendBrowserNotification(
  title: string,
  body: string,
  tag?: string,
  extra?: { contentId?: string; chatFriendUid?: string }
): boolean {
  if (typeof window === "undefined" || !getNotificationsEnabled()) {
    return false;
  }

  if (isNativePlatform()) {
    if (nativePermissionCache !== "granted") {
      return false;
    }
    void (async () => {
      try {
        await ensureAndroidNotificationChannel();
        await LocalNotifications.schedule({
          notifications: [
            {
              id: stableNotificationId(tag),
              title,
              body,
              channelId: ANDROID_CHANNEL_ID,
              extra: extra || undefined,
              schedule: { at: new Date(Date.now() + 200) },
            },
          ],
        });
      } catch (err) {
        console.warn("Native Android notification failed:", err);
      }
    })();
    return true;
  }

  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return false;
  }
  const notifTag = tag || `auracine-${Date.now()}`;
  const fallbackShow = () => {
    try {
      const n = new Notification(title, {
        body,
        icon: "/pwa-192x192.png",
        badge: "/pwa-192x192.png",
        tag: notifTag,
        silent: false,
        data: extra,
      });
      n.onclick = () => {
        try {
          window.focus();
          n.close();
        } catch {
          // ignore
        }
      };
    } catch (err) {
      console.warn("Could not display browser notification:", err);
    }
  };

  if ("serviceWorker" in navigator) {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        const activeReg = reg?.active ? reg : null;
        if (activeReg) {
          return activeReg.showNotification(title, {
            body,
            icon: "/pwa-192x192.png",
            badge: "/pwa-192x192.png",
            tag: notifTag,
            renotify: true,
            requireInteraction: false,
            silent: false,
            data: extra,
          } as NotificationOptions);
        }
        return navigator.serviceWorker.ready
          .then((readyReg) =>
            readyReg.showNotification(title, {
              body,
              icon: "/pwa-192x192.png",
              badge: "/pwa-192x192.png",
              tag: notifTag,
              renotify: true,
              requireInteraction: false,
              silent: false,
              data: extra,
            } as NotificationOptions)
          )
          .catch(() => {
            fallbackShow();
          });
      })
      .catch(() => {
        fallbackShow();
      });
    return true;
  }

  fallbackShow();
  return true;
}

export function registerNativeNotificationTapHandler(
  onAction: (extra: { contentId?: string; chatFriendUid?: string }) => void
): () => void {
  if (!isNativePlatform()) return () => {};
  let removeFn: (() => void) | null = null;
  void LocalNotifications.addListener("localNotificationActionPerformed", (ev) => {
    const extra = ev?.notification?.extra as
      | { contentId?: string; chatFriendUid?: string }
      | undefined;
    if (extra) onAction(extra);
  }).then((handle) => {
    removeFn = () => {
      void handle.remove();
    };
  }).catch(() => {});

  return () => {
    if (removeFn) removeFn();
  };
}

export async function requestBrowserNotificationPermission(): Promise<BrowserPermissionState> {
  if (typeof window === "undefined") return "unsupported";

  if (isNativePlatform()) {
    try {
      await ensureAndroidNotificationChannel();
      const status = await LocalNotifications.requestPermissions();
      const mapped = mapNativePermission(status.display);
      nativePermissionCache = mapped;
      dismissNotificationPrompt();
      if (mapped === "granted") {
        setNotificationsEnabled(true);
        sendBrowserNotification(
          "StreamFlow · Notificaciones activadas",
          "Recibirás avisos reales en este dispositivo cuando se estrenen películas, series o música MP3.",
          "auracine-welcome-notif"
        );
      }
      emitNotificationChange();
      return mapped;
    } catch (err) {
      console.warn("Failed to request native Android notification permission:", err);
      return nativePermissionCache;
    }
  }

  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  try {
    const permission = await Notification.requestPermission();
    dismissNotificationPrompt();
    if (permission === "granted") {
      setNotificationsEnabled(true);
      sendBrowserNotification(
        "StreamFlow · Notificaciones activadas",
        "Te avisaremos cuando se publiquen nuevas películas, series o música MP3.",
        "auracine-welcome-notif"
      );
    }
    emitNotificationChange();
    return permission;
  } catch (err) {
    console.warn("Failed to request Notification permission:", err);
    return getBrowserNotificationPermission();
  }
}

export function formatRelativeTime(timestampMs: number): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return "Reciente";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return "Ahora";
  if (diffSec < 3600) return `Hace ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Hace ${Math.floor(diffSec / 3600)} h`;
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return "Ayer";
  if (days < 30) return `Hace ${days} d`;
  return new Date(timestampMs).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
}

export function buildCatalogNotifications(
  content: ContentItem[],
  isSignedIn: boolean,
  adultUnlocked = false,
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    kind: "release" | "music" | "announcement";
    contentId?: string;
    createdAt?: any;
  }> = []
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const prefs = getNotificationPrefs();
  const dismissed = new Set(getDismissedNotificationIds());

  // Admin announcements / published broadcasts first
  announcements.slice(0, 12).forEach((ann) => {
    if (ann.kind === "announcement" && prefs.announcements === false) return;
    if (ann.kind === "release" && !prefs.releases) return;
    if (ann.kind === "music" && !prefs.music) return;
    const id = `ann_${ann.id}`;
    if (dismissed.has(id)) return;
    const ts =
      ann.createdAt && typeof ann.createdAt === "object" && "seconds" in ann.createdAt
        ? Number(ann.createdAt.seconds) * 1000
        : typeof ann.createdAt === "number"
        ? ann.createdAt
        : Date.now();
    const matchedItem = ann.contentId
      ? content.find((c) => c.id === ann.contentId)
      : undefined;
    if (matchedItem && isAdultContentItem(matchedItem) && !adultUnlocked) return;

    notifications.push({
      id,
      title: ann.title,
      body: ann.body,
      kind: ann.kind,
      timestamp: ts,
      contentItem: matchedItem,
      contentId: ann.contentId,
    });
  });

  const annContentIds = new Set(
    announcements.map((a) => a.contentId).filter((x): x is string => Boolean(x))
  );

  const safeContent = adultUnlocked
    ? content
    : content.filter((item) => !isAdultContentItem(item));

  safeContent.slice(0, 14).forEach((item) => {
    if (annContentIds.has(item.id)) return; // avoid duplicate entry for same release
    const isMusic = item.type === "music" || item.category === "Música";
    if (isMusic && !prefs.music) return;
    if (!isMusic && !prefs.releases) return;
    const id = `content_${item.id}`;
    if (dismissed.has(id)) return;

    const addedMs =
      item.addedAt && typeof item.addedAt === "object" && "seconds" in item.addedAt
        ? Number(item.addedAt.seconds) * 1000
        : typeof item.addedAt === "number"
        ? item.addedAt
        : Date.now();

    const seasonCount = Math.max(
      Number(item.seasonCount || 0),
      Array.isArray(item.seasonInfo) ? item.seasonInfo.length : 0
    );
    const hasSeason2 = seasonCount > 1 || Boolean(item.animeDetails?.hasSequel);

    notifications.push({
      id,
      title: isMusic
        ? `Nueva música: ${item.title}`
        : hasSeason2
        ? `¡Temporada ${Math.max(2, seasonCount)} disponible!: ${item.title}`
        : `Estreno: ${item.title}`,
      body: isMusic
        ? `${item.artist ? `${item.artist} · ` : ""}Lista para escuchar en StreamFlow.`
        : hasSeason2
        ? `${item.category}${item.animeDetails?.totalEpisodes ? ` · ${item.animeDetails.totalEpisodes} ep.` : ""} Ya puedes ver la continuación.`
        : `${item.type === "series" ? "Serie" : "Película"} · ${item.category}${item.year ? ` (${item.year})` : ""}.`,
      kind: isMusic ? "music" : "release",
      timestamp: addedMs,
      contentItem: item,
    });
  });

  // Real seasonal celebration notice when an active event is on
  if (prefs.announcements !== false && typeof window !== "undefined") {
    try {
      const seasonRaw = window.localStorage.getItem("auracine_seasonal_event_v1");
      if (seasonRaw) {
        const parsed = JSON.parse(seasonRaw) as {
          mode?: string;
          eventId?: string;
          bannerMessage?: string;
        };
        const seasonId = parsed?.eventId || "none";
        const seasonLabels: Record<string, string> = {
          christmas: "Especial de Navidad",
          new_year: "Gala de Año Nuevo",
          halloween: "Noche de Halloween",
          valentine: "Especial de San Valentín",
          day_of_dead: "Día de Muertos",
          st_patrick: "Especial de San Patricio",
          carnival: "Modo Carnaval y Fiesta",
          spring: "Temporada de Primavera",
          summer: "Especial de Verano",
          autumn: "Temporada de Otoño",
          cinema_night: "Noche de Cine",
        };
        if (parsed?.mode !== "off" && seasonId !== "none" && seasonLabels[seasonId]) {
          const id = `season_active_${seasonId}`;
          if (!dismissed.has(id)) {
            notifications.push({
              id,
              title: seasonLabels[seasonId],
              body:
                parsed.bannerMessage ||
                "Animaciones, efectos y decoración especial activos en toda la aplicación.",
              kind: "announcement",
              timestamp: Date.now() - 45000,
            });
          }
        }
      }
    } catch {
      // ignore malformed localStorage
    }
  }

  // Real app version / new features notification
  if (prefs.announcements !== false) {
    const verId = "app_release_v27_05";
    if (!dismissed.has(verId)) {
      notifications.push({
        id: verId,
        title: "StreamFlow v27.05 activa",
        body: "Inicio de sesión en Windows y APK reparado (código SFB tolerante a desfase de reloj) y reglas de seguridad de Firestore limpias sin alertas.",
        kind: "announcement",
        timestamp: Date.now() - 90000,
      });
    }
  }

  if (prefs.account) {
    const acctId = isSignedIn ? "account_security_ready" : "account_guest_notice";
    if (!dismissed.has(acctId)) {
      notifications.push(
        isSignedIn
          ? {
              id: acctId,
              title: "Cuenta y listas sincronizadas",
              body: "Tu perfil, Favoritos, progreso, amigos y listas están guardados en la nube.",
              kind: "account",
              timestamp: Date.now() - 120000,
            }
          : {
              id: acctId,
              title: "Activa tu cuenta de StreamFlow",
              body: "Inicia sesión para chatear con amigos, sincronizar progreso y recibir alertas en la APK.",
              kind: "account",
              timestamp: Date.now() - 120000,
            }
      );
    }
  }

  return notifications.sort((a, b) => b.timestamp - a.timestamp);
}
