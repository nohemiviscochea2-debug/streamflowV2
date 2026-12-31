import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  User,
  updateProfile,
  updatePassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  linkWithCredential,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import {
  doc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp,
} from "firebase/firestore";
import { invalidateUserProfileCache } from "@/src/lib/userProfileSync";
import { syncMyPublicProfile } from "@/src/lib/social";
import { useNetworkQuality } from "@/src/hooks/useNetworkQuality";
import {
  auth,
  db,
  googleProvider,
  isAdminEmail,
  checkIsCurrentUserAdmin,
  formatUserPublicId,
  getAuthErrorMessage,
  handleFirestoreError,
  OperationType,
} from "@/src/lib/firebase";
import { useAccentTheme } from "@/src/lib/theme";
import { useCustomCursorPref } from "@/src/lib/cursorPref";
import {
  signInOrLinkWithGoogleSmart,
  signInWithEmailSmart,
  registerWithEmailSmart,
  exchangeApkBridgeCode,
  applyGoogleTokensToSession,
} from "@/src/lib/nativeAuth";
import {
  AdultAccessState,
  readAdultAccessState,
  subscribeToAdultAccess,
  lockAdultMode,
  changeAdultPin,
  isAdultContentItem,
  toggleAdultBlurCovers,
} from "@/src/lib/adultAccess";
import { isNativePlatform, isTauriDesktop } from "@/src/lib/apiConfig";
import { SUPPORTED_LANGUAGES, useAppLanguage } from "@/src/lib/i18n";
import { ContentItem, NotificationPrefs, SUPPORTED_COUNTRIES } from "@/src/types";
import { parseImageUrl, cn } from "@/src/lib/utils";
import ProfileAvatarBadge from "./ProfileAvatarBadge";
import { PWAInstallButton } from "./PWAInstallButton";
import type { HubTabId } from "./StreamFlow2HubModal";
import { toggleMyList, clearMyList } from "@/src/lib/myList";
import * as notificationsLib from "@/src/lib/notifications";
import {
  AppNotification,
  BrowserPermissionState,
  getBrowserNotificationPermission,
  getNotificationsEnabled,
  setNotificationsEnabled,
  getNotificationPrefs,
  setNotificationPrefs,
  getReadNotificationIds,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from "@/src/lib/notifications";
import { LegalTab } from "./LegalModal";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  User as UserIcon,
  Heart,
  Bell,
  Lock,
  Shield,
  ShieldAlert,
  KeyRound,
  Trash2,
  Copy,
  Check,
  Camera,
  LogOut,
  LogIn,
  Settings,
  Play,
  Music,
  Eye,
  EyeOff,
  AlertTriangle,
  RefreshCw,
  Mail,
  Hash,
  FileText,
  Search,
  BellRing,
  CheckCheck,
  Link2,
  Zap,
  MessageCircle,
  Megaphone,
  Smartphone,
  Palette,
  MousePointer2,
  Globe,
  Languages,
  LayoutGrid,
  History,
  Tv2,
  Download,
  Keyboard,
  Monitor,
  ExternalLink,
} from "lucide-react";
import cinemaDefaultPoster from "@/src/assets/images/cinema_default_poster_1795705631182.jpg";
import musicVinylCover from "@/src/assets/images/music_vinyl_cover_1795705629701.jpg";

export type AccountSection =
  | "overview"
  | "favorites"
  | "notifications"
  | "security"
  | "privacy";

interface AccountModalProps {
  isOpen: boolean;
  initialSection?: AccountSection;
  onClose: () => void;
  user: User | null | undefined;
  content: ContentItem[];
  favoriteIds: string[];
  notifications: AppNotification[];
  onOpenContent: (item: ContentItem) => void;
  onOpenLegal: (tab: LegalTab) => void;
  onRequestAdultUnlock?: () => void;
  selectedCountryFilter?: string;
  onChangeCountryFilter?: (code: string) => void;
  onOpenHub?: (tab?: HubTabId) => void;
  onOpenShortcuts?: () => void;
  activeProfileName?: string;
  activeProfileAvatar?: string;
}

export default function AccountModal({
  isOpen,
  initialSection = "overview",
  onClose,
  user,
  content,
  favoriteIds,
  notifications,
  onOpenContent,
  onOpenLegal,
  onRequestAdultUnlock,
  selectedCountryFilter = "ALL",
  onChangeCountryFilter,
  onOpenHub,
  onOpenShortcuts,
  activeProfileName = "Principal",
  activeProfileAvatar = "",
}: AccountModalProps) {
  const navigate = useNavigate();
  const { dataSaver, toggleDataSaver } = useNetworkQuality();
  const { language, setLanguage } = useAppLanguage();
  const [activeSection, setActiveSection] = useState<AccountSection>(initialSection);

  // Profile state
  const [displayName, setDisplayName] = useState(user?.displayName || "Usuario");
  const [photoURL, setPhotoURL] = useState(user?.photoURL || "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedIdType, setCopiedIdType] = useState<"short" | "uid" | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auth Sign-In / APK Google Link / Email Auth state
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPwd, setAuthPwd] = useState("");
  const [authName, setAuthName] = useState("");
  const [showApkCodeBox, setShowApkCodeBox] = useState(false);
  const [apkAuthCode, setApkAuthCode] = useState("");
  const [lastBridgeUrl, setLastBridgeUrl] = useState("");
  const [bridgeLinkCopied, setBridgeLinkCopied] = useState(false);
  const [googleLinkStatus, setGoogleLinkStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [emailVerifyMsg, setEmailVerifyMsg] = useState<string | null>(null);
  const [isSendingEmailVerify, setIsSendingEmailVerify] = useState(false);

  // Adulto (+18) Lock & PIN management
  const [adultState, setAdultState] = useState<AdultAccessState>(() => readAdultAccessState());
  const [adultCurrentPin, setAdultCurrentPin] = useState("");
  const [adultNewPin, setAdultNewPin] = useState("");
  const [adultPinStatus, setAdultPinStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Favorites filter state
  const [favSearch, setFavSearch] = useState("");
  const [favTypeFilter, setFavTypeFilter] = useState<"all" | "movie" | "series" | "music">("all");

  // Notifications state
  const [browserPerm, setBrowserPerm] = useState<BrowserPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [notifsEnabled, setNotifsEnabled] = useState<boolean>(() =>
    getNotificationsEnabled()
  );
  const [readIds, setReadIds] = useState<string[]>(() => getReadNotificationIds());
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => getNotificationPrefs());
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Delete account state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Privacy / History clear feedback
  const [historyCleared, setHistoryCleared] = useState(false);

  useEffect(() => {
    setAdultState(readAdultAccessState());
    return subscribeToAdultAccess((next) => setAdultState(next));
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
      setBrowserPerm(getBrowserNotificationPermission());
      if (isNativePlatform() && typeof notificationsLib.syncNativeNotificationPermission === "function") {
        notificationsLib.syncNativeNotificationPermission().then(setBrowserPerm);
      }
      setNotifsEnabled(getNotificationsEnabled());
      setReadIds(getReadNotificationIds());
      setNotifPrefs(getNotificationPrefs());
      setProfileMessage(null);
      setPasswordStatus(null);
      setDeleteError(null);
      setNotifFeedback(null);
      setHistoryCleared(false);
      setGoogleLinkStatus(null);
      setAdultPinStatus(null);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!user) {
      setDisplayName("Invitado");
      setPhotoURL("");
      return;
    }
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
  }, [user, isOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const { theme: accentTheme, setTheme: setAccentTheme, themes: accentThemes } = useAccentTheme();
  const { enabled: customCursorEnabled, toggle: toggleCustomCursor } = useCustomCursorPref();
  const [delegatedAdmin, setDelegatedAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user || isAdminEmail(user.email)) {
      setDelegatedAdmin(false);
      return;
    }
    checkIsCurrentUserAdmin(false)
      .then((res) => {
        if (active) setDelegatedAdmin(res.isDelegatedAdmin);
      })
      .catch(() => {
        if (active) setDelegatedAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const isAdmin = isAdminEmail(user?.email) || delegatedAdmin;
  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === "password")
  );
  const hasGoogleProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === "google.com")
  );
  const shortUserId = formatUserPublicId(user?.uid);

  const favoriteItems = useMemo(() => {
    const items = content.filter(
      (item) =>
        favoriteIds.includes(item.id) &&
        (adultState.unlocked || !isAdultContentItem(item))
    );
    return items.filter((item) => {
      const matchesType =
        favTypeFilter === "all"
          ? true
          : favTypeFilter === "music"
          ? item.type === "music" || item.category === "Música"
          : item.type === favTypeFilter;
      const q = favSearch.toLowerCase().trim();
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        (item.artist || "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [content, favoriteIds, favTypeFilter, favSearch, adultState.unlocked]);

  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !readIds.includes(n.id)).length;
  }, [notifications, readIds]);

  const handleCopyId = async (value: string, kind: "short" | "uid") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedIdType(kind);
      setTimeout(() => setCopiedIdType(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setProfileMessage({
        type: "error",
        text: "Selecciona un archivo de imagen válido (JPG, PNG o WebP).",
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileMessage({
        type: "error",
        text: "La imagen supera los 5MB permitidos.",
      });
      return;
    }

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
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        canvas.width = width;
        canvas.height = height;
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setPhotoURL(canvas.toDataURL("image/jpeg", 0.82));
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !auth.currentUser) return;
    const cleanName = displayName.trim();
    if (!cleanName) {
      setProfileMessage({ type: "error", text: "El nombre no puede estar vacío." });
      return;
    }

    setIsSavingProfile(true);
    setProfileMessage(null);
    try {
      const isHttpUrl = Boolean(
        photoURL &&
          (photoURL.startsWith("http://") || photoURL.startsWith("https://")) &&
          photoURL.length < 2000
      );

      await updateProfile(auth.currentUser, {
        displayName: cleanName.slice(0, 60),
        photoURL: isHttpUrl
          ? photoURL
          : user.photoURL?.startsWith("http")
          ? user.photoURL
          : null,
      });

      try {
        await setDoc(
          doc(db, "users", user.uid),
          {
            displayName: cleanName.slice(0, 60),
            photoURL: photoURL || "",
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }

      invalidateUserProfileCache(user.uid);
      await syncMyPublicProfile({
        displayName: cleanName.slice(0, 60),
        photoURL: photoURL || "",
      }).catch(() => {});

      localStorage.setItem(
        `auracine_profile_${user.uid}`,
        JSON.stringify({
          displayName: cleanName.slice(0, 60),
          photoURL: photoURL || "",
          updatedAt: Date.now(),
        })
      );

      window.dispatchEvent(
        new CustomEvent("auracine_profile_updated", {
          detail: { displayName: cleanName.slice(0, 60), photoURL: photoURL || "" },
        })
      );

      setProfileMessage({ type: "success", text: "Datos de perfil guardados correctamente." });
    } catch (err) {
      setProfileMessage({ type: "error", text: getAuthErrorMessage(err) });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setIsLoggingIn(true);
      setLoginError(null);
      const res = await signInOrLinkWithGoogleSmart("signin", (bridgeUrl) => {
        if (bridgeUrl) setLastBridgeUrl(bridgeUrl);
        setShowApkCodeBox(true);
      });
      if (res.bridgeUrl) setLastBridgeUrl(res.bridgeUrl);
      if (res.status === "awaiting_browser") {
        setShowApkCodeBox(true);
      }
    } catch (err) {
      setLoginError(getAuthErrorMessage(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLinkGoogleAccount = async () => {
    if (!auth.currentUser) return;
    try {
      setIsLoggingIn(true);
      setGoogleLinkStatus(null);
      const res = await signInOrLinkWithGoogleSmart("link", (bridgeUrl) => {
        if (bridgeUrl) setLastBridgeUrl(bridgeUrl);
        setShowApkCodeBox(true);
      });
      if (res.bridgeUrl) setLastBridgeUrl(res.bridgeUrl);
      if (res.status === "signed_in") {
        setGoogleLinkStatus({
          type: "success",
          text: "Tu cuenta de Google quedó vinculada correctamente.",
        });
        setShowApkCodeBox(false);
      } else {
        setShowApkCodeBox(true);
      }
    } catch (err) {
      setGoogleLinkStatus({ type: "error", text: getAuthErrorMessage(err) });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleApplyApkAuthCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsLoggingIn(true);
      setLoginError(null);
      setGoogleLinkStatus(null);
      const tokens = await exchangeApkBridgeCode(apkAuthCode);
      const targetMode = tokens.mode || (user ? "link" : "signin");
      await applyGoogleTokensToSession(tokens, targetMode);
      setApkAuthCode("");
      setLastBridgeUrl("");
      setShowApkCodeBox(false);
      if (user || targetMode === "link") {
        setGoogleLinkStatus({
          type: "success",
          text: "Cuenta de Google vinculada con éxito.",
        });
      }
    } catch (err) {
      const msg = getAuthErrorMessage(err);
      if (user) setGoogleLinkStatus({ type: "error", text: msg });
      else setLoginError(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleCopyBridgeUrl = async () => {
    if (!lastBridgeUrl) return;
    try {
      await navigator.clipboard.writeText(lastBridgeUrl);
      setBridgeLinkCopied(true);
      setTimeout(() => setBridgeLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail.trim() || authPwd.length < 6) {
      setLoginError("Ingresa tu correo y una contraseña de al menos 6 caracteres.");
      return;
    }
    try {
      setIsLoggingIn(true);
      setLoginError(null);
      if (authTab === "signup") {
        await registerWithEmailSmart(authEmail, authPwd, authName);
      } else {
        await signInWithEmailSmart(authEmail, authPwd);
      }
      setAuthPwd("");
    } catch (err) {
      setLoginError(getAuthErrorMessage(err));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleChangeAdultPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdultPinStatus(null);
    const res = await changeAdultPin({
      currentPin: adultCurrentPin,
      newPin: adultNewPin,
    });
    if (!res.ok) {
      setAdultPinStatus({
        type: "error",
        text: res.error || "No se pudo actualizar el PIN +18.",
      });
      return;
    }
    setAdultCurrentPin("");
    setAdultNewPin("");
    setAdultPinStatus({
      type: "success",
      text: "PIN / contraseña de Adulto (+18) actualizado correctamente.",
    });
  };

  const handleRequestBrowserPermission = async () => {
    const result = await requestBrowserNotificationPermission();
    setBrowserPerm(result);
    if (result === "granted") {
      setNotifsEnabled(true);
      setNotifFeedback("Permiso concedido. Ya recibirás avisos de estrenos en tu navegador.");
    } else if (result === "denied") {
      setNotifFeedback(
        "El permiso fue bloqueado en el navegador. Puedes habilitarlo desde el icono del candado junto a la URL."
      );
    } else if (result === "unsupported") {
      setNotifFeedback("Este navegador no admite notificaciones de escritorio.");
    }
  };

  const handleToggleNotifs = (next: boolean) => {
    setNotifsEnabled(next);
    setNotificationsEnabled(next);
  };

  const handleToggleNotifPref = (key: keyof NotificationPrefs) => {
    const next: NotificationPrefs = {
      ...notifPrefs,
      [key]: notifPrefs[key] === false ? true : false,
    };
    setNotifPrefs(next);
    setNotificationPrefs(next);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);

    if (!auth.currentUser || !user?.email) {
      setPasswordStatus({
        type: "error",
        text: "Debes iniciar sesión para cambiar o configurar tu contraseña.",
      });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordStatus({
        type: "error",
        text: "La nueva contraseña debe tener al menos 6 caracteres.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        type: "error",
        text: "Las contraseñas nuevas no coinciden.",
      });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      if (hasPasswordProvider) {
        if (!currentPassword) {
          setPasswordStatus({
            type: "error",
            text: "Ingresa tu contraseña actual para confirmar el cambio.",
          });
          setIsUpdatingPassword(false);
          return;
        }
        const credential = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(auth.currentUser, credential);
        await updatePassword(auth.currentUser, newPassword);
      } else {
        // Google-signed user linking or setting password
        try {
          const emailCred = EmailAuthProvider.credential(user.email, newPassword);
          await linkWithCredential(auth.currentUser, emailCred);
        } catch (linkErr: any) {
          if (linkErr?.code === "auth/requires-recent-login") {
            await reauthenticateWithPopup(auth.currentUser, googleProvider);
            const emailCred = EmailAuthProvider.credential(user.email, newPassword);
            await linkWithCredential(auth.currentUser, emailCred);
          } else if (linkErr?.code === "auth/provider-already-linked") {
            await reauthenticateWithPopup(auth.currentUser, googleProvider);
            await updatePassword(auth.currentUser, newPassword);
          } else {
            throw linkErr;
          }
        }
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordStatus({
        type: "success",
        text: "Contraseña actualizada correctamente en tu cuenta.",
      });
    } catch (err: any) {
      if (err?.code === "auth/requires-recent-login") {
        try {
          await reauthenticateWithPopup(auth.currentUser, googleProvider);
          await updatePassword(auth.currentUser, newPassword);
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setPasswordStatus({
            type: "success",
            text: "Sesión verificada y contraseña actualizada correctamente.",
          });
          return;
        } catch (retryErr) {
          setPasswordStatus({ type: "error", text: getAuthErrorMessage(retryErr) });
          return;
        }
      }
      setPasswordStatus({ type: "error", text: getAuthErrorMessage(err) });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError(null);
    if (!auth.currentUser || !user) return;
    if (deleteConfirmText.trim().toUpperCase() !== "ELIMINAR") {
      setDeleteError('Escribe exactamente "ELIMINAR" para confirmar.');
      return;
    }

    setIsDeletingAccount(true);
    const uid = user.uid;

    const purgeUserData = async () => {
      try {
        await deleteDoc(doc(db, "users", uid));
        await deleteDoc(doc(db, "public_profiles", uid)).catch(() => {});
        invalidateUserProfileCache(uid);
      } catch {
        // ignore if doc did not exist
      }
      try {
        const progressSnap = await getDocs(
          query(collection(db, "user_progress"), where("userId", "==", uid), limit(200))
        );
        await Promise.all(progressSnap.docs.map((d) => deleteDoc(d.ref)));
      } catch {
        // ignore if none
      }
      localStorage.removeItem(`auracine_profile_${uid}`);
      localStorage.removeItem(`auracine_my_list_ids_${uid}`);
      localStorage.removeItem(`auracine_read_notification_ids_${uid}`);
    };

    try {
      if (hasPasswordProvider && deletePassword && user.email) {
        const cred = EmailAuthProvider.credential(user.email, deletePassword);
        await reauthenticateWithCredential(auth.currentUser, cred);
      }

      await purgeUserData();
      await deleteUser(auth.currentUser);
      onClose();
    } catch (err: any) {
      if (err?.code === "auth/requires-recent-login") {
        try {
          await reauthenticateWithPopup(auth.currentUser, googleProvider);
          await purgeUserData();
          await deleteUser(auth.currentUser);
          onClose();
          return;
        } catch (reauthErr) {
          setDeleteError(getAuthErrorMessage(reauthErr));
        }
      } else {
        setDeleteError(getAuthErrorMessage(err));
      }
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const navItems: {
    id: AccountSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: "overview",
      label: "Cuenta y Principal",
      icon: <UserIcon className="w-4 h-4" />,
    },
    {
      id: "favorites",
      label: "Favoritos",
      icon: <Heart className="w-4 h-4" />,
      badge: favoriteIds.length > 0 ? favoriteIds.length : undefined,
    },
    {
      id: "notifications",
      label: "Notificaciones",
      icon: <Bell className="w-4 h-4" />,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    {
      id: "security",
      label: "Seguridad y Contraseña",
      icon: <Lock className="w-4 h-4" />,
    },
    {
      id: "privacy",
      label: "Privacidad y Legal",
      icon: <Shield className="w-4 h-4" />,
    },
  ];

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[9990] bg-black/88 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 20 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Cuentas y Configuración"
            className="w-full sm:w-[96vw] max-w-6xl h-[93dvh] sm:h-[90vh] max-h-[860px] bg-[#070709] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl shadow-[0_32px_90px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col"
          >
            {/* Large Window Top Bar */}
            <div className="px-4 sm:px-8 py-4 sm:py-5 bg-[#0c0c0f] border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3.5 min-w-0">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-white/40 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white font-black text-base shrink-0">
                    {user ? displayName.charAt(0).toUpperCase() : <Settings className="w-5 h-5" />}
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-2xl font-black tracking-tight text-white">
                      Cuentas y Configuración
                    </h2>
                    {isNativePlatform() && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold text-zinc-200">
                        {isTauriDesktop() ? (
                          <>
                            <Monitor className="w-2.5 h-2.5" />
                            Windows
                          </>
                        ) : (
                          <>
                            <Smartphone className="w-2.5 h-2.5" />
                            APK
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 truncate">
                    {user
                      ? `${displayName} · ${user.email || "Sesión activa"}`
                      : "Administra tu perfil, país, idioma, cuentas y seguridad"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-white/8 hover:bg-white/16 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Cerrar (Esc)"
                aria-label="Cerrar Cuentas y Configuración"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Responsive Body: Sidebar + Content Viewport */}
            <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
              {/* Left Sidebar (Desktop) / Horizontal Tabs (Mobile) */}
              <aside className="lg:w-68 shrink-0 bg-[#0a0a0c] border-b lg:border-b-0 lg:border-r border-white/10 p-2.5 sm:p-4 flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-y-auto custom-scrollbar">
                {navItems.map((item) => {
                  const isActive = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      className={cn(
                        "flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]",
                        isActive
                          ? "accent-btn shadow-lg shadow-black/40"
                          : "text-zinc-300 hover:text-white hover:bg-white/8"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={cn(
                            "text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md font-bold",
                            isActive
                              ? "bg-black/15 text-black"
                              : "bg-white/12 text-zinc-200"
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                <div className="hidden lg:block flex-1" />

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate("/admin-portal-secure");
                    }}
                    className="hidden lg:flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-bold text-white hover:bg-white/15 bg-white/8 border border-white/15 transition-colors cursor-pointer"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>Panel Administrador</span>
                  </button>
                )}

                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      signOut(auth);
                      onClose();
                    }}
                    className="hidden lg:flex items-center gap-2.5 px-4 py-3 rounded-xl text-xs font-bold text-zinc-400 hover:text-red-300 hover:bg-red-950/25 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Cerrar Sesión</span>
                  </button>
                )}
              </aside>

              {/* Main Section Viewport */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-8 pb-safe space-y-6 sm:space-y-8 custom-scrollbar bg-[#050507]">
                {/* SECTION 1: CUENTA Y PRINCIPAL */}
                {activeSection === "overview" && (
                  <div className="space-y-6 max-w-4xl">
                    <div className="space-y-1">
                      <h3 className="text-xl sm:text-2xl font-black text-white">
                        Información de la Cuenta
                      </h3>
                      <p className="text-sm text-zinc-400">
                        Personaliza tu perfil, país, idioma, tema y cuentas vinculadas.
                      </p>
                    </div>

                    {/* 1. PRINCIPAL Y PERFILES (Centro StreamFlow) */}
                    {onOpenHub && (
                      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ProfileAvatarBadge
                              avatar={activeProfileAvatar}
                              name={activeProfileName}
                              size="md"
                              active
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm sm:text-base font-black text-white truncate">
                                  Principal y Perfiles
                                </h4>
                                <span className="text-[11px] font-bold text-zinc-300 bg-white/8 border border-white/12 px-2 py-0.5 rounded-lg truncate max-w-[140px]">
                                  {activeProfileName}
                                </span>
                              </div>
                              <p className="text-xs text-zinc-400">
                                Cambia entre perfiles, revisa tu historial, Watch Party o descargas sin conexión.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenHub("profiles");
                            }}
                            className="inline-flex items-center justify-center gap-2 accent-btn px-4 py-2.5 rounded-xl text-xs font-black cursor-pointer shrink-0 min-h-[42px]"
                          >
                            <LayoutGrid className="w-4 h-4" />
                            <span>Centro StreamFlow</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/8">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenHub("history");
                            }}
                            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-black hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer min-h-[42px]"
                          >
                            <History className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Historial</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenHub("watchparty");
                            }}
                            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-black hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer min-h-[42px]"
                          >
                            <Tv2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Watch Party</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenHub("offline");
                            }}
                            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-black hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer min-h-[42px]"
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Sin conexión</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 2. PAÍS DE DISPONIBILIDAD (ubicado debajo de Principal) */}
                    {onChangeCountryFilter && (
                      <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl accent-soft border flex items-center justify-center shrink-0">
                            <Globe className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-sm sm:text-base font-black text-white">
                              País de disponibilidad
                            </h4>
                            <p className="text-xs text-zinc-400">
                              Filtra el catálogo según los títulos disponibles en tu región.
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          <button
                            type="button"
                            onClick={() => onChangeCountryFilter("ALL")}
                            className={cn(
                              "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px]",
                              selectedCountryFilter === "ALL"
                                ? "accent-bg accent-fg border-transparent"
                                : "bg-black border-white/10 text-zinc-300 hover:text-white hover:border-white/25"
                            )}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">Todos los países</span>
                            </span>
                            {selectedCountryFilter === "ALL" && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>

                          {SUPPORTED_COUNTRIES.map((cty) => {
                            const active = selectedCountryFilter === cty.code;
                            return (
                              <button
                                key={cty.code}
                                type="button"
                                onClick={() => onChangeCountryFilter(cty.code)}
                                className={cn(
                                  "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px]",
                                  active
                                    ? "accent-bg accent-fg border-transparent"
                                    : "bg-black border-white/10 text-zinc-300 hover:text-white hover:border-white/25"
                                )}
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-[10px] font-mono uppercase opacity-75 shrink-0">
                                    {cty.code}
                                  </span>
                                  <span className="truncate">{cty.name}</span>
                                </span>
                                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 3. IDIOMA DE LA PÁGINA (Traductor integrado propio) */}
                    <div
                      className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4"
                      data-no-translate="true"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl accent-soft border flex items-center justify-center shrink-0">
                          <Languages className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm sm:text-base font-black text-white">
                              Idioma de la página
                            </h4>
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-zinc-200">
                              Nueva
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400">
                            Traductor integrado de StreamFlow. Cambia el idioma de toda la interfaz al instante sin servicios externos.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                        {SUPPORTED_LANGUAGES.map((opt) => {
                          const active = language === opt.code;
                          return (
                            <button
                              key={opt.code}
                              type="button"
                              onClick={() => setLanguage(opt.code)}
                              className={cn(
                                "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[42px]",
                                active
                                  ? "accent-bg accent-fg border-transparent"
                                  : "bg-black border-white/10 text-zinc-300 hover:text-white hover:border-white/25"
                              )}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="text-[10px] font-mono uppercase opacity-75 shrink-0">
                                  {opt.label}
                                </span>
                                <span className="truncate">{opt.nativeName}</span>
                              </span>
                              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 4. ACCESOS RÁPIDOS (Atajos e Instalar App) */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-0.5">
                        <h4 className="text-sm sm:text-base font-black text-white">
                          Accesos rápidos
                        </h4>
                        <p className="text-xs text-zinc-400">
                          Consulta los atajos de teclado o instala la aplicación en tu dispositivo.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenShortcuts && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenShortcuts();
                            }}
                            className="inline-flex items-center gap-2 px-3.5 h-10 rounded-xl bg-black hover:bg-white/10 border border-white/15 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                          >
                            <Keyboard className="w-4 h-4" />
                            <span>Atajos de teclado</span>
                          </button>
                        )}
                        <PWAInstallButton />
                      </div>
                    </div>

                    {/* Theme / Color Palette Switcher (synced to account in cloud) */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl accent-soft border flex items-center justify-center shrink-0">
                            <Palette className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-sm sm:text-base font-black text-white">
                              Tema de color
                            </h4>
                            <p className="text-[11px] text-zinc-400">
                              {user
                                ? "Se guarda y sincroniza con tu cuenta en la nube."
                                : "Guardado en este dispositivo. Inicia sesión para sincronizarlo."}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {accentThemes.map((t) => {
                          const active = accentTheme === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setAccentTheme(t.id)}
                              className={cn(
                                "group relative text-left p-3 rounded-xl border transition-all cursor-pointer min-h-[72px] flex flex-col justify-between gap-2",
                                active
                                  ? "bg-white/8 accent-border"
                                  : "bg-black border-white/10 hover:border-white/25"
                              )}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className="w-3.5 h-3.5 rounded-full border border-white/25"
                                    style={{ backgroundColor: "#000000" }}
                                  />
                                  <span
                                    className="w-3.5 h-3.5 rounded-full"
                                    style={{ backgroundColor: t.hex }}
                                  />
                                </span>
                                {active && (
                                  <span
                                    className="w-5 h-5 rounded-full flex items-center justify-center"
                                    style={{ backgroundColor: t.hex, color: t.fgHex }}
                                  >
                                    <Check className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <div>
                                <p className="text-xs font-black text-white leading-tight">
                                  {t.label}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Cursor Preference Card */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                          <MousePointer2 className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-sm sm:text-base font-black text-white">
                            Cursor personalizable ·{" "}
                            {customCursorEnabled ? "Activo" : "Desactivado"}
                          </h4>
                          <p className="text-xs text-zinc-400">
                            {customCursorEnabled
                              ? "Muestra el puntero animado de StreamFlow. Desactívalo para usar tu cursor normal del sistema."
                              : "Estás usando tu cursor normal del sistema en toda la aplicación."}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={toggleCustomCursor}
                        aria-pressed={customCursorEnabled}
                        className={cn(
                          "px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 min-h-[44px]",
                          customCursorEnabled
                            ? "accent-bg accent-fg"
                            : "bg-white/10 hover:bg-white/18 border border-white/15 text-white"
                        )}
                      >
                        {customCursorEnabled ? "Desactivar cursor" : "Activar cursor"}
                      </button>
                    </div>

                    {!user ? (
                      <div className="p-5 sm:p-8 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-6">
                        <div className="space-y-2">
                          <h4 className="text-lg font-black text-white">
                            Inicia sesión o vincula tu cuenta en StreamFlow · AuraCine
                          </h4>
                          <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
                            Conéctate con Google (web y APK) o usa tu correo y contraseña para usar Chat, Amigos, Favoritos y sincronización.
                          </p>
                        </div>

                        {loginError && (
                          <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-red-300 text-xs">
                            {loginError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={handleGoogleSignIn}
                            disabled={isLoggingIn}
                            className="inline-flex items-center gap-2.5 accent-btn font-bold text-sm px-6 py-3 rounded-xl transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                          >
                            {isLoggingIn ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <LogIn className="w-4 h-4" />
                            )}
                            <span>
                              {isLoggingIn
                                ? "Conectando..."
                                : isNativePlatform()
                                ? "Conectar Google (Navegador seguro)"
                                : "Iniciar sesión con Google"}
                            </span>
                          </button>

                          {isNativePlatform() && (
                            <button
                              type="button"
                              onClick={() => setShowApkCodeBox((v) => !v)}
                              className="px-4 py-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-bold text-zinc-200 cursor-pointer min-h-[44px]"
                            >
                              {showApkCodeBox ? "Ocultar código SFB" : "Tengo código SFB (Windows / TV)"}
                            </button>
                          )}
                        </div>

                        {showApkCodeBox && (
                          <form
                            onSubmit={handleApplyApkAuthCode}
                            className="p-4 rounded-2xl bg-black border border-white/15 space-y-3"
                          >
                            <p className="text-xs text-zinc-300 leading-relaxed">
                              Autoriza tu cuenta de Google en el navegador externo, copia el código temporal <span className="font-mono text-white">SFB-...</span> y pégalo aquí:
                            </p>
                            {lastBridgeUrl && (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                                <button
                                  type="button"
                                  onClick={handleCopyBridgeUrl}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-zinc-200 font-bold cursor-pointer"
                                >
                                  {bridgeLinkCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <ExternalLink className="w-3 h-3" />}
                                  <span>{bridgeLinkCopied ? "Enlace copiado" : "Copiar enlace si no se abrió el navegador"}</span>
                                </button>
                              </div>
                            )}
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={apkAuthCode}
                                onChange={(e) => setApkAuthCode(e.target.value)}
                                placeholder="Pega aquí el código SFB-..."
                                className="flex-1 bg-[#0c0c0f] border border-white/18 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white outline-none focus:border-white/50"
                              />
                              <button
                                type="submit"
                                disabled={isLoggingIn || !apkAuthCode.trim()}
                                className="accent-btn text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                Aplicar Código
                              </button>
                            </div>
                          </form>
                        )}

                        <div className="pt-4 border-t border-white/10 space-y-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAuthTab("signin")}
                              className={cn(
                                "px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors",
                                authTab === "signin"
                                  ? "accent-bg accent-fg"
                                  : "bg-white/6 text-zinc-400 hover:text-white"
                              )}
                            >
                              Entrar con Correo
                            </button>
                            <button
                              type="button"
                              onClick={() => setAuthTab("signup")}
                              className={cn(
                                "px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors",
                                authTab === "signup"
                                  ? "accent-bg accent-fg"
                                  : "bg-white/6 text-zinc-400 hover:text-white"
                              )}
                            >
                              Crear Cuenta Nueva
                            </button>
                          </div>

                          <form onSubmit={handleEmailAuthSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {authTab === "signup" && (
                              <input
                                type="text"
                                value={authName}
                                onChange={(e) => setAuthName(e.target.value)}
                                placeholder="Tu nombre o alias"
                                maxLength={60}
                                className="bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none"
                              />
                            )}
                            <input
                              type="email"
                              value={authEmail}
                              onChange={(e) => setAuthEmail(e.target.value)}
                              placeholder="tu@correo.com"
                              required
                              className="bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none"
                            />
                            <input
                              type="password"
                              value={authPwd}
                              onChange={(e) => setAuthPwd(e.target.value)}
                              placeholder="Contraseña (mín. 6 caracteres)"
                              required
                              className="bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 text-xs text-white outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isLoggingIn}
                              className={cn(
                                "bg-white/12 hover:bg-white hover:text-black text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-white/20 transition-colors cursor-pointer disabled:opacity-50",
                                authTab === "signin" && "sm:col-span-1"
                              )}
                            >
                              {authTab === "signup" ? "Registrarme" : "Iniciar Sesión"}
                            </button>
                          </form>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Email + Unique Friend Code Details */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-5 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-zinc-300">
                              <Mail className="w-4 h-4" />
                              <span>Correo Electrónico (Privado)</span>
                            </div>
                            <p className="text-sm sm:text-base font-bold text-white break-all">
                              {user.email || "Sin correo registrado"}
                            </p>
                            <p className="text-xs text-zinc-400">
                              {user.emailVerified
                                ? "Correo verificado"
                                : "Pendiente de verificación"}
                              {isAdmin ? " · Administrador" : " · Miembro"}
                            </p>
                            {!user.emailVerified && auth.currentUser && (
                              <div className="pt-1.5 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isSendingEmailVerify}
                                    onClick={async () => {
                                      if (!auth.currentUser) return;
                                      setIsSendingEmailVerify(true);
                                      setEmailVerifyMsg(null);
                                      try {
                                        await sendEmailVerification(auth.currentUser);
                                        setEmailVerifyMsg(
                                          "Enlace enviado a tu correo. Confírmalo y luego pulsa Comprobar."
                                        );
                                      } catch (err: any) {
                                        setEmailVerifyMsg(
                                          err?.code === "auth/too-many-requests"
                                            ? "Ya enviamos un correo hace poco. Revisa tu bandeja o Spam."
                                            : err?.message || "No se pudo enviar el correo."
                                        );
                                      } finally {
                                        setIsSendingEmailVerify(false);
                                      }
                                    }}
                                    className="px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                  >
                                    {isSendingEmailVerify ? "Enviando..." : "Verificar correo"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!auth.currentUser) return;
                                      await auth.currentUser.reload().catch(() => {});
                                      await auth.currentUser.getIdToken(true).catch(() => {});
                                      setEmailVerifyMsg(
                                        auth.currentUser.emailVerified
                                          ? "Correo verificado correctamente."
                                          : "Aún pendiente: abre el enlace enviado a tu correo."
                                      );
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-zinc-200 text-[11px] font-bold cursor-pointer"
                                  >
                                    Comprobar
                                  </button>
                                </div>
                                {emailVerifyMsg && (
                                  <p className="text-[11px] text-amber-200/90">{emailVerifyMsg}</p>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="p-5 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-xs font-bold text-zinc-300">
                                <Hash className="w-4 h-4" />
                                <span>Código de Amigo</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyId(shortUserId, "short")}
                                className="text-xs font-bold text-zinc-200 hover:text-white flex items-center gap-1 cursor-pointer"
                              >
                                {copiedIdType === "short" ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    <span className="text-emerald-300">Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <p className="text-base font-mono tabular-nums font-bold text-white">
                              {shortUserId}
                            </p>
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/8">
                              <span className="text-[11px] font-mono tabular-nums text-zinc-500 truncate">
                                UID: {user.uid}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyId(user.uid, "uid")}
                                className="text-[11px] font-semibold text-zinc-400 hover:text-white shrink-0 cursor-pointer"
                              >
                                {copiedIdType === "uid" ? "Copiado" : "Copiar UID"}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Profile Photo & Display Name Editor */}
                        <form
                          onSubmit={handleSaveProfile}
                          className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-6"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                            <div className="relative w-20 h-20 shrink-0">
                              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-white/50 bg-[#141418] flex items-center justify-center">
                                {photoURL ? (
                                  <img
                                    src={photoURL}
                                    alt={displayName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-2xl font-black text-white">
                                    {displayName.charAt(0).toUpperCase()}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="absolute bottom-0 right-0 w-8 h-8 rounded-full accent-btn flex items-center justify-center border border-black/40 cursor-pointer"
                                title="Cambiar foto de perfil"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </button>
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleImageFileChange}
                                className="hidden"
                              />
                            </div>

                            <div className="flex-1 space-y-1.5">
                              <label className="text-xs font-bold text-zinc-300">
                                Nombre visible en la cuenta y chat
                              </label>
                              <input
                                type="text"
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                maxLength={60}
                                placeholder="Tu nombre o alias"
                                className="w-full bg-black border border-white/15 focus:border-white/50 text-white text-sm rounded-xl px-4 py-2.5 outline-none"
                              />
                            </div>
                          </div>

                          {profileMessage && (
                            <div
                              className={cn(
                                "p-3 rounded-xl text-xs font-medium border",
                                profileMessage.type === "success"
                                  ? "bg-emerald-950/35 border-emerald-500/35 text-emerald-300"
                                  : "bg-red-950/35 border-red-500/35 text-red-300"
                              )}
                            >
                              {profileMessage.text}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/8">
                            <p className="text-xs text-zinc-400">
                              Cuenta creada:{" "}
                              <span className="font-mono tabular-nums text-zinc-300">
                                {user.metadata.creationTime
                                  ? new Date(user.metadata.creationTime).toLocaleDateString("es-ES")
                                  : "Activa"}
                              </span>
                            </p>

                            <button
                              type="submit"
                              disabled={isSavingProfile}
                              className="accent-btn font-bold text-xs px-5 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2 min-h-[42px]"
                            >
                              {isSavingProfile ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>Guardar Perfil</span>
                            </button>
                          </div>
                        </form>

                        {/* Mobile-accessible Admin & Sign Out links */}
                        <div className="flex flex-wrap items-center gap-3 lg:hidden">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                navigate("/admin-portal-secure");
                              }}
                              className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
                            >
                              <Settings className="w-4 h-4" />
                              <span>Panel Administrador</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              signOut(auth);
                              onClose();
                            }}
                            className="px-4 py-2.5 rounded-xl bg-white/6 border border-white/12 text-zinc-300 text-xs font-bold flex items-center gap-2 cursor-pointer min-h-[44px]"
                          >
                            <LogOut className="w-4 h-4" />
                            <span>Cerrar Sesión</span>
                          </button>
                        </div>
                      </>
                    )}

                    {/* Data Saver Card */}
                    <div className="p-5 rounded-2xl bg-[#0c0c0f] border border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                          <Zap className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-sm font-black text-white">
                            Modo Ahorro de Datos · {dataSaver ? "Activo" : "Desactivado"}
                          </h4>
                          <p className="text-xs text-zinc-400">
                            Optimiza el buffer de video y música para conexiones lentas o datos móviles.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={toggleDataSaver}
                        className={cn(
                          "px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors shrink-0 min-h-[42px]",
                          dataSaver
                            ? "accent-bg accent-fg"
                            : "bg-white/10 hover:bg-white/18 border border-white/15 text-white"
                        )}
                      >
                        {dataSaver ? "Desactivar Ahorro" : "Activar Ahorro"}
                      </button>
                    </div>

                    {/* Categoría Adulto (+18) Control Card inside Mi Cuenta */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-rose-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-xl bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
                          <ShieldAlert className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-sm font-black text-white">
                            Categoría Adulto (+18) · {adultState.unlocked ? "Activada" : "Bloqueada"}
                          </h4>
                          <p className="text-xs text-zinc-400">
                            {adultState.unlocked
                              ? "El contenido +18 se muestra sin desenfoque. Puedes desactivarlo cuando quieras."
                              : "Las portadas +18 aparecen borrosas en el catálogo. Actívalas verificando tu edad (+18) y PIN/clave."}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {adultState.unlocked ? (
                          <button
                            type="button"
                            onClick={() => lockAdultMode()}
                            className="px-4 py-2.5 rounded-xl bg-rose-600/25 hover:bg-rose-600 border border-rose-500/40 text-rose-200 hover:text-white text-xs font-bold cursor-pointer transition-colors min-h-[42px]"
                          >
                            Desactivar +18
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRequestAdultUnlock?.()}
                            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer transition-all min-h-[42px]"
                          >
                            Activar Adulto (+18)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quick Section Shortcuts */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <button
                        type="button"
                        onClick={() => setActiveSection("favorites")}
                        className="p-4 rounded-2xl bg-[#0c0c0f] hover:bg-[#141418] border border-white/12 text-left transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <Heart className="w-4 h-4 text-zinc-200" />
                          <span className="font-mono tabular-nums text-sm font-bold text-white">
                            {favoriteIds.length}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white">Favoritos</p>
                        <p className="text-xs text-zinc-400">
                          Tu colección privada guardada aquí
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveSection("notifications")}
                        className="p-4 rounded-2xl bg-[#0c0c0f] hover:bg-[#141418] border border-white/12 text-left transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <Bell className="w-4 h-4 text-zinc-200" />
                          <span className="font-mono tabular-nums text-sm font-bold text-white">
                            {unreadCount}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white">Notificaciones</p>
                        <p className="text-xs text-zinc-400">
                          {browserPerm === "granted"
                            ? "Permiso activo en este dispositivo"
                            : "Permiso pendiente por activar"}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveSection("security")}
                        className="p-4 rounded-2xl bg-[#0c0c0f] hover:bg-[#141418] border border-white/12 text-left transition-colors cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <Lock className="w-4 h-4 text-zinc-200" />
                        </div>
                        <p className="text-sm font-bold text-white">Seguridad</p>
                        <p className="text-xs text-zinc-400">
                          Google, contraseña, +18 o eliminar cuenta
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* SECTION 2: FAVORITOS (ONLY INSIDE CUENTA) */}
                {activeSection === "favorites" && (
                  <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                      <div>
                        <h3 className="text-xl sm:text-2xl font-black text-white">
                          Favoritos
                        </h3>
                        <p className="text-sm text-zinc-400">
                          Películas, series y pistas MP3 guardadas exclusivamente en tu cuenta.
                        </p>
                      </div>

                      {favoriteIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => clearMyList()}
                          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-red-950/30 hover:bg-red-950/50 border border-red-500/25 text-red-300 text-xs font-bold flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Vaciar Favoritos</span>
                        </button>
                      )}
                    </div>

                    {/* Filter & Search inside Favoritos */}
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={favSearch}
                          onChange={(e) => setFavSearch(e.target.value)}
                          placeholder="Buscar en tus favoritos..."
                          className="w-full bg-[#0c0c0f] border border-white/15 rounded-xl py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-white/45"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 bg-[#0c0c0f] p-1 rounded-xl border border-white/12 overflow-x-auto">
                        {[
                          { id: "all", label: "Todo" },
                          { id: "movie", label: "Películas" },
                          { id: "series", label: "Series" },
                          { id: "music", label: "Música" },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setFavTypeFilter(tab.id as any)}
                            className={cn(
                              "px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors",
                              favTypeFilter === tab.id
                                ? "accent-bg accent-fg"
                                : "text-zinc-400 hover:text-white"
                            )}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {favoriteItems.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {favoriteItems.map((item) => {
                          const isMusic = item.type === "music" || item.category === "Música";
                          const isLockedAdultFav = isAdultContentItem(item) && !adultState.unlocked;
                          const poster =
                            parseImageUrl(item.posterUrl) ||
                            (isMusic ? musicVinylCover : cinemaDefaultPoster);

                          return (
                            <div
                              key={item.id}
                              className="flex gap-3.5 p-3 rounded-2xl bg-[#0c0c0f] border border-white/12 hover:border-white/30 transition-colors"
                            >
                              <div className="relative w-20 h-28 rounded-xl overflow-hidden shrink-0 bg-black">
                                <img
                                  src={poster}
                                  alt={isLockedAdultFav ? "Contenido +18 protegido" : item.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = isMusic
                                      ? musicVinylCover
                                      : cinemaDefaultPoster;
                                  }}
                                  className={cn(
                                    "w-full h-full object-cover",
                                    isLockedAdultFav && "blur-xl brightness-50 scale-110"
                                  )}
                                />
                                {isLockedAdultFav && (
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                                    <Lock className="w-5 h-5 text-rose-300" />
                                  </div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                                <div className="space-y-1">
                                  <h4
                                    className={cn(
                                      "text-sm font-bold line-clamp-1",
                                      isLockedAdultFav ? "text-zinc-400 blur-[3px]" : "text-white"
                                    )}
                                  >
                                    {isLockedAdultFav ? "Contenido +18 bloqueado" : item.title}
                                  </h4>
                                  <p className="text-xs text-zinc-400 truncate">
                                    {isLockedAdultFav
                                      ? "+18 Restringido · Adulto"
                                      : isMusic
                                      ? `${item.artist || "Música"} · ${item.category}`
                                      : `${item.type === "series" ? "Serie" : "Película"} · ${item.category}`}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2 pt-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isLockedAdultFav) {
                                        onRequestAdultUnlock?.();
                                      } else {
                                        onClose();
                                        onOpenContent(item);
                                      }
                                    }}
                                    className="flex-1 accent-btn text-xs font-bold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    {isLockedAdultFav ? (
                                      <>
                                        <Lock className="w-3.5 h-3.5" />
                                        <span>Activar +18</span>
                                      </>
                                    ) : isMusic ? (
                                      <>
                                        <Music className="w-3.5 h-3.5" />
                                        <span>Escuchar</span>
                                      </>
                                    ) : (
                                      <>
                                        <Play className="w-3.5 h-3.5 fill-current" />
                                        <span>Reproducir</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => toggleMyList(item.id)}
                                    title="Quitar de Favoritos"
                                    className="p-2 rounded-xl bg-white/6 hover:bg-red-950/40 text-zinc-300 hover:text-red-300 border border-white/10 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-16 px-6 rounded-2xl bg-[#0c0c0f] border border-white/10 space-y-3">
                        <Heart className="w-10 h-10 text-zinc-500 mx-auto" />
                        <p className="text-base font-bold text-white">
                          {favoriteIds.length === 0
                            ? "Aún no tienes títulos en Favoritos"
                            : "No hay coincidencias con tu filtro"}
                        </p>
                        <p className="text-xs text-zinc-400 max-w-md mx-auto">
                          Pulsa el icono de corazón en cualquier película, serie o pista de música para guardarla aquí dentro de tu cuenta.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* SECTION 3: NOTIFICACIONES */}
                {activeSection === "notifications" && (
                  <div className="space-y-6 max-w-4xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                      <div>
                        <h3 className="text-xl sm:text-2xl font-black text-white">
                          Notificaciones
                        </h3>
                        <p className="text-sm text-zinc-400">
                          Alertas de estrenos, música, chat y avisos del sistema en web y APK.
                        </p>
                      </div>

                      {notifications.length > 0 && unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const ids = notifications.map((n) => n.id);
                            markAllNotificationsAsRead(ids);
                            setReadIds(getReadNotificationIds());
                          }}
                          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                        >
                          <CheckCheck className="w-4 h-4" />
                          <span>Marcar todas como leídas</span>
                        </button>
                      )}
                    </div>

                    {/* Browser / APK Notification Permission Control Card */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                            <BellRing className="w-5 h-5" />
                          </div>
                          <div className="space-y-1">
                            <h4 className="text-sm font-bold text-white">
                              {isNativePlatform()
                                ? "Notificaciones nativas en la APK"
                                : "Permiso de Notificaciones del Navegador"}
                            </h4>
                            <p className="text-xs text-zinc-400">
                              {browserPerm === "granted"
                                ? "Permiso concedido. Recibirás alertas cuando se publiquen nuevos títulos o avisos."
                                : browserPerm === "denied"
                                ? "Permiso bloqueado. Actívalo manualmente en los ajustes del navegador o de Android."
                                : browserPerm === "unsupported"
                                ? "Tu navegador actual no soporta notificaciones nativas."
                                : "Solicita autorización para recibir alertas instantáneas de AuraCine."}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          {browserPerm !== "granted" && browserPerm !== "unsupported" && (
                            <button
                              type="button"
                              onClick={handleRequestBrowserPermission}
                              className="accent-btn text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer transition-colors"
                            >
                              Activar Alertas
                            </button>
                          )}

                          {browserPerm === "granted" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  sendBrowserNotification(
                                    "StreamFlow · Prueba de notificación",
                                    "Las alertas de estrenos y avisos funcionan correctamente."
                                  )
                                }
                                className="bg-white/8 hover:bg-white/14 border border-white/15 text-zinc-200 text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
                              >
                                Probar aviso
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleNotifs(!notifsEnabled)}
                                className={cn(
                                  "px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors border",
                                  notifsEnabled
                                    ? "bg-emerald-600/25 border-emerald-500/40 text-emerald-300"
                                    : "bg-zinc-900 border-zinc-700 text-zinc-400"
                                )}
                              >
                                {notifsEnabled ? "Activadas" : "Pausadas"}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Category Notification Toggles */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-white/8">
                        {(
                          [
                            { key: "releases", label: "Estrenos", icon: Play },
                            { key: "music", label: "Música", icon: Music },
                            { key: "chat", label: "Chat", icon: MessageCircle },
                            { key: "announcements", label: "Avisos", icon: Megaphone },
                          ] as const
                        ).map(({ key, label, icon: Icon }) => {
                          const enabled = notifPrefs[key] !== false;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handleToggleNotifPref(key)}
                              className={cn(
                                "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors",
                                enabled
                                  ? "accent-bg accent-fg border-white"
                                  : "bg-black/60 text-zinc-400 border-white/12 hover:text-white"
                              )}
                            >
                              <span className="flex items-center gap-1.5">
                                <Icon className="w-3.5 h-3.5" />
                                {label}
                              </span>
                              <span className="text-[10px]">{enabled ? "ON" : "OFF"}</span>
                            </button>
                          );
                        })}
                      </div>

                      {notifFeedback && (
                        <p className="text-xs text-zinc-200 bg-white/8 border border-white/15 rounded-xl px-4 py-2.5">
                          {notifFeedback}
                        </p>
                      )}
                    </div>

                    {/* Notification List */}
                    <div className="space-y-2.5">
                      {notifications.map((notif) => {
                        const isRead = readIds.includes(notif.id);
                        return (
                          <div
                            key={notif.id}
                            onClick={() => {
                              markNotificationAsRead(notif.id);
                              setReadIds(getReadNotificationIds());
                              if (notif.contentItem) {
                                onClose();
                                onOpenContent(notif.contentItem);
                              }
                            }}
                            className={cn(
                              "p-4 rounded-2xl border transition-colors flex items-start justify-between gap-4 cursor-pointer",
                              isRead
                                ? "bg-[#09090b] border-white/8 text-zinc-400"
                                : "bg-[#111114] border-white/25 text-white"
                            )}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-white/10 text-white flex items-center justify-center shrink-0 mt-0.5">
                                {notif.kind === "music" ? (
                                  <Music className="w-4 h-4" />
                                ) : notif.kind === "chat" ? (
                                  <MessageCircle className="w-4 h-4" />
                                ) : notif.kind === "announcement" ? (
                                  <Megaphone className="w-4 h-4" />
                                ) : notif.kind === "account" ? (
                                  <Shield className="w-4 h-4" />
                                ) : (
                                  <Play className="w-4 h-4" />
                                )}
                              </div>
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-bold text-white truncate">
                                    {notif.title}
                                  </p>
                                  {!isRead && (
                                    <span className="text-[11px] text-zinc-200 font-bold shrink-0">
                                      · Nuevo
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                  {notif.body}
                                </p>
                              </div>
                            </div>

                            <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                              {new Date(notif.timestamp).toLocaleDateString("es-ES")}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* SECTION 4: SEGURIDAD Y CONTRASEÑA + ELIMINAR CUENTA */}
                {activeSection === "security" && (
                  <div className="space-y-8 max-w-3xl">
                    <div className="space-y-1">
                      <h3 className="text-xl sm:text-2xl font-black text-white">
                        Seguridad y Gestión de Cuenta
                      </h3>
                      <p className="text-sm text-zinc-400">
                        Actualiza tu contraseña de acceso o elimina permanentemente tu cuenta.
                      </p>
                    </div>

                    {!user ? (
                      <div className="p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                        <p className="text-sm text-zinc-300">
                          Inicia sesión para administrar tu cuenta de Google, contraseña o eliminar tu cuenta.
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveSection("overview")}
                          className="accent-btn text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer inline-flex items-center gap-2"
                        >
                          <LogIn className="w-4 h-4" />
                          <span>Ir a Iniciar Sesión</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Vinculación de cuenta Google (Web + Android Mobile/Tablet/TV) */}
                        <div className="p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                                <Link2 className="w-5 h-5" />
                              </div>
                              <div>
                                <h4 className="text-base font-bold text-white">
                                  Vinculación con Google
                                </h4>
                                <p className="text-xs text-zinc-400">
                                  {hasGoogleProvider
                                    ? `Cuenta de Google vinculada (${user.email || "Activa"}).`
                                    : "Vincula tu cuenta de Google para acceder desde cualquier celular, tablet, TV o navegador."}
                                </p>
                              </div>
                            </div>

                            {!hasGoogleProvider && (
                              <button
                                type="button"
                                onClick={handleLinkGoogleAccount}
                                disabled={isLoggingIn}
                                className="px-4 py-2.5 rounded-xl accent-btn text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                {isLoggingIn ? "Vinculando..." : "Vincular con Google"}
                              </button>
                            )}
                          </div>

                          {showApkCodeBox && !hasGoogleProvider && (
                            <form
                              onSubmit={handleApplyApkAuthCode}
                              className="p-4 rounded-xl bg-black border border-white/15 space-y-2.5"
                            >
                              <p className="text-xs text-zinc-300 leading-relaxed">
                                Pega aquí el código temporal <span className="font-mono text-white">SFB-...</span> generado en el navegador para completar la vinculación en Windows, Android o TV:
                              </p>
                              {lastBridgeUrl && (
                                <button
                                  type="button"
                                  onClick={handleCopyBridgeUrl}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-zinc-200 text-[11px] font-bold cursor-pointer"
                                >
                                  {bridgeLinkCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <ExternalLink className="w-3 h-3" />}
                                  <span>{bridgeLinkCopied ? "Enlace copiado" : "Copiar enlace del navegador"}</span>
                                </button>
                              )}
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={apkAuthCode}
                                  onChange={(e) => setApkAuthCode(e.target.value)}
                                  placeholder="Código SFB-..."
                                  className="flex-1 bg-[#0c0c0f] border border-white/18 rounded-xl px-3.5 py-2 text-xs font-mono text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  disabled={isLoggingIn || !apkAuthCode.trim()}
                                  className="accent-btn text-xs font-bold px-4 py-2 rounded-xl cursor-pointer disabled:opacity-50 shrink-0"
                                >
                                  Completar Vínculo
                                </button>
                              </div>
                            </form>
                          )}

                          {googleLinkStatus && (
                            <p
                              className={cn(
                                "p-3 rounded-xl text-xs font-medium border",
                                googleLinkStatus.type === "success"
                                  ? "bg-emerald-950/40 border-emerald-500/35 text-emerald-300"
                                  : "bg-red-950/40 border-red-500/35 text-red-300"
                              )}
                            >
                              {googleLinkStatus.text}
                            </p>
                          )}
                        </div>

                        {/* Seguridad Categoría Adulto (+18) */}
                        <div className="p-6 rounded-2xl bg-[#0c0c0f] border border-rose-500/30 space-y-5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <div className="w-10 h-10 rounded-xl bg-rose-600/20 border border-rose-500/35 flex items-center justify-center text-rose-300 shrink-0">
                                <KeyRound className="w-5 h-5" />
                              </div>
                              <div>
                                <h4 className="text-base font-bold text-white">
                                  Control Parental y Categoría Adulto (+18)
                                </h4>
                                <p className="text-xs text-zinc-400">
                                  {adultState.unlocked
                                    ? "Categoría Adulto visible en el catálogo (modo discreto configurable)."
                                    : "Categoría Adulto oculta en el catálogo hasta activar la función +18."}
                                </p>
                              </div>
                            </div>

                            {adultState.unlocked ? (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => toggleAdultBlurCovers()}
                                  className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                  {adultState.blurCovers ? (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Mostrar portadas</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="w-3.5 h-3.5" />
                                      <span>Portadas borrosas</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => lockAdultMode()}
                                  className="px-4 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600 border border-rose-500/40 text-rose-200 hover:text-white text-xs font-bold cursor-pointer"
                                >
                                  Desactivar +18
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onRequestAdultUnlock?.()}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer shrink-0"
                              >
                                Activar +18
                              </button>
                            )}
                          </div>

                          {adultState.pinHash && (
                            <form
                              onSubmit={handleChangeAdultPinSubmit}
                              className="pt-4 border-t border-white/10 space-y-3"
                            >
                              <p className="text-xs font-bold text-zinc-200">
                                Cambiar PIN o contraseña exclusiva de +18
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <input
                                  type="password"
                                  value={adultCurrentPin}
                                  onChange={(e) => setAdultCurrentPin(e.target.value)}
                                  placeholder="PIN / clave +18 actual"
                                  required
                                  className="bg-black border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-white/50"
                                />
                                <input
                                  type="password"
                                  value={adultNewPin}
                                  onChange={(e) => setAdultNewPin(e.target.value)}
                                  placeholder="Nuevo PIN / clave (mín. 4)"
                                  required
                                  className="bg-black border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-white/50"
                                />
                                <button
                                  type="submit"
                                  className="accent-btn text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                                >
                                  Guardar PIN +18
                                </button>
                              </div>

                              {adultPinStatus && (
                                <p
                                  className={cn(
                                    "p-3 rounded-xl text-xs font-medium border",
                                    adultPinStatus.type === "success"
                                      ? "bg-emerald-950/40 border-emerald-500/35 text-emerald-300"
                                      : "bg-red-950/40 border-red-500/35 text-red-300"
                                  )}
                                >
                                  {adultPinStatus.text}
                                </p>
                              )}
                            </form>
                          )}
                        </div>

                        {/* Cambiar Contraseña */}
                        <form
                          onSubmit={handleChangePassword}
                          className="p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-5"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-white shrink-0">
                              <Lock className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="text-base font-bold text-white">
                                Cambiar Contraseña
                              </h4>
                              <p className="text-xs text-zinc-400">
                                {hasPasswordProvider
                                  ? "Ingresa tu contraseña actual y define una nueva contraseña segura."
                                  : "Tu cuenta inició con Google. Puedes vincular o definir una contraseña de respaldo."}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-4">
                            {hasPasswordProvider && (
                              <div className="space-y-1.5">
                                <label className="text-xs font-bold text-zinc-300">
                                  Contraseña Actual
                                </label>
                                <div className="relative">
                                  <input
                                    type={showCurrentPwd ? "text" : "password"}
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-white outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                                  >
                                    {showCurrentPwd ? (
                                      <EyeOff className="w-4 h-4" />
                                    ) : (
                                      <Eye className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label className="text-xs font-bold text-zinc-300">
                                  Nueva Contraseña
                                </label>
                                <div className="relative">
                                  <input
                                    type={showNewPwd ? "text" : "password"}
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    placeholder="Mínimo 6 caracteres"
                                    className="w-full bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 pr-10 text-sm text-white outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowNewPwd(!showNewPwd)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                                  >
                                    {showNewPwd ? (
                                      <EyeOff className="w-4 h-4" />
                                    ) : (
                                      <Eye className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <label className="text-xs font-bold text-zinc-300">
                                  Confirmar Nueva Contraseña
                                </label>
                                <input
                                  type={showNewPwd ? "text" : "password"}
                                  value={confirmPassword}
                                  onChange={(e) => setConfirmPassword(e.target.value)}
                                  placeholder="Repite la contraseña"
                                  className="w-full bg-black border border-white/15 focus:border-white/50 rounded-xl px-4 py-2.5 text-sm text-white outline-none"
                                />
                              </div>
                            </div>
                          </div>

                          {passwordStatus && (
                            <div
                              className={cn(
                                "p-3.5 rounded-xl text-xs font-medium border",
                                passwordStatus.type === "success"
                                  ? "bg-emerald-950/40 border-emerald-500/35 text-emerald-300"
                                  : "bg-red-950/40 border-red-500/35 text-red-300"
                              )}
                            >
                              {passwordStatus.text}
                            </div>
                          )}

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={isUpdatingPassword}
                              className="accent-btn text-xs font-bold px-5 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
                            >
                              {isUpdatingPassword ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              <span>Actualizar Contraseña</span>
                            </button>
                          </div>
                        </form>

                        {/* Eliminar Cuenta */}
                        <div className="p-6 rounded-2xl bg-[#11080a] border border-red-500/30 space-y-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                              <AlertTriangle className="w-5 h-5" />
                            </div>
                            <div className="space-y-1">
                              <h4 className="text-base font-bold text-red-300">
                                Eliminar Cuenta
                              </h4>
                              <p className="text-xs text-zinc-300 leading-relaxed">
                                Esta acción es irreversible. Se borrará tu perfil, tu perfil social público, tu historial sincronizado, tus favoritos en la nube y tu cuenta de acceso.
                              </p>
                            </div>
                          </div>

                          {!showDeleteConfirm ? (
                            <button
                              type="button"
                              onClick={() => setShowDeleteConfirm(true)}
                              className="bg-red-600/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-500/40 text-xs font-bold px-5 py-2.5 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span>Eliminar mi cuenta</span>
                            </button>
                          ) : (
                            <div className="p-4 rounded-xl bg-black/50 border border-red-500/30 space-y-4">
                              <div className="space-y-1.5">
                                <label className="text-xs font-bold text-red-200">
                                  Para confirmar, escribe <span className="font-mono">ELIMINAR</span>
                                </label>
                                <input
                                  type="text"
                                  value={deleteConfirmText}
                                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                                  placeholder="ELIMINAR"
                                  className="w-full bg-black border border-red-500/35 rounded-xl px-4 py-2.5 text-sm text-white font-mono outline-none"
                                />
                              </div>

                              {hasPasswordProvider && (
                                <div className="space-y-1.5">
                                  <label className="text-xs font-bold text-zinc-300">
                                    Contraseña actual (verificación de seguridad)
                                  </label>
                                  <input
                                    type="password"
                                    value={deletePassword}
                                    onChange={(e) => setDeletePassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full bg-black border border-red-500/25 rounded-xl px-4 py-2.5 text-sm text-white outline-none"
                                  />
                                </div>
                              )}

                              {deleteError && (
                                <p className="text-xs text-red-300 bg-red-950/60 border border-red-500/35 rounded-xl p-3">
                                  {deleteError}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  onClick={handleDeleteAccount}
                                  disabled={isDeletingAccount}
                                  className="bg-red-600 hover:bg-red-500 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-50 flex items-center gap-2"
                                >
                                  {isDeletingAccount ? (
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Confirmar eliminación permanente</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDeleteConfirm(false);
                                    setDeleteConfirmText("");
                                    setDeleteError(null);
                                  }}
                                  className="px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-zinc-300 text-xs font-bold cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* SECTION 5: PRIVACIDAD Y LEGAL */}
                {activeSection === "privacy" && (
                  <div className="space-y-6 max-w-3xl">
                    <div className="space-y-1">
                      <h3 className="text-xl sm:text-2xl font-black text-white">
                        Privacidad, Historial y Legal
                      </h3>
                      <p className="text-sm text-zinc-400">
                        Controla tus datos locales de reproducción y revisa los documentos legales.
                      </p>
                    </div>

                    <div className="p-6 rounded-2xl bg-[#0c0c0f] border border-white/12 space-y-4">
                      <h4 className="text-sm font-bold text-white">
                        Historial de Reproducción Local
                      </h4>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        AuraCine guarda tu progreso de reproducción para que continúes exactamente donde lo dejaste desde el reproductor. Puedes borrar el historial local cuando quieras.
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            localStorage.removeItem("auracine_playback_progress");
                            setHistoryCleared(true);
                          }}
                          className="bg-white/8 hover:bg-white/15 border border-white/15 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer"
                        >
                          Limpiar historial de reproducción
                        </button>
                        {historyCleared && (
                          <span className="text-xs text-emerald-300 font-semibold">
                            Historial borrado
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenLegal("privacy");
                        }}
                        className="p-5 rounded-2xl bg-[#0c0c0f] hover:bg-[#141418] border border-white/12 text-left space-y-1.5 cursor-pointer transition-colors"
                      >
                        <Shield className="w-5 h-5 text-white" />
                        <p className="text-sm font-bold text-white">Política de Privacidad</p>
                        <p className="text-xs text-zinc-400">
                          Cómo protegemos tu cuenta, correo, ID y enlaces multimedia.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenLegal("terms");
                        }}
                        className="p-5 rounded-2xl bg-[#0c0c0f] hover:bg-[#141418] border border-white/12 text-left space-y-1.5 cursor-pointer transition-colors"
                      >
                        <FileText className="w-5 h-5 text-white" />
                        <p className="text-sm font-bold text-white">Términos y Condiciones</p>
                        <p className="text-xs text-zinc-400">
                          Reglas de uso de la plataforma y reproducción responsable.
                        </p>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
