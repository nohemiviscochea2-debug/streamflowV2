import { ContentItem, CoverSearchResult } from "@/src/types";
import { apiUrl } from "@/src/lib/apiConfig";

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
}

export async function searchRealCovers(
  title: string,
  type: "movie" | "series" | "music",
  category?: string
): Promise<{ results: CoverSearchResult[]; queryUsed: string }> {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return { results: [], queryUsed: "" };
  }

  const res = await fetch(apiUrl("/api/media/search-covers"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: cleanTitle, type, category }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || "No se pudieron buscar portadas reales.");
  }

  const json = await res.json();
  return {
    results: Array.isArray(json.results) ? (json.results as CoverSearchResult[]) : [],
    queryUsed: typeof json.queryUsed === "string" ? json.queryUsed : cleanTitle,
  };
}

function generateClientFallback(titleQuery: string): GeneratedMetadata {
  const cleanTitle = titleQuery.trim();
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
    lower.includes("soundtrack")
  ) {
    category = "Música";
    type = "music";
    tags = ["Música", "Audio HD"];
  } else if (
    lower.includes("anime") ||
    lower.includes("titan") ||
    lower.includes("piece") ||
    lower.includes("naruto") ||
    lower.includes("shippuden") ||
    lower.includes("jujutsu") ||
    lower.includes("kimetsu") ||
    lower.includes("hero academia") ||
    lower.includes("dragon ball")
  ) {
    category = "Anime";
    type = "series";
    tags = ["Anime", "Acción", "Fantasía"];
  } else if (lower.includes("dorama") || lower.includes("k-drama") || lower.includes("corea")) {
    category = "Doramas";
    type = "series";
    tags = ["Dorama", "Romance", "Drama"];
  } else if (lower.includes("temporada") || lower.includes("season") || lower.includes("serie")) {
    category = "Series";
    type = "series";
    tags = ["Serie de TV", "Drama", "Misterio"];
  } else if (lower.includes("documental")) {
    category = "Documentales";
    type = "movie";
    tags = ["Documental", "Investigación"];
  } else if (lower.includes("animac") || lower.includes("infantil") || lower.includes("disney")) {
    category = "Animación";
    type = "movie";
    tags = ["Animación", "Familiar", "Aventura"];
  }

  return {
    title: cleanTitle,
    description:
      type === "music"
        ? `"${cleanTitle}" es una pista de audio seleccionada para disfrutar en alta fidelidad dentro del reproductor musical de StreamFlow · AuraCine.`
        : `"${cleanTitle}" es una producción audiovisual destacada con cuidada dirección y personajes memorables.`,
    category,
    type,
    year: "",
    tags,
    suggestedPosterKeyword: cleanTitle.replace(/[^a-zA-Z0-9 ]/g, "").trim(),
  };
}

export async function generateContentMetadata(
  titleQuery: string
): Promise<GeneratedMetadata | null> {
  if (!titleQuery || !titleQuery.trim()) {
    return null;
  }

  try {
    const res = await fetch(apiUrl("/api/ai/metadata"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: titleQuery.trim() }),
    });

    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      const json = await res.json();
      if (json.success && json.data) {
        return json.data as GeneratedMetadata;
      }
    }
  } catch (err) {
    console.warn("Server AI metadata endpoint returned error, using smart fallback:", err);
  }

  return generateClientFallback(titleQuery);
}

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

  try {
    const res = await fetch(apiUrl("/api/ai/recommendations"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: userQuery, catalog }),
    });

    const ct = res.headers.get("content-type") || "";
    if (res.ok && ct.includes("application/json")) {
      const json = await res.json();
      if (json.success && json.data) {
        return { ...json.data, source: json.source };
      }
    }
  } catch (err) {
    console.warn("AI recommendations fetch failed, falling back to local match:", err);
  }

  const queryLower = userQuery
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const keywords = queryLower.split(/\s+/).filter((w) => w.length > 2);

  const scored = catalog.map((c) => {
    let score = 0;
    const text = `${c.title} ${c.artist || ""} ${c.description || ""} ${c.category} ${c.year || ""} ${(c.tags || []).join(" ")}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    keywords.forEach((kw) => {
      if (text.includes(kw)) score += 1;
    });
    return { id: c.id, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const bestMatches = scored.filter((s) => s.score > 0).slice(0, 6);
  const finalIds =
    bestMatches.length > 0
      ? bestMatches.map((m) => m.id)
      : catalog.slice(0, 4).map((c) => c.id);

  return {
    recommendationText: `Basado en lo que buscas ("${userQuery}"), seleccionamos estos títulos para ti:`,
    matchedItemIds: finalIds,
  };
}
