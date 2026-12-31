import { AnimeCatalogDetails, ContentItem, CoverSearchResult } from "@/src/types";
import { apiUrl } from "@/src/lib/apiConfig";
import {
  buildClientCatalogMetadata,
  cleanCatalogQuery,
  CoverSourceFilter,
  normalizeCompare,
  runDirectBrowserCoverSearch,
  scoreCoverResult,
} from "@/src/lib/catalogLookup";

export type { CoverSourceFilter };

export interface GeneratedMetadata {
  title: string;
  description: string;
  category:
    | "Movies"
    | "Series"
    | "Música"
    | "Anime"
    | "Doramas"
    | "Documentales"
    | "Animación"
    | string;
  type: "movie" | "series" | "music";
  year?: string;
  tags?: string[];
  suggestedPosterKeyword?: string;
  source?: "gemini-grounded" | "gemini-helium" | "catalog-browser" | "fallback";
  sources?: { title: string; url: string }[];
  coverCandidates?: CoverSearchResult[];
  animeDetails?: AnimeCatalogDetails;
}

async function fetchBrowserAnimeDetails(query: string): Promise<AnimeCatalogDetails | undefined> {
  const clean = cleanCatalogQuery(query).clean;
  if (!clean) return undefined;
  try {
    const res = await fetch(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(clean)}&limit=5&sfw=true`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return undefined;
    const json = (await res.json()) as any;
    const items: any[] = Array.isArray(json?.data) ? json.data : [];
    const first = items[0];
    if (!first?.mal_id) return undefined;

    const sequels: { title: string; year?: string; malId?: number; type?: string }[] = [];
    try {
      const relRes = await fetch(`https://api.jikan.moe/v4/anime/${first.mal_id}/relations`, {
        signal: AbortSignal.timeout(4500),
      });
      if (relRes.ok) {
        const relJson = (await relRes.json()) as any;
        for (const rel of Array.isArray(relJson?.data) ? relJson.data : []) {
          if (String(rel?.relation || "").toLowerCase() === "sequel") {
            for (const ent of Array.isArray(rel?.entry) ? rel.entry : []) {
              if (ent?.name) {
                sequels.push({
                  title: String(ent.name).slice(0, 160),
                  malId: typeof ent.mal_id === "number" ? ent.mal_id : undefined,
                  type: String(ent.type || "anime"),
                });
              }
            }
          }
        }
      }
    } catch {
      // non-fatal
    }

    const st = String(first.status || "").toLowerCase();
    const statusLabel = st.includes("currently airing")
      ? "En emisión"
      : st.includes("finished")
      ? "Finalizado"
      : st.includes("not yet")
      ? "Próximamente"
      : first.status
      ? String(first.status)
      : undefined;

    return {
      studio:
        Array.isArray(first.studios) && first.studios[0]?.name
          ? String(first.studios[0].name)
          : undefined,
      score:
        typeof first.score === "number" && first.score > 0
          ? `${first.score.toFixed(1)} / 10`
          : undefined,
      status: statusLabel,
      totalEpisodes:
        typeof first.episodes === "number" && first.episodes > 0
          ? `${first.episodes} episodios`
          : undefined,
      source: first.source ? String(first.source) : undefined,
      rating: first.rating ? String(first.rating) : undefined,
      japaneseTitle: first.title_japanese ? String(first.title_japanese) : undefined,
      hasSequel: sequels.length > 0,
      sequelTitle: sequels[0]?.title,
      sequelMalId: sequels[0]?.malId,
      sequels: sequels.slice(0, 5),
    };
  } catch {
    return undefined;
  }
}

async function postJsonWithShortTimeout(
  path: string,
  body: unknown,
  timeoutMs = 7500
): Promise<any | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const ct = res.headers.get("content-type") || "";
    if (!res.ok || !ct.includes("application/json")) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Hybrid Cover Finder:
 * - Queries real public catalogs directly from the browser (TVMaze, Jikan, iTunes + JSONP, Deezer JSONP, Wikipedia ES),
 *   so it works 100% on EdgeOne Pages static hosting and inside the Android APK.
 * - Opportunistically merges results from the backend `/api/media/search-covers` (with Gemini title normalization)
 *   when the full-stack server is reachable.
 */
export async function searchRealCovers(
  title: string,
  type: "movie" | "series" | "music",
  category?: string,
  sourceFilter: CoverSourceFilter = "all"
): Promise<{
  results: CoverSearchResult[];
  queryUsed: string;
  source: "hybrid" | "browser" | "server";
}> {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return { results: [], queryUsed: "", source: "browser" };
  }

  const { clean, yearHint } = cleanCatalogQuery(cleanTitle);
  const catLower = (category || "").toLowerCase();
  const resolvedType: "movie" | "series" | "music" | "anime" =
    type === "music" || catLower.includes("música") || catLower.includes("musica")
      ? "music"
      : catLower.includes("anime")
      ? "anime"
      : type === "series"
      ? "series"
      : "movie";

  // Run browser direct search and optional backend search concurrently
  const [browserRes, serverJson] = await Promise.all([
    runDirectBrowserCoverSearch(cleanTitle, type, category, sourceFilter).catch(() => ({
      results: [] as CoverSearchResult[],
      queryUsed: clean,
    })),
    postJsonWithShortTimeout(
      "/api/media/search-covers",
      { title: cleanTitle, type, category, sourceFilter },
      6500
    ),
  ]);

  const serverResults: CoverSearchResult[] = Array.isArray(serverJson?.results)
    ? (serverJson.results as CoverSearchResult[])
    : [];
  const queryUsed =
    typeof serverJson?.queryUsed === "string" && serverJson.queryUsed.trim()
      ? serverJson.queryUsed.trim()
      : browserRes.queryUsed || clean;

  const combined = [...serverResults, ...browserRes.results];
  const seen = new Set<string>();
  const ranked: { item: CoverSearchResult; score: number }[] = [];

  for (const item of combined) {
    if (!item?.url) continue;
    const normalizedUrl = item.url.replace(/^http:/, "https:");
    if (seen.has(normalizedUrl)) continue;
    seen.add(normalizedUrl);
    ranked.push({
      item: { ...item, url: normalizedUrl },
      score: scoreCoverResult(item, queryUsed || clean, resolvedType, yearHint),
    });
  }

  ranked.sort((a, b) => b.score - a.score);

  const source: "hybrid" | "browser" | "server" =
    serverResults.length > 0 && browserRes.results.length > 0
      ? "hybrid"
      : serverResults.length > 0
      ? "server"
      : "browser";

  return {
    results: ranked.slice(0, 24).map((r) => r.item),
    queryUsed,
    source,
  };
}

/**
 * Hybrid AI Metadata Generator:
 * - Tries grounded backend Gemini (`/api/ai/metadata` with Google Search grounding).
 * - If unavailable (EdgeOne static / APK) or server returns fallback boilerplate, enriches directly
 *   via real public catalogs (Wikipedia ES + TVMaze + Jikan + iTunes) so results are always accurate.
 */
export async function generateContentMetadata(
  titleQuery: string
): Promise<GeneratedMetadata | null> {
  if (!titleQuery || !titleQuery.trim()) {
    return null;
  }

  const cleanTitle = titleQuery.trim();

  const [serverJson, browserBundle] = await Promise.all([
    postJsonWithShortTimeout("/api/ai/metadata", { title: cleanTitle }, 12000),
    buildClientCatalogMetadata(cleanTitle).catch(() => null),
  ]);

  if (
    serverJson?.success &&
    serverJson?.data &&
    serverJson.source &&
    serverJson.source !== "fallback"
  ) {
    const serverData = serverJson.data as GeneratedMetadata;
    const mergedCovers: CoverSearchResult[] = [];
    const seenCover = new Set<string>();
    for (const c of [
      ...(Array.isArray(serverData.coverCandidates) ? serverData.coverCandidates : []),
      ...(browserBundle?.coverCandidates || []),
    ]) {
      if (!c?.url || seenCover.has(c.url)) continue;
      seenCover.add(c.url);
      mergedCovers.push(c);
    }

    return {
      ...serverData,
      source:
        serverJson.source === "gemini-grounded" ? "gemini-grounded" : "gemini-helium",
      sources:
        Array.isArray(serverData.sources) && serverData.sources.length > 0
          ? serverData.sources
          : browserBundle?.sources || [],
      coverCandidates: mergedCovers.slice(0, 16),
      animeDetails:
        serverData.animeDetails ||
        (serverData.category === "Anime"
          ? await fetchBrowserAnimeDetails(serverData.suggestedPosterKeyword || serverData.title || cleanTitle)
          : undefined),
    };
  }

  // Handle server fallback that still returned real Jikan animeDetails
  if (serverJson?.data?.animeDetails) {
    const serverAnime = serverJson.data as GeneratedMetadata;
    return {
      ...serverAnime,
      source: "catalog-browser",
      sources: browserBundle?.sources || [],
      coverCandidates: browserBundle?.coverCandidates || serverAnime.coverCandidates || [],
      animeDetails: serverAnime.animeDetails,
    };
  }

  if (browserBundle && browserBundle.foundRealData) {
    const animeDetails =
      browserBundle.category === "Anime"
        ? await fetchBrowserAnimeDetails(browserBundle.suggestedPosterKeyword || browserBundle.title || cleanTitle)
        : undefined;
    return {
      title: browserBundle.title,
      description: browserBundle.description,
      category: browserBundle.category,
      type: browserBundle.type,
      year: browserBundle.year,
      tags: browserBundle.tags,
      suggestedPosterKeyword: browserBundle.suggestedPosterKeyword,
      source: "catalog-browser",
      sources: browserBundle.sources,
      coverCandidates: browserBundle.coverCandidates,
      animeDetails,
    };
  }

  return {
    title: cleanTitle,
    description: `"${cleanTitle}" está listo para catalogarse en StreamFlow · AuraCine.`,
    category: "Movies",
    type: "movie",
    year: "",
    tags: ["Destacado"],
    suggestedPosterKeyword: cleanCatalogQuery(cleanTitle).clean,
    source: "fallback",
    sources: [],
    coverCandidates: [],
  };
}

const MOOD_SYNONYMS: Record<string, string[]> = {
  terror: ["horror", "miedo", "suspenso", "thriller", "sobrenatural", "fantasma", "zombi", "oscuro"],
  miedo: ["terror", "horror", "suspenso", "thriller", "misterio"],
  risa: ["comedia", "comedy", "humor", "divertida", "graciosa", "parodia"],
  comedia: ["risa", "humor", "divertida", "comedy", "ligera"],
  amor: ["romance", "romantica", "dorama", "drama", "corazon", "pareja"],
  romance: ["amor", "romantica", "dorama", "drama"],
  accion: ["action", "pelea", "aventura", "superheroes", "guerra", "explosivo", "thriller"],
  aventura: ["accion", "fantasia", "viaje", "epic", "epica"],
  triste: ["drama", "emocional", "llorar", "melancolia", "sentimental"],
  drama: ["emocional", "historia", "real", "suspenso"],
  anime: ["japon", "shonen", "seinen", "isekai", "manga", "animacion", "fantasia"],
  dorama: ["corea", "kdrama", "k-drama", "romance", "asia"],
  misterio: ["suspenso", "detective", "crimen", "policial", "thriller", "enigma"],
  scifi: ["ciencia ficcion", "sci-fi", "futuro", "espacio", "cyberpunk", "tecnologia"],
  futuro: ["ciencia ficcion", "sci-fi", "espacio", "robot", "distopia"],
  estudiar: ["musica", "lofi", "focus", "instrumental", "relax", "tranquila", "chill", "soundtrack"],
  fiesta: ["musica", "bailable", "electronica", "pop", "reggaeton", "remix", "urbano"],
  relax: ["musica", "tranquila", "lofi", "chill", "instrumental", "ambient"],
  musica: ["cancion", "audio", "mp3", "album", "ost", "soundtrack", "banda"],
  familia: ["animacion", "infantil", "ninos", "disney", "pixar", "aventura"],
  corta: ["pelicula", "documental", "rapida"],
  documental: ["historia", "real", "naturaleza", "ciencia", "biografia"],
};

export async function getAIAssistedRecommendations(
  userQuery: string,
  catalog: ContentItem[]
): Promise<{ recommendationText: string; matchedItemIds: string[]; source?: string }> {
  if (catalog.length === 0) {
    return {
      recommendationText:
        "El catálogo está vacío actualmente. Pronto se agregarán nuevos títulos.",
      matchedItemIds: [],
    };
  }

  const serverJson = await postJsonWithShortTimeout(
    "/api/ai/recommendations",
    { query: userQuery, catalog },
    9000
  );
  if (serverJson?.success && serverJson?.data) {
    return { ...serverJson.data, source: serverJson.source };
  }

  // Enhanced local Spanish semantic + synonym recommender (for EdgeOne / APK / offline)
  const queryNorm = normalizeCompare(userQuery);
  const rawTokens = queryNorm.split(/\s+/).filter((w) => w.length >= 2);
  const expanded = new Set<string>(rawTokens);

  for (const tok of rawTokens) {
    for (const [key, syns] of Object.entries(MOOD_SYNONYMS)) {
      if (tok === key || tok.includes(key) || key.includes(tok)) {
        expanded.add(key);
        syns.forEach((s) => expanded.add(normalizeCompare(s)));
      }
    }
  }

  const wantsMusic =
    /\b(musica|cancion|escuchar|mp3|audio|playlist|estudiar|fiesta|relax|remix|ost)\b/.test(
      queryNorm
    );
  const wantsSeries = /\b(serie|temporada|episodio|maraton|dorama|anime)\b/.test(queryNorm);
  const wantsMovie = /\b(pelicula|peli|cine|film|movie|noche|ver algo corto)\b/.test(queryNorm);

  const scored = catalog.map((c) => {
    let score = 0;
    const titleNorm = normalizeCompare(c.title);
    const metaNorm = normalizeCompare(
      `${c.artist || ""} ${c.album || ""} ${c.category} ${c.year || ""} ${(c.tags || []).join(" ")} ${c.description || ""}`
    );

    if (titleNorm.includes(queryNorm) && queryNorm.length >= 3) score += 12;

    for (const kw of expanded) {
      if (kw.length < 2) continue;
      if (titleNorm.includes(kw)) score += 4;
      else if (metaNorm.includes(kw)) score += rawTokens.includes(kw) ? 2.5 : 1.4;
    }

    if (wantsMusic && c.type === "music") score += 3;
    if (wantsSeries && c.type === "series") score += 3;
    if (wantsMovie && c.type === "movie") score += 3;
    if (c.isFeatured && score > 0) score += 0.6;

    return { id: c.id, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const bestMatches = scored.filter((s) => s.score > 0).slice(0, 8);
  const finalIds =
    bestMatches.length > 0
      ? bestMatches.map((m) => m.id)
      : catalog.slice(0, 6).map((c) => c.id);

  return {
    recommendationText:
      bestMatches.length > 0
        ? `Basado en "${userQuery}", estas son las mejores opciones de StreamFlow para ti:`
        : `No hubo una coincidencia literal para "${userQuery}", pero te sugerimos estos destacados:`,
    matchedItemIds: finalIds,
    source: "catalog-smart",
  };
}

export interface DiscoveryRecommendation {
  id: string;
  reason: string;
  matchTag: string;
}

export async function getPersonalizedDiscovery(params: {
  favoriteGenres: string[];
  excludedGenres: string[];
  preferredType: "all" | "movie" | "series" | "anime" | "dorama" | "music";
  historyTitles: string[];
  mood?: string;
  catalog: ContentItem[];
}): Promise<{
  summary: string;
  recommendations: DiscoveryRecommendation[];
  source: string;
}> {
  const serverJson = await postJsonWithShortTimeout(
    "/api/ai/discover",
    {
      favoriteGenres: params.favoriteGenres,
      excludedGenres: params.excludedGenres,
      preferredType: params.preferredType,
      historyTitles: params.historyTitles,
      mood: params.mood || "",
      catalog: params.catalog.slice(0, 120).map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        type: c.type,
        year: c.year,
        tags: c.tags,
        description: c.description,
        isFeatured: c.isFeatured,
      })),
    },
    11000
  );

  if (serverJson?.success && serverJson?.data) {
    return {
      summary: String(serverJson.data.summary || "Selección personalizada para tu perfil."),
      recommendations: Array.isArray(serverJson.data.recommendations)
        ? serverJson.data.recommendations
        : [],
      source: String(serverJson.source || "gemini-helium"),
    };
  }

  // Local transparent fallback (for offline / static APK)
  const favNorm = params.favoriteGenres.map((g) => normalizeCompare(g)).filter(Boolean);
  const excNorm = params.excludedGenres.map((g) => normalizeCompare(g)).filter(Boolean);
  const moodNorm = normalizeCompare(params.mood || "");

  const filtered = params.catalog.filter((c) => {
    const hay = normalizeCompare(`${c.category} ${(c.tags || []).join(" ")}`);
    if (excNorm.some((ex) => hay.includes(ex))) return false;
    if (params.preferredType === "anime") return normalizeCompare(c.category).includes("anime");
    if (params.preferredType === "dorama") return normalizeCompare(c.category).includes("dorama");
    if (params.preferredType !== "all") return c.type === params.preferredType;
    return true;
  });

  const scored = filtered
    .map((c) => {
      const hay = normalizeCompare(
        `${c.title} ${c.category} ${(c.tags || []).join(" ")} ${c.description || ""}`
      );
      const matched = favNorm.filter((g) => hay.includes(g));
      const moodHit = moodNorm.length >= 3 && hay.includes(moodNorm);
      return {
        c,
        matched,
        score: matched.length * 4 + (moodHit ? 3 : 0) + (c.isFeatured ? 1 : 0),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  return {
    summary:
      params.favoriteGenres.length > 0
        ? `Recomendaciones basadas en tus géneros favoritos: ${params.favoriteGenres.join(", ")}.`
        : "Títulos destacados del catálogo de StreamFlow para empezar a descubrir.",
    recommendations: scored.map((s) => ({
      id: s.c.id,
      reason:
        s.matched.length > 0
          ? `Encaja con tu interés en ${s.matched.slice(0, 2).join(" y ")}.`
          : `Destacado en la categoría ${s.c.category}.`,
      matchTag: s.c.category || "Destacado",
    })),
    source: "profile-local",
  };
}

export async function askContentAssistant(params: {
  message: string;
  favoriteGenres: string[];
  catalog: ContentItem[];
}): Promise<{
  reply: string;
  items: { id: string; reason: string }[];
  source: string;
}> {
  const serverJson = await postJsonWithShortTimeout(
    "/api/ai/assistant",
    {
      message: params.message,
      favoriteGenres: params.favoriteGenres,
      catalog: params.catalog.slice(0, 120).map((c) => ({
        id: c.id,
        title: c.title,
        category: c.category,
        type: c.type,
        year: c.year,
        tags: c.tags,
        description: c.description,
      })),
    },
    11000
  );

  if (serverJson?.success && serverJson?.data) {
    return {
      reply: String(serverJson.data.reply || ""),
      items: Array.isArray(serverJson.data.items) ? serverJson.data.items : [],
      source: String(serverJson.source || "gemini-helium"),
    };
  }

  const fallback = await getAIAssistedRecommendations(params.message, params.catalog);
  return {
    reply: fallback.recommendationText,
    items: fallback.matchedItemIds.slice(0, 6).map((id) => ({
      id,
      reason: "Coincidencia inteligente dentro del catálogo actual.",
    })),
    source: "catalog-local",
  };
}

