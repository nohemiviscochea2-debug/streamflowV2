import { isTauriDesktop } from "@/src/lib/apiConfig";

export interface NativeSystemInfo {
  os: string;
  arch: string;
  appId: string;
  runtime: "tauri-rust" | "web";
}

export interface NativeMediaCheckResult {
  allowed: boolean;
  reason: string;
  host?: string;
}

type TauriInvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getTauriInvoke(): TauriInvokeFn | null {
  if (!isTauriDesktop()) return null;
  const win = window as unknown as {
    __TAURI_INTERNALS__?: { invoke?: TauriInvokeFn };
  };
  return typeof win.__TAURI_INTERNALS__?.invoke === "function"
    ? win.__TAURI_INTERNALS__.invoke
    : null;
}

/**
 * Returns native OS/runtime metadata powered by Rust when running in the Windows/Desktop executable.
 */
export async function getNativeSystemInfo(): Promise<NativeSystemInfo> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<NativeSystemInfo>("get_native_system_info");
  }
  return {
    os: typeof navigator !== "undefined" ? navigator.platform || "web" : "web",
    arch: "browser",
    appId: "com.auracine.app",
    runtime: "web",
  };
}

/**
 * Validates whether a media URL is safe (blocks private SSRF IPs & dangerous schemes) via Rust.
 */
export async function validateMediaUrlNative(url: string): Promise<NativeMediaCheckResult> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<NativeMediaCheckResult>("validate_media_url", { url });
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { allowed: false, reason: "Protocolo no permitido." };
    }
    return { allowed: true, reason: "OK", host: parsed.hostname };
  } catch {
    return { allowed: false, reason: "URL no válida." };
  }
}

/**
 * Checks whether a media source qualifies for direct authorized offline download via Rust.
 */
export async function evaluateOfflineSourceNative(url: string): Promise<NativeMediaCheckResult> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<NativeMediaCheckResult>("evaluate_offline_source", { url });
  }
  return { allowed: false, reason: "Validación local web aplicada." };
}

/**
 * Computes a SHA-256 hex digest using the native Rust backend when available, or Web Crypto.
 */
export async function computeSha256HexNative(input: string): Promise<string> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<string>("compute_sha256_hex", { input });
  }
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hash = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return "";
}

/**
 * Strips control characters and truncates plain text using Rust when running in the desktop executable.
 */
export async function sanitizePlainTextNative(input: string, maxLen = 500): Promise<string> {
  const invoke = getTauriInvoke();
  if (invoke) {
    return invoke<string>("sanitize_plain_text", { input, maxLen });
  }
  return input.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

/**
 * Opens an authorized HTTPS URL in the OS default browser via Rust when running on desktop.
 */
export async function openExternalUrlNative(url: string): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    return await invoke<boolean>("open_external_url", { url });
  } catch {
    return false;
  }
}

