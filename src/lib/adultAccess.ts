import { auth } from "@/src/lib/firebase";
import { apiUrl } from "@/src/lib/apiConfig";
import { loadUserProfileFromCloud, patchUserProfileInCloud } from "@/src/lib/userProfileSync";
import { ContentItem } from "@/src/types";

const ADULT_EVENT = "auracine_adult_change";
const STORAGE_PREFIX = "auracine_adult_access_v2";

export interface AdultAccessState {
  unlocked: boolean;
  ageVerified: boolean;
  birthYear: number | null;
  pinHash: string;
  blurCovers: boolean;
}

const DEFAULT_STATE: AdultAccessState = {
  unlocked: false,
  ageVerified: false,
  birthYear: null,
  pinHash: "",
  blurCovers: true,
};

function getStorageKey(uid?: string | null): string {
  const activeUid = uid ?? auth.currentUser?.uid;
  return activeUid ? `${STORAGE_PREFIX}_${activeUid}` : STORAGE_PREFIX;
}

export function isAdultCategory(category?: string | null): boolean {
  if (!category) return false;
  const norm = category.trim().toLowerCase();
  return norm === "adulto" || norm === "+18" || norm === "adultos" || norm === "18+";
}

export function isAdultContentItem(item?: Pick<ContentItem, "category" | "tags"> | null): boolean {
  if (!item) return false;
  if (isAdultCategory(item.category)) return true;
  if (Array.isArray(item.tags)) {
    return item.tags.some((t) => isAdultCategory(t));
  }
  return false;
}

export function readAdultAccessState(): AdultAccessState {
  if (typeof window === "undefined") return { ...DEFAULT_STATE };
  try {
    // Strictly isolate per account UID — never fall back to a shared base key
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      unlocked: Boolean(parsed.unlocked) && Boolean(parsed.ageVerified) && Boolean(parsed.pinHash),
      ageVerified: Boolean(parsed.ageVerified),
      birthYear: typeof parsed.birthYear === "number" ? parsed.birthYear : null,
      pinHash: typeof parsed.pinHash === "string" ? parsed.pinHash : "",
      blurCovers: typeof parsed.blurCovers === "boolean" ? parsed.blurCovers : true,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function writeAdultAccessState(next: AdultAccessState, syncCloud = true): void {
  if (typeof window === "undefined") return;
  try {
    // Store only under the active account-scoped key (no cross-account leakage)
    localStorage.setItem(getStorageKey(), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(ADULT_EVENT, { detail: next }));
  if (syncCloud) {
    void syncAdultStateToCloud(next);
  }
}

async function syncAdultStateToCloud(state: AdultAccessState): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const patch: {
    adultUnlocked: boolean;
    adultAgeVerified: boolean;
    adultPinHash: string;
    adultBirthYear?: number;
  } = {
    adultUnlocked: state.unlocked,
    adultAgeVerified: state.ageVerified,
    adultPinHash: state.pinHash.slice(0, 160),
  };
  if (
    typeof state.birthYear === "number" &&
    state.birthYear >= 1900 &&
    state.birthYear <= 2020
  ) {
    patch.adultBirthYear = state.birthYear;
  }
  await patchUserProfileInCloud(patch);
}

export async function loadAdultAccessFromCloud(): Promise<AdultAccessState> {
  const user = auth.currentUser;
  const local = readAdultAccessState();
  if (!user) return local;
  try {
    const data = await loadUserProfileFromCloud();
    if (data) {
      const hasCloud =
        typeof data.adultPinHash === "string" ||
        typeof data.adultAgeVerified === "boolean";
      if (hasCloud) {
        const merged: AdultAccessState = {
          ageVerified: Boolean(data.adultAgeVerified ?? local.ageVerified),
          birthYear:
            typeof data.adultBirthYear === "number"
              ? data.adultBirthYear
              : local.birthYear,
          pinHash:
            typeof data.adultPinHash === "string" && data.adultPinHash.length > 0
              ? data.adultPinHash
              : local.pinHash,
          unlocked: Boolean(data.adultUnlocked) && Boolean(data.adultAgeVerified),
          blurCovers: local.blurCovers,
        };
        merged.unlocked = merged.unlocked && Boolean(merged.pinHash) && merged.ageVerified;
        writeAdultAccessState(merged, false);
        return merged;
      }
    }
  } catch {
    // Graceful offline fallback
  }
  return local;
}

export function subscribeToAdultAccess(
  cb: (state: AdultAccessState) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb(readAdultAccessState());
  window.addEventListener(ADULT_EVENT, handler);
  return () => window.removeEventListener(ADULT_EVENT, handler);
}

/**
 * Pure-JS SHA-256 fallback in case crypto.subtle is unavailable (e.g. non-HTTPS localhost IP)
 */
function sha256FallbackHex(input: string): string {
  const utf8 = unescape(encodeURIComponent(input));
  const bytes: number[] = [];
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i));

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

  const W = new Array<number>(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] =
        (bytes[i + t * 4] << 24) |
        (bytes[i + t * 4 + 1] << 16) |
        (bytes[i + t * 4 + 2] << 8) |
        bytes[i + t * 4 + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

async function hashSecretWithSalt(secret: string, salt: string): Promise<string> {
  const payload = `auracine_18+::${salt}::${secret}`;
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const encoded = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest("SHA-256", encoded);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return `${salt}:${hex}`;
    }
  } catch {
    // Use fallback below
  }
  return `${salt}:${sha256FallbackHex(payload)}`;
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Last-resort deterministic fallback only in ancient non-WebCrypto environments
  return `${Date.now().toString(16)}fallback`;
}

async function createSecurePinHash(cleanSecret: string): Promise<string> {
  const user = auth.currentUser;
  if (user) {
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(apiUrl("/api/adult/hash-pin"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ pin: cleanSecret }),
      });
      if (res.ok) {
        const data = (await res.json()) as { pinHash?: string };
        if (data.pinHash && data.pinHash.startsWith("scrypt$")) {
          return data.pinHash;
        }
      }
    } catch {
      // Fallback to CSPRNG-salted SHA-256 only when backend is offline
    }
  }
  return hashSecretWithSalt(cleanSecret, generateSalt());
}

export function validateAdultBirthDate(birthDateStr: string): {
  valid: boolean;
  age: number;
  birthYear: number | null;
  error?: string;
} {
  if (!birthDateStr) {
    return { valid: false, age: 0, birthYear: null, error: "Selecciona tu fecha de nacimiento." };
  }
  const parts = birthDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return { valid: false, age: 0, birthYear: null, error: "Fecha de nacimiento no válida." };
  }
  const [year, month, day] = parts;
  if (year < 1900 || year > new Date().getFullYear()) {
    return { valid: false, age: 0, birthYear: null, error: "Ingresa un año de nacimiento válido." };
  }

  const today = new Date();
  const dob = new Date(year, month - 1, day);
  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) {
    return { valid: false, age: 0, birthYear: null, error: "Fecha de nacimiento no válida." };
  }

  let age = today.getFullYear() - year;
  const mDiff = today.getMonth() - (month - 1);
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < day)) {
    age--;
  }

  if (age < 18) {
    return {
      valid: false,
      age,
      birthYear: year,
      error: "Debes tener 18 años o más para activar la categoría Adulto.",
    };
  }
  return { valid: true, age, birthYear: year };
}

export async function verifyAdultPin(pinOrPwd: string): Promise<boolean> {
  const state = readAdultAccessState();
  const clean = pinOrPwd.trim();
  if (!state.pinHash || !clean) return false;

  // Prefer server-side constant-time scrypt verification with brute-force lockout
  if (state.pinHash.startsWith("scrypt$")) {
    const user = auth.currentUser;
    if (!user) return false;
    const idToken = await user.getIdToken().catch(() => null);
    if (!idToken) return false;
    const res = await fetch(apiUrl("/api/adult/verify-pin"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ pin: clean, storedHash: state.pinHash }),
    });
    if (res.status === 429) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Demasiados intentos fallidos. Intenta más tarde.");
    }
    if (!res.ok) return false;
    const data = (await res.json()) as { valid?: boolean };
    return Boolean(data.valid);
  }

  // Legacy client-hashed PIN compatibility (upgraded on next PIN change)
  const [salt, storedHash] = state.pinHash.split(":");
  if (!salt || !storedHash) return false;
  const computed = await hashSecretWithSalt(clean, salt);
  return computed === state.pinHash;
}

export async function setupAndUnlockAdultMode(params: {
  birthDate?: string;
  pinOrPassword: string;
}): Promise<{ ok: boolean; error?: string; state?: AdultAccessState }> {
  const current = readAdultAccessState();
  const cleanSecret = params.pinOrPassword.trim();

  if (cleanSecret.length < 4) {
    return {
      ok: false,
      error: "Tu PIN o contraseña +18 debe tener al menos 4 caracteres.",
    };
  }

  let birthYear = current.birthYear;
  let ageVerified = current.ageVerified;

  if (!ageVerified || params.birthDate) {
    const check = validateAdultBirthDate(params.birthDate || "");
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    birthYear = check.birthYear;
    ageVerified = true;
  }

  const pinHash = await createSecurePinHash(cleanSecret);

  const next: AdultAccessState = {
    unlocked: true,
    ageVerified,
    birthYear,
    pinHash,
    blurCovers: current.blurCovers,
  };
  writeAdultAccessState(next, true);
  return { ok: true, state: next };
}

export async function unlockAdultModeWithPin(params: {
  pinOrPassword: string;
  birthDate?: string;
}): Promise<{ ok: boolean; error?: string; state?: AdultAccessState }> {
  const current = readAdultAccessState();
  if (!current.pinHash) {
    return setupAndUnlockAdultMode(params);
  }

  let birthYear = current.birthYear;
  let ageVerified = current.ageVerified;
  if (!ageVerified) {
    const check = validateAdultBirthDate(params.birthDate || "");
    if (!check.valid) {
      return { ok: false, error: check.error };
    }
    birthYear = check.birthYear;
    ageVerified = true;
  }

  const valid = await verifyAdultPin(params.pinOrPassword);
  if (!valid) {
    return { ok: false, error: "PIN o contraseña +18 incorrecta." };
  }

  const next: AdultAccessState = {
    unlocked: true,
    ageVerified,
    birthYear,
    pinHash: current.pinHash,
    blurCovers: current.blurCovers,
  };
  writeAdultAccessState(next, true);
  return { ok: true, state: next };
}

export async function changeAdultPin(params: {
  currentPin: string;
  newPin: string;
}): Promise<{ ok: boolean; error?: string }> {
  const current = readAdultAccessState();
  if (current.pinHash) {
    const ok = await verifyAdultPin(params.currentPin);
    if (!ok) {
      return { ok: false, error: "La contraseña o PIN +18 actual es incorrecta." };
    }
  }
  const cleanNew = params.newPin.trim();
  if (cleanNew.length < 4) {
    return { ok: false, error: "El nuevo PIN o contraseña +18 debe tener al menos 4 caracteres." };
  }
  const pinHash = await createSecurePinHash(cleanNew);
  const next: AdultAccessState = {
    ...current,
    pinHash,
  };
  writeAdultAccessState(next, true);
  return { ok: true };
}

export function lockAdultMode(): AdultAccessState {
  const current = readAdultAccessState();
  const next: AdultAccessState = {
    ...current,
    unlocked: false,
  };
  writeAdultAccessState(next, true);
  return next;
}

export function toggleAdultBlurCovers(nextBlur?: boolean): AdultAccessState {
  const current = readAdultAccessState();
  const next: AdultAccessState = {
    ...current,
    blurCovers: typeof nextBlur === "boolean" ? nextBlur : !current.blurCovers,
  };
  writeAdultAccessState(next, false);
  return next;
}
