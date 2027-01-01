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
import { doc, deleteDoc, getDocFromServer, setDoc } from "firebase/firestore";
import { auth, db, googleProvider } from "@/src/lib/firebase";
import { apiUrl, getBridgeWebUrl, isNativePlatform, isTauriDesktop } from "@/src/lib/apiConfig";
import { openExternalUrlNative } from "@/src/lib/rustBridge";
import {
  constantTimeEqualString,
  decryptBridgePayload,
  encryptBridgePayload,
  generateBridgeCode,
  isValidBridgeCode,
  sha256Hex,
} from "@/src/lib/bridgeCrypto";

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

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 6000
): Promise<{ res: Response; isJson: boolean; body: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const isJson = ct.includes("application/json");
    const body = isJson ? ((await res.json().catch(() => ({}))) as Record<string, unknown>) : {};
    return { res, isJson, body };
  } finally {
    clearTimeout(timer);
  }
}

async function createFirestoreBridgeCode(params: {
  uid: string;
  idToken?: string;
  accessToken?: string;
  state: string;
  mode: ApkAuthMode;
}): Promise<{ code: string; expiresInSeconds: number }> {
  const code = generateBridgeCode();
  const ttlSeconds = 300;
  const expiresAtMs = Date.now() + ttlSeconds * 1000;
  const { ciphertext, iv, stateHash } = await encryptBridgePayload(code, params.state, {
    idToken: params.idToken,
    accessToken: params.accessToken,
    mode: params.mode,
  });

  await setDoc(doc(db, "auth_bridge", code), {
    uid: params.uid,
    stateHash,
    mode: params.mode,
    ciphertext,
    iv,
    expiresAtMs,
  });

  return { code, expiresInSeconds: ttlSeconds };
}

async function consumeFirestoreBridgeCode(
  code: string,
  state: string
): Promise<{ idToken?: string; accessToken?: string; mode?: ApkAuthMode }> {
  if (!isValidBridgeCode(code)) {
    throw new Error(
      "Formato de código no válido o antiguo. Solicita un nuevo código temporal desde StreamFlow."
    );
  }
  const ref = doc(db, "auth_bridge", code);
  const snap = await getDocFromServer(ref);
  if (!snap.exists()) {
    throw new Error("Código temporal inválido, expirado o ya utilizado.");
  }

  const data = snap.data() as {
    stateHash?: string;
    mode?: ApkAuthMode;
    ciphertext?: string;
    iv?: string;
    expiresAtMs?: number;
  };

  if (!data.expiresAtMs || data.expiresAtMs <= Date.now()) {
    await deleteDoc(ref).catch(() => {});
    throw new Error("El código temporal expiró. Genera uno nuevo desde la app.");
  }

  const expectedHash = await sha256Hex(state);
  if (
    typeof data.stateHash !== "string" ||
    !constantTimeEqualString(data.stateHash, expectedHash)
  ) {
    throw new Error(
      "Error de verificación de seguridad: el código no coincide con esta sesión. Vuelve a iniciar el proceso desde la app."
    );
  }

  // Decrypt first so malformed payload doesn't mask the real error, then burn immediately
  if (!data.ciphertext || !data.iv) {
    await deleteDoc(ref).catch(() => {});
    throw new Error("El código temporal está incompleto. Solicita uno nuevo.");
  }

  const payload = await decryptBridgePayload(code, state, data.ciphertext, data.iv);
  await deleteDoc(ref).catch(() => {});

  if (!payload.idToken && !payload.accessToken) {
    throw new Error("El código temporal no contenía credenciales válidas.");
  }
  return {
    idToken: payload.idToken,
    accessToken: payload.accessToken,
    mode: payload.mode || data.mode || "signin",
  };
}

/**
 * Exchanges a single-use opaque bridge code (`SFB-...`) via server POST with CSRF state verification,
 * falling back transparently to the AES-GCM-256 encrypted single-use Firestore bridge.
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

  // 1. Try AES-GCM-256 encrypted single-use Firestore bridge first (works identically on Windows EXE, APK & custom domains)
  let firestoreErrorMsg = "";
  try {
    const payload = await consumeFirestoreBridgeCode(code, state);
    clearPendingBridgeState();
    return payload;
  } catch (fsErr) {
    const rawMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
    if (
      rawMsg.includes("verificación de seguridad") ||
      rawMsg.includes("expiró") ||
      rawMsg.includes("incompleto") ||
      rawMsg.includes("credenciales válidas") ||
      rawMsg.includes("Formato de código")
    ) {
      throw new Error(rawMsg);
    }
    firestoreErrorMsg =
      rawMsg.includes("permission-denied") || rawMsg.includes("Missing or insufficient permissions")
        ? "El código temporal ya expiró o fue utilizado. Genera uno nuevo desde el navegador."
        : rawMsg;
  }

  // 2. Fallback: Express backend exchange (for codes minted by server memory)
  try {
    const { res, isJson, body } = await fetchJsonWithTimeout(
      apiUrl("/api/auth/bridge/exchange"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, state }),
      }
    );

    if (res.ok && isJson && (body.idToken || body.accessToken)) {
      clearPendingBridgeState();
      return {
        idToken: typeof body.idToken === "string" ? body.idToken : undefined,
        accessToken: typeof body.accessToken === "string" ? body.accessToken : undefined,
        mode: body.mode === "link" ? "link" : "signin",
      };
    }

    if (res.status === 400 && isJson && typeof body.error === "string") {
      throw new Error(body.error);
    }
  } catch (apiErr) {
    const apiMsg = apiErr instanceof Error ? apiErr.message : "";
    if (apiMsg && !apiMsg.toLowerCase().includes("abort") && !apiMsg.toLowerCase().includes("fetch")) {
      throw new Error(apiMsg);
    }
  }

  throw new Error(
    firestoreErrorMsg || "Código temporal inválido, expirado o ya utilizado. Genera uno nuevo."
  );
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
  const baseUrl = getBridgeWebUrl();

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

  // 1. Primary: AES-GCM-256 encrypted single-use Firestore bridge (works reliably across dev, pre, custom domain, Windows EXE & Android APK)
  let fsErrorDetail = "";
  try {
    const created = await createFirestoreBridgeCode({
      uid: result.user.uid,
      idToken: idToken || undefined,
      accessToken: accessToken || undefined,
      state,
      mode,
    });
    const params = new URLSearchParams({ code: created.code, state });
    return {
      deepLink: `com.auracine.app://auth?${params.toString()}`,
      code: created.code,
      email: result.user.email || "",
      expiresInSeconds: created.expiresInSeconds,
    };
  } catch (fsErr) {
    const rawMsg = fsErr instanceof Error ? fsErr.message : String(fsErr);
    fsErrorDetail =
      rawMsg.includes("permission-denied") || rawMsg.includes("Missing or insufficient permissions")
        ? "No se pudo guardar el código temporal por permisos o reloj desincronizado."
        : rawMsg;
  }

  // 2. Fallback: Express backend bridge
  try {
    const { res, isJson, body } = await fetchJsonWithTimeout(
      apiUrl("/api/auth/bridge/create"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firebaseIdToken}`,
        },
        body: JSON.stringify({ idToken, accessToken, state, mode }),
      }
    );

    if (res.ok && isJson && typeof body.code === "string" && body.code.startsWith("SFB-")) {
      const expiresInSeconds =
        typeof body.expiresInSeconds === "number" ? body.expiresInSeconds : 120;
      const params = new URLSearchParams({ code: body.code, state });
      return {
        deepLink: `com.auracine.app://auth?${params.toString()}`,
        code: body.code,
        email: result.user.email || "",
        expiresInSeconds,
      };
    }

    const apiErrorDetail =
      (isJson && typeof body.error === "string" ? body.error : "") || `HTTP ${res.status}`;
    throw new Error(
      `No se pudo generar el código temporal de sesión (${apiErrorDetail || fsErrorDetail}).`
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : fsErrorDetail;
    throw new Error(
      errMsg.includes("No se pudo generar")
        ? errMsg
        : `No se pudo generar el código temporal de sesión (${fsErrorDetail || errMsg}).`
    );
  }
}
