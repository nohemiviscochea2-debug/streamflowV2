import React from "react";
import { X, Keyboard } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: "Navegación y búsqueda",
    items: [
      { keys: ["Ctrl", "K"], desc: "Abrir buscador inteligente" },
      { keys: ["/"], desc: "Búsqueda rápida" },
      { keys: ["?"], desc: "Mostrar esta guía de atajos" },
      { keys: ["Esc"], desc: "Cerrar ventana o reproductor" },
    ],
  },
  {
    title: "Reproductor de video",
    items: [
      { keys: ["Espacio"], desc: "Reproducir o pausar" },
      { keys: ["←", "→"], desc: "Retroceder o avanzar 10s" },
      { keys: ["F"], desc: "Pantalla completa" },
      { keys: ["M"], desc: "Silenciar / activar audio" },
    ],
  },
  {
    title: "Reproductor de música",
    items: [
      { keys: ["Espacio"], desc: "Pausar o continuar pista" },
      { keys: ["←", "→"], desc: "Cambiar progreso ±10s" },
      { keys: ["M"], desc: "Silenciar audio" },
    ],
  },
  {
    title: "Administración",
    items: [{ keys: ["Ctrl", "Shift", "A"], desc: "Abrir Panel Admin" }],
  },
];

export default function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-xl flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#0a0a0c] border border-white/12 rounded-3xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Keyboard className="w-4 h-4 text-purple-400" />
                <h2 className="text-base font-black text-white">Atajos de teclado</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Cerrar atajos"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto custom-scrollbar">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    {group.title}
                  </p>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.desc}
                        className="flex items-center justify-between gap-4 py-1.5 px-3 rounded-xl bg-[#111114] border border-white/6"
                      >
                        <span className="text-xs text-zinc-300">{item.desc}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="px-2 py-0.5 rounded-md bg-black border border-white/18 text-[10px] font-mono font-bold text-zinc-200"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
