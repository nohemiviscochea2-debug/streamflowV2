import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, formatUserPublicId, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import {
  ChatMessage,
  ChatReplySnapshot,
  ChatThread,
  CommunityMessage,
  ContentItem,
  FriendRequest,
  Friendship,
  PublicProfile,
  SharedContentSnapshot,
} from "@/src/types";
import { normalizeSearchText } from "@/src/lib/catalogCache";

export function buildPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join("_");
}

export function buildFriendRequestId(fromUid: string, toUid: string): string {
  return `${fromUid}_${toUid}`;
}

export async function syncMyPublicProfile(overrides?: {
  displayName?: string;
  photoURL?: string;
}): Promise<PublicProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const displayName = (
    overrides?.displayName?.trim() ||
    user.displayName?.trim() ||
    "Usuario"
  ).slice(0, 60);
  const searchName = (normalizeSearchText(displayName) || "usuario").slice(0, 60);
  const friendCode = formatUserPublicId(user.uid);
  const rawPhoto = overrides?.photoURL !== undefined ? overrides.photoURL : user.photoURL || "";
  const photoURL = rawPhoto && rawPhoto.length <= 250000 ? rawPhoto : "";

  try {
    await setDoc(
      doc(db, "public_profiles", user.uid),
      {
        displayName,
        searchName,
        photoURL,
        friendCode,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return {
      uid: user.uid,
      displayName,
      searchName,
      photoURL,
      friendCode,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `public_profiles/${user.uid}`);
    return null;
  }
}

export async function touchPresence(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await updateDoc(doc(db, "public_profiles", user.uid), {
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Profile may not exist yet — ignore safely
  }
}

export async function fetchPublicProfilesByUids(
  uids: string[]
): Promise<Record<string, PublicProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  const result: Record<string, PublicProfile> = {};
  await Promise.all(
    unique.slice(0, 40).map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, "public_profiles", uid));
        if (snap.exists()) {
          result[uid] = { uid: snap.id, ...(snap.data() as Omit<PublicProfile, "uid">) };
        }
      } catch {
        // Ignore individual fetch errors
      }
    })
  );
  return result;
}

export async function searchPublicProfiles(searchTerm: string): Promise<PublicProfile[]> {
  const me = auth.currentUser;
  if (!me) return [];
  const trimmed = searchTerm.trim();
  const norm = normalizeSearchText(trimmed);
  const upper = trimmed.toUpperCase();

  try {
    const snap = await getDocs(query(collection(db, "public_profiles"), limit(60)));
    const all: PublicProfile[] = snap.docs
      .map((d) => ({ uid: d.id, ...(d.data() as Omit<PublicProfile, "uid">) }))
      .filter((p) => p.uid !== me.uid);

    if (!norm) return all.slice(0, 20);

    return all
      .filter(
        (p) =>
          p.searchName?.includes(norm) ||
          normalizeSearchText(p.displayName || "").includes(norm) ||
          (p.friendCode || "").toUpperCase().includes(upper)
      )
      .slice(0, 25);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "public_profiles");
    return [];
  }
}

export async function sendFriendRequest(target: PublicProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para agregar amigos.");
  if (target.uid === user.uid) throw new Error("No puedes enviarte solicitud a ti mismo.");

  const reqId = buildFriendRequestId(user.uid, target.uid);
  const myProfileSnap = await getDoc(doc(db, "public_profiles", user.uid)).catch(() => null);
  const myData = myProfileSnap?.exists() ? (myProfileSnap.data() as Partial<PublicProfile>) : null;
  const fromName = (myData?.displayName || user.displayName || "Usuario").slice(0, 60);
  const fromPhotoURL =
    myData?.photoURL && myData.photoURL.length <= 250000
      ? myData.photoURL
      : user.photoURL && user.photoURL.length <= 250000
      ? user.photoURL
      : "";

  try {
    await setDoc(doc(db, "friend_requests", reqId), {
      fromUid: user.uid,
      toUid: target.uid,
      fromName,
      fromPhotoURL,
      fromFriendCode: formatUserPublicId(user.uid),
      toName: (target.displayName || "Usuario").slice(0, 60),
      toPhotoURL: target.photoURL && target.photoURL.length <= 250000 ? target.photoURL : "",
      status: "pending",
      createdAt: serverTimestamp(),
    });
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta está temporalmente restringida en el chat y solicitudes.");
    }
    throw err;
  }
}

export async function acceptFriendRequest(req: FriendRequest): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== req.toUid) return;

  const pId = buildPairId(req.fromUid, req.toUid);
  const participants = [req.fromUid, req.toUid].sort();

  await updateDoc(doc(db, "friend_requests", req.id), {
    status: "accepted",
    updatedAt: serverTimestamp(),
  });

  await setDoc(
    doc(db, "friendships", pId),
    {
      participants,
      blockedBy: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function declineFriendRequest(reqId: string): Promise<void> {
  await updateDoc(doc(db, "friend_requests", reqId), {
    status: "declined",
    updatedAt: serverTimestamp(),
  });
}

export async function cancelFriendRequest(reqId: string): Promise<void> {
  await deleteDoc(doc(db, "friend_requests", reqId));
}

export async function removeFriend(friendUid: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const pId = buildPairId(user.uid, friendUid);
  await deleteDoc(doc(db, "friendships", pId));
}

export async function toggleBlockFriend(friendUid: string, block: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const pId = buildPairId(user.uid, friendUid);
  await updateDoc(doc(db, "friendships", pId), {
    blockedBy: block ? user.uid : null,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeToIncomingRequests(
  uid: string,
  cb: (requests: FriendRequest[]) => void
): () => void {
  const q = query(
    collection(db, "friend_requests"),
    where("toUid", "==", uid),
    where("status", "==", "pending"),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, "id">) })));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "friend_requests");
      cb([]);
    }
  );
}

export function subscribeToOutgoingRequests(
  uid: string,
  cb: (requests: FriendRequest[]) => void
): () => void {
  const q = query(
    collection(db, "friend_requests"),
    where("fromUid", "==", uid),
    where("status", "==", "pending"),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequest, "id">) })));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "friend_requests");
      cb([]);
    }
  );
}

export function subscribeToFriendships(
  uid: string,
  cb: (friendships: Friendship[]) => void
): () => void {
  const q = query(
    collection(db, "friendships"),
    where("participants", "array-contains", uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Friendship, "id">) })));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "friendships");
      cb([]);
    }
  );
}

export function subscribeToMyChats(
  uid: string,
  cb: (chats: ChatThread[]) => void
): () => void {
  const q = query(
    collection(db, "chats"),
    where("participants", "array-contains", uid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const threads = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatThread, "id">),
      }));
      threads.sort((a, b) => {
        const ta = a.lastMessageAt?.seconds ? a.lastMessageAt.seconds * 1000 : Number(a.lastMessageAt || 0);
        const tb = b.lastMessageAt?.seconds ? b.lastMessageAt.seconds * 1000 : Number(b.lastMessageAt || 0);
        return tb - ta;
      });
      cb(threads);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "chats");
      cb([]);
    }
  );
}

export function subscribeToChatMessages(
  chatId: string,
  cb: (messages: ChatMessage[]) => void
): () => void {
  const q = query(
    collection(db, "chats", chatId, "messages"),
    orderBy("createdAt", "asc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, "id">) })));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `chats/${chatId}/messages`);
      cb([]);
    }
  );
}

async function ensureChatDoc(
  otherUid: string,
  previewText: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión para chatear.");
  const chatId = buildPairId(user.uid, otherUid);
  const chatRef = doc(db, "chats", chatId);
  const snap = await getDoc(chatRef).catch(() => null);
  const prevUnread =
    snap?.exists() && snap.data()?.unreadBy && typeof snap.data()?.unreadBy === "object"
      ? (snap.data()?.unreadBy as Record<string, number>)
      : {};

  const nextUnread: Record<string, number> = {
    ...prevUnread,
    [user.uid]: 0,
    [otherUid]: Number(prevUnread[otherUid] || 0) + 1,
  };

  if (snap?.exists()) {
    await updateDoc(chatRef, {
      lastMessageText: previewText.slice(0, 300),
      lastSenderId: user.uid,
      lastMessageAt: serverTimestamp(),
      unreadBy: nextUnread,
    });
  } else {
    await setDoc(chatRef, {
      participants: [user.uid, otherUid].sort(),
      lastMessageText: previewText.slice(0, 300),
      lastSenderId: user.uid,
      lastMessageAt: serverTimestamp(),
      unreadBy: nextUnread,
    });
  }
  return chatId;
}

function sanitizeReplyTo(replyTo?: ChatReplySnapshot | null): ChatReplySnapshot | undefined {
  if (!replyTo || !replyTo.id) return undefined;
  return {
    id: replyTo.id.slice(0, 128),
    senderName: (replyTo.senderName || "Usuario").slice(0, 60),
    text: (replyTo.text || "").slice(0, 240),
  };
}

export async function sendTextMessage(
  otherUid: string,
  text: string,
  replyTo?: ChatReplySnapshot | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");
  const clean = text.trim().slice(0, 1000);
  if (!clean) return;

  const chatId = await ensureChatDoc(otherUid, clean);
  const msgRef = doc(collection(db, "chats", chatId, "messages"));
  const safeReply = sanitizeReplyTo(replyTo);
  try {
    await setDoc(msgRef, {
      senderId: user.uid,
      kind: "text",
      text: clean,
      ...(safeReply ? { replyTo: safeReply } : {}),
      reactions: {},
      createdAt: serverTimestamp(),
    });
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta está temporalmente restringida para enviar mensajes en el chat.");
    }
    throw err;
  }
}

export async function sendSharedContentMessage(
  otherUid: string,
  item: ContentItem,
  note?: string,
  replyTo?: ChatReplySnapshot | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const safePoster =
    item.posterUrl && item.posterUrl.startsWith("http") && item.posterUrl.length <= 2000
      ? item.posterUrl
      : "";

  const sharedContent: SharedContentSnapshot = {
    id: item.id.slice(0, 128),
    title: item.title.slice(0, 200),
    type: item.type,
    category: (item.category || "General").slice(0, 80),
    ...(safePoster ? { posterUrl: safePoster } : {}),
  };

  const label = item.type === "music" ? "🎵 Canción" : item.type === "series" ? "📺 Serie" : "🎬 Película";
  const text = (note?.trim() || `Te comparto: ${item.title}`).slice(0, 1000);
  const preview = `${label}: ${item.title}`.slice(0, 300);
  const safeReply = sanitizeReplyTo(replyTo);

  const chatId = await ensureChatDoc(otherUid, preview);
  const msgRef = doc(collection(db, "chats", chatId, "messages"));
  try {
    await setDoc(msgRef, {
      senderId: user.uid,
      kind: "share_content",
      text,
      sharedContent,
      ...(safeReply ? { replyTo: safeReply } : {}),
      reactions: {},
      createdAt: serverTimestamp(),
    });
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta está temporalmente restringida para compartir títulos en el chat.");
    }
    throw err;
  }
}

export async function editChatMessage(
  chatId: string,
  messageId: string,
  newText: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");
  const clean = newText.trim().slice(0, 1000);
  if (!clean) throw new Error("El mensaje no puede estar vacío.");
  await updateDoc(doc(db, "chats", chatId, "messages", messageId), {
    text: clean,
    editedAt: serverTimestamp(),
  });
}

export async function markChatRead(chatId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const chatRef = doc(db, "chats", chatId);
    const snap = await getDoc(chatRef);
    if (!snap.exists()) return;
    const prev = (snap.data()?.unreadBy || {}) as Record<string, number>;
    if (!prev[user.uid]) return;
    await updateDoc(chatRef, {
      unreadBy: {
        ...prev,
        [user.uid]: 0,
      },
    });
  } catch {
    // ignore safely
  }
}

export async function toggleMessageReaction(
  chatId: string,
  message: ChatMessage,
  emoji: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const current = { ...(message.reactions || {}) };
  if (current[user.uid] === emoji) {
    delete current[user.uid];
  } else {
    current[user.uid] = emoji;
  }
  await updateDoc(doc(db, "chats", chatId, "messages", message.id), {
    reactions: current,
  });
}

export async function deleteChatMessage(chatId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(db, "chats", chatId, "messages", messageId));
}

// ==========================================
// General Community Chat Room
// ==========================================

async function getMySenderMeta(): Promise<{ senderName: string; senderPhotoURL: string }> {
  const user = auth.currentUser;
  if (!user) return { senderName: "Usuario", senderPhotoURL: "" };
  try {
    const snap = await getDoc(doc(db, "public_profiles", user.uid));
    if (snap.exists()) {
      const data = snap.data() as Partial<PublicProfile>;
      const rawPhoto = data.photoURL || user.photoURL || "";
      return {
        senderName: (data.displayName || user.displayName || "Usuario").slice(0, 60),
        senderPhotoURL: rawPhoto.length <= 250000 ? rawPhoto : "",
      };
    }
  } catch {
    // fallback
  }
  const rawPhoto = user.photoURL || "";
  return {
    senderName: (user.displayName || "Usuario").slice(0, 60),
    senderPhotoURL: rawPhoto.length <= 250000 ? rawPhoto : "",
  };
}

export function subscribeToCommunityMessages(
  cb: (messages: CommunityMessage[]) => void
): () => void {
  const q = query(
    collection(db, "community_messages"),
    orderBy("createdAt", "asc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityMessage, "id">),
        }))
      );
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "community_messages");
      cb([]);
    }
  );
}

export async function sendCommunityTextMessage(
  text: string,
  replyTo?: ChatReplySnapshot | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión para escribir en la sala general.");
  const clean = text.trim().slice(0, 1000);
  if (!clean) return;

  const meta = await getMySenderMeta();
  const safeReply = sanitizeReplyTo(replyTo);
  const msgRef = doc(collection(db, "community_messages"));
  try {
    await setDoc(msgRef, {
      senderId: user.uid,
      senderName: meta.senderName,
      ...(meta.senderPhotoURL ? { senderPhotoURL: meta.senderPhotoURL } : {}),
      kind: "text",
      text: clean,
      ...(safeReply ? { replyTo: safeReply } : {}),
      reactions: {},
      createdAt: serverTimestamp(),
    });
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta está temporalmente restringida en la sala general.");
    }
    throw err;
  }
}

export async function sendCommunitySharedContentMessage(
  item: ContentItem,
  note?: string,
  replyTo?: ChatReplySnapshot | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");

  const safePoster =
    item.posterUrl && item.posterUrl.startsWith("http") && item.posterUrl.length <= 2000
      ? item.posterUrl
      : "";
  const sharedContent: SharedContentSnapshot = {
    id: item.id.slice(0, 128),
    title: item.title.slice(0, 200),
    type: item.type,
    category: (item.category || "General").slice(0, 80),
    ...(safePoster ? { posterUrl: safePoster } : {}),
  };

  const meta = await getMySenderMeta();
  const safeReply = sanitizeReplyTo(replyTo);
  const text = (note?.trim() || `Recomiendo: ${item.title}`).slice(0, 1000);
  const msgRef = doc(collection(db, "community_messages"));
  try {
    await setDoc(msgRef, {
      senderId: user.uid,
      senderName: meta.senderName,
      ...(meta.senderPhotoURL ? { senderPhotoURL: meta.senderPhotoURL } : {}),
      kind: "share_content",
      text,
      sharedContent,
      ...(safeReply ? { replyTo: safeReply } : {}),
      reactions: {},
      createdAt: serverTimestamp(),
    });
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta está temporalmente restringida en la sala general.");
    }
    throw err;
  }
}

export async function editCommunityMessage(
  messageId: string,
  newText: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Debes iniciar sesión.");
  const clean = newText.trim().slice(0, 1000);
  if (!clean) throw new Error("El mensaje no puede estar vacío.");
  await updateDoc(doc(db, "community_messages", messageId), {
    text: clean,
    editedAt: serverTimestamp(),
  });
}

export async function toggleCommunityReaction(
  message: CommunityMessage,
  emoji: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const current = { ...(message.reactions || {}) };
  if (current[user.uid] === emoji) {
    delete current[user.uid];
  } else {
    current[user.uid] = emoji;
  }
  await updateDoc(doc(db, "community_messages", message.id), {
    reactions: current,
  });
}

export async function deleteCommunityMessage(messageId: string): Promise<void> {
  await deleteDoc(doc(db, "community_messages", messageId));
}

export function isUserOnline(lastActiveAt: any): boolean {
  if (!lastActiveAt) return false;
  const ms =
    typeof lastActiveAt === "object" && "seconds" in lastActiveAt
      ? Number(lastActiveAt.seconds) * 1000
      : typeof lastActiveAt === "number"
      ? lastActiveAt
      : 0;
  return ms > 0 && Date.now() - ms < 5 * 60 * 1000;
}

export function formatShortTimestamp(ts: any): string {
  if (!ts) return "";
  const ms =
    typeof ts === "object" && "seconds" in ts
      ? Number(ts.seconds) * 1000
      : typeof ts === "number"
      ? ts
      : 0;
  if (!ms) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "ahora";
  if (diffMin < 60) return `${diffMin}m`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)}h`;
  return new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}
