import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "@/src/lib/firebase";
import { MusicPlaylist } from "@/src/types";

const LOCAL_PLAYLISTS_KEY = "auracine_music_playlists_v1";
const PLAYLISTS_EVENT = "auracine_playlists_change";

function getStorageKey(uid?: string | null): string {
  return uid ? `${LOCAL_PLAYLISTS_KEY}_${uid}` : LOCAL_PLAYLISTS_KEY;
}

function emitPlaylistsChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PLAYLISTS_EVENT));
}

export function getPlaylists(): MusicPlaylist[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getStorageKey(auth.currentUser?.uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePlaylistsLocal(list: MusicPlaylist[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(auth.currentUser?.uid), JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
  emitPlaylistsChange();
}

export function subscribeToPlaylists(callback: (list: MusicPlaylist[]) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback(getPlaylists());
  window.addEventListener(PLAYLISTS_EVENT, handler);
  callback(getPlaylists());
  return () => window.removeEventListener(PLAYLISTS_EVENT, handler);
}

export async function loadPlaylistsFromCloud(): Promise<MusicPlaylist[]> {
  const user = auth.currentUser;
  if (!user) return getPlaylists();
  try {
    const q = query(collection(db, "users", user.uid, "playlists"), limit(30));
    const snap = await getDocs(q);
    if (snap.empty) {
      return getPlaylists();
    }
    const cloudList: MusicPlaylist[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const updatedAt = data.updatedAt as { seconds?: number } | undefined;
      return {
        id: d.id,
        name: String(data.name || "Mi lista").slice(0, 80),
        description:
          typeof data.description === "string" ? data.description.slice(0, 240) : undefined,
        trackIds: Array.isArray(data.trackIds)
          ? data.trackIds.filter((t): t is string => typeof t === "string").slice(0, 200)
          : [],
        updatedAt: updatedAt?.seconds ? updatedAt.seconds * 1000 : Date.now(),
      };
    });
    cloudList.sort((a, b) => b.updatedAt - a.updatedAt);
    savePlaylistsLocal(cloudList);
    return cloudList;
  } catch {
    return getPlaylists();
  }
}

async function syncPlaylistDoc(playlist: MusicPlaylist): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await setDoc(doc(db, "users", user.uid, "playlists", playlist.id), {
      name: playlist.name.slice(0, 80),
      ...(playlist.description ? { description: playlist.description.slice(0, 240) } : {}),
      trackIds: playlist.trackIds.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Graceful local-only fallback if offline
  }
}

export function createPlaylist(name: string, initialTrackId?: string): MusicPlaylist {
  const cleanName = name.trim().slice(0, 80) || "Mi lista";
  const id = `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const playlist: MusicPlaylist = {
    id,
    name: cleanName,
    trackIds: initialTrackId ? [initialTrackId] : [],
    updatedAt: Date.now(),
  };
  const next = [playlist, ...getPlaylists()].slice(0, 30);
  savePlaylistsLocal(next);
  void syncPlaylistDoc(playlist);
  return playlist;
}

export function deletePlaylist(playlistId: string): void {
  const next = getPlaylists().filter((p) => p.id !== playlistId);
  savePlaylistsLocal(next);
  const user = auth.currentUser;
  if (user) {
    void deleteDoc(doc(db, "users", user.uid, "playlists", playlistId)).catch(() => {});
  }
}

export function toggleTrackInPlaylist(playlistId: string, trackId: string): boolean {
  const all = getPlaylists();
  let added = false;
  const next = all.map((p) => {
    if (p.id !== playlistId) return p;
    const exists = p.trackIds.includes(trackId);
    added = !exists;
    const updated: MusicPlaylist = {
      ...p,
      trackIds: exists
        ? p.trackIds.filter((id) => id !== trackId)
        : [...p.trackIds, trackId].slice(0, 200),
      updatedAt: Date.now(),
    };
    void syncPlaylistDoc(updated);
    return updated;
  });
  savePlaylistsLocal(next);
  return added;
}
