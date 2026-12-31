import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Trash2,
  Edit3,
  Film,
  Tv,
  List,
  Settings,
  Image as ImageIcon,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  X,
  Sparkles,
  Upload,
  Layers,
  Search,
  BarChart3,
  ArrowLeft,
  Globe,
  Check,
  Music,
  ShieldCheck,
  ShieldAlert,
  MailCheck,
  LogOut,
  Star,
  Megaphone,
  AlertTriangle,
  CheckSquare,
  Square,
  Send,
  Link2,
  Users,
  ExternalLink,
  Gift,
  MessageSquareText,
  Bug,
  Activity,
  Wand2,
  Clock,
} from "lucide-react";
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  getFirestoreErrorMessage,
  verifyAdminPermissionsSnapshot,
  AdminPermissionDiagnostic,
  OperationType,
} from "@/src/lib/firebase";
import {
  sendEmailVerification,
  reauthenticateWithPopup,
  signOut,
} from "firebase/auth";
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
} from "firebase/firestore";
import { subscribeToCatalog, buildSearchKeywords, normalizeSearchText } from "@/src/lib/catalogCache";
import {
  publishAnnouncement,
  deleteAnnouncement,
  subscribeToAnnouncements,
} from "@/src/lib/announcements";
import { moveItemToTrash } from "@/src/lib/adminTools";
import {
  AppAnnouncement,
  ContentItem,
  Server,
  Episode,
  ContentCategory,
  SUPPORTED_COUNTRIES,
  CoverSearchResult,
  AnimeCatalogDetails,
  SeasonMeta,
} from "@/src/types";
import { cn, parseImageUrl, compressImageFile } from "@/src/lib/utils";
import {
  CoverSourceFilter,
  generateContentMetadata,
  searchRealCovers,
} from "@/src/lib/gemini";
import Dashboard from "./Dashboard";
import {
  LinkCheckerTab,
  MissingCoversTab,
  TrashBackupTab,
  UsersRolesTab,
} from "./AdminExtraTabs";
import AdminSeasonalTab from "./AdminSeasonalTab";
import AdminCommunityTab from "./AdminCommunityTab";
import AdminReportsTab from "./AdminReportsTab";
import AdminAdvancedTab from "./AdminAdvancedTab";
import ThumbnailStudioModal, {
  ThumbnailStudioApplyEpisodeMeta,
} from "./ThumbnailStudioModal";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

const PRESET_CATEGORIES = [
  { id: "Movies", label: "Películas" },
  { id: "Series", label: "Series de TV" },
  { id: "Música", label: "Música / MP3" },
  { id: "Anime", label: "Anime" },
  { id: "Doramas", label: "Doramas (K-Dramas)" },
  { id: "Documentales", label: "Documentales" },
  { id: "Animación", label: "Animación / Infantil" },
  { id: "Videos Random", label: "Videos Random" },
  { id: "Adulto", label: "Adulto (+18)" },
];

const ALL_COUNTRY_CODES = SUPPORTED_COUNTRIES.map((c) => c.code);

export default function AdminPanel() {
  const navigate = useNavigate();
  const [activeAdminTab, setActiveAdminTab] = useState<
    | "dashboard"
    | "catalog"
    | "missing"
    | "trash"
    | "users"
    | "links"
    | "announcements"
    | "seasonal"
    | "community"
    | "reports"
    | "advanced"
  >("dashboard");
  const [content, setContent] = useState<ContentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isEditingId, setIsEditingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [toastMessage, setToastMessage] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [album, setAlbum] = useState("");
  const [year, setYear] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [backdropUrl, setBackdropUrl] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [description, setDescription] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [category, setCategory] = useState<ContentCategory>("Movies");
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState("");
  const [type, setType] = useState<ContentItem["type"]>("movie");
  const [servers, setServers] = useState<Server[]>([
    { name: "Servidor Principal", url: "" },
  ]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [availableCountries, setAvailableCountries] =
    useState<string[]>(ALL_COUNTRY_CODES);

  // Real Cover Finder State (Hybrid Browser + Server AI)
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverSearching, setCoverSearching] = useState(false);
  const [coverResults, setCoverResults] = useState<CoverSearchResult[]>([]);
  const [coverQueryUsed, setCoverQueryUsed] = useState("");
  const [coverQueryInput, setCoverQueryInput] = useState("");
  const [coverSourceFilter, setCoverSourceFilter] = useState<CoverSourceFilter>("all");
  const [coverOriginLabel, setCoverOriginLabel] = useState<"hybrid" | "browser" | "server" | null>(null);
  const [coverSearchError, setCoverSearchError] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<{ title: string; url: string }[]>([]);
  const [aiSourceBadge, setAiSourceBadge] = useState<string | null>(null);

  // AI YouTube Thumbnail Studio State
  const [thumbStudioOpen, setThumbStudioOpen] = useState(false);
  const [thumbStudioTarget, setThumbStudioTarget] = useState<
    { kind: "main" } | { kind: "episode"; index: number }
  >({ kind: "main" });
  const episodeFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingEpisodeIdx, setUploadingEpisodeIdx] = useState<number | null>(null);

  // Rich Anime Catalog & Direct Seasons State
  const [animeDetails, setAnimeDetails] = useState<AnimeCatalogDetails | null>(null);
  const [seasonInfo, setSeasonInfo] = useState<SeasonMeta[]>([
    { seasonNumber: 1, title: "Temporada 1" },
  ]);
  const [activeSeasonTab, setActiveSeasonTab] = useState<number>(1);

  const [deletingItem, setDeletingItem] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [adminSearchQuery, setAdminSearchQuery] = useState("");
  const [catalogFilter, setCatalogFilter] = useState<"all" | "duplicates" | "health">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<string>("Movies");
  const [isBulkRunning, setIsBulkRunning] = useState(false);

  // Broadcast Announcements State
  const [announcements, setAnnouncements] = useState<AppAnnouncement[]>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annKind, setAnnKind] = useState<"announcement" | "release" | "music">("announcement");
  const [isSendingAnn, setIsSendingAnn] = useState(false);

  const [permDiag, setPermDiag] = useState<AdminPermissionDiagnostic | null>(null);
  const [isCheckingPerms, setIsCheckingPerms] = useState(false);
  const [isSendingVerification, setIsSendingVerification] = useState(false);

  const runPermissionCheck = async (silent = false) => {
    setIsCheckingPerms(true);
    try {
      const diag = await verifyAdminPermissionsSnapshot(true);
      setPermDiag(diag);
      if (!silent) {
        if (diag.readyForWrites) {
          showToast(
            `Permisos verificados para ${diag.claimEmail || diag.email}.`,
            "success"
          );
        } else if (!diag.claimEmailVerified) {
          showToast(
            "Tu token de correo aún no aparece verificado. Verifica tu correo o inicia sesión con Google.",
            "error"
          );
        } else {
          showToast("La cuenta activa no tiene permisos administrativos.", "error");
        }
      }
      return diag;
    } finally {
      setIsCheckingPerms(false);
    }
  };

  const handleSendAdminVerification = async () => {
    if (!auth.currentUser) return;
    setIsSendingVerification(true);
    try {
      await sendEmailVerification(auth.currentUser);
      showToast(
        `Enlace de verificación enviado a ${auth.currentUser.email}. Ábrelo en tu correo (revisa Spam) y vuelve aquí.`,
        "success"
      );
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/too-many-requests") {
        showToast(
          "Ya enviamos un correo hace poco. Revisa tu bandeja o Spam, confirma el enlace y pulsa 'Refrescar permisos'.",
          "error"
        );
      } else {
        showToast(
          err?.message || "No se pudo enviar el correo de verificación.",
          "error"
        );
      }
    } finally {
      setIsSendingVerification(false);
    }
  };

  const handleGoogleVerifyNow = async () => {
    if (!auth.currentUser) return;
    setIsCheckingPerms(true);
    try {
      await reauthenticateWithPopup(auth.currentUser, googleProvider);
      const diag = await runPermissionCheck(false);
      if (diag && !diag.readyForWrites) {
        showToast(
          "Tu cuenta tiene correo/clave vinculado sin verificar. Usa 'Enviar verificación' y abre el enlace en tu Gmail.",
          "error"
        );
      }
    } catch {
      await signOut(auth);
    } finally {
      setIsCheckingPerms(false);
    }
  };

  useEffect(() => {
    void runPermissionCheck(true);
    let lastShownErr: string | null = null;
    const unsubscribe = subscribeToCatalog((state) => {
      setContent(state.items);
      setIsLoading(state.isLoading);
      if (state.errorMessage && state.errorMessage !== lastShownErr) {
        lastShownErr = state.errorMessage;
        showToast(state.errorMessage, "error");
      }
    });

    const unsubAnn = subscribeToAnnouncements((list) => setAnnouncements(list));

    return () => {
      unsubscribe();
      unsubAnn();
    };
  }, []);

  useEffect(() => {
    if (!permDiag || permDiag.readyForWrites) return;
    const onFocus = () => {
      void runPermissionCheck(true);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [permDiag?.readyForWrites]);

  const showToast = (text: string, type: "success" | "error") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  const resetForm = () => {
    setTitle("");
    setArtist("");
    setAlbum("");
    setYear("");
    setTagsInput("");
    setBackdropUrl("");
    setIsFeatured(false);
    setDescription("");
    setPosterUrl("");
    setCategory("Movies");
    setIsCustomCategory(false);
    setCustomCategoryInput("");
    setType("movie");
    setServers([{ name: "Servidor Principal", url: "" }]);
    setEpisodes([]);
    setAnimeDetails(null);
    setSeasonInfo([{ seasonNumber: 1, title: "Temporada 1" }]);
    setActiveSeasonTab(1);
    setAvailableCountries(ALL_COUNTRY_CODES);
    setIsEditingId(null);
  };

  const handleFindRealCovers = async (
    queryOverride?: string,
    filterOverride?: CoverSourceFilter
  ) => {
    const q = (queryOverride ?? title).trim();
    if (!q) {
      showToast("Escribe primero el título para buscar portadas reales.", "error");
      return;
    }
    const activeFilter = filterOverride ?? coverSourceFilter;
    setCoverModalOpen(true);
    setCoverSearching(true);
    setCoverSearchError(null);
    setCoverQueryUsed(q);
    setCoverQueryInput(q);
    try {
      const { results, queryUsed, source } = await searchRealCovers(
        q,
        type,
        isCustomCategory ? customCategoryInput : category,
        activeFilter
      );
      setCoverResults(results);
      setCoverQueryUsed(queryUsed || q);
      setCoverOriginLabel(source);
      if (results.length === 0) {
        setCoverSearchError(
          "No se encontraron portadas para ese título. Prueba con el nombre original/en inglés o cambia el filtro de fuente."
        );
      }
    } catch (err: any) {
      setCoverResults([]);
      setCoverSearchError(err?.message || "No se pudo consultar el buscador de portadas.");
    } finally {
      setCoverSearching(false);
    }
  };

  const handleGenerateWithAI = async (alsoOpenCovers = false) => {
    if (!title.trim()) {
      showToast(
        "Escribe primero el título para autocompletar con IA.",
        "error"
      );
      return;
    }

    setIsGeneratingAI(true);
    setAiSources([]);
    setAiSourceBadge(null);
    try {
      const meta = await generateContentMetadata(title.trim());
      if (meta) {
        setTitle(meta.title || title);
        setDescription(meta.description || "");
        if (meta.year) setYear(meta.year);
        if (Array.isArray(meta.tags) && meta.tags.length > 0) {
          setTagsInput(meta.tags.join(", "));
        }
        if (PRESET_CATEGORIES.some((c) => c.id === meta.category)) {
          setCategory(meta.category);
          setIsCustomCategory(false);
        } else {
          setCategory(meta.category);
          setIsCustomCategory(true);
          setCustomCategoryInput(meta.category);
        }
        setType(meta.type);
        setAiSources(Array.isArray(meta.sources) ? meta.sources : []);
        if (meta.animeDetails) {
          setAnimeDetails(meta.animeDetails);
        } else {
          setAnimeDetails(null);
        }
        const badge =
          meta.source === "gemini-grounded"
            ? "IA + Google Search"
            : meta.source === "catalog-browser"
            ? "Catálogos reales (EdgeOne)"
            : meta.source === "gemini-helium"
            ? "Gemini IA"
            : "Básico";
        setAiSourceBadge(badge);

        if (meta.coverCandidates && meta.coverCandidates.length > 0) {
          setCoverResults(meta.coverCandidates);
          setCoverQueryUsed(meta.suggestedPosterKeyword || meta.title || title.trim());
          setCoverQueryInput(meta.suggestedPosterKeyword || meta.title || title.trim());
          if (!posterUrl.trim()) {
            setPosterUrl(meta.coverCandidates[0].url);
          }
          if (alsoOpenCovers) {
            setCoverModalOpen(true);
          }
        } else if (alsoOpenCovers) {
          void handleFindRealCovers(meta.suggestedPosterKeyword || meta.title || title.trim());
        }

        showToast(`Ficha completada (${badge})`, "success");
      }
    } catch (err: any) {
      console.error("AI Generation error:", err);
      showToast(err?.message || "No se pudo consultar IA ni catálogos", "error");
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      showToast(
        "Por favor selecciona un archivo de imagen válido (JPG, PNG, WebP)",
        "error"
      );
      return;
    }

    setIsUploadingImage(true);
    try {
      const compressedDataUrl = await compressImageFile(file, 1080, 0.85);
      setPosterUrl(compressedDataUrl);
      showToast("Imagen optimizada y cargada desde tu dispositivo", "success");
    } catch (err: any) {
      console.error("Image upload error:", err);
      showToast(
        err?.message || "Error al procesar la imagen del dispositivo",
        "error"
      );
    } finally {
      setIsUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleAddServer = () =>
    setServers([...servers, { name: `Servidor ${servers.length + 1}`, url: "" }]);
  const handleRemoveServer = (index: number) => {
    if (servers.length <= 1) {
      showToast("Debe existir al menos un servidor", "error");
      return;
    }
    setServers(servers.filter((_, i) => i !== index));
  };
  const handleServerChange = (
    index: number,
    field: keyof Server,
    value: string
  ) => {
    setServers((prev) =>
      prev.map((srv, idx) => (idx === index ? { ...srv, [field]: value } : srv))
    );
  };

  const handleAddSeason = (suggestedTitle?: string, suggestedNumber?: number) => {
    setSeasonInfo((prev) => {
      const maxNum = prev.reduce((m, s) => Math.max(m, s.seasonNumber), 1);
      const targetNum = suggestedNumber && suggestedNumber > 1 ? suggestedNumber : maxNum + 1;
      if (prev.some((s) => s.seasonNumber === targetNum)) {
        setActiveSeasonTab(targetNum);
        return prev;
      }
      const next = [
        ...prev,
        {
          seasonNumber: targetNum,
          title: suggestedTitle?.trim() || `Temporada ${targetNum}`,
        },
      ].sort((a, b) => a.seasonNumber - b.seasonNumber);
      setActiveSeasonTab(targetNum);
      return next;
    });
    showToast("Apartado de nueva temporada habilitado.", "success");
  };

  const handleRemoveSeason = (seasonNumber: number) => {
    if (seasonNumber <= 1) return;
    setEpisodes((prev) => prev.filter((ep) => (ep.season || 1) !== seasonNumber));
    setSeasonInfo((prev) => prev.filter((s) => s.seasonNumber !== seasonNumber));
    setActiveSeasonTab(1);
    showToast(`Temporada ${seasonNumber} eliminada del borrador.`, "success");
  };

  const handleUpdateSeasonTitle = (seasonNumber: number, newTitle: string) => {
    setSeasonInfo((prev) =>
      prev.map((s) => (s.seasonNumber === seasonNumber ? { ...s, title: newTitle } : s))
    );
  };

  const handleAddEpisode = () => {
    setEpisodes((prev) => {
      const seasonEps = prev.filter((e) => (e.season || 1) === activeSeasonTab);
      const nextNum = seasonEps.length + 1;
      return [
        ...prev,
        {
          number: nextNum,
          season: activeSeasonTab,
          title: `Episodio ${nextNum}`,
          servers: [{ name: "Servidor Principal", url: "" }],
        },
      ];
    });
  };
  const handleRemoveEpisode = (index: number) => {
    setEpisodes((prev) => prev.filter((_, i) => i !== index));
  };
  const handleEpisodeTitleChange = (epIndex: number, newTitle: string) => {
    setEpisodes((prev) =>
      prev.map((ep, idx) => (idx === epIndex ? { ...ep, title: newTitle } : ep))
    );
  };
  const handleEpisodeFieldChange = (
    epIndex: number,
    field: "thumbnailUrl" | "durationLabel" | "description",
    value: string
  ) => {
    setEpisodes((prev) =>
      prev.map((ep, idx) => (idx === epIndex ? { ...ep, [field]: value } : ep))
    );
  };
  const handleEpisodeThumbnailUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const targetIdx = uploadingEpisodeIdx;
    e.target.value = "";
    if (!file || targetIdx === null) return;
    if (!file.type.startsWith("image/")) {
      showToast("Selecciona un archivo de imagen válido (JPG, PNG o WebP).", "error");
      return;
    }
    try {
      const compressed = await compressImageFile(file, 640, 0.74);
      if (compressed.length > 140000) {
        showToast("La miniatura del capítulo es demasiado grande. Prueba otra imagen o usa enlace directo.", "error");
        return;
      }
      handleEpisodeFieldChange(targetIdx, "thumbnailUrl", compressed);
      showToast(`Miniatura cargada en Capítulo #${episodes[targetIdx]?.number || targetIdx + 1}`, "success");
    } catch (err: any) {
      showToast(err?.message || "No se pudo procesar la miniatura del capítulo.", "error");
    } finally {
      setUploadingEpisodeIdx(null);
    }
  };
  const handleAddEpisodeServer = (epIndex: number) => {
    setEpisodes((prev) =>
      prev.map((ep, idx) => {
        if (idx !== epIndex) return ep;
        const currentServers = ep.servers ? [...ep.servers] : [];
        return {
          ...ep,
          servers: [
            ...currentServers,
            { name: `Servidor ${currentServers.length + 1}`, url: "" },
          ],
        };
      })
    );
  };
  const handleRemoveEpisodeServer = (epIndex: number, serverIndex: number) => {
    setEpisodes((prev) => {
      const target = prev[epIndex];
      if (!target?.servers || target.servers.length <= 1) {
        showToast("El capítulo debe tener al menos un servidor", "error");
        return prev;
      }
      return prev.map((ep, idx) =>
        idx === epIndex
          ? { ...ep, servers: ep.servers.filter((_, sIdx) => sIdx !== serverIndex) }
          : ep
      );
    });
  };
  const handleEpisodeServerChange = (
    epIndex: number,
    serverIndex: number,
    field: keyof Server,
    value: string
  ) => {
    setEpisodes((prev) =>
      prev.map((ep, idx) => {
        if (idx !== epIndex) return ep;
        const currentServers =
          ep.servers && ep.servers.length > 0
            ? ep.servers.map((s) => ({ ...s }))
            : [{ name: "Servidor Principal", url: "" }];
        while (currentServers.length <= serverIndex) {
          currentServers.push({
            name: `Servidor ${currentServers.length + 1}`,
            url: "",
          });
        }
        currentServers[serverIndex] = {
          ...currentServers[serverIndex],
          [field]: value,
        };
        return { ...ep, servers: currentServers };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast("Por favor ingresa un título para el contenido", "error");
      return;
    }
    if (type !== "music" && !posterUrl.trim()) {
      showToast(
        "Por favor añade un enlace de portada o sube una foto",
        "error"
      );
      return;
    }

    const finalCategory = (
      isCustomCategory ? customCategoryInput.trim() || "Otros" : category
    ).slice(0, 80);

    const optimizedPoster = posterUrl.trim() ? parseImageUrl(posterUrl.trim()) : "";
    if (optimizedPoster.length > 790000) {
      showToast(
        "La imagen de portada es demasiado pesada para guardarse directamente. Usa una imagen más ligera o un enlace directo.",
        "error"
      );
      return;
    }

    const cleanedServers =
      type === "movie" || type === "music"
        ? servers
            .map((s) => ({ name: s.name.trim() || "Servidor", url: s.url.trim() }))
            .filter((s) => s.url !== "")
            .slice(0, 30)
        : [];

    const cleanedEpisodes =
      type === "series"
        ? episodes.slice(0, 500).map((ep, idx) => {
            const entry: Episode = {
              number: Number(ep.number) || idx + 1,
              season: ep.season && ep.season > 0 ? Math.floor(ep.season) : 1,
              title: (ep.title || `Episodio ${idx + 1}`).trim(),
              servers: (ep.servers || [])
                .map((s) => ({ name: s.name.trim() || "Servidor", url: s.url.trim() }))
                .filter((s) => s.url !== "")
                .slice(0, 30),
            };
            const thumb = ep.thumbnailUrl?.trim();
            if (thumb) {
              entry.thumbnailUrl = thumb.startsWith("data:")
                ? thumb
                : parseImageUrl(thumb).slice(0, 2000);
            }
            const dur = ep.durationLabel?.trim();
            if (dur) entry.durationLabel = dur.slice(0, 24);
            const desc = ep.description?.trim();
            if (desc) entry.description = desc.slice(0, 600);
            return entry;
          })
        : [];

    if (cleanedEpisodes.length > 0) {
      const approxBytes = JSON.stringify(cleanedEpisodes).length + optimizedPoster.length;
      if (approxBytes > 860000) {
        showToast(
          "Las miniaturas integradas superan el límite seguro por ficha. Usa enlaces HTTPS directos para capítulos con muchos episodios.",
          "error"
        );
        return;
      }
    }

    if ((type === "movie" || type === "music") && cleanedServers.length === 0) {
      showToast("Agrega al menos un enlace de reproducción válido", "error");
      return;
    }

    setIsSubmitting(true);
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 12);

    const payload: Record<string, any> = {
      title: title.trim().slice(0, 200),
      description: description.trim().slice(0, 3000),
      posterUrl: optimizedPoster,
      category: finalCategory,
      type,
      servers: cleanedServers,
      episodes: cleanedEpisodes,
      isFeatured,
      availableCountries:
        availableCountries.length > 0
          ? availableCountries.slice(0, 50)
          : ALL_COUNTRY_CODES.slice(0, 50),
      searchKeywords: buildSearchKeywords({
        title: title.trim(),
        artist: type === "music" ? artist.trim() : "",
        album: type === "music" ? album.trim() : "",
        category: finalCategory,
        year: year.trim(),
        tags: parsedTags,
      }),
      ...(isEditingId
        ? { updatedAt: serverTimestamp() }
        : { addedAt: serverTimestamp() }),
    };

    if (year.trim()) payload.year = year.trim().slice(0, 10);
    if (parsedTags.length > 0) payload.tags = parsedTags;
    if (backdropUrl.trim()) {
      const cleanBackdrop = parseImageUrl(backdropUrl.trim());
      if (cleanBackdrop.length <= 1900 && !cleanBackdrop.startsWith("data:")) {
        payload.backdropUrl = cleanBackdrop;
      }
    }
    if (type === "music" && artist.trim()) {
      payload.artist = artist.trim().slice(0, 150);
    }
    if (type === "music" && album.trim()) {
      payload.album = album.trim().slice(0, 150);
    }
    if (type === "series") {
      const uniqueSeasons = Array.from(
        new Set([
          ...seasonInfo.map((s) => s.seasonNumber),
          ...cleanedEpisodes.map((e) => e.season || 1),
        ])
      ).sort((a, b) => a - b);
      payload.seasonCount = Math.min(30, Math.max(1, uniqueSeasons.length));
      payload.seasonInfo = uniqueSeasons.slice(0, 30).map((sNum) => {
        const meta = seasonInfo.find((s) => s.seasonNumber === sNum);
        const count = cleanedEpisodes.filter((e) => (e.season || 1) === sNum).length;
        return {
          seasonNumber: sNum,
          title: (meta?.title || `Temporada ${sNum}`).slice(0, 140),
          episodeCount: count,
        };
      });
    }
    if (animeDetails) {
      const cleanAnime: Record<string, any> = {};
      if (animeDetails.studio) cleanAnime.studio = String(animeDetails.studio).slice(0, 80);
      if (animeDetails.score) cleanAnime.score = String(animeDetails.score).slice(0, 32);
      if (animeDetails.status) cleanAnime.status = String(animeDetails.status).slice(0, 48);
      if (animeDetails.totalEpisodes) cleanAnime.totalEpisodes = String(animeDetails.totalEpisodes).slice(0, 48);
      if (animeDetails.source) cleanAnime.source = String(animeDetails.source).slice(0, 60);
      if (animeDetails.rating) cleanAnime.rating = String(animeDetails.rating).slice(0, 40);
      if (animeDetails.japaneseTitle) cleanAnime.japaneseTitle = String(animeDetails.japaneseTitle).slice(0, 140);
      if (typeof animeDetails.hasSequel === "boolean") cleanAnime.hasSequel = animeDetails.hasSequel;
      if (animeDetails.sequelTitle) cleanAnime.sequelTitle = String(animeDetails.sequelTitle).slice(0, 160);
      if (typeof animeDetails.sequelMalId === "number") cleanAnime.sequelMalId = animeDetails.sequelMalId;
      if (Array.isArray(animeDetails.sequels) && animeDetails.sequels.length > 0) {
        cleanAnime.sequels = animeDetails.sequels.slice(0, 5);
      }
      if (Object.keys(cleanAnime).length > 0) {
        payload.animeDetails = cleanAnime;
      }
    }

    try {
      const diag = await verifyAdminPermissionsSnapshot(true);
      setPermDiag(diag);
      if (!diag.readyForWrites) {
        showToast(
          !diag.claimEmailVerified
            ? `Tu correo (${diag.email}) aún no está verificado en Firebase. Pulsa "Enviar verificación" arriba, confirma el enlace en Gmail y luego "Refrescar permisos".`
            : "Esta cuenta no cuenta con permisos administrativos para publicar o editar.",
          "error"
        );
        return;
      }
      if (isEditingId) {
        await updateDoc(doc(db, "content", isEditingId), payload);
        showToast(`"${title}" actualizado con éxito`, "success");
      } else {
        const createdRef = await addDoc(collection(db, "content"), payload);
        // Auto-broadcast non-adult new releases to Web & APK notifications
        const isAdult = finalCategory.toLowerCase().includes("adult") || finalCategory.includes("+18");
        if (!isAdult) {
          void publishAnnouncement({
            title:
              type === "music"
                ? `Nueva canción: ${title.trim()}`
                : type === "series"
                ? `Nueva serie: ${title.trim()}`
                : `Nuevo estreno: ${title.trim()}`,
            body: description.trim()
              ? description.trim().slice(0, 140)
              : `Disponible ahora en ${finalCategory} en StreamFlow · AuraCine.`,
            kind: type === "music" ? "music" : "release",
            contentId: createdRef.id,
            posterUrl: optimizedPoster.startsWith("http") ? optimizedPoster : undefined,
          }).catch(() => {});
        }
        showToast(`"${title}" publicado y notificado a los usuarios`, "success");
      }
      resetForm();
    } catch (error) {
      handleFirestoreError(
        error,
        isEditingId ? OperationType.UPDATE : OperationType.CREATE,
        "content"
      );
      await runPermissionCheck(true);
      showToast(getFirestoreErrorMessage(error), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (item: ContentItem) => {
    setIsEditingId(item.id);
    setTitle(item.title);
    setDescription(item.description || "");
    setPosterUrl(item.posterUrl || "");

    const isPreset = PRESET_CATEGORIES.some((c) => c.id === item.category);
    if (isPreset) {
      setCategory(item.category);
      setIsCustomCategory(false);
      setCustomCategoryInput("");
    } else {
      setCategory(item.category);
      setIsCustomCategory(true);
      setCustomCategoryInput(item.category);
    }

    setType(item.type);
    setArtist(item.artist || "");
    setAlbum(item.album || "");
    setYear(item.year || "");
    setTagsInput(Array.isArray(item.tags) ? item.tags.join(", ") : "");
    setBackdropUrl(item.backdropUrl || "");
    setIsFeatured(Boolean(item.isFeatured));
    setServers(
      item.servers && item.servers.length > 0
        ? item.servers
        : [{ name: "Servidor Principal", url: "" }]
    );
    const loadedEpisodes = (item.episodes || []).map((ep, idx) => ({
      number: ep.number || idx + 1,
      season: ep.season && ep.season > 0 ? ep.season : 1,
      title: ep.title || `Episodio ${idx + 1}`,
      ...(ep.thumbnailUrl ? { thumbnailUrl: ep.thumbnailUrl } : {}),
      ...(ep.durationLabel ? { durationLabel: ep.durationLabel } : {}),
      ...(ep.description ? { description: ep.description } : {}),
      servers:
        ep.servers && ep.servers.length > 0
          ? ep.servers
          : [{ name: "Servidor Principal", url: "" }],
    }));
    setEpisodes(loadedEpisodes);

    const detectedSeasonNums = Array.from(
      new Set([
        1,
        ...loadedEpisodes.map((e) => e.season || 1),
        ...((item.seasonInfo || []).map((s) => s.seasonNumber) || []),
      ])
    ).sort((a, b) => a - b);
    setSeasonInfo(
      detectedSeasonNums.map((sNum) => {
        const existing = item.seasonInfo?.find((s) => s.seasonNumber === sNum);
        return existing || { seasonNumber: sNum, title: `Temporada ${sNum}` };
      })
    );
    setActiveSeasonTab(1);
    setAnimeDetails(item.animeDetails || null);

    setAvailableCountries(
      item.availableCountries && item.availableCountries.length > 0
        ? item.availableCountries.includes("ALL")
          ? ALL_COUNTRY_CODES
          : item.availableCountries
        : ALL_COUNTRY_CODES
    );
    setActiveAdminTab("catalog");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const confirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    try {
      const diag = await verifyAdminPermissionsSnapshot(true);
      setPermDiag(diag);
      if (!diag.readyForWrites) {
        showToast(
          !diag.claimEmailVerified
            ? `Tu correo (${diag.email}) aún no está verificado en Firebase. Pulsa "Enviar verificación" arriba y confirma el enlace en tu Gmail.`
            : "Esta cuenta no cuenta con permisos administrativos para borrar contenido.",
          "error"
        );
        return;
      }
      const targetItem = content.find((c) => c.id === deletingItem.id);
      if (targetItem) {
        await moveItemToTrash(targetItem);
      }
      if (isEditingId === deletingItem.id) resetForm();
      showToast(`"${deletingItem.title}" movido a la Papelera`, "success");
      setDeletingItem(null);
    } catch (error) {
      console.error("Delete error:", error);
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `content/${deletingItem.id}`
      );
      await runPermissionCheck(true);
      showToast(getFirestoreErrorMessage(error), "error");
    } finally {
      setIsDeleting(false);
    }
  };

  // Duplicate & Health Diagnostics
  const duplicateIds = React.useMemo(() => {
    const map = new Map<string, string[]>();
    content.forEach((item) => {
      const key = `${normalizeSearchText(item.title)}_${item.type}`;
      if (!key || key.startsWith("_")) return;
      map.set(key, [...(map.get(key) || []), item.id]);
    });
    const dupSet = new Set<string>();
    map.forEach((ids) => {
      if (ids.length > 1) ids.forEach((id) => dupSet.add(id));
    });
    return dupSet;
  }, [content]);

  const healthIssueIds = React.useMemo(() => {
    const set = new Set<string>();
    content.forEach((item) => {
      const missingPoster = item.type !== "music" && !item.posterUrl?.trim();
      const missingMedia =
        item.type === "series"
          ? !item.episodes || item.episodes.length === 0
          : !item.servers || item.servers.filter((s) => s.url?.trim()).length === 0;
      if (missingPoster || missingMedia) set.add(item.id);
    });
    return set;
  }, [content]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkFeature = async (featuredValue: boolean) => {
    if (selectedIds.length === 0) return;
    setIsBulkRunning(true);
    try {
      await Promise.all(
        selectedIds.map((id) => updateDoc(doc(db, "content", id), { isFeatured: featuredValue }))
      );
      showToast(
        `${selectedIds.length} títulos ${featuredValue ? "destacados en Hero" : "quitados del Hero"}.`,
        "success"
      );
      setSelectedIds([]);
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsBulkRunning(false);
    }
  };

  const handleBulkCategory = async () => {
    if (selectedIds.length === 0 || !bulkCategory) return;
    setIsBulkRunning(true);
    try {
      await Promise.all(
        selectedIds.map((id) => updateDoc(doc(db, "content", id), { category: bulkCategory }))
      );
      showToast(`${selectedIds.length} títulos movidos a ${bulkCategory}.`, "success");
      setSelectedIds([]);
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsBulkRunning(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setIsBulkRunning(true);
    try {
      const targets = content.filter((c) => selectedIds.includes(c.id));
      for (const item of targets) {
        await moveItemToTrash(item);
      }
      showToast(`${targets.length} títulos movidos a la Papelera.`, "success");
      setSelectedIds([]);
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsBulkRunning(false);
    }
  };

  const handlePublishBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setIsSendingAnn(true);
    try {
      await publishAnnouncement({
        title: annTitle.trim(),
        body: annBody.trim(),
        kind: annKind,
      });
      setAnnTitle("");
      setAnnBody("");
      showToast("Aviso enviado a todos los usuarios (Web y APK).", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsSendingAnn(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    try {
      await deleteAnnouncement(id);
      showToast("Aviso eliminado.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const filteredAdminItems = content.filter((item) => {
    if (catalogFilter === "duplicates" && !duplicateIds.has(item.id)) return false;
    if (catalogFilter === "health" && !healthIssueIds.has(item.id)) return false;
    const q = adminSearchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      item.title?.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q) ||
      item.artist?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 pb-32">
      {toastMessage && (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-2xl text-sm font-bold border",
            toastMessage.type === "success"
              ? "bg-zinc-900 border-emerald-500/50 text-emerald-400"
              : "bg-zinc-900 border-red-500/50 text-red-400"
          )}
        >
          {toastMessage.type === "success" ? (
            <CheckCircle className="w-5 h-5 shrink-0 text-emerald-500" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-red-500" />
          )}
          <span>{toastMessage.text}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="ml-2 text-zinc-500 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0a0a0c] border border-white/10 p-6 rounded-3xl shadow-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/")}
            className="w-10 h-10 rounded-2xl bg-white/5 hover:bg-white/12 text-zinc-400 hover:text-white flex items-center justify-center transition-all border border-white/10 active:scale-95 cursor-pointer shrink-0"
            title="Volver a StreamFlow"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-white/10 border border-white/18 flex items-center justify-center text-white">
                <Settings className="w-4 h-4" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Panel de Administración
              </h1>
            </div>
            <p className="text-zinc-400 text-xs">
              Publicación, avisos APK, salud del catálogo y música MP3 en StreamFlow · AuraCine.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditingId && (
            <button
              onClick={resetForm}
              className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Cancelar Edición
            </button>
          )}
          {activeAdminTab === "catalog" && (
            <button
              onClick={resetForm}
              className="bg-white/6 hover:bg-white/12 text-white border border-white/12 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              Limpiar Formulario
            </button>
          )}
          <button
            onClick={() => navigate("/")}
            className="bg-white/12 hover:bg-white hover:text-black text-white border border-white/20 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            Ver Catálogo
          </button>
        </div>
      </div>

      {/* Live Admin Session & Permission Status */}
      {permDiag && (
        <div
          className={cn(
            "rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs",
            permDiag.readyForWrites
              ? "bg-emerald-950/25 border-emerald-500/30 text-emerald-200"
              : "bg-rose-950/35 border-rose-500/40 text-rose-100"
          )}
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            {permDiag.readyForWrites ? (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="space-y-0.5 min-w-0">
              {permDiag.readyForWrites ? (
                <>
                  <p className="font-bold text-white truncate">
                    Permisos activos para publicar y borrar · {permDiag.claimEmail || permDiag.email}
                  </p>
                  <p className="text-[11px] text-emerald-300/80">
                    Correo verificado en Firebase ({permDiag.signInProvider || "Google"}) · Si administras desde streamflow.edgeone.dev o una APK anterior, actualiza la compilación tras los cambios.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-bold text-rose-200">
                    {!permDiag.claimEmailVerified
                      ? `Tu sesión (${permDiag.email || "sin correo"}) no tiene el correo verificado en Firebase`
                      : "Cuenta sin permisos de escritura en las reglas actuales"}
                  </p>
                  <p className="text-[11px] text-rose-200/80 leading-relaxed">
                    {!permDiag.claimEmailVerified
                      ? "Las reglas exigen email_verified = true para publicar o borrar. Verifica tu correo o vuelve a entrar con Google."
                      : `Cuenta conectada: ${permDiag.claimEmail || permDiag.email} · Proveedor: ${permDiag.signInProvider || "desconocido"}`}
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!permDiag.claimEmailVerified && auth.currentUser && (
              <button
                type="button"
                onClick={handleSendAdminVerification}
                disabled={isSendingVerification}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <MailCheck className="w-3.5 h-3.5" />
                <span>
                  {isSendingVerification ? "Enviando..." : "Enviar verificación"}
                </span>
              </button>
            )}

            {!permDiag.readyForWrites && (
              <button
                type="button"
                onClick={handleGoogleVerifyNow}
                disabled={isCheckingPerms}
                className="px-3 py-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Verificar con Google</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void runPermissionCheck(false)}
              disabled={isCheckingPerms}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5", isCheckingPerms && "animate-spin")}
              />
              <span>Refrescar permisos</span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs: Full Admin Suite */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-2">
        <div className="flex items-center gap-1 p-1 bg-[#0a0a0c] border border-white/10 rounded-2xl overflow-x-auto max-w-full">
          {(
            [
              { id: "dashboard", label: "Resumen", icon: BarChart3 },
              { id: "catalog", label: "Catálogo", icon: Film, count: content.length },
              {
                id: "missing",
                label: "Sin portada",
                icon: Sparkles,
                count: content.filter(
                  (c) => !c.posterUrl?.trim() || !c.description || c.description.trim().length < 24
                ).length,
              },
              { id: "trash", label: "Papelera", icon: Trash2 },
              { id: "users", label: "Usuarios", icon: Users },
              { id: "links", label: "Enlaces", icon: Link2 },
              {
                id: "announcements",
                label: "Avisos APK",
                icon: Megaphone,
                count: announcements.length || undefined,
              },
              {
                id: "seasonal",
                label: "Celebraciones",
                icon: Gift,
              },
              {
                id: "community",
                label: "Comunidad",
                icon: MessageSquareText,
              },
              {
                id: "reports",
                label: "Reportes",
                icon: Bug,
              },
              {
                id: "advanced",
                label: "Avanzado",
                icon: Activity,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeAdminTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveAdminTab(tab.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap",
                  active
                    ? "accent-btn"
                    : "text-zinc-400 hover:text-white hover:bg-white/6"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {"count" in tab && typeof tab.count === "number" && (
                  <span
                    className={cn(
                      "text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md tabular-nums",
                      active ? "bg-black/20" : "bg-white/8 text-zinc-300"
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeAdminTab !== "catalog" && (
          <button
            onClick={() => {
              resetForm();
              setActiveAdminTab("catalog");
            }}
            className="accent-btn text-xs font-bold px-4 py-2.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Publicar Nuevo</span>
          </button>
        )}
      </div>

      {activeAdminTab === "dashboard" ? (
        <Dashboard
          content={content}
          onSelectItem={(item) => handleEdit(item)}
          onNavigateToCatalog={() => setActiveAdminTab("catalog")}
        />
      ) : activeAdminTab === "missing" ? (
        <MissingCoversTab
          content={content}
          showToast={showToast}
          onEditItem={(item) => handleEdit(item)}
        />
      ) : activeAdminTab === "trash" ? (
        <TrashBackupTab content={content} showToast={showToast} />
      ) : activeAdminTab === "users" ? (
        <UsersRolesTab
          isSuperAdmin={Boolean(permDiag?.isSuperAdmin)}
          showToast={showToast}
        />
      ) : activeAdminTab === "links" ? (
        <LinkCheckerTab
          content={content}
          showToast={showToast}
          onEditItem={(item) => handleEdit(item)}
        />
      ) : activeAdminTab === "seasonal" ? (
        <AdminSeasonalTab showToast={showToast} />
      ) : activeAdminTab === "community" ? (
        <AdminCommunityTab showToast={showToast} />
      ) : activeAdminTab === "reports" ? (
        <AdminReportsTab showToast={showToast} />
      ) : activeAdminTab === "advanced" ? (
        <AdminAdvancedTab contentCount={content.length} />
      ) : activeAdminTab === "announcements" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePublishBroadcast}
            className="lg:col-span-5 bg-[#0a0a0c] border border-white/12 rounded-3xl p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-3.5">
              <Megaphone className="w-5 h-5 text-white" />
              <div>
                <h2 className="text-base font-black text-white">Enviar Aviso Global</h2>
                <p className="text-[11px] text-zinc-400">
                  Se mostrará en notificaciones Web y APK para todos los usuarios.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Tipo de Aviso
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "announcement", label: "Aviso" },
                    { id: "release", label: "Estreno" },
                    { id: "music", label: "Música" },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setAnnKind(k.id)}
                    className={cn(
                      "py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors",
                      annKind === k.id
                        ? "accent-bg accent-fg border-white"
                        : "bg-black text-zinc-400 border-white/12 hover:text-white"
                    )}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Título *
              </label>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                maxLength={160}
                required
                placeholder="Ej. Nueva actualización disponible"
                className="w-full bg-black border border-white/15 focus:border-white/50 text-white rounded-xl p-3 text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Mensaje *
              </label>
              <textarea
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                maxLength={500}
                rows={4}
                required
                placeholder="Escribe el anuncio que verán los usuarios..."
                className="w-full bg-black border border-white/15 focus:border-white/50 text-white rounded-xl p-3 text-sm outline-none resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={isSendingAnn || !annTitle.trim() || !annBody.trim()}
              className="w-full bg-white hover:bg-zinc-200 disabled:opacity-40 text-black font-black py-3.5 rounded-2xl text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSendingAnn ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{isSendingAnn ? "Enviando..." : "Publicar Aviso Ahora"}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0a0a0c] border border-white/12 rounded-3xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <h2 className="text-base font-black text-white">Historial de Avisos</h2>
              <span className="text-xs font-mono text-zinc-400">{announcements.length}</span>
            </div>

            {announcements.length === 0 ? (
              <div className="py-14 text-center text-zinc-500 text-xs border border-dashed border-white/12 rounded-2xl">
                Aún no hay avisos enviados. Al publicar un título nuevo, se crea un aviso automáticamente.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto custom-scrollbar pr-1">
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-2xl bg-black border border-white/10 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-bold uppercase text-zinc-200">
                          {a.kind === "music" ? "Música" : a.kind === "release" ? "Estreno" : "Aviso"}
                        </span>
                        <h3 className="text-sm font-bold text-white truncate">{a.title}</h3>
                      </div>
                      <p className="text-xs text-zinc-400 leading-relaxed">{a.body}</p>
                      <p className="text-[10px] text-zinc-600 font-mono">
                        Por {a.createdBy || "admin"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteBroadcast(a.id)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-950/30 cursor-pointer shrink-0"
                      title="Eliminar aviso"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Publish / Edit Form */}
          <div className="lg:col-span-7 bg-[#0a0a0c] border border-white/10 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                {isEditingId ? (
                  <Edit3 className="w-4 h-4 text-white" />
                ) : (
                  <Plus className="w-4 h-4 text-white" />
                )}
                {isEditingId ? "Editar Contenido" : "Publicar Contenido"}
              </h2>
              {isEditingId && (
                <span className="text-xs text-amber-400 font-bold">
                  Modo Edición
                </span>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Type Selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Tipo de Contenido
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setType("movie")}
                    className={cn(
                      "py-3 px-3 rounded-2xl border-2 transition-all flex items-center justify-center gap-2 font-bold text-xs sm:text-sm cursor-pointer",
                      type === "movie"
                        ? "bg-white border-white text-black"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600"
                    )}
                  >
                    <Film className="w-4 h-4" /> Película
                  </button>

                  <button
                    type="button"
                    onClick={() => setType("series")}
                    className={cn(
                      "py-3 px-3 rounded-2xl border-2 transition-all flex items-center justify-center gap-2 font-bold text-xs sm:text-sm cursor-pointer",
                      type === "series"
                        ? "bg-white border-white text-black"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600"
                    )}
                  >
                    <Tv className="w-4 h-4" /> Serie / Anime
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setType("music");
                      if (category === "Movies" || category === "Series") {
                        setCategory("Música");
                      }
                    }}
                    className={cn(
                      "py-3 px-3 rounded-2xl border-2 transition-all flex items-center justify-center gap-2 font-bold text-xs sm:text-sm cursor-pointer",
                      type === "music"
                        ? "bg-white border-white text-black"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-600"
                    )}
                  >
                    <Music className="w-4 h-4" /> Música MP3
                  </button>
                </div>
              </div>

              {/* Title & Category + Gemini */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Título *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleGenerateWithAI(false)}
                      disabled={isGeneratingAI || !title.trim()}
                      className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider bg-white/10 hover:bg-white/18 border border-white/15 disabled:opacity-40 text-white px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                    >
                      <Sparkles
                        className={cn("w-3.5 h-3.5 accent-text", isGeneratingAI && "animate-spin")}
                      />
                      {isGeneratingAI ? "Buscando..." : "Autocompletar IA"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGenerateWithAI(true)}
                      disabled={isGeneratingAI || !title.trim()}
                      className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider accent-btn disabled:opacity-40 px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>IA + Portada</span>
                    </button>
                  </div>
                </div>
                {(aiSourceBadge || aiSources.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {aiSourceBadge && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md accent-soft border">
                        Fuente: {aiSourceBadge}
                      </span>
                    )}
                    {aiSources.slice(0, 3).map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 hover:text-white bg-white/6 px-2 py-0.5 rounded-md truncate max-w-[180px]"
                      >
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{s.title}</span>
                      </a>
                    ))}
                  </div>
                )}

                {/* Enriched Anime Details Card + Direct Season 2 Detection */}
                {animeDetails && (
                  <div className="mt-2 p-3.5 rounded-2xl bg-black/75 border border-white/12 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-zinc-200">
                        Ficha completa del Anime
                        {animeDetails.japaneseTitle ? ` · ${animeDetails.japaneseTitle}` : ""}
                      </span>
                      {animeDetails.score && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-200">
                          Puntuación: {animeDetails.score}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {animeDetails.studio && (
                        <span className="px-2 py-0.5 rounded-md bg-white/6 border border-white/10 text-zinc-200 font-semibold">
                          Estudio: {animeDetails.studio}
                        </span>
                      )}
                      {animeDetails.status && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/25 text-emerald-200 font-semibold">
                          Estado: {animeDetails.status}
                        </span>
                      )}
                      {animeDetails.totalEpisodes && (
                        <span className="px-2 py-0.5 rounded-md bg-white/6 border border-white/10 text-zinc-200 font-semibold">
                          {animeDetails.totalEpisodes}
                        </span>
                      )}
                      {animeDetails.source && (
                        <span className="px-2 py-0.5 rounded-md bg-white/6 border border-white/10 text-zinc-300 font-semibold">
                          Origen: {animeDetails.source}
                        </span>
                      )}
                      {animeDetails.rating && (
                        <span className="px-2 py-0.5 rounded-md bg-white/6 border border-white/10 text-zinc-400 font-semibold">
                          {animeDetails.rating}
                        </span>
                      )}
                    </div>

                    {animeDetails.hasSequel && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-red-600/12 border border-red-500/35">
                        <div className="text-xs text-red-100">
                          <span className="font-black">Segunda temporada detectada:</span>{" "}
                          {animeDetails.sequelTitle || "Secuela oficial confirmada"}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (type !== "series") setType("series");
                            handleAddSeason(animeDetails.sequelTitle || "Temporada 2", 2);
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer"
                        >
                          {seasonInfo.some((s) => s.seasonNumber === 2)
                            ? "Ir a Temporada 2"
                            : "Habilitar Temporada 2"}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder={
                      type === "music"
                        ? "Ej. Blinding Lights, OST..."
                        : "Ej. Interstellar, Attack on Titan..."
                    }
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-white/50 text-white rounded-xl p-3 text-sm outline-none transition-colors"
                    required
                  />

                  <div className="space-y-2">
                    <select
                      value={isCustomCategory ? "custom" : category}
                      onChange={(e) => {
                        if (e.target.value === "custom") {
                          setIsCustomCategory(true);
                        } else {
                          setIsCustomCategory(false);
                          setCategory(e.target.value);
                        }
                      }}
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-white/50 text-white rounded-xl p-3 text-sm outline-none transition-colors cursor-pointer"
                    >
                      {PRESET_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                      <option value="custom">+ Otra categoría...</option>
                    </select>

                    {isCustomCategory && (
                      <input
                        type="text"
                        placeholder="Nombre de la categoría..."
                        value={customCategoryInput}
                        onChange={(e) => setCustomCategoryInput(e.target.value)}
                        className="w-full bg-zinc-900 border border-white/25 text-white rounded-xl p-2.5 text-xs outline-none focus:border-white/60"
                        required
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Artist & Album (Music only) */}
              {type === "music" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black border border-white/10 p-4 rounded-2xl">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-white" />
                      Artista o Banda
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: The Weeknd, Daft Punk..."
                      value={artist}
                      onChange={(e) => setArtist(e.target.value)}
                      className="w-full bg-[#111114] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/45"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      Álbum (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: After Hours, Discovery..."
                      value={album}
                      onChange={(e) => setAlbum(e.target.value)}
                      className="w-full bg-[#111114] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white/45"
                    />
                  </div>
                </div>
              )}

              {/* Year, Tags & Hero Featured */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3 space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Año
                  </label>
                  <input
                    type="text"
                    placeholder="2026"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full bg-black border border-white/12 focus:border-white/45 text-white rounded-xl p-3 text-xs outline-none"
                  />
                </div>
                <div className="sm:col-span-6 space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Etiquetas (separadas por coma)
                  </label>
                  <input
                    type="text"
                    placeholder="Acción, Suspenso, Sci-Fi"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    className="w-full bg-black border border-white/12 focus:border-white/45 text-white rounded-xl p-3 text-xs outline-none"
                  />
                </div>
                <div className="sm:col-span-3 flex items-end">
                  <button
                    type="button"
                    onClick={() => setIsFeatured((v) => !v)}
                    className={cn(
                      "w-full h-[42px] px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors",
                      isFeatured
                        ? "bg-white border-white text-black"
                        : "bg-black border-white/12 text-zinc-400 hover:text-white"
                    )}
                    title="Fijar como portada principal del Hero"
                  >
                    <Star className={cn("w-3.5 h-3.5", isFeatured && "fill-current")} />
                    <span>Hero</span>
                  </button>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Sinopsis / Descripción
                </label>
                <textarea
                  placeholder="Descripción breve del título..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-black border border-white/12 focus:border-white/45 text-white rounded-xl p-3 text-sm outline-none transition-colors resize-y leading-relaxed"
                />
              </div>

              {/* Poster Upload, Real Cover Finder & Link */}
              <div className="space-y-3 bg-black p-4 rounded-2xl border border-white/10">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-white" />
                    {type === "music"
                      ? "Portada del Álbum (Opcional)"
                      : "Imagen de Portada *"}
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setThumbStudioTarget({ kind: "main" });
                        setThumbStudioOpen(true);
                      }}
                      disabled={!title.trim()}
                      className="bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white text-xs font-bold py-1.5 px-3 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Generar Miniatura IA</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleFindRealCovers()}
                      disabled={!title.trim()}
                      className="accent-btn disabled:opacity-40 text-xs font-bold py-1.5 px-3 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Buscar portadas reales</span>
                    </button>

                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleImageUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingImage}
                      className="bg-white/8 hover:bg-white/15 text-zinc-200 border border-white/12 text-xs font-bold py-1.5 px-3 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Upload
                        className={cn("w-3.5 h-3.5", isUploadingImage && "animate-spin")}
                      />
                      <span>{isUploadingImage ? "Cargando..." : "Subir foto"}</span>
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={posterUrl}
                  onChange={(e) => setPosterUrl(e.target.value)}
                  className="w-full bg-[#0d0d10] border border-white/10 focus:border-white/45 text-white rounded-xl p-3 text-sm outline-none transition-colors"
                  required={type !== "music"}
                  placeholder={
                    type === "music"
                      ? "Pega URL de carátula o busca una portada real arriba"
                      : "Pega enlace de portada/miniatura, sube una foto o genera una con IA"
                  }
                />

                <input
                  type="text"
                  value={backdropUrl}
                  onChange={(e) => setBackdropUrl(e.target.value)}
                  className="w-full bg-[#0d0d10] border border-white/10 focus:border-white/45 text-white rounded-xl p-2.5 text-xs outline-none transition-colors"
                  placeholder="Opcional: enlace HTTPS panorámico (16:9) para portada YouTube y Hero"
                />

                {type === "music" && !posterUrl && (
                  <div className="flex items-center gap-3 pt-1 text-xs text-zinc-400">
                    <img
                      src={musicVinylCover}
                      alt="Portada predeterminada"
                      className="w-12 h-12 rounded-xl object-cover border border-white/12"
                    />
                    <span>
                      Si lo dejas vacío, el reproductor mostrará el vinilo StreamFlow.
                    </span>
                  </div>
                )}

                {(posterUrl || backdropUrl) && (
                  <div className="pt-3 border-t border-white/8 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-emerald-400 font-bold flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4" />
                        {type === "music"
                          ? "Carátula lista para publicar"
                          : "Vista previa estilo YouTube (16:9)"}
                      </span>
                      {type !== "music" && (
                        <button
                          type="button"
                          onClick={() => {
                            setThumbStudioTarget({ kind: "main" });
                            setThumbStudioOpen(true);
                          }}
                          className="text-[11px] font-bold text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Wand2 className="w-3 h-3" /> Editar con IA
                        </button>
                      )}
                    </div>

                    {type === "music" ? (
                      <div className="flex items-center gap-3">
                        <div className="w-20 h-20 rounded-xl overflow-hidden bg-black shrink-0 border border-white/12">
                          <img
                            src={parseImageUrl(posterUrl)}
                            alt="Vista previa"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = musicVinylCover;
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">
                            {title || "Título de la canción"}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {artist || "Artista"} {album ? `· ${album}` : ""}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="max-w-sm space-y-2">
                        <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/12">
                          <img
                            src={parseImageUrl(backdropUrl || posterUrl)}
                            alt="Vista previa 16:9"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = cinemaDefaultPoster;
                            }}
                          />
                          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-bold text-white border border-white/10">
                            {type === "series"
                              ? `${episodes.length || 1} CAP.`
                              : "HD 16:9"}
                          </div>
                        </div>
                        <div className="flex items-start gap-2.5 px-0.5">
                          <div className="w-8 h-8 rounded-full bg-zinc-800 border border-white/12 flex items-center justify-center text-xs font-black text-white shrink-0">
                            {(category || "S").slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white line-clamp-2 leading-tight">
                              {title || "Título del video"}
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                              {isCustomCategory ? customCategoryInput || "Otros" : category}
                              {year ? ` · ${year}` : ""}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Country Availability */}
              <div className="space-y-3 bg-zinc-950/60 p-4 rounded-2xl border border-white/10">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-white" />
                      Países Disponibles
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAvailableCountries(ALL_COUNTRY_CODES)}
                      className={cn(
                        "px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer border",
                        availableCountries.length === ALL_COUNTRY_CODES.length
                          ? "accent-bg accent-fg border-white"
                          : "bg-zinc-900 text-zinc-400 border-white/10 hover:text-white"
                      )}
                    >
                      Todos ({ALL_COUNTRY_CODES.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvailableCountries(["PE", "MX"])}
                      className={cn(
                        "px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer border",
                        availableCountries.length < ALL_COUNTRY_CODES.length
                          ? "accent-bg accent-fg border-white"
                          : "bg-zinc-900 text-zinc-400 border-white/10 hover:text-white"
                      )}
                    >
                      Personalizado
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1 max-h-32 overflow-y-auto custom-scrollbar">
                  {SUPPORTED_COUNTRIES.map((country) => {
                    const isSelected = availableCountries.includes(country.code);
                    return (
                      <button
                        key={country.code}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            if (availableCountries.length > 1) {
                              setAvailableCountries(
                                availableCountries.filter((c) => c !== country.code)
                              );
                            }
                          } else {
                            setAvailableCountries([
                              ...availableCountries,
                              country.code,
                            ]);
                          }
                        }}
                        className={cn(
                          "px-2.5 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer",
                          isSelected
                            ? "bg-white/14 border-white/40 text-white"
                            : "bg-zinc-900 border-white/5 text-zinc-500 hover:text-zinc-300"
                        )}
                      >
                        <span>{country.flag}</span>
                        <span>{country.name}</span>
                        {isSelected && <Check className="w-3 h-3 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Servers for Movie & Music */}
              {(type === "movie" || type === "music") && (
                <div className="space-y-4 bg-zinc-950/60 p-4 sm:p-5 rounded-2xl border border-white/8">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        {type === "music"
                          ? "Servidores de Audio MP3"
                          : "Servidores de Video"}
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        Los enlaces directos son protegidos automáticamente mediante el proxy del servidor.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddServer}
                      className="text-xs font-bold text-white hover:bg-white/18 bg-white/10 border border-white/20 px-3 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Añadir
                    </button>
                  </div>

                  <div className="space-y-3">
                    {servers.map((server, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row gap-2 items-center bg-zinc-900/60 p-2.5 rounded-xl border border-white/5"
                      >
                        <input
                          placeholder="Nombre (ej. Audio HD)"
                          value={server.name}
                          onChange={(e) =>
                            handleServerChange(idx, "name", e.target.value)
                          }
                          className="w-full sm:w-1/3 bg-zinc-950 border border-zinc-800 text-white rounded-lg p-2 text-xs outline-none focus:border-white/50"
                        />
                        <input
                          placeholder={
                            type === "music"
                              ? "Enlace .mp3, Drive o Dropbox..."
                              : "Enlace .mp4, Drive, YouTube..."
                          }
                          value={server.url}
                          onChange={(e) =>
                            handleServerChange(idx, "url", e.target.value)
                          }
                          className="w-full sm:flex-1 bg-zinc-950 border border-zinc-800 text-white rounded-lg p-2 text-xs outline-none focus:border-white/50"
                        />
                        {servers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveServer(idx)}
                            className="text-zinc-500 hover:text-red-400 p-2 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Episodes & Seasons for Series / Anime */}
              {type === "series" && (
                <div className="space-y-4 bg-zinc-950/60 p-4 sm:p-5 rounded-2xl border border-white/8">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <Layers className="w-4 h-4 text-white" />
                        Temporadas, Capítulos y Servidores
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddSeason()}
                        className="text-xs font-bold text-red-200 bg-red-600/18 hover:bg-red-600/30 border border-red-500/35 px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {seasonInfo.some((s) => s.seasonNumber === 2)
                          ? `Añadir Temporada ${seasonInfo.reduce((m, s) => Math.max(m, s.seasonNumber), 1) + 1}`
                          : "Añadir Temporada 2"}
                      </button>
                      <button
                        type="button"
                        onClick={handleAddEpisode}
                        className="text-xs font-bold text-white bg-white/10 hover:bg-white/18 border border-white/20 px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Añadir Capítulo (T{activeSeasonTab})
                      </button>
                    </div>
                  </div>

                  {/* Direct Season Tabs */}
                  <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
                    {seasonInfo.map((s) => {
                      const count = episodes.filter((e) => (e.season || 1) === s.seasonNumber).length;
                      const isActive = activeSeasonTab === s.seasonNumber;
                      return (
                        <div key={s.seasonNumber} className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActiveSeasonTab(s.seasonNumber)}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors",
                              isActive
                                ? "bg-white text-black border-white"
                                : "bg-black text-zinc-300 border-white/12 hover:border-white/35"
                            )}
                          >
                            Temporada {s.seasonNumber} ({count})
                          </button>
                          {s.seasonNumber > 1 && isActive && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSeason(s.seasonNumber)}
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 cursor-pointer"
                              title={`Eliminar Temporada ${s.seasonNumber}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Active Season Name Editor */}
                  {seasonInfo.length > 1 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-zinc-400 shrink-0">
                        Nombre T{activeSeasonTab}:
                      </span>
                      <input
                        type="text"
                        value={
                          seasonInfo.find((s) => s.seasonNumber === activeSeasonTab)?.title ||
                          `Temporada ${activeSeasonTab}`
                        }
                        onChange={(e) => handleUpdateSeasonTitle(activeSeasonTab, e.target.value)}
                        placeholder={`Ej. Temporada ${activeSeasonTab}`}
                        className="flex-1 bg-black border border-white/12 rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-white/45"
                      />
                    </div>
                  )}

                  {episodes.filter((e) => (e.season || 1) === activeSeasonTab).length === 0 ? (
                    <div className="text-center py-8 text-zinc-500 text-xs border border-dashed border-zinc-800 rounded-2xl p-6">
                      Pulsa en &quot;Añadir Capítulo (T{activeSeasonTab})&quot; para agregar episodios a la Temporada {activeSeasonTab}.
                    </div>
                  ) : (
                    <>
                    <input
                      type="file"
                      ref={episodeFileInputRef}
                      onChange={handleEpisodeThumbnailUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <div className="max-h-[540px] overflow-y-auto space-y-4 pr-1.5 custom-scrollbar">
                      {episodes
                        .map((ep, realIdx) => ({ ep, realIdx }))
                        .filter(({ ep }) => (ep.season || 1) === activeSeasonTab)
                        .map(({ ep, realIdx: epIdx }) => (
                        <div
                          key={epIdx}
                          className="bg-zinc-900/80 p-3.5 rounded-2xl border border-zinc-800 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-zinc-200">
                              T{activeSeasonTab} · Capítulo #{ep.number}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setThumbStudioTarget({ kind: "episode", index: epIdx });
                                  setThumbStudioOpen(true);
                                }}
                                disabled={!title.trim()}
                                className="px-2.5 py-1 rounded-lg bg-red-600/20 hover:bg-red-600/35 border border-red-500/35 text-[11px] font-bold text-red-300 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              >
                                <Wand2 className="w-3 h-3" /> Miniatura IA
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveEpisode(epIdx)}
                                className="text-zinc-500 hover:text-red-400 p-1 rounded-lg cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                            {/* Episode 16:9 Thumbnail Preview */}
                            <div className="sm:col-span-4 space-y-1.5">
                              <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                                <img
                                  src={
                                    parseImageUrl(
                                      ep.thumbnailUrl || backdropUrl || posterUrl
                                    ) || cinemaDefaultPoster
                                  }
                                  alt={`Miniatura capítulo ${ep.number}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src =
                                      cinemaDefaultPoster;
                                  }}
                                />
                                {ep.durationLabel && (
                                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/85 text-[9px] font-bold text-white">
                                    {ep.durationLabel}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setUploadingEpisodeIdx(epIdx);
                                  episodeFileInputRef.current?.click();
                                }}
                                className="w-full py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-[10px] font-bold text-zinc-200 flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Upload className="w-3 h-3" /> Subir imagen 16:9
                              </button>
                            </div>

                            {/* Episode Fields */}
                            <div className="sm:col-span-8 space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  placeholder="Título del episodio..."
                                  value={ep.title}
                                  onChange={(e) =>
                                    handleEpisodeTitleChange(epIdx, e.target.value)
                                  }
                                  className="sm:col-span-2 bg-zinc-950 border border-zinc-800 text-white rounded-xl p-2.5 text-xs outline-none focus:border-white/50"
                                />
                                <div className="relative">
                                  <Clock className="w-3 h-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    placeholder="24:10"
                                    value={ep.durationLabel || ""}
                                    onChange={(e) =>
                                      handleEpisodeFieldChange(
                                        epIdx,
                                        "durationLabel",
                                        e.target.value
                                      )
                                    }
                                    className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl p-2.5 pl-7 text-xs outline-none focus:border-white/50"
                                  />
                                </div>
                              </div>
                              <input
                                placeholder="URL de miniatura 16:9 del capítulo (opcional)"
                                value={ep.thumbnailUrl || ""}
                                onChange={(e) =>
                                  handleEpisodeFieldChange(
                                    epIdx,
                                    "thumbnailUrl",
                                    e.target.value
                                  )
                                }
                                className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl p-2 text-[11px] outline-none focus:border-white/50"
                              />
                              <input
                                placeholder="Resumen corto del capítulo (opcional)"
                                value={ep.description || ""}
                                onChange={(e) =>
                                  handleEpisodeFieldChange(
                                    epIdx,
                                    "description",
                                    e.target.value
                                  )
                                }
                                className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl p-2 text-[11px] outline-none focus:border-white/50"
                              />
                            </div>
                          </div>

                          <div className="space-y-2 pt-1 border-t border-white/5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-zinc-400">
                                Servidores ({ep.servers?.length || 0})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAddEpisodeServer(epIdx)}
                                className="text-[11px] font-bold text-zinc-200 hover:text-white cursor-pointer"
                              >
                                + Servidor
                              </button>
                            </div>

                            {(ep.servers && ep.servers.length > 0
                              ? ep.servers
                              : [{ name: "Servidor Principal", url: "" }]
                            ).map((server, sIdx) => (
                              <div
                                key={sIdx}
                                className="flex flex-col sm:flex-row gap-2 items-center bg-zinc-950/70 p-2 rounded-xl border border-white/5"
                              >
                                <input
                                  placeholder="Nombre"
                                  value={server.name}
                                  onChange={(e) =>
                                    handleEpisodeServerChange(
                                      epIdx,
                                      sIdx,
                                      "name",
                                      e.target.value
                                    )
                                  }
                                  className="w-full sm:w-1/3 bg-zinc-900 border border-zinc-800 text-white rounded-lg p-2 text-xs outline-none"
                                />
                                <input
                                  placeholder="Enlace de video..."
                                  value={server.url}
                                  onChange={(e) =>
                                    handleEpisodeServerChange(
                                      epIdx,
                                      sIdx,
                                      "url",
                                      e.target.value
                                    )
                                  }
                                  className="w-full sm:flex-1 bg-zinc-900 border border-zinc-800 text-white rounded-lg p-2 text-xs outline-none"
                                />
                                {ep.servers && ep.servers.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveEpisodeServer(epIdx, sIdx)
                                    }
                                    className="text-zinc-500 hover:text-red-400 p-1.5 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    </>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-white hover:bg-zinc-200 disabled:opacity-50 text-black font-black py-4 px-6 rounded-2xl shadow-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2 text-sm sm:text-base cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" /> Guardando...
                  </>
                ) : isEditingId ? (
                  <>
                    <CheckCircle className="w-5 h-5" /> Actualizar Contenido
                  </>
                ) : (
                  <>
                    <Plus className="w-5 h-5" /> Publicar en StreamFlow
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Existing Catalog List + Health + Duplicates + Bulk Actions */}
          <div className="lg:col-span-5 bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <div className="flex items-center gap-2">
                <List className="w-5 h-5 text-white" />
                <h2 className="text-lg font-black text-white">Catálogo Actual</h2>
              </div>
              <span className="text-xs text-zinc-300 font-mono font-bold tabular-nums">
                {filteredAdminItems.length}/{content.length}
              </span>
            </div>

            {/* Health & Duplicate Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCatalogFilter("all")}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border",
                  catalogFilter === "all"
                    ? "accent-bg accent-fg border-white"
                    : "bg-black text-zinc-400 border-white/12 hover:text-white"
                )}
              >
                Todos ({content.length})
              </button>
              <button
                type="button"
                onClick={() => setCatalogFilter("duplicates")}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border inline-flex items-center gap-1",
                  catalogFilter === "duplicates"
                    ? "bg-amber-400 text-black border-amber-400"
                    : duplicateIds.size > 0
                    ? "bg-amber-950/30 text-amber-200 border-amber-500/35"
                    : "bg-black text-zinc-500 border-white/10"
                )}
              >
                <AlertTriangle className="w-3 h-3" />
                Duplicados ({duplicateIds.size})
              </button>
              <button
                type="button"
                onClick={() => setCatalogFilter("health")}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border inline-flex items-center gap-1",
                  catalogFilter === "health"
                    ? "bg-rose-400 text-black border-rose-400"
                    : healthIssueIds.size > 0
                    ? "bg-rose-950/30 text-rose-200 border-rose-500/35"
                    : "bg-black text-zinc-500 border-white/10"
                )}
              >
                Revisar ({healthIssueIds.size})
              </button>
            </div>

            {/* Bulk Action Toolbar */}
            {selectedIds.length > 0 && (
              <div className="p-3 rounded-2xl bg-white/8 border border-white/20 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">
                    {selectedIds.length} seleccionados
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => void handleBulkFeature(true)}
                    className="px-2.5 py-1 rounded-lg accent-bg accent-fg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    + Hero
                  </button>
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => void handleBulkFeature(false)}
                    className="px-2.5 py-1 rounded-lg bg-black border border-white/20 text-zinc-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    - Hero
                  </button>
                  <select
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value)}
                    className="bg-black border border-white/20 text-white rounded-lg px-2 py-1 text-[11px] outline-none"
                  >
                    {PRESET_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => void handleBulkCategory()}
                    className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Mover
                  </button>
                  <button
                    type="button"
                    disabled={isBulkRunning}
                    onClick={() => void handleBulkDelete()}
                    className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600 text-red-200 hover:text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Borrar
                  </button>
                </div>
              </div>
            )}

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="text"
                placeholder="Buscar título, artista o categoría..."
                value={adminSearchQuery}
                onChange={(e) => setAdminSearchQuery(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-white/50 rounded-xl py-2 pl-9 pr-8 text-xs text-white placeholder:text-zinc-500 outline-none"
              />
              {adminSearchQuery && (
                <button
                  onClick={() => setAdminSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="space-y-3 max-h-[calc(100vh-340px)] overflow-y-auto pr-2 custom-scrollbar">
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-16 text-zinc-500 space-y-2">
                  <RefreshCw className="w-8 h-8 animate-spin text-white" />
                  <p className="text-xs font-bold uppercase tracking-wider">
                    Cargando catálogo...
                  </p>
                </div>
              ) : filteredAdminItems.length === 0 ? (
                <div className="text-center py-16 space-y-3 text-zinc-500 border border-dashed border-zinc-800 rounded-2xl p-6">
                  <Film className="w-10 h-10 mx-auto text-zinc-600" />
                  <p className="text-sm font-bold text-zinc-400">
                    No hay títulos en este filtro
                  </p>
                </div>
              ) : (
                filteredAdminItems.map((item) => {
                  const fallback =
                    item.type === "music" ? musicVinylCover : cinemaDefaultPoster;
                  const isSelected = selectedIds.includes(item.id);
                  const isDup = duplicateIds.has(item.id);
                  const hasIssue = healthIssueIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "p-3 rounded-2xl border transition-all flex gap-2.5 items-center bg-zinc-950/70",
                        isEditingId === item.id || isSelected
                          ? "border-white/50 bg-white/8"
                          : "border-white/8 hover:border-white/25"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelectId(item.id)}
                        className="text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                        aria-label={`Seleccionar ${item.title}`}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-white" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>

                      <div className="w-12 h-18 rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/15 relative">
                        <img
                          src={parseImageUrl(item.posterUrl) || fallback}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = fallback;
                          }}
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <h3 className="text-white font-bold text-sm leading-snug truncate">
                          {item.title}
                        </h3>
                        <p className="text-zinc-400 text-xs truncate">
                          {item.type === "music"
                            ? item.artist || "Música"
                            : item.type === "series"
                            ? `${item.episodes?.length || 0} caps`
                            : `${item.servers?.length || 0} servs`}{" "}
                          · {item.category}
                          {item.isFeatured ? " · Hero" : ""}
                        </p>
                        {(isDup || hasIssue) && (
                          <p className="text-[10px] font-bold text-amber-300">
                            {isDup ? "Posible duplicado" : ""}
                            {isDup && hasIssue ? " · " : ""}
                            {hasIssue ? "Falta portada o enlace" : ""}
                          </p>
                        )}

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={() => handleEdit(item)}
                            className="bg-white/10 hover:bg-white text-zinc-200 hover:text-black border border-white/20 px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>

                          <button
                            onClick={() =>
                              setDeletingItem({ id: item.id, title: item.title })
                            }
                            className="bg-red-600/15 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Borrar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Real Cover Finder Gallery Modal (Hybrid EdgeOne + Server AI) */}
      {coverModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/88 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setCoverModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] bg-[#0a0a0c] border border-white/14 rounded-3xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <span>Elegir portada real</span>
                    {coverOriginLabel && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md accent-soft border">
                        {coverOriginLabel === "hybrid"
                          ? "Navegador + IA"
                          : coverOriginLabel === "server"
                          ? "Servidor IA"
                          : "Directo en navegador"}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-zinc-400 truncate">
                    Resultados para "{coverQueryUsed}"
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCoverModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/16 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleFindRealCovers(coverQueryInput);
                  }}
                  className="flex-1 flex gap-2"
                >
                  <input
                    type="text"
                    value={coverQueryInput}
                    onChange={(e) => setCoverQueryInput(e.target.value)}
                    placeholder="Busca en español o inglés..."
                    className="flex-1 bg-black border border-white/12 focus:border-white/40 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    disabled={coverSearching || !coverQueryInput.trim()}
                    className="accent-btn px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Buscar</span>
                  </button>
                </form>

                <div className="flex items-center gap-1 bg-black border border-white/10 rounded-xl p-1 overflow-x-auto">
                  {(
                    [
                      ["all", "Todas"],
                      ["cinema", "Cine/TV"],
                      ["anime", "Anime"],
                      ["music", "Música"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setCoverSourceFilter(id);
                        void handleFindRealCovers(coverQueryInput || title, id);
                      }}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all",
                        coverSourceFilter === id
                          ? "accent-btn"
                          : "text-zinc-400 hover:text-white"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
              {coverSearching ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400 text-xs">
                  <RefreshCw className="w-7 h-7 accent-text animate-spin" />
                  <span>Consultando Wikipedia, TVMaze, Jikan, iTunes y Deezer...</span>
                </div>
              ) : coverSearchError && coverResults.length === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <p className="text-sm text-zinc-300 font-semibold">{coverSearchError}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {coverResults.map((res, idx) => (
                    <button
                      key={`${res.url}-${idx}`}
                      type="button"
                      onClick={() => {
                        setPosterUrl(res.url);
                        if (!year && res.year) setYear(res.year);
                        setCoverModalOpen(false);
                        showToast(`Portada seleccionada (${res.source})`, "success");
                      }}
                      className="group text-left rounded-2xl overflow-hidden bg-black border border-white/10 accent-ring-hover transition-all cursor-pointer flex flex-col"
                    >
                      <div
                        className={cn(
                          "relative w-full bg-zinc-950 overflow-hidden",
                          res.aspect === "square" ? "aspect-square" : "aspect-[2/3]"
                        )}
                      >
                        <img
                          src={res.thumbnailUrl || res.url}
                          alt={res.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/80 border border-white/15 text-[10px] font-bold text-zinc-200">
                          {res.source}
                        </span>
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-zinc-300">
                          {res.aspect === "square" ? "Cuadrada" : "Vertical"}
                        </span>
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <p className="text-xs font-bold text-white line-clamp-1">
                          {res.title}
                        </p>
                        <p className="text-[10px] text-zinc-500 truncate">
                          {res.year || ""}
                          {res.subtitle ? ` · ${res.subtitle}` : ""}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Move to Trash Confirmation Modal */}
      {deletingItem && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0a0a0c] border border-white/14 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl accent-soft border flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">¿Mover a la papelera?</h3>
                <p className="text-zinc-400 text-xs">
                  Podrás restaurarlo desde la pestaña Papelera cuando quieras.
                </p>
              </div>
            </div>

            <div className="bg-black border border-white/10 p-3.5 rounded-2xl">
              <p className="text-sm font-bold text-white break-words">
                "{deletingItem.title}"
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-zinc-300 hover:text-white bg-white/8 hover:bg-white/14 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDelete}
                className="px-5 py-2.5 rounded-xl text-xs font-bold accent-btn flex items-center gap-2 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Moviendo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Mover a papelera</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI YouTube-Style Thumbnail Studio Modal */}
      {thumbStudioOpen && (
        <ThumbnailStudioModal
          isOpen={thumbStudioOpen}
          onClose={() => setThumbStudioOpen(false)}
          initialTitle={title}
          initialCategory={isCustomCategory ? customCategoryInput || "Otros" : category}
          initialType={type}
          initialYear={year}
          initialEyebrow={
            [
              (isCustomCategory ? customCategoryInput || "Otros" : category).toUpperCase(),
              year,
              animeDetails?.studio?.toUpperCase(),
              animeDetails?.score,
            ]
              .filter(Boolean)
              .join("  ·  ")
          }
          initialDescription={
            thumbStudioTarget.kind === "episode"
              ? episodes[thumbStudioTarget.index]?.description || description
              : description
          }
          initialEpisodeNumber={
            thumbStudioTarget.kind === "episode"
              ? episodes[thumbStudioTarget.index]?.number
              : undefined
          }
          initialEpisodeTitle={
            thumbStudioTarget.kind === "episode"
              ? episodes[thumbStudioTarget.index]?.title
              : undefined
          }
          initialDurationLabel={
            thumbStudioTarget.kind === "episode"
              ? episodes[thumbStudioTarget.index]?.durationLabel
              : undefined
          }
          initialImageUrl={
            thumbStudioTarget.kind === "episode"
              ? episodes[thumbStudioTarget.index]?.thumbnailUrl || backdropUrl || posterUrl
              : backdropUrl || posterUrl
          }
          onApplyToPoster={(dataUrl) => {
            setPosterUrl(dataUrl);
            showToast("Miniatura 16:9 aplicada como portada principal", "success");
          }}
          onApplyToBackdropUrl={(httpsUrl) => {
            setBackdropUrl(httpsUrl);
            if (!posterUrl.trim()) setPosterUrl(httpsUrl);
            showToast("Enlace panorámico 16:9 aplicado al fondo", "success");
          }}
          onApplyToEpisode={(
            epNumber: number,
            dataUrl: string,
            meta?: ThumbnailStudioApplyEpisodeMeta
          ) => {
            const targetIdx =
              thumbStudioTarget.kind === "episode" ? thumbStudioTarget.index : -1;
            setEpisodes((prev) =>
              prev.map((ep, idx) => {
                if (targetIdx >= 0 ? idx !== targetIdx : ep.number !== epNumber) return ep;
                const isGenericTitle =
                  !ep.title.trim() ||
                  /^episodio\s+\d+$/i.test(ep.title.trim()) ||
                  /^cap[ií]tulo\s+\d+$/i.test(ep.title.trim());
                return {
                  ...ep,
                  thumbnailUrl: dataUrl,
                  title: isGenericTitle && meta?.title ? meta.title : ep.title,
                  durationLabel: ep.durationLabel || meta?.durationLabel || ep.durationLabel,
                  description: ep.description || (meta?.description ? meta.description.slice(0, 400) : ep.description),
                };
              })
            );
            showToast(`Miniatura IA aplicada al Capítulo #${epNumber}`, "success");
          }}
        />
      )}
    </div>
  );
}
