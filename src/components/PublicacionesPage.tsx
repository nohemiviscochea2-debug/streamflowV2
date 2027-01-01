import React, { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { AnimatePresence, motion } from "motion/react";
import {
  Heart,
  MessageCircle,
  Pin,
  Trash2,
  Pencil,
  ImagePlus,
  Film,
  Music,
  Tv,
  Share2,
  X,
  Send,
  Loader2,
  Reply,
  Search,
  Check,
  Sparkles,
} from "lucide-react";
import SubpageShell from "@/src/components/SubpageShell";
import { useTypingFx, TypingSparksOverlay, KeyboardSoundToggle } from "@/src/components/TypingFxInput";
import { auth, checkIsCurrentUserAdmin, getAuthErrorMessage, googleProvider } from "@/src/lib/firebase";
import {
  POST_CATEGORIES,
  addPostComment,
  createCommunityPost,
  deleteCommunityPost,
  deletePostComment,
  setPostPinned,
  subscribeToCommunityPosts,
  subscribeToPostComments,
  togglePostLike,
  updateCommunityPost,
} from "@/src/lib/community";
import { formatShortTimestamp, syncMyPublicProfile } from "@/src/lib/social";
import {
  startCatalogPreload,
  subscribeToCatalog,
} from "@/src/lib/catalogCache";
import { CommunityComment, CommunityPost, ContentItem, PostCategory } from "@/src/types";
import { cn, compressImageFile, parseImageUrl } from "@/src/lib/utils";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

function renderAuthorAvatar(name: string, photoURL?: string, size = "md") {
  const dim = size === "sm" ? "w-8 h-8 text-[11px]" : "w-10 h-10 text-xs";
  const initial = (name || "U").trim().charAt(0).toUpperCase();
  return (
    <div
      className={cn(
        "rounded-full bg-zinc-900 border border-white/15 flex items-center justify-center font-bold text-white shrink-0 overflow-hidden",
        dim
      )}
    >
      {photoURL ? (
        <img
          src={photoURL}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

interface PostCardProps {
  post: CommunityPost;
  user: User | null;
  isAdmin: boolean;
  onRequireSignIn: () => void;
  onError: (msg: string) => void;
  onEditPost: (post: CommunityPost) => void;
  onOpenImage: (url: string, alt: string) => void;
}

function PostCard({
  post,
  user,
  isAdmin,
  onRequireSignIn,
  onError,
  onEditPost,
  onOpenImage,
}: PostCardProps) {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ commentId: string; authorName: string } | null>(null);
  const [postingComment, setPostingComment] = useState(false);
  const [busyLike, setBusyLike] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const likes = Array.isArray(post.likeUids) ? post.likeUids : [];
  const likedByMe = user ? likes.includes(user.uid) : false;
  const isOwner = user ? post.authorUid === user.uid : false;

  useEffect(() => {
    if (!showComments) return;
    const unsub = subscribeToPostComments(post.id, setComments);
    return () => unsub();
  }, [showComments, post.id]);

  const commentTypingFx = useTypingFx();

  const topLevelComments = useMemo(
    () => comments.filter((c) => !c.parentCommentId),
    [comments]
  );

  const repliesByParent = useMemo(() => {
    const map: Record<string, CommunityComment[]> = {};
    comments.forEach((c) => {
      if (c.parentCommentId) {
        if (!map[c.parentCommentId]) map[c.parentCommentId] = [];
        map[c.parentCommentId].push(c);
      }
    });
    return map;
  }, [comments]);

  const handleLike = async () => {
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (busyLike) return;
    setBusyLike(true);
    try {
      await togglePostLike(post);
    } catch (err: any) {
      onError(err?.message || "No se pudo actualizar el Me gusta.");
    } finally {
      setBusyLike(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      await addPostComment(post, commentText, replyingTo);
      setCommentText("");
      setReplyingTo(null);
    } catch (err: any) {
      onError(err?.message || "No se pudo enviar el comentario.");
    } finally {
      setPostingComment(false);
    }
  };

  const handlePin = async () => {
    try {
      await setPostPinned(post.id, !post.pinned);
    } catch (err: any) {
      onError(err?.message || "No se pudo fijar la publicación.");
    }
  };

  const handleDelete = async () => {
    try {
      await deleteCommunityPost(post.id);
    } catch (err: any) {
      onError(err?.message || "No se pudo eliminar la publicación.");
    }
  };

  return (
    <article
      className={cn(
        "aura-reveal-up rounded-3xl bg-[#0a0a0c] border transition-colors p-4 sm:p-6 space-y-4",
        post.pinned ? "border-white/30" : "border-white/10 hover:border-white/20"
      )}
    >
      {/* Post Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {renderAuthorAvatar(post.authorName, post.authorPhotoURL)}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold text-white truncate">{post.authorName}</p>
              {post.pinned && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold accent-solid-text">
                  <Pin className="w-3 h-3" /> Fijada
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 flex items-center gap-1.5 flex-wrap">
              <span>{post.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{formatShortTimestamp(post.createdAt)}</span>
              {post.editedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="italic">Editada</span>
                </>
              )}
            </p>
          </div>
        </div>

        {(isOwner || isAdmin) && (
          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={handlePin}
                title={post.pinned ? "Quitar fijado" : "Fijar publicación"}
                aria-label={post.pinned ? "Quitar fijado" : "Fijar publicación"}
                className={cn(
                  "w-9 h-9 rounded-xl flex items-center justify-center border cursor-pointer transition-colors",
                  post.pinned
                    ? "accent-bg accent-fg border-white/40"
                    : "bg-white/5 hover:bg-white/12 text-zinc-400 hover:text-white border-white/10"
                )}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => onEditPost(post)}
                title="Editar publicación"
                aria-label="Editar publicación"
                className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/12 text-zinc-400 hover:text-white border border-white/10 flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleDelete}
              title="Eliminar publicación"
              aria-label="Eliminar publicación"
              className="w-9 h-9 rounded-xl bg-white/5 hover:bg-red-950/60 text-zinc-400 hover:text-red-300 border border-white/10 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Post Content */}
      <div className="space-y-3">
        {post.title && (
          <h3 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
            {post.title}
          </h3>
        )}
        <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
          {post.text}
        </p>

        {post.imageUrl && !imgFailed && (
          <button
            type="button"
            onClick={() => onOpenImage(post.imageUrl!, post.title || `Publicación de ${post.authorName}`)}
            className="w-full rounded-2xl overflow-hidden border border-white/12 bg-zinc-950 flex items-center justify-center cursor-zoom-in group"
            aria-label="Ampliar imagen"
          >
            <img
              src={post.imageUrl}
              alt={post.title || `Publicación de ${post.authorName}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full max-h-[600px] object-contain transition-transform duration-200 group-hover:scale-[1.01]"
            />
          </button>
        )}
        {post.imageUrl && imgFailed && (
          <div className="rounded-2xl border border-white/10 bg-zinc-950 px-4 py-6 text-center text-xs text-zinc-400">
            No se pudo cargar la imagen adjunta (enlace bloqueado o vencido).
          </div>
        )}

        {post.sharedContent && (
          <a
            href={`./index.html?q=${encodeURIComponent(post.sharedContent.title)}`}
            className="flex items-center gap-3.5 p-3 rounded-2xl bg-black border border-white/12 hover:border-white/30 transition-colors group"
          >
            <img
              src={
                parseImageUrl(post.sharedContent.posterUrl || "") ||
                (post.sharedContent.type === "music" ? musicVinylCover : cinemaDefaultPoster)
              }
              alt={post.sharedContent.title}
              referrerPolicy="no-referrer"
              className="w-12 h-16 rounded-xl object-cover shrink-0 bg-zinc-900"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                {post.sharedContent.type === "music" ? (
                  <Music className="w-3.5 h-3.5" />
                ) : post.sharedContent.type === "series" ? (
                  <Tv className="w-3.5 h-3.5" />
                ) : (
                  <Film className="w-3.5 h-3.5" />
                )}
                <span>{post.sharedContent.category}</span>
              </p>
              <p className="text-sm font-bold text-white truncate group-hover:underline">
                {post.sharedContent.title}
              </p>
              <p className="text-[11px] accent-solid-text font-semibold">
                Abrir en el catálogo
              </p>
            </div>
          </a>
        )}
      </div>

      {/* Actions Row */}
      <div className="pt-3 border-t border-white/10 flex items-center gap-2">
        <button
          type="button"
          onClick={handleLike}
          className={cn(
            "min-h-[42px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors tabular-nums",
            likedByMe
              ? "accent-bg accent-fg border-white/30"
              : "bg-white/[0.04] hover:bg-white/10 text-zinc-300 border-white/10"
          )}
        >
          <Heart className={cn("w-4 h-4", likedByMe && "fill-current")} />
          <span>{likes.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className={cn(
            "min-h-[42px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors tabular-nums",
            showComments
              ? "bg-white/12 text-white border-white/25"
              : "bg-white/[0.04] hover:bg-white/10 text-zinc-300 border-white/10"
          )}
        >
          <MessageCircle className="w-4 h-4" />
          <span>
            {post.commentsCount || 0} {post.commentsCount === 1 ? "comentario" : "comentarios"}
          </span>
        </button>
      </div>

      {/* Comments & Nested Replies */}
      <AnimatePresence>
        {showComments && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden pt-3 space-y-3 border-t border-white/8"
          >
            {topLevelComments.length === 0 ? (
              <p className="text-xs text-zinc-500 py-2">
                Todavía no hay comentarios. ¡Inicia la conversación!
              </p>
            ) : (
              <div className="space-y-3">
                {topLevelComments.map((c) => {
                  const childReplies = repliesByParent[c.id] || [];
                  return (
                    <div key={c.id} className="space-y-2">
                      <div className="flex gap-2.5 items-start">
                        {renderAuthorAvatar(c.authorName, c.authorPhotoURL, "sm")}
                        <div className="flex-1 min-w-0 bg-black/70 border border-white/10 rounded-2xl px-3.5 py-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-white truncate">
                              {c.authorName}{" "}
                              <span className="font-mono font-normal text-zinc-500 ml-1">
                                {formatShortTimestamp(c.createdAt)}
                              </span>
                            </p>
                            {(user?.uid === c.authorUid || isAdmin) && (
                              <button
                                type="button"
                                onClick={() => deletePostComment(post, c.id)}
                                className="text-zinc-500 hover:text-red-300 cursor-pointer"
                                aria-label="Eliminar comentario"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                            {c.text}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setReplyingTo({ commentId: c.id, authorName: c.authorName })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white pt-0.5 cursor-pointer"
                          >
                            <Reply className="w-3 h-3" /> Responder
                          </button>
                        </div>
                      </div>

                      {childReplies.length > 0 && (
                        <div className="pl-9 space-y-2">
                          {childReplies.map((r) => (
                            <div key={r.id} className="flex gap-2 items-start">
                              {renderAuthorAvatar(r.authorName, r.authorPhotoURL, "sm")}
                              <div className="flex-1 min-w-0 bg-white/[0.04] border border-white/8 rounded-2xl px-3 py-2 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-bold text-white truncate">
                                    {r.authorName}
                                    {r.replyToName && (
                                      <span className="text-zinc-400 font-normal">
                                        {" "}
                                        respondió a {r.replyToName}
                                      </span>
                                    )}
                                  </p>
                                  {(user?.uid === r.authorUid || isAdmin) && (
                                    <button
                                      type="button"
                                      onClick={() => deletePostComment(post, r.id)}
                                      className="text-zinc-500 hover:text-red-300 cursor-pointer"
                                      aria-label="Eliminar respuesta"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                                  {r.text}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Comment Composer */}
            <form onSubmit={handleAddComment} className="space-y-2 pt-1">
              {replyingTo && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-white/6 border border-white/12 text-[11px] text-zinc-300">
                  <span>Respondiendo a <strong>{replyingTo.authorName}</strong></span>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="relative flex items-center gap-2">
                <TypingSparksOverlay sparks={commentTypingFx.sparks} />
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={commentTypingFx.onKeyDown}
                  maxLength={800}
                  placeholder={
                    user
                      ? replyingTo
                        ? `Responder a ${replyingTo.authorName}...`
                        : "Escribe un comentario..."
                      : "Inicia sesión para comentar..."
                  }
                  style={
                    commentTypingFx.isTyping
                      ? {
                          borderColor: commentTypingFx.accentColor,
                          boxShadow: `0 0 16px ${commentTypingFx.accentColor}50`,
                        }
                      : undefined
                  }
                  className="flex-1 h-11 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/45 text-xs text-white placeholder:text-zinc-500 outline-none transition-all duration-150"
                />
                <KeyboardSoundToggle
                  enabled={commentTypingFx.soundEnabled}
                  onToggle={commentTypingFx.toggleKeyboardSound}
                  className="hidden sm:flex w-10 h-11"
                />
                <button
                  type="submit"
                  disabled={postingComment || (Boolean(user) && !commentText.trim())}
                  className="w-11 h-11 rounded-xl accent-btn disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Enviar comentario"
                >
                  {postingComment ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  );
}

export default function PublicacionesPage() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [isAdmin, setIsAdmin] = useState(false);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [catalog, setCatalog] = useState<ContentItem[]>([]);

  const [categoryFilter, setCategoryFilter] = useState<PostCategory | "Todas">("Todas");
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Composer state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [category, setCategory] = useState<PostCategory>("Recomendación");
  const [imageUrl, setImageUrl] = useState("");
  const [attachedItem, setAttachedItem] = useState<ContentItem | null>(null);
  const [showCatalogPicker, setShowCatalogPicker] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{ url: string; alt: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const postTypingFx = useTypingFx();

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ text: msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        syncMyPublicProfile();
        const adminState = await checkIsCurrentUserAdmin();
        setIsAdmin(adminState.isAdmin);
      } else {
        setIsAdmin(false);
      }
    });

    const unsubPosts = subscribeToCommunityPosts((list) => {
      setPosts(list);
      setLoadingPosts(false);
    });

    startCatalogPreload();
    const unsubCat = subscribeToCatalog((state) => {
      setCatalog(state.items || []);
    });

    return () => {
      unsubAuth();
      unsubPosts();
      unsubCat();
    };
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast("Sesión iniciada correctamente.");
    } catch (err) {
      showToast(getAuthErrorMessage(err), "error");
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Selecciona un archivo de imagen válido.", "error");
      return;
    }
    setCompressing(true);
    try {
      const dataUrl = await compressImageFile(file, 960, 0.8);
      setImageUrl(dataUrl);
    } catch {
      showToast("No se pudo procesar la imagen.", "error");
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const resetComposer = () => {
    setEditingPostId(null);
    setTitle("");
    setText("");
    setCategory("Recomendación");
    setImageUrl("");
    setAttachedItem(null);
    setShowCatalogPicker(false);
  };

  const handleStartEdit = (post: CommunityPost) => {
    setEditingPostId(post.id);
    setTitle(post.title || "");
    setText(post.text);
    setCategory(post.category);
    setImageUrl(post.imageUrl || "");
    setAttachedItem(
      post.sharedContent
        ? catalog.find((c) => c.id === post.sharedContent?.id) || null
        : null
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      handleSignIn();
      return;
    }
    if (!text.trim() || publishing) return;
    setPublishing(true);
    try {
      if (editingPostId) {
        await updateCommunityPost(editingPostId, {
          category,
          title,
          text,
          imageUrl,
          sharedItem: attachedItem,
        });
        showToast("Publicación actualizada.");
      } else {
        await createCommunityPost({
          category,
          title,
          text,
          imageUrl,
          sharedItem: attachedItem,
        });
        showToast("Publicación creada en la comunidad.");
      }
      resetComposer();
    } catch (err: any) {
      showToast(err?.message || "No se pudo publicar.", "error");
    } finally {
      setPublishing(false);
    }
  };

  const filteredPosts = useMemo(() => {
    if (categoryFilter === "Todas") return posts;
    return posts.filter((p) => p.category === categoryFilter);
  }, [posts, categoryFilter]);

  const pickerResults = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            (i.category || "").toLowerCase().includes(q)
        )
      : catalog;
    return list.slice(0, 12);
  }, [catalog, catalogQuery]);

  return (
    <SubpageShell
      active="publicaciones"
      user={user}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
    >
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Page Header */}
        <section className="space-y-2 aura-reveal-up">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
            Publicaciones de la Comunidad
          </h1>
          <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Comparte reseñas, recomendaciones de películas, series o música, imágenes y abre debates con otros usuarios de StreamFlow.
          </p>
        </section>

        {/* Composer */}
        <section className="rounded-3xl bg-[#0a0a0c] border border-white/12 p-4 sm:p-6 space-y-4">
          {!user ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  ¿Quieres compartir algo con la comunidad?
                </p>
                <p className="text-xs text-zinc-400">
                  Inicia sesión para escribir publicaciones, dar Me gusta y comentar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[44px] px-5 rounded-xl accent-btn text-xs font-black shrink-0 cursor-pointer"
              >
                Iniciar sesión
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderAuthorAvatar(user.displayName || "Usuario", user.photoURL || "", "sm")}
                  <span className="text-sm font-bold text-white truncate">
                    {editingPostId ? "Editando publicación" : user.displayName || "Usuario"}
                  </span>
                </div>
                {editingPostId && (
                  <button
                    type="button"
                    onClick={resetComposer}
                    className="text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={120}
                  placeholder="Título opcional..."
                  className="sm:col-span-2 h-11 px-3.5 rounded-xl bg-black border border-white/15 focus:border-white/45 text-xs sm:text-sm text-white placeholder:text-zinc-500 outline-none"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PostCategory)}
                  className="h-11 px-3 rounded-xl bg-black border border-white/15 focus:border-white/45 text-xs font-bold text-white outline-none"
                >
                  {POST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <TypingSparksOverlay sparks={postTypingFx.sparks} />
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={postTypingFx.onKeyDown}
                  rows={3}
                  maxLength={2000}
                  placeholder="¿Qué película, serie o canción estás viendo o escuchando?"
                  style={
                    postTypingFx.isTyping
                      ? {
                          borderColor: postTypingFx.accentColor,
                          boxShadow: `0 0 20px ${postTypingFx.accentColor}50`,
                        }
                      : undefined
                  }
                  className="w-full p-3.5 pr-12 rounded-2xl bg-black border border-white/15 focus:border-white/45 text-sm text-white placeholder:text-zinc-500 outline-none resize-y transition-all duration-150"
                />
                <KeyboardSoundToggle
                  enabled={postTypingFx.soundEnabled}
                  onToggle={postTypingFx.toggleKeyboardSound}
                  className="absolute top-2.5 right-2.5 w-8 h-8"
                />
              </div>

              {/* Image Preview */}
              {imageUrl && (
                <div className="relative rounded-2xl overflow-hidden border border-white/12 bg-zinc-950 flex items-center justify-center max-h-80">
                  <img
                    src={imageUrl}
                    alt="Vista previa"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-80 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl("")}
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/80 text-white flex items-center justify-center border border-white/20 cursor-pointer"
                    aria-label="Quitar imagen"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Attached Catalog Item Preview */}
              {attachedItem && (
                <div className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-black border border-white/15">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={
                        parseImageUrl(attachedItem.posterUrl) ||
                        (attachedItem.type === "music" ? musicVinylCover : cinemaDefaultPoster)
                      }
                      alt={attachedItem.title}
                      referrerPolicy="no-referrer"
                      className="w-9 h-12 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{attachedItem.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{attachedItem.category}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedItem(null)}
                    className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 text-zinc-300 flex items-center justify-center cursor-pointer"
                    aria-label="Quitar título adjunto"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Catalog Picker Drawer */}
              <AnimatePresence>
                {showCatalogPicker && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden rounded-2xl bg-black border border-white/15 p-3 space-y-2.5"
                  >
                    <div className="relative">
                      <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={catalogQuery}
                        onChange={(e) => setCatalogQuery(e.target.value)}
                        placeholder="Buscar película, serie o canción..."
                        className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0d0d10] border border-white/12 text-xs text-white outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                      {pickerResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setAttachedItem(item);
                            setShowCatalogPicker(false);
                          }}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-[#0d0d10] hover:bg-white/10 border border-white/8 text-left cursor-pointer"
                        >
                          <img
                            src={
                              parseImageUrl(item.posterUrl) ||
                              (item.type === "music" ? musicVinylCover : cinemaDefaultPoster)
                            }
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-8 h-11 rounded object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{item.title}</p>
                            <p className="text-[10px] text-zinc-400 truncate">{item.category}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={compressing}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    {compressing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                    <span>Imagen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCatalogPicker((v) => !v)}
                    className={cn(
                      "min-h-[42px] px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors",
                      showCatalogPicker
                        ? "accent-bg accent-fg border-white/40"
                        : "bg-white/6 hover:bg-white/12 border-white/12 text-zinc-200"
                    )}
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Adjuntar título</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={publishing || !text.trim()}
                  className="min-h-[44px] px-5 rounded-xl accent-btn disabled:opacity-40 text-xs font-black flex items-center gap-2 cursor-pointer"
                >
                  {publishing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : editingPostId ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{editingPostId ? "Guardar cambios" : "Publicar"}</span>
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Category Filter */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {(["Todas", ...POST_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                "min-h-[38px] px-4 rounded-full text-xs font-bold whitespace-nowrap border cursor-pointer transition-colors",
                categoryFilter === cat
                  ? "accent-bg accent-fg border-white/40"
                  : "bg-[#0a0a0c] text-zinc-400 border-white/10 hover:text-white hover:border-white/25"
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Feed */}
        {loadingPosts ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-6 h-6 text-zinc-400 animate-spin" />
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="rounded-3xl bg-[#0a0a0c] border border-white/10 py-14 px-6 text-center space-y-2">
            <p className="text-sm font-bold text-white">
              Aún no hay publicaciones en esta categoría
            </p>
            <p className="text-xs text-zinc-400">
              Sé el primero en compartir un meme, fan art, reseña o recomendación.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                user={user}
                isAdmin={isAdmin}
                onRequireSignIn={handleSignIn}
                onError={(msg) => showToast(msg, "error")}
                onEditPost={handleStartEdit}
                onOpenImage={(url, alt) => setLightboxImg({ url, alt })}
              />
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Image Lightbox */}
      <AnimatePresence>
        {lightboxImg && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImg(null)}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
          >
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center justify-center cursor-pointer"
              aria-label="Cerrar imagen"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImg.url}
              alt={lightboxImg.alt}
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl cursor-default"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className={cn(
              "fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-2xl border text-xs font-bold shadow-2xl",
              toast.type === "error"
                ? "bg-red-950/95 border-red-500/40 text-red-100"
                : "bg-[#121216]/95 border-white/20 text-white"
            )}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </SubpageShell>
  );
}
