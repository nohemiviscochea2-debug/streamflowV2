import React, { useState, useEffect } from "react";
import { User } from "firebase/auth";
import { User as UserIcon } from "lucide-react";
import { cn } from "@/src/lib/utils";

interface UserProfileMenuProps {
  user?: User | null;
  onOpenAccount: () => void;
}

export default function UserProfileMenu({
  user,
  onOpenAccount,
}: UserProfileMenuProps) {
  const [displayName, setDisplayName] = useState(user?.displayName || "Cuenta");
  const [photoURL, setPhotoURL] = useState(user?.photoURL || "");

  useEffect(() => {
    if (!user) {
      setDisplayName("Cuenta");
      setPhotoURL("");
      return;
    }

    const loadProfile = () => {
      try {
        const cached = localStorage.getItem(`auracine_profile_${user.uid}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          setDisplayName(parsed.displayName || user.displayName || "Usuario");
          setPhotoURL(parsed.photoURL || user.photoURL || "");
        } else {
          setDisplayName(user.displayName || "Usuario");
          setPhotoURL(user.photoURL || "");
        }
      } catch {
        setDisplayName(user.displayName || "Usuario");
        setPhotoURL(user.photoURL || "");
      }
    };

    loadProfile();

    const handleCustomUpdate = (e: Event) => {
      const custom = e as CustomEvent<{ displayName: string; photoURL: string }>;
      if (custom.detail) {
        if (typeof custom.detail.displayName === "string" && custom.detail.displayName) {
          setDisplayName(custom.detail.displayName);
        }
        if (typeof custom.detail.photoURL === "string") {
          setPhotoURL(custom.detail.photoURL);
        }
      } else {
        loadProfile();
      }
    };

    window.addEventListener("auracine_profile_updated", handleCustomUpdate);
    return () => window.removeEventListener("auracine_profile_updated", handleCustomUpdate);
  }, [user]);

  return (
    <button
      type="button"
      onClick={onOpenAccount}
      aria-label="Abrir Cuenta y Perfil"
      title="Cuenta y Perfil"
      className={cn(
        "flex items-center gap-2 py-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer border shrink-0",
        "bg-[#140b27] hover:bg-[#1e103c] text-white border-purple-500/30 hover:border-purple-400/60"
      )}
    >
      {user ? (
        photoURL ? (
          <img
            src={photoURL}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-full object-cover border border-purple-400/60 shrink-0"
          />
        ) : (
          <div className="w-6 h-6 rounded-full bg-purple-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )
      ) : (
        <div className="w-6 h-6 rounded-full bg-purple-600/25 border border-purple-500/40 text-purple-300 flex items-center justify-center shrink-0">
          <UserIcon className="w-3.5 h-3.5" />
        </div>
      )}
      <span className="hidden sm:inline max-w-[100px] truncate">Cuenta</span>
    </button>
  );
}
