import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { User, updateProfile } from "firebase/auth";
import { auth, isAdminEmail, db } from "@/src/lib/firebase";
import { invalidateUserProfileCache } from "@/src/lib/userProfileSync";
import { syncMyPublicProfile } from "@/src/lib/social";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { X, Upload, User as UserIcon, Check, Camera, RefreshCw, ShieldCheck } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface ProfileEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onProfileUpdated?: (updated: { displayName: string; photoURL: string }) => void;
}

export default function ProfileEditModal({
  isOpen,
  onClose,
  currentUser,
  onProfileUpdated,
}: ProfileEditModalProps) {
  const [displayName, setDisplayName] = useState(currentUser.displayName || "");
  const [photoURL, setPhotoURL] = useState(currentUser.photoURL || "");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const cached = localStorage.getItem(`auracine_profile_${currentUser.uid}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.displayName) setDisplayName(parsed.displayName);
          if (parsed.photoURL) setPhotoURL(parsed.photoURL);
        } else {
          setDisplayName(currentUser.displayName || "Usuario");
          setPhotoURL(currentUser.photoURL || "");
        }
      } catch {
        setDisplayName(currentUser.displayName || "Usuario");
        setPhotoURL(currentUser.photoURL || "");
      }
    }
  }, [isOpen, currentUser]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorMessage("Selecciona un archivo de imagen válido (PNG, JPG, WebP).");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage("La imagen es muy pesada. Selecciona una imagen menor a 5MB.");
      return;
    }

    setErrorMessage(null);
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const maxDim = 256;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setPhotoURL(canvas.toDataURL("image/jpeg", 0.8));
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMessage("El nombre de usuario no puede estar vacío.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      if (auth.currentUser) {
        const isHttpUrl = Boolean(
          photoURL &&
            (photoURL.startsWith("http://") || photoURL.startsWith("https://")) &&
            photoURL.length < 2000
        );

        await updateProfile(auth.currentUser, {
          displayName: displayName.trim(),
          photoURL: isHttpUrl
            ? photoURL
            : currentUser.photoURL?.startsWith("http")
            ? currentUser.photoURL
            : null,
        });

        try {
          await setDoc(
            doc(db, "users", currentUser.uid),
            {
              displayName: displayName.trim().slice(0, 60),
              photoURL: photoURL || "",
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          invalidateUserProfileCache(currentUser.uid);
          await syncMyPublicProfile({
            displayName: displayName.trim().slice(0, 60),
            photoURL: photoURL || "",
          }).catch(() => {});
        } catch (fsErr) {
          console.warn("Could not save profile to Firestore, relying on local storage:", fsErr);
        }

        localStorage.setItem(
          `auracine_profile_${currentUser.uid}`,
          JSON.stringify({
            displayName: displayName.trim(),
            photoURL: photoURL || "",
            updatedAt: Date.now(),
          })
        );

        window.dispatchEvent(
          new CustomEvent("auracine_profile_updated", {
            detail: {
              displayName: displayName.trim(),
              photoURL: photoURL || "",
            },
          })
        );

        setSuccessMessage("¡Perfil actualizado con éxito!");
        if (onProfileUpdated) {
          onProfileUpdated({
            displayName: displayName.trim(),
            photoURL: photoURL || "",
          });
        }

        setTimeout(() => onClose(), 450);
      }
    } catch (err) {
      console.error("Error updating profile:", err);
      setErrorMessage("Ocurrió un error al guardar los cambios en tu perfil.");
    } finally {
      setIsSaving(false);
    }
  };

  const isAdmin = isAdminEmail(currentUser.email);

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 15 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 15 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0a0a0c] border border-white/15 rounded-3xl shadow-2xl overflow-hidden p-6 relative my-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-white">
                  <UserIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Editar Perfil</h3>
                  <p className="text-xs text-zinc-400">
                    Personaliza tu foto y nombre visible
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-full bg-white/6 hover:bg-white/14 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Cerrar ventana"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5 pt-5">
              <div className="flex flex-col items-center justify-center gap-3">
                <div className="relative group">
                  <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-white/50 shadow-xl shadow-black/70 bg-[#141418] flex items-center justify-center">
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt="Avatar"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-tr from-zinc-700 to-zinc-300 flex items-center justify-center text-black text-2xl font-black">
                        {displayName?.charAt(0)?.toUpperCase() || "U"}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-white hover:bg-zinc-200 text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95 cursor-pointer border border-black/40"
                    title="Cambiar foto de perfil"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileChange}
                  className="hidden"
                />

                <div className="text-center space-y-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-bold text-zinc-200 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Cambiar imagen desde tu dispositivo</span>
                  </button>
                  <p className="text-[11px] text-zinc-500">
                    Formatos JPG, PNG o WebP (máx. 5MB)
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Nombre de Usuario
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={40}
                  placeholder="Tu nombre o alias"
                  className="w-full bg-black border border-white/15 focus:border-white/50 text-white text-sm rounded-xl px-4 py-3 outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Correo Electrónico (Privado)
                  </label>
                  {isAdmin && (
                    <span className="text-[10px] text-zinc-200 font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> Administrador
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={currentUser.email || "Sin correo asociado"}
                  disabled
                  className="w-full bg-black/50 border border-white/8 text-zinc-400 text-sm rounded-xl px-4 py-2.5 outline-none cursor-not-allowed select-none"
                />
              </div>

              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-red-400 text-xs font-medium">
                  {errorMessage}
                </div>
              )}

              {successMessage && (
                <div className="p-3 rounded-xl bg-white/10 border border-white/25 text-white text-xs font-medium flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>{successMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="bg-white hover:bg-zinc-200 text-black font-bold text-xs px-6 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Guardando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Guardar Cambios</span>
                    </>
                  )}
                </button>
              </div>

              <div className="pt-3 border-t border-white/10 text-center text-[10px] text-zinc-500">
                <p>Tus cambios también se actualizan en Chat y Amigos de StreamFlow · AuraCine.</p>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
