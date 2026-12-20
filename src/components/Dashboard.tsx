import React, { useMemo } from "react";
import {
  Film,
  Tv,
  Music,
  TrendingUp,
  Layers,
  Globe,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { ContentItem } from "@/src/types";
import { parseImageUrl } from "@/src/lib/utils";
import { useAccentTheme } from "@/src/lib/theme";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

interface DashboardProps {
  content: ContentItem[];
  onSelectItem?: (item: ContentItem) => void;
  onNavigateToCatalog?: () => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  Movies: "#ffffff",
  Series: "#d4d4d8",
  Música: "#a1a1aa",
  Anime: "#71717a",
  Doramas: "#e4e4e7",
  Documentales: "#52525b",
  Animación: "#bcbcc2",
  "Videos Random": "#3f3f46",
  Adulto: "#e11d48",
};

const DEFAULT_COLOR = "#d4d4d8";

function CustomTooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    return (
      <div className="bg-black/95 border border-white/14 p-3.5 rounded-2xl shadow-2xl backdrop-blur-xl text-xs space-y-1.5 min-w-[160px]">
        <p className="font-extrabold text-white text-sm border-b border-white/10 pb-1.5">
          {label}
        </p>
        {payload.map((entry: any, index: number) => (
          <div
            key={`item-${index}`}
            className="flex items-center justify-between gap-4 text-xs font-semibold"
          >
            <span className="flex items-center gap-1.5 text-zinc-400">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: entry.color || entry.fill }}
              />
              {entry.name}:
            </span>
            <span className="font-mono font-bold text-white tabular-nums">
              {typeof entry.value === "number"
                ? entry.value.toLocaleString()
                : entry.value}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function Dashboard({
  content,
  onSelectItem,
  onNavigateToCatalog,
}: DashboardProps) {
  const { meta: accentMeta } = useAccentTheme();
  const stats = useMemo(() => {
    const totalTitles = content.length;
    const movieCount = content.filter((c) => c.type === "movie").length;
    const seriesCount = content.filter((c) => c.type === "series").length;
    const musicCount = content.filter((c) => c.type === "music").length;
    const categoriesCount = new Set(content.map((c) => c.category).filter(Boolean)).size;
    const totalEpisodes = content.reduce(
      (acc, c) => acc + (c.type === "series" ? c.episodes?.length || 0 : 0),
      0
    );

    return {
      totalTitles,
      movieCount,
      seriesCount,
      musicCount,
      categoriesCount,
      totalEpisodes,
    };
  }, [content]);

  const { monthlyGrowthData, undatedCount } = useMemo(() => {
    const monthMap: Record<
      string,
      { newMovies: number; newSeries: number; newMusic: number; totalNew: number }
    > = {};

    const now = new Date();
    const monthsOrder: string[] = [];
    const monthNames = [
      "Ene",
      "Feb",
      "Mar",
      "Abr",
      "May",
      "Jun",
      "Jul",
      "Ago",
      "Sep",
      "Oct",
      "Nov",
      "Dic",
    ];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
      monthsOrder.push(key);
      monthMap[key] = { newMovies: 0, newSeries: 0, newMusic: 0, totalNew: 0 };
    }

    let missingDateCount = 0;
    content.forEach((item) => {
      let date: Date | null = null;
      if (item.addedAt?.seconds) {
        date = new Date(item.addedAt.seconds * 1000);
      } else if (item.addedAt instanceof Date) {
        date = item.addedAt;
      } else if (typeof item.addedAt === "string" || typeof item.addedAt === "number") {
        date = new Date(item.addedAt);
      }

      if (!date || isNaN(date.getTime())) {
        missingDateCount += 1;
        return;
      }

      const key = `${monthNames[date.getMonth()]} ${date.getFullYear()}`;
      if (!monthMap[key]) {
        monthMap[key] = { newMovies: 0, newSeries: 0, newMusic: 0, totalNew: 0 };
        if (!monthsOrder.includes(key)) monthsOrder.push(key);
      }

      monthMap[key].totalNew += 1;
      if (item.type === "music") monthMap[key].newMusic += 1;
      else if (item.type === "series") monthMap[key].newSeries += 1;
      else monthMap[key].newMovies += 1;
    });

    let runningTotal = missingDateCount;
    const series = monthsOrder.map((month) => {
      const m = monthMap[month] || {
        newMovies: 0,
        newSeries: 0,
        newMusic: 0,
        totalNew: 0,
      };
      runningTotal += m.totalNew;
      return {
        month,
        "Catálogo Total": runningTotal,
        Películas: m.newMovies,
        Series: m.newSeries,
        Música: m.newMusic,
      };
    });

    return { monthlyGrowthData: series, undatedCount: missingDateCount };
  }, [content]);

  const categoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    content.forEach((item) => {
      const cat = item.category || "General";
      counts[cat] = (counts[cat] || 0) + 1;
    });

    return Object.entries(counts)
      .map(([name, value]) => ({
        name,
        value,
        color: CATEGORY_COLORS[name] || DEFAULT_COLOR,
      }))
      .sort((a, b) => b.value - a.value);
  }, [content]);

  const recentItems = useMemo(() => content.slice(0, 6), [content]);

  return (
    <div className="space-y-8">
      {/* Core Catalog KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0a0a0c] border border-white/10 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold">Catálogo total</span>
            <div className="w-8 h-8 rounded-xl bg-white/8 text-white flex items-center justify-center">
              <FolderOpen className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
            {stats.totalTitles}
          </h3>
          <p className="text-xs text-zinc-500 tabular-nums">
            {stats.categoriesCount} categorías activas
          </p>
        </div>

        <div className="bg-[#0a0a0c] border border-white/10 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold">Películas</span>
            <div className="w-8 h-8 rounded-xl bg-white/6 text-zinc-200 flex items-center justify-center">
              <Film className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
            {stats.movieCount}
          </h3>
          <p className="text-xs text-zinc-500">Cine HD y red lenta</p>
        </div>

        <div className="bg-[#0a0a0c] border border-white/10 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold">Series y anime</span>
            <div className="w-8 h-8 rounded-xl bg-white/6 text-zinc-200 flex items-center justify-center">
              <Tv className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
            {stats.seriesCount}
          </h3>
          <p className="text-xs text-zinc-500 tabular-nums">
            {stats.totalEpisodes} episodios publicados
          </p>
        </div>

        <div className="bg-[#0a0a0c] border border-white/10 rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold">Música MP3</span>
            <div className="w-8 h-8 rounded-xl bg-white/8 text-zinc-200 flex items-center justify-center">
              <Music className="w-4 h-4" />
            </div>
          </div>
          <h3 className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
            {stats.musicCount}
          </h3>
          <p className="text-xs text-zinc-500">Con listas personales</p>
        </div>
      </div>

      {/* Growth & Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/8 pb-4">
            <div className="space-y-1">
              <h2 className="text-lg font-black text-white flex items-center gap-2.5">
                <TrendingUp className="w-5 h-5 text-white" />
                Crecimiento del Catálogo
              </h2>
              <p className="text-xs text-zinc-500">
                Publicaciones acumuladas en StreamFlow · AuraCine
                {undatedCount > 0 ? ` (${undatedCount} sin fecha)` : ""}
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-zinc-300 tabular-nums">
              Total: {stats.totalTitles}
            </span>
          </div>

          <div className="h-[280px] sm:h-[310px] w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyGrowthData}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="growthTotalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={accentMeta.hex} stopOpacity={0.38} />
                    <stop offset="95%" stopColor={accentMeta.hex} stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="growthMusicGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a1a1aa" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#a1a1aa" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f1f23" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="#71717a"
                  fontSize={11}
                  tickLine={false}
                  axisLine={{ stroke: "#27272a" }}
                />
                <YAxis stroke="#71717a" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ paddingTop: "12px", fontSize: "12px" }} iconType="circle" />
                <Area
                  type="monotone"
                  dataKey="Catálogo Total"
                  stroke={accentMeta.hex}
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#growthTotalGrad)"
                  activeDot={{ r: 6, fill: accentMeta.hex, stroke: "#000000", strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="Música"
                  stroke="#a1a1aa"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#growthMusicGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-5 flex flex-col justify-between">
          <div className="space-y-1 border-b border-white/8 pb-4">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-zinc-200" />
              Por Categoría
            </h3>
            <p className="text-xs text-zinc-500">
              Distribución actual del catálogo
            </p>
          </div>

          <div className="h-[210px] w-full relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip content={<CustomTooltip />} />
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {categoryData.map((entry, index) => (
                    <Cell
                      key={`cell-cat-${index}`}
                      fill={entry.color}
                      stroke="#0a0a0c"
                      strokeWidth={2}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-black text-white font-mono tabular-nums">
                {stats.totalTitles}
              </span>
              <span className="text-[11px] text-zinc-500 font-semibold">Títulos</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-white/8 max-h-32 overflow-y-auto custom-scrollbar">
            {categoryData.map((cat) => (
              <span
                key={cat.name}
                className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5 mr-2"
              >
                <span
                  className="w-2 h-2 rounded-xs inline-block"
                  style={{ backgroundColor: cat.color }}
                />
                <span>{cat.name}</span>
                <span className="text-zinc-500 font-mono tabular-nums">({cat.value})</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Recently Published Items */}
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between border-b border-white/8 pb-4">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-zinc-200" />
              Publicaciones Recientes
            </h2>
            <p className="text-xs text-zinc-500">
              Pulsa un título para editar portada, enlaces o destacado
            </p>
          </div>
          {onNavigateToCatalog && (
            <button
              type="button"
              onClick={onNavigateToCatalog}
              className="text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <span>Gestionar</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentItems.length === 0 ? (
          <p className="text-center py-10 text-zinc-500 text-xs">
            Aún no hay publicaciones en el catálogo.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentItems.map((item) => {
              const fallback = item.type === "music" ? musicVinylCover : cinemaDefaultPoster;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectItem?.(item)}
                  className="p-3 rounded-2xl bg-black border border-white/10 hover:border-white/40 transition-all flex items-center gap-3 text-left cursor-pointer group"
                >
                  <div className="w-11 h-14 rounded-lg overflow-hidden bg-zinc-950 shrink-0 border border-white/10">
                    <img
                      src={parseImageUrl(item.posterUrl) || fallback}
                      alt=""
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = fallback;
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate group-hover:text-zinc-200 transition-colors">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">
                      {item.type === "music"
                        ? item.artist || "Música"
                        : item.type === "series"
                        ? `${item.episodes?.length || 0} episodios`
                        : "Película"}{" "}
                      · {item.category}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
