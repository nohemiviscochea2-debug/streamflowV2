import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { PlayerPreferences, UserProfileDoc } from "@/src/types";

export const DEFAULT_PLAYER_PREFS: PlayerPreferences = {
  audioLang: "es",
  subtitleLang: "off",
  subtitleOffset: 0,
  playbackRate: 1,
  subtitleSize: "md",
  preferredQuality: "auto",
};

export const PROFILE_AVATARS = [
  "film",
  "tv",
  "headphones",
  "compass",
  "moon",
  "star",
  "gamepad",
  "flame",
  "shield",
  "music",
  "sparkles",
  "crown",
];

const ACTIVE_PROFILE_KEY = "streamflow_active_profile_v2";
const PROFILES_CACHE_KEY = "streamflow_profiles_cache_v2";
const PROFILE_EVENT = "streamflow_profile_change";
export const MAX_PROFILES_PER_ACCOUNT = 5;

function getCacheKey(uid?: string | null): string {
  return `${PROFILES_CACHE_KEY}_${uid || "guest"}`;
}

function getActiveKey(uid?: string | null): string {
  return `${ACTIVE_PROFILE_KEY}_${uid || "guest"}`;
}

export function createGuestDefaultProfile(): UserProfileDoc {
  return {
    id: "main",
    name: "Principal",
    avatar: "film",
    isKids: false,
    language: "es",
    subtitleLang: "off",
    pauseHistory: false,
    privacyMode: "public",
    favoriteIds: [],
    favoriteGenres: [],
    excludedGenres: [],
    playerPrefs: { ...DEFAULT_PLAYER_PREFS },
  };
}

function emitProfileChange(profile: UserProfileDoc): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PROFILE_EVENT, { detail: profile }));
}

export function subscribeToActiveProfile(
  cb: (profile: UserProfileDoc) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<UserProfileDoc>;
    if (custom.detail) cb(custom.detail);
  };
  window.addEventListener(PROFILE_EVENT, handler);
  return () => window.removeEventListener(PROFILE_EVENT, handler);
}

export function readCachedProfiles(uid?: string | null): UserProfileDoc[] {
  if (typeof window === "undefined") return [createGuestDefaultProfile()];
  try {
    const raw = localStorage.getItem(getCacheKey(uid ?? auth.currentUser?.uid));
    if (!raw) return [createGuestDefaultProfile()];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return [createGuestDefaultProfile()];
}

function saveCachedProfiles(profiles: UserProfileDoc[], uid?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getCacheKey(uid ?? auth.currentUser?.uid), JSON.stringify(profiles));
  } catch {
    // ignore
  }
}

export function getActiveProfileId(uid?: string | null): string {
  if (typeof window === "undefined") return "main";
  try {
    return localStorage.getItem(getActiveKey(uid ?? auth.currentUser?.uid)) || "main";
  } catch {
    return "main";
  }
}

export function getActiveProfile(uid?: string | null): UserProfileDoc {
  const list = readCachedProfiles(uid);
  const activeId = getActiveProfileId(uid);
  return list.find((p) => p.id === activeId) || list[0] || createGuestDefaultProfile();
}

export function setActiveProfile(profile: UserProfileDoc): void {
  if (typeof window === "undefined") return;
  const uid = auth.currentUser?.uid;
  try {
    localStorage.setItem(getActiveKey(uid), profile.id);
  } catch {
    // ignore
  }
  emitProfileChange(profile);
  if (uid) {
    void updateDoc(doc(db, "users", uid), {
      activeProfileId: profile.id,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }
}

export function getProfilePlayerPrefs(): PlayerPreferences {
  const p = getActiveProfile();
  return {
    ...DEFAULT_PLAYER_PREFS,
    ...(p.playerPrefs || {}),
  };
}

export async function saveProfilePlayerPrefs(
  patch: Partial<PlayerPreferences>
): Promise<PlayerPreferences> {
  const active = getActiveProfile();
  const nextPrefs: PlayerPreferences = {
    ...DEFAULT_PLAYER_PREFS,
    ...(active.playerPrefs || {}),
    ...patch,
    subtitleOffset: Math.max(-10, Math.min(10, Number(patch.subtitleOffset ?? active.playerPrefs?.subtitleOffset ?? 0))),
    playbackRate: Math.max(0.5, Math.min(2, Number(patch.playbackRate ?? active.playerPrefs?.playbackRate ?? 1))),
  };
  await updateProfileSettings(active.id, {
    playerPrefs: nextPrefs,
    subtitleLang: nextPrefs.subtitleLang,
  });
  return nextPrefs;
}

export async function loadProfilesFromCloud(): Promise<UserProfileDoc[]> {
  const user = auth.currentUser;
  if (!user) return [createGuestDefaultProfile()];

  try {
    const snap = await getDocs(
      queryLimitProfiles(user.uid)
    );
    const profiles: UserProfileDoc[] = snap.docs.map((d) => {
      const data = d.data() as Partial<UserProfileDoc>;
      return {
        id: d.id,
        name: (data.name || "Perfil").slice(0, 32),
        avatar: data.avatar || "film",
        isKids: Boolean(data.isKids),
        language: data.language || "es",
        subtitleLang: data.subtitleLang || "off",
        pauseHistory: Boolean(data.pauseHistory),
        privacyMode: data.privacyMode || "public",
        favoriteIds: Array.isArray(data.favoriteIds) ? data.favoriteIds : [],
        favoriteGenres: Array.isArray(data.favoriteGenres) ? data.favoriteGenres : [],
        excludedGenres: Array.isArray(data.excludedGenres) ? data.excludedGenres : [],
        playerPrefs: {
          ...DEFAULT_PLAYER_PREFS,
          ...(data.playerPrefs || {}),
        },
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });

    if (profiles.length === 0) {
      // Auto-migrate existing account smoothly to a "main" profile
      const starter: UserProfileDoc = {
        ...createGuestDefaultProfile(),
        name: (user.displayName || "Principal").slice(0, 32),
        avatar: "film",
      };
      await setDoc(doc(db, "users", user.uid, "profiles", "main"), {
        name: starter.name,
        avatar: starter.avatar,
        isKids: false,
        language: "es",
        subtitleLang: "off",
        pauseHistory: false,
        privacyMode: "public",
        favoriteIds: [],
        favoriteGenres: [],
        excludedGenres: [],
        playerPrefs: DEFAULT_PLAYER_PREFS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      saveCachedProfiles([starter], user.uid);
      setActiveProfile(starter);
      return [starter];
    }

    saveCachedProfiles(profiles, user.uid);
    const currentId = getActiveProfileId(user.uid);
    const active = profiles.find((p) => p.id === currentId) || profiles[0];
    if (active) {
      localStorage.setItem(getActiveKey(user.uid), active.id);
      emitProfileChange(active);
    }
    return profiles;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/profiles`);
    return readCachedProfiles(user.uid);
  }
}

function queryLimitProfiles(uid: string) {
  return query(collection(db, "users", uid, "profiles"), limit(MAX_PROFILES_PER_ACCOUNT));
}

export async function createSubProfile(input: {
  name: string;
  avatar: string;
  isKids?: boolean;
  language?: string;
  favoriteGenres?: string[];
  excludedGenres?: string[];
  privacyMode?: "public" | "friends" | "private";
}): Promise<UserProfileDoc> {
  const user = auth.currentUser;
  const cleanName = input.name.trim().slice(0, 32);
  if (!cleanName) throw new Error("Escribe un nombre para el perfil.");
  const id = `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const existing = readCachedProfiles(user?.uid);
  if (existing.length >= MAX_PROFILES_PER_ACCOUNT) {
    throw new Error(`Máximo ${MAX_PROFILES_PER_ACCOUNT} perfiles por cuenta.`);
  }

  const nextProfile: UserProfileDoc = {
    id,
    name: cleanName,
    avatar: input.avatar || "film",
    isKids: Boolean(input.isKids),
    language: input.language || "es",
    subtitleLang: "off",
    pauseHistory: false,
    privacyMode: input.privacyMode || "public",
    favoriteIds: [],
    favoriteGenres: (input.favoriteGenres || []).slice(0, 10),
    excludedGenres: (input.excludedGenres || []).slice(0, 10),
    playerPrefs: { ...DEFAULT_PLAYER_PREFS },
  };

  if (user) {
    await setDoc(doc(db, "users", user.uid, "profiles", id), {
      name: nextProfile.name,
      avatar: nextProfile.avatar,
      isKids: nextProfile.isKids,
      language: nextProfile.language,
      subtitleLang: nextProfile.subtitleLang,
      pauseHistory: false,
      privacyMode: nextProfile.privacyMode,
      favoriteIds: [],
      favoriteGenres: nextProfile.favoriteGenres,
      excludedGenres: nextProfile.excludedGenres,
      playerPrefs: DEFAULT_PLAYER_PREFS,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const updated = [...existing, nextProfile];
  saveCachedProfiles(updated, user?.uid);
  return nextProfile;
}

export async function updateProfileSettings(
  profileId: string,
  patch: Partial<Omit<UserProfileDoc, "id" | "createdAt" | "updatedAt">>
): Promise<void> {
  const user = auth.currentUser;
  const currentList = readCachedProfiles(user?.uid);
  const updatedList = currentList.map((p) =>
    p.id === profileId ? { ...p, ...patch } : p
  );
  saveCachedProfiles(updatedList, user?.uid);
  const active = updatedList.find((p) => p.id === getActiveProfileId(user?.uid));
  if (active && active.id === profileId) {
    emitProfileChange(active);
  }

  if (user) {
    try {
      await setDoc(
        doc(db, "users", user.uid, "profiles", profileId),
        {
          ...patch,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/profiles/${profileId}`);
    }
  }
}

export async function deleteSubProfile(profileId: string): Promise<void> {
  const user = auth.currentUser;
  const current = readCachedProfiles(user?.uid);
  if (current.length <= 1) {
    throw new Error("Debes conservar al menos un perfil activo en la cuenta.");
  }
  if (user) {
    await deleteDoc(doc(db, "users", user.uid, "profiles", profileId));
  }
  const remaining = current.filter((p) => p.id !== profileId);
  saveCachedProfiles(remaining, user?.uid);
  if (getActiveProfileId(user?.uid) === profileId && remaining[0]) {
    setActiveProfile(remaining[0]);
  }
}

export function isFavoriteInActiveProfile(contentId: string): boolean {
  return getActiveProfile().favoriteIds.includes(contentId);
}

export async function toggleFavoriteInActiveProfile(contentId: string): Promise<boolean> {
  const active = getActiveProfile();
  const exists = active.favoriteIds.includes(contentId);
  const next = exists
    ? active.favoriteIds.filter((id) => id !== contentId)
    : [contentId, ...active.favoriteIds].slice(0, 300);
  await updateProfileSettings(active.id, { favoriteIds: next });
  return !exists;
}
