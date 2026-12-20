import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  adminKeyFromEmail,
  auth,
  db,
  handleFirestoreError,
  invalidateDelegatedAdminCache,
  isSuperAdminEmail,
  OperationType,
} from "@/src/lib/firebase";
import { apiUrl } from "@/src/lib/apiConfig";
import {
  AppAdminDoc,
  ChatBanDoc,
  ContentItem,
  PublicProfile,
  TrashContentItem,
} from "@/src/types";

// ---------------------------------------------------------------------------
// 1. Recoverable Trash (/trash_content)
// ---------------------------------------------------------------------------

function sanitizeForFirestore(obj: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    clean[k] = v;
  }
  return clean;
}

export async function moveItemToTrash(item: ContentItem): Promise<void> {
  const user = auth.currentUser;
  const trashPayload = sanitizeForFirestore({
    title: String(item.title || "Sin título").slice(0, 200),
    description: typeof item.description === "string" ? item.description.slice(0, 3000) : "",
    posterUrl: typeof item.posterUrl === "string" ? item.posterUrl.slice(0, 800000) : "",
    backdropUrl: typeof item.backdropUrl === "string" ? item.backdropUrl.slice(0, 2000) : undefined,
    category: String(item.category || "Movies").slice(0, 80),
    type: item.type === "music" || item.type === "series" ? item.type : "movie",
    artist: typeof item.artist === "string" ? item.artist.slice(0, 150) : undefined,
    album: typeof item.album === "string" ? item.album.slice(0, 150) : undefined,
    year: typeof item.year === "string" ? item.year.slice(0, 20) : undefined,
    isFeatured: Boolean(item.isFeatured),
    durationSeconds: typeof item.durationSeconds === "number" ? item.durationSeconds : undefined,
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 20) : [],
    searchKeywords: Array.isArray(item.searchKeywords) ? item.searchKeywords.slice(0, 40) : [],
    servers: Array.isArray(item.servers) ? item.servers.slice(0, 30) : [],
    episodes: Array.isArray(item.episodes) ? item.episodes.slice(0, 500) : [],
    availableCountries: Array.isArray(item.availableCountries)
      ? item.availableCountries.slice(0, 50)
      : undefined,
    deletedBy: (user?.email || user?.uid || "admin").slice(0, 150),
    deletedAt: serverTimestamp(),
  });

  await setDoc(doc(db, "trash_content", item.id), trashPayload);
  await deleteDoc(doc(db, "content", item.id));
}

export async function restoreTrashItem(item: TrashContentItem): Promise<void> {
  const restored = sanitizeForFirestore({
    title: String(item.title || "Sin título").slice(0, 200),
    description: typeof item.description === "string" ? item.description.slice(0, 3000) : "",
    posterUrl: typeof item.posterUrl === "string" ? item.posterUrl.slice(0, 800000) : "",
    backdropUrl: typeof item.backdropUrl === "string" ? item.backdropUrl.slice(0, 2000) : undefined,
    category: String(item.category || "Movies").slice(0, 80),
    type: item.type === "music" || item.type === "series" ? item.type : "movie",
    artist: typeof item.artist === "string" ? item.artist.slice(0, 150) : undefined,
    album: typeof item.album === "string" ? item.album.slice(0, 150) : undefined,
    year: typeof item.year === "string" ? item.year.slice(0, 20) : undefined,
    isFeatured: Boolean(item.isFeatured),
    durationSeconds: typeof item.durationSeconds === "number" ? item.durationSeconds : undefined,
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 20) : [],
    searchKeywords: Array.isArray(item.searchKeywords) ? item.searchKeywords.slice(0, 40) : [],
    servers: Array.isArray(item.servers) ? item.servers.slice(0, 30) : [],
    episodes: Array.isArray(item.episodes) ? item.episodes.slice(0, 500) : [],
    availableCountries: Array.isArray(item.availableCountries)
      ? item.availableCountries.slice(0, 50)
      : undefined,
    addedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, "content", item.id), restored);
  await deleteDoc(doc(db, "trash_content", item.id));
}

export async function deleteTrashItemPermanently(id: string): Promise<void> {
  await deleteDoc(doc(db, "trash_content", id));
}

export async function emptyTrash(items: TrashContentItem[]): Promise<void> {
  for (const item of items) {
    await deleteDoc(doc(db, "trash_content", item.id));
  }
}

export function subscribeToTrash(cb: (items: TrashContentItem[]) => void): () => void {
  const q = query(collection(db, "trash_content"), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: TrashContentItem[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TrashContentItem, "id">),
      }));
      list.sort((a, b) => {
        const ta = a.deletedAt?.seconds ? a.deletedAt.seconds * 1000 : Number(a.deletedAt || 0);
        const tb = b.deletedAt?.seconds ? b.deletedAt.seconds * 1000 : Number(b.deletedAt || 0);
        return tb - ta;
      });
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "trash_content");
      cb([]);
    }
  );
}

// ---------------------------------------------------------------------------
// 2. JSON Catalog Backup Export / Import
// ---------------------------------------------------------------------------

export interface BackupParseResult {
  items: Omit<ContentItem, "id" | "addedAt">[];
  skippedInvalid: number;
}

export function exportCatalogJson(items: ContentItem[]): void {
  const payload = {
    app: "StreamFlow · AuraCine",
    version: 1,
    exportedAt: new Date().toISOString(),
    count: items.length,
    items: items.map((c) => ({
      title: c.title,
      description: c.description || "",
      posterUrl: c.posterUrl || "",
      backdropUrl: c.backdropUrl || "",
      category: c.category,
      type: c.type,
      artist: c.artist || "",
      album: c.album || "",
      year: c.year || "",
      isFeatured: Boolean(c.isFeatured),
      durationSeconds: c.durationSeconds,
      tags: Array.isArray(c.tags) ? c.tags : [],
      searchKeywords: Array.isArray(c.searchKeywords) ? c.searchKeywords : [],
      servers: Array.isArray(c.servers) ? c.servers : [],
      episodes: Array.isArray(c.episodes) ? c.episodes : [],
      availableCountries: Array.isArray(c.availableCountries) ? c.availableCountries : [],
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `streamflow-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function parseAndValidateBackupJson(rawText: string): BackupParseResult {
  const parsed = JSON.parse(rawText);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
  if (!list) {
    throw new Error("El archivo JSON no contiene una lista válida de títulos.");
  }

  const validItems: Omit<ContentItem, "id" | "addedAt">[] = [];
  let skippedInvalid = 0;

  for (const row of list) {
    if (!row || typeof row !== "object") {
      skippedInvalid++;
      continue;
    }
    const title = typeof row.title === "string" ? row.title.trim().slice(0, 200) : "";
    const category = typeof row.category === "string" ? row.category.trim().slice(0, 80) : "";
    if (!title || !category) {
      skippedInvalid++;
      continue;
    }
    const type: "movie" | "series" | "music" =
      row.type === "music" || row.type === "series" || row.type === "movie"
        ? row.type
        : category.toLowerCase().includes("música") || category.toLowerCase().includes("musica")
        ? "music"
        : category === "Series" || category === "Anime" || category === "Doramas"
        ? "series"
        : "movie";

    validItems.push({
      title,
      description: typeof row.description === "string" ? row.description.slice(0, 3000) : "",
      posterUrl: typeof row.posterUrl === "string" ? row.posterUrl.slice(0, 800000) : "",
      ...(typeof row.backdropUrl === "string" && row.backdropUrl.trim()
        ? { backdropUrl: row.backdropUrl.trim().slice(0, 2000) }
        : {}),
      category,
      type,
      ...(typeof row.artist === "string" && row.artist.trim()
        ? { artist: row.artist.trim().slice(0, 150) }
        : {}),
      ...(typeof row.album === "string" && row.album.trim()
        ? { album: row.album.trim().slice(0, 150) }
        : {}),
      ...(typeof row.year === "string" && row.year.trim()
        ? { year: row.year.trim().slice(0, 20) }
        : {}),
      isFeatured: Boolean(row.isFeatured),
      ...(typeof row.durationSeconds === "number" && row.durationSeconds >= 0
        ? { durationSeconds: row.durationSeconds }
        : {}),
      tags: Array.isArray(row.tags)
        ? row.tags.filter((t: unknown): t is string => typeof t === "string").slice(0, 20)
        : [],
      searchKeywords: Array.isArray(row.searchKeywords)
        ? row.searchKeywords
            .filter((t: unknown): t is string => typeof t === "string")
            .slice(0, 40)
        : [],
      servers: Array.isArray(row.servers)
        ? row.servers
            .filter(
              (s: any) => s && typeof s.name === "string" && typeof s.url === "string" && s.url.trim()
            )
            .slice(0, 30)
        : [],
      episodes: Array.isArray(row.episodes) ? row.episodes.slice(0, 500) : [],
      ...(Array.isArray(row.availableCountries) && row.availableCountries.length > 0
        ? { availableCountries: row.availableCountries.slice(0, 50) }
        : {}),
    });
  }

  return { items: validItems, skippedInvalid };
}

// ---------------------------------------------------------------------------
// 3. Users, Delegated Admins (/app_admins), and Chat Bans (/chat_bans)
// ---------------------------------------------------------------------------

export function subscribeToAllPublicProfiles(cb: (profiles: PublicProfile[]) => void): () => void {
  const q = query(collection(db, "public_profiles"), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: PublicProfile[] = snap.docs.map((d) => ({
        uid: d.id,
        ...(d.data() as Omit<PublicProfile, "uid">),
      }));
      list.sort((a, b) => {
        const ta = a.lastActiveAt?.seconds ? a.lastActiveAt.seconds * 1000 : 0;
        const tb = b.lastActiveAt?.seconds ? b.lastActiveAt.seconds * 1000 : 0;
        return tb - ta;
      });
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "public_profiles");
      cb([]);
    }
  );
}

export function subscribeToAppAdmins(cb: (admins: AppAdminDoc[]) => void): () => void {
  const q = query(collection(db, "app_admins"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AppAdminDoc[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AppAdminDoc, "id">),
      }));
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "app_admins");
      cb([]);
    }
  );
}

export async function addDelegatedAdmin(email: string): Promise<void> {
  const user = auth.currentUser;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Ingresa un correo electrónico válido.");
  }
  if (isSuperAdminEmail(cleanEmail)) {
    throw new Error("Ese correo ya es super-administrador permanente.");
  }
  const key = adminKeyFromEmail(cleanEmail);
  await setDoc(doc(db, "app_admins", key), {
    email: cleanEmail,
    addedBy: (user?.email || "super-admin").slice(0, 150),
    createdAt: serverTimestamp(),
  });
  invalidateDelegatedAdminCache(cleanEmail);
}

export async function removeDelegatedAdmin(id: string): Promise<void> {
  await deleteDoc(doc(db, "app_admins", id));
  invalidateDelegatedAdminCache();
}

export function subscribeToChatBans(cb: (bans: ChatBanDoc[]) => void): () => void {
  const q = query(collection(db, "chat_bans"), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatBanDoc[] = snap.docs.map((d) => ({
        uid: d.id,
        ...(d.data() as Omit<ChatBanDoc, "uid">),
      }));
      cb(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, "chat_bans");
      cb([]);
    }
  );
}

export async function banUserFromChat(
  uid: string,
  displayName?: string,
  reason?: string
): Promise<void> {
  const user = auth.currentUser;
  await setDoc(doc(db, "chat_bans", uid), {
    displayName: (displayName || "Usuario").slice(0, 60),
    reason: (reason?.trim() || "Restringido por moderación").slice(0, 240),
    bannedBy: (user?.email || user?.uid || "admin").slice(0, 150),
    createdAt: serverTimestamp(),
  });
}

export async function unbanUserFromChat(uid: string): Promise<void> {
  await deleteDoc(doc(db, "chat_bans", uid));
}

export async function checkAmIChatBanned(uid?: string | null): Promise<ChatBanDoc | null> {
  const targetUid = uid || auth.currentUser?.uid;
  if (!targetUid) return null;
  try {
    const snap = await getDoc(doc(db, "chat_bans", targetUid));
    if (snap.exists()) {
      return { uid: snap.id, ...(snap.data() as Omit<ChatBanDoc, "uid">) };
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 4. Broken Link Checker (Works on EdgeOne browser + Full-Stack server)
// ---------------------------------------------------------------------------

export interface LinkCheckResult {
  status: "ok" | "broken" | "embed" | "warning";
  detail: string;
  httpStatus?: number;
}

export function checkImageReachable(url: string, timeoutMs = 6000): Promise<LinkCheckResult> {
  const clean = (url || "").trim();
  if (!clean) {
    return Promise.resolve({ status: "broken", detail: "Sin portada" });
  }
  if (clean.startsWith("data:image/")) {
    return Promise.resolve({ status: "ok", detail: "Imagen incrustada OK" });
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return Promise.resolve({ status: "broken", detail: "Protocolo inválido" });
    }
  } catch {
    return Promise.resolve({ status: "broken", detail: "URL mal formada" });
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ status: "warning", detail: "Carga lenta o tiempo agotado" });
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve({ status: "ok", detail: `OK (${img.naturalWidth}×${img.naturalHeight})` });
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve({ status: "broken", detail: "No carga la imagen" });
    };
    img.src = clean;
  });
}

function classifyEmbedHostClient(url: string): string | null {
  const lower = url.toLowerCase();
  const patterns: [RegExp, string][] = [
    [/youtu\.?be/, "YouTube"],
    [/vimeo\.com/, "Vimeo"],
    [/dailymotion\.com/, "Dailymotion"],
    [/drive\.google\.com/, "Google Drive"],
    [/streamtape/, "Streamtape"],
    [/mixdrop/, "Mixdrop"],
    [/dood|d000d|ds2play/, "DoodStream"],
    [/vidmoly/, "Vidmoly"],
    [/filemoon/, "Filemoon"],
    [/streamwish|wishfast/, "StreamWish"],
    [/voe\./, "VOE"],
    [/uqload/, "Uqload"],
    [/vidoza/, "Vidoza"],
    [/ok\.ru/, "OK.ru"],
    [/vk\.com\/video/, "VK Video"],
    [/mega\.nz/, "MEGA"],
    [/terabox/, "TeraBox"],
    [/vidhide|lulustream|streamlare/, "Embed externo"],
  ];
  for (const [rx, label] of patterns) {
    if (rx.test(lower)) return label;
  }
  if (/(\/embed|\/e\/|\/preview|\/player|\.html(\?|#|$))/i.test(lower)) {
    return "Embed externo";
  }
  return null;
}

export async function classifyAndCheckMediaUrl(
  rawUrl: string,
  mediaType: "video" | "audio"
): Promise<LinkCheckResult> {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return { status: "broken", detail: "Enlace vacío" };

  let candidate = trimmed;
  const iframeMatch = candidate.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeMatch) candidate = iframeMatch[1].trim();

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { status: "broken", detail: "Protocolo no válido" };
    }
  } catch {
    return { status: "broken", detail: "Formato de URL inválido" };
  }

  const embedName = classifyEmbedHostClient(candidate);
  if (embedName) {
    return { status: "embed", detail: `Embed (${embedName})` };
  }

  // Opportunistically probe via full-stack server endpoint (SSRF-safe)
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(apiUrl("/api/media/check-link"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: candidate, mediaType }),
      signal: controller.signal,
    });
    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      const json = await res.json();
      if (json?.status && json?.detail) {
        return {
          status: json.status,
          detail: String(json.detail),
          httpStatus: typeof json.httpStatus === "number" ? json.httpStatus : undefined,
        };
      }
    }
  } catch {
    // Running on EdgeOne static / APK without server proxy
  } finally {
    window.clearTimeout(timer);
  }

  const isDirectExt = /\.(mp4|webm|ogg|m4v|mov|m3u8|mp3|wav|aac|m4a|flac|opus)(\?|#|$)/i.test(
    candidate
  );
  return {
    status: "warning",
    detail: isDirectExt
      ? "Enlace directo (sin verificador de servidor en EdgeOne)"
      : "No verificable desde navegador (CORS/EdgeOne)",
  };
}
