import {
  callGeminiInteractions,
  extractInteractionSources,
  extractJsonObject,
  extractOutputText,
  getGeminiApiKey,
  handleOptions,
  jsonResponse,
  resolveAllowedOrigin,
  runCoverQueries,
} from "../_shared.js";

const VALID_CATEGORIES = [
  "Movies",
  "Series",
  "Música",
  "Anime",
  "Doramas",
  "Documentales",
  "Animación",
];

export async function onRequestOptions({ request, env }) {
  return handleOptions(request, env);
}

export async function onRequestPost({ request, env }) {
  const origin = resolveAllowedOrigin(request, env);
  if (!origin) {
    return jsonResponse({ error: "Origen no autorizado." }, 403, null);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Solicitud inválida." }, 400, origin);
  }

  const titleQuery = typeof body?.title === "string" ? body.title.trim().slice(0, 180) : "";
  if (!titleQuery) {
    return jsonResponse({ error: "El título es requerido." }, 400, origin);
  }

  if (!getGeminiApiKey(env)) {
    return jsonResponse(
      { error: "Servicio de IA pendiente de configurar en el servidor." },
      503,
      origin
    );
  }

  try {
    let interaction;
    let isGrounded = false;

    try {
      interaction = await callGeminiInteractions(env, {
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
        generation_config: { thinking_level: "low" },
      });
      isGrounded = true;
    } catch {
      interaction = await callGeminiInteractions(env, {
        model: "gemini-helium",
        system_instruction:
          "Eres un catalogador experto de cine, series, anime y música para StreamFlow · AuraCine. Responde siempre en español con datos reales y sin spoilers mayores.",
        input: `Analiza el título "${titleQuery}" y devuelve su ficha estructurada con título oficial, sinopsis breve real en español, categoría exacta, tipo (movie, series o music), año de estreno (4 dígitos), etiquetas y palabra clave oficial en inglés para buscar portada.`,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              category: { type: "string", enum: VALID_CATEGORIES },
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

    const parsed = extractJsonObject(extractOutputText(interaction)) || {};
    const sources = isGrounded ? extractInteractionSources(interaction) : [];
    const category = VALID_CATEGORIES.includes(parsed.category) ? parsed.category : "Movies";
    const type =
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
    const coverType = type === "music" ? "music" : category === "Anime" ? "anime" : type;
    const coverCandidates = await runCoverQueries(posterKeyword, coverType).catch(() => []);

    return jsonResponse(
      {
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
            ? parsed.tags.filter((t) => typeof t === "string").slice(0, 10)
            : [category],
          suggestedPosterKeyword: posterKeyword,
          sources,
          coverCandidates,
        },
      },
      200,
      origin
    );
  } catch {
    return jsonResponse(
      { error: "No se pudo consultar la IA en este momento." },
      502,
      origin
    );
  }
}
