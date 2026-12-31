import React, { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ShieldAlert,
  Tv2,
  Users,
  EyeOff,
  RefreshCw,
  FileText,
  Gauge,
} from "lucide-react";
import { auth, db } from "@/src/lib/firebase";
import { apiUrl } from "@/src/lib/apiConfig";
import {
  AdminAuditLog,
  ContentReview,
  ModerationReport,
  PlayerErrorRecord,
  WatchPartyDoc,
} from "@/src/types";
import { closeWatchParty } from "@/src/lib/watchParty";
import { fetchAllReviewsForModeration, setReviewHidden } from "@/src/lib/reviews";
import { writeAdminAuditLog } from "@/src/lib/telemetry";
import { cn } from "@/src/lib/utils";

type SubSection =
  | "overview"
  | "watchparties"
  | "errors"
  | "moderation"
  | "accounts"
  | "audit"
  | "security";

interface SecurityAlert {
  id: string;
  severity: "info" | "warning" | "critical";
  category: string;
  message: string;
  uid?: string;
  path?: string;
  timestamp: number;
}

export default function AdminAdvancedTab({ contentCount }: { contentCount: number }) {
  const [section, setSection] = useState<SubSection>("overview");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [registeredUsersCount, setRegisteredUsersCount] = useState(0);
  const [activeParties, setActiveParties] = useState<WatchPartyDoc[]>([]);
  const [playerErrors, setPlayerErrors] = useState<PlayerErrorRecord[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [reviews, setReviews] = useState<ContentReview[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [suspensions, setSuspensions] = useState<{ id: string; reason: string; displayName?: string }[]>([]);

  // Account management inputs
  const [targetUid, setTargetUid] = useState("");
  const [targetReason, setTargetReason] = useState("");
  const [targetRole, setTargetRole] = useState<"moderator" | "admin" | "user">("moderator");

  // Server security alerts
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [alertsNote, setAlertsNote] = useState<string | null>(null);

  // Performance metrics (real browser Navigation Timing)
  const [perfSnap, setPerfSnap] = useState({ loadMs: 0, domMs: 0, heapMb: 0 });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [usersSnap, wpSnap, errSnap, repSnap, logSnap, suspSnap, revList] =
        await Promise.all([
          getDocs(query(collection(db, "public_profiles"), limit(200))).catch(() => null),
          getDocs(query(collection(db, "watch_parties"), limit(60))).catch(() => null),
          getDocs(query(collection(db, "player_errors"), orderBy("createdAt", "desc"), limit(80))).catch(() => null),
          getDocs(query(collection(db, "review_reports"), orderBy("createdAt", "desc"), limit(80))).catch(() => null),
          getDocs(query(collection(db, "admin_audit_logs"), orderBy("createdAt", "desc"), limit(80))).catch(() => null),
          getDocs(query(collection(db, "user_suspensions"), limit(80))).catch(() => null),
          fetchAllReviewsForModeration(),
        ]);

      setRegisteredUsersCount(usersSnap ? usersSnap.size : 0);
      setActiveParties(
        wpSnap
          ? wpSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WatchPartyDoc, "id">) }))
          : []
      );
      setPlayerErrors(
        errSnap
          ? errSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlayerErrorRecord, "id">) }))
          : []
      );
      setReports(
        repSnap
          ? repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, "id">) }))
          : []
      );
      setAuditLogs(
        logSnap
          ? logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditLog, "id">) }))
          : []
      );
      setSuspensions(
        suspSnap
          ? suspSnap.docs.map((d) => ({
              id: d.id,
              reason: String(d.data().reason || ""),
              displayName: d.data().displayName,
            }))
          : []
      );
      setReviews(revList);

      // Browser Navigation Timing snapshot
      if (typeof performance !== "undefined") {
        const nav = performance.getEntriesByType("navigation")[0] as
          | PerformanceNavigationTiming
          | undefined;
        const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
        setPerfSnap({
          loadMs: nav ? Math.round(nav.loadEventEnd || nav.duration || 0) : 0,
          domMs: nav ? Math.round(nav.domContentLoadedEventEnd || 0) : 0,
          heapMb: mem?.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / (1024 * 1024)) : 0,
        });
      }

      // Server security alerts (requires verified Custom Claim token)
      const user = auth.currentUser;
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const res = await fetch(apiUrl("/api/security/alerts"), {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          if (res.ok) {
            const data = await res.json();
            setAlerts(Array.isArray(data.alerts) ? data.alerts : []);
            setAlertsNote(null);
          } else {
            const err = await res.json().catch(() => ({}));
            setAlerts([]);
            setAlertsNote(
              err.error ||
                "Para leer alertas del servidor necesitas Custom Claims de administrador configurados en tu proyecto Firebase propio."
            );
          }
        } catch {
          setAlertsNote("Endpoint de alertas no disponible en modo sin conexión.");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const handleSuspendUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = targetUid.trim();
    const reason = targetReason.trim();
    if (!uid || reason.length < 3) {
      flash("Ingresa el UID del usuario y un motivo mínimo de 3 caracteres.");
      return;
    }
    try {
      await setDoc(doc(db, "user_suspensions", uid), {
        reason,
        suspendedBy: auth.currentUser?.uid || "admin",
        createdAt: serverTimestamp(),
      });
      await writeAdminAuditLog({
        action: "suspend_user",
        targetType: "user",
        targetId: uid,
        reason,
      });
      setTargetUid("");
      setTargetReason("");
      flash("Cuenta suspendida y registrada en auditoría.");
      await loadAll();
    } catch (err: any) {
      flash(err?.message || "Permisos insuficientes para suspender cuentas.");
    }
  };

  const handleAssignRole = async () => {
    const uid = targetUid.trim();
    if (!uid) {
      flash("Ingresa el UID de la cuenta.");
      return;
    }
    try {
      await setDoc(doc(db, "app_roles", uid), {
        role: targetRole,
        assignedBy: auth.currentUser?.uid || "superadmin",
        updatedAt: serverTimestamp(),
      });
      await writeAdminAuditLog({
        action: `assign_role_${targetRole}`,
        targetType: "role",
        targetId: uid,
        reason: `Rol asignado desde panel admin: ${targetRole}`,
      });
      flash(`Rol "${targetRole}" asignado a ${uid}.`);
    } catch (err: any) {
      flash(err?.message || "Solo el superadministrador puede modificar roles.");
    }
  };

  const openPartiesCount = activeParties.filter((p) => p.isOpen).length;
  const unresolvedErrorsCount = playerErrors.filter((e) => !e.resolved).length;
  const pendingReportsCount = reports.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-white">Administración Avanzada</h2>
          <p className="text-xs text-zinc-400">
            Supervisión real de usuarios, Watch Party, errores de reproducción, moderación, auditoría y seguridad.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="min-h-[40px] px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
          <span>Actualizar</span>
        </button>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 font-semibold">
          {statusMsg}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-white/10 pb-3">
        {[
          { id: "overview", label: "Resumen", icon: Activity },
          { id: "watchparties", label: `Watch Party (${openPartiesCount})`, icon: Tv2 },
          { id: "errors", label: `Errores (${unresolvedErrorsCount})`, icon: AlertTriangle },
          { id: "moderation", label: `Moderación (${pendingReportsCount})`, icon: EyeOff },
          { id: "accounts", label: "Cuentas y Roles", icon: Users },
          { id: "audit", label: "Auditoría", icon: FileText },
          { id: "security", label: "Alertas Seguridad", icon: ShieldAlert },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id as SubSection)}
              className={cn(
                "min-h-[40px] px-3 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer",
                section === t.id
                  ? "bg-white text-black border-white"
                  : "bg-black text-zinc-300 border-white/10 hover:border-white/25"
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overview KPIs */}
      {section === "overview" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Perfiles registrados", value: registeredUsersCount },
            { label: "Títulos en catálogo", value: contentCount },
            { label: "Salas Watch Party activas", value: openPartiesCount },
            { label: "Errores sin resolver", value: unresolvedErrorsCount },
            { label: "Reportes pendientes", value: pendingReportsCount },
            { label: "Cuentas suspendidas", value: suspensions.length },
            { label: "Carga inicial (DOM)", value: `${perfSnap.domMs} ms` },
            { label: "Memoria JS estimada", value: perfSnap.heapMb > 0 ? `${perfSnap.heapMb} MB` : "N/D" },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="bg-[#0a0a0d] border border-white/10 rounded-2xl p-4 space-y-1"
            >
              <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5" />
                <span>{kpi.label}</span>
              </p>
              <p className="text-2xl font-black text-white font-mono tabular-nums">{kpi.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Watch Parties */}
      {section === "watchparties" && (
        <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
          {activeParties.length === 0 ? (
            <p className="p-6 text-xs text-zinc-400 text-center">No hay salas registradas.</p>
          ) : (
            activeParties.map((p) => (
              <div key={p.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-white">
                    {p.contentTitle} <span className="font-mono text-zinc-400">#{p.code}</span>
                  </p>
                  <p className="text-zinc-400 font-mono">
                    Anfitrión: {p.hostName} · {p.participantUids.length}/{p.maxParticipants} ·{" "}
                    {p.isOpen ? "ABIERTA" : "CERRADA"}
                  </p>
                </div>
                {p.isOpen && (
                  <button
                    type="button"
                    onClick={async () => {
                      await closeWatchParty(p.id);
                      await writeAdminAuditLog({
                        action: "close_watch_party",
                        targetType: "watch_party",
                        targetId: p.id,
                        reason: "Cierre administrativo",
                      });
                      await loadAll();
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 font-bold cursor-pointer"
                  >
                    Cerrar sala
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Player Errors */}
      {section === "errors" && (
        <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
          {playerErrors.length === 0 ? (
            <p className="p-6 text-xs text-zinc-400 text-center">Sin errores de reproductor reportados.</p>
          ) : (
            playerErrors.map((err) => (
              <div key={err.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-white">
                    {err.contentTitle || err.contentId} ·{" "}
                    <span className="font-mono text-amber-300">{err.errorCode}</span>
                  </p>
                  <p className="text-zinc-400">
                    {err.message} · Plataforma: {err.platform}
                    {err.serverName ? ` · Fuente: ${err.serverName}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await updateDoc(doc(db, "player_errors", err.id), { resolved: !err.resolved });
                    await loadAll();
                  }}
                  className={cn(
                    "min-h-[36px] px-3 rounded-lg border font-bold cursor-pointer",
                    err.resolved
                      ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                      : "bg-black border-white/15 text-white"
                  )}
                >
                  {err.resolved ? "Resuelto" : "Marcar resuelto"}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Moderation */}
      {section === "moderation" && (
        <div className="space-y-4">
          <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
            <p className="p-3.5 text-xs font-black text-white">Reportes de reseñas y comunidad</p>
            {reports.length === 0 ? (
              <p className="p-5 text-xs text-zinc-400">No hay reportes pendientes.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-white font-semibold">
                      [{r.targetType}] {r.reason} · <span className="font-mono text-zinc-400">{r.status}</span>
                    </p>
                    <p className="text-zinc-500 font-mono">{r.targetId}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, "review_reports", r.id), {
                          status: "resolved",
                          updatedAt: serverTimestamp(),
                        });
                        await writeAdminAuditLog({
                          action: "resolve_report",
                          targetType: r.targetType,
                          targetId: r.targetId,
                        });
                        await loadAll();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-white text-black font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Resolver</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
            <p className="p-3.5 text-xs font-black text-white">Reseñas recientes ({reviews.length})</p>
            {reviews.slice(0, 20).map((rev) => (
              <div key={rev.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="text-white font-semibold truncate">
                    {rev.authorName} · {rev.contentTitle || rev.contentId} ({rev.rating}★)
                    {rev.hidden && <span className="text-red-400 ml-2">[OCULTA]</span>}
                  </p>
                  <p className="text-zinc-400 truncate">{rev.text}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await setReviewHidden(rev.id, !rev.hidden);
                    await writeAdminAuditLog({
                      action: rev.hidden ? "restore_review" : "hide_review",
                      targetType: "review",
                      targetId: rev.id,
                    });
                    await loadAll();
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-white/15 bg-black text-white font-bold cursor-pointer"
                >
                  {rev.hidden ? "Mostrar" : "Ocultar"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accounts & Roles */}
      {section === "accounts" && (
        <div className="space-y-4">
          <form
            onSubmit={handleSuspendUser}
            className="bg-[#0a0a0d] border border-white/10 rounded-2xl p-4 space-y-3"
          >
            <h3 className="text-xs font-black uppercase tracking-wider text-zinc-300">
              Gestión de suspensiones y roles escalonados
            </h3>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                placeholder="UID del usuario"
                className="min-h-[42px] bg-black border border-white/15 rounded-xl px-3 text-xs text-white font-mono"
              />
              <input
                type="text"
                value={targetReason}
                onChange={(e) => setTargetReason(e.target.value)}
                placeholder="Motivo de suspensión (mín. 3 chars)"
                className="min-h-[42px] bg-black border border-white/15 rounded-xl px-3 text-xs text-white"
              />
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value as any)}
                className="min-h-[42px] bg-black border border-white/15 rounded-xl px-3 text-xs text-white"
              >
                <option value="moderator">Moderador</option>
                <option value="admin">Administrador</option>
                <option value="user">Usuario normal</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                <span>Suspender cuenta</span>
              </button>
              <button
                type="button"
                onClick={handleAssignRole}
                className="min-h-[42px] px-4 rounded-xl bg-white text-black text-xs font-black cursor-pointer"
              >
                Asignar rol
              </button>
            </div>
          </form>

          <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
            <p className="p-3.5 text-xs font-black text-white">Cuentas suspendidas ({suspensions.length})</p>
            {suspensions.map((s) => (
              <div key={s.id} className="p-3.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-mono text-white">{s.id}</p>
                  <p className="text-zinc-400">{s.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, "user_suspensions", s.id));
                    await writeAdminAuditLog({
                      action: "unsuspend_user",
                      targetType: "user",
                      targetId: s.id,
                    });
                    await loadAll();
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-white/15 text-white font-bold cursor-pointer"
                >
                  Levantar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Immutable Audit Log */}
      {section === "audit" && (
        <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs text-zinc-400 text-center">Sin registros de auditoría aún.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-3.5 text-xs space-y-0.5">
                <p className="text-white font-semibold">
                  <span className="font-mono text-amber-300">{log.action}</span> ·{" "}
                  {log.targetType}
                  {log.targetId ? ` (${log.targetId})` : ""}
                </p>
                <p className="text-zinc-400 font-mono">
                  {log.actorRole} · {log.actorEmail || log.actorUid}
                  {log.reason ? ` — ${log.reason}` : ""}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Server Security Alerts */}
      {section === "security" && (
        <div className="space-y-3">
          {alertsNote && (
            <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/35 text-xs text-amber-100 leading-relaxed">
              {alertsNote}
            </div>
          )}
          <div className="divide-y divide-white/8 border border-white/10 rounded-2xl bg-[#0a0a0d]">
            {alerts.length === 0 ? (
              <p className="p-6 text-xs text-zinc-400 text-center">
                No hay alertas recientes del servidor disponibles para esta sesión.
              </p>
            ) : (
              alerts.map((a) => (
                <div key={a.id} className="p-3.5 text-xs space-y-0.5">
                  <p className="text-white font-semibold">
                    <span
                      className={cn(
                        "font-mono uppercase mr-2",
                        a.severity === "critical"
                          ? "text-red-400"
                          : a.severity === "warning"
                          ? "text-amber-300"
                          : "text-zinc-400"
                      )}
                    >
                      [{a.severity}]
                    </span>
                    {a.message}
                  </p>
                  <p className="text-zinc-500 font-mono">
                    {a.category} {a.path ? `· ${a.path}` : ""} ·{" "}
                    {new Date(a.timestamp).toLocaleString("es-ES")}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
