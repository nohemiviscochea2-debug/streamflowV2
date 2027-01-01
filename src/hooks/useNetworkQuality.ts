import { useState, useEffect, useCallback } from "react";
import { patchUserProfileInCloud } from "@/src/lib/userProfileSync";

export type NetworkMode = "auto" | "saver" | "ultra";

const DATA_SAVER_KEY = "auracine_data_saver";
const NETWORK_MODE_KEY = "auracine_network_mode_v1";
const DATA_SAVER_EVENT = "auracine_data_saver_change";

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
  saveData?: boolean;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
}

export function readNetworkMode(): NetworkMode {
  if (typeof window === "undefined") return "auto";
  try {
    const mode = localStorage.getItem(NETWORK_MODE_KEY);
    if (mode === "auto" || mode === "saver" || mode === "ultra") return mode;
    const raw = localStorage.getItem(DATA_SAVER_KEY);
    if (raw === "true") return "saver";
    if (raw === "false") return "auto";
    const nav = navigator as Navigator & { connection?: NetworkInfoLike };
    const eff = nav.connection?.effectiveType;
    if (eff === "slow-2g" || eff === "2g") return "ultra";
    if (nav.connection?.saveData || eff === "3g") return "saver";
    return "auto";
  } catch {
    return "auto";
  }
}

export function readDataSaverPreference(): boolean {
  return readNetworkMode() !== "auto";
}

export function setNetworkModePreference(mode: NetworkMode, syncCloud = true): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(NETWORK_MODE_KEY, mode);
    localStorage.setItem(DATA_SAVER_KEY, String(mode !== "auto"));
    window.dispatchEvent(new CustomEvent<NetworkMode>(DATA_SAVER_EVENT, { detail: mode }));
    if (syncCloud) {
      void patchUserProfileInCloud({ dataSaverEnabled: mode !== "auto" });
    }
  } catch {
    // ignore
  }
}

export function setDataSaverPreference(enabled: boolean, syncCloud = true): void {
  setNetworkModePreference(enabled ? "saver" : "auto", syncCloud);
}

export function useNetworkQuality() {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [effectiveType, setEffectiveType] = useState<string>(() => {
    if (typeof navigator === "undefined") return "4g";
    const nav = navigator as Navigator & { connection?: NetworkInfoLike };
    return nav.connection?.effectiveType || "4g";
  });
  const [networkMode, setNetworkModeState] = useState<NetworkMode>(() => readNetworkMode());

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onSaverChange = (e: Event) => {
      const custom = e as CustomEvent<NetworkMode | boolean>;
      if (custom.detail === "auto" || custom.detail === "saver" || custom.detail === "ultra") {
        setNetworkModeState(custom.detail);
      } else {
        setNetworkModeState(readNetworkMode());
      }
    };

    const nav = navigator as Navigator & { connection?: NetworkInfoLike };
    const conn = nav.connection;
    const onConnChange = () => {
      if (conn?.effectiveType) {
        setEffectiveType(conn.effectiveType);
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener(DATA_SAVER_EVENT, onSaverChange);
    conn?.addEventListener?.("change", onConnChange);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(DATA_SAVER_EVENT, onSaverChange);
      conn?.removeEventListener?.("change", onConnChange);
    };
  }, []);

  const isSlowConnection =
    !online ||
    effectiveType === "slow-2g" ||
    effectiveType === "2g" ||
    effectiveType === "3g";

  const dataSaver = networkMode !== "auto";

  const toggleDataSaver = useCallback(() => {
    const cur = readNetworkMode();
    const next: NetworkMode = cur === "auto" ? "saver" : cur === "saver" ? "ultra" : "auto";
    setNetworkModePreference(next, true);
  }, []);

  return {
    online,
    effectiveType,
    isSlowConnection,
    networkMode,
    dataSaver,
    toggleDataSaver,
    setNetworkMode: (mode: NetworkMode) => setNetworkModePreference(mode, true),
    setDataSaver: (val: boolean) => setDataSaverPreference(val, true),
  };
}
