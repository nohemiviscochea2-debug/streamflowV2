export const APP_VERSION = "27.03";
export const APP_BUILD = 2703;

const INSTALLED_VERSION_KEY = "streamflow_installed_version_v1";
const UPDATE_EVENT = "streamflow_update_available";

export interface AppUpdateInfo {
  version: string;
  build: number;
  notes?: string;
  downloadUrl?: string;
}

/**
 * Purges stale Workbox / browser caches whenever the app build version changes.
 * Fixes installed PWAs, Android APKs and Windows EXEs getting stuck on old cached bundles.
 */
export async function purgeStaleCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore
  }
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // ignore
          }
        })
      );
    }
  } catch {
    // ignore
  }
}

export function reconcileInstalledVersion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const prev = window.localStorage.getItem(INSTALLED_VERSION_KEY);
    if (prev !== APP_VERSION) {
      window.localStorage.setItem(INSTALLED_VERSION_KEY, APP_VERSION);
      if (prev) {
        void purgeStaleCaches();
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Partial<AppUpdateInfo> | null;
    if (!data || typeof data.version !== "string") return null;
    const remoteBuild = typeof data.build === "number" ? data.build : 0;
    if (remoteBuild > APP_BUILD || (remoteBuild === 0 && data.version !== APP_VERSION)) {
      const info: AppUpdateInfo = {
        version: data.version,
        build: remoteBuild || APP_BUILD + 1,
        notes: typeof data.notes === "string" ? data.notes : undefined,
        downloadUrl: typeof data.downloadUrl === "string" ? data.downloadUrl : undefined,
      };
      window.dispatchEvent(new CustomEvent<AppUpdateInfo>(UPDATE_EVENT, { detail: info }));
      return info;
    }
    return null;
  } catch {
    return null;
  }
}

export async function applyAppUpdateNow(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
  } catch {
    // ignore
  }
  await purgeStaleCaches();
  const url = new URL(window.location.href);
  url.searchParams.set("_u", String(Date.now()));
  window.location.replace(url.toString());
}

export function subscribeToAppUpdates(cb: (info: AppUpdateInfo) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<AppUpdateInfo>).detail;
    if (detail) cb(detail);
  };
  window.addEventListener(UPDATE_EVENT, handler);
  return () => window.removeEventListener(UPDATE_EVENT, handler);
}
