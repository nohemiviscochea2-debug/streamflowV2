import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  addDoc,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { ContentItem, WatchPartyDoc, WatchPartyMessage } from "@/src/types";

function generatePartyCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length];
  } else {
    for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export async function createWatchParty(params: {
  content: Pick<ContentItem, "id" | "title" | "type" | "posterUrl">;
  episodeNumber?: number;
  maxParticipants?: number;
}): Promise<WatchPartyDoc> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para crear una sala Watch Party.");

  const code = generatePartyCode();
  const maxP = Math.max(2, Math.min(25, Math.floor(params.maxParticipants || 8)));
  const hostName = (user.displayName || "Anfitrión").slice(0, 60);

  const partyData = {
    code,
    hostUid: user.uid,
    hostName,
    contentId: params.content.id,
    contentTitle: params.content.title.slice(0, 200),
    contentType: params.content.type,
    ...(params.content.posterUrl && params.content.posterUrl.length <= 2000
      ? { posterUrl: params.content.posterUrl }
      : {}),
    ...(typeof params.episodeNumber === "number" ? { episodeNumber: params.episodeNumber } : {}),
    isPlaying: false,
    playbackTime: 0,
    playbackUpdatedAtMs: Date.now(),
    maxParticipants: maxP,
    participantUids: [user.uid],
    participantNames: { [user.uid]: hostName },
    kickedUids: [],
    isOpen: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, "watch_parties", code), partyData);
  return {
    id: code,
    ...partyData,
  };
}

export async function joinWatchPartyByCode(rawCode: string): Promise<WatchPartyDoc> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para unirte a una sala.");

  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 4 || code.length > 12) {
    throw new Error("El código de sala debe tener entre 4 y 12 caracteres.");
  }

  const ref = doc(db, "watch_parties", code);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("No se encontró ninguna sala activa con ese código.");
  }
  const data = snap.data() as Omit<WatchPartyDoc, "id">;
  if (!data.isOpen) {
    throw new Error("Esta sala Watch Party ya fue cerrada por el anfitrión.");
  }
  if (Array.isArray(data.kickedUids) && data.kickedUids.includes(user.uid)) {
    throw new Error("Fuiste expulsado de esta sala y no puedes volver a entrar.");
  }
  const currentUids = Array.isArray(data.participantUids) ? data.participantUids : [];
  const alreadyIn = currentUids.includes(user.uid);
  if (!alreadyIn && currentUids.length >= (data.maxParticipants || 8)) {
    throw new Error("La sala alcanzó el límite máximo de participantes.");
  }

  const displayName = (user.displayName || "Invitado").slice(0, 60);
  if (!alreadyIn) {
    await updateDoc(ref, {
      participantUids: arrayUnion(user.uid),
      [`participantNames.${user.uid}`]: displayName,
      updatedAt: serverTimestamp(),
    });
  }

  return { id: snap.id, ...data };
}

export function subscribeToWatchParty(
  partyId: string,
  onUpdate: (party: WatchPartyDoc | null) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    doc(db, "watch_parties", partyId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({ id: snap.id, ...(snap.data() as Omit<WatchPartyDoc, "id">) });
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `watch_parties/${partyId}`);
      onError?.(err as Error);
    }
  );
}

export function subscribeToWatchPartyMessages(
  partyId: string,
  onUpdate: (msgs: WatchPartyMessage[]) => void
): () => void {
  const q = query(
    collection(db, "watch_parties", partyId, "messages"),
    orderBy("createdAt", "asc"),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WatchPartyMessage, "id">),
        }))
      );
    },
    () => {}
  );
}

export async function sendWatchPartyMessage(partyId: string, text: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const clean = text.trim().slice(0, 500);
  if (!clean) return;
  await addDoc(collection(db, "watch_parties", partyId, "messages"), {
    senderId: user.uid,
    senderName: (user.displayName || "Usuario").slice(0, 60),
    text: clean,
    createdAt: serverTimestamp(),
  });
}

export async function hostUpdatePlayback(
  partyId: string,
  state: { isPlaying: boolean; playbackTime: number; episodeNumber?: number }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const patch: Record<string, unknown> = {
    isPlaying: state.isPlaying,
    playbackTime: Math.max(0, Math.min(86400, state.playbackTime)),
    playbackUpdatedAtMs: Date.now(),
    updatedAt: serverTimestamp(),
  };
  if (typeof state.episodeNumber === "number") {
    patch.episodeNumber = state.episodeNumber;
  }
  await updateDoc(doc(db, "watch_parties", partyId), patch);
}

export async function kickWatchPartyParticipant(
  partyId: string,
  targetUid: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || targetUid === user.uid) return;
  await updateDoc(doc(db, "watch_parties", partyId), {
    participantUids: arrayRemove(targetUid),
    kickedUids: arrayUnion(targetUid),
    updatedAt: serverTimestamp(),
  });
}

export async function leaveWatchParty(partyId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await updateDoc(doc(db, "watch_parties", partyId), {
    participantUids: arrayRemove(user.uid),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function closeWatchParty(partyId: string): Promise<void> {
  await updateDoc(doc(db, "watch_parties", partyId), {
    isOpen: false,
    isPlaying: false,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteWatchParty(partyId: string): Promise<void> {
  await deleteDoc(doc(db, "watch_parties", partyId));
}

export async function inviteFriendToWatchParty(params: {
  friendUid: string;
  partyCode: string;
  contentTitle: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para invitar amigos.");
  await addDoc(collection(db, "users", params.friendUid, "notifications"), {
    kind: "watch_party_invite",
    title: "Invitación a Watch Party",
    body: `${(user.displayName || "Un amigo").slice(0, 40)} te invitó a ver "${params.contentTitle.slice(0, 80)}" (código ${params.partyCode}).`,
    read: false,
    senderUid: user.uid,
    senderName: (user.displayName || "Amigo").slice(0, 60),
    partyCode: params.partyCode,
    createdAt: serverTimestamp(),
  });
}

/**
 * Estimates synchronized playback position accounting for elapsed time since host's last update.
 */
export function computeTargetPlaybackTime(
  party: Pick<WatchPartyDoc, "isPlaying" | "playbackTime" | "playbackUpdatedAtMs">,
  nowMs = Date.now()
): number {
  const base = Number(party.playbackTime || 0);
  if (!party.isPlaying || !party.playbackUpdatedAtMs) return Math.max(0, base);
  const deltaSec = Math.max(0, (nowMs - party.playbackUpdatedAtMs) / 1000);
  // Guard against extreme clock skew (> 6h)
  if (deltaSec > 21600) return Math.max(0, base);
  return Math.max(0, base + deltaSec);
}
