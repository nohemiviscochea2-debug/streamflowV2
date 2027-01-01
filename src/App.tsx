import React, { useState, useEffect, Suspense, lazy } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
  useNavigate,
  useParams,
} from "react-router-dom";
import Home from "./components/Home";
import CustomCursor from "./components/CustomCursor";
import StarfieldBackground from "./components/StarfieldBackground";
import BrandLogo from "./components/BrandLogo";
import SplashLoader from "./components/SplashLoader";
import AppUpdateBanner from "./components/AppUpdateBanner";
import GlobalTypingSound from "./components/GlobalTypingSound";
import { SeasonalCanvasOverlay } from "./components/SeasonalOverlay";
import { startSeasonalSync } from "./lib/seasonal";
import { getCatalogSnapshot, subscribeToCatalog } from "./lib/catalogCache";
import {
  isSuperAdminEmail,
  checkIsCurrentUserAdmin,
  invalidateDelegatedAdminCache,
  auth,
  getAuthErrorMessage,
} from "./lib/firebase";
import { invalidateUserProfileCache } from "./lib/userProfileSync";
import { initAccentTheme, syncAccentThemeFromCloud } from "./lib/theme";
import {
  completeGoogleBridgeInWebBrowser,
  signInOrLinkWithGoogleSmart,
} from "./lib/nativeAuth";
import { onIdTokenChanged, signOut, User } from "firebase/auth";
import { LogIn, LogOut, ArrowLeft, UserX, Copy, Check, ExternalLink } from "lucide-react";

const AdminPanel = lazy(() => import("./components/AdminPanel"));

function AdminRoute({
  user,
  authLoading,
  children,
}: {
  user: User | null;
  authLoading: boolean;
  children: React.ReactNode;
}) {
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [adminCheck, setAdminCheck] = useState<{
    loading: boolean;
    allowed: boolean;
  }>({ loading: true, allowed: false });

  useEffect(() => {
    let active = true;
    if (!user) {
      setAdminCheck({ loading: false, allowed: false });
      return;
    }
    if (isSuperAdminEmail(user.email)) {
      setAdminCheck({ loading: false, allowed: true });
      return;
    }
    setAdminCheck({ loading: true, allowed: false });
    checkIsCurrentUserAdmin(true)
      .then((res) => {
        if (active) {
          setAdminCheck({ loading: false, allowed: res.isAdmin });
        }
      })
      .catch(() => {
        if (active) {
          setAdminCheck({ loading: false, allowed: false });
        }
      });
    return () => {
      active = false;
    };
  }, [user]);

  const login = async () => {
    try {
      setIsSigningIn(true);
      setAuthError(null);
      await signInOrLinkWithGoogleSmart("signin");
    } catch (err: any) {
      console.error("Login error:", err);
      setAuthError(getAuthErrorMessage(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const logout = () => signOut(auth);

  if (authLoading || (user && adminCheck.loading)) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center relative z-10">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-2 accent-border border-t-transparent rounded-full animate-spin" />
          <span className="text-zinc-400 font-bold text-xs uppercase tracking-widest">
            Verificando permisos...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-transparent text-white relative z-10">
        <div className="relative z-10 max-w-md w-full bg-[#0a0a0c]/95 backdrop-blur-xl border border-white/12 p-8 rounded-3xl shadow-2xl text-center space-y-6">
          <div className="mx-auto flex justify-center">
            <BrandLogo size="lg" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-black tracking-tight text-white">
              Panel de Administración
            </h1>
            <p className="text-zinc-400 text-xs leading-relaxed">
              Área restringida de <span className="text-white font-bold">StreamFlow · AuraCine</span>. Inicia sesión con una cuenta administradora autorizada para gestionar películas, series, música y avisos.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-red-950/60 border border-red-800/80 text-red-200 text-xs rounded-xl text-left">
              {authError}
            </div>
          )}

          <div className="space-y-3 pt-2">
            <button
              onClick={login}
              disabled={isSigningIn}
              className="w-full flex items-center justify-center gap-3 accent-btn py-3.5 px-6 rounded-2xl font-bold text-sm transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {isSigningIn ? "Iniciando sesión..." : "Iniciar con Google"}
            </button>
            <Link
              to="/"
              className="w-full flex items-center justify-center gap-2 bg-[#111114] hover:bg-zinc-900 border border-white/12 text-zinc-300 py-3 px-6 rounded-2xl font-bold text-xs transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al Catálogo
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isAuthorized = adminCheck.allowed;

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-transparent text-white relative z-10">
        <div className="relative z-10 max-w-md w-full bg-[#0a0a0c]/95 backdrop-blur-xl border border-white/12 p-8 rounded-3xl shadow-2xl text-center space-y-6">
          <div className="w-16 h-16 bg-red-600/15 border border-red-500/35 rounded-2xl flex items-center justify-center mx-auto text-red-400">
            <UserX className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-black tracking-tight text-white">
              Acceso Restringido
            </h1>
            <p className="text-zinc-300 text-sm font-semibold">
              Esta cuenta no cuenta con permisos de administrador.
            </p>
            <div className="bg-black border border-white/10 p-3 rounded-xl text-xs space-y-1">
              <p className="text-zinc-500">Cuenta conectada:</p>
              <p className="font-mono text-zinc-200 font-bold truncate">{user.email}</p>
            </div>
            <p className="text-zinc-400 text-xs leading-relaxed pt-1">
              Solo las cuentas administradoras autorizadas pueden publicar y editar contenido en StreamFlow · AuraCine.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <button
              onClick={logout}
              className="w-full flex items-center justify-center gap-3 bg-white hover:bg-zinc-200 text-black py-3.5 px-6 rounded-2xl font-bold text-sm transition-all active:scale-95 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Cerrar sesión e intentar con otra cuenta
            </button>
            <Link
              to="/"
              className="w-full flex items-center justify-center gap-2 bg-[#111114] hover:bg-zinc-900 border border-white/12 text-zinc-300 py-3 px-6 rounded-2xl font-bold text-xs transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver a la página principal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function ApkGoogleBridgeScreen({ mode, state }: { mode: string; state?: string }) {
  const [status, setStatus] = useState<"idle" | "working" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [bridgeResult, setBridgeResult] = useState<{
    deepLink: string;
    code: string;
    email: string;
    expiresInSeconds: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const isDesktopClient =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("client") === "desktop";

  const startGoogleBridge = async () => {
    try {
      setStatus("working");
      setError(null);
      const res = await completeGoogleBridgeInWebBrowser(
        state,
        mode === "link" ? "link" : "signin"
      );
      setBridgeResult(res);
      setStatus("ready");
      if (!isDesktopClient) {
        setTimeout(() => {
          window.location.href = res.deepLink;
        }, 250);
      }
    } catch (err) {
      setStatus("error");
      setError(getAuthErrorMessage(err));
    }
  };

  const handleCopyCode = async () => {
    if (!bridgeResult) return;
    try {
      await navigator.clipboard.writeText(bridgeResult.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-white flex items-center justify-center p-4 relative z-10">
      <div className="max-w-md w-full bg-[#0a0a0c]/95 backdrop-blur-xl border border-white/12 rounded-3xl p-7 shadow-2xl space-y-6 text-center">
        <div className="mx-auto flex justify-center">
          <BrandLogo size="lg" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-black text-white">
            {mode === "link"
              ? isDesktopClient
                ? "Vincular Google en StreamFlow Windows"
                : "Vincular Google a StreamFlow"
              : isDesktopClient
              ? "Iniciar sesión en StreamFlow Windows"
              : "Iniciar sesión en StreamFlow"}
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {isDesktopClient
              ? "Autoriza tu cuenta de Google aquí, copia el código temporal SFB y pégalo dentro de Ajustes → Cuentas y Configuración en StreamFlow para Windows."
              : "Autoriza tu cuenta de Google en el navegador seguro y regresa automáticamente a la aplicación en tu celular, tablet, TV o Windows."}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs text-left">
            {error}
          </div>
        )}

        {status !== "ready" || !bridgeResult ? (
          <button
            type="button"
            onClick={startGoogleBridge}
            disabled={status === "working"}
            className="w-full py-3.5 px-6 rounded-2xl bg-white hover:bg-zinc-200 text-black font-black text-sm flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            <span>{status === "working" ? "Conectando con Google..." : "Continuar con Google"}</span>
          </button>
        ) : (
          <div className="space-y-4 text-left bg-black border border-emerald-500/30 rounded-2xl p-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-emerald-300">
                Cuenta autorizada: {bridgeResult.email || "Google"}
              </p>
              <p className="text-[11px] text-zinc-400">
                {isDesktopClient
                  ? `Copia el código de abajo y pégalo en StreamFlow para Windows (válido por ${Math.round((bridgeResult.expiresInSeconds || 120) / 60)} min, un solo uso).`
                  : `Si la app no se abrió sola, toca el botón o copia el código temporal (válido por ${Math.round((bridgeResult.expiresInSeconds || 120) / 60)} min, de un solo uso).`}
              </p>
            </div>

            {!isDesktopClient && (
              <a
                href={bridgeResult.deepLink}
                className="w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-black flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Abrir StreamFlow APK</span>
              </a>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-zinc-300">
                  {isDesktopClient
                    ? "Código temporal para Windows (SFB)"
                    : "Código de sesión para Android / TV / Windows"}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="text-[11px] font-bold text-zinc-200 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copiado" : "Copiar código"}</span>
                </button>
              </div>
              <textarea
                readOnly
                value={bridgeResult.code}
                rows={3}
                onClick={(e) => (e.currentTarget as HTMLTextAreaElement).select()}
                className="w-full bg-[#0d0d10] border border-white/15 rounded-xl p-2.5 text-[10px] font-mono text-zinc-200 outline-none resize-none"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function WatchRoute({ user }: { user: User | null }) {
  const { contentId } = useParams<{ contentId: string }>();
  return <Home user={user} initialContentId={contentId} />;
}

function AppRoutes({
  user,
  authLoading,
  logout,
}: {
  user: User | null;
  authLoading: boolean;
  logout: () => void;
}) {
  const navigate = useNavigate();
  const urlParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const apkAuthParam = urlParams?.get("apkAuth");
  const apkAuthMode = urlParams?.get("mode") || "signin";
  const apkAuthState = urlParams?.get("state") || undefined;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "A" || e.key === "a")) {
        e.preventDefault();
        navigate("/admin-portal-secure");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  if (apkAuthParam === "google") {
    return <ApkGoogleBridgeScreen mode={apkAuthMode} state={apkAuthState} />;
  }

  return (
    <div className="min-h-screen bg-transparent overflow-x-hidden text-white relative z-10">
      <Routes>
        <Route path="/" element={<Home user={user} />} />
        <Route path="/ver/:contentId" element={<WatchRoute user={user} />} />
        <Route path="/privacidad" element={<Home user={user} initialLegalTab="privacy" />} />
        <Route path="/terminos" element={<Home user={user} initialLegalTab="terms" />} />
        <Route
          path="/admin-portal-secure"
          element={
            <AdminRoute user={user} authLoading={authLoading}>
              <div className="relative bg-transparent min-h-screen">
                <header className="sticky top-0 z-40 bg-black/88 backdrop-blur-xl border-b border-white/10 px-4 md:px-8 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Link to="/" className="flex items-center gap-2.5 group shrink-0">
                      <BrandLogo size="sm" className="group-hover:scale-105 transition-transform" />
                      <span className="text-base sm:text-lg font-black tracking-tight text-white group-hover:text-zinc-200 transition-colors whitespace-nowrap">
                        StreamFlow
                      </span>
                      <span className="text-xs accent-text font-bold hidden sm:inline whitespace-nowrap">
                        · Admin
                      </span>
                    </Link>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-zinc-400 font-mono hidden md:inline-block truncate max-w-[220px]">
                      {user?.email}
                    </span>
                    <Link
                      to="/"
                      className="bg-[#111114] hover:bg-zinc-900 text-white px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-2 transition-all border border-white/12 active:scale-95 whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Ver Catálogo</span>
                      <span className="sm:hidden">Inicio</span>
                    </Link>
                    <button
                      onClick={logout}
                      title="Cerrar sesión"
                      className="bg-white/6 hover:bg-white/15 text-zinc-200 hover:text-white p-2 rounded-xl border border-white/12 transition-all active:scale-95 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </header>

                <main>
                  <Suspense
                    fallback={
                      <div className="min-h-[60vh] flex items-center justify-center">
                        <div className="w-9 h-9 border-2 accent-border border-t-transparent rounded-full animate-spin" />
                      </div>
                    }
                  >
                    <AdminPanel />
                  </Suspense>
                </main>
              </div>
            </AdminRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("AuraCine UI ErrorBoundary caught:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#0a0a0c] border border-white/12 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
            <div className="mx-auto flex justify-center">
              <BrandLogo size="lg" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-black text-white">Algo salió mal</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Ocurrió un error inesperado al cargar la interfaz de StreamFlow · AuraCine. Recarga la página para continuar.
              </p>
            </div>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 px-5 rounded-2xl bg-white hover:bg-zinc-200 text-black text-sm font-bold transition-all cursor-pointer active:scale-95"
            >
              Recargar StreamFlow
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [authLoading, setAuthLoading] = useState(true);

  const [catalogReady, setCatalogReady] = useState<boolean>(() => {
    const snap = getCatalogSnapshot();
    return !snap.isLoading || snap.items.length > 0;
  });

  useEffect(() => {
    return subscribeToCatalog((state) => {
      if (!state.isLoading || state.items.length > 0) {
        setCatalogReady(true);
      }
    });
  }, []);

  useEffect(() => {
    initAccentTheme();
    startSeasonalSync();
    let lastUid: string | null = null;
    const unsubscribe = onIdTokenChanged(auth, (u) => {
      const nextUid = u?.uid ?? null;
      if (lastUid !== nextUid) {
        invalidateUserProfileCache();
        invalidateDelegatedAdminCache();
        lastUid = nextUid;
        if (u) {
          void syncAccentThemeFromCloud();
        }
      }
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const logout = () => {
    invalidateUserProfileCache();
    invalidateDelegatedAdminCache();
    return signOut(auth);
  };

  return (
    <AppErrorBoundary>
      <div className="min-h-screen bg-black text-white relative">
        <SplashLoader ready={catalogReady} />
        <StarfieldBackground />
        <SeasonalCanvasOverlay />
        <AppUpdateBanner />
        <GlobalTypingSound />
        <CustomCursor />
        <Router>
          <AppRoutes user={user} authLoading={authLoading} logout={logout} />
        </Router>
      </div>
    </AppErrorBoundary>
  );
}
