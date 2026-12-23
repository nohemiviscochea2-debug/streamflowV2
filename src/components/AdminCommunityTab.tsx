import React, { useEffect, useState } from "react";
import { Pin, Trash2, MessageSquareText, Globe, ExternalLink } from "lucide-react";
import {
  deleteCommunityPost,
  setPostPinned,
  subscribeToCommunityPosts,
} from "@/src/lib/community";
import {
  deleteCommunityMessage,
  formatShortTimestamp,
  subscribeToCommunityMessages,
} from "@/src/lib/social";
import { CommunityMessage, CommunityPost } from "@/src/types";
import { cn } from "@/src/lib/utils";
import { getFirestoreErrorMessage } from "@/src/lib/firebase";

interface AdminCommunityTabProps {
  showToast: (text: string, type: "success" | "error") => void;
}

export default function AdminCommunityTab({ showToast }: AdminCommunityTabProps) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [section, setSection] = useState<"posts" | "chat">("posts");

  useEffect(() => {
    const unsubPosts = subscribeToCommunityPosts(setPosts);
    const unsubMsgs = subscribeToCommunityMessages(setMessages);
    return () => {
      unsubPosts();
      unsubMsgs();
    };
  }, []);

  const handleTogglePin = async (post: CommunityPost) => {
    try {
      await setPostPinned(post.id, !post.pinned);
      showToast(post.pinned ? "Publicación desfijada." : "Publicación fijada arriba.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteCommunityPost(postId);
      showToast("Publicación eliminada.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    try {
      await deleteCommunityMessage(msgId);
      showToast("Mensaje de la Sala General eliminado.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#0a0a0c] border border-white/12 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white">Moderación de Comunidad</h2>
          <p className="text-xs text-zinc-400">
            Fija o elimina publicaciones de usuarios y modera mensajes de la Sala General.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection("posts")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer",
              section === "posts"
                ? "accent-btn"
                : "bg-white/6 text-zinc-300 hover:bg-white/12"
            )}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>Publicaciones ({posts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection("chat")}
            className={cn(
              "px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer",
              section === "chat"
                ? "accent-btn"
                : "bg-white/6 text-zinc-300 hover:bg-white/12"
            )}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Sala General ({messages.length})</span>
          </button>
          <a
            href="./publicaciones.html"
            target="_blank"
            rel="noreferrer"
            className="w-9 h-9 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-300 flex items-center justify-center"
            title="Abrir Publicaciones"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </div>

      {section === "posts" ? (
        posts.length === 0 ? (
          <div className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-10 text-center text-xs text-zinc-400">
            Aún no hay publicaciones de usuarios.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {posts.map((post) => (
              <div
                key={post.id}
                className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {post.authorName}{" "}
                      {post.pinned && (
                        <span className="text-[10px] accent-solid-text ml-1">· Fijada</span>
                      )}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      {post.category} · {formatShortTimestamp(post.createdAt)} ·{" "}
                      {(post.likeUids || []).length} me gusta · {post.commentsCount || 0} coment.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(post)}
                      title={post.pinned ? "Desfijar" : "Fijar"}
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center border cursor-pointer",
                        post.pinned
                          ? "accent-bg accent-fg border-white/40"
                          : "bg-white/6 text-zinc-400 hover:text-white border-white/10"
                      )}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePost(post.id)}
                      title="Eliminar"
                      className="w-8 h-8 rounded-lg bg-white/6 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {post.title && <p className="text-xs font-bold text-zinc-200">{post.title}</p>}
                <p className="text-xs text-zinc-400 line-clamp-3 whitespace-pre-wrap">{post.text}</p>
              </div>
            ))}
          </div>
        )
      ) : messages.length === 0 ? (
        <div className="rounded-2xl bg-[#0a0a0c] border border-white/10 p-10 text-center text-xs text-zinc-400">
          No hay mensajes recientes en la Sala General.
        </div>
      ) : (
        <div className="space-y-2">
          {[...messages].reverse().map((msg) => (
            <div
              key={msg.id}
              className="rounded-2xl bg-[#0a0a0c] border border-white/10 px-4 py-3 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-bold text-white">
                  {msg.senderName}{" "}
                  <span className="font-mono font-normal text-zinc-500">
                    · {formatShortTimestamp(msg.createdAt)}
                  </span>
                </p>
                <p className="text-xs text-zinc-300 break-words">{msg.text}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleDeleteMessage(msg.id)}
                className="w-8 h-8 rounded-lg bg-white/6 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-white/10 flex items-center justify-center shrink-0 cursor-pointer"
                title="Eliminar mensaje"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
