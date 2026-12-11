import { timingSafeEqual } from "node:crypto";

/**
 * Shared gate for finance cron / worker callers (wholesale recover, etc.).
 * Prefer TRC_FINANCE_WORKER_SECRET; DISPATCH_SECRET remains a legacy fallback.
 */
export function configuredFinanceWorkerSecret(): string | null {
  const primary = process.env.TRC_FINANCE_WORKER_SECRET?.trim() || "";
  if (primary) return primary;
  const legacy = process.env.DISPATCH_SECRET?.trim() || "";
  return legacy || null;
}

/** Timing-safe compare of a presented worker secret against host configuration. */
export function financeWorkerSecretMatches(provided: string | null | undefined): boolean {
  const expected = configuredFinanceWorkerSecret();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Accept `x-trc-worker-secret` or `Authorization: Bearer <secret>`
 * (matches Actions curl in `.github/workflows/trc-wholesale-recover.yml`).
 */
export function pickFinanceWorkerSecretHeader(headers: Headers): string | null {
  const header = headers.get("x-trc-worker-secret");
  if (header) return header;
  const bearer = headers.get("authorization");
  if (bearer?.startsWith("Bearer ")) return bearer.slice(7).trim() || null;
  return null;
}
