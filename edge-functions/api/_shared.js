const DEFAULT_ALLOWED_ORIGINS = [
  "https://streamflow.edgeone.dev",
  "https://www.streamflow.edgeone.dev",
  "https://localhost",
  "capacitor://localhost",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

function normalizeOrigin(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (
      parsed.protocol !== "https:" &&
      parsed.protocol !== "http:" &&
      parsed.protocol !== "capacitor:"
    ) {
      return null;
    }
    return parsed.protocol === "capacitor:"
      ? `${parsed.protocol}//${parsed.host}`
      : parsed.origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(env) {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  const rawList = typeof env?.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS : "";
  for (const item of rawList.split(",")) {
    const normalized = normalizeOrigin(item);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

export function resolveAllowedOrigin(request, env) {
  const allowed = getAllowedOrigins(env);
  const originHeader = request.headers.get("origin");
  if (originHeader) {
    const normalized = normalizeOrigin(originHeader);
    return normalized && allowed.has(normalized) ? normalized : null;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    const refOrigin = normalizeOrigin(refererHeader);
    return refOrigin && allowed.has(refOrigin) ? refOrigin : null;
  }

  if (request.headers.get("sec-fetch-site") === "same-origin") {
    const reqOrigin = normalizeOrigin(request.url);
    return reqOrigin && allowed.has(reqOrigin) ? reqOrigin : null;
  }

  return null;
}

export function corsHeaders(origin) {
  const headers = {
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

export function jsonResponse(data, status = 200, origin = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin),
    },
  });
}

export function handleOptions(request, env) {
  const origin = resolveAllowedOrigin(request, env);
  if (!origin) {
    return jsonResponse({ error: "Origen no autorizado." }, 403, null);
  }
  return new Response(null, {
    status: 204,
    headers: corsHeaders(origin),
  });
}

export function getGeminiApiKey(env) {
  const raw = typeof env?.GEMINI_API_KEY === "string" ? env.GEMINI_API_KEY.trim() : "";
  if (!raw || raw === "MY_GEMINI_API_KEY" || raw.length <= 10) {
    return null;
  }
  return raw;
}

export async function callGeminiInteractions(env, payload, timeoutMs = 15000) {
  const apiKey = getGeminiApiKey(env);
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY_MISSING");
    err.code = "GEMINI_API_KEY_MISSING";
    throw err;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
        "User-Agent": "aistudio-build",
      },
      body: JSON.stringify({
        ...payload,
        store: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const err = new Error(`GEMINI_HTTP_${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function extractOutputText(interaction) {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  return outputs
    .filter((part) => part?.type === "text" && typeof part?.text === "string")
    .map((part) => part.text)
    .join("\n");
}

export function extractInteractionSources(interaction) {
  const out = [];
  const seen = new Set();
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

export function extractJsonObject(rawText) {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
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

export function normalizeText(text) {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanQuery(raw) {
  let q = String(raw || "").trim().replace(/[\[\(][^\]\)]*[\]\)]/g, " ");
  q = q.replace(
    /\b(4k|uhd|hdr|1080p|720p|hd|fhd|latino|castellano|sub|subtitulado|mp3|flac|official|oficial|video|audio|lyric|lyrics|remastered|pelicula|completa|temporada\s*\d+|season\s*\d+)\b/gi,
    " "
  );
  q = q.replace(/\s{2,}/g, " ").trim();
  return q.length >= 2 ? q : String(raw || "").trim();
}

function isPrivateOrBlockedHost(hostname) {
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
    if (a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function isSafeExternalImageUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    return !isPrivateOrBlockedHost(u.hostname);
  } catch {
    return false;
  }
}

export function scoreCover(item, query, resolvedType) {
  const qNorm = normalizeText(query);
  const tNorm = normalizeText(item.title);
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

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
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

async function searchItunesCovers(query, media) {
  const entity = media === "music" ? "song" : media === "tvShow" ? "tvSeason" : "movie";
  const data = await fetchJsonWithTimeout(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=${entity}&limit=10&country=mx`
  );
  if (!Array.isArray(data?.results)) return [];
  const results = [];
  for (const item of data.results) {
    const art100 = item?.artworkUrl100;
    if (!isSafeExternalImageUrl(art100)) continue;
    const highRes = art100.replace(
      /100x100bb\.(jpg|png)/i,
      media === "music" ? "600x600bb.$1" : "600x900bb.$1"
    );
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

async function searchTvmazeCovers(query) {
  const data = await fetchJsonWithTimeout(
    `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`
  );
  if (!Array.isArray(data)) return [];
  const results = [];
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

async function searchJikanCovers(query) {
  const data = await fetchJsonWithTimeout(
    `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(query)}&limit=8&sfw=true`,
    5500
  );
  if (!Array.isArray(data?.data)) return [];
  const results = [];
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

async function searchDeezerCovers(query) {
  const data = await fetchJsonWithTimeout(
    `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8`
  );
  if (!Array.isArray(data?.data)) return [];
  const results = [];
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

async function searchWikipediaCovers(query) {
  const searchData = await fetchJsonWithTimeout(
    `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=3&format=json`,
    4000
  );
  const hits = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  if (hits.length === 0) return [];
  const results = [];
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

export async function runCoverQueries(query, contentType, sourceFilter = "all") {
  const tasks = [];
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
  const seen = new Set();
  const scored = [];
  for (const item of flat) {
    const cleanUrl = item.url.replace(/^http:/, "https:");
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    scored.push({
      item: { ...item, url: cleanUrl },
      score: scoreCover(item, query, contentType),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 20).map((s) => s.item);
}
