import { ContentItem, OfflineDownloadItem } from "@/src/types";

const META_KEY = "streamflow_offline_meta_v2";
const CACHE_NAME = "streamflow-authorized-offline-v2";
const EVENT_NAME = "streamflow_offline_change";

const activeControllers = new Map<string, AbortController>();
const partialBlobs = new Map<string, BlobPart[]>();

const PROTECTED_OR_EMBED_HOSTS = [
  "youtube.com",
  "youtu.be",
  "youtube-nocookie.com",
  "vimeo.com",
  "dailymotion.com",
  "streamtape",
  "dood",
  "d000d",
  "ds2play",
  "mixdrop",
  "vidmoly",
  "filemoon",
  "streamwish",
  "voe.",
  "uqload",
  "vidoza",
  "mega.nz",
  "terabox",
  "ok.ru",
  "twitch.tv",
  "facebook.com",
  "netflix.com",
  "primevideo.com",
  "disneyplus.com",
  "max.com",
  "crunchyroll.com",
];

/**
 * Evaluates whether a media source URL is a direct, authorized, downloadable file.
 * Strictly blocks embeds, DRM/streaming-service pages, HLS manifests, and iframes.
 */
export function evaluateOfflineEligibility(rawUrl?: string): {
  allowed: boolean;
  reason: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return { allowed: false, reason: "Sin enlace disponible." };
  }
  const trimmed = rawUrl.trim();
  if (/<iframe/i.test(trimmed)) {
    return { allowed: false, reason: "Fuente incrustada (embed) no autorizada para descarga." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { allowed: false, reason: "Enlace inválido." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { allowed: false, reason: "Protocolo no compatible para descarga." };
  }
  const lower = trimmed.toLowerCase();
  if (PROTECTED_OR_EMBED_HOSTS.some((h) => lower.includes(h))) {
    return {
      allowed: false,
      reason: "Contenido protegido o de reproductor externo: solo reproducción en línea.",
    };
  }
  if (/(\/embed|\/e\/|\/preview|\/player|\.html(\?|#|$))/i.test(lower)) {
    return { allowed: false, reason: "Página web incrustada: no permite descarga directa." };
  }
  if (/\.m3u8(\?|#|$)/i.test(lower) || /\.mpd(\?|#|$)/i.test(lower)) {
    return {
      allowed: false,
      reason: "Flujo segmentado/adaptativo (HLS/DASH): solo disponible con conexión.",
    };
  }
  if (/\.(mp4|webm|ogg|mp3|m4a|wav|aac|opus)(\?|#|$)/i.test(lower)) {
    return { allowed: true, reason: "Fuente directa compatible para guardar en el dispositivo." };
  }
  return {
    allowed: false,
    reason: "Solo archivos directos compatibles (MP4, WebM, MP3, M4A, OGG) admiten descarga.",
  };
}

export function readOfflineItems(): OfflineDownloadItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineItems(items: OfflineDownloadItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(META_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: items }));
}

export function subscribeToOfflineLibrary(
  cb: (items: OfflineDownloadItem[]) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(readOfflineItems());
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

function cacheKeyFor(id: string): string {
  return `https://offline.streamflow.local/media/${encodeURIComponent(id)}`;
}

export async function getStorageQuotaInfo(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  offlineAppBytes: number;
  supported: boolean;
}> {
  const items = readOfflineItems();
  const offlineAppBytes = items.reduce((acc, i) => acc + (i.downloadedBytes || 0), 0);
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage || offlineAppBytes,
        quotaBytes: est.quota || 0,
        offlineAppBytes,
        supported: true,
      };
    } catch {
      // fall through
    }
  }
  return { usageBytes: offlineAppBytes, quotaBytes: 0, offlineAppBytes, supported: false };
}

export async function startOrResumeDownload(
  item: Pick<ContentItem, "id" | "title" | "category" | "type" | "posterUrl">,
  sourceUrl: string
): Promise<OfflineDownloadItem> {
  const check = evaluateOfflineEligibility(sourceUrl);
  if (!check.allowed) {
    throw new Error(check.reason);
  }
  if (typeof caches === "undefined") {
    throw new Error("Este navegador no soporta almacenamiento sin conexión (Cache API).");
  }

  const downloadId = item.id;
  if (activeControllers.has(downloadId)) {
    throw new Error("Esta descarga ya está en curso.");
  }

  const list = readOfflineItems();
  const existing = list.find((i) => i.id === downloadId);
  const existingBytes =
    existing && existing.status === "paused" && partialBlobs.has(downloadId)
      ? existing.downloadedBytes
      : 0;

  if (existingBytes === 0) {
    partialBlobs.set(downloadId, []);
  }

  const record: OfflineDownloadItem = {
    id: downloadId,
    contentId: item.id,
    title: item.title,
    category: item.category,
    type: item.type,
    posterUrl: item.posterUrl,
    sourceUrl,
    mimeType: item.type === "music" ? "audio/mpeg" : "video/mp4",
    totalBytes: existing?.totalBytes || 0,
    downloadedBytes: existingBytes,
    status: "downloading",
    updatedAt: Date.now(),
  };

  saveOfflineItems([record, ...list.filter((i) => i.id !== downloadId)]);

  const controller = new AbortController();
  activeControllers.set(downloadId, controller);

  try {
    const headers: Record<string, string> = {};
    if (existingBytes > 0) {
      headers.Range = `bytes=${existingBytes}-`;
    }
    const res = await fetch(sourceUrl, { headers, signal: controller.signal });
    if (!res.ok && res.status !== 206) {
      throw new Error(`El servidor respondió ${res.status}.`);
    }

    const contentType = res.headers.get("content-type") || record.mimeType;
    if (contentType.toLowerCase().includes("text/html")) {
      throw new Error("La fuente devolvió una página HTML en lugar de un archivo multimedia.");
    }

    let totalBytes = existing?.totalBytes || 0;
    const contentRange = res.headers.get("content-range");
    if (contentRange) {
      const m = contentRange.match(/\/(\d+)$/);
      if (m) totalBytes = Number(m[1]);
    } else {
      const cl = Number(res.headers.get("content-length") || 0);
      if (cl > 0) totalBytes = existingBytes > 0 ? existingBytes + cl : cl;
    }

    record.mimeType = contentType;
    record.totalBytes = totalBytes;

    const chunks = partialBlobs.get(downloadId) || [];
    if (!res.body) {
      const buf = await res.arrayBuffer();
      chunks.push(buf);
      record.downloadedBytes = existingBytes + buf.byteLength;
    } else {
      const reader = res.body.getReader();
      let lastEmit = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          record.downloadedBytes += value.byteLength;
          const now = Date.now();
          if (now - lastEmit > 250) {
            lastEmit = now;
            record.updatedAt = now;
            saveOfflineItems([
              { ...record },
              ...readOfflineItems().filter((i) => i.id !== downloadId),
            ]);
          }
        }
      }
    }

    const finalBlob = new Blob(chunks, { type: contentType });
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      cacheKeyFor(downloadId),
      new Response(finalBlob, {
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(finalBlob.size),
        },
      })
    );

    partialBlobs.delete(downloadId);
    activeControllers.delete(downloadId);

    const doneItem: OfflineDownloadItem = {
      ...record,
      totalBytes: finalBlob.size,
      downloadedBytes: finalBlob.size,
      status: "completed",
      errorMessage: undefined,
      updatedAt: Date.now(),
    };
    saveOfflineItems([doneItem, ...readOfflineItems().filter((i) => i.id !== downloadId)]);
    return doneItem;
  } catch (err: any) {
    activeControllers.delete(downloadId);
    if (err?.name === "AbortError") {
      const pausedItem: OfflineDownloadItem = {
        ...record,
        status: "paused",
        updatedAt: Date.now(),
      };
      saveOfflineItems([pausedItem, ...readOfflineItems().filter((i) => i.id !== downloadId)]);
      return pausedItem;
    }
    const errItem: OfflineDownloadItem = {
      ...record,
      status: "error",
      errorMessage: err?.message || "No se pudo descargar (la fuente puede bloquear CORS).",
      updatedAt: Date.now(),
    };
    saveOfflineItems([errItem, ...readOfflineItems().filter((i) => i.id !== downloadId)]);
    throw err;
  }
}

export function pauseDownload(downloadId: string): void {
  const ctrl = activeControllers.get(downloadId);
  if (ctrl) {
    ctrl.abort();
  }
}

export async function deleteOfflineDownload(downloadId: string): Promise<void> {
  pauseDownload(downloadId);
  partialBlobs.delete(downloadId);
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.delete(cacheKeyFor(downloadId));
    } catch {
      // ignore
    }
  }
  saveOfflineItems(readOfflineItems().filter((i) => i.id !== downloadId));
}

export async function verifyAndRepairOfflineFiles(): Promise<{
  checked: number;
  corrupted: number;
}> {
  if (typeof caches === "undefined") {
    return { checked: 0, corrupted: 0 };
  }
  const cache = await caches.open(CACHE_NAME);
  const items = readOfflineItems();
  let corrupted = 0;
  const updated: OfflineDownloadItem[] = [];

  for (const item of items) {
    if (item.status !== "completed") {
      updated.push(item);
      continue;
    }
    const match = await cache.match(cacheKeyFor(item.id));
    if (!match) {
      corrupted += 1;
      updated.push({
        ...item,
        status: "corrupted",
        errorMessage: "Archivo ausente o dañado en almacenamiento local.",
      });
      continue;
    }
    try {
      const blob = await match.blob();
      if (blob.size === 0 || (item.totalBytes > 0 && blob.size < item.totalBytes * 0.9)) {
        corrupted += 1;
        updated.push({
          ...item,
          status: "corrupted",
          errorMessage: "Archivo incompleto detectado.",
        });
      } else {
        updated.push(item);
      }
    } catch {
      corrupted += 1;
      updated.push({
        ...item,
        status: "corrupted",
        errorMessage: "No se pudo leer el archivo local.",
      });
    }
  }

  saveOfflineItems(updated);
  return { checked: items.length, corrupted };
}

export async function getOfflinePlayableObjectUrl(downloadId: string): Promise<string | null> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(cacheKeyFor(downloadId));
    if (!match) return null;
    const blob = await match.blob();
    if (blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function clearAllOfflineDownloads(): Promise<void> {
  activeControllers.forEach((c) => c.abort());
  activeControllers.clear();
  partialBlobs.clear();
  if (typeof caches !== "undefined") {
    await caches.delete(CACHE_NAME).catch(() => {});
  }
  saveOfflineItems([]);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}
