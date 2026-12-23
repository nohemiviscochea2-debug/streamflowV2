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

const DEFAULT_ALLOWED_ORIGINS = new Set<string>([
  "https://streamflow.edgeone.dev",
  "https://www.streamflow.edgeone.dev",
  "https://localhost",
  "capacitor://localhost",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function normalizeOriginString(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:" && parsed.protocol !== "capacitor:") {
      return null;
    }
    return parsed.protocol === "capacitor:"
      ? `${parsed.protocol}//${parsed.host}`
      : parsed.origin;
  } catch {
    return null;
  }
}

function getAllowedOriginsSet(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const envList = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((v) => normalizeOriginString(v))
    .filter((v): v is string => Boolean(v));
  envList.forEach((o) => allowed.add(o));

  if (process.env.APP_URL) {
    const appOrigin = normalizeOriginString(process.env.APP_URL);
    if (appOrigin) allowed.add(appOrigin);
  }
  return allowed;
}

function isAllowedOrigin(origin: string | undefined, reqHost?: string): boolean {
  if (!origin) return false;
  const normalized = normalizeOriginString(origin);
  if (!normalized) return false;

  const allowed = getAllowedOriginsSet();
  if (allowed.has(normalized)) return true;

  try {
    const parsed = new URL(normalized);
    // Allow same-origin requests matching the server host header
    if (reqHost && parsed.host.toLowerCase() === reqHost.toLowerCase()) {
      return true;
    }
    // Allow AI Studio preview deployments
    if (parsed.protocol === "https:" && /^ais-[a-z0-9-]+\.run\.app$/i.test(parsed.hostname)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function resolveRequestOrigin(req: Request): string | null {
  const reqHost = typeof req.headers.host === "string" ? req.headers.host : undefined;
  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
  if (originHeader) {
    return isAllowedOrigin(originHeader, reqHost) ? originHeader : null;
  }

  const refererHeader = typeof req.headers.referer === "string" ? req.headers.referer.trim() : "";
  if (refererHeader) {
    const refOrigin = normalizeOriginString(refererHeader);
    if (refOrigin && isAllowedOrigin(refOrigin, reqHost)) {
      return refOrigin;
    }
    return null;
  }

  // Same-origin browser navigation/fetch without Origin header
  if (req.headers["sec-fetch-site"] === "same-origin" && reqHost) {
    return `https://${reqHost}`;
  }
  return null;
}

app.use((req, res, next) => {
  res.setHeader("Vary", "Origin");
  const reqHost = typeof req.headers.host === "string" ? req.headers.host : undefined;
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, false);
        return;
      }
      callback(null, isAllowedOrigin(origin, reqHost));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Range"],
    exposedHeaders: ["Content-Range", "Accept-Ranges", "Content-Length", "Content-Type"],
  })(req, res, next);
});

app.use(express.json({ limit: "10mb" }));

function requireAllowedOrigin(req: Request, res: Response, next: () => void) {
  // Signed stream requests are fetched directly by <video>/<audio> elements which may omit Origin
  if (req.path === "/stream" && typeof req.query?.token === "string" && req.query.token.length > 0) {
    next();
    return;
  }
  if (req.method === "OPTIONS") {
    const allowed = resolveRequestOrigin(req);
    if (!allowed) {
      res.status(403).json({ error: "Origen no autorizado." });
      return;
    }
    next();
    return;
  }
  const hasOriginOrReferer = Boolean(req.headers.origin || req.headers.referer);
  const allowed = resolveRequestOrigin(req);
  if (allowed) {
    next();
    return;
  }
  // Block unauthorized cross-origin or unverified external requests
  if (hasOriginOrReferer || req.baseUrl === "/api/ai") {
    res.status(403).json({ error: "Origen no autorizado." });
    return;
  }
  next();
}

app.use("/api/ai", requireAllowedOrigin);
app.use("/api/media", requireAllowedOrigin);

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
// SSRF-Safe Broken Link Checker for Admin Panel
// ---------------------------------------------------------------------------

app.post("/api/media/check-link", async (req: Request, res: Response) => {
  const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  const mediaType: "video" | "audio" | "image" =
    req.body?.mediaType === "audio"
      ? "audio"
      : req.body?.mediaType === "image"
      ? "image"
      : "video";

  if (!rawUrl) {
    res.json({ status: "broken", detail: "Enlace vacío" });
    return;
  }

  let candidate = rawUrl;
  const iframeSrcMatch = candidate.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeSrcMatch) {
    candidate = iframeSrcMatch[1].trim();
  }

  if (candidate.startsWith("data:image/")) {
    res.json({ status: "ok", detail: "Imagen incrustada válida" });
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      res.json({ status: "broken", detail: "Protocolo no soportado" });
      return;
    }
    if (isPrivateOrBlockedHost(parsed.hostname)) {
      res.json({ status: "broken", detail: "Host privado o bloqueado" });
      return;
    }
  } catch {
    res.json({ status: "broken", detail: "Formato de URL inválido" });
    return;
  }

  // Known embed/iframe players frequently block automated HEAD probes; classify honestly
  if (
    mediaType !== "image" &&
    (isLikelyEmbedUrl(candidate) ||
      /youtu\.?be|vimeo\.com|dailymotion\.com|ok\.ru|drive\.google\.com/i.test(parsed.hostname))
  ) {
    res.json({ status: "embed", detail: `Reproductor externo (${parsed.hostname})` });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    let upstream = await fetch(candidate, {
      method: "HEAD",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "*/*",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (upstream.status === 405 || upstream.status === 403 || upstream.status === 400) {
      upstream = await fetch(candidate, {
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
      try {
        await upstream.body?.cancel();
      } catch {
        // ignore
      }
    }

    const ct = (upstream.headers.get("content-type") || "").toLowerCase();

    if (upstream.status === 404 || upstream.status === 410 || upstream.status >= 500) {
      res.json({
        status: "broken",
        httpStatus: upstream.status,
        contentType: ct,
        detail: `Error HTTP ${upstream.status}`,
      });
      return;
    }

    if (upstream.status === 401 || upstream.status === 403 || upstream.status === 429) {
      res.json({
        status: "warning",
        httpStatus: upstream.status,
        contentType: ct,
        detail: `Protegido o restringido (HTTP ${upstream.status})`,
      });
      return;
    }

    if (mediaType === "image" && ct && !ct.includes("image")) {
      res.json({
        status: "broken",
        httpStatus: upstream.status,
        contentType: ct,
        detail: `No es imagen (${ct.split(";")[0]})`,
      });
      return;
    }

    if (mediaType !== "image" && ct.includes("text/html")) {
      res.json({
        status: "warning",
        httpStatus: upstream.status,
        contentType: ct,
        detail: "Devuelve página HTML (verifica si requiere embed)",
      });
      return;
    }

    res.json({
      status: "ok",
      httpStatus: upstream.status,
      contentType: ct.split(";")[0] || undefined,
      detail: `OK (HTTP ${upstream.status})`,
    });
  } catch (err: any) {
    res.json({
      status: "warning",
      detail: err?.name === "AbortError" ? "Tiempo agotado al verificar" : "No se pudo verificar desde servidor",
    });
  } finally {
    clearTimeout(timer);
  }
});

// ---------------------------------------------------------------------------
// Real Cover Poster Finder (TVMaze, iTunes, Jikan, Deezer, Wikipedia)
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

function normalizeServerText(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanServerQuery(raw: string): string {
  let q = raw.trim().replace(/[\[\(][^\]\)]*[\]\)]/g, " ");
  q = q.replace(
    /\b(4k|uhd|hdr|1080p|720p|hd|fhd|latino|castellano|sub|subtitulado|mp3|flac|official|oficial|video|audio|lyric|lyrics|remastered|pelicula|completa|temporada\s*\d+|season\s*\d+)\b/gi,
    " "
  );
  q = q.replace(/\s{2,}/g, " ").trim();
  return q.length >= 2 ? q : raw.trim();
}

function scoreServerCover(
  item: CoverResultItem,
  query: string,
  resolvedType: "movie" | "series" | "music" | "anime"
): number {
  const qNorm = normalizeServerText(query);
  const tNorm = normalizeServerText(item.title);
  let score = 0;
  if (tNorm === qNorm) score += 100;
  else if (tNorm.startsWith(qNorm)) score += 75;
  else if (tNorm.includes(qNorm)) score += 52;
  else {
    const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);
    const cTokens = new Set(tNorm.split(" ").filter((t) => t.length >= 2));
    const hits = qTokens.filter((t) => cTokens.has(t)).length;
    if (qTokens.length > 0) score += Math.round((hits / qTokens.length) * 45);
  }
  if (resolvedType === "music" && item.aspect === "square") score += 15;
  if (resolvedType !== "music" && item.aspect === "portrait") score += 15;
  if (resolvedType === "anime" && item.source === "Jikan") score += 16;
  if (resolvedType === "series" && item.source === "TVMaze") score += 12;
  if (resolvedType === "movie" && item.source === "iTunes") score += 12;
  return score;
}

function extractJsonObject(rawText: string): any | null {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if model returned fenced JSON with search grounding
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // continue
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractInteractionSources(interaction: any): { title: string; url: string }[] {
  const out: { title: string; url: string }[] = [];
  const seen = new Set<string>();
  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  for (const part of outputs) {
    if (part?.type !== "text" || !Array.isArray(part.annotations)) continue;
    for (const a of part.annotations) {
      if (a?.type === "url_citation" && typeof a.url === "string" && !seen.has(a.url)) {
        seen.add(a.url);
        out.push({ title: String(a.title || a.url), url: a.url });
      }
    }
  }
  return out.slice(0, 6);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "StreamFlow-AuraCine/1.4",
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
  )}&entity=${entity}&limit=10&country=mx`;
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
  for (const entry of data.slice(0, 8)) {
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
  const url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(query)}&limit=8&sfw=true`;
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
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`;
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

async function searchWikipediaCovers(query: string): Promise<CoverResultItem[]> {
  const searchUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=3&format=json`;
  const searchData = await fetchJsonWithTimeout(searchUrl, 4000);
  const hits: any[] = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  if (hits.length === 0) return [];
  const results: CoverResultItem[] = [];
  await Promise.all(
    hits.slice(0, 2).map(async (hit) => {
      const pageTitle = String(hit?.title || "").trim();
      if (!pageTitle) return;
      const summary = await fetchJsonWithTimeout(
        `https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`,
        4000
      );
      const imgUrl = summary?.originalimage?.source || summary?.thumbnail?.source;
      if (
        isSafeExternalImageUrl(imgUrl) &&
        /\.(jpe?g|png|webp)(\?|$)/i.test(imgUrl) &&
        !imgUrl.includes("svg")
      ) {
        results.push({
          url: imgUrl,
          thumbnailUrl: isSafeExternalImageUrl(summary?.thumbnail?.source)
            ? summary.thumbnail.source
            : imgUrl,
          title: String(summary?.title || pageTitle),
          subtitle: "Wikipedia ES",
          source: "Wikipedia",
          aspect: "portrait",
        });
      }
    })
  );
  return results;
}

async function runCoverQueries(
  query: string,
  contentType: "movie" | "series" | "music" | "anime",
  sourceFilter = "all"
): Promise<CoverResultItem[]> {
  const tasks: Promise<CoverResultItem[]>[] = [];
  if (sourceFilter === "music" || (sourceFilter === "all" && contentType === "music")) {
    tasks.push(searchItunesCovers(query, "music"), searchDeezerCovers(query));
  } else if (sourceFilter === "anime") {
    tasks.push(searchJikanCovers(query), searchTvmazeCovers(query));
  } else if (sourceFilter === "cinema") {
    tasks.push(
      searchItunesCovers(query, "movie"),
      searchItunesCovers(query, "tvShow"),
      searchTvmazeCovers(query),
      searchWikipediaCovers(query)
    );
  } else if (contentType === "anime") {
    tasks.push(
      searchJikanCovers(query),
      searchTvmazeCovers(query),
      searchItunesCovers(query, "tvShow"),
      searchWikipediaCovers(query)
    );
  } else if (contentType === "series") {
    tasks.push(
      searchTvmazeCovers(query),
      searchItunesCovers(query, "tvShow"),
      searchJikanCovers(query),
      searchWikipediaCovers(query)
    );
  } else {
    tasks.push(
      searchItunesCovers(query, "movie"),
      searchTvmazeCovers(query),
      searchJikanCovers(query),
      searchWikipediaCovers(query)
    );
  }

  const settled = await Promise.all(tasks);
  const flat = settled.flat();
  const seen = new Set<string>();
  const scored: { item: CoverResultItem; score: number }[] = [];
  for (const item of flat) {
    const cleanUrl = item.url.replace(/^http:/, "https:");
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    scored.push({
      item: { ...item, url: cleanUrl },
      score: scoreServerCover(item, query, contentType),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 20).map((s) => s.item);
}

app.post("/api/media/search-covers", async (req: Request, res: Response) => {
  const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const rawType = typeof req.body?.type === "string" ? req.body.type.toLowerCase() : "movie";
  const category = typeof req.body?.category === "string" ? req.body.category.toLowerCase() : "";
  const sourceFilter =
    typeof req.body?.sourceFilter === "string" ? req.body.sourceFilter.toLowerCase() : "all";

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

  const cleanedTitle = cleanServerQuery(rawTitle);

  try {
    let results = await runCoverQueries(cleanedTitle, resolvedType, sourceFilter);
    let normalizedQuery = cleanedTitle;

    // If few results, ask Gemini Helium for the official international title using Google Search grounding
    if (results.length < 4) {
      const ai = getSharedGeminiClient();
      if (ai) {
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-helium",
            input: `Encuentra el título oficial más conocido en inglés o idioma original para buscar la portada real de "${rawTitle}" (tipo: ${resolvedType}). Responde ÚNICAMENTE con un JSON válido: {"query":"título oficial corto"}`,
            tools: [{ type: "google_search" }],
            store: false,
            generation_config: { thinking_level: "low" },
          });
          const parsed = extractJsonObject(interaction.output_text || "");
          if (
            parsed &&
            typeof parsed.query === "string" &&
            parsed.query.trim() &&
            parsed.query.trim().toLowerCase() !== cleanedTitle.toLowerCase()
          ) {
            normalizedQuery = parsed.query.trim();
            const extra = await runCoverQueries(normalizedQuery, resolvedType, sourceFilter);
            const seen = new Set(results.map((r) => r.url));
            extra.forEach((item) => {
              if (!seen.has(item.url)) {
                seen.add(item.url);
                results.push(item);
              }
            });
            results = results
              .map((item) => ({ item, score: scoreServerCover(item, normalizedQuery, resolvedType) }))
              .sort((a, b) => b.score - a.score)
              .slice(0, 20)
              .map((x) => x.item);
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
// Grounded AI Metadata & Recommendations Routes (Interactions API + gemini-helium)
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
      const validCategories = [
        "Movies",
        "Series",
        "Música",
        "Anime",
        "Doramas",
        "Documentales",
        "Animación",
      ];

      // Use Google Search grounding for real, up-to-date catalog accuracy
      let interaction: any;
      let isGrounded = false;
      try {
        interaction = await ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Eres el catalogador experto de StreamFlow · AuraCine. Usa Google Search para verificar el título oficial, año real, categoría exacta y sinopsis real en español (sin spoilers mayores). Responde ÚNICAMENTE con un objeto JSON válido sin texto extra.",
          input: `Verifica en catálogos reales el título "${titleQuery}" y devuelve un JSON con exactamente estas claves:
{
  "title": "título oficial más conocido en español o internacional",
  "description": "sinopsis real en español, 2 a 4 oraciones sin spoilers",
  "category": "uno de: Movies | Series | Música | Anime | Doramas | Documentales | Animación",
  "type": "uno de: movie | series | music",
  "year": "año real de estreno de 4 dígitos o cadena vacía",
  "tags": ["entre 3 y 6 etiquetas o géneros reales en español"],
  "suggestedPosterKeyword": "título oficial exacto en inglés o idioma original para buscar su portada"
}`,
          tools: [{ type: "google_search" }],
          store: false,
          generation_config: { thinking_level: "low" },
        });
        isGrounded = true;
      } catch {
        // Fallback to strict structured JSON if search tool is unavailable
        interaction = await ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Eres un catalogador experto de cine, series, anime y música para StreamFlow · AuraCine. Responde siempre en español con datos reales y sin spoilers mayores.",
          input: `Analiza el título "${titleQuery}" y devuelve su ficha estructurada con título oficial, sinopsis breve real en español, categoría exacta, tipo (movie, series o music), año de estreno (4 dígitos), etiquetas y palabra clave oficial en inglés para buscar portada.`,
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
                category: { type: "string", enum: validCategories },
                type: { type: "string", enum: ["movie", "series", "music"] },
                year: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
                suggestedPosterKeyword: { type: "string" },
              },
              required: ["title", "description", "category", "type", "tags"],
            },
          },
        });
      }

      const parsed = extractJsonObject(interaction?.output_text || "") || {};
      const sources = isGrounded ? extractInteractionSources(interaction) : [];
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

      const posterKeyword = String(parsed.suggestedPosterKeyword || parsed.title || titleQuery)
        .trim()
        .slice(0, 120);
      const coverType: "movie" | "series" | "music" | "anime" =
        type === "music" ? "music" : category === "Anime" ? "anime" : type;

      const coverCandidates = await runCoverQueries(posterKeyword, coverType).catch(() => []);

      res.json({
        success: true,
        source: isGrounded ? "gemini-grounded" : "gemini-helium",
        data: {
          title: String(parsed.title || titleQuery).slice(0, 200),
          description: String(parsed.description || "").slice(0, 3000),
          category,
          type,
          year:
            typeof parsed.year === "string" && /^\d{4}$/.test(parsed.year.trim())
              ? parsed.year.trim()
              : "",
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.filter((t: unknown): t is string => typeof t === "string").slice(0, 10)
            : [category],
          suggestedPosterKeyword: posterKeyword,
          sources,
          coverCandidates,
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
  const catalogItems = Array.isArray(catalog) ? catalog.slice(0, 140) : [];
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
        tags: Array.isArray(c.tags) ? c.tags.slice(0, 6) : [],
        description: String(c.description || "").slice(0, 140),
      }));

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        system_instruction:
          "Eres el recomendador inteligente de StreamFlow · AuraCine. Analiza la intención, estado de ánimo, género, idioma o tipo (película, serie, anime, dorama, música) y devuelve SOLO IDs exactos del catálogo proporcionado, ordenados del más relevante al menos relevante. Responde en español, natural y breve.",
        input: `El usuario busca: "${queryClean}".\nCatálogo real disponible:\n${JSON.stringify(
          compactCatalog
        )}`,
        store: false,
        generation_config: { thinking_level: "medium" },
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

      const parsed = extractJsonObject(interaction.output_text || "") || {};
      const validIds = new Set(compactCatalog.map((c) => c.id));
      const matched = Array.isArray(parsed.matchedItemIds)
        ? parsed.matchedItemIds
            .filter((id: unknown): id is string => typeof id === "string" && validIds.has(id))
            .slice(0, 8)
        : [];

      res.json({
        success: true,
        source: "gemini-helium",
        data: {
          recommendationText: String(
            parsed.recommendationText || "Estas opciones encajan muy bien con lo que buscas."
          ),
          matchedItemIds: matched,
        },
      });
      return;
    } catch (err: any) {
      console.warn("[StreamFlow Server] Gemini recommendations failed:", err?.message);
    }
  }

  const queryLower = normalizeServerText(queryClean);
  const keywords = queryLower.split(/\s+/).filter((w: string) => w.length > 2);

  const scored = catalogItems.map((c: any) => {
    let score = 0;
    const text = normalizeServerText(
      `${c.title} ${c.artist || ""} ${c.description || ""} ${c.category} ${c.year || ""} ${(
        c.tags || []
      ).join(" ")}`
    );
    keywords.forEach((kw: string) => {
      if (text.includes(kw)) score += 1;
    });
    return { id: c.id, score };
  });

  scored.sort((a: any, b: any) => b.score - a.score);
  const bestMatches = scored.filter((s: any) => s.score > 0).slice(0, 8);
  const matchedItemIds =
    bestMatches.length > 0
      ? bestMatches.map((m: any) => m.id)
      : catalogItems.slice(0, 6).map((c: any) => c.id);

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
      if (req.url === "/publicaciones" || req.url === "/publicaciones/") {
        req.url = "/publicaciones.html";
      } else if (req.url === "/soporte" || req.url === "/soporte/") {
        req.url = "/soporte.html";
      } else if (req.url === "/legal" || req.url === "/legal/") {
        req.url = "/legal.html";
      }
      if (req.url === "/" || req.url.endsWith(".html")) {
        res.setHeader("Cache-Control", "no-cache");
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
    app.get(["/publicaciones", "/publicaciones/"], (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "publicaciones.html"));
    });
    app.get(["/soporte", "/soporte/"], (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "soporte.html"));
    });
    app.get(["/legal", "/legal/"], (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "legal.html"));
    });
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
