import React, { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { AnimatePresence, motion } from "motion/react";
import {
  Bug,
  Lightbulb,
  HelpCircle,
  ChevronDown,
  Search,
  Send,
  Loader2,
  CheckCircle2,
  Clock,
  Eye,
} from "lucide-react";
import SubpageShell from "@/src/components/SubpageShell";
import { auth, getAuthErrorMessage, googleProvider } from "@/src/lib/firebase";
import {
  detectFeedbackDevice,
  submitFeedbackReport,
  subscribeToMyReports,
} from "@/src/lib/feedback";
import { formatShortTimestamp } from "@/src/lib/social";
import { FeedbackDevice, FeedbackKind, FeedbackReport, FeedbackStatus } from "@/src/types";
import { cn } from "@/src/lib/utils";

interface FaqItem {
  id: string;
  platform: "General" | "Móvil y APK" | "TV y Mouse" | "Cuenta y Chat";
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "tv-mouse",
    platform: "TV y Mouse",
    question: "¿Por qué antes el cursor solo se movía al mantener clic en TV con mouse USB?",
    answer:
      "Algunas TV Box y navegadores de Android TV ocultan el puntero del sistema cuando detectan cursores personalizados. Ahora StreamFlow usa automáticamente el puntero nativo del sistema en TV y APK para que el mouse USB responda fluido en todo momento.",
  },
  {
    id: "tv-dpad",
    platform: "TV y Mouse",
    question: "¿Puedo controlar StreamFlow con el control remoto (D-pad) del TV?",
    answer:
      "Sí. Al presionar las flechas o Enter del control remoto se activa un marco de enfoque animado que te guía entre películas, botones y menús sin interferir con el mouse USB.",
  },
  {
    id: "apk-update",
    platform: "Móvil y APK",
    question: "¿Cómo obtengo las últimas mejoras en la aplicación APK de Android?",
    answer:
      "Las páginas de Publicaciones, Soporte, Legal y las mejoras de celebraciones y cursor se compilan en la carpeta web empaquetada dentro del proyecto Android. Solo hace falta ejecutar la generación de APK desde el flujo de GitHub Actions o con `npm run build && npx cap sync android` para instalar el APK actualizado.",
  },
  {
    id: "slow-internet",
    platform: "General",
    question: "¿Qué hago si el video o la música tarda en cargar con internet lento?",
    answer:
      "Activa el Modo Ahorro desde el menú de tu cuenta o cambia de servidor dentro del reproductor. También incluimos reintento automático cuando la conexión se interrumpe.",
  },
  {
    id: "celebrations",
    platform: "General",
    question: "¿Cómo cambian los temas de Navidad, Halloween u otras celebraciones?",
    answer:
      "Los administradores pueden activar cualquiera de las 12 celebraciones al instante desde el panel de administración o programar fechas automáticas en el calendario para que toda la app cambie colores, partículas y adornos.",
  },
  {
    id: "community-posts",
    platform: "Cuenta y Chat",
    question: "¿Cómo publico reseñas o comparto películas en Publicaciones?",
    answer:
      "Entra al apartado Publicaciones desde el menú, inicia sesión con tu cuenta y podrás escribir texto, elegir categoría, subir una imagen comprimida y adjuntar cualquier película, serie o canción del catálogo.",
  },
  {
    id: "chat-features",
    platform: "Cuenta y Chat",
    question: "¿Qué funciones nuevas tiene el Chat?",
    answer:
      "Ahora puedes entrar a la Sala General de la comunidad, responder mensajes con cita, insertar emojis rápidos desde el selector, reaccionar y editar tus propios mensajes.",
  },
];

const STATUS_META: Record<FeedbackStatus, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  pending: { label: "Pendiente", icon: Clock },
  reviewing: { label: "En revisión", icon: Eye },
  resolved: { label: "Resuelto", icon: CheckCircle2 },
};

const DEVICE_LABELS: Record<FeedbackDevice, string> = {
  web: "Web / Escritorio",
  mobile: "Móvil (navegador)",
  tv: "Smart TV / Android TV",
  apk: "App APK Android",
};

export default function SoportePage() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [faqQuery, setFaqQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState<FaqItem["platform"] | "Todas">("Todas");
  const [openFaqId, setOpenFaqId] = useState<string>("tv-mouse");

  // Feedback form
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [device, setDevice] = useState<FeedbackDevice>(() => detectFeedbackDevice());
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // My reports
  const [myReports, setMyReports] = useState<FeedbackReport[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) {
      setMyReports([]);
      return;
    }
    const unsub = subscribeToMyReports(user.uid, setMyReports);
    return () => unsub();
  }, [user]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setFormNotice({ text: getAuthErrorMessage(err), type: "error" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormNotice(null);
    setSubmitting(true);
    try {
      await submitFeedbackReport({ kind, title, description, device });
      setTitle("");
      setDescription("");
      setFormNotice({
        text:
          kind === "bug"
            ? "Reporte enviado. Gracias por ayudarnos a mejorar StreamFlow."
            : "Sugerencia enviada. El equipo la revisará pronto.",
        type: "success",
      });
    } catch (err: any) {
      setFormNotice({
        text: err?.message || "No se pudo enviar el reporte. Revisa tu conexión.",
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredFaq = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (platformFilter !== "Todas" && item.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.platform.toLowerCase().includes(q)
      );
    });
  }, [faqQuery, platformFilter]);

  return (
    <SubpageShell
      active="soporte"
      user={user}
      onSignIn={handleSignIn}
      onSignOut={() => signOut(auth)}
    >
      <div className="space-y-10">
        {/* Hero */}
        <section className="space-y-2.5 aura-reveal-up max-w-3xl">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
            Soporte, Reportes y Preguntas Frecuentes
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Encuentra soluciones rápidas para Web, móvil, Smart TV y APK, o envíanos directamente un reporte de error o una nueva idea para StreamFlow.
          </p>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Report & Suggestion Form */}
          <section className="lg:col-span-5 rounded-3xl bg-[#0a0a0c] border border-white/12 p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black border border-white/10 w-full">
                <button
                  type="button"
                  onClick={() => setKind("bug")}
                  className={cn(
                    "min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors",
                    kind === "bug" ? "accent-bg accent-fg" : "text-zinc-400 hover:text-white"
                  )}
                >
                  <Bug className="w-4 h-4" />
                  <span>Reportar error</span>
                </button>
                <button
                  type="button"
                  onClick={() => setKind("suggestion")}
                  className={cn(
                    "min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors",
                    kind === "suggestion" ? "accent-bg accent-fg" : "text-zinc-400 hover:text-white"
                  )}
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>Sugerencia</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="report-device" className="text-xs font-bold text-zinc-300">
                  Dispositivo
                </label>
                <select
                  id="report-device"
                  value={device}
                  onChange={(e) => setDevice(e.target.value as FeedbackDevice)}
                  className="w-full h-11 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/45 text-xs font-semibold text-white outline-none"
                >
                  {(Object.keys(DEVICE_LABELS) as FeedbackDevice[]).map((d) => (
                    <option key={d} value={d}>
                      {DEVICE_LABELS[d]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-title" className="text-xs font-bold text-zinc-300">
                  {kind === "bug" ? "¿Qué problema ocurrió?" : "Título de tu sugerencia"}
                </label>
                <input
                  id="report-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    kind === "bug"
                      ? "Ej. Un video se detiene en el minuto 5"
                      : "Ej. Añadir lista de películas vistas"
                  }
                  className="w-full h-11 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/45 text-sm text-white placeholder:text-zinc-500 outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-desc" className="text-xs font-bold text-zinc-300">
                  Detalles
                </label>
                <textarea
                  id="report-desc"
                  required
                  minLength={6}
                  maxLength={2000}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    kind === "bug"
                      ? "Cuéntanos qué estabas haciendo, qué botón presionaste o si apareció algún mensaje."
                      : "Explica cómo te gustaría que funcione esta mejora."
                  }
                  className="w-full p-3.5 rounded-2xl bg-black border border-white/15 focus:border-white/45 text-sm text-white placeholder:text-zinc-500 outline-none resize-y"
                />
              </div>

              {formNotice && (
                <div
                  className={cn(
                    "px-3.5 py-2.5 rounded-xl border text-xs font-semibold",
                    formNotice.type === "success"
                      ? "bg-emerald-950/50 border-emerald-500/35 text-emerald-200"
                      : "bg-red-950/50 border-red-500/35 text-red-200"
                  )}
                >
                  {formNotice.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] rounded-xl accent-btn text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {submitting
                    ? "Enviando..."
                    : kind === "bug"
                    ? "Enviar reporte de error"
                    : "Enviar sugerencia"}
                </span>
              </button>

              {!user && (
                <p className="text-[11px] text-zinc-500 text-center">
                  Puedes enviar reportes sin cuenta, o iniciar sesión para ver el estado de seguimiento.
                </p>
              )}
            </form>
          </section>

          {/* Right: Searchable FAQ Accordion */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 accent-solid-text" />
                <h2 className="text-xl font-black text-white">Preguntas Frecuentes</h2>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder="Buscar ayuda..."
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0a0a0c] border border-white/12 focus:border-white/40 text-xs text-white outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {(["Todas", "General", "TV y Mouse", "Móvil y APK", "Cuenta y Chat"] as const).map(
                (plat) => (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => setPlatformFilter(plat)}
                    className={cn(
                      "min-h-[36px] px-3.5 rounded-full text-xs font-bold whitespace-nowrap border cursor-pointer transition-colors",
                      platformFilter === plat
                        ? "accent-bg accent-fg border-white/40"
                        : "bg-[#0a0a0c] text-zinc-400 border-white/10 hover:text-white"
                    )}
                  >
                    {plat}
                  </button>
                )
              )}
            </div>

            <div className="space-y-2.5">
              {filteredFaq.length === 0 ? (
                <div className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-8 text-center text-xs text-zinc-400">
                  No encontramos preguntas con esa búsqueda. Envía tu duda en el formulario de al lado.
                </div>
              ) : (
                filteredFaq.map((item) => {
                  const open = openFaqId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[#0a0a0c] border border-white/10 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(open ? "" : item.id)}
                        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">
                            {item.platform}
                          </p>
                          <p className="text-sm font-bold text-white leading-snug">
                            {item.question}
                          </p>
                        </div>
                        <ChevronDown
                          className={cn(
                            "w-4 h-4 text-zinc-400 shrink-0 transition-transform",
                            open && "rotate-180 text-white"
                          )}
                        />
                      </button>
                      <AnimatePresence>
                        {open && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                          >
                            <p className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-zinc-300 leading-relaxed border-t border-white/8 pt-3">
                              {item.answer}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* User's own reports tracker */}
        {user && (
          <section className="space-y-4 pt-4 border-t border-white/10">
            <h2 className="text-lg font-black text-white">Tus reportes enviados</h2>
            {myReports.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Aún no has enviado reportes con esta cuenta.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {myReports.map((rep) => {
                  const st = STATUS_META[rep.status] || STATUS_META.pending;
                  const Icon = st.icon;
                  return (
                    <div
                      key={rep.id}
                      className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-zinc-400">
                          {rep.kind === "bug" ? "Error" : "Sugerencia"} · {DEVICE_LABELS[rep.device]}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold accent-solid-text">
                          <Icon className="w-3.5 h-3.5" />
                          {st.label}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white">{rep.title}</p>
                      <p className="text-xs text-zinc-400 line-clamp-3">{rep.description}</p>
                      {rep.adminNote && (
                        <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-zinc-200">
                          <strong className="text-white">Respuesta del equipo:</strong>{" "}
                          {rep.adminNote}
                        </div>
                      )}
                      <p className="text-[10px] font-mono text-zinc-500">
                        {formatShortTimestamp(rep.createdAt)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </SubpageShell>
  );
}
