import {
  callGeminiInteractions,
  cleanQuery,
  extractJsonObject,
  extractOutputText,
  getGeminiApiKey,
  handleOptions,
  jsonResponse,
  resolveAllowedOrigin,
  runCoverQueries,
  scoreCover,
} from "../_shared.js";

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

  const rawTitle = typeof body?.title === "string" ? body.title.trim() : "";
  const rawType = typeof body?.type === "string" ? body.type.toLowerCase() : "movie";
  const category = typeof body?.category === "string" ? body.category.toLowerCase() : "";
  const sourceFilter =
    typeof body?.sourceFilter === "string" ? body.sourceFilter.toLowerCase() : "all";

  if (!rawTitle || rawTitle.length > 180) {
    return jsonResponse(
      { error: "Escribe un título válido para buscar portadas." },
      400,
      origin
    );
  }

  const resolvedType =
    rawType === "music" || category.includes("música") || category.includes("musica")
      ? "music"
      : category.includes("anime")
      ? "anime"
      : rawType === "series"
      ? "series"
      : "movie";

  const cleanedTitle = cleanQuery(rawTitle);

  try {
    let results = await runCoverQueries(cleanedTitle, resolvedType, sourceFilter);
    let normalizedQuery = cleanedTitle;

    if (results.length < 4 && getGeminiApiKey(env)) {
      try {
        const interaction = await callGeminiInteractions(
          env,
          {
            model: "gemini-helium",
            input: `Encuentra el título oficial más conocido en inglés o idioma original para buscar la portada real de "${rawTitle}" (tipo: ${resolvedType}). Responde ÚNICAMENTE con un JSON válido: {"query":"título oficial corto"}`,
            tools: [{ type: "google_search" }],
            generation_config: { thinking_level: "low" },
          },
          10000
        );
        const parsed = extractJsonObject(extractOutputText(interaction));
        if (
          parsed &&
          typeof parsed.query === "string" &&
          parsed.query.trim() &&
          parsed.query.trim().toLowerCase() !== cleanedTitle.toLowerCase()
        ) {
          normalizedQuery = parsed.query.trim();
          const extra = await runCoverQueries(normalizedQuery, resolvedType, sourceFilter);
          const seen = new Set(results.map((r) => r.url));
          for (const item of extra) {
            if (!seen.has(item.url)) {
              seen.add(item.url);
              results.push(item);
            }
          }
          results = results
            .map((item) => ({
              item,
              score: scoreCover(item, normalizedQuery, resolvedType),
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 20)
            .map((x) => x.item);
        }
      } catch {
        // Keep direct catalog results if Gemini query normalization fails
      }
    }

    return jsonResponse(
      {
        success: true,
        queryUsed: normalizedQuery,
        results,
      },
      200,
      origin
    );
  } catch {
    return jsonResponse(
      { error: "No se pudieron consultar portadas en este momento." },
      502,
      origin
    );
  }
}
