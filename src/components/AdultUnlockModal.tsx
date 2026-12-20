import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Lock, ShieldAlert, Eye, EyeOff, Check, X, Calendar, KeyRound } from "lucide-react";
import {
  AdultAccessState,
  readAdultAccessState,
  setupAndUnlockAdultMode,
  unlockAdultModeWithPin,
} from "@/src/lib/adultAccess";
import { cn } from "@/src/lib/utils";

interface AdultUnlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUnlocked?: (state: AdultAccessState) => void;
}

export default function AdultUnlockModal({
  isOpen,
  onClose,
  onUnlocked,
}: AdultUnlockModalProps) {
  const [state, setState] = useState<AdultAccessState>(() => readAdultAccessState());
  const [birthDate, setBirthDate] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFirstSetup = !state.pinHash;

  useEffect(() => {
    if (isOpen) {
      setState(readAdultAccessState());
      setPin("");
      setConfirmPin("");
      setError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isFirstSetup) {
      if (pin.trim().length < 4) {
        setError("El PIN o contraseña +18 debe tener al menos 4 caracteres.");
        return;
      }
      if (pin.trim() !== confirmPin.trim()) {
        setError("Los campos del PIN o contraseña +18 no coinciden.");
        return;
      }
      setIsSubmitting(true);
      try {
        const res = await setupAndUnlockAdultMode({
          birthDate: state.ageVerified ? undefined : birthDate,
          pinOrPassword: pin,
        });
        if (!res.ok || !res.state) {
          setError(res.error || "No se pudo activar la categoría Adulto.");
          return;
        }
        onUnlocked?.(res.state);
        onClose();
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await unlockAdultModeWithPin({
        pinOrPassword: pin,
        birthDate: state.ageVerified ? undefined : birthDate,
      });
      if (!res.ok || !res.state) {
        setError(res.error || "PIN o contraseña +18 incorrecta.");
        return;
      }
      onUnlocked?.(res.state);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[9995] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Activar Categoría Adulto +18"
            className="w-full max-w-md bg-[#110822] border border-amber-500/35 rounded-3xl p-6 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.9)] space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white">
                    Categoría Adulto (+18)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {isFirstSetup
                      ? "Verifica tu edad (+18) y crea tu PIN/clave privada. El catálogo aparecerá con portadas borrosas por privacidad."
                      : "Ingresa tu contraseña o PIN +18 para mostrar el catálogo Adulto en AuraCine."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {!state.ageVerified && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>Fecha de nacimiento (obligatorio +18)</span>
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    max={new Date().toISOString().split("T")[0]}
                    required
                    className="w-full bg-[#090414] border border-purple-500/30 focus:border-amber-400 rounded-xl px-4 py-2.5 text-sm text-white outline-none [color-scheme:dark]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-purple-200 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-purple-400" />
                  <span>
                    {isFirstSetup
                      ? "Crea tu PIN o contraseña +18"
                      : "PIN o contraseña +18"}
                  </span>
                </label>
                <div className="relative">
                  <input
                    type={showPin ? "text" : "password"}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder={isFirstSetup ? "Mínimo 4 caracteres o dígitos" : "Ingresa tu PIN o clave +18"}
                    autoFocus
                    required
                    className="w-full bg-[#090414] border border-purple-500/30 focus:border-purple-400 rounded-xl px-4 py-2.5 pr-11 text-sm text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isFirstSetup && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-purple-200">
                    Confirmar PIN o contraseña +18
                  </label>
                  <input
                    type={showPin ? "text" : "password"}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="Repite tu PIN o clave +18"
                    required
                    className="w-full bg-[#090414] border border-purple-500/30 focus:border-purple-400 rounded-xl px-4 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs font-medium">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={cn(
                    "px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-rose-600 hover:from-purple-500 hover:to-rose-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                  )}
                >
                  {isFirstSetup ? <Check className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>
                    {isSubmitting
                      ? "Verificando..."
                      : isFirstSetup
                      ? "Verificar +18 y Activar"
                      : "Desbloquear Adulto"}
                  </span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
