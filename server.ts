import express from "express";
import type { Request, Response } from "express";
import cors from "cors";
import path from "path";
import crypto from "crypto";
import { Readable } from "stream";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Ephemeral fallback ensures no static secret is hardcoded; set MEDIA_SIGNING_SECRET in production
const SIGNING_SECRET =
  process.env.MEDIA_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 1000 * 60 * 30; // 30 minutes

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Range"],
    exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length", "Content-Type"],
  })
);

app.use(express.json({ limit: "10mb" }));

// Security headers for iframe & privacy hardening
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Basic health check
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "AuraCine Platform",
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
    ),
    timestamp: new Date().toISOString(),
  });
});

// ---------------------------------------------------------------------------
// Media Security & Signed Stream Proxy (Protects raw MP4/MP3/Drive URLs)
// ---------------------------------------------------------------------------

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function isDirectMediaExtension(url: string): boolean {
  return /\.(mp4|webm|ogg|ogv|mov|m4v|mkv|mp3|wav|aac|m4a|flac|opus)(\?|#|$)/i.test(
    url
  );
}

function isHlsStreamUrl(url: string): boolean {
  return /\.m3u8(\?|#|$)/i.test(url);
}

function isLikelyEmbedUrl(url: string): boolean {
  const lower = url.toLowerCase();
  const embedHostPatterns = [
    "streamtape",
    "dood",
    "d000d",
    "ds2play",
    "mixdrop",
    "vidmoly",
    "filemoon",
    "streamwish",
    "wishfast",
    "voe.",
    "uqload",
    "vidoza",
    "vk.com/video",
    "mega.nz/embed",
    "rumble.com/embed",
    "player.twitch.tv",
    "facebook.com/plugins",
    "ok.ru/videoembed",
    "terabox",
    "streamlare",
    "vidhide",
    "lulustream",
  ];
  if (embedHostPatterns.some((p) => lower.includes(p))) return true;
  if (/(\/embed|\/e\/|\/preview|\/player|\.html(\?|#|$))/i.test(lower)) return true;
  return false;
}

function inferMimeType(
  url: string,
  upstreamType: string | null,
  mediaType: "video" | "audio"
): string {
  const cleanUpstream = upstreamType?.split(";")[0]?.trim().toLowerCase() || "";
  if (
    cleanUpstream &&
    cleanUpstream !== "application/octet-stream" &&
    !cleanUpstream.includes("text/html") &&
    !cleanUpstream.includes("text/plain")
  ) {
    return upstreamType!;
  }

  const lower = url.toLowerCase();
  if (/\.mp3(\?|#|$)/i.test(lower)) return "audio/mpeg";
  if (/\.m4a(\?|#|$)/i.test(lower)) return "audio/mp4";
  if (/\.aac(\?|#|$)/i.test(lower)) return "audio/aac";
  if (/\.ogg(\?|#|$)/i.test(lower)) return "audio/ogg";
  if (/\.wav(\?|#|$)/i.test(lower)) return "audio/wav";
  if (/\.flac(\?|#|$)/i.test(lower)) return "audio/flac";
  if (/\.opus(\?|#|$)/i.test(lower)) return "audio/opus";
  if (/\.webm(\?|#|$)/i.test(lower)) return mediaType === "audio" ? "audio/webm" : "video/webm";
  if (/\.mov(\?|#|$)/i.test(lower)) return "video/quicktime";
  if (/\.mp4(\?|#|$)/i.test(lower)) return "video/mp4";

  return mediaType === "audio" ? "audio/mpeg" : "video/mp4";
}

interface NormalizedSource {
  mode: "stream" | "embed";
  targetUrl: string;
  embedFallbackUrl?: string;
  needsProbe?: boolean;
  isHls?: boolean;
}

function normalizeServerSource(
  rawUrl: string,
  mediaType: "video" | "audio"
): NormalizedSource | null {
  if (!rawUrl) return null;
  let trimmed = rawUrl.trim();

  // Extract iframe src if pasted
  const iframeSrcMatch = trimmed.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeSrcMatch) {
    trimmed = iframeSrcMatch[1].trim();
  }

  // YouTube (privacy-enhanced nocookie embed)
  const ytMatch = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?v=|watch\?.+&v=))([\w-]{11})/
  );
  if (ytMatch) {
    return {
      mode: "embed",
      targetUrl: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?autoplay=1&rel=0&modestbranding=1`,
    };
  }

  // Dailymotion
  const dailyMatch = trimmed.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);
  if (dailyMatch) {
    return {
      mode: "embed",
      targetUrl: `https://www.dailymotion.com/embed/video/${dailyMatch[1]}`,
    };
  }

  // Ok.ru
  const okMatch = trimmed.match(/ok\.ru\/video(?:embed)?\/(\d+)/);
  if (okMatch) {
    return {
      mode: "embed",
      targetUrl: `https://ok.ru/videoembed/${okMatch[1]}`,
    };
  }

  // Vimeo
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return {
      mode: "embed",
      targetUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?dnt=1`,
    };
  }

  // Google Drive
  const driveMatch = trimmed.match(/(?:id=|\/d\/|file\/d\/|open\?id=)([\w-]{25,})/);
  if (driveMatch && trimmed.includes("drive.")) {
    const fileId = driveMatch[1];
    const previewUrl = `https://drive.google.com/file/d/${fileId}/preview`;
    if (mediaType === "audio") {
      return {
        mode: "stream",
        targetUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
        embedFallbackUrl: previewUrl,
        needsProbe: true,
      };
    }
    return {
      mode: "embed",
      targetUrl: previewUrl,
    };
  }

  // Validate HTTP/HTTPS URL before signing
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      return null;
    }
  } catch {
    return null;
  }

  // Dropbox direct raw stream
  if (trimmed.includes("dropbox.com")) {
    const direct = trimmed
      .replace("dl=0", "raw=1")
      .replace("www.dropbox.com", "dl.dropboxusercontent.com");
    return { mode: "stream", targetUrl: direct };
  }

  // OneDrive direct stream
  if (trimmed.includes("onedrive.live.com")) {
    const direct = trimmed
      .replace("redir?", "download?")
      .replace("view.aspx?", "download.aspx?");
    return { mode: "stream", targetUrl: direct };
  }

  // HLS playlist (.m3u8) - preserve direct URL so relative segments resolve
  if (isHlsStreamUrl(trimmed)) {
    return { mode: "stream", targetUrl: trimmed, isHls: true };
  }

  // Known embed player pages
  if (isLikelyEmbedUrl(trimmed)) {
    return { mode: "embed", targetUrl: trimmed };
  }

  // Direct MP4/MP3/WebM/OGG/M4A file
  if (isDirectMediaExtension(trimmed)) {
    return { mode: "stream", targetUrl: trimmed };
  }

  // Unknown extensionless URL: probe content-type quickly before choosing stream vs embed
  return {
    mode: "stream",
    targetUrl: trimmed,
    embedFallbackUrl: trimmed,
    needsProbe: true,
  };
}

async function probeIsHtmlOrUnavailable(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Range: "bytes=0-0",
        Accept: "*/*",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    if (!res.ok && res.status !== 206) {
      return true;
    }
    return ct.includes("text/html") || ct.includes("application/xhtml");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function signMediaToken(payload: { url: string; mediaType: "video" | "audio"; exp: number }): string {
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

function verifyMediaToken(
  token: string
): { url: string; mediaType: "video" | "audio"; exp: number } | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SIGNING_SECRET).update(data).digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (!parsed?.url || typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const parsedUrl = new URL(parsed.url);
    if (
      (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") ||
      isPrivateOrBlockedHost(parsedUrl.hostname)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

app.post("/api/media/token", async (req: Request, res: Response) => {
  const { url, mediaType } = req.body || {};
  const kind: "video" | "audio" = mediaType === "audio" ? "audio" : "video";

  if (!url || typeof url !== "string" || url.trim().length === 0) {
    res.status(400).json({ error: "URL requerida" });
    return;
  }

  const normalized = normalizeServerSource(url, kind);
  if (!normalized) {
    res.status(400).json({ error: "Enlace de medio no válido o bloqueado por seguridad" });
    return;
  }

  if (normalized.mode === "embed") {
    res.json({
      mode: "embed",
      embedUrl: normalized.targetUrl,
    });
    return;
  }

  if (normalized.isHls) {
    res.json({
      mode: "stream",
      streamUrl: normalized.targetUrl,
      directFallbackUrl: normalized.targetUrl,
      isHls: true,
    });
    return;
  }

  if (normalized.needsProbe && normalized.embedFallbackUrl) {
    const isHtml = await probeIsHtmlOrUnavailable(normalized.targetUrl);
    if (isHtml) {
      res.json({
        mode: "embed",
        embedUrl: normalized.embedFallbackUrl,
      });
      return;
    }
  }

  const token = signMediaToken({
    url: normalized.targetUrl,
    mediaType: kind,
    exp: Date.now() + TOKEN_TTL_MS,
  });

  res.json({
    mode: "stream",
    streamUrl: `/api/media/stream?token=${encodeURIComponent(token)}`,
    directFallbackUrl: normalized.targetUrl,
    embedFallbackUrl: normalized.embedFallbackUrl || undefined,
    expiresInSeconds: Math.floor(TOKEN_TTL_MS / 1000),
  });
});

app.get("/api/media/stream", async (req: Request, res: Response) => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  const verified = verifyMediaToken(token);

  if (!verified) {
    res.status(403).json({ error: "Enlace temporal expirado o inválido" });
    return;
  }

  const controller = new AbortController();
  let clientClosed = false;
  let activeStream: Readable | null = null;

  const cleanup = () => {
    clientClosed = true;
    controller.abort();
    if (activeStream && !activeStream.destroyed) {
      activeStream.destroy();
    }
  };

  req.on("aborted", cleanup);
  res.on("close", cleanup);

  const connectTimeout = setTimeout(() => {
    if (!res.headersSent) {
      controller.abort();
    }
  }, 20000);

  try {
    const headers: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "*/*",
      "Accept-Encoding": "identity",
    };
    if (req.headers.range) {
      headers["Range"] = String(req.headers.range);
    }

    const upstream = await fetch(verified.url, {
      method: "GET",
      headers,
      redirect: "follow",
      signal: controller.signal,
    });
    clearTimeout(connectTimeout);

    if (clientClosed) {
      try {
        await upstream.body?.cancel();
      } catch {
        // ignore
      }
      return;
    }

    if (upstream.status === 416) {
      const cr = upstream.headers.get("content-range");
      if (cr) res.setHeader("Content-Range", cr);
      res.status(416).end();
      return;
    }

    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).json({ error: "No se pudo obtener el flujo multimedia" });
      return;
    }

    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType && upstreamType.toLowerCase().includes("text/html")) {
      try {
        await upstream.body?.cancel();
      } catch {
        // ignore
      }
      res.status(415).json({ error: "La fuente devolvió HTML en lugar de flujo multimedia" });
      return;
    }

    res.status(upstream.status);

    const safeType = inferMimeType(verified.url, upstreamType, verified.mediaType);
    res.setHeader("Content-Type", safeType);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) res.setHeader("Content-Length", contentLength);

    const contentRange = upstream.headers.get("content-range");
    if (contentRange) res.setHeader("Content-Range", contentRange);

    const acceptRanges = upstream.headers.get("accept-ranges");
    res.setHeader("Accept-Ranges", acceptRanges || "bytes");

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    activeStream = nodeStream;

    nodeStream.on("error", (err: any) => {
      if (clientClosed || err?.name === "AbortError" || err?.code === "ERR_STREAM_PREMATURE_CLOSE") {
        return;
      }
      console.warn("[AuraCine MediaStream] Stream interrupted:", err?.message);
      if (!res.headersSent) {
        res.status(502).end();
      } else if (!res.writableEnded) {
        res.end();
      }
    });

    nodeStream.pipe(res);
  } catch (err: any) {
    clearTimeout(connectTimeout);
    if (clientClosed || err?.name === "AbortError") {
      return;
    }
    console.error("[AuraCine MediaStream] Proxy error:", err?.message);
    if (!res.headersSent) {
      res.status(502).json({ error: "Error de conexión con la fuente multimedia" });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

// ---------------------------------------------------------------------------
// Real Cover Poster Finder (TVMaze, iTunes, Jikan, Deezer) — Zero Paid Key
// ---------------------------------------------------------------------------

interface CoverResultItem {
  url: string;
  thumbnailUrl?: string;
  title: string;
  source: string;
  year?: string;
  subtitle?: string;
  aspect?: "portrait" | "square" | "landscape";
}

function getSharedGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.length <= 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function isSafeExternalImageUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (isPrivateOrBlockedHost(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "StreamFlow-AuraCine/1.3",
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchItunesCovers(
  query: string,
  media: "movie" | "tvShow" | "music"
): Promise<CoverResultItem[]> {
  const entity =
    media === "music" ? "song" : media === "tvShow" ? "tvSeason" : "movie";
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    query
  )}&entity=${entity}&limit=8`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data?.results)) return [];

  const results: CoverResultItem[] = [];
  for (const item of data.results) {
    const art100 = item?.artworkUrl100;
    if (!isSafeExternalImageUrl(art100)) continue;
    const highRes = art100
      .replace(/100x100bb\.(jpg|png)/i, media === "music" ? "600x600bb.$1" : "600x900bb.$1");
    const yearRaw = typeof item.releaseDate === "string" ? item.releaseDate.slice(0, 4) : "";
    results.push({
      url: highRes,
      thumbnailUrl: art100.replace(/100x100bb/i, "300x300bb"),
      title: String(item.trackName || item.collectionName || query),
      subtitle:
        media === "music"
          ? String(item.artistName || item.collectionName || "")
          : String(item.primaryGenreName || ""),
      year: /^\d{4}$/.test(yearRaw) ? yearRaw : undefined,
      source: "iTunes",
      aspect: media === "music" ? "square" : "portrait",
    });
  }
  return results;
}

async function searchTvmazeCovers(query: string): Promise<CoverResultItem[]> {
  const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data)) return [];
  const results: CoverResultItem[] = [];
  for (const entry of data.slice(0, 6)) {
    const show = entry?.show;
    const orig = show?.image?.original || show?.image?.medium;
    if (!isSafeExternalImageUrl(orig)) continue;
    const yearRaw = typeof show?.premiered === "string" ? show.premiered.slice(0, 4) : "";
    results.push({
      url: orig.replace(/^http:/, "https:"),
      thumbnailUrl: (show?.image?.medium || orig).replace(/^http:/, "https:"),
      title: String(show?.name || query),
      subtitle: Array.isArray(show?.genres) ? show.genres.slice(0, 2).join(" · ") : "Serie",
      year: /^\d{4}$/.test(yearRaw) ? yearRaw : undefined,
      source: "TVMaze",
      aspect: "portrait",
    });
  }
  return results;
}

async function searchJikanCovers(query: string): Promise<CoverResultItem[]> {
  const url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(query)}&limit=6&sfw=true`;
  const data = await fetchJsonWithTimeout(url, 5500);
  if (!Array.isArray(data?.data)) return [];
  const results: CoverResultItem[] = [];
  for (const anime of data.data) {
    const imgUrl =
      anime?.images?.webp?.large_image_url ||
      anime?.images?.jpg?.large_image_url ||
      anime?.images?.jpg?.image_url;
    if (!isSafeExternalImageUrl(imgUrl)) continue;
    results.push({
      url: imgUrl,
      thumbnailUrl:
        anime?.images?.webp?.image_url || anime?.images?.jpg?.image_url || imgUrl,
      title: String(anime?.title || query),
      subtitle: String(anime?.type || "Anime"),
      year: anime?.year ? String(anime.year) : undefined,
      source: "Jikan",
      aspect: "portrait",
    });
  }
  return results;
}

async function searchDeezerCovers(query: string): Promise<CoverResultItem[]> {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=6`;
  const data = await fetchJsonWithTimeout(url);
  if (!Array.isArray(data?.data)) return [];
  const results: CoverResultItem[] = [];
  for (const track of data.data) {
    const cover =
      track?.album?.cover_xl || track?.album?.cover_big || track?.album?.cover_medium;
    if (!isSafeExternalImageUrl(cover)) continue;
    results.push({
      url: cover.replace(/^http:/, "https:"),
      thumbnailUrl: (track?.album?.cover_medium || cover).replace(/^http:/, "https:"),
      title: String(track?.title || query),
      subtitle: String(track?.artist?.name || track?.album?.title || "Música"),
      source: "Deezer",
      aspect: "square",
    });
  }
  return results;
}

async function runCoverQueries(
  query: string,
  contentType: "movie" | "series" | "music" | "anime"
): Promise<CoverResultItem[]> {
  const tasks: Promise<CoverResultItem[]>[] = [];
  if (contentType === "music") {
    tasks.push(searchItunesCovers(query, "music"), searchDeezerCovers(query));
  } else if (contentType === "anime") {
    tasks.push(searchJikanCovers(query), searchTvmazeCovers(query), searchItunesCovers(query, "tvShow"));
  } else if (contentType === "series") {
    tasks.push(searchTvmazeCovers(query), searchItunesCovers(query, "tvShow"), searchJikanCovers(query));
  } else {
    tasks.push(searchItunesCovers(query, "movie"), searchTvmazeCovers(query), searchJikanCovers(query));
  }

  const settled = await Promise.all(tasks);
  const flat = settled.flat();
  const seen = new Set<string>();
  const deduped: CoverResultItem[] = [];
  for (const item of flat) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      deduped.push(item);
    }
  }
  return deduped.slice(0, 16);
}

app.post("/api/media/search-covers", async (req: Request, res: Response) => {
  const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const rawType = typeof req.body?.type === "string" ? req.body.type.toLowerCase() : "movie";
  const category = typeof req.body?.category === "string" ? req.body.category.toLowerCase() : "";

  if (!rawTitle || rawTitle.length > 180) {
    res.status(400).json({ error: "Escribe un título válido para buscar portadas." });
    return;
  }

  const resolvedType: "movie" | "series" | "music" | "anime" =
    rawType === "music" || category.includes("música") || category.includes("musica")
      ? "music"
      : category.includes("anime")
      ? "anime"
      : rawType === "series"
      ? "series"
      : "movie";

  try {
    let results = await runCoverQueries(rawTitle, resolvedType);
    let normalizedQuery = rawTitle;

    // If few results, ask Gemini Helium for the official English/international title
    if (results.length < 3) {
      const ai = getSharedGeminiClient();
      if (ai) {
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-helium",
            input: `Convierte este título de ${resolvedType} en su nombre oficial más conocido para buscar su portada internacional: "${rawTitle}". Responde en JSON.`,
            store: false,
            generation_config: { thinking_level: "minimal" },
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  query: { type: "string", description: "Título oficial corto en inglés o idioma original." },
                },
                required: ["query"],
              },
            },
          });
          const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
          if (
            typeof parsed.query === "string" &&
            parsed.query.trim() &&
            parsed.query.trim().toLowerCase() !== rawTitle.toLowerCase()
          ) {
            normalizedQuery = parsed.query.trim();
            const extra = await runCoverQueries(normalizedQuery, resolvedType);
            const seen = new Set(results.map((r) => r.url));
            extra.forEach((item) => {
              if (!seen.has(item.url)) {
                seen.add(item.url);
                results.push(item);
              }
            });
            results = results.slice(0, 16);
          }
        } catch {
          // Ignore normalization failures; keep direct hits
        }
      }
    }

    res.json({
      success: true,
      queryUsed: normalizedQuery,
      results,
    });
  } catch (err: any) {
    console.warn("[StreamFlow Covers] Error:", err?.message);
    res.status(502).json({ error: "No se pudieron consultar portadas en este momento." });
  }
});

// ---------------------------------------------------------------------------
// AI Metadata & Recommendations Routes (Interactions API + gemini-helium)
// ---------------------------------------------------------------------------

function generateSmartFallbackMetadata(rawTitle: string) {
  const cleanTitle = rawTitle.trim();
  const lower = cleanTitle.toLowerCase();

  let category: string = "Movies";
  let type: "movie" | "series" | "music" = "movie";
  let tags: string[] = ["Drama", "Suspenso", "Acción"];

  if (
    lower.includes("mp3") ||
    lower.includes("audio") ||
    lower.includes("music") ||
    lower.includes("canción") ||
    lower.includes("cancion") ||
    lower.includes("remix") ||
    lower.includes("soundtrack") ||
    lower.includes("ost") ||
    lower.includes("album")
  ) {
    category = "Música";
    type = "music";
    tags = ["Música", "Audio HD", "Banda Sonora"];
  } else if (
    lower.includes("anime") ||
    lower.includes("titan") ||
    lower.includes("piece") ||
    lower.includes("naruto") ||
    lower.includes("shippuden") ||
    lower.includes("jujutsu") ||
    lower.includes("kimetsu") ||
    lower.includes("bleach") ||
    lower.includes("hero academia") ||
    lower.includes("dragon ball") ||
    lower.includes("ghibli")
  ) {
    category = "Anime";
    type = "series";
    tags = ["Anime", "Acción", "Fantasía", "Aventura"];
  } else if (
    lower.includes("dorama") ||
    lower.includes("k-drama") ||
    lower.includes("corea") ||
    lower.includes("squid") ||
    lower.includes("glory")
  ) {
    category = "Doramas";
    type = "series";
    tags = ["Dorama", "Romance", "Drama"];
  } else if (
    lower.includes("temporada") ||
    lower.includes("season") ||
    lower.includes("serie") ||
    lower.includes("capitulo") ||
    lower.includes("breaking bad") ||
    lower.includes("stranger things")
  ) {
    category = "Series";
    type = "series";
    tags = ["Serie de TV", "Drama", "Misterio"];
  } else if (lower.includes("documental") || lower.includes("planeta") || lower.includes("cosmos")) {
    category = "Documentales";
    type = "movie";
    tags = ["Documental", "Naturaleza", "Ciencia"];
  } else if (lower.includes("disney") || lower.includes("pixar") || lower.includes("animac")) {
    category = "Animación";
    type = "movie";
    tags = ["Animación", "Familiar", "Aventura"];
  }

  const description =
    type === "music"
      ? `"${cleanTitle}" es una pista seleccionada para disfrutar en alta fidelidad dentro del reproductor musical de StreamFlow · AuraCine.`
      : `"${cleanTitle}" es una producción destacada con narrativa envolvente y cuidada dirección, lista para reproducir en StreamFlow · AuraCine.`;

  return {
    title: cleanTitle,
    description,
    category,
    type,
    year: "",
    tags,
    suggestedPosterKeyword: cleanTitle.replace(/[^a-zA-Z0-9 ]/g, "").trim(),
  };
}

app.post("/api/ai/metadata", async (req: Request, res: Response) => {
  const { title } = req.body || {};
  if (!title || !String(title).trim()) {
    res.status(400).json({ error: "El título es requerido." });
    return;
  }

  const titleQuery = String(title).trim().slice(0, 180);
  const ai = getSharedGeminiClient();

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "Eres un catalogador experto de cine, series, anime y música para StreamFlow · AuraCine. Responde siempre en español con datos reales y sin spoilers mayores.",
        input: `Analiza el título "${titleQuery}" y devuelve su ficha estructurada con título oficial, sinopsis breve en español (máximo 2 párrafos cortos), categoría exacta, tipo (movie, series o music), año de estreno (solo 4 dígitos si se conoce), etiquetas y palabra clave en inglés para buscar portada.`,
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              category: {
                type: "string",
                enum: [
                  "Movies",
                  "Series",
                  "Música",
                  "Anime",
                  "Doramas",
                  "Documentales",
                  "Animación",
                ],
              },
              type: { type: "string", enum: ["movie", "series", "music"] },
              year: { type: "string" },
              tags: { type: "array", items: { type: "string" } },
              suggestedPosterKeyword: { type: "string" },
            },
            required: ["title", "description", "category", "type", "tags"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      const validCategories = [
        "Movies",
        "Series",
        "Música",
        "Anime",
        "Doramas",
        "Documentales",
        "Animación",
      ];
      const category = validCategories.includes(parsed.category) ? parsed.category : "Movies";
      const type: "movie" | "series" | "music" =
        parsed.type === "music" || category === "Música"
          ? "music"
          : parsed.type === "series" ||
            category === "Series" ||
            category === "Doramas" ||
            category === "Anime"
          ? "series"
          : "movie";

      res.json({
        success: true,
        source: "gemini-helium",
        data: {
          title: String(parsed.title || titleQuery).slice(0, 200),
          description: String(parsed.description || "").slice(0, 3000),
          category,
          type,
          year: typeof parsed.year === "string" && /^\d{4}$/.test(parsed.year.trim()) ? parsed.year.trim() : "",
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.filter((t: unknown): t is string => typeof t === "string").slice(0, 10)
            : ["Cine"],
          suggestedPosterKeyword: String(parsed.suggestedPosterKeyword || titleQuery).slice(0, 120),
        },
      });
      return;
    } catch (err: any) {
      console.warn("[StreamFlow Server] Gemini metadata error, using fallback:", err?.message);
    }
  }

  res.json({
    success: true,
    source: "fallback",
    data: generateSmartFallbackMetadata(titleQuery),
  });
});

app.post("/api/ai/recommendations", async (req: Request, res: Response) => {
  const { query: userQuery, catalog } = req.body || {};
  if (!userQuery || !String(userQuery).trim()) {
    res.status(400).json({ error: "Escribe qué te gustaría ver o escuchar." });
    return;
  }

  const queryClean = String(userQuery).trim().slice(0, 240);
  const catalogItems = Array.isArray(catalog) ? catalog.slice(0, 120) : [];
  const ai = getSharedGeminiClient();

  if (ai && catalogItems.length > 0) {
    try {
      const compactCatalog = catalogItems.map((c: any) => ({
        id: String(c.id || ""),
        title: String(c.title || ""),
        category: String(c.category || ""),
        type: String(c.type || ""),
        year: c.year ? String(c.year) : undefined,
        artist: c.artist ? String(c.artist) : undefined,
        tags: Array.isArray(c.tags) ? c.tags.slice(0, 5) : [],
        description: String(c.description || "").slice(0, 110),
      }));

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "Eres el recomendador inteligente de StreamFlow · AuraCine. SOLO recomienda títulos cuyos IDs estén exactamente en el catálogo proporcionado. Responde en español, cercano y conciso.",
        input: `El usuario busca: "${queryClean}".\nCatálogo real disponible:\n${JSON.stringify(
          compactCatalog
        )}`,
        store: false,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              recommendationText: { type: "string" },
              matchedItemIds: { type: "array", items: { type: "string" } },
            },
            required: ["recommendationText", "matchedItemIds"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || "{}");
      const validIds = new Set(compactCatalog.map((c) => c.id));
      const matched = Array.isArray(parsed.matchedItemIds)
        ? parsed.matchedItemIds.filter((id: unknown): id is string => typeof id === "string" && validIds.has(id)).slice(0, 8)
        : [];

      res.json({
        success: true,
        source: "gemini-helium",
        data: {
          recommendationText:
            String(parsed.recommendationText || "Estas opciones encajan muy bien con lo que buscas."),
          matchedItemIds: matched,
        },
      });
      return;
    } catch (err: any) {
      console.warn("[StreamFlow Server] Gemini recommendations failed:", err?.message);
    }
  }

  const queryLower = queryClean
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const keywords = queryLower.split(/\s+/).filter((w: string) => w.length > 2);

  const scored = catalogItems.map((c: any) => {
    let score = 0;
    const text = `${c.title} ${c.artist || ""} ${c.description || ""} ${c.category} ${c.year || ""} ${(c.tags || []).join(" ")}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    keywords.forEach((kw: string) => {
      if (text.includes(kw)) score += 1;
    });
    return { id: c.id, score };
  });

  scored.sort((a: any, b: any) => b.score - a.score);
  const bestMatches = scored.filter((s: any) => s.score > 0).slice(0, 6);
  const matchedItemIds =
    bestMatches.length > 0
      ? bestMatches.map((m: any) => m.id)
      : catalogItems.slice(0, 4).map((c: any) => c.id);

  res.json({
    success: true,
    source: "catalog-match",
    data: {
      recommendationText:
        bestMatches.length > 0
          ? `Encontramos estas coincidencias en StreamFlow para "${queryClean}":`
          : `No encontramos una coincidencia exacta para "${queryClean}", pero te sugerimos estos destacados:`,
      matchedItemIds,
    },
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    app.use((req, res, next) => {
      if (req.url.startsWith("/src/") || req.url === "/" || req.url.endsWith(".html")) {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      }
      next();
    });
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, host: "0.0.0.0", port: Number(PORT) },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(
      "/assets",
      express.static(path.join(distDir, "assets"), {
        maxAge: "30d",
        immutable: true,
      })
    );
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(Number(PORT), "0.0.0.0", () => {
    console.log(`[AuraCine] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
