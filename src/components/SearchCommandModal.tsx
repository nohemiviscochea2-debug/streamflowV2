import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Search,
  Sparkles,
  X,
  Clock,
  Film,
  Tv,
  Music,
  Play,
  CornerDownLeft,
  Trash2,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ContentItem } from "@/src/types";
import { normalizeSearchText } from "@/src/lib/catalogCache";
import { getAIAssistedRecommendations } from "@/src/lib/gemini";
import { parseImageUrl, cn } from "@/src/lib/utils";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

interface SearchCommandModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: ContentItem[];
  onSelectContent: (item: ContentItem) => void;
  initialQuery?: string;
}

const RECENT_SEARCHES_KEY = "auracine_recent_searches_v2";
const MAX_RECENT = 6;

const QUICK_MOODS = [
  "Acción intensa para hoy",
  "Algo corto y relajante",
  "Anime con gran historia",
  "Música para concentrarse",
  "Ciencia ficción o misterio",
];

type SearchTab = "all" | "movie" | "series" | "anime" | "music" | "ai";

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s): s is string => typeof s === "string").slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const prev = readRecentSearches().filter(
    (s) => s.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...prev].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export default function SearchCommandModal({
  isOpen,
  onClose,
  content,
  onSelectContent,
  initialQuery = "",
}: SearchCommandModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<SearchTab>("all");
  const [recent, setRecent] = useState<string[]>(() => readRecentSearches());
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // AI Mode State
  const [aiMood, setAiMood] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<ContentItem[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSource, setAiSource] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery(initialQuery);
      setSelectedIndex(0);
      setRecent(readRecentSearches());
      const timer = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [isOpen, initialQuery]);

  const matches = useMemo(() => {
    if (activeTab === "ai") return [];

    const fullNorm = normalizeSearchText(query);
    const tokens = fullNorm
      .split(/[\s\-_.:,/]+/)
      .filter(Boolean);
    const compactQuery = fullNorm.replace(/[\s\-_.:,/]+/g, "");

    const pool = content.filter((item) => {
      if (activeTab === "movie") {
        return item.type === "movie" || item.category === "Movies";
      }
      if (activeTab === "series") {
        return item.type === "series" || item.category === "Series";
      }
      if (activeTab === "anime") {
        return normalizeSearchText(item.category).includes("anime");
      }
      if (activeTab === "music") {
        return item.type === "music" || item.category === "Música";
      }
      return true;
    });

    if (tokens.length === 0) {
      return pool.slice(0, 12);
    }

    const compact = (s: string) => s.replace(/[\s\-_.:,/]+/g, "");
    const strictHits: Array<{ item: ContentItem; score: number }> = [];
    const partialHits: Array<{ item: ContentItem; score: number; hitCount: number }> = [];

    for (const item of pool) {
      const titleNorm = normalizeSearchText(item.title);
      const artistNorm = normalizeSearchText(item.artist || "");
      const albumNorm = normalizeSearchText(item.album || "");
      const catNorm = normalizeSearchText(item.category);
      const descNorm = normalizeSearchText(item.description);
      const tagsNorm = (item.tags || []).map((t) => normalizeSearchText(t)).join(" ");
      const kwNorm = (item.searchKeywords || []).map((k) => normalizeSearchText(k)).join(" ");
      const yearStr = item.year ? String(item.year) : "";

      const haystack = `${titleNorm} ${artistNorm} ${albumNorm} ${catNorm} ${tagsNorm} ${kwNorm} ${yearStr} ${descNorm}`;
      const haystackCompact = compact(`${titleNorm} ${artistNorm} ${albumNorm} ${tagsNorm} ${kwNorm}`);
      const titleCompact = compact(titleNorm);

      let score = 0;
      let hitCount = 0;

      // Exact phrase / compact title match boost (e.g. "spiderman" -> "Spider-Man")
      if (titleNorm === fullNorm || (compactQuery.length >= 3 && titleCompact === compactQuery)) {
        score += 40;
      } else if (titleNorm.startsWith(fullNorm) || (compactQuery.length >= 3 && titleCompact.startsWith(compactQuery))) {
        score += 24;
      } else if (titleNorm.includes(fullNorm) || (compactQuery.length >= 3 && titleCompact.includes(compactQuery))) {
        score += 14;
      } else if (compactQuery.length >= 4 && haystackCompact.includes(compactQuery)) {
        score += 10;
      }

      for (const token of tokens) {
        const tokenCompact = compact(token);
        if (titleNorm.startsWith(token) || titleCompact.startsWith(tokenCompact)) {
          score += 9;
          hitCount++;
        } else if (titleNorm.includes(token) || titleCompact.includes(tokenCompact)) {
          score += 6;
          hitCount++;
        } else if (artistNorm.includes(token) || albumNorm.includes(token)) {
          score += 5;
          hitCount++;
        } else if (catNorm.includes(token) || tagsNorm.includes(token) || yearStr === token) {
          score += 3;
          hitCount++;
        } else if (kwNorm.includes(token) || haystack.includes(token) || (tokenCompact.length >= 3 && haystackCompact.includes(tokenCompact))) {
          score += 2;
          hitCount++;
        }
      }

      if (item.isFeatured) score += 1;

      if (hitCount === tokens.length || score >= 14) {
        strictHits.push({ item, score });
      } else if (hitCount > 0 && tokens.length >= 2) {
        partialHits.push({ item, score, hitCount });
      }
    }

    if (strictHits.length > 0) {
      strictHits.sort((a, b) => b.score - a.score);
      return strictHits.slice(0, 20).map((s) => s.item);
    }

    // Fallback to partial matches when multi-word query has typos or extra words
    partialHits.sort((a, b) => b.hitCount - a.hitCount || b.score - a.score);
    return partialHits.slice(0, 14).map((s) => s.item);
  }, [content, query, activeTab]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, activeTab]);

  const handleSelectItem = (item: ContentItem) => {
    if (query.trim()) {
      setRecent(saveRecentSearch(query));
    }
    onSelectContent(item);
    onClose();
  };

  const handleRunAI = async (promptText?: string) => {
    const mood = (promptText ?? aiMood).trim();
    if (!mood) return;
    setAiMood(mood);
    setAiLoading(true);
    setAiError(null);
    setAiMessage(null);
    try {
      const response = await getAIAssistedRecommendations(mood, content);
      const mapped = (response.matchedItemIds || [])
        .map((id) => content.find((c) => c.id === id))
        .filter((x): x is ContentItem => Boolean(x));
      setAiResults(mapped);
      setAiMessage(response.recommendationText || null);
      setAiSource(response.source || null);
      if (mapped.length === 0) {
        setAiError("No encontramos coincidencias exactas en el catálogo actual.");
      }
    } catch {
      setAiError("No se pudieron cargar recomendaciones en este momento.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }

    if (activeTab === "ai") return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        matches.length > 0 ? (prev + 1) % matches.length : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        matches.length > 0 ? (prev - 1 + matches.length) % matches.length : 0
      );
    } else if (e.key === "Enter" && matches[selectedIndex]) {
      e.preventDefault();
      handleSelectItem(matches[selectedIndex]);
    }
  };

  const clearRecent = () => {
    setRecent([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore
    }
  };

  const tabs: Array<{ id: SearchTab; label: string; icon?: React.ReactNode }> = [
    { id: "all", label: "Todo" },
    { id: "movie", label: "Películas" },
    { id: "series", label: "Series" },
    { id: "anime", label: "Anime" },
    { id: "music", label: "Música" },
    { id: "ai", label: "¿Qué veo hoy?", icon: <Sparkles className="w-3 h-3" /> },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xl flex items-start justify-center pt-[6vh] sm:pt-[10vh] px-3 sm:px-6"
        >
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-2xl bg-[#0a0a0c] border border-white/14 rounded-3xl shadow-[0_28px_90px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col max-h-[82vh]"
          >
            {/* Input Row */}
            {activeTab !== "ai" ? (
              <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10">
                <Search className="w-5 h-5 text-zinc-400 shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Busca películas, series, anime, artistas o año..."
                  className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-zinc-500 outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-2 py-1 rounded-lg border border-white/12 text-[10px] font-mono text-zinc-400 hover:text-white cursor-pointer"
                >
                  ESC
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-white/10">
                <Sparkles className="w-5 h-5 text-white shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={aiMood}
                  onChange={(e) => setAiMood(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleRunAI();
                    }
                  }}
                  placeholder="Ej: una peli de suspenso corta para esta noche..."
                  className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="button"
                  disabled={aiLoading || !aiMood.trim()}
                  onClick={() => handleRunAI()}
                  className="px-3.5 py-1.5 rounded-xl accent-btn disabled:opacity-40 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                  <span>Sugerir</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Tabs */}
            <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-white/8 overflow-x-auto no-scrollbar bg-black/40">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer shrink-0",
                      isActive
                        ? "accent-btn border accent-border"
                        : "text-zinc-400 hover:text-white hover:bg-white/8 border border-transparent"
                    )}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-4">
              {activeTab === "ai" ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
                      Ideas rápidas
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_MOODS.map((mood) => (
                        <button
                          key={mood}
                          type="button"
                          onClick={() => handleRunAI(mood)}
                          className="px-3 py-1.5 rounded-xl bg-[#111114] hover:bg-white/10 border border-white/10 hover:border-white/35 text-xs text-zinc-300 hover:text-white transition-colors cursor-pointer"
                        >
                          {mood}
                        </button>
                      ))}
                    </div>
                  </div>

                  {aiLoading && (
                    <div className="py-10 flex flex-col items-center justify-center gap-3 text-zinc-400 text-xs">
                      <Loader2 className="w-6 h-6 text-white animate-spin" />
                      <span>Analizando el catálogo para ti...</span>
                    </div>
                  )}

                  {!aiLoading && aiError && (
                    <div className="p-4 rounded-2xl bg-[#111114] border border-white/10 text-xs text-zinc-300 text-center">
                      {aiError}
                    </div>
                  )}

                  {!aiLoading && aiResults.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          Recomendaciones para ti
                        </span>
                        {aiSource === "gemini" && (
                          <span className="text-[10px] font-semibold text-zinc-300 flex items-center gap-1">
                            <Sparkles className="w-3 h-3" /> IA
                          </span>
                        )}
                      </div>
                      {aiMessage && (
                        <p className="text-xs text-zinc-300 px-1 leading-relaxed">
                          {aiMessage}
                        </p>
                      )}
                      {aiResults.map((item) => {
                        const isMusic = item.type === "music";
                        const thumb =
                          parseImageUrl(item.posterUrl) ||
                          (isMusic ? musicVinylCover : cinemaDefaultPoster);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectItem(item)}
                            className="w-full flex items-center gap-3.5 p-2.5 rounded-2xl bg-[#111114] hover:bg-zinc-900 border border-white/8 hover:border-white/35 text-left transition-all cursor-pointer group"
                          >
                            <img
                              src={thumb}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = isMusic
                                  ? musicVinylCover
                                  : cinemaDefaultPoster;
                              }}
                              className="w-12 h-16 rounded-xl object-cover shrink-0 bg-black"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-white truncate group-hover:text-zinc-200">
                                  {item.title}
                                </span>
                                {item.year && (
                                  <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                                    {item.year}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-zinc-400 line-clamp-2 leading-snug">
                                {item.description || `${item.category}${item.artist ? ` · ${item.artist}` : ""}`}
                              </p>
                            </div>
                            <Play className="w-4 h-4 text-zinc-500 group-hover:text-white shrink-0 mr-1" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Recent searches when query empty */}
                  {!query.trim() && recent.length > 0 && (
                    <div className="space-y-2 pb-2 border-b border-white/8">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                          <Clock className="w-3 h-3" /> Búsquedas recientes
                        </span>
                        <button
                          type="button"
                          onClick={clearRecent}
                          className="text-[11px] text-zinc-500 hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Limpiar
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recent.map((term) => (
                          <button
                            key={term}
                            type="button"
                            onClick={() => setQuery(term)}
                            className="px-3 py-1 rounded-lg bg-[#111114] hover:bg-zinc-900 border border-white/10 text-xs text-zinc-300 hover:text-white cursor-pointer transition-colors"
                          >
                            {term}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matches List */}
                  {matches.length === 0 ? (
                    <div className="py-12 text-center space-y-3">
                      <Search className="w-8 h-8 text-zinc-700 mx-auto" />
                      <p className="text-sm font-semibold text-zinc-300">
                        Sin resultados para "{query}"
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAiMood(query);
                          setActiveTab("ai");
                          handleRunAI(query);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-bold cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Preguntar a la IA</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-2 pb-1">
                        {query.trim()
                          ? `${matches.length} ${matches.length === 1 ? "resultado" : "resultados"}`
                          : "Sugeridos del catálogo"}
                      </p>
                      {matches.map((item, idx) => {
                        const isSelected = idx === selectedIndex;
                        const isMusic = item.type === "music";
                        const thumb =
                          parseImageUrl(item.posterUrl) ||
                          (isMusic ? musicVinylCover : cinemaDefaultPoster);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(idx)}
                            onClick={() => handleSelectItem(item)}
                            className={cn(
                              "w-full flex items-center gap-3 p-2 rounded-2xl text-left transition-colors cursor-pointer border",
                              isSelected
                                ? "bg-white/10 border-white/40 text-white"
                                : "bg-transparent border-transparent text-zinc-200 hover:bg-white/6"
                            )}
                          >
                            <img
                              src={thumb}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).src = isMusic
                                  ? musicVinylCover
                                  : cinemaDefaultPoster;
                              }}
                              className="w-10 h-14 rounded-lg object-cover shrink-0 bg-black border border-white/10"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-sm font-bold text-white truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-zinc-400 truncate flex items-center gap-1.5">
                                {isMusic ? (
                                  <Music className="w-3 h-3 text-zinc-300 shrink-0" />
                                ) : item.type === "series" ? (
                                  <Tv className="w-3 h-3 text-zinc-400 shrink-0" />
                                ) : (
                                  <Film className="w-3 h-3 text-zinc-400 shrink-0" />
                                )}
                                <span>
                                  {isMusic
                                    ? item.artist || "Música"
                                    : item.type === "series"
                                    ? "Serie"
                                    : "Película"}
                                  {item.category ? ` · ${item.category}` : ""}
                                  {item.year ? ` · ${item.year}` : ""}
                                </span>
                              </p>
                            </div>
                            {isSelected && (
                              <CornerDownLeft className="w-4 h-4 text-zinc-200 shrink-0 mr-1.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer hint */}
            <div className="px-4 py-2.5 border-t border-white/8 bg-black/50 flex items-center justify-between text-[11px] text-zinc-500">
              <div className="hidden sm:flex items-center gap-3">
                <span>↑↓ navegar</span>
                <span>↵ abrir</span>
                <span>ESC cerrar</span>
              </div>
              <span className="font-semibold text-zinc-400">
                StreamFlow · AuraCine
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
