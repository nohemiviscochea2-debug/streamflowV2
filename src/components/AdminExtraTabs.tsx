import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle,
  Download,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import {
  ADMIN_EMAILS,
  db,
  getFirestoreErrorMessage,
} from "@/src/lib/firebase";
import { buildSearchKeywords, normalizeSearchText } from "@/src/lib/catalogCache";
import {
  addDelegatedAdmin,
  banUserFromChat,
  checkImageReachable,
  classifyAndCheckMediaUrl,
  deleteTrashItemPermanently,
  emptyTrash,
  exportCatalogJson,
  parseAndValidateBackupJson,
  removeDelegatedAdmin,
  restoreTrashItem,
  subscribeToAllPublicProfiles,
  subscribeToAppAdmins,
  subscribeToChatBans,
  subscribeToTrash,
  unbanUserFromChat,
} from "@/src/lib/adminTools";
import { generateContentMetadata } from "@/src/lib/gemini";
import {
  AppAdminDoc,
  ChatBanDoc,
  ContentItem,
  PublicProfile,
  TrashContentItem,
} from "@/src/types";
import { cn } from "@/src/lib/utils";

interface ToastFn {
  (text: string, type: "success" | "error"): void;
}

// ---------------------------------------------------------------------------
// 1. Batch Missing Covers & Metadata Auto-Fill
// ---------------------------------------------------------------------------

interface BatchProposal {
  itemId: string;
  posterUrl?: string;
  description?: string;
  year?: string;
  category?: string;
  type?: "movie" | "series" | "music";
  tags?: string[];
  sourceLabel: string;
  applied?: boolean;
  error?: string;
}

export function MissingCoversTab({
  content,
  showToast,
  onEditItem,
}: {
  content: ContentItem[];
  showToast: ToastFn;
  onEditItem: (item: ContentItem) => void;
}) {
  const [filterMode, setFilterMode] = useState<"missing_poster" | "missing_desc" | "either">(
    "either"
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [proposals, setProposals] = useState<Record<string, BatchProposal>>({});
  const [isApplyingAll, setIsApplyingAll] = useState(false);

  const candidates = useMemo(() => {
    return content.filter((item) => {
      const noPoster = !item.posterUrl || !item.posterUrl.trim();
      const noDesc = !item.description || item.description.trim().length < 24;
      if (filterMode === "missing_poster") return noPoster;
      if (filterMode === "missing_desc") return noDesc;
      return noPoster || noDesc;
    });
  }, [content, filterMode]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    if (selectedIds.length === candidates.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidates.map((c) => c.id));
    }
  };

  const runBatchScan = async () => {
    const targets =
      selectedIds.length > 0
        ? candidates.filter((c) => selectedIds.includes(c.id))
        : candidates.slice(0, 15);
    if (targets.length === 0) {
      showToast("No hay títulos seleccionados para buscar.", "error");
      return;
    }

    setIsScanning(true);
    setScanProgress({ done: 0, total: targets.length });
    const nextProposals: Record<string, BatchProposal> = { ...proposals };

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      try {
        const meta = await generateContentMetadata(item.title);
        const bestCover = meta?.coverCandidates?.[0]?.url;
        nextProposals[item.id] = {
          itemId: item.id,
          posterUrl: !item.posterUrl?.trim() ? bestCover : undefined,
          description:
            !item.description || item.description.trim().length < 24
              ? meta?.description
              : undefined,
          year: !item.year?.trim() ? meta?.year : undefined,
          tags: (!item.tags || item.tags.length === 0) ? meta?.tags : undefined,
          sourceLabel:
            meta?.source === "gemini-grounded"
              ? "IA + Google"
              : meta?.source === "catalog-browser"
              ? "Catálogos web"
              : meta?.source === "gemini-helium"
              ? "Gemini IA"
              : "Sin datos nuevos",
          applied: false,
        };
      } catch {
        nextProposals[item.id] = {
          itemId: item.id,
          sourceLabel: "Error",
          error: "No se pudo consultar este título",
        };
      }
      setProposals({ ...nextProposals });
      setScanProgress({ done: i + 1, total: targets.length });
    }

    setIsScanning(false);
    showToast(`Búsqueda finalizada para ${targets.length} títulos.`, "success");
  };

  const applyProposal = async (item: ContentItem, prop: BatchProposal) => {
    const patch: Record<string, any> = { updatedAt: serverTimestamp() };
    if (prop.posterUrl) patch.posterUrl = prop.posterUrl;
    if (prop.description && prop.description.trim().length > 10) {
      patch.description = prop.description.trim().slice(0, 3000);
    }
    if (prop.year) patch.year = prop.year;
    if (prop.tags && prop.tags.length > 0) patch.tags = prop.tags.slice(0, 20);
    if (Object.keys(patch).length <= 1) {
      showToast("No hay campos nuevos para aplicar en este título.", "error");
      return;
    }

    try {
      await updateDoc(doc(db, "content", item.id), patch);
      setProposals((prev) => ({
        ...prev,
        [item.id]: { ...prop, applied: true },
      }));
      showToast(`Ficha actualizada: "${item.title}"`, "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const applyAllProposals = async () => {
    const pending = candidates.filter((item) => {
      const p = proposals[item.id];
      return p && !p.applied && (p.posterUrl || (p.description && p.description.length > 10));
    });
    if (pending.length === 0) return;

    setIsApplyingAll(true);
    let updated = 0;
    for (const item of pending) {
      const p = proposals[item.id];
      if (!p) continue;
      const patch: Record<string, any> = { updatedAt: serverTimestamp() };
      if (p.posterUrl) patch.posterUrl = p.posterUrl;
      if (p.description && p.description.length > 10) {
        patch.description = p.description.trim().slice(0, 3000);
      }
      if (p.year) patch.year = p.year;
      if (p.tags && p.tags.length > 0) patch.tags = p.tags.slice(0, 20);
      try {
        await updateDoc(doc(db, "content", item.id), patch);
        updated++;
        setProposals((prev) => ({ ...prev, [item.id]: { ...p, applied: true } }));
      } catch {
        // continue with remaining
      }
    }
    setIsApplyingAll(false);
    showToast(`${updated} fichas actualizadas con portada y sinopsis.`, "success");
  };

  const readyToApplyCount = candidates.filter((item) => {
    const p = proposals[item.id];
    return p && !p.applied && (p.posterUrl || (p.description && p.description.length > 10));
  }).length;

  return (
    <div className="space-y-6">
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 accent-text" />
              Relleno masivo de portadas y fichas
            </h2>
            <p className="text-xs text-zinc-400">
              Detecta títulos sin portada o sin sinopsis, busca datos reales en catálogos + IA y aplícalos en bloque.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isScanning || candidates.length === 0}
              onClick={() => void runBatchScan()}
              className="accent-btn px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              <RefreshCw className={cn("w-4 h-4", isScanning && "animate-spin")} />
              <span>
                {isScanning
                  ? `Buscando ${scanProgress.done}/${scanProgress.total}...`
                  : selectedIds.length > 0
                  ? `Buscar (${selectedIds.length})`
                  : "Buscar lotes"}
              </span>
            </button>

            {readyToApplyCount > 0 && (
              <button
                type="button"
                disabled={isApplyingAll}
                onClick={() => void applyAllProposals()}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isApplyingAll ? "Aplicando..." : `Aplicar todas (${readyToApplyCount})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {isScanning && scanProgress.total > 0 && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full accent-bg transition-all duration-300"
                style={{
                  width: `${Math.round((scanProgress.done / scanProgress.total) * 100)}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-zinc-400">
              Consultando Wikipedia ES, TVMaze, Jikan, iTunes y servidor IA...
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 bg-black border border-white/10 rounded-xl p-1">
            {(
              [
                ["either", "Sin portada o ficha"],
                ["missing_poster", "Solo sin portada"],
                ["missing_desc", "Solo sin sinopsis"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterMode(id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  filterMode === id ? "accent-btn" : "text-zinc-400 hover:text-white"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {candidates.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
            >
              {selectedIds.length === candidates.length ? "Quitar selección" : "Seleccionar todos"} (
              {candidates.length})
            </button>
          )}
        </div>
      </div>

      {candidates.length === 0 ? (
        <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-12 text-center space-y-2">
          <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">Todo tu catálogo tiene portada y sinopsis</p>
          <p className="text-xs text-zinc-400">No hay fichas pendientes con el filtro seleccionado.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {candidates.map((item) => {
            const prop = proposals[item.id];
            const selected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={cn(
                  "bg-[#0a0a0c] border rounded-2xl p-4 flex flex-col gap-3 transition-all",
                  selected ? "accent-border" : "border-white/10"
                )}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleId(item.id)}
                    className="mt-1 accent-red-500 cursor-pointer"
                  />
                  <div className="w-14 h-20 rounded-xl bg-black border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {prop?.posterUrl || item.posterUrl ? (
                      <img
                        src={prop?.posterUrl || item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-zinc-600" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-sm font-black text-white truncate">{item.title}</p>
                    <p className="text-[11px] text-zinc-400">
                      {item.category} · {item.type === "music" ? "Música" : item.type === "series" ? "Serie" : "Película"}
                      {!item.posterUrl ? " · Sin portada" : ""}
                      {!item.description || item.description.length < 24 ? " · Sin sinopsis" : ""}
                    </p>
                    {prop && (
                      <span
                        className={cn(
                          "inline-block text-[10px] font-bold px-2 py-0.5 rounded-md border",
                          prop.applied
                            ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                            : "accent-soft"
                        )}
                      >
                        {prop.applied ? "Aplicado" : prop.sourceLabel}
                      </span>
                    )}
                    {prop?.description && !prop.applied && (
                      <p className="text-[11px] text-zinc-300 line-clamp-2 pt-0.5">
                        {prop.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/6">
                  <button
                    type="button"
                    onClick={() => onEditItem(item)}
                    className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                  {prop && !prop.applied && (prop.posterUrl || prop.description) && (
                    <button
                      type="button"
                      onClick={() => void applyProposal(item, prop)}
                      className="px-3 py-1.5 rounded-lg accent-btn text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      <span>Aplicar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Recoverable Trash + JSON Catalog Backup
// ---------------------------------------------------------------------------

export function TrashBackupTab({
  content,
  showToast,
}: {
  content: ContentItem[];
  showToast: ToastFn;
}) {
  const [trash, setTrash] = useState<TrashContentItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isEmptying, setIsEmptying] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsub = subscribeToTrash(setTrash);
    return () => unsub();
  }, []);

  const handleRestore = async (item: TrashContentItem) => {
    setBusyId(item.id);
    try {
      await restoreTrashItem(item);
      showToast(`"${item.title}" restaurado al catálogo.`, "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteForever = async (item: TrashContentItem) => {
    setBusyId(item.id);
    try {
      await deleteTrashItemPermanently(item.id);
      showToast(`"${item.title}" eliminado definitivamente.`, "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (trash.length === 0) return;
    setIsEmptying(true);
    try {
      await emptyTrash(trash);
      showToast("Papelera vaciada.", "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setIsEmptying(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const text = await file.text();
      const { items, skippedInvalid } = parseAndValidateBackupJson(text);
      const existingKeys = new Set(
        content.map((c) => `${normalizeSearchText(c.title)}_${c.type}`)
      );

      let added = 0;
      let skippedDup = 0;
      for (const row of items) {
        const key = `${normalizeSearchText(row.title)}_${row.type}`;
        if (existingKeys.has(key)) {
          skippedDup++;
          continue;
        }
        existingKeys.add(key);
        await addDoc(collection(db, "content"), {
          ...row,
          searchKeywords: buildSearchKeywords({
            title: row.title,
            category: row.category,
            artist: row.artist,
            album: row.album,
            year: row.year,
            tags: row.tags,
          }),
          addedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added++;
      }

      showToast(
        `Respaldo importado: ${added} nuevos (${skippedDup} duplicados omitidos${
          skippedInvalid ? `, ${skippedInvalid} inválidos` : ""
        }).`,
        "success"
      );
    } catch (err: any) {
      showToast(err?.message || "No se pudo leer el archivo JSON.", "error");
    } finally {
      setIsImporting(false);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-6">
      {/* Backup Card */}
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white">Respaldo JSON del catálogo</h2>
          <p className="text-xs text-zinc-400">
            Exporta tus {content.length} títulos en JSON o importa un respaldo omitiendo duplicados automáticamente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              exportCatalogJson(content);
              showToast(`Respaldo descargado (${content.length} títulos).`, "success");
            }}
            className="accent-btn px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar JSON</span>
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={isImporting}
            onClick={() => importInputRef.current?.click()}
            className="bg-white/8 hover:bg-white/15 border border-white/12 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Upload className={cn("w-4 h-4", isImporting && "animate-spin")} />
            <span>{isImporting ? "Importando..." : "Importar JSON"}</span>
          </button>
        </div>
      </div>

      {/* Trash List */}
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 accent-text" />
              Papelera recuperable ({trash.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Los títulos que borras del catálogo se guardan aquí antes de eliminarse para siempre.
            </p>
          </div>
          {trash.length > 0 && (
            <button
              type="button"
              disabled={isEmptying}
              onClick={() => void handleEmptyTrash()}
              className="px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600 border border-red-500/35 text-red-200 hover:text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isEmptying ? "Vaciando..." : "Vaciar papelera"}
            </button>
          )}
        </div>

        {trash.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">
            La papelera está vacía.
          </div>
        ) : (
          <div className="space-y-2.5">
            {trash.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-black border border-white/10 rounded-2xl p-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-14 rounded-lg bg-zinc-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {item.posterUrl ? (
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-zinc-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{item.title}</p>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {item.category} · {item.type} · por {item.deletedBy || "admin"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleRestore(item)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/35 text-emerald-200 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDeleteForever(item)}
                    className="px-3 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600 border border-red-500/35 text-red-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Borrar definitivo</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Users, Delegated Admins, and Chat Bans
// ---------------------------------------------------------------------------

export function UsersRolesTab({
  isSuperAdmin,
  showToast,
}: {
  isSuperAdmin: boolean;
  showToast: ToastFn;
}) {
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [admins, setAdmins] = useState<AppAdminDoc[]>([]);
  const [bans, setBans] = useState<ChatBanDoc[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [banReasonMap, setBanReasonMap] = useState<Record<string, string>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    const unsubProfiles = subscribeToAllPublicProfiles(setProfiles);
    const unsubBans = subscribeToChatBans(setBans);
    const unsubAdmins = isSuperAdmin ? subscribeToAppAdmins(setAdmins) : () => {};
    return () => {
      unsubProfiles();
      unsubBans();
      unsubAdmins();
    };
  }, [isSuperAdmin]);

  const banMap = useMemo(() => {
    const m = new Map<string, ChatBanDoc>();
    bans.forEach((b) => m.set(b.uid, b));
    return m;
  }, [bans]);

  const filteredProfiles = useMemo(() => {
    const q = normalizeSearchText(userQuery);
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        normalizeSearchText(p.displayName).includes(q) ||
        (p.friendCode || "").toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q)
    );
  }, [profiles, userQuery]);

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminEmail.trim()) return;
    setAddingAdmin(true);
    try {
      await addDelegatedAdmin(newAdminEmail);
      setNewAdminEmail("");
      showToast("Administrador delegado agregado.", "success");
    } catch (err: any) {
      showToast(err?.message || getFirestoreErrorMessage(err), "error");
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (admin: AppAdminDoc) => {
    try {
      await removeDelegatedAdmin(admin.id);
      showToast(`Acceso admin revocado para ${admin.email}.`, "success");
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    }
  };

  const handleToggleBan = async (profile: PublicProfile) => {
    setBusyUid(profile.uid);
    try {
      if (banMap.has(profile.uid)) {
        await unbanUserFromChat(profile.uid);
        showToast(`${profile.displayName} puede volver a usar el chat.`, "success");
      } else {
        await banUserFromChat(
          profile.uid,
          profile.displayName,
          banReasonMap[profile.uid] || "Restringido por moderación"
        );
        showToast(`${profile.displayName} fue bloqueado en el chat.`, "success");
      }
    } catch (err) {
      showToast(getFirestoreErrorMessage(err), "error");
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Delegated Admins Section (Super-Admins manage; others read info) */}
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 accent-text" />
            Administradores autorizados
          </h2>
          <p className="text-xs text-zinc-400">
            Los dos super-administradores principales son permanentes y son los únicos que pueden autorizar o revocar admins delegados.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ADMIN_EMAILS.map((email) => (
            <div
              key={email}
              className="flex items-center justify-between bg-black border border-white/12 rounded-xl px-3.5 py-2.5"
            >
              <span className="text-xs font-mono text-white truncate">{email}</span>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md accent-soft shrink-0 ml-2">
                Super
              </span>
            </div>
          ))}
        </div>

        {isSuperAdmin ? (
          <>
            <form onSubmit={handleAddAdmin} className="flex flex-col sm:flex-row gap-2 pt-2">
              <input
                type="email"
                placeholder="correo-nuevo-admin@gmail.com"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                className="flex-1 bg-black border border-white/12 focus:border-white/40 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
                required
              />
              <button
                type="submit"
                disabled={addingAdmin}
                className="accent-btn px-4 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" />
                <span>{addingAdmin ? "Agregando..." : "Autorizar admin"}</span>
              </button>
            </form>

            {admins.length > 0 && (
              <div className="space-y-2 pt-1">
                {admins.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 bg-black border border-white/10 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-zinc-100 truncate">{a.email}</p>
                      <p className="text-[10px] text-zinc-500">Delegado por {a.addedBy}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAdmin(a)}
                      className="px-2.5 py-1.5 rounded-lg bg-red-600/15 hover:bg-red-600 text-red-300 hover:text-white text-[11px] font-bold cursor-pointer"
                    >
                      Revocar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="p-3 rounded-xl bg-black border border-white/10 text-xs text-zinc-400 flex items-center gap-2">
            <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
            <span>Estás conectado como administrador delegado. Solo los super-administradores pueden modificar esta lista.</span>
          </div>
        )}
      </div>

      {/* Users & Chat Bans */}
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Users className="w-4 h-4 accent-text" />
              Usuarios registrados y moderación de chat ({profiles.length})
            </h3>
            <p className="text-xs text-zinc-400">
              {bans.length} {bans.length === 1 ? "usuario baneado" : "usuarios baneados"} actualmente en el chat.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar nombre o código..."
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              className="w-full bg-black border border-white/12 rounded-xl pl-8 pr-3 py-2 text-xs text-white outline-none focus:border-white/40"
            />
          </div>
        </div>

        {filteredProfiles.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">
            No se encontraron perfiles públicos.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto custom-scrollbar pr-1">
            {filteredProfiles.map((p) => {
              const ban = banMap.get(p.uid);
              return (
                <div
                  key={p.uid}
                  className={cn(
                    "bg-black border rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3",
                    ban ? "border-red-500/40" : "border-white/10"
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {p.photoURL ? (
                      <img
                        src={p.photoURL}
                        alt={p.displayName}
                        className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-zinc-900 border border-white/15 flex items-center justify-center text-xs font-black text-zinc-300 shrink-0">
                        {(p.displayName || "U").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate flex items-center gap-2">
                        <span>{p.displayName}</span>
                        {ban && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-red-600/20 border border-red-500/40 text-red-300">
                            Baneado
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono text-zinc-400 truncate">
                        {p.friendCode}
                        {ban?.reason ? ` · ${ban.reason}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!ban && (
                      <input
                        type="text"
                        placeholder="Motivo (opcional)"
                        value={banReasonMap[p.uid] || ""}
                        onChange={(e) =>
                          setBanReasonMap((prev) => ({ ...prev, [p.uid]: e.target.value }))
                        }
                        className="bg-[#0d0d10] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-white outline-none w-40"
                      />
                    )}
                    <button
                      type="button"
                      disabled={busyUid === p.uid}
                      onClick={() => void handleToggleBan(p)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50",
                        ban
                          ? "bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/35 text-emerald-200 hover:text-white"
                          : "bg-red-600/15 hover:bg-red-600 border border-red-500/35 text-red-300 hover:text-white"
                      )}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{ban ? "Desbanear chat" : "Banear chat"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Broken Link Checker (Posters + Video / Audio / Episode Servers)
// ---------------------------------------------------------------------------

interface CheckedLinkRow {
  item: ContentItem;
  kind: "Portada" | "Video" | "Audio" | "Episodio";
  label: string;
  url: string;
  status: "ok" | "broken" | "embed" | "warning";
  detail: string;
}

export function LinkCheckerTab({
  content,
  showToast,
  onEditItem,
}: {
  content: ContentItem[];
  showToast: ToastFn;
  onEditItem: (item: ContentItem) => void;
}) {
  const [results, setResults] = useState<CheckedLinkRow[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [statusFilter, setStatusFilter] = useState<"all" | "broken" | "warning" | "embed" | "ok">(
    "all"
  );

  const runScan = async () => {
    const tasks: {
      item: ContentItem;
      kind: CheckedLinkRow["kind"];
      label: string;
      url: string;
      mediaType: "image" | "video" | "audio";
    }[] = [];

    for (const item of content) {
      if (item.type !== "music" || item.posterUrl?.trim()) {
        tasks.push({
          item,
          kind: "Portada",
          label: "Portada principal",
          url: item.posterUrl || "",
          mediaType: "image",
        });
      }

      if (item.type === "series") {
        (item.episodes || []).slice(0, 20).forEach((ep) => {
          (ep.servers || []).forEach((s) => {
            tasks.push({
              item,
              kind: "Episodio",
              label: `Ep ${ep.number} · ${s.name || "Srv"}`,
              url: s.url || "",
              mediaType: "video",
            });
          });
        });
      } else {
        (item.servers || []).forEach((s) => {
          tasks.push({
            item,
            kind: item.type === "music" ? "Audio" : "Video",
            label: s.name || "Servidor",
            url: s.url || "",
            mediaType: item.type === "music" ? "audio" : "video",
          });
        });
      }
    }

    if (tasks.length === 0) {
      showToast("No hay enlaces para verificar en el catálogo.", "error");
      return;
    }

    setIsChecking(true);
    setResults([]);
    setProgress({ done: 0, total: tasks.length });

    const out: CheckedLinkRow[] = [];
    const concurrency = 4;
    let cursor = 0;

    const worker = async () => {
      while (cursor < tasks.length) {
        const idx = cursor++;
        const t = tasks[idx];
        const res =
          t.mediaType === "image"
            ? await checkImageReachable(t.url)
            : await classifyAndCheckMediaUrl(t.url, t.mediaType);
        out.push({
          item: t.item,
          kind: t.kind,
          label: t.label,
          url: t.url,
          status: res.status,
          detail: res.detail,
        });
        setProgress({ done: out.length, total: tasks.length });
        if (out.length % 4 === 0 || out.length === tasks.length) {
          setResults([...out]);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker()));
    setIsChecking(false);
    const brokenCount = out.filter((r) => r.status === "broken").length;
    showToast(
      `Verificación completada: ${out.length} enlaces revisados (${brokenCount} rotos).`,
      brokenCount > 0 ? "error" : "success"
    );
  };

  const counts = useMemo(
    () => ({
      all: results.length,
      broken: results.filter((r) => r.status === "broken").length,
      warning: results.filter((r) => r.status === "warning").length,
      embed: results.filter((r) => r.status === "embed").length,
      ok: results.filter((r) => r.status === "ok").length,
    }),
    [results]
  );

  const visible = useMemo(() => {
    if (statusFilter === "all") return results;
    return results.filter((r) => r.status === statusFilter);
  }, [results, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Link2 className="w-5 h-5 accent-text" />
              Verificador de enlaces rotos
            </h2>
            <p className="text-xs text-zinc-400">
              Revisa portadas directamente en el navegador y valida enlaces de video/audio. Los reproductores externos (Embed) se etiquetan por separado para evitar falsos positivos.
            </p>
          </div>
          <button
            type="button"
            disabled={isChecking}
            onClick={() => void runScan()}
            className="accent-btn px-5 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={cn("w-4 h-4", isChecking && "animate-spin")} />
            <span>
              {isChecking
                ? `Revisando ${progress.done}/${progress.total}...`
                : "Escanear catálogo"}
            </span>
          </button>
        </div>

        {isChecking && progress.total > 0 && (
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full accent-bg transition-all duration-200"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
        )}

        {results.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", `Todos (${counts.all})`],
                ["broken", `Rotos (${counts.broken})`],
                ["warning", `Avisos (${counts.warning})`],
                ["embed", `Embed (${counts.embed})`],
                ["ok", `OK (${counts.ok})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer",
                  statusFilter === id
                    ? "accent-btn border-transparent"
                    : "bg-black border-white/10 text-zinc-300 hover:text-white"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {results.length === 0 ? (
        <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl p-12 text-center space-y-2">
          <AlertTriangle className="w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-sm font-bold text-white">Pulsa "Escanear catálogo" para iniciar</p>
          <p className="text-xs text-zinc-400">
            Detecta portadas caídas, URLs mal formadas y enlaces directos inaccesibles.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[560px] overflow-y-auto custom-scrollbar pr-1">
          {visible.slice(0, 200).map((row, idx) => (
            <div
              key={`${row.item.id}-${row.label}-${idx}`}
              className="bg-[#0a0a0c] border border-white/10 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "text-[10px] font-black uppercase px-2 py-0.5 rounded-md border",
                      row.status === "broken"
                        ? "bg-red-600/20 border-red-500/40 text-red-300"
                        : row.status === "warning"
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                        : row.status === "embed"
                        ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
                        : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                    )}
                  >
                    {row.status === "broken"
                      ? "Roto"
                      : row.status === "warning"
                      ? "Aviso"
                      : row.status === "embed"
                      ? "Embed"
                      : "OK"}
                  </span>
                  <span className="text-xs font-black text-white truncate">{row.item.title}</span>
                  <span className="text-[11px] text-zinc-500">
                    {row.kind} · {row.label}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  {row.detail} {row.url ? `— ${row.url}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {row.url && row.url.startsWith("http") && (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-lg bg-white/8 hover:bg-white/15 text-zinc-300 hover:text-white"
                    title="Abrir enlace"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onEditItem(row.item)}
                  className="px-3 py-1.5 rounded-lg accent-btn text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
