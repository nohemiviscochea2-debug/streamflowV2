import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  AttemptLockoutTracker,
  AuthBridgeStore,
  RateLimiter,
  SecurityEventLog,
  extractBearerToken,
  hashPinScrypt,
  sanitizePlainText,
  verifyFirebaseIdToken,
  verifyPinScrypt,
} from "../server/security.ts";
import {
  constantTimeEqualString,
  decryptBridgePayload,
  encryptBridgePayload,
  generateBridgeCode,
  isValidBridgeCode,
} from "../src/lib/bridgeCrypto.ts";

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function createSignedJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = "test-kid-1",
  alg = "RS256"
): string {
  const header = toBase64Url(JSON.stringify({ alg, typ: "JWT", kid }));
  const body = toBase64Url(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(data), privateKey);
  return `${data}.${toBase64Url(sig)}`;
}

describe("verifyFirebaseIdToken (RS256)", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const projectId = "streamflow-test-project";
  const nowSec = 1_750_000_000;

  const basePayload = {
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: "user_abc_123",
    user_id: "user_abc_123",
    email: "demo@example.com",
    email_verified: true,
    iat: nowSec - 60,
    exp: nowSec + 3600,
    role: "admin",
  };

  it("accepts a valid RS256 token matching project audience, issuer, and expiry", async () => {
    const token = createSignedJwt(basePayload, privateKey);
    const verified = await verifyFirebaseIdToken(token, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.ok(verified);
    assert.equal(verified.uid, "user_abc_123");
    assert.equal(verified.email, "demo@example.com");
    assert.equal(verified.emailVerified, true);
  });

  it("rejects expired tokens", async () => {
    const token = createSignedJwt(
      { ...basePayload, exp: nowSec - 120 },
      privateKey
    );
    const verified = await verifyFirebaseIdToken(token, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.equal(verified, null);
  });

  it("rejects wrong audience", async () => {
    const token = createSignedJwt(
      { ...basePayload, aud: "other-project" },
      privateKey
    );
    const verified = await verifyFirebaseIdToken(token, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.equal(verified, null);
  });

  it("rejects wrong issuer", async () => {
    const token = createSignedJwt(
      { ...basePayload, iss: "https://evil.example.com/fake" },
      privateKey
    );
    const verified = await verifyFirebaseIdToken(token, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.equal(verified, null);
  });

  it("rejects tampered payload signature", async () => {
    const token = createSignedJwt(basePayload, privateKey);
    const [h, , s] = token.split(".");
    const tamperedBody = toBase64Url(
      JSON.stringify({ ...basePayload, sub: "attacker_uid", role: "superadmin" })
    );
    const verified = await verifyFirebaseIdToken(`${h}.${tamperedBody}.${s}`, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.equal(verified, null);
  });

  it("rejects non-RS256 alg header (e.g. none/HS256)", async () => {
    const token = createSignedJwt(basePayload, privateKey, "test-kid-1", "HS256");
    const verified = await verifyFirebaseIdToken(token, {
      projectId,
      certsOverride: { "test-kid-1": pubPem },
      nowSecOverride: nowSec,
    });
    assert.equal(verified, null);
  });

  it("extracts bearer token safely and rejects malformed headers", () => {
    const fake = "a".repeat(60);
    assert.equal(extractBearerToken(`Bearer ${fake}`), fake);
    assert.equal(extractBearerToken(`Basic ${fake}`), null);
    assert.equal(extractBearerToken("Bearer short"), null);
    assert.equal(extractBearerToken(undefined), null);
  });
});

describe("RateLimiter", () => {
  it("allows up to maxRequests inside window and blocks overflow", () => {
    const limiter = new RateLimiter(100);
    const t0 = 1_000_000;
    assert.equal(limiter.consume("u1", 2, 60_000, t0).allowed, true);
    assert.equal(limiter.consume("u1", 2, 60_000, t0 + 100).allowed, true);
    const blocked = limiter.consume("u1", 2, 60_000, t0 + 200);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
    // Different user has independent quota
    assert.equal(limiter.consume("u2", 2, 60_000, t0 + 200).allowed, true);
    // After window passes, quota recovers
    assert.equal(limiter.consume("u1", 2, 60_000, t0 + 61_000).allowed, true);
  });
});

describe("AuthBridgeStore (single-use opaque codes)", () => {
  it("creates SFB- opaque code, allows one valid consume, and blocks replay", () => {
    const store = new AuthBridgeStore(120_000);
    const t0 = 1_000_000;
    const { code, expiresInSeconds } = store.create({
      uid: "u1",
      state: "csrf-state-123",
      mode: "signin",
      idToken: "tok_demo",
      nowMs: t0,
    });
    assert.ok(code.startsWith("SFB-"));
    assert.equal(expiresInSeconds, 120);

    const first = store.consume(code, "csrf-state-123", t0 + 5_000);
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.record.uid, "u1");
    }

    // Replay must be rejected
    const replay = store.consume(code, "csrf-state-123", t0 + 6_000);
    assert.equal(replay.ok, false);
  });

  it("rejects mismatched CSRF state and expired codes", () => {
    const store = new AuthBridgeStore(120_000);
    const t0 = 2_000_000;
    const { code } = store.create({
      uid: "u2",
      state: "expected-state",
      mode: "link",
      nowMs: t0,
    });

    const wrongState = store.consume(code, "wrong-state", t0 + 1_000);
    assert.equal(wrongState.ok, false);
    if (!wrongState.ok) assert.equal(wrongState.reason, "state_mismatch");

    const expired = store.consume(code, "expected-state", t0 + 121_000);
    assert.equal(expired.ok, false);
    if (!expired.ok) assert.equal(expired.reason, "expired");
  });
});

describe("scrypt PIN hashing & AttemptLockoutTracker", () => {
  it("hashes PIN with scrypt, verifies matching PIN, and rejects wrong PIN", () => {
    const hash = hashPinScrypt("4829");
    assert.ok(hash.startsWith("scrypt$"));
    assert.equal(verifyPinScrypt("4829", hash), true);
    assert.equal(verifyPinScrypt("0000", hash), false);
    assert.equal(verifyPinScrypt("4829", "invalid-hash"), false);
  });

  it("locks account after 5 failed attempts for 15 minutes", () => {
    const tracker = new AttemptLockoutTracker(5, 15 * 60 * 1000);
    const t0 = 5_000_000;
    for (let i = 0; i < 4; i++) {
      assert.equal(tracker.recordFailure("uid_1", t0 + i).locked, false);
    }
    const fifth = tracker.recordFailure("uid_1", t0 + 10);
    assert.equal(fifth.locked, true);
    assert.equal(tracker.check("uid_1", t0 + 60_000).locked, true);
    // Unlocks after lockout window expires
    assert.equal(tracker.check("uid_1", t0 + 16 * 60 * 1000).locked, false);
  });
});

describe("SecurityEventLog & sanitizePlainText", () => {
  it("never exposes control characters or oversized text and caps ring buffer", () => {
    const cleaned = sanitizePlainText("hola\u0000mundo\u0007", 50);
    assert.equal(cleaned, "holamundo");
    const log = new SecurityEventLog(3);
    for (let i = 0; i < 5; i++) {
      log.record({ severity: "warning", category: "rate_limit", message: `evt-${i}` });
    }
    const entries = log.list();
    assert.equal(entries.length, 3);
    assert.equal(entries[0].message, "evt-4");
  });
});

describe("Encrypted Firestore auth bridge crypto (AES-GCM-256)", () => {
  it("generates strong SFB- codes, encrypts/decrypts with matching state, and blocks wrong state", async () => {
    const code = generateBridgeCode();
    assert.ok(isValidBridgeCode(code), `Invalid code format: ${code}`);
    const state = "local_csrf_state_1234567890";

    const encrypted = await encryptBridgePayload(code, state, {
      idToken: "google_id_token_sample",
      accessToken: "google_access_token_sample",
      mode: "link",
    });

    assert.equal(encrypted.stateHash.length, 64);
    assert.ok(!encrypted.ciphertext.includes("google_id_token_sample"));
    assert.equal(constantTimeEqualString(encrypted.stateHash, encrypted.stateHash), true);
    assert.equal(constantTimeEqualString(encrypted.stateHash, "0".repeat(64)), false);

    const decrypted = await decryptBridgePayload(code, state, encrypted.ciphertext, encrypted.iv);
    assert.equal(decrypted.idToken, "google_id_token_sample");
    assert.equal(decrypted.accessToken, "google_access_token_sample");
    assert.equal(decrypted.mode, "link");

    await assert.rejects(() =>
      decryptBridgePayload(code, "wrong_csrf_state_0987654321", encrypted.ciphertext, encrypted.iv)
    );
  });
});

