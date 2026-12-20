import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
} from "firebase/firestore";
import { db, handleFirestoreError, getFirestoreErrorMessage, OperationType } from "@/src/lib/firebase";
import { ContentItem } from "@/src/types";
import {
  emitLiveReleaseToast,
  getNotificationPrefs,
  sendBrowserNotification,
} from "@/src/lib/notifications";
import { isAdultContentItem, readAdultAccessState } from "@/src/lib/adultAccess";

const CATALOG_CACHE_KEY = "auracine_catalog_cache_v1";
const CATALOG_QUERY_LIMIT = 250;
const PAGE_SIZE = 60;

export function normalizeSearchText(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function buildSearchKeywords(item: {
  title?: string;
  artist?: string;
  album?: string;
  category?: string;
  year?: string;
  tags?: string[];
}): string[] {
  const tokens = new Set<string>();
  const raw = [
    item.title || "",
    item.artist || "",
    item.album || "",
    item.category || "",
    item.year || "",
    ...(item.tags || []),
  ].join(" ");
  normalizeSearchText(raw)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2)
    .forEach((t) => tokens.add(t));
  return Array.from(tokens).slice(0, 40);
}

export interface CatalogState {
  items: ContentItem[];
  isLoading: boolean;
  hasConnectionError: boolean;
  errorMessage?: string | null;
  hasMore?: boolean;
}

type CatalogListener = (state: CatalogState) => void;

function readCachedCatalog(): ContentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as ContentItem[];
    }
    return [];
  } catch {
    return [];
  }
}

function writeCachedCatalog(items: ContentItem[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(items));
  } catch {
    try {
      const compact = items.slice(0, 120).map((item) => ({
        ...item,
        posterUrl:
          item.posterUrl && item.posterUrl.startsWith("data:image/") && item.posterUrl.length > 24000
            ? ""
            : item.posterUrl,
      }));
      localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }
}

const initialCached = readCachedCatalog();

let currentState: CatalogState = {
  items: initialCached,
  isLoading: initialCached.length === 0,
  hasConnectionError: false,
  hasMore: false,
};

const listeners = new Set<CatalogListener>();
let initialized = false;
let unsubscribeFirestore: (() => void) | null = null;
let lastDocSnapshot: any = null;
let loadingMore = false;
let knownIds: Set<string> | null =
  initialCached.length > 0 ? new Set(initialCached.map((i) => i.id)) : null;

function emitState() {
  listeners.forEach((cb) => cb(currentState));
}

const LAST_SEEN_CONTENT_MS_KEY = "auracine_last_seen_content_ms";

function getItemAddedMs(item: ContentItem): number {
  if (item.addedAt && typeof item.addedAt === "object" && "seconds" in item.addedAt) {
    return Number(item.addedAt.seconds) * 1000;
  }
  return typeof item.addedAt === "number" ? item.addedAt : 0;
}

function readLastSeenContentMs(): number {
  if (typeof window === "undefined") return 0;
  try {
    return Number(localStorage.getItem(LAST_SEEN_CONTENT_MS_KEY) || "0") || 0;
  } catch {
    return 0;
  }
}

function saveLastSeenContentMs(ms: number) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LAST_SEEN_CONTENT_MS_KEY, String(ms));
  } catch {
    // ignore
  }
}

function applySnapshotItems(items: ContentItem[], notifyNew: boolean, maybeMore: boolean) {
  const adultUnlocked = readAdultAccessState().unlocked;
  const prefs = getNotificationPrefs();
  const prevSeenMs = readLastSeenContentMs();
  let newestMs = prevSeenMs;
  items.forEach((it) => {
    const ms = getItemAddedMs(it);
    if (ms > newestMs) newestMs = ms;
  });

  if (knownIds === null) {
    knownIds = new Set(items.map((i) => i.id));
    // APK catch-up: notify up to 2 newly published items since the user last opened the app
    if (prevSeenMs > 0) {
      const catchUp = items
        .filter((item) => getItemAddedMs(item) > prevSeenMs)
        .filter((item) => !isAdultContentItem(item) || adultUnlocked)
        .slice(0, 2);

      catchUp.forEach((item) => {
        const isMusic = item.type === "music" || item.category === "Música";
        if (isMusic && !prefs.music) return;
        if (!isMusic && !prefs.releases) return;
        const title = isMusic ? `Nueva música: ${item.title}` : `Nuevo estreno: ${item.title}`;
        const body = isMusic
          ? `${item.artist ? `${item.artist} · ` : ""}Escúchala ahora en StreamFlow.`
          : `Ya disponible en ${item.category}.`;
        sendBrowserNotification(title, body, `release-${item.id}`, { contentId: item.id });
        emitLiveReleaseToast({
          id: `toast-${item.id}`,
          title,
          body,
          kind: isMusic ? "music" : "release",
          contentItem: item,
        });
      });
    }
  } else if (notifyNew) {
    items.forEach((item) => {
      if (!knownIds!.has(item.id)) {
        knownIds!.add(item.id);
        if (isAdultContentItem(item) && !adultUnlocked) return;
        const isMusic = item.type === "music" || item.category === "Música";
        if (isMusic && !prefs.music) return;
        if (!isMusic && !prefs.releases) return;

        const title = isMusic ? `Nueva música: ${item.title}` : `Nuevo estreno: ${item.title}`;
        const body = isMusic
          ? `${item.artist ? `${item.artist} · ` : ""}Escúchala ahora en StreamFlow.`
          : `Ya disponible en ${item.category}.`;

        sendBrowserNotification(title, body, `release-${item.id}`, { contentId: item.id });
        emitLiveReleaseToast({
          id: `toast-${item.id}`,
          title,
          body,
          kind: isMusic ? "music" : "release",
          contentItem: item,
        });
      }
    });
  } else {
    items.forEach((item) => knownIds!.add(item.id));
  }

  if (newestMs > 0) {
    saveLastSeenContentMs(newestMs);
  } else if (prevSeenMs === 0) {
    saveLastSeenContentMs(Date.now());
  }

  currentState = {
    items,
    isLoading: false,
    hasConnectionError: false,
    errorMessage: null,
    hasMore: maybeMore,
  };
  writeCachedCatalog(items);
  emitState();
}

export async function loadMoreCatalogItems(): Promise<number> {
  if (loadingMore || !lastDocSnapshot) return 0;
  loadingMore = true;
  try {
    const nextQuery = query(
      collection(db, "content"),
      orderBy("addedAt", "desc"),
      startAfter(lastDocSnapshot),
      limit(PAGE_SIZE)
    );
    const snap = await getDocs(nextQuery);
    if (snap.empty) {
      currentState = { ...currentState, hasMore: false };
      emitState();
      return 0;
    }
    lastDocSnapshot = snap.docs[snap.docs.length - 1];
    const incoming = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ContentItem));
    const mergedMap = new Map(currentState.items.map((i) => [i.id, i]));
    incoming.forEach((item) => mergedMap.set(item.id, item));
    const merged = Array.from(mergedMap.values());
    currentState = {
      ...currentState,
      items: merged,
      hasMore: snap.docs.length >= PAGE_SIZE,
    };
    writeCachedCatalog(merged);
    emitState();
    return incoming.length;
  } catch {
    return 0;
  } finally {
    loadingMore = false;
  }
}

let initialLoadTimer: number | null = null;

function clearInitialLoadTimer() {
  if (initialLoadTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(initialLoadTimer);
    initialLoadTimer = null;
  }
}

export function startCatalogPreload() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  try {
    const catalogQuery = query(
      collection(db, "content"),
      orderBy("addedAt", "desc"),
      limit(CATALOG_QUERY_LIMIT)
    );

    let isFirstSnapshot = true;
    let settled = false;

    clearInitialLoadTimer();
    initialLoadTimer = window.setTimeout(() => {
      if (settled) return;
      // One-shot fallback if WebChannel streaming stalls before delivering the first snapshot
      getDocs(catalogQuery)
        .then((snap) => {
          if (settled) return;
          settled = true;
          clearInitialLoadTimer();
          if (snap.docs.length > 0) {
            lastDocSnapshot = snap.docs[snap.docs.length - 1];
          }
          const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ContentItem));
          applySnapshotItems(items, false, snap.docs.length >= CATALOG_QUERY_LIMIT);
        })
        .catch(() => {
          if (settled) return;
          settled = true;
          clearInitialLoadTimer();
          currentState = {
            ...currentState,
            isLoading: false,
            hasConnectionError: currentState.items.length === 0,
            errorMessage: "Conexión con la base de datos interrumpida o fuera de línea. Revisa tu conexión de red.",
          };
          emitState();
        });
    }, 8500);

    unsubscribeFirestore = onSnapshot(
      catalogQuery,
      { includeMetadataChanges: false },
      (snapshot) => {
        settled = true;
        clearInitialLoadTimer();
        if (snapshot.docs.length > 0) {
          lastDocSnapshot = snapshot.docs[snapshot.docs.length - 1];
        }
        const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ContentItem));
        applySnapshotItems(items, !isFirstSnapshot, snapshot.docs.length >= CATALOG_QUERY_LIMIT);
        isFirstSnapshot = false;
      },
      (error) => {
        settled = true;
        clearInitialLoadTimer();
        handleFirestoreError(error, OperationType.LIST, "content");
        currentState = {
          ...currentState,
          isLoading: false,
          hasConnectionError: currentState.items.length === 0,
          errorMessage: getFirestoreErrorMessage(error),
        };
        emitState();
      }
    );
  } catch (error) {
    clearInitialLoadTimer();
    currentState = {
      ...currentState,
      isLoading: false,
      hasConnectionError: currentState.items.length === 0,
      errorMessage: getFirestoreErrorMessage(error),
    };
    emitState();
  }
}

export function refreshCatalog() {
  clearInitialLoadTimer();
  if (unsubscribeFirestore) {
    unsubscribeFirestore();
    unsubscribeFirestore = null;
  }
  initialized = false;
  lastDocSnapshot = null;
  currentState = {
    ...currentState,
    isLoading: currentState.items.length === 0,
    hasConnectionError: false,
  };
  emitState();
  startCatalogPreload();
}

export function getCatalogSnapshot(): CatalogState {
  startCatalogPreload();
  return currentState;
}

export function subscribeToCatalog(listener: CatalogListener): () => void {
  startCatalogPreload();
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

startCatalogPreload();
