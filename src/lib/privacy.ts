import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { deleteUser, signOut } from "firebase/auth";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { UserPrivacySettings } from "@/src/types";
import { clearAllProfileHistory, readLocalHistory } from "@/src/lib/history";
import { clearAllOfflineDownloads, readOfflineItems } from "@/src/lib/offlineLibrary";
import { readCachedProfiles } from "@/src/lib/profiles";

export const DEFAULT_PRIVACY: UserPrivacySettings = {
  profileVisibility: "public",
  hideLastActive: false,
  showPhoto: true,
  friendRequestsPolicy: "everyone",
  messagesPolicy: "friends",
};

export async function loadMyPrivacySettings(): Promise<UserPrivacySettings> {
  const user = auth.currentUser;
  if (!user) return { ...DEFAULT_PRIVACY };
  try {
    const snap = await getDoc(doc(db, "user_privacy", user.uid));
    if (!snap.exists()) return { ...DEFAULT_PRIVACY };
    const d = snap.data() as Partial<UserPrivacySettings>;
    return {
      profileVisibility: d.profileVisibility || "public",
      hideLastActive: Boolean(d.hideLastActive),
      showPhoto: d.showPhoto !== false,
      friendRequestsPolicy: d.friendRequestsPolicy || "everyone",
      messagesPolicy: d.messagesPolicy || "friends",
    };
  } catch {
    return { ...DEFAULT_PRIVACY };
  }
}

export async function saveMyPrivacySettings(
  next: UserPrivacySettings
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para guardar ajustes de privacidad.");

  await setDoc(
    doc(db, "user_privacy", user.uid),
    {
      profileVisibility: next.profileVisibility,
      hideLastActive: next.hideLastActive,
      showPhoto: next.showPhoto,
      friendRequestsPolicy: next.friendRequestsPolicy,
      messagesPolicy: next.messagesPolicy,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Mirror privacy flags to public_profiles so friend search respects visibility
  await setDoc(
    doc(db, "public_profiles", user.uid),
    {
      isPrivate: next.profileVisibility === "private",
      hideLastActive: next.hideLastActive,
      allowFriendRequests: next.friendRequestsPolicy === "everyone",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(() => {});
}

export async function exportPersonalDataJson(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para exportar tus datos.");

  const [userDoc, privacyDoc, profilesSnap, notifSnap, listsSnap, reviewsSnap] =
    await Promise.all([
      getDoc(doc(db, "users", user.uid)).catch(() => null),
      getDoc(doc(db, "user_privacy", user.uid)).catch(() => null),
      getDocs(query(collection(db, "users", user.uid, "profiles"), limit(10))).catch(() => null),
      getDocs(query(collection(db, "users", user.uid, "notifications"), limit(100))).catch(() => null),
      getDocs(query(collection(db, "public_lists"), where("ownerUid", "==", user.uid), limit(50))).catch(() => null),
      getDocs(query(collection(db, "reviews"), where("authorUid", "==", user.uid), limit(100))).catch(() => null),
    ]);

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    service: "StreamFlow",
    account: {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      emailVerified: user.emailVerified,
    },
    privacySettings: privacyDoc?.exists() ? privacyDoc.data() : DEFAULT_PRIVACY,
    cloudAccountDoc: userDoc?.exists()
      ? {
          ...userDoc.data(),
          // Exclude PIN hash from personal export for safety
          adultPinHash: userDoc.data()?.adultPinHash ? "[protegido]" : undefined,
        }
      : null,
    profiles: profilesSnap
      ? profilesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : readCachedProfiles(user.uid),
    localHistory: readLocalHistory(),
    offlineLibraryMetadata: readOfflineItems().map(({ sourceUrl: _s, ...safe }) => safe),
    notifications: notifSnap ? notifSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    recommendationLists: listsSnap ? listsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    reviews: reviewsSnap ? reviewsSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
    retentionPolicy:
      "Los datos de cuenta, perfiles e historial se conservan mientras la cuenta permanezca activa. Al eliminar la cuenta se borran el perfil privado, perfil público, preferencias, historial, notificaciones y descargas locales.",
  };

  return JSON.stringify(exportPayload, null, 2);
}

export async function triggerPersonalDataDownload(): Promise<void> {
  const json = await exportPersonalDataJson();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `streamflow-mis-datos-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function deleteAccountAndPersonalData(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay sesión activa.");
  const uid = user.uid;

  try {
    // Clean subcollections & owned profile records
    const profilesSnap = await getDocs(query(collection(db, "users", uid, "profiles"), limit(10)));
    for (const p of profilesSnap.docs) {
      const histSnap = await getDocs(
        query(collection(db, "users", uid, "profiles", p.id, "history"), limit(200))
      );
      if (!histSnap.empty) {
        const b = writeBatch(db);
        histSnap.docs.forEach((h) => b.delete(h.ref));
        await b.commit();
      }
      await deleteDoc(p.ref).catch(() => {});
    }

    const notifSnap = await getDocs(
      query(collection(db, "users", uid, "notifications"), limit(200))
    );
    if (!notifSnap.empty) {
      const b = writeBatch(db);
      notifSnap.docs.forEach((n) => b.delete(n.ref));
      await b.commit();
    }

    await Promise.all([
      deleteDoc(doc(db, "user_privacy", uid)).catch(() => {}),
      deleteDoc(doc(db, "public_profiles", uid)).catch(() => {}),
      deleteDoc(doc(db, "users", uid)).catch(() => {}),
      clearAllProfileHistory().catch(() => {}),
      clearAllOfflineDownloads().catch(() => {}),
    ]);

    await deleteUser(user);
  } catch (err: any) {
    if (String(err?.message || "").includes("requires-recent-login")) {
      throw new Error(
        "Por seguridad debes cerrar sesión y volver a iniciarla justo antes de eliminar tu cuenta."
      );
    }
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    throw err;
  } finally {
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  }
}
