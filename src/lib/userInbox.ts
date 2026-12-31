import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/src/lib/firebase";
import { UserNotificationItem } from "@/src/types";

export function subscribeToUserInbox(
  onUpdate: (items: UserNotificationItem[]) => void
): () => void {
  const user = auth.currentUser;
  if (!user) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, "users", user.uid, "notifications"),
    orderBy("createdAt", "desc"),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<UserNotificationItem, "id">),
        }))
      );
    },
    () => {
      onUpdate([]);
    }
  );
}

export async function markInboxNotificationRead(notifId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await updateDoc(doc(db, "users", user.uid, "notifications", notifId), {
    read: true,
  });
}

export async function markAllInboxNotificationsRead(
  items: UserNotificationItem[]
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const unread = items.filter((n) => !n.read);
  if (!unread.length) return;
  const batch = writeBatch(db);
  unread.slice(0, 100).forEach((n) => {
    batch.update(doc(db, "users", user.uid, "notifications", n.id), { read: true });
  });
  await batch.commit();
}

export async function deleteInboxNotification(notifId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await deleteDoc(doc(db, "users", user.uid, "notifications", notifId));
}

export async function sendUserNotification(params: {
  recipientUid: string;
  kind: UserNotificationItem["kind"];
  title: string;
  body: string;
  linkId?: string;
  partyCode?: string;
  contentId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !params.recipientUid || params.recipientUid === user.uid) return;
  try {
    await addDoc(collection(db, "users", params.recipientUid, "notifications"), {
      kind: params.kind,
      title: params.title.slice(0, 120),
      body: params.body.slice(0, 300),
      read: false,
      senderUid: user.uid,
      senderName: (user.displayName || "Usuario").slice(0, 60),
      ...(params.linkId ? { linkId: params.linkId.slice(0, 128) } : {}),
      ...(params.partyCode ? { partyCode: params.partyCode.slice(0, 16) } : {}),
      ...(params.contentId ? { contentId: params.contentId.slice(0, 128) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification delivery
  }
}
