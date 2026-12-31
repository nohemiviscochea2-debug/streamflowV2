import crypto from "node:crypto";

export type UserRoleTier = "superadmin" | "admin" | "moderator" | "user";

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  role: UserRoleTier;
  authTime?: number;
  issuedAt?: number;
  expiresAt?: number;
  claims: Record<string, unknown>;
}

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let certCache: { certs: Record<string, string>; expiresAtMs: number } | null = null;
let certFetchInFlight: Promise<Record<string, string>> | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const m = cacheControl.match(/max-age=(\d+)/i);
  if (!m) return 3600;
  const parsed = Number(m[1]);
  if (!Number.isFinite(parsed) || parsed < 60) return 300;
  return Math.min(parsed, 86400);
}

async function fetchGoogleSecureTokenCerts(force = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!force && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }
  if (certFetchInFlight) return certFetchInFlight;

  certFetchInFlight = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(FIREBASE_CERTS_URL, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as Record<string, string>;
      const maxAgeSec = parseMaxAgeSeconds(res.headers.get("cache-control"));
      certCache = { certs: data, expiresAtMs: Date.now() + maxAgeSec * 1000 };
      return data;
    } catch (err) {
      if (certCache) return certCache.certs;
      throw err;
    } finally {
      certFetchInFlight = null;
    }
  })();

  return certFetchInFlight;
}

function base64UrlToBuffer(input: string): Buffer {
  const norm = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, "base64");
}

function resolveRoleFromClaims(claims: Record<string, unknown>): UserRoleTier {
  const rawRole = typeof claims.role === "string" ? claims.role.trim().toLowerCase() : "";
  if (claims.superadmin === true || rawRole === "superadmin") return "superadmin";
  if (claims.admin === true || rawRole === "admin") return "admin";
  if (claims.moderator === true || rawRole === "moderator") return "moderator";
  return "user";
}

export function extractBearerToken(authHeader: unknown): string | null {
  if (typeof authHeader !== "string") return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return null;
  const token = trimmed.slice(7).trim();
  if (token.length < 40 || token.length > 8192) return null;
  return token;
}

export interface VerifyTokenOptions {
  projectId: string;
  certsOverride?: Record<string, string>;
  nowSecOverride?: number;
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) using Google's public x509 certificates.
 * Works on any Firebase project (including Starter Tier) without requiring IAM service-account credentials.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyTokenOptions
): Promise<VerifiedFirebaseUser | null> {
  if (!token || !options.projectId) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;

  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString("utf8"));
  } catch {
    return null;
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    return null;
  }

  const nowSec = options.nowSecOverride ?? Math.floor(Date.now() / 1000);
  const skew = 30;
  const expectedIssuer = `https://securetoken.google.com/${options.projectId}`;

  if (payload.aud !== options.projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec - skew) return null;
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 60) return null;
  if (
    typeof payload.auth_time === "number" &&
    payload.auth_time > nowSec + 60
  ) {
    return null;
  }

  let certs: Record<string, string>;
  try {
    certs = options.certsOverride || (await fetchGoogleSecureTokenCerts(false));
  } catch {
    return null;
  }

  let certPem = certs[header.kid];
  if (!certPem && !options.certsOverride) {
    try {
      certs = await fetchGoogleSecureTokenCerts(true);
      certPem = certs[header.kid];
    } catch {
      return null;
    }
  }
  if (!certPem) return null;

  try {
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = base64UrlToBuffer(sigB64);
    if (!verifier.verify(certPem, sigBuf)) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
    role: resolveRoleFromClaims(payload),
    authTime: typeof payload.auth_time === "number" ? payload.auth_time : undefined,
    issuedAt: typeof payload.iat === "number" ? payload.iat : undefined,
    expiresAt: typeof payload.exp === "number" ? payload.exp : undefined,
    claims: payload,
  };
}

// ---------------------------------------------------------------------------
// Bounded Sliding-Window Rate Limiter
// ---------------------------------------------------------------------------

interface RateBucket {
  timestamps: number[];
}

export class RateLimiter {
  private buckets = new Map<string, RateBucket>();
  private readonly maxKeys: number;

  constructor(maxKeys = 5000) {
    this.maxKeys = maxKeys;
  }

  consume(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs = Date.now()
  ): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    if (!this.buckets.has(key) && this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey) this.buckets.delete(oldestKey);
    }

    const cutoff = nowMs - windowMs;
    const bucket = this.buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= maxRequests) {
      const oldestValid = bucket.timestamps[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestValid + windowMs - nowMs) / 1000));
      this.buckets.set(key, bucket);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    bucket.timestamps.push(nowMs);
    this.buckets.set(key, bucket);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - bucket.timestamps.length),
      retryAfterSeconds: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// One-Time Short-Lived Auth Bridge Store (Zero Tokens in URLs)
// ---------------------------------------------------------------------------

export interface AuthBridgeRecord {
  idToken?: string;
  accessToken?: string;
  state: string;
  mode: "signin" | "link";
  uid: string;
  email?: string;
  createdAtMs: number;
  expiresAtMs: number;
  used: boolean;
}

export class AuthBridgeStore {
  private records = new Map<string, AuthBridgeRecord>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 2 * 60 * 1000, maxEntries = 1000) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  private purgeExpired(nowMs = Date.now()): void {
    for (const [k, v] of this.records.entries()) {
      if (v.used || v.expiresAtMs <= nowMs) {
        this.records.delete(k);
      }
    }
  }

  create(params: {
    idToken?: string;
    accessToken?: string;
    state: string;
    mode: "signin" | "link";
    uid: string;
    email?: string;
    nowMs?: number;
  }): { code: string; expiresInSeconds: number } {
    const now = params.nowMs ?? Date.now();
    this.purgeExpired(now);

    if (this.records.size >= this.maxEntries) {
      const oldestKey = this.records.keys().next().value;
      if (oldestKey) this.records.delete(oldestKey);
    }

    const code = `SFB-${crypto.randomBytes(18).toString("base64url")}`;
    this.records.set(code, {
      idToken: params.idToken,
      accessToken: params.accessToken,
      state: params.state,
      mode: params.mode,
      uid: params.uid,
      email: params.email,
      createdAtMs: now,
      expiresAtMs: now + this.ttlMs,
      used: false,
    });

    return { code, expiresInSeconds: Math.floor(this.ttlMs / 1000) };
  }

  consume(
    code: string,
    expectedState: string,
    nowMs = Date.now()
  ):
    | { ok: true; record: Omit<AuthBridgeRecord, "used"> }
    | { ok: false; reason: "not_found" | "expired" | "used" | "state_mismatch" } {
    if (!code || typeof code !== "string") {
      return { ok: false, reason: "not_found" };
    }
    const rec = this.records.get(code.trim());
    if (!rec) {
      return { ok: false, reason: "not_found" };
    }
    if (rec.used) {
      this.records.delete(code.trim());
      return { ok: false, reason: "used" };
    }
    if (rec.expiresAtMs <= nowMs) {
      this.records.delete(code.trim());
      return { ok: false, reason: "expired" };
    }

    const a = Buffer.from(rec.state || "");
    const b = Buffer.from(expectedState || "");
    if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: "state_mismatch" };
    }

    // Single-use: burn immediately before returning
    rec.used = true;
    this.records.delete(code.trim());

    const { used: _used, ...safeRecord } = rec;
    return { ok: true, record: safeRecord };
  }
}

// ---------------------------------------------------------------------------
// Security Event Ring Buffer (Never Logs Tokens or Secrets)
// ---------------------------------------------------------------------------

export interface SecurityAlertEntry {
  id: string;
  severity: "info" | "warning" | "critical";
  category:
    | "auth_failed"
    | "rate_limit"
    | "blocked_url"
    | "bridge_invalid"
    | "pin_lockout"
    | "admin_access"
    | "media_token";
  message: string;
  uid?: string;
  ipHash?: string;
  path?: string;
  timestamp: number;
}

export class SecurityEventLog {
  private entries: SecurityAlertEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  private hashIp(ip?: string): string | undefined {
    if (!ip) return undefined;
    return crypto.createHash("sha256").update(`sf-ip::${ip}`).digest("hex").slice(0, 12);
  }

  record(event: {
    severity: "info" | "warning" | "critical";
    category: SecurityAlertEntry["category"];
    message: string;
    uid?: string;
    ip?: string;
    path?: string;
  }): void {
    const entry: SecurityAlertEntry = {
      id: crypto.randomUUID(),
      severity: event.severity,
      category: event.category,
      message: event.message.slice(0, 240),
      ...(event.uid ? { uid: event.uid.slice(0, 128) } : {}),
      ...(event.ip ? { ipHash: this.hashIp(event.ip) } : {}),
      ...(event.path ? { path: event.path.slice(0, 120) } : {}),
      timestamp: Date.now(),
    };
    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
  }

  list(limit = 100): SecurityAlertEntry[] {
    return this.entries.slice(0, Math.min(Math.max(1, limit), this.maxEntries));
  }

  summary(): { total: number; warning: number; critical: number; last24h: number } {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    let warning = 0;
    let critical = 0;
    let last24h = 0;
    for (const e of this.entries) {
      if (e.severity === "warning") warning += 1;
      if (e.severity === "critical") critical += 1;
      if (e.timestamp >= cutoff) last24h += 1;
    }
    return { total: this.entries.length, warning, critical, last24h };
  }
}

// ---------------------------------------------------------------------------
// Server-Side PIN Hashing (scrypt) & Lockout Tracking
// ---------------------------------------------------------------------------

export function hashPinScrypt(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPinScrypt(pin: string, storedHash: string): boolean {
  if (!pin || !storedHash || !storedHash.startsWith("scrypt$")) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const derived = crypto.scryptSync(pin.trim(), salt, 32);
    const stored = Buffer.from(hex, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export class AttemptLockoutTracker {
  private states = new Map<string, { failures: number; lockedUntilMs: number }>();
  private readonly maxFailures: number;
  private readonly lockoutMs: number;

  constructor(maxFailures = 5, lockoutMs = 15 * 60 * 1000) {
    this.maxFailures = maxFailures;
    this.lockoutMs = lockoutMs;
  }

  check(key: string, nowMs = Date.now()): { locked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
    const state = this.states.get(key);
    if (!state) {
      return { locked: false, retryAfterSeconds: 0, remainingAttempts: this.maxFailures };
    }
    if (state.lockedUntilMs > nowMs) {
      return {
        locked: true,
        retryAfterSeconds: Math.ceil((state.lockedUntilMs - nowMs) / 1000),
        remainingAttempts: 0,
      };
    }
    if (state.lockedUntilMs > 0 && state.lockedUntilMs <= nowMs) {
      this.states.delete(key);
      return { locked: false, retryAfterSeconds: 0, remainingAttempts: this.maxFailures };
    }
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, this.maxFailures - state.failures),
    };
  }

  recordFailure(key: string, nowMs = Date.now()): { locked: boolean; retryAfterSeconds: number } {
    const current = this.states.get(key) || { failures: 0, lockedUntilMs: 0 };
    current.failures += 1;
    if (current.failures >= this.maxFailures) {
      current.lockedUntilMs = nowMs + this.lockoutMs;
      this.states.set(key, current);
      return { locked: true, retryAfterSeconds: Math.ceil(this.lockoutMs / 1000) };
    }
    this.states.set(key, current);
    return { locked: false, retryAfterSeconds: 0 };
  }

  clear(key: string): void {
    this.states.delete(key);
  }
}

export function sanitizePlainText(input: unknown, maxLen = 500): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLen);
}
