import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Server-issued, short-lived Whot seat tokens. A token binds {matchId, userId, nonce, expiry} with an HMAC; only the
 * SHA-256 of the current token is stored on the seat, so the database never holds a usable token, issuing a new one
 * (reconnect / second tab) revokes the previous, and a token can never be replayed on another seat or match.
 * It complements the Supabase auth session: a game action needs BOTH.
 */
export const SEAT_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

const b64url = (buf: Buffer) => buf.toString("base64url");

export function getTokenSecret(): string {
  const secret = process.env.TRC_WHOT_SESSION_SECRET || process.env.TRC_ARENA_RNG_SALT;
  if (!secret || secret.length < 16) throw new Error("TRC_WHOT_SESSION_SECRET (>=16 chars) is required to issue Whot seat tokens");
  return secret;
}

const sign = (secret: string, body: string) => b64url(createHmac("sha256", secret).update(body).digest());
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export interface IssuedSeatToken {
  token: string;
  tokenHash: string;
  expiresAtMs: number;
}

export function issueSeatToken(
  input: { matchId: string; userId: string; nowMs: number; ttlMs?: number },
  secret = getTokenSecret()
): IssuedSeatToken {
  const expiresAtMs = input.nowMs + (input.ttlMs ?? SEAT_TOKEN_TTL_MS);
  const body = `${input.matchId}.${input.userId}.${expiresAtMs}.${b64url(randomBytes(16))}`;
  const token = `${b64url(Buffer.from(body))}.${sign(secret, body)}`;
  return { token, tokenHash: hashToken(token), expiresAtMs };
}

export type SeatTokenCheck = { ok: true } | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "wrong_seat" | "revoked" };

export function verifySeatToken(
  token: string | null | undefined,
  expected: { matchId: string; userId: string; storedHash: string | null; storedExpiresMs: number | null; nowMs: number },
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
  const a = Buffer.from(token.slice(dot + 1));
  const b = Buffer.from(sign(secret, body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" };
  const parts = body.split(".");
  if (parts.length !== 4) return { ok: false, reason: "malformed" };
  const [matchId, userId, exp] = parts;
  if (matchId !== expected.matchId || userId !== expected.userId) return { ok: false, reason: "wrong_seat" };
  const expMs = Number(exp);
  if (!Number.isFinite(expMs) || expMs <= expected.nowMs) return { ok: false, reason: "expired" };
  if (!expected.storedHash || hashToken(token) !== expected.storedHash) return { ok: false, reason: "revoked" };
  if (expected.storedExpiresMs !== null && expected.storedExpiresMs <= expected.nowMs) return { ok: false, reason: "expired" };
  return { ok: true };
}
