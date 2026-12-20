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
  kind: "release" | "music" | "account";
  timestamp: number;
  contentItem?: ContentItem;
}

export interface LiveToastEvent {
  id: string;
  title: string;
  body: string;
  kind: "release" | "music" | "account";
  contentItem?: ContentItem;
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
  tag?: string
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
  try {
    new Notification(title, {
      body,
      tag: tag || `auracine-${Date.now()}`,
      silent: false,
    });
    return true;
  } catch (err) {
    console.warn("Could not display browser notification:", err);
    return false;
  }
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
  adultUnlocked = false
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const prefs = getNotificationPrefs();
  const dismissed = new Set(getDismissedNotificationIds());

  const safeContent = adultUnlocked
    ? content
    : content.filter((item) => !isAdultContentItem(item));

  safeContent.slice(0, 14).forEach((item) => {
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

    notifications.push({
      id,
      title: isMusic ? `Nueva música: ${item.title}` : `Estreno: ${item.title}`,
      body: isMusic
        ? `${item.artist ? `${item.artist} · ` : ""}Lista para escuchar en StreamFlow.`
        : `${item.type === "series" ? "Serie" : "Película"} · ${item.category}${item.year ? ` (${item.year})` : ""}.`,
      kind: isMusic ? "music" : "release",
      timestamp: addedMs,
      contentItem: item,
    });
  });

  if (prefs.account) {
    const acctId = isSignedIn ? "account_security_ready" : "account_guest_notice";
    if (!dismissed.has(acctId)) {
      notifications.push(
        isSignedIn
          ? {
              id: acctId,
              title: "Cuenta y listas sincronizadas",
              body: "Tu perfil, Favoritos, progreso y listas musicales están guardados en la nube.",
              kind: "account",
              timestamp: Date.now() - 120000,
            }
          : {
              id: acctId,
              title: "Activa tu cuenta de StreamFlow",
              body: "Inicia sesión para sincronizar progreso, listas de música y alertas entre Web y APK.",
              kind: "account",
              timestamp: Date.now() - 120000,
            }
      );
    }
  }

  return notifications;
}
