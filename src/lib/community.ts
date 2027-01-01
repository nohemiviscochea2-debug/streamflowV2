import {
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
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import {
  CommunityComment,
  CommunityPost,
  ContentItem,
  PostCategory,
  PublicProfile,
  SharedContentSnapshot,
} from "@/src/types";

export const POST_CATEGORIES: PostCategory[] = [
  "Memes",
  "Humor",
  "Reacciones",
  "Fan Art",
  "Edits",
  "Recomendación",
  "Reseña",
  "Debate",
  "Spoilers",
  "Noticias",
  "Música",
  "General",
];

function buildSharedContent(item: ContentItem): SharedContentSnapshot {
  const safePoster =
    item.posterUrl && item.posterUrl.startsWith("http") && item.posterUrl.length <= 2000
      ? item.posterUrl
      : "";
  return {
    id: item.id.slice(0, 128),
    title: item.title.slice(0, 200),
    type: item.type,
    category: (item.category || "General").slice(0, 80),
    ...(safePoster ? { posterUrl: safePoster } : {}),
  };
}

async function resolveMyAuthorInfo(): Promise<{ name: string; photoURL: string }> {
  const user = auth.currentUser;
  if (!user) return { name: "Usuario", photoURL: "" };
  try {
    const snap = await getDoc(doc(db, "public_profiles", user.uid));
    if (snap.exists()) {
      const data = snap.data() as Partial<PublicProfile>;
      const rawPhoto = data.photoURL || user.photoURL || "";
      return {
        name: (data.displayName || user.displayName || "Usuario").slice(0, 60),
        photoURL: rawPhoto.length <= 250000 ? rawPhoto : "",
      };
    }
  } catch {
    // fallback to auth user
  }
  const rawPhoto = user.photoURL || "";
  return {
    name: (user.displayName || "Usuario").slice(0, 60),
    photoURL: rawPhoto.length <= 250000 ? rawPhoto : "",
  };
}

export function subscribeToCommunityPosts(
  cb: (posts: CommunityPost[]) => void
): () => void {
  const q = query(
    collection(db, "community_posts"),
    orderBy("createdAt", "desc"),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CommunityPost[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CommunityPost, "id">),
      }));
      list.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) {
          return a.pinned ? -1 : 1;
        }
        const ta = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : Number(a.createdAt || 0);
        const tb = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : Number(b.createdAt || 0);
        return tb - ta;
      });
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "community_posts");
      cb([]);
    }
  );
}

export async function createCommunityPost(input: {
  category: PostCategory;
  title?: string;
  text: string;
  imageUrl?: string;
  sharedItem?: ContentItem | null;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para publicar en la comunidad.");

  const cleanText = input.text.trim().slice(0, 2000);
  if (!cleanText) throw new Error("Escribe un mensaje antes de publicar.");

  const author = await resolveMyAuthorInfo();
  const postRef = doc(collection(db, "community_posts"));
  const safeImage = input.imageUrl && input.imageUrl.length <= 750000 ? input.imageUrl : "";
  const cleanTitle = (input.title || "").trim().slice(0, 120);

  const payload: Record<string, any> = {
    authorUid: user.uid,
    authorName: author.name,
    authorPhotoURL: author.photoURL,
    category: input.category,
    text: cleanText,
    likeUids: [],
    commentsCount: 0,
    pinned: false,
    createdAt: serverTimestamp(),
  };

  if (cleanTitle) payload.title = cleanTitle;
  if (safeImage) payload.imageUrl = safeImage;
  if (input.sharedItem) payload.sharedContent = buildSharedContent(input.sharedItem);

  try {
    await setDoc(postRef, payload);
    return postRef.id;
  } catch (err: any) {
    const msg = String(err?.message || err || "");
    if (msg.includes("permission-denied") || msg.includes("Missing or insufficient permissions")) {
      throw new Error("Tu cuenta no tiene permisos para publicar en este momento.");
    }
    throw err;
  }
}

export async function updateCommunityPost(
  postId: string,
  updates: {
    category?: PostCategory;
    title?: string;
    text?: string;
    imageUrl?: string;
    sharedItem?: ContentItem | null;
  }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para editar tu publicación.");

  const payload: Record<string, any> = {
    editedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.title !== undefined) payload.title = updates.title.trim().slice(0, 120);
  if (updates.text !== undefined) {
    const t = updates.text.trim().slice(0, 2000);
    if (!t) throw new Error("El texto no puede quedar vacío.");
    payload.text = t;
  }
  if (updates.imageUrl !== undefined) {
    payload.imageUrl = updates.imageUrl.length <= 750000 ? updates.imageUrl : "";
  }
  if (updates.sharedItem !== undefined && updates.sharedItem !== null) {
    payload.sharedContent = buildSharedContent(updates.sharedItem);
  }

  await updateDoc(doc(db, "community_posts", postId), payload);
}

export async function togglePostLike(post: CommunityPost): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para dar Me gusta.");
  const current = Array.isArray(post.likeUids) ? [...post.likeUids] : [];
  const idx = current.indexOf(user.uid);
  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    if (current.length >= 500) return;
    current.push(user.uid);
  }
  await updateDoc(doc(db, "community_posts", post.id), {
    likeUids: current,
  });
}

export async function setPostPinned(postId: string, pinned: boolean): Promise<void> {
  await updateDoc(doc(db, "community_posts", postId), {
    pinned,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  await deleteDoc(doc(db, "community_posts", postId));
}

export function subscribeToPostComments(
  postId: string,
  cb: (comments: CommunityComment[]) => void
): () => void {
  const q = query(
    collection(db, "community_posts", postId, "comments"),
    orderBy("createdAt", "asc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityComment, "id">),
        }))
      );
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `community_posts/${postId}/comments`);
      cb([]);
    }
  );
}

export async function addPostComment(
  post: CommunityPost,
  text: string,
  parent?: { commentId: string; authorName: string } | null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para comentar.");
  const clean = text.trim().slice(0, 800);
  if (!clean) return;

  const author = await resolveMyAuthorInfo();
  const commentRef = doc(collection(db, "community_posts", post.id, "comments"));
  const payload: Record<string, any> = {
    authorUid: user.uid,
    authorName: author.name,
    authorPhotoURL: author.photoURL,
    text: clean,
    createdAt: serverTimestamp(),
  };
  if (parent) {
    payload.parentCommentId = parent.commentId.slice(0, 128);
    payload.replyToName = parent.authorName.slice(0, 60);
  }

  await setDoc(commentRef, payload);

  try {
    await updateDoc(doc(db, "community_posts", post.id), {
      commentsCount: Math.max(0, Number(post.commentsCount || 0) + 1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal counter update
  }
}

export async function deletePostComment(
  post: CommunityPost,
  commentId: string
): Promise<void> {
  await deleteDoc(doc(db, "community_posts", post.id, "comments", commentId));
  try {
    await updateDoc(doc(db, "community_posts", post.id), {
      commentsCount: Math.max(0, Number(post.commentsCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal counter update
  }
}
