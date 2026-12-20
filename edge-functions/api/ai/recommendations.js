import {
  callGeminiInteractions,
  extractJsonObject,
  extractOutputText,
  getGeminiApiKey,
  handleOptions,
  jsonResponse,
  resolveAllowedOrigin,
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

  const queryClean = typeof body?.query === "string" ? body.query.trim().slice(0, 240) : "";
  if (!queryClean) {
    return jsonResponse({ error: "Escribe qué te gustaría ver o escuchar." }, 400, origin);
  }

  const catalogItems = Array.isArray(body?.catalog) ? body.catalog.slice(0, 140) : [];
  if (catalogItems.length === 0) {
    return jsonResponse(
      {
        success: true,
        source: "catalog-empty",
        data: {
          recommendationText: "El catálogo está vacío actualmente.",
          matchedItemIds: [],
        },
      },
      200,
      origin
    );
  }

  if (!getGeminiApiKey(env)) {
    return jsonResponse(
      { error: "Servicio de IA pendiente de configurar en el servidor." },
      503,
      origin
    );
  }

  try {
    const compactCatalog = catalogItems.map((c) => ({
      id: String(c?.id || ""),
      title: String(c?.title || ""),
      category: String(c?.category || ""),
      type: String(c?.type || ""),
      year: c?.year ? String(c.year) : undefined,
      artist: c?.artist ? String(c.artist) : undefined,
      tags: Array.isArray(c?.tags) ? c.tags.slice(0, 6) : [],
      description: String(c?.description || "").slice(0, 140),
    }));

    const interaction = await callGeminiInteractions(env, {
      model: "gemini-helium",
      system_instruction:
        "Eres el recomendador inteligente de StreamFlow · AuraCine. Analiza la intención, estado de ánimo, género, idioma o tipo (película, serie, anime, dorama, música) y devuelve SOLO IDs exactos del catálogo proporcionado, ordenados del más relevante al menos relevante. Responde en español, natural y breve.",
      input: `El usuario busca: "${queryClean}".\nCatálogo real disponible:\n${JSON.stringify(
        compactCatalog
      )}`,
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

    const parsed = extractJsonObject(extractOutputText(interaction)) || {};
    const validIds = new Set(compactCatalog.map((c) => c.id));
    const matched = Array.isArray(parsed.matchedItemIds)
      ? parsed.matchedItemIds
          .filter((id) => typeof id === "string" && validIds.has(id))
          .slice(0, 8)
      : [];

    return jsonResponse(
      {
        success: true,
        source: "gemini-helium",
        data: {
          recommendationText: String(
            parsed.recommendationText || "Estas opciones encajan muy bien con lo que buscas."
          ),
          matchedItemIds: matched,
        },
      },
      200,
      origin
    );
  } catch {
    return jsonResponse(
      { error: "No se pudieron obtener recomendaciones en este momento." },
      502,
      origin
    );
  }
}
