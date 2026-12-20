import { CoverSearchResult } from "@/src/types";

export type CoverSourceFilter = "all" | "cinema" | "anime" | "music";

export interface CatalogRichCandidate {
  title: string;
  description?: string;
  year?: string;
  genres?: string[];
  type: "movie" | "series" | "music";
  category: string;
  artist?: string;
  album?: string;
  source: string;
  sourceUrl?: string;
  posterUrl?: string;
  score: number;
}

export interface ClientMetadataBundle {
  title: string;
  description: string;
  category: string;
  type: "movie" | "series" | "music";
  year: string;
  tags: string[];
  suggestedPosterKeyword: string;
  sources: { title: string; url: string }[];
  coverCandidates: CoverSearchResult[];
  foundRealData: boolean;
}

export function normalizeCompare(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractYearHint(raw: string): string {
  const m = raw.match(/\b(19[5-9]\d|20[0-3]\d)\b/);
  return m ? m[1] : "";
}

export function cleanCatalogQuery(raw: string): { clean: string; yearHint: string } {
  const yearHint = extractYearHint(raw);
  let q = raw.trim();
  // Remove bracketed/parenthesized tags like [4K], (Latino), (2024)
  q = q.replace(/[\[\(][^\]\)]*[\]\)]/g, " ");
  // Remove common streaming/audio noise tokens
  q = q.replace(
    /\b(4k|uhd|hdr|1080p|720p|480p|hd|fhd|hdrip|bluray|brrip|webrip|web-dl|webdl|remux|x264|x265|hevc|dual|latino|castellano|espanol|español|sub|subtitulado|subtitulada|dub|doblado|mp3|flac|m4a|wav|aac|official|oficial|video|audio|lyric|lyrics|letra|hd\s*video|remastered|remasterizado|pelicula|completa|completo|full\s*movie)\b/gi,
    " "
  );
  // Remove trailing season/episode indicators for title lookup
  q = q.replace(/\b(temporada|season|temp|cap|capitulo|episodio|ep)\s*\d+\b/gi, " ");
  q = q.replace(/\b(s\d{1,2}e\d{1,2})\b/gi, " ");
  q = q.replace(/\s{2,}/g, " ").replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, "").trim();

  if (!q || q.length < 2) {
    return { clean: raw.trim(), yearHint };
  }
  return { clean: q, yearHint };
}

function stripHtml(raw: string): string {
  return (raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

async function fetchJsonTimeout(url: string, timeoutMs = 5500): Promise<any | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("json")) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

let jsonpSeq = 0;
function fetchJsonp(url: string, timeoutMs = 5500): Promise<any | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const cbName = `__auraJsonp_${Date.now()}_${++jsonpSeq}`;
    const script = document.createElement("script");
    let settled = false;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        delete (window as any)[cbName];
      } catch {
        (window as any)[cbName] = undefined;
      }
      script.remove();
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(null);
    }, timeoutMs);

    (window as any)[cbName] = (data: any) => {
      cleanup();
      resolve(data);
    };

    const sep = url.includes("?") ? "&" : "?";
    script.src = `${url}${sep}callback=${cbName}`;
    script.async = true;
    script.onerror = () => {
      cleanup();
      resolve(null);
    };
    document.head.appendChild(script);
  });
}

function tokenOverlapScore(queryNorm: string, candidateNorm: string): number {
  if (!queryNorm || !candidateNorm) return 0;
  if (candidateNorm === queryNorm) return 100;
  if (candidateNorm.startsWith(queryNorm)) return 75;
  if (queryNorm.startsWith(candidateNorm) && candidateNorm.length >= 3) return 62;
  if (candidateNorm.includes(queryNorm)) return 52;

  const qTokens = queryNorm.split(" ").filter((t) => t.length >= 2);
  const cTokens = new Set(candidateNorm.split(" ").filter((t) => t.length >= 2));
  if (qTokens.length === 0 || cTokens.size === 0) return 0;

  let hits = 0;
  for (const t of qTokens) {
    if (cTokens.has(t)) {
      hits += 1;
    } else if (Array.from(cTokens).some((ct) => ct.startsWith(t) || t.startsWith(ct))) {
      hits += 0.6;
    }
  }
  return Math.round((hits / qTokens.length) * 48);
}

export function scoreCoverResult(
  item: CoverSearchResult,
  cleanQuery: string,
  targetType: "movie" | "series" | "music" | "anime",
  yearHint = ""
): number {
  const qNorm = normalizeCompare(cleanQuery);
  const tNorm = normalizeCompare(item.title);
  const subNorm = normalizeCompare(item.subtitle || "");

  let score = tokenOverlapScore(qNorm, tNorm);
  if (subNorm && qNorm.length >= 4 && subNorm.includes(qNorm)) score += 8;

  if (yearHint && item.year === yearHint) score += 20;

  if (targetType === "music" && item.aspect === "square") score += 16;
  if (targetType !== "music" && item.aspect === "portrait") score += 16;

  if (targetType === "anime" && item.source === "Jikan") score += 18;
  if (targetType === "series" && item.source === "TVMaze") score += 14;
  if (targetType === "movie" && item.source === "iTunes") score += 14;
  if (targetType === "music" && (item.source === "Deezer" || item.source === "iTunes")) score += 12;

  return score;
}

export async function searchTvmazeClient(query: string): Promise<{
  covers: CoverSearchResult[];
  rich: CatalogRichCandidate[];
}> {
  const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;
  const data = await fetchJsonTimeout(url);
  if (!Array.isArray(data)) return { covers: [], rich: [] };

  const covers: CoverSearchResult[] = [];
  const rich: CatalogRichCandidate[] = [];

  for (const entry of data.slice(0, 8)) {
    const show = entry?.show;
    if (!show?.name) continue;
    const img = show?.image?.original || show?.image?.medium;
    const safeImg = isSafeHttpUrl(img) ? img.replace(/^http:/, "https:") : undefined;
    const safeThumb = isSafeHttpUrl(show?.image?.medium)
      ? show.image.medium.replace(/^http:/, "https:")
      : safeImg;
    const yearRaw = typeof show?.premiered === "string" ? show.premiered.slice(0, 4) : "";
    const year = /^\d{4}$/.test(yearRaw) ? yearRaw : undefined;
    const genres: string[] = Array.isArray(show?.genres)
      ? show.genres.filter((g: unknown): g is string => typeof g === "string")
      : [];
    const showType = String(show?.type || "").toLowerCase();
    const isAnime = showType === "animation" && String(show?.language || "").toLowerCase() === "japanese";
    const category = isAnime ? "Anime" : genres.includes("Documentary") ? "Documentales" : "Series";

    if (safeImg) {
      covers.push({
        url: safeImg,
        thumbnailUrl: safeThumb,
        title: String(show.name),
        subtitle: genres.slice(0, 2).join(" · ") || "Serie",
        year,
        source: "TVMaze",
        aspect: "portrait",
      });
    }

    rich.push({
      title: String(show.name),
      description: stripHtml(show.summary || ""),
      year,
      genres,
      type: "series",
      category,
      source: "TVMaze",
      sourceUrl: isSafeHttpUrl(show.url) ? show.url : undefined,
      posterUrl: safeImg,
      score: tokenOverlapScore(normalizeCompare(query), normalizeCompare(String(show.name))),
    });
  }

  return { covers, rich };
}

export async function searchJikanClient(query: string): Promise<{
  covers: CoverSearchResult[];
  rich: CatalogRichCandidate[];
}> {
  const url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(query)}&limit=8&sfw=true`;
  const data = await fetchJsonTimeout(url, 6000);
  if (!Array.isArray(data?.data)) return { covers: [], rich: [] };

  const covers: CoverSearchResult[] = [];
  const rich: CatalogRichCandidate[] = [];

  for (const anime of data.data) {
    const title = String(anime?.title || anime?.title_english || "").trim();
    if (!title) continue;
    const imgUrl =
      anime?.images?.webp?.large_image_url ||
      anime?.images?.jpg?.large_image_url ||
      anime?.images?.jpg?.image_url;
    const safeImg = isSafeHttpUrl(imgUrl) ? imgUrl : undefined;
    const safeThumb = isSafeHttpUrl(anime?.images?.webp?.image_url)
      ? anime.images.webp.image_url
      : safeImg;
    const year =
      anime?.year
        ? String(anime.year)
        : typeof anime?.aired?.from === "string" && /^\d{4}/.test(anime.aired.from)
        ? anime.aired.from.slice(0, 4)
        : undefined;
    const genres: string[] = Array.isArray(anime?.genres)
      ? anime.genres.map((g: any) => String(g?.name || "")).filter(Boolean)
      : [];
    const isMovie = String(anime?.type || "").toLowerCase() === "movie";

    if (safeImg) {
      covers.push({
        url: safeImg,
        thumbnailUrl: safeThumb,
        title,
        subtitle: String(anime?.type || "Anime"),
        year,
        source: "Jikan",
        aspect: "portrait",
      });
    }

    rich.push({
      title,
      description: stripHtml(anime?.synopsis || ""),
      year,
      genres: ["Anime", ...genres.slice(0, 4)],
      type: isMovie ? "movie" : "series",
      category: "Anime",
      source: "MyAnimeList",
      sourceUrl: isSafeHttpUrl(anime?.url) ? anime.url : undefined,
      posterUrl: safeImg,
      score: Math.max(
        tokenOverlapScore(normalizeCompare(query), normalizeCompare(title)),
        anime?.title_english
          ? tokenOverlapScore(normalizeCompare(query), normalizeCompare(String(anime.title_english)))
          : 0
      ),
    });
  }

  return { covers, rich };
}

export async function searchItunesClient(
  query: string,
  media: "movie" | "tvShow" | "music"
): Promise<{
  covers: CoverSearchResult[];
  rich: CatalogRichCandidate[];
}> {
  const entity =
    media === "music" ? "song" : media === "tvShow" ? "tvSeason" : "movie";
  const baseUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
    query
  )}&entity=${entity}&limit=10&country=mx`;

  let data = await fetchJsonTimeout(baseUrl, 5000);
  if (!data || !Array.isArray(data.results)) {
    data = await fetchJsonp(baseUrl, 5500);
  }
  if (!Array.isArray(data?.results)) return { covers: [], rich: [] };

  const covers: CoverSearchResult[] = [];
  const rich: CatalogRichCandidate[] = [];

  for (const item of data.results) {
    const art100 = item?.artworkUrl100;
    const title = String(item?.trackName || item?.collectionName || "").trim();
    if (!title) continue;
    const safeHighRes = isSafeHttpUrl(art100)
      ? art100.replace(
          /100x100bb\.(jpg|png)/i,
          media === "music" ? "600x600bb.$1" : "600x900bb.$1"
        )
      : undefined;
    const safeThumb = isSafeHttpUrl(art100)
      ? art100.replace(/100x100bb/i, "300x300bb")
      : safeHighRes;
    const yearRaw = typeof item?.releaseDate === "string" ? item.releaseDate.slice(0, 4) : "";
    const year = /^\d{4}$/.test(yearRaw) ? yearRaw : undefined;
    const genre = typeof item?.primaryGenreName === "string" ? item.primaryGenreName : "";

    if (safeHighRes) {
      covers.push({
        url: safeHighRes,
        thumbnailUrl: safeThumb,
        title,
        subtitle:
          media === "music"
            ? String(item?.artistName || item?.collectionName || "Música")
            : genre || (media === "tvShow" ? "Serie" : "Película"),
        year,
        source: "iTunes",
        aspect: media === "music" ? "square" : "portrait",
      });
    }

    rich.push({
      title,
      description: stripHtml(item?.longDescription || item?.shortDescription || ""),
      year,
      genres: genre ? [genre] : [],
      type: media === "music" ? "music" : media === "tvShow" ? "series" : "movie",
      category:
        media === "music"
          ? "Música"
          : media === "tvShow"
          ? "Series"
          : genre.toLowerCase().includes("anim")
          ? "Animación"
          : genre.toLowerCase().includes("document")
          ? "Documentales"
          : "Movies",
      artist: media === "music" ? String(item?.artistName || "") : undefined,
      album: media === "music" ? String(item?.collectionName || "") : undefined,
      source: "iTunes",
      sourceUrl: isSafeHttpUrl(item?.trackViewUrl || item?.collectionViewUrl)
        ? String(item.trackViewUrl || item.collectionViewUrl)
        : undefined,
      posterUrl: safeHighRes,
      score: tokenOverlapScore(normalizeCompare(query), normalizeCompare(title)),
    });
  }

  return { covers, rich };
}

export async function searchDeezerJsonpClient(query: string): Promise<{
  covers: CoverSearchResult[];
  rich: CatalogRichCandidate[];
}> {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=8&output=jsonp`;
  const data = await fetchJsonp(url, 5500);
  if (!Array.isArray(data?.data)) return { covers: [], rich: [] };

  const covers: CoverSearchResult[] = [];
  const rich: CatalogRichCandidate[] = [];

  for (const track of data.data) {
    const title = String(track?.title || "").trim();
    if (!title) continue;
    const cover =
      track?.album?.cover_xl || track?.album?.cover_big || track?.album?.cover_medium;
    const safeCover = isSafeHttpUrl(cover) ? cover.replace(/^http:/, "https:") : undefined;
    const safeThumb = isSafeHttpUrl(track?.album?.cover_medium)
      ? track.album.cover_medium.replace(/^http:/, "https:")
      : safeCover;

    if (safeCover) {
      covers.push({
        url: safeCover,
        thumbnailUrl: safeThumb,
        title,
        subtitle: String(track?.artist?.name || track?.album?.title || "Música"),
        source: "Deezer",
        aspect: "square",
      });
    }

    rich.push({
      title,
      description: "",
      type: "music",
      category: "Música",
      genres: ["Música"],
      artist: String(track?.artist?.name || ""),
      album: String(track?.album?.title || ""),
      source: "Deezer",
      sourceUrl: isSafeHttpUrl(track?.link) ? String(track.link) : undefined,
      posterUrl: safeCover,
      score: tokenOverlapScore(normalizeCompare(query), normalizeCompare(title)),
    });
  }

  return { covers, rich };
}

export async function searchWikipediaClient(
  query: string,
  lang: "es" | "en" = "es"
): Promise<{
  covers: CoverSearchResult[];
  rich: CatalogRichCandidate[];
}> {
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=4&format=json&origin=*`;
  const searchData = await fetchJsonTimeout(searchUrl, 4500);
  const hits: any[] = Array.isArray(searchData?.query?.search) ? searchData.query.search : [];
  if (hits.length === 0) return { covers: [], rich: [] };

  const covers: CoverSearchResult[] = [];
  const rich: CatalogRichCandidate[] = [];

  await Promise.all(
    hits.slice(0, 2).map(async (hit) => {
      const pageTitle = String(hit?.title || "").trim();
      if (!pageTitle) return;
      const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        pageTitle
      )}`;
      const summary = await fetchJsonTimeout(summaryUrl, 4500);
      if (!summary || summary.type === "disambiguation") return;

      const extract = String(summary.extract || "").trim();
      const descLine = String(summary.description || "").toLowerCase();
      const imgUrl = summary?.originalimage?.source || summary?.thumbnail?.source;
      const safeImg = isSafeHttpUrl(imgUrl) ? imgUrl : undefined;
      const safeThumb = isSafeHttpUrl(summary?.thumbnail?.source)
        ? summary.thumbnail.source
        : safeImg;

      const combined = `${extract} ${descLine}`.toLowerCase();
      const isMusic =
        /\b(canción|cancion|song|album|álbum|single|sencillo|banda|música|music)\b/.test(descLine);
      const isAnime = /\b(anime|manga)\b/.test(combined);
      const isDorama = /\b(serie de televisión surcoreana|drama coreano|k-drama|dorama)\b/.test(combined);
      const isSeries =
        isAnime ||
        isDorama ||
        /\b(serie de televisión|television series|tv series|miniserie|telenovela)\b/.test(combined);
      const isDoc = /\b(documental|documentary)\b/.test(descLine);
      const isAnim = /\b(película de animación|animated film)\b/.test(combined);

      const type: "movie" | "series" | "music" = isMusic
        ? "music"
        : isSeries
        ? "series"
        : "movie";
      const category = isMusic
        ? "Música"
        : isAnime
        ? "Anime"
        : isDorama
        ? "Doramas"
        : isDoc
        ? "Documentales"
        : isAnim
        ? "Animación"
        : isSeries
        ? "Series"
        : "Movies";

      const year = extractYearHint(extract) || extractYearHint(String(summary.description || ""));

      const pageUrl = isSafeHttpUrl(summary?.content_urls?.desktop?.page)
        ? summary.content_urls.desktop.page
        : `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`;

      if (safeImg && /\.(jpe?g|png|webp)(\?|$)/i.test(safeImg) && !safeImg.includes("svg")) {
        covers.push({
          url: safeImg,
          thumbnailUrl: safeThumb,
          title: String(summary.title || pageTitle),
          subtitle: lang === "es" ? "Wikipedia ES" : "Wikipedia",
          year: year || undefined,
          source: "Wikipedia",
          aspect: isMusic ? "square" : "portrait",
        });
      }

      rich.push({
        title: String(summary.title || pageTitle),
        description: extract.slice(0, 750),
        year: year || undefined,
        genres: [],
        type,
        category,
        source: lang === "es" ? "Wikipedia ES" : "Wikipedia EN",
        sourceUrl: pageUrl,
        posterUrl: safeImg,
        score:
          tokenOverlapScore(normalizeCompare(query), normalizeCompare(String(summary.title || pageTitle))) +
          (lang === "es" ? 8 : 0) +
          (isMusic || isSeries || /\b(película|film|movie)\b/.test(combined) ? 10 : 0),
      });
    })
  );

  return { covers, rich };
}

export async function runDirectBrowserCoverSearch(
  rawTitle: string,
  type: "movie" | "series" | "music",
  category?: string,
  sourceFilter: CoverSourceFilter = "all"
): Promise<{ results: CoverSearchResult[]; queryUsed: string }> {
  const { clean, yearHint } = cleanCatalogQuery(rawTitle);
  const catLower = (category || "").toLowerCase();

  const resolvedType: "movie" | "series" | "music" | "anime" =
    type === "music" || catLower.includes("música") || catLower.includes("musica")
      ? "music"
      : catLower.includes("anime")
      ? "anime"
      : type === "series"
      ? "series"
      : "movie";

  const tasks: Promise<{ covers: CoverSearchResult[]; rich: CatalogRichCandidate[] }>[] = [];

  if (sourceFilter === "music") {
    tasks.push(searchItunesClient(clean, "music"), searchDeezerJsonpClient(clean));
  } else if (sourceFilter === "anime") {
    tasks.push(searchJikanClient(clean), searchTvmazeClient(clean));
  } else if (sourceFilter === "cinema") {
    tasks.push(
      searchItunesClient(clean, "movie"),
      searchItunesClient(clean, "tvShow"),
      searchTvmazeClient(clean),
      searchWikipediaClient(clean, "es")
    );
  } else {
    if (resolvedType === "music") {
      tasks.push(searchItunesClient(clean, "music"), searchDeezerJsonpClient(clean));
    } else if (resolvedType === "anime") {
      tasks.push(
        searchJikanClient(clean),
        searchTvmazeClient(clean),
        searchItunesClient(clean, "tvShow"),
        searchWikipediaClient(clean, "es")
      );
    } else if (resolvedType === "series") {
      tasks.push(
        searchTvmazeClient(clean),
        searchItunesClient(clean, "tvShow"),
        searchJikanClient(clean),
        searchWikipediaClient(clean, "es")
      );
    } else {
      tasks.push(
        searchItunesClient(clean, "movie"),
        searchTvmazeClient(clean),
        searchJikanClient(clean),
        searchWikipediaClient(clean, "es")
      );
    }
  }

  const settled = await Promise.all(tasks);
  const allCovers = settled.flatMap((s) => s.covers);

  // Deduplicate by URL and rank by match quality
  const seen = new Set<string>();
  const deduped: { item: CoverSearchResult; score: number }[] = [];
  for (const item of allCovers) {
    const key = item.url.replace(/^http:/, "https:");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({
      item: { ...item, url: key },
      score: scoreCoverResult(item, clean, resolvedType, yearHint),
    });
  }

  deduped.sort((a, b) => b.score - a.score);
  return {
    results: deduped.slice(0, 20).map((d) => d.item),
    queryUsed: clean,
  };
}

export async function buildClientCatalogMetadata(
  rawTitle: string
): Promise<ClientMetadataBundle> {
  const { clean, yearHint } = cleanCatalogQuery(rawTitle);
  const lower = rawTitle.toLowerCase();

  const looksMusic =
    /\b(mp3|audio|music|música|musica|canción|cancion|remix|soundtrack|ost|album|álbum|single)\b/.test(
      lower
    );
  const looksAnime =
    /\b(anime|titan|one piece|naruto|shippuden|jujutsu|kimetsu|bleach|dragon ball|ghibli|chainsaw|demon slayer|solo leveling)\b/.test(
      lower
    );

  const [wikiEs, tvmaze, jikan, itunesMovie, itunesMusic] = await Promise.all([
    searchWikipediaClient(clean, "es"),
    looksMusic ? Promise.resolve({ covers: [], rich: [] }) : searchTvmazeClient(clean),
    looksMusic ? Promise.resolve({ covers: [], rich: [] }) : searchJikanClient(clean),
    looksMusic ? Promise.resolve({ covers: [], rich: [] }) : searchItunesClient(clean, "movie"),
    looksMusic ? searchItunesClient(clean, "music") : Promise.resolve({ covers: [], rich: [] }),
  ]);

  const allRich = [
    ...wikiEs.rich,
    ...jikan.rich,
    ...tvmaze.rich,
    ...itunesMovie.rich,
    ...itunesMusic.rich,
  ].sort((a, b) => {
    const aHasDesc = a.description && a.description.length > 40 ? 15 : 0;
    const bHasDesc = b.description && b.description.length > 40 ? 15 : 0;
    const aYearBonus = yearHint && a.year === yearHint ? 16 : 0;
    const bYearBonus = yearHint && b.year === yearHint ? 16 : 0;
    const aEsBonus = a.source === "Wikipedia ES" ? 12 : 0;
    const bEsBonus = b.source === "Wikipedia ES" ? 12 : 0;
    return b.score + bHasDesc + bYearBonus + bEsBonus - (a.score + aHasDesc + aYearBonus + aEsBonus);
  });

  const best = allRich.find((r) => r.score >= 38) || null;
  const bestWithSpanishDesc =
    allRich.find(
      (r) =>
        r.source === "Wikipedia ES" &&
        r.score >= 35 &&
        r.description &&
        r.description.length > 40
    ) ||
    allRich.find(
      (r) =>
        r.score >= 45 &&
        r.description &&
        r.description.length > 40
    ) ||
    null;

  const allCoversRaw = [
    ...wikiEs.covers,
    ...jikan.covers,
    ...tvmaze.covers,
    ...itunesMovie.covers,
    ...itunesMusic.covers,
  ];
  const seenCover = new Set<string>();
  const targetType: "movie" | "series" | "music" | "anime" = looksMusic
    ? "music"
    : looksAnime || best?.category === "Anime"
    ? "anime"
    : best?.type === "series"
    ? "series"
    : "movie";

  const coverCandidates = allCoversRaw
    .filter((c) => {
      if (seenCover.has(c.url)) return false;
      seenCover.add(c.url);
      return true;
    })
    .map((c) => ({
      c,
      s: scoreCoverResult(c, clean, targetType, yearHint),
    }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 12)
    .map((x) => x.c);

  const sources: { title: string; url: string }[] = [];
  const seenSrc = new Set<string>();
  for (const r of allRich.slice(0, 5)) {
    if (r.score >= 35 && r.sourceUrl && !seenSrc.has(r.sourceUrl)) {
      seenSrc.add(r.sourceUrl);
      sources.push({ title: `${r.source}: ${r.title}`, url: r.sourceUrl });
    }
  }

  const finalCategory =
    best?.category ||
    (looksMusic ? "Música" : looksAnime ? "Anime" : "Movies");
  const finalType: "movie" | "series" | "music" =
    best?.type ||
    (finalCategory === "Música"
      ? "music"
      : finalCategory === "Series" || finalCategory === "Anime" || finalCategory === "Doramas"
      ? "series"
      : "movie");

  const tagsSet = new Set<string>();
  allRich
    .filter((r) => r.score >= 40)
    .forEach((r) => (r.genres || []).forEach((g) => tagsSet.add(g)));
  if (tagsSet.size === 0) {
    tagsSet.add(finalCategory);
  }

  const bestYear = best?.year || bestWithSpanishDesc?.year || yearHint || "";
  const description =
    bestWithSpanishDesc?.description ||
    best?.description ||
    (finalType === "music"
      ? `"${clean}" es una pista musical disponible para reproducir en StreamFlow · AuraCine.`
      : `"${clean}" es una producción destacada disponible en StreamFlow · AuraCine.`);

  return {
    title: best?.title || clean,
    description: description.slice(0, 1200),
    category: finalCategory,
    type: finalType,
    year: bestYear,
    tags: Array.from(tagsSet).slice(0, 8),
    suggestedPosterKeyword: best?.title || clean,
    sources,
    coverCandidates,
    foundRealData: Boolean(best || bestWithSpanishDesc || coverCandidates.length > 0),
  };
}
