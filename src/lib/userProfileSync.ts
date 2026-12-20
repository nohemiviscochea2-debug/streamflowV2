import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { AccentTheme } from "@/src/types";

export interface CloudUserProfile {
  displayName?: string;
  photoURL?: string;
  accentTheme?: AccentTheme;
  favoriteIds?: string[];
  notificationsEnabled?: boolean;
  notificationPrefs?: {
    releases?: boolean;
    music?: boolean;
    account?: boolean;
    chat?: boolean;
    announcements?: boolean;
  };
  friendCode?: string;
  readNotificationIds?: string[];
  dismissedNotificationIds?: string[];
  dataSaverEnabled?: boolean;
  adultUnlocked?: boolean;
  adultAgeVerified?: boolean;
  adultBirthYear?: number;
  adultPinHash?: string;
  updatedAt?: unknown;
}

interface CacheEntry {
  uid: string;
  exists: boolean;
  data: CloudUserProfile | null;
  fetchedAt: number;
}

const CACHE_TTL_MS = 60_000;
let profileCache: CacheEntry | null = null;
let inFlightPromise: Promise<CloudUserProfile | null> | null = null;
let inFlightUid: string | null = null;

export function invalidateUserProfileCache(uid?: string): void {
  if (!uid || profileCache?.uid === uid) {
    profileCache = null;
  }
  if (!uid || inFlightUid === uid) {
    inFlightPromise = null;
    inFlightUid = null;
  }
}

/**
 * Loads users/{uid} once and shares the result across Favorites, Notifications,
 * and Adult (+18) sync modules to avoid duplicate Firestore reads on login.
 */
export async function loadUserProfileFromCloud(
  forceRefresh = false
): Promise<CloudUserProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const now = Date.now();
  if (
    !forceRefresh &&
    profileCache &&
    profileCache.uid === user.uid &&
    now - profileCache.fetchedAt < CACHE_TTL_MS
  ) {
    return profileCache.data;
  }

  if (!forceRefresh && inFlightPromise && inFlightUid === user.uid) {
    return inFlightPromise;
  }

  inFlightUid = user.uid;
  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      const data = snap.exists() ? (snap.data() as CloudUserProfile) : null;
      profileCache = {
        uid: user.uid,
        exists: snap.exists(),
        data,
        fetchedAt: Date.now(),
      };
      return data;
    } catch {
      return profileCache?.uid === user.uid ? profileCache.data : null;
    } finally {
      if (inFlightUid === user.uid) {
        inFlightPromise = null;
        inFlightUid = null;
      }
    }
  })();

  inFlightPromise = promise;
  return promise;
}

/**
 * Safely updates users/{uid} without overwriting a custom displayName with a fallback.
 * Uses updateDoc when the document is known to exist; otherwise falls back to setDoc with merge.
 */
export async function patchUserProfileInCloud(
  patch: Partial<CloudUserProfile>
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const ref = doc(db, "users", user.uid);
  const payload: Record<string, unknown> = {
    ...patch,
    updatedAt: serverTimestamp(),
  };

  try {
    if (profileCache?.uid === user.uid && profileCache.exists && !("displayName" in patch)) {
      await updateDoc(ref, payload);
    } else {
      const existing = await loadUserProfileFromCloud(false);
      if (existing && !("displayName" in patch)) {
        await updateDoc(ref, payload);
      } else {
        const createPayload: Record<string, unknown> = {
          displayName: (
            (typeof patch.displayName === "string" && patch.displayName.trim()) ||
            existing?.displayName ||
            user.displayName ||
            "Usuario"
          ).slice(0, 60),
          ...payload,
        };
        await setDoc(ref, createPayload, { merge: true });
      }
    }

    profileCache = {
      uid: user.uid,
      exists: true,
      data: {
        ...(profileCache?.uid === user.uid ? profileCache.data : null),
        ...patch,
      },
      fetchedAt: Date.now(),
    };
  } catch (err: unknown) {
    // If updateDoc fails because the doc was deleted elsewhere, retry once as create
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("not-found") || msg.includes("No document to update")) {
      try {
        await setDoc(
          ref,
          {
            displayName: (user.displayName || "Usuario").slice(0, 60),
            ...payload,
          },
          { merge: true }
        );
        profileCache = {
          uid: user.uid,
          exists: true,
          data: { ...patch },
          fetchedAt: Date.now(),
        };
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, `users/${user.uid}`);
        return;
      }
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}
