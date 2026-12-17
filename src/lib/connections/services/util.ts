import { fail, LIMITS } from "../settings";
import type { Deps } from "./deps";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
export const needUuid = (v: unknown, what = "id"): string => (isUuid(v) ? v : fail(400, "invalid_id", `Invalid ${what}`));

/** Trim, strip control characters and angle brackets (the UI renders text only), cap the length. */
export function text(v: unknown, max: number, min = 0, what = "text"): string {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, "").trim() : "";
  if (s.length < min) fail(400, "invalid_input", `${what} must be at least ${min} characters`);
  return s.slice(0, max);
}
export function oneOf<T extends string>(v: unknown, allowed: readonly T[], what: string, fallback?: T): T {
  if (typeof v === "string" && (allowed as readonly string[]).includes(v)) return v as T;
  if (fallback !== undefined && (v === undefined || v === null || v === "")) return fallback;
  return fail(400, "invalid_input", `Invalid ${what}`);
}
export function list(v: unknown, max = 30, itemMax = 60): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const s = text(x, itemMax);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= max) break;
  }
  return out;
}
export function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}
export const clampPage = (page: unknown, size: unknown) => {
  const pageSize = int(size, 1, LIMITS.pageSizeMax, LIMITS.pageSizeDefault);
  const p = int(page, 1, 10_000, 1);
  return { page: p, pageSize, offset: (p - 1) * pageSize };
};

export async function audit(
  deps: Deps,
  actor: { id: string | null; role?: string | null },
  action: string,
  subjectType: string | null,
  subjectId: string | null,
  detail: Record<string, unknown> = {},
) {
  await deps.store.insert("audit", {
    actorUserId: actor.id, actorRole: actor.role ?? null, action, subjectType, subjectId, detail, createdAt: deps.now(),
  });
}

/** Sliding-window rate limit backed by connections_rate_events (shared across instances). */
export async function enforceRate(deps: Deps, userId: string, action: string, limit: number, windowMs: number) {
  const since = deps.now() - windowMs;
  const n = await deps.store.count("rateEvents", { userId, action, createdAt: { gte: since } });
  if (n >= limit) fail(429, "rate_limited", "You are doing that too often. Please try again later.");
  await deps.store.insert("rateEvents", { userId, action, createdAt: deps.now() });
}

export const pairKey = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);
