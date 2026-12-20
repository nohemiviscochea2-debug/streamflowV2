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
import { getApiBaseUrl, isNativePlatform } from "@/src/lib/apiConfig";

export type ApkAuthMode = "signin" | "link";

function parseDeepLinkUrl(urlString: string): { idToken?: string; accessToken?: string; error?: string } | null {
  try {
    if (!urlString.startsWith("com.auracine.app://auth")) return null;
    const normalized = urlString.replace("com.auracine.app://auth", "https://auracine.local/auth");
    const url = new URL(normalized);
    const idToken = url.searchParams.get("idToken") || undefined;
    const accessToken = url.searchParams.get("accessToken") || undefined;
    const error = url.searchParams.get("error") || undefined;
    return { idToken, accessToken, error };
  } catch {
    return null;
  }
}

export function encodeApkAuthCode(idToken?: string, accessToken?: string): string {
  const payload = JSON.stringify({ idToken: idToken || "", accessToken: accessToken || "" });
  const encoded = btoa(unescape(encodeURIComponent(payload)));
  return `AC1:${encoded}`;
}

export function decodeApkAuthCode(rawInput: string): { idToken?: string; accessToken?: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("com.auracine.app://auth")) {
    const parsed = parseDeepLinkUrl(trimmed);
    if (parsed && (parsed.idToken || parsed.accessToken)) return parsed;
  }
  const b64 = trimmed.startsWith("AC1:") ? trimmed.slice(4).trim() : trimmed;
  try {
    const json = decodeURIComponent(escape(atob(b64)));
    const data = JSON.parse(json) as { idToken?: string; accessToken?: string };
    if (data && (data.idToken || data.accessToken)) {
      return data;
    }
  } catch {
    // Also support pasting raw Google JWT idToken directly
    if (trimmed.split(".").length === 3 && trimmed.length > 80) {
      return { idToken: trimmed };
    }
  }
  return null;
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
  onAwaitingApkBrowser?: () => void
): Promise<{ status: "signed_in" | "awaiting_browser"; userCredential?: UserCredential }> {
  // Standard Web / Desktop browser flow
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

  // Capacitor Android (Phone, Tablet & Android TV): System Browser OAuth Bridge -> Deep link back
  const baseUrl = getApiBaseUrl() || "https://streamflow.edgeone.dev";
  const bridgeUrl = `${baseUrl}/?apkAuth=google&mode=${mode}`;

  onAwaitingApkBrowser?.();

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
        resolve({ status: "awaiting_browser" });
      }
    }, 120000);

    CapApp.addListener("appUrlOpen", async ({ url }) => {
      const parsed = parseDeepLinkUrl(url);
      if (!parsed || settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      Browser.close().catch(() => {});

      if (parsed.error) {
        reject(new Error(parsed.error));
        return;
      }

      try {
        const res = await applyGoogleTokensToSession(parsed, mode);
        resolve({ status: "signed_in", userCredential: res });
      } catch (err) {
        reject(err);
      }
    }).then((h) => {
      urlHandle = h;
    });

    Browser.addListener("browserFinished", () => {
      // Give appUrlOpen 1200ms in case user redirected right as browser closed
      setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          cleanup();
          resolve({ status: "awaiting_browser" });
        }
      }, 1200);
    }).then((h) => {
      finishedHandle = h;
    });

    Browser.open({ url: bridgeUrl, presentationStyle: "popover" }).catch((err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        cleanup();
        reject(err);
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

export async function completeGoogleBridgeInWebBrowser(): Promise<{
  deepLink: string;
  code: string;
  email: string;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const idToken = credential?.idToken || "";
  const accessToken = credential?.accessToken || "";
  if (!idToken && !accessToken) {
    throw new Error("No se pudieron obtener los tokens de Google.");
  }
  const params = new URLSearchParams();
  if (idToken) params.set("idToken", idToken);
  if (accessToken) params.set("accessToken", accessToken);

  return {
    deepLink: `com.auracine.app://auth?${params.toString()}`,
    code: encodeApkAuthCode(idToken, accessToken),
    email: result.user.email || "",
  };
}
