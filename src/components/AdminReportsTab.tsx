import React, { useEffect, useMemo, useState } from "react";
import { Bug, Lightbulb, Trash2, Save, ExternalLink } from "lucide-react";
import {
  deleteFeedbackReport,
  subscribeAllReports,
  updateReportStatus,
} from "@/src/lib/feedback";
import { formatShortTimestamp } from "@/src/lib/social";
import { FeedbackKind, FeedbackReport, FeedbackStatus } from "@/src/types";
import { cn } from "@/src/lib/utils";
import { getFirestoreErrorMessage } from "@/src/lib/firebase";

interface AdminReportsTabProps {
  showToast: (text: string, type: "success" | "error") => void;
}

export default function AdminReportsTab({ showToast }: AdminReportsTabProps) {
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [kindFilter, setKindFilter] = useState<"all" | FeedbackKind>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | FeedbackStatus>("all");
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string, FeedbackStatus>>({});

  useEffect(() => {
    const unsub = subscribeAllReports((list) => {
      setReports(list);
    });
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    return reports.filter((r) => {
      if (kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      return true;
    });
  }, [reports, kindFilter, statusFilter]);

  const handleSaveReport = async (rep: FeedbackReport) => {
    try {
      const nextStatus = statusDraft[rep.id] ?? rep.status;
      const nextNote = notesDraft[rep.id] ?? rep.adminNote ?? "";
      await updateReportStatus(rep.id, nextStatus, nextNote);
      showToast("Reporte actualizado.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const handleDelete = async (repId: string) => {
    try {
      await deleteFeedbackReport(repId);
      showToast("Reporte eliminado.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#0a0a0c] border border-white/12 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white">Reportes y Sugerencias</h2>
          <p className="text-xs text-zinc-400">
            Revisa errores reportados e ideas enviadas desde la página de Soporte.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as "all" | FeedbackKind)}
            className="h-9 px-3 rounded-xl bg-black border border-white/15 text-xs font-bold text-white outline-none"
          >
            <option value="all">Todos los tipos</option>
            <option value="bug">Errores</option>
            <option value="suggestion">Sugerencias</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | FeedbackStatus)}
            className="h-9 px-3 rounded-xl bg-black border border-white/15 text-xs font-bold text-white outline-none"
          >
            <option value="all">Todos los estados</option>
            <option value="pending">Pendiente</option>
            <option value="reviewing">En revisión</option>
            <option value="resolved">Resuelto</option>
          </select>
          <a
            href="./soporte.html"
            target="_blank"
            rel="noreferrer"
            className="w-9 h-9 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-300 flex items-center justify-center"
            title="Abrir Soporte"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-10 text-center text-xs text-zinc-400">
          No hay reportes con este filtro.
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((rep) => {
            const currentStatus = statusDraft[rep.id] ?? rep.status;
            const currentNote = notesDraft[rep.id] ?? rep.adminNote ?? "";
            return (
              <div
                key={rep.id}
                className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-zinc-400 flex-wrap">
                      {rep.kind === "bug" ? (
                        <span className="inline-flex items-center gap-1 text-red-300">
                          <Bug className="w-3.5 h-3.5" /> Error
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 accent-solid-text">
                          <Lightbulb className="w-3.5 h-3.5" /> Sugerencia
                        </span>
                      )}
                      <span>·</span>
                      <span className="uppercase">{rep.device}</span>
                      <span>·</span>
                      <span className="font-mono">{formatShortTimestamp(rep.createdAt)}</span>
                      {rep.createdByName && (
                        <>
                          <span>·</span>
                          <span>{rep.createdByName}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white">{rep.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(rep.id)}
                    className="w-8 h-8 rounded-lg bg-white/6 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="Eliminar reporte"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {rep.description}
                </p>

                <div className="pt-2 border-t border-white/8 flex flex-col sm:flex-row gap-2">
                  <select
                    value={currentStatus}
                    onChange={(e) =>
                      setStatusDraft((prev) => ({
                        ...prev,
                        [rep.id]: e.target.value as FeedbackStatus,
                      }))
                    }
                    className={cn(
                      "h-10 px-3 rounded-xl bg-black border border-white/15 text-xs font-bold text-white outline-none sm:w-40 shrink-0"
                    )}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="reviewing">En revisión</option>
                    <option value="resolved">Resuelto</option>
                  </select>
                  <input
                    type="text"
                    value={currentNote}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [rep.id]: e.target.value }))
                    }
                    maxLength={500}
                    placeholder="Nota de respuesta visible para el usuario..."
                    className="flex-1 h-10 px-3 rounded-xl bg-black border border-white/15 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveReport(rep)}
                    className="h-10 px-4 rounded-xl accent-btn text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" /> Guardar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
