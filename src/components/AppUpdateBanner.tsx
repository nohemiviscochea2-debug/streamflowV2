import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { RefreshCw, X } from "lucide-react";
import {
  AppUpdateInfo,
  applyAppUpdateNow,
  subscribeToAppUpdates,
} from "@/src/lib/appVersion";

export default function AppUpdateBanner() {
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    return subscribeToAppUpdates((info) => {
      setUpdate(info);
    });
  }, []);

  const handleApply = async () => {
    setApplying(true);
    await applyAppUpdateNow();
  };

  return (
    <AnimatePresence>
      {update && (
        <motion.div
          initial={{ opacity: 0, y: -16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.97 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="notif-floating-prompt fixed top-16 sm:top-20 left-3 right-3 sm:left-auto sm:right-5 z-[9988] sm:max-w-sm bg-[#0a0a0c]/95 border border-emerald-400/35 rounded-2xl p-3.5 shadow-2xl backdrop-blur-xl flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
            <RefreshCw className={`w-4 h-4 ${applying ? "animate-spin" : ""}`} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              Nueva versión v{update.version}
            </p>
            <p className="text-[11px] text-zinc-400 truncate">
              {update.notes || "Actualiza para cargar las mejoras y limpiar la caché."}
            </p>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={() => void handleApply()}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-black shrink-0 cursor-pointer disabled:opacity-60"
          >
            {applying ? "Actualizando..." : "Actualizar"}
          </button>
          <button
            type="button"
            onClick={() => setUpdate(null)}
            className="text-zinc-500 hover:text-white p-1 cursor-pointer shrink-0"
            aria-label="Cerrar aviso de actualización"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
