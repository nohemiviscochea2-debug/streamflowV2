import { Browser } from "@capacitor/browser";
import { App as CapApp } from "@capacitor/app";
import {
  GoogleAuthProvider,
  signInWithPopup,
  linkWithPopup,
  signInWithCredential,
  linkWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  UserCredential,
} from "firebase/auth";
import { auth, googleProvider } from "@/src/lib/firebase";
import { apiUrl, getApiBaseUrl, isNativePlatform, isTauriDesktop } from "@/src/lib/apiConfig";
import { openExternalUrlNative } from "@/src/lib/rustBridge";

export type ApkAuthMode = "signin" | "link";

const BRIDGE_STATE_KEY = "streamflow_oauth_bridge_state";

function generateOpaqueState(): string {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

const BRIDGE_STATE_TTL_MS = 10 * 60 * 1000;

function savePendingBridgeState(state: string): void {
  const payload = JSON.stringify({ state, at: Date.now() });
  try {
    sessionStorage.setItem(BRIDGE_STATE_KEY, payload);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(BRIDGE_STATE_KEY, payload);
  } catch {
    // ignore
  }
}

function readPendingBridgeState(): string {
  const sources: Storage[] = [];
  try {
    sources.push(sessionStorage);
  } catch {
    // ignore
  }
  try {
    sources.push(localStorage);
  } catch {
    // ignore
  }
  for (const store of sources) {
    try {
      const raw = store.getItem(BRIDGE_STATE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { state?: string; at?: number };
      if (!parsed?.state || !parsed.at || Date.now() - parsed.at > BRIDGE_STATE_TTL_MS) {
        store.removeItem(BRIDGE_STATE_KEY);
        continue;
      }
      return parsed.state;
    } catch {
      // ignore
    }
  }
  return "";
}

function clearPendingBridgeState(): void {
  try {
    sessionStorage.removeItem(BRIDGE_STATE_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(BRIDGE_STATE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Parses a deep link carrying ONLY a single-use opaque bridge code & CSRF state.
 * Never accepts raw accessToken or idToken inside URLs.
 */
export function parseBridgeDeepLink(
  urlString: string
): { code?: string; state?: string; error?: string } | null {
  try {
    if (!urlString.startsWith("com.auracine.app://auth")) return null;
    const normalized = urlString.replace("com.auracine.app://auth", "https://auracine.local/auth");
    const url = new URL(normalized);
    // Explicitly ignore any raw token query parameters if injected
    const code = url.searchParams.get("code") || undefined;
    const state = url.searchParams.get("state") || undefined;
    const error = url.searchParams.get("error") || undefined;
    if (!code && !error) return null;
    return { code, state, error };
  } catch {
    return null;
  }
}

/**
 * Exchanges a single-use opaque bridge code (`SFB-...`) via server POST with CSRF state verification.
 * Tokens are never transmitted in URLs or stored in localStorage.
 */
export async function exchangeApkBridgeCode(
  rawCodeInput: string,
  stateOverride?: string
): Promise<{ idToken?: string; accessToken?: string; mode?: ApkAuthMode }> {
  const trimmed = rawCodeInput.trim();
  if (!trimmed) {
    throw new Error("Ingresa el código temporal de sesión.");
  }

  let code = trimmed;
  let state = stateOverride || readPendingBridgeState();

  if (trimmed.startsWith("com.auracine.app://auth")) {
    const parsed = parseBridgeDeepLink(trimmed);
    if (!parsed?.code) {
      throw new Error("El enlace no contiene un código temporal válido.");
    }
    code = parsed.code;
    state = parsed.state || state;
  }

  if (!code.startsWith("SFB-")) {
    throw new Error(
      "Formato de código no válido o antiguo. Por seguridad utiliza únicamente el código temporal generado por StreamFlow."
    );
  }
  if (!state) {
    throw new Error("Estado de verificación OAuth expirado. Inicia el flujo nuevamente desde la app.");
  }

  const res = await fetch(apiUrl("/api/auth/bridge/exchange"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, state }),
  });

  clearPendingBridgeState();

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Código temporal inválido, expirado o ya utilizado.");
  }

  const data = (await res.json()) as {
    ok?: boolean;
    idToken?: string;
    accessToken?: string;
    mode?: ApkAuthMode;
  };
  if (!data.idToken && !data.accessToken) {
    throw new Error("El servidor no devolvió credenciales temporales válidas.");
  }
  return data;
}

export async function applyGoogleTokensToSession(
  tokens: { idToken?: string; accessToken?: string },
  mode: ApkAuthMode = "signin"
): Promise<UserCredential> {
  if (!tokens.idToken && !tokens.accessToken) {
    throw new Error("No se recibió credencial válida de Google.");
  }
  const credential = GoogleAuthProvider.credential(
    tokens.idToken || null,
    tokens.accessToken || null
  );
  const res =
    mode === "link" && auth.currentUser
      ? await linkWithCredential(auth.currentUser, credential)
      : await signInWithCredential(auth, credential);
  await res.user.reload().catch(() => {});
  await res.user.getIdToken(true).catch(() => {});
  return res;
}

export async function signInOrLinkWithGoogleSmart(
  mode: ApkAuthMode = "signin",
  onAwaitingApkBrowser?: (bridgeUrl?: string) => void
): Promise<{
  status: "signed_in" | "awaiting_browser";
  userCredential?: UserCredential;
  bridgeUrl?: string;
}> {
  if (!isNativePlatform()) {
    if (mode === "link" && auth.currentUser) {
      const res = await linkWithPopup(auth.currentUser, googleProvider);
      await res.user.reload().catch(() => {});
      await res.user.getIdToken(true).catch(() => {});
      return { status: "signed_in", userCredential: res };
    }
    const res = await signInWithPopup(auth, googleProvider);
    await res.user.reload().catch(() => {});
    await res.user.getIdToken(true).catch(() => {});
    return { status: "signed_in", userCredential: res };
  }

  const state = generateOpaqueState();
  savePendingBridgeState(state);
  const baseUrl = getApiBaseUrl() || "https://streamflow.edgeone.dev";

  // Windows / Desktop EXE (Tauri + Rust): open OS default browser directly via Rust
  // Never call Capacitor plugins on desktop.
  if (isTauriDesktop()) {
    const desktopBridgeUrl = `${baseUrl}/?apkAuth=google&mode=${mode}&state=${encodeURIComponent(state)}&client=desktop`;
    onAwaitingApkBrowser?.(desktopBridgeUrl);
    await openExternalUrlNative(desktopBridgeUrl);
    return { status: "awaiting_browser", bridgeUrl: desktopBridgeUrl };
  }

  // Capacitor Android: pass ONLY opaque CSRF state to system browser (zero tokens in URL)
  const bridgeUrl = `${baseUrl}/?apkAuth=google&mode=${mode}&state=${encodeURIComponent(state)}`;
  onAwaitingApkBrowser?.(bridgeUrl);

  return new Promise((resolve, reject) => {
    let settled = false;
    let urlHandle: { remove: () => Promise<void> } | null = null;
    let finishedHandle: { remove: () => Promise<void> } | null = null;

    const cleanup = () => {
      urlHandle?.remove().catch(() => {});
      finishedHandle?.remove().catch(() => {});
    };

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve({ status: "awaiting_browser", bridgeUrl });
      }
    }, 120000);

    CapApp.addListener("appUrlOpen", async ({ url }) => {
      const parsed = parseBridgeDeepLink(url);
      if (!parsed || settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      Browser.close().catch(() => {});

      if (parsed.error) {
        clearPendingBridgeState();
        reject(new Error("Autorización cancelada o rechazada."));
        return;
      }

      try {
        if (!parsed.code) throw new Error("Falta código de intercambio.");
        const expectedState = readPendingBridgeState();
        if (!expectedState || parsed.state !== expectedState) {
          throw new Error("Error de validación de seguridad (state mismatch).");
        }
        const exchanged = await exchangeApkBridgeCode(parsed.code, expectedState);
        const res = await applyGoogleTokensToSession(exchanged, mode);
        resolve({ status: "signed_in", userCredential: res });
      } catch (err) {
        reject(err);
      }
    }).then((h) => {
      urlHandle = h;
    }).catch(() => {});

    Browser.addListener("browserFinished", () => {
      setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          cleanup();
          resolve({ status: "awaiting_browser", bridgeUrl });
        }
      }, 1200);
    }).then((h) => {
      finishedHandle = h;
    }).catch(() => {});

    Browser.open({ url: bridgeUrl, presentationStyle: "popover" }).catch(() => {
      // Allow manual completion via copied link / SFB code on devices without Custom Tabs (e.g. Android TV)
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        cleanup();
        resolve({ status: "awaiting_browser", bridgeUrl });
      }
    });
  });
}

export async function signInWithEmailSmart(
  email: string,
  password: string
): Promise<UserCredential> {
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function registerWithEmailSmart(
  email: string,
  password: string,
  displayName?: string
): Promise<UserCredential> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, {
      displayName: displayName.trim().slice(0, 60),
    });
  }
  return cred;
}

/**
 * Browser side of APK OAuth bridge: signs in via popup, sends tokens directly to backend
 * over HTTPS POST to mint a single-use 2-minute opaque code, and returns ONLY that code.
 */
export async function completeGoogleBridgeInWebBrowser(
  incomingState?: string,
  mode: ApkAuthMode = "signin"
): Promise<{
  deepLink: string;
  code: string;
  email: string;
  expiresInSeconds: number;
}> {
  const state =
    incomingState && /^[a-zA-Z0-9_-]{12,128}$/.test(incomingState)
      ? incomingState
      : generateOpaqueState();

  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const idToken = credential?.idToken || "";
  const accessToken = credential?.accessToken || "";
  const firebaseIdToken = await result.user.getIdToken(true);

  if (!idToken && !accessToken) {
    throw new Error("No se pudieron obtener las credenciales temporales de Google.");
  }

  const res = await fetch(apiUrl("/api/auth/bridge/create"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${firebaseIdToken}`,
    },
    body: JSON.stringify({ idToken, accessToken, state, mode }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "No se pudo generar el código temporal de sesión.");
  }

  const payload = (await res.json()) as { code: string; expiresInSeconds: number };
  const params = new URLSearchParams({ code: payload.code, state });

  return {
    deepLink: `com.auracine.app://auth?${params.toString()}`,
    code: payload.code,
    email: result.user.email || "",
    expiresInSeconds: payload.expiresInSeconds || 120,
  };
}
