import React, { useState, useEffect } from "react";
import { User } from "firebase/auth";
import { Settings } from "lucide-react";
import { cn } from "@/src/lib/utils";

interface UserProfileMenuProps {
  user?: User | null;
  onOpenAccount: () => void;
}

export default function UserProfileMenu({
  user,
  onOpenAccount,
}: UserProfileMenuProps) {
  const [displayName, setDisplayName] = useState(user?.displayName || "Ajustes");
  const [photoURL, setPhotoURL] = useState(user?.photoURL || "");

  useEffect(() => {
    if (!user) {
      setDisplayName("Ajustes");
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
      aria-label="Abrir Cuentas y Configuración"
      title="Cuentas y Configuración"
      className={cn(
        "flex items-center gap-2 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer border shrink-0",
        "bg-[#0d0d10] hover:bg-white/10 text-white border-white/15 hover:border-white/35"
      )}
    >
      {user && photoURL ? (
        <img
          src={photoURL}
          alt={displayName}
          referrerPolicy="no-referrer"
          className="w-5 h-5 rounded-full object-cover border border-white/30 shrink-0"
        />
      ) : (
        <Settings className="w-4 h-4 text-zinc-200 shrink-0" />
      )}
      <span className="hidden sm:inline whitespace-nowrap">Ajustes</span>
    </button>
  );
}

