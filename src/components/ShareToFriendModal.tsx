import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, Send, Check, Users, Loader2 } from "lucide-react";
import { User } from "firebase/auth";
import { ContentItem, Friendship, PublicProfile } from "@/src/types";
import { fetchPublicProfilesByUids, sendSharedContentMessage } from "@/src/lib/social";

interface ShareToFriendModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: ContentItem | null;
  user: User | null | undefined;
  friendships: Friendship[];
  onOpenChatWith?: (friendUid: string) => void;
}

export default function ShareToFriendModal({
  isOpen,
  onClose,
  item,
  user,
  friendships,
  onOpenChatWith,
}: ShareToFriendModalProps) {
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [note, setNote] = useState("");
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [sentUids, setSentUids] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user) return;
    setSentUids([]);
    setNote("");
    setError(null);
    const uids = friendships
      .map((f) => f.participants.find((id) => id !== user.uid))
      .filter((x): x is string => Boolean(x));
    if (uids.length > 0) {
      fetchPublicProfilesByUids(uids).then(setProfiles);
    }
  }, [isOpen, user, friendships]);

  const handleSend = async (friendUid: string) => {
    if (!item || sendingUid) return;
    setSendingUid(friendUid);
    setError(null);
    try {
      await sendSharedContentMessage(friendUid, item, note);
      setSentUids((prev) => [...prev, friendUid]);
    } catch (err: any) {
      setError(err?.message || "No se pudo enviar a tu amigo.");
    } finally {
      setSendingUid(null);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-lg flex items-end sm:items-center justify-center sm:p-4"
        >
          <motion.div
            initial={{ y: 24, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#0a0a0c] border-t sm:border border-white/14 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-black text-white truncate">
                  Enviar a un amigo
                </h3>
                <p className="text-xs text-zinc-400 truncate">{item.title}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl bg-white/6 hover:bg-white/12 flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user ? (
              <p className="text-xs text-zinc-400 py-4 text-center">
                Inicia sesión para compartir títulos directamente con tus amigos.
              </p>
            ) : friendships.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <Users className="w-7 h-7 text-zinc-600 mx-auto" />
                <p className="text-xs text-zinc-400">
                  Aún no tienes amigos agregados en StreamFlow.
                </p>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Mensaje opcional (ej: mírate esto hoy)"
                  className="w-full h-10 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/50 text-xs text-white outline-none"
                />

                {error && (
                  <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/30 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-2">
                  {friendships.map((f) => {
                    const otherUid = f.participants.find((id) => id !== user.uid) || "";
                    const prof = profiles[otherUid];
                    const sent = sentUids.includes(otherUid);
                    return (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#111114] border border-white/8"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {prof?.displayName || "Amigo"}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-500 truncate">
                            {prof?.friendCode || ""}
                          </p>
                        </div>

                        {sent ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenChatWith?.(otherUid);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white/12 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Enviado
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={sendingUid === otherUid}
                            onClick={() => handleSend(otherUid)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {sendingUid === otherUid ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>Enviar</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
