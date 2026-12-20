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
        "bg-[#0d0d10] hover:bg-white/10 text-white border-white/15 hover:border-white/35"
      )}
    >
      {user ? (
        photoURL ? (
          <img
            src={photoURL}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-full object-cover border border-white/30 shrink-0"
          />
        ) : (
          <div className="w-6 h-6 rounded-full bg-white text-black text-[11px] font-black flex items-center justify-center shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )
      ) : (
        <div className="w-6 h-6 rounded-full bg-white/10 border border-white/20 text-zinc-200 flex items-center justify-center shrink-0">
          <UserIcon className="w-3.5 h-3.5" />
        </div>
      )}
      <span className="hidden sm:inline max-w-[100px] truncate">Cuenta</span>
    </button>
  );
}
