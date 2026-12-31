import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { ContentItem, HistoryEntry } from "@/src/types";
import { getActiveProfile, updateProfileSettings } from "@/src/lib/profiles";

const HISTORY_STORAGE_PREFIX = "streamflow_history_v2";
const HISTORY_EVENT = "streamflow_history_change";
const MAX_LOCAL_HISTORY = 120;
const CLOUD_WRITE_MIN_INTERVAL_MS = 12_000;
const lastWriteByKey = new Map<string, { at: number; ep?: number }>();

function getStorageKey(uid?: string | null, profileId?: string): string {
  const activeUid = uid ?? auth.currentUser?.uid ?? "guest";
  const activeProfile = profileId || getActiveProfile(uid).id || "main";
  return `${HISTORY_STORAGE_PREFIX}_${activeUid}_${activeProfile}`;
}

export function emitHistoryChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(HISTORY_EVENT));
}

export function subscribeToHistory(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener(HISTORY_EVENT, handler);
  return () => window.removeEventListener(HISTORY_EVENT, handler);
}

export function readLocalHistory(profileId?: string): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getStorageKey(auth.currentUser?.uid, profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  } catch {
    return [];
  }
}

function writeLocalHistory(entries: HistoryEntry[], profileId?: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      getStorageKey(auth.currentUser?.uid, profileId),
      JSON.stringify(entries.slice(0, MAX_LOCAL_HISTORY))
    );
  } catch {
    // ignore storage quota errors
  }
  emitHistoryChange();
}

export function isHistoryPaused(): boolean {
  return Boolean(getActiveProfile().pauseHistory);
}

export async function setHistoryPaused(paused: boolean): Promise<void> {
  const active = getActiveProfile();
  await updateProfileSettings(active.id, { pauseHistory: paused });
  emitHistoryChange();
}

export async function recordHistoryEntry(params: {
  item: Pick<ContentItem, "id" | "title" | "type" | "category" | "posterUrl">;
  lastTime: number;
  duration?: number;
  lastEpisode?: number;
  forceCloud?: boolean;
}): Promise<void> {
  const activeProfile = getActiveProfile();
  if (activeProfile.pauseHistory) {
    // Respect user's pause-history toggle strictly
    return;
  }

  const cleanTime = Math.max(0, Math.min(86400, Math.floor(params.lastTime || 0)));
  const cleanDuration =
    typeof params.duration === "number" && Number.isFinite(params.duration) && params.duration > 0
      ? Math.min(86400, Math.floor(params.duration))
      : undefined;
  const completed =
    cleanDuration !== undefined && cleanDuration >= 30
      ? cleanTime / cleanDuration >= 0.92
      : false;

  const entry: HistoryEntry = {
    contentId: params.item.id,
    title: params.item.title.slice(0, 200),
    type: params.item.type,
    category: (params.item.category || "Movies").slice(0, 80),
    posterUrl:
      params.item.posterUrl && params.item.posterUrl.length <= 2000
        ? params.item.posterUrl
        : undefined,
    lastTime: cleanTime,
    duration: cleanDuration,
    completed,
    lastEpisode: params.lastEpisode,
    updatedAt: Date.now(),
  };

  const current = readLocalHistory(activeProfile.id).filter(
    (e) => e.contentId !== entry.contentId
  );
  writeLocalHistory([entry, ...current], activeProfile.id);

  const user = auth.currentUser;
  if (!user) return;

  const key = `${user.uid}_${activeProfile.id}_${entry.contentId}`;
  const prev = lastWriteByKey.get(key);
  const now = Date.now();
  const episodeChanged = prev && prev.ep !== entry.lastEpisode;
  if (
    !params.forceCloud &&
    !completed &&
    !episodeChanged &&
    prev &&
    now - prev.at < CLOUD_WRITE_MIN_INTERVAL_MS
  ) {
    return;
  }
  lastWriteByKey.set(key, { at: now, ep: entry.lastEpisode });

  try {
    await setDoc(
      doc(db, "users", user.uid, "profiles", activeProfile.id, "history", entry.contentId),
      {
        contentId: entry.contentId,
        title: entry.title,
        type: entry.type,
        category: entry.category,
        ...(entry.posterUrl ? { posterUrl: entry.posterUrl } : {}),
        lastTime: entry.lastTime,
        ...(cleanDuration !== undefined ? { duration: cleanDuration } : {}),
        completed,
        ...(entry.lastEpisode !== undefined ? { lastEpisode: entry.lastEpisode } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    lastWriteByKey.delete(key);
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `users/${user.uid}/profiles/${activeProfile.id}/history/${entry.contentId}`
    );
  }
}

export async function fetchProfileHistory(): Promise<HistoryEntry[]> {
  const activeProfile = getActiveProfile();
  const local = readLocalHistory(activeProfile.id);
  const user = auth.currentUser;
  if (!user) return local;

  try {
    const q = query(
      collection(db, "users", user.uid, "profiles", activeProfile.id, "history"),
      orderBy("updatedAt", "desc"),
      limit(100)
    );
    const snap = await getDocs(q);
    const merged = new Map<string, HistoryEntry>();
    local.forEach((e) => merged.set(e.contentId, e));
    snap.docs.forEach((d) => {
      const data = d.data() as Record<string, any>;
      const updatedSec = data.updatedAt?.seconds;
      const ts = updatedSec ? updatedSec * 1000 : Date.now();
      const cloudEntry: HistoryEntry = {
        contentId: String(data.contentId || d.id),
        title: String(data.title || "Título"),
        type: data.type === "series" || data.type === "music" ? data.type : "movie",
        category: String(data.category || "Movies"),
        posterUrl: typeof data.posterUrl === "string" ? data.posterUrl : undefined,
        lastTime: Number(data.lastTime || 0),
        duration: typeof data.duration === "number" ? data.duration : undefined,
        completed: Boolean(data.completed),
        lastEpisode: typeof data.lastEpisode === "number" ? data.lastEpisode : undefined,
        updatedAt: ts,
      };
      const existing = merged.get(cloudEntry.contentId);
      if (!existing || cloudEntry.updatedAt >= existing.updatedAt) {
        merged.set(cloudEntry.contentId, cloudEntry);
      }
    });
    const list = Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    writeLocalHistory(list, activeProfile.id);
    return list;
  } catch {
    return local;
  }
}

export async function removeHistoryEntry(contentId: string): Promise<void> {
  const activeProfile = getActiveProfile();
  const next = readLocalHistory(activeProfile.id).filter((e) => e.contentId !== contentId);
  writeLocalHistory(next, activeProfile.id);

  const user = auth.currentUser;
  if (user) {
    try {
      await deleteDoc(
        doc(db, "users", user.uid, "profiles", activeProfile.id, "history", contentId)
      );
    } catch {
      // ignore if absent in cloud
    }
  }
}

export async function clearAllProfileHistory(): Promise<void> {
  const activeProfile = getActiveProfile();
  writeLocalHistory([], activeProfile.id);

  const user = auth.currentUser;
  if (!user) return;

  try {
    const snap = await getDocs(
      query(collection(db, "users", user.uid, "profiles", activeProfile.id, "history"), limit(200))
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/profiles/${activeProfile.id}/history`);
  }
}

export function classifyHistoryGroup(entry: Pick<HistoryEntry, "type" | "category">): string {
  const cat = (entry.category || "").toLowerCase();
  if (cat.includes("anime")) return "Anime";
  if (cat.includes("dorama") || cat.includes("kdrama")) return "Doramas";
  if (entry.type === "music" || cat.includes("música") || cat.includes("musica")) return "Música";
  if (entry.type === "series" || cat.includes("serie")) return "Series";
  return "Películas";
}
