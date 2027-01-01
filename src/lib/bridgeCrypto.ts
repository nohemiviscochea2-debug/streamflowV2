const BRIDGE_CODE_PREFIX = "SFB-";
const BRIDGE_CODE_REGEX = /^SFB-[A-Za-z0-9_-]{24,64}$/;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const norm = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
  const full = norm + pad;
  if (typeof atob === "function") {
    const binary = atob(full);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(full, "base64"));
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "Tu navegador no soporta cifrado WebCrypto para el código temporal seguro."
    );
  }
  return subtle;
}

export function generateBridgeCode(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return `${BRIDGE_CODE_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function isValidBridgeCode(code: string): boolean {
  return BRIDGE_CODE_REGEX.test(code.trim());
}

export function constantTimeEqualString(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const subtle = getSubtleCrypto();
  const encoded = new TextEncoder().encode(value);
  const digest = await subtle.digest("SHA-256", toArrayBuffer(encoded));
  return bytesToHex(new Uint8Array(digest));
}

async function deriveBridgeKey(code: string, state: string): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const material = new TextEncoder().encode(`streamflow-bridge-v1::${code}::${state}`);
  const hash = await subtle.digest("SHA-256", toArrayBuffer(material));
  return subtle.importKey("raw", hash, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export interface BridgeTokenPayload {
  idToken?: string;
  accessToken?: string;
  mode: "signin" | "link";
}

export async function encryptBridgePayload(
  code: string,
  state: string,
  payload: BridgeTokenPayload
): Promise<{ ciphertext: string; iv: string; stateHash: string }> {
  const subtle = getSubtleCrypto();
  const key = await deriveBridgeKey(code, state);
  const ivBytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(ivBytes);
  const plainBytes = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(ivBytes) },
    key,
    toArrayBuffer(plainBytes)
  );
  const stateHash = await sha256Hex(state);
  return {
    ciphertext: bytesToBase64Url(new Uint8Array(encrypted)),
    iv: bytesToBase64Url(ivBytes),
    stateHash,
  };
}

export async function decryptBridgePayload(
  code: string,
  state: string,
  ciphertext: string,
  iv: string
): Promise<BridgeTokenPayload> {
  const subtle = getSubtleCrypto();
  const key = await deriveBridgeKey(code, state);
  const ivBytes = base64UrlToBytes(iv);
  const cipherBytes = base64UrlToBytes(ciphertext);
  const decrypted = await subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(ivBytes) },
    key,
    toArrayBuffer(cipherBytes)
  );
  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as Partial<BridgeTokenPayload>;
  return {
    idToken: typeof parsed.idToken === "string" ? parsed.idToken : undefined,
    accessToken: typeof parsed.accessToken === "string" ? parsed.accessToken : undefined,
    mode: parsed.mode === "link" ? "link" : "signin",
  };
}
