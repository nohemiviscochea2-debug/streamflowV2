import React, { useEffect, useMemo, useState } from "react";
import { Star, Flag, Trash2, Edit2, Download, Check, Lock } from "lucide-react";
import { auth } from "@/src/lib/firebase";
import { ContentItem, ContentReview } from "@/src/types";
import {
  calculateRatingStats,
  deleteReview,
  fetchContentReviews,
  reportModerationTarget,
  upsertReview,
} from "@/src/lib/reviews";
import {
  evaluateOfflineEligibility,
  startOrResumeDownload,
} from "@/src/lib/offlineLibrary";
import { cn } from "@/src/lib/utils";
import { useTypingFx, TypingSparksOverlay, KeyboardSoundToggle } from "@/src/components/TypingFxInput";

interface ContentReviewsSectionProps {
  item: ContentItem;
  activeSourceUrl?: string;
}

export default function ContentReviewsSection({
  item,
  activeSourceUrl,
}: ContentReviewsSectionProps) {
  const [reviews, setReviews] = useState<ContentReview[]>([]);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const typingFx = useTypingFx();

  const user = auth.currentUser;
  const offlineCheck = useMemo(
    () => evaluateOfflineEligibility(activeSourceUrl),
    [activeSourceUrl]
  );

  const stats = useMemo(() => calculateRatingStats(reviews), [reviews]);

  const load = async () => {
    const list = await fetchContentReviews(item.id);
    setReviews(list);
  };

  useEffect(() => {
    void load();
  }, [item.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await upsertReview({
        contentId: item.id,
        contentTitle: item.title,
        rating,
        text,
        spoiler,
        isEdit: Boolean(editingId),
      });
      setText("");
      setSpoiler(false);
      setEditingId(null);
      setStatusMsg({ type: "ok", text: "Reseña publicada correctamente." });
      await load();
    } catch (err: any) {
      setStatusMsg({ type: "error", text: err?.message || "No se pudo guardar tu reseña." });
    }
  };

  const handleDownload = async () => {
    if (!activeSourceUrl || !offlineCheck.allowed) return;
    setDownloading(true);
    try {
      await startOrResumeDownload(item, activeSourceUrl);
      setStatusMsg({
        type: "ok",
        text: "Guardado en tu Biblioteca sin conexión (Centro StreamFlow).",
      });
    } catch (err: any) {
      setStatusMsg({
        type: "error",
        text: err?.message || "No se pudo descargar esta fuente.",
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-4 border-t border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 text-amber-400">
            <Star className="w-4 h-4 fill-amber-400" />
            <span className="font-mono font-bold text-white tabular-nums">
              {stats.count > 0 ? stats.average.toFixed(1) : "—"}
            </span>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {stats.count} reseña(s)
          </span>
        </div>

        {/* Authorized Direct Offline Download Button */}
        {activeSourceUrl && (
          offlineCheck.allowed ? (
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {downloading ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              <span>{downloading ? "Guardando..." : "Guardar sin conexión"}</span>
            </button>
          ) : (
            <span
              title={offlineCheck.reason}
              className="text-[11px] text-zinc-400 flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Solo en línea</span>
            </span>
          )
        )}
      </div>

      {statusMsg && (
        <div
          className={cn(
            "px-3 py-2 rounded-xl text-xs font-semibold border",
            statusMsg.type === "ok"
              ? "bg-emerald-950/50 border-emerald-500/35 text-emerald-200"
              : "bg-red-950/50 border-red-500/35 text-red-200"
          )}
        >
          {statusMsg.text}
        </div>
      )}

      {user && (
        <form onSubmit={handleSubmit} className="space-y-2.5 bg-black/50 border border-white/10 rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} estrellas`}
                  className="p-1 cursor-pointer"
                >
                  <Star
                    className={cn(
                      "w-4 h-4",
                      star <= rating
                        ? "text-amber-400 fill-amber-400"
                        : "text-zinc-600"
                    )}
                  />
                </button>
              ))}
            </div>
            <label className="text-[11px] text-zinc-400 flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={spoiler}
                onChange={(e) => setSpoiler(e.target.checked)}
              />
              <span>Contiene spoiler</span>
            </label>
          </div>
          <div className="relative flex gap-2 items-center">
            <TypingSparksOverlay sparks={typingFx.sparks} />
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={typingFx.onKeyDown}
              placeholder="Escribe tu opinión o reseña..."
              maxLength={1200}
              style={
                typingFx.isTyping
                  ? {
                      borderColor: typingFx.accentColor,
                      boxShadow: `0 0 16px ${typingFx.accentColor}50`,
                    }
                  : undefined
              }
              className="flex-1 min-h-[42px] bg-[#0d0d11] border border-white/15 rounded-xl px-3 text-xs text-white outline-none transition-all duration-150"
            />
            <KeyboardSoundToggle
              enabled={typingFx.soundEnabled}
              onToggle={typingFx.toggleKeyboardSound}
              className="hidden sm:flex w-10 h-[42px]"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-white text-black text-xs font-black cursor-pointer shrink-0"
            >
              {editingId ? "Guardar" : "Publicar"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2 max-h-60 overflow-y-auto">
        {reviews.length === 0 ? (
          <p className="text-xs text-zinc-500">Sé la primera persona en valorar este título.</p>
        ) : (
          reviews.map((r) => (
            <div
              key={r.id}
              className="bg-black/40 border border-white/8 rounded-xl p-3 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-white truncate">{r.authorName}</span>
                  <span className="font-mono text-amber-400">{"★".repeat(Math.round(r.rating))}</span>
                  {r.spoiler && (
                    <span className="text-[10px] font-mono text-amber-300 border border-amber-500/30 px-1.5 rounded">
                      SPOILER
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {user?.uid === r.authorUid && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(r.id);
                          setRating(r.rating);
                          setText(r.text);
                          setSpoiler(Boolean(r.spoiler));
                        }}
                        aria-label="Editar reseña"
                        className="text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteReview(r.id);
                          setReviews((prev) => prev.filter((x) => x.id !== r.id));
                        }}
                        aria-label="Eliminar reseña"
                        className="text-zinc-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {user && user.uid !== r.authorUid && (
                    <button
                      type="button"
                      onClick={async () => {
                        await reportModerationTarget({
                          targetType: "review",
                          targetId: r.id,
                          reason: "Contenido inapropiado o spam",
                        });
                        setStatusMsg({ type: "ok", text: "Reseña reportada para revisión." });
                      }}
                      title="Reportar reseña"
                      className="text-zinc-500 hover:text-amber-400 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-zinc-300 leading-relaxed">{r.text}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
