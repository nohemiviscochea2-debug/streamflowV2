import { auth } from "@/src/lib/firebase";
import { loadUserProfileFromCloud, patchUserProfileInCloud } from "@/src/lib/userProfileSync";

const STORAGE_KEY = "auracine_my_list_ids";
const CHANGE_EVENT = "auracine_my_list_change";

function getStorageKey(): string {
  const uid = auth.currentUser?.uid;
  return uid ? `${STORAGE_KEY}_${uid}` : STORAGE_KEY;
}

async function syncFavoritesToCloud(nextList: string[]): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeList = nextList
    .slice(0, 300)
    .filter((id) => typeof id === "string" && id.length > 0);
  await patchUserProfileInCloud({ favoriteIds: safeList });
}

export async function loadUserFavoritesFromCloud(): Promise<string[]> {
  const localIds = getMyListIds();
  const user = auth.currentUser;
  if (!user) return localIds;

  try {
    const data = await loadUserProfileFromCloud();
    if (data && Array.isArray(data.favoriteIds)) {
      const cloudIds = data.favoriteIds.filter((id): id is string => typeof id === "string");
      const merged = Array.from(new Set([...cloudIds, ...localIds])).slice(0, 300);
      localStorage.setItem(getStorageKey(), JSON.stringify(merged));
      notifyMyListChange(merged);
      if (merged.length !== cloudIds.length) {
        void syncFavoritesToCloud(merged);
      }
      return merged;
    }
  } catch {
    // Graceful fallback to local favorites
  }
  return localIds;
}

/**
 * Returns the array of content IDs bookmarked in Favoritos.
 */
export function getMyListIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getStorageKey()) ?? localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("Failed to read Favoritos from localStorage:", err);
    return [];
  }
}

/**
 * Checks if a specific contentId is in Favoritos.
 */
export function isInMyList(contentId: string): boolean {
  if (!contentId) return false;
  const list = getMyListIds();
  return list.includes(contentId);
}

/**
 * Toggles a contentId in Favoritos.
 * Returns true if added, false if removed.
 */
export function toggleMyList(contentId: string): boolean {
  if (!contentId || typeof window === "undefined") return false;
  try {
    const list = getMyListIds();
    const index = list.indexOf(contentId);
    let nextList: string[];
    let added = false;

    if (index >= 0) {
      nextList = list.filter((id) => id !== contentId);
      added = false;
    } else {
      nextList = [contentId, ...list].slice(0, 300);
      added = true;
    }

    localStorage.setItem(getStorageKey(), JSON.stringify(nextList));
    notifyMyListChange(nextList);
    void syncFavoritesToCloud(nextList);
    return added;
  } catch (err) {
    console.error("Failed to toggle Favoritos:", err);
    return false;
  }
}

/**
 * Adds an item to Favoritos if not already present.
 */
export function addToMyList(contentId: string): void {
  if (!contentId || typeof window === "undefined") return;
  const list = getMyListIds();
  if (!list.includes(contentId)) {
    const nextList = [contentId, ...list].slice(0, 300);
    localStorage.setItem(getStorageKey(), JSON.stringify(nextList));
    notifyMyListChange(nextList);
    void syncFavoritesToCloud(nextList);
  }
}

/**
 * Removes an item from Favoritos.
 */
export function removeFromMyList(contentId: string): void {
  if (!contentId || typeof window === "undefined") return;
  const list = getMyListIds();
  const nextList = list.filter((id) => id !== contentId);
  localStorage.setItem(getStorageKey(), JSON.stringify(nextList));
  notifyMyListChange(nextList);
  void syncFavoritesToCloud(nextList);
}

/**
 * Clears all Favoritos.
 */
export function clearMyList(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(getStorageKey());
  if (auth.currentUser?.uid) {
    localStorage.setItem(getStorageKey(), JSON.stringify([]));
  }
  notifyMyListChange([]);
  void syncFavoritesToCloud([]);
}

function notifyMyListChange(ids: string[]) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: ids }));
}

/**
 * Subscribes to changes in Favoritos across all components and browser tabs.
 */
export function subscribeToMyList(callback: (ids: string[]) => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleCustomEvent = (e: Event) => {
    const custom = e as CustomEvent<string[]>;
    if (custom.detail) {
      callback(custom.detail);
    } else {
      callback(getMyListIds());
    }
  };

  const handleStorageEvent = (e: StorageEvent) => {
    if (e.key === getStorageKey() || e.key === STORAGE_KEY) {
      callback(getMyListIds());
    }
  };

  window.addEventListener(CHANGE_EVENT, handleCustomEvent);
  window.addEventListener("storage", handleStorageEvent);

  return () => {
    window.removeEventListener(CHANGE_EVENT, handleCustomEvent);
    window.removeEventListener("storage", handleStorageEvent);
  };
}
