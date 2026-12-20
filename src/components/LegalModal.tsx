import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Shield, FileText, Lock, EyeOff, Server } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export type LegalTab = "privacy" | "terms";

interface LegalModalProps {
  isOpen: boolean;
  activeTab: LegalTab;
  onTabChange: (tab: LegalTab) => void;
  onClose: () => void;
}

export default function LegalModal({
  isOpen,
  activeTab,
  onTabChange,
  onClose,
}: LegalModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#0e071c] border border-purple-500/25 rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-5 sm:px-7 py-4 bg-[#140b29] border-b border-purple-500/20 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
                  {activeTab === "privacy" ? (
                    <Shield className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                    {activeTab === "privacy"
                      ? "Política de Privacidad"
                      : "Términos y Condiciones de Uso"}
                  </h2>
                  <p className="text-[11px] text-purple-300/70">
                    StreamFlow · AuraCine · Última actualización: Diciembre 2026
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Switcher */}
            <div className="px-5 sm:px-7 pt-4 pb-2 flex items-center gap-2 border-b border-white/5 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange("privacy")}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "privacy"
                    ? "bg-purple-600 text-white"
                    : "bg-white/5 text-zinc-400 hover:text-white"
                }`}
              >
                Política de Privacidad
              </button>
              <button
                type="button"
                onClick={() => onTabChange("terms")}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "terms"
                    ? "bg-purple-600 text-white"
                    : "bg-white/5 text-zinc-400 hover:text-white"
                }`}
              >
                Términos y Condiciones
              </button>
            </div>

            {/* Content */}
            <div className="p-5 sm:p-7 overflow-y-auto custom-scrollbar space-y-5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {activeTab === "privacy" ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-[#160c2e]/70 border border-purple-500/15 space-y-1">
                      <Lock className="w-4 h-4 text-purple-400" />
                      <h3 className="font-bold text-white text-xs">Datos Protegidos</h3>
                      <p className="text-[11px] text-zinc-400">
                        Tu perfil y progreso de reproducción son estrictamente privados y solo tú puedes consultarlos.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#160c2e]/70 border border-purple-500/15 space-y-1">
                      <EyeOff className="w-4 h-4 text-purple-400" />
                      <h3 className="font-bold text-white text-xs">Sin Exposición Pública</h3>
                      <p className="text-[11px] text-zinc-400">
                        No publicamos correos electrónicos, historiales ni listas personales frente a otros visitantes.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#160c2e]/70 border border-purple-500/15 space-y-1">
                      <Server className="w-4 h-4 text-purple-400" />
                      <h3 className="font-bold text-white text-xs">Enlaces Cifrados</h3>
                      <p className="text-[11px] text-zinc-400">
                        Los flujos de video y audio se sirven mediante tokens temporales firmados en el servidor.
                      </p>
                    </div>
                  </div>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">1. Información que recopilamos</h3>
                    <p className="text-zinc-400">
                      AuraCine puede utilizarse de manera libre para explorar y reproducir el catálogo. Si decides iniciar sesión con Google, recibimos únicamente tu identificador único, nombre visible, correo electrónico verificado y foto de perfil con el fin exclusivo de personalizar tu cuenta.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">2. Uso de almacenamiento local y en la nube</h3>
                    <p className="text-zinc-400">
                      Guardamos tus marcadores de <strong className="text-zinc-200">Mi Lista</strong> localmente en tu navegador y, cuando estás autenticado, tu progreso en <strong className="text-zinc-200">Continuar Viendo / Escuchando</strong> se almacena de forma privada bajo reglas estrictas de acceso por usuario en Firestore.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">3. Protección de enlaces y seguridad</h3>
                    <p className="text-zinc-400">
                      Todas las comunicaciones se transmiten mediante HTTPS. Los enlaces de transmisión multimedia directos son intermediados por tokens HMAC temporales de vida corta para proteger la integridad de los servidores y evitar la exposición de rutas de origen.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">4. Tus derechos</h3>
                    <p className="text-zinc-400">
                      Puedes editar tu nombre y avatar en cualquier momento desde el menú de perfil, limpiar tu lista guardada o cerrar sesión de forma inmediata. No vendemos ni compartimos información personal con terceros.
                    </p>
                  </section>
                </>
              ) : (
                <>
                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">1. Aceptación de los términos</h3>
                    <p className="text-zinc-400">
                      Al acceder y utilizar AuraCine aceptas cumplir con estos Términos y Condiciones de Uso, así como con las leyes aplicables en materia de propiedad intelectual y seguridad informática.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">2. Uso permitido de la plataforma</h3>
                    <p className="text-zinc-400">
                      El acceso a los reproductores de video y música está destinado exclusivamente a la visualización y escucha personal en streaming. Queda prohibido intentar eludir los mecanismos de protección de enlaces, extraer flujos multimedia de forma automatizada, redistribuir el contenido o sobrecargar los servidores proxy.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">3. Cuentas y administración</h3>
                    <p className="text-zinc-400">
                      Las funciones de publicación, edición y mantenimiento del catálogo están reservadas estrictamente a los administradores verificados de la plataforma. Cualquier intento de acceso no autorizado a rutas administrativas será rechazado automáticamente.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h3 className="text-sm font-bold text-white">4. Disponibilidad del servicio</h3>
                    <p className="text-zinc-400">
                      AuraCine trabaja para ofrecer la mejor calidad de reproducción en películas, series y música MP3, reservándose el derecho de actualizar servidores, modificar el catálogo o realizar mejoras técnicas sin previo aviso.
                    </p>
                  </section>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 sm:px-7 py-3.5 bg-[#120926] border-t border-purple-500/15 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-zinc-500">
                © 2026 StreamFlow · AuraCine · streamflow.edgeone.dev
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
