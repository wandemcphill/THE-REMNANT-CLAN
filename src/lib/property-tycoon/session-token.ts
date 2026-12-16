import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Server-issued, short-lived seat session tokens.
 *
 * A token binds {roomId, userId, nonce, expiry} with an HMAC. Only the SHA-256 hash of the
 * current token is stored on the seat row, so (a) the database never holds a usable token,
 * (b) issuing a new token (reconnect / second tab) invalidates the previous one, and
 * (c) a token for one seat can never be replayed on another seat or room.
 * The token complements — never replaces — the Supabase auth session: an action needs both.
 */

export const SEAT_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

export function getTokenSecret(): string {
  const secret = process.env.TRC_PROPERTY_TYCOON_SESSION_SECRET || process.env.TRC_ARENA_RNG_SALT;
  if (!secret || secret.length < 16) {
    throw new Error(
      "TRC_PROPERTY_TYCOON_SESSION_SECRET (>=16 chars) is required to issue Property Tycoon session tokens"
    );
  }
  return secret;
}

function sign(secret: string, body: string): string {
  return b64url(createHmac("sha256", secret).update(body).digest());
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface IssuedSeatToken {
  token: string;
  tokenHash: string;
  expiresAtMs: number;
}

export function issueSeatToken(
  input: { roomId: string; userId: string; nowMs: number; ttlMs?: number },
  secret = getTokenSecret()
): IssuedSeatToken {
  const expiresAtMs = input.nowMs + (input.ttlMs ?? SEAT_TOKEN_TTL_MS);
  const nonce = b64url(randomBytes(16));
  const body = `${input.roomId}.${input.userId}.${expiresAtMs}.${nonce}`;
  const token = `${b64url(Buffer.from(body))}.${sign(secret, body)}`;
  return { token, tokenHash: hashToken(token), expiresAtMs };
}

export type SeatTokenCheck =
  | { ok: true }
  | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "wrong_seat" | "revoked" };

export function verifySeatToken(
  token: string | null | undefined,
  expected: { roomId: string; userId: string; storedHash: string | null; storedExpiresMs: number | null; nowMs: number },
  secret = getTokenSecret()
): SeatTokenCheck {
  if (!token || typeof token !== "string" || token.length > 600) return { ok: false, reason: "malformed" };
  const dot = token.indexOf(".");
  if (dot <= 0) return { ok: false, reason: "malformed" };
  let body: string;
  try {
    body = Buffer.from(token.slice(0, dot), "base64url").toString("utf8");
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const sig = token.slice(dot + 1);
  const expectedSig = sign(secret, body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" };
  const parts = body.split(".");
  if (parts.length !== 4) return { ok: false, reason: "malformed" };
  const [roomId, userId, exp] = parts;
  if (roomId !== expected.roomId || userId !== expected.userId) return { ok: false, reason: "wrong_seat" };
  const expMs = Number(exp);
  if (!Number.isFinite(expMs) || expMs <= expected.nowMs) return { ok: false, reason: "expired" };
  if (!expected.storedHash || hashToken(token) !== expected.storedHash) return { ok: false, reason: "revoked" };
  if (expected.storedExpiresMs !== null && expected.storedExpiresMs <= expected.nowMs) {
    return { ok: false, reason: "expired" };
  }
  return { ok: true };
}

/** One-time bridge handshake nonce handed to the React bridge together with a session. */
export function issueBridgeNonce(): string {
  return b64url(randomBytes(18));
}
