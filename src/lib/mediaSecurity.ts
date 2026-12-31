import { db, auth, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { apiUrl } from "@/src/lib/apiConfig";
import { parseVideoLink } from "@/src/lib/utils";
import { UserProgress } from "@/src/types";
import { doc, setDoc, collection, query, where, limit, getDocs, serverTimestamp } from "firebase/firestore";

export interface ResolvedMediaSource {
  mode: "stream" | "embed";
  url: string;
  directFallbackUrl?: string;
  embedFallbackUrl?: string;
  isHls?: boolean;
}

function isEmbedUrlLocal(url: string): boolean {
  const lower = url.toLowerCase();
  const embedHostPatterns = [
    "drive.google.com/file/d/",
    "youtube.com/embed",
    "youtube-nocookie.com/embed",
    "player.vimeo.com",
    "dailymotion.com/embed",
    "ok.ru/videoembed",
    "streamtape",
    "dood",
    "d000d",
    "ds2play",
    "mixdrop",
    "vidmoly",
    "filemoon",
    "streamwish",
    "wishfast",
    "voe.",
    "uqload",
    "vidoza",
    "vk.com/video",
    "mega.nz/embed",
    "rumble.com/embed",
    "player.twitch.tv",
    "facebook.com/plugins",
    "terabox",
    "streamlare",
    "vidhide",
    "lulustream",
  ];
  if (embedHostPatterns.some((p) => lower.includes(p))) return true;
  return /(\/embed|\/e\/|\/preview|\/player|\.html(\?|#|$))/i.test(lower);
}

/**
 * Resolves a raw server URL through the backend HMAC-SHA256 media proxy
 * with automatic direct & embed fallback metadata for resilient playback.
 */
export async function resolveSecureMediaSource(
  rawUrl: string,
  mediaType: "video" | "audio"
): Promise<ResolvedMediaSource> {
  if (!rawUrl || !rawUrl.trim()) {
    return { mode: "stream", url: "" };
  }

  const parsedFallback = parseVideoLink(rawUrl, mediaType);
  const driveMatch = rawUrl.match(/(?:id=|\/d\/|file\/d\/|open\?id=)([\w-]{25,})/);
  const drivePreviewFallback =
    driveMatch && rawUrl.includes("drive.")
      ? `https://drive.google.com/file/d/${driveMatch[1]}/preview`
      : undefined;

  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    } else {
      // Guest / offline fallback uses safe local parser without hitting protected token endpoint
      throw new Error("AUTH_REQUIRED");
    }
    const res = await fetch(apiUrl("/api/media/token"), {
      method: "POST",
      headers,
      body: JSON.stringify({ url: rawUrl.trim(), mediaType }),
    });

    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("application/json")) {
      const json = await res.json();
      if (json.mode === "embed" && json.embedUrl) {
        return { mode: "embed", url: json.embedUrl };
      }
      if (json.mode === "stream" && json.streamUrl) {
        const resolvedStreamUrl = json.streamUrl.startsWith("/")
          ? apiUrl(json.streamUrl)
          : json.streamUrl;
        return {
          mode: "stream",
          url: resolvedStreamUrl,
          directFallbackUrl: json.directFallbackUrl || parsedFallback,
          embedFallbackUrl: json.embedFallbackUrl || drivePreviewFallback,
          isHls: Boolean(json.isHls) || /\.m3u8(\?|#|$)/i.test(resolvedStreamUrl),
        };
      }
    }
  } catch (err) {
    console.warn("Media token exchange unavailable, falling back to local parser:", err);
  }

  const isEmbed = Boolean(parsedFallback && isEmbedUrlLocal(parsedFallback));
  const isHls = Boolean(parsedFallback && /\.m3u8(\?|#|$)/i.test(parsedFallback));

  return {
    mode: isEmbed ? "embed" : "stream",
    url: parsedFallback,
    directFallbackUrl: isEmbed ? undefined : parsedFallback,
    embedFallbackUrl: drivePreviewFallback || (isEmbed ? parsedFallback : undefined),
    isHls,
  };
}

// ---------------------------------------------------------------------------
// Private Playback Progress ("Continuar Viendo / Escuchando")
// ---------------------------------------------------------------------------

const LOCAL_PROGRESS_KEY = "auracine_playback_progress";

function readLocalProgress(): Record<string, UserProgress> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getLocalItemProgress(contentId: string): UserProgress | null {
  if (!contentId) return null;
  const all = readLocalProgress();
  return all[contentId] || null;
}

export function getAllLocalProgress(): UserProgress[] {
  const all = readLocalProgress();
  return Object.values(all).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
}

const CLOUD_SYNC_MIN_INTERVAL_MS = 12_000;
const lastCloudProgressSync = new Map<string, { at: number; episode?: number }>();

export async function saveWatchProgress(
  contentId: string,
  lastTime: number,
  lastEpisode?: number,
  duration?: number
): Promise<void> {
  if (!contentId || typeof window === "undefined") return;

  const cleanTime = Math.max(0, Math.floor(lastTime));
  const cleanDuration =
    typeof duration === "number" && Number.isFinite(duration) && duration > 0
      ? Math.min(86400, Math.floor(duration))
      : undefined;
  const completed =
    cleanDuration !== undefined && cleanDuration >= 30
      ? cleanTime / cleanDuration >= 0.93
      : false;

  const entry: UserProgress = {
    contentId,
    lastTime: cleanTime,
    ...(cleanDuration !== undefined ? { duration: cleanDuration } : {}),
    completed,
    lastEpisode,
    updatedAt: Date.now(),
  };

  try {
    const all = readLocalProgress();
    all[contentId] = entry;
    localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }

  const currentUser = auth.currentUser;
  if (currentUser && currentUser.emailVerified) {
    const syncKey = `${currentUser.uid}_${contentId}`;
    const lastSync = lastCloudProgressSync.get(syncKey);
    const now = Date.now();
    const episodeChanged = lastSync && lastSync.episode !== lastEpisode;
    if (lastSync && !episodeChanged && !completed && now - lastSync.at < CLOUD_SYNC_MIN_INTERVAL_MS) {
      return;
    }
    lastCloudProgressSync.set(syncKey, { at: now, episode: lastEpisode });

    const docId = `${currentUser.uid}_${contentId}`;
    try {
      await setDoc(
        doc(db, "user_progress", docId),
        {
          userId: currentUser.uid,
          contentId,
          lastTime: entry.lastTime,
          ...(cleanDuration !== undefined ? { duration: cleanDuration } : {}),
          completed,
          ...(lastEpisode !== undefined ? { lastEpisode } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      lastCloudProgressSync.delete(syncKey);
      handleFirestoreError(err, OperationType.WRITE, `user_progress/${docId}`);
    }
  }
}

export async function dismissContinueWatching(contentId: string): Promise<void> {
  if (!contentId || typeof window === "undefined") return;
  try {
    const all = readLocalProgress();
    delete all[contentId];
    localStorage.setItem(LOCAL_PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  const currentUser = auth.currentUser;
  if (currentUser && currentUser.emailVerified) {
    const docId = `${currentUser.uid}_${contentId}`;
    try {
      const { deleteDoc } = await import("firebase/firestore");
      await deleteDoc(doc(db, "user_progress", docId));
    } catch {
      // ignore if doc didn't exist in cloud
    }
  }
}

export async function fetchUserProgressMap(): Promise<Record<string, UserProgress>> {
  const localMap = readLocalProgress();
  const currentUser = auth.currentUser;
  if (!currentUser) return localMap;

  try {
    const q = query(
      collection(db, "user_progress"),
      where("userId", "==", currentUser.uid),
      limit(100)
    );
    const snap = await getDocs(q);
    snap.docs.forEach((d) => {
      const data = d.data() as Record<string, unknown>;
      if (typeof data.contentId === "string" && data.contentId) {
        const updatedAt = data.updatedAt as { seconds?: number } | undefined;
        const ts = updatedAt?.seconds ? updatedAt.seconds * 1000 : Date.now();
        localMap[data.contentId] = {
          contentId: data.contentId,
          lastTime: Number(data.lastTime || 0),
          duration: typeof data.duration === "number" ? data.duration : undefined,
          completed: typeof data.completed === "boolean" ? data.completed : undefined,
          lastEpisode: typeof data.lastEpisode === "number" ? data.lastEpisode : undefined,
          updatedAt: ts,
        };
      }
    });
  } catch {
    // Fallback to local progress
  }

  return localMap;
}
