import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { AppAnnouncement } from "@/src/types";
import {
  emitLiveReleaseToast,
  getNotificationPrefs,
  sendBrowserNotification,
} from "@/src/lib/notifications";

const LAST_SEEN_ANNOUNCEMENT_KEY = "auracine_last_seen_announcement_ms";

function getAnnouncementMs(a: AppAnnouncement): number {
  if (a.createdAt && typeof a.createdAt === "object" && "seconds" in a.createdAt) {
    return Number(a.createdAt.seconds) * 1000;
  }
  return typeof a.createdAt === "number" ? a.createdAt : 0;
}

function readLastSeenAnnouncementMs(): number {
  try {
    const raw = localStorage.getItem(LAST_SEEN_ANNOUNCEMENT_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function saveLastSeenAnnouncementMs(ms: number) {
  try {
    localStorage.setItem(LAST_SEEN_ANNOUNCEMENT_KEY, String(ms));
  } catch {
    // ignore
  }
}

export async function publishAnnouncement(input: {
  title: string;
  body: string;
  kind: "release" | "music" | "announcement";
  contentId?: string;
  posterUrl?: string;
}): Promise<string> {
  const ref = doc(collection(db, "announcements"));
  const safePoster =
    input.posterUrl && input.posterUrl.startsWith("http") && input.posterUrl.length <= 2000
      ? input.posterUrl
      : undefined;

  const payload: Record<string, unknown> = {
    title: input.title.trim().slice(0, 160),
    body: input.body.trim().slice(0, 500),
    kind: input.kind,
    createdBy: (auth.currentUser?.email || "admin").slice(0, 150),
    createdAt: serverTimestamp(),
  };
  if (input.contentId) payload.contentId = input.contentId.slice(0, 128);
  if (safePoster) payload.posterUrl = safePoster;

  await setDoc(ref, payload);
  return ref.id;
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await deleteDoc(doc(db, "announcements", id));
}

export function subscribeToAnnouncements(
  cb: (items: AppAnnouncement[]) => void
): () => void {
  const q = query(
    collection(db, "announcements"),
    orderBy("createdAt", "desc"),
    limit(40)
  );

  let isFirstSnapshot = true;
  return onSnapshot(
    q,
    (snap) => {
      const items: AppAnnouncement[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AppAnnouncement, "id">),
      }));

      const prefs = getNotificationPrefs();
      const lastSeen = readLastSeenAnnouncementMs();
      let newestMs = lastSeen;

      // On first snapshot after reopening APK/Web, notify only items published since last seen
      // (skipping brand-new installs where lastSeen === 0 so users aren't spammed with history)
      const unseen = items.filter((a) => {
        const ms = getAnnouncementMs(a);
        if (ms > newestMs) newestMs = ms;
        if (lastSeen === 0) return !isFirstSnapshot;
        return ms > lastSeen;
      });

      if (unseen.length > 0 && (lastSeen > 0 || !isFirstSnapshot)) {
        const toAlert = unseen.slice(0, 2);
        toAlert.forEach((a) => {
          const allowed =
            a.kind === "music"
              ? prefs.music
              : a.kind === "release"
              ? prefs.releases
              : prefs.announcements !== false;
          if (!allowed) return;
          sendBrowserNotification(
            a.title,
            a.body,
            `announcement-${a.id}`,
            a.contentId ? { contentId: a.contentId } : undefined
          );
          emitLiveReleaseToast({
            id: `ann-${a.id}`,
            title: a.title,
            body: a.body,
            kind: a.kind === "music" ? "music" : a.kind === "release" ? "release" : "announcement",
          });
        });
      }

      if (newestMs > 0) {
        saveLastSeenAnnouncementMs(newestMs);
      } else if (lastSeen === 0 && items.length === 0) {
        saveLastSeenAnnouncementMs(Date.now());
      }

      isFirstSnapshot = false;
      cb(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "announcements");
      cb([]);
    }
  );
}
