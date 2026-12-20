import { useState, useEffect, useCallback } from "react";
import { patchUserProfileInCloud } from "@/src/lib/userProfileSync";

const DATA_SAVER_KEY = "auracine_data_saver";
const DATA_SAVER_EVENT = "auracine_data_saver_change";

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
  saveData?: boolean;
  addEventListener?: (type: string, cb: () => void) => void;
  removeEventListener?: (type: string, cb: () => void) => void;
}

export function readDataSaverPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(DATA_SAVER_KEY);
    if (raw !== null) return raw === "true";
    const nav = navigator as Navigator & { connection?: NetworkInfoLike };
    if (nav.connection?.saveData) return true;
    const eff = nav.connection?.effectiveType;
    return eff === "slow-2g" || eff === "2g" || eff === "3g";
  } catch {
    return false;
  }
}

export function setDataSaverPreference(enabled: boolean, syncCloud = true): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DATA_SAVER_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent(DATA_SAVER_EVENT, { detail: enabled }));
    if (syncCloud) {
      void patchUserProfileInCloud({ dataSaverEnabled: enabled });
    }
  } catch {
    // ignore
  }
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
  const [dataSaver, setDataSaverState] = useState<boolean>(() => readDataSaverPreference());

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onSaverChange = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") {
        setDataSaverState(custom.detail);
      } else {
        setDataSaverState(readDataSaverPreference());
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

  const toggleDataSaver = useCallback(() => {
    setDataSaverPreference(!readDataSaverPreference(), true);
  }, []);

  return {
    online,
    effectiveType,
    isSlowConnection,
    dataSaver,
    toggleDataSaver,
    setDataSaver: (val: boolean) => setDataSaverPreference(val, true),
  };
}
