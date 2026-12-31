import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { ContentReview, RecommendationList } from "@/src/types";

const REVIEW_COOLDOWN_MS = 15_000;
let lastReviewAt = 0;

export function buildReviewId(contentId: string, uid: string): string {
  const cleanContent = contentId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 72);
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
  return `${cleanContent}_${cleanUid}`;
}

export async function fetchContentReviews(contentId: string): Promise<ContentReview[]> {
  try {
    const q = query(
      collection(db, "reviews"),
      where("contentId", "==", contentId),
      orderBy("updatedAt", "desc"),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ContentReview, "id">) }))
      .filter((r) => !r.hidden);
  } catch {
    // Fallback without orderBy index if composite index isn't deployed yet
    try {
      const q = query(
        collection(db, "reviews"),
        where("contentId", "==", contentId),
        limit(60)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ContentReview, "id">) }))
        .filter((r) => !r.hidden);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "reviews");
      return [];
    }
  }
}

export async function fetchAllReviewsForModeration(): Promise<ContentReview[]> {
  try {
    const snap = await getDocs(
      query(collection(db, "reviews"), orderBy("createdAt", "desc"), limit(100))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ContentReview, "id">),
    }));
  } catch {
    return [];
  }
}

export function calculateRatingStats(reviews: ContentReview[]): {
  average: number;
  count: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
} {
  const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  if (!reviews.length) {
    return { average: 0, count: 0, distribution: dist };
  }
  let sum = 0;
  let validCount = 0;
  for (const r of reviews) {
    if (r.hidden) continue;
    const star = Math.max(1, Math.min(5, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    dist[star] += 1;
    sum += star;
    validCount += 1;
  }
  return {
    average: validCount > 0 ? Number((sum / validCount).toFixed(1)) : 0,
    count: validCount,
    distribution: dist,
  };
}

export async function upsertReview(params: {
  contentId: string;
  contentTitle?: string;
  rating: number;
  text: string;
  spoiler?: boolean;
  isEdit?: boolean;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para valorar o escribir una reseña.");

  const cleanText = params.text.trim().slice(0, 1200);
  if (cleanText.length < 3) {
    throw new Error("Escribe al menos 3 caracteres en tu reseña.");
  }
  const cleanRating = Math.max(1, Math.min(5, Math.round(params.rating)));

  const now = Date.now();
  if (!params.isEdit && now - lastReviewAt < REVIEW_COOLDOWN_MS) {
    throw new Error("Espera unos segundos antes de publicar otra reseña.");
  }

  const reviewId = buildReviewId(params.contentId, user.uid);
  const ref = doc(db, "reviews", reviewId);

  if (params.isEdit) {
    await updateDoc(ref, {
      rating: cleanRating,
      text: cleanText,
      spoiler: Boolean(params.spoiler),
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      contentId: params.contentId,
      ...(params.contentTitle ? { contentTitle: params.contentTitle.slice(0, 200) } : {}),
      authorUid: user.uid,
      authorName: (user.displayName || "Usuario").slice(0, 60),
      ...(user.photoURL && user.photoURL.length <= 250000 ? { authorPhotoURL: user.photoURL } : {}),
      rating: cleanRating,
      text: cleanText,
      spoiler: Boolean(params.spoiler),
      hidden: false,
      reportCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    lastReviewAt = now;
  }
}

export async function deleteReview(reviewId: string): Promise<void> {
  await deleteDoc(doc(db, "reviews", reviewId));
}

export async function setReviewHidden(reviewId: string, hidden: boolean): Promise<void> {
  await updateDoc(doc(db, "reviews", reviewId), {
    hidden,
    updatedAt: serverTimestamp(),
  });
}

export async function reportModerationTarget(params: {
  targetType: "review" | "post" | "user" | "watch_party";
  targetId: string;
  reason: string;
  detail?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para enviar un reporte.");
  await addDoc(collection(db, "review_reports"), {
    targetType: params.targetType,
    targetId: params.targetId.slice(0, 128),
    reason: params.reason.trim().slice(0, 120),
    ...(params.detail ? { detail: params.detail.trim().slice(0, 500) } : {}),
    reporterUid: user.uid,
    status: "pending",
    createdAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------------------
// Public & Private Recommendation Lists
// ---------------------------------------------------------------------------

export async function fetchPublicRecommendationLists(): Promise<RecommendationList[]> {
  try {
    const q = query(
      collection(db, "public_lists"),
      where("isPublic", "==", true),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RecommendationList, "id">),
    }));
  } catch {
    return [];
  }
}

export async function createRecommendationList(params: {
  title: string;
  description?: string;
  itemIds: string[];
  isPublic: boolean;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Inicia sesión para crear listas.");
  const cleanTitle = params.title.trim().slice(0, 80);
  if (cleanTitle.length < 2) throw new Error("Escribe un nombre para la lista.");

  const docRef = await addDoc(collection(db, "public_lists"), {
    ownerUid: user.uid,
    ownerName: (user.displayName || "Usuario").slice(0, 60),
    title: cleanTitle,
    description: (params.description || "").trim().slice(0, 300),
    itemIds: Array.from(new Set(params.itemIds)).slice(0, 100),
    isPublic: params.isPublic,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function deleteRecommendationList(listId: string): Promise<void> {
  await deleteDoc(doc(db, "public_lists", listId));
}
