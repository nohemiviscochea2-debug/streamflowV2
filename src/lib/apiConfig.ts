export function isTauriDesktop(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: { invoke?: unknown } }).__TAURI_INTERNALS__
  );
}

export function isNativePlatform(): boolean {
  if (typeof window === "undefined") return false;
  if (isTauriDesktop()) return true;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const proto = window.location?.protocol || "";
  return proto === "capacitor:" || proto === "tauri:" || proto === "file:";
}

export const DEFAULT_BRIDGE_WEB_URL =
  "https://ais-pre-qtmqoc3da2mptuanvzvg5u-915008182.us-east1.run.app";

/**
 * Resolves the secure backend proxy URL so ALL API keys stay strictly server-side:
 * - If VITE_API_BASE_URL is configured, always use it.
 * - On native APK/EXE shells, route to the live backend proxy.
 * - On static custom domains (e.g. streamflow.edgeone.dev) where there is no local /api server,
 *   automatically route to the origin-locked backend proxy instead of hitting a 404.
 * - On local dev or the backend's own *.run.app origin, use same-origin relative /api/* paths.
 */
export function getApiBaseUrl(): string {
  const configured = (import.meta.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (isNativePlatform()) {
    return DEFAULT_BRIDGE_WEB_URL;
  }
  if (typeof window !== "undefined") {
    const host = (window.location?.hostname || "").toLowerCase();
    const isBackendHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".run.app") ||
      host.endsWith(".aistudio.google.com");
    if (!isBackendHost && host.includes(".")) {
      return DEFAULT_BRIDGE_WEB_URL;
    }
  }
  return "";
}

export function getBridgeWebUrl(): string {
  const configured = (import.meta.env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured && configured !== "https://streamflow.edgeone.dev") {
    return configured;
  }
  if (typeof window !== "undefined" && !isNativePlatform() && window.location?.origin?.startsWith("http")) {
    return window.location.origin;
  }
  return DEFAULT_BRIDGE_WEB_URL;
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}
