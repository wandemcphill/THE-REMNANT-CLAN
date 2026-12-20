/**
 * Identity verification. Didit is the automated provider; a manual admin review is the documented fallback.
 * A verification is NEVER marked successful without a signed provider webhook (or an audited staff decision).
 * Without Didit credentials the start endpoint refuses (503); nothing is simulated.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "../settings";
import { StoreConflictError } from "../store";
import type { VerificationRow, VerificationStatus } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { requireViewer } from "./facts";
import { enqueueProfileEvent } from "./jobs";
import { refreshDerived } from "./profile";
import { audit, enforceRate, needUuid, text } from "./util";

export const VERIFICATION_VALID_DAYS = 365;
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/** Didit canonical JSON: keys sorted recursively, no whitespace, integral floats rendered as integers. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
  }
  if (typeof v === "number" && Number.isFinite(v) && Number.isInteger(v)) return String(v);
  return JSON.stringify(v);
}

const safeEq = (a: string, b: string) => {
  const x = Buffer.from(a, "utf8"), y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
};

export interface WebhookHeaders { signatureV2?: string | null; signature?: string | null; timestamp?: string | null }

/**
 * Accepts the V2 signature (HMAC-SHA256 over canonical JSON) or the raw-body signature, and rejects anything older
 * (or further in the future) than the tolerance window so a captured webhook cannot be replayed later.
 */
export function verifyDiditSignature(rawBody: string, h: WebhookHeaders, secret: string, nowMs: number): { ok: true } | { ok: false; reason: string } {
  if (!secret) return { ok: false, reason: "not_configured" };
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "missing_timestamp" };
  if (Math.abs(nowMs / 1000 - ts) > WEBHOOK_TOLERANCE_SECONDS) return { ok: false, reason: "stale_timestamp" };
  let parsed: unknown;
  try { parsed = JSON.parse(rawBody); } catch { return { ok: false, reason: "bad_json" }; }
  const hmac = (s: string) => createHmac("sha256", secret).update(s).digest("hex");
  if (h.signatureV2 && safeEq(hmac(canonicalJson(parsed)), h.signatureV2.trim().toLowerCase())) return { ok: true };
  if (h.signature && safeEq(hmac(rawBody), h.signature.trim().toLowerCase())) return { ok: true };
  return { ok: false, reason: "bad_signature" };
}

export function mapDiditStatus(s: string): VerificationStatus {
  switch (s.trim().toLowerCase()) {
    case "approved": return "verified";
    case "declined": return "rejected";
    case "in review": case "in_review": return "manual_review";
    case "expired": case "abandoned": case "cancelled": case "canceled": return "expired";
    case "failed": return "failed";
    default: return "pending";
  }
}

const TERMINAL = new Set<VerificationStatus>(["verified", "rejected", "failed", "expired"]);

export async function startVerification(deps: Deps, userId: string, callbackUrl: string) {
  await requireViewer(deps, userId);
  const now = deps.now();
  const rows = await deps.store.select("verifications", { userId });
  if (rows.some((r) => r.status === "verified" && (r.expiresAt == null || r.expiresAt > now))) return fail(409, "already_verified", "You are already verified");
  if (!deps.didit || !deps.didit.configured()) {
    return fail(503, "verification_unavailable", "Automated verification is not available yet. You can request a manual review instead.");
  }
  await enforceRate(deps, userId, "verification_start", 5, DAY_MS);
  const s = await deps.didit.createSession({ userId, callbackUrl });
  await deps.store.insert("verifications", {
    userId, provider: "didit", step: "identity_liveness", status: "pending", providerSessionId: s.sessionId, providerEventId: null,
    verifiedAt: null, expiresAt: null, reviewerId: null, decisionReason: null, evidenceRef: null, createdAt: now, updatedAt: now,
  });
  await audit(deps, { id: userId }, "verification_started", "verification", s.sessionId, { provider: "didit" });
  return { url: s.url };
}

async function applyStatus(deps: Deps, rec: VerificationRow, status: VerificationStatus, patch: Partial<VerificationRow>) {
  const now = deps.now();
  const [u] = await deps.store.update("verifications", { id: rec.id, status: rec.status }, {
    status, updatedAt: now, ...(status === "verified" ? { verifiedAt: now, expiresAt: now + VERIFICATION_VALID_DAYS * DAY_MS } : {}), ...patch,
  });
  if (!u) return false;
  await refreshDerived(deps, rec.userId);
  await enqueueProfileEvent(deps, rec.userId, "verification_changed");
  await deps.notifier.notify({
    recipientId: rec.userId, kind: "connections",
    title: status === "verified" ? "You're verified" : status === "manual_review" ? "Verification under review" : "Verification not completed",
    body: status === "verified" ? "Your verified badge is now live." : status === "manual_review" ? "A reviewer will look at your verification shortly." : "We could not verify you this time. You can try again.",
    url: "/connections/profile", contextType: "connections_verification", contextId: rec.id,
  });
  return true;
}

export type WebhookResult = { status: number; body: Record<string, unknown> };

export async function handleDiditWebhook(deps: Deps, rawBody: string, headers: WebhookHeaders, secret: string): Promise<WebhookResult> {
  const sig = verifyDiditSignature(rawBody, headers, secret, deps.now());
  if (!sig.ok) return { status: sig.reason === "not_configured" ? 503 : 401, body: { ok: false, error: sig.reason } };
  const p = JSON.parse(rawBody) as Record<string, unknown>;
  const sessionId = typeof p.session_id === "string" ? p.session_id : null;
  const rawStatus = typeof p.status === "string" ? p.status : "";
  if (!sessionId || !rawStatus) return { status: 400, body: { ok: false, error: "malformed" } };
  // Idempotency + replay ledger: prefer provider event_id when present, otherwise deterministic body hash.
  const providerEventKey =
    typeof p.event_id === "string" && p.event_id.trim()
      ? p.event_id.trim()
      : typeof p.webhook_id === "string" && p.webhook_id.trim()
        ? p.webhook_id.trim()
        : null;
  const eventId = providerEventKey
    ? `didit:${providerEventKey}`
    : `didit:${sessionId}:${rawStatus.toLowerCase()}:${createHash("sha256").update(rawBody).digest("hex").slice(0, 24)}`;
  try {
    await deps.store.insert("webhookEvents", { eventId, provider: "didit", sessionId, receivedAt: deps.now(), outcome: "received" });
  } catch (e) {
    if (e instanceof StoreConflictError) return { status: 200, body: { ok: true, duplicate: true } };
    throw e;
  }
  const rec = await deps.store.one("verifications", { providerSessionId: sessionId });
  // Never trust vendor_data alone: the session must belong to a record WE created, for that very user.
  if (!rec || (typeof p.vendor_data === "string" && p.vendor_data !== rec.userId)) {
    await deps.store.update("webhookEvents", { eventId }, { outcome: "unknown_session" });
    return { status: 202, body: { ok: true, ignored: true } };
  }
  let effectiveRawStatus = rawStatus;
  let decisionReason: string | null = null;
  if (deps.didit?.getDecision) {
    try {
      const authDecision = await deps.didit.getDecision(sessionId);
      if (authDecision) {
        if (authDecision.vendorData && authDecision.vendorData !== rec.userId) {
          await deps.store.update("webhookEvents", { eventId }, { outcome: "vendor_mismatch" });
          return { status: 202, body: { ok: true, ignored: true } };
        }
        effectiveRawStatus = authDecision.status;
        decisionReason = authDecision.decisionReason ?? null;
      }
    } catch {
      // Signed webhook already verified via HMAC; proceed with signed payload if decision lookup is transiently unreachable.
    }
  }
  const next = mapDiditStatus(effectiveRawStatus);
  if (TERMINAL.has(rec.status) && rec.status !== next) {
    await deps.store.update("webhookEvents", { eventId }, { outcome: "ignored_terminal" });
    return { status: 200, body: { ok: true, ignored: "terminal" } };
  }
  const changed =
    next !== rec.status &&
    (await applyStatus(deps, rec, next, {
      providerEventId: eventId,
      ...(decisionReason ? { decisionReason: text(decisionReason, 300) } : {}),
    }));
  await deps.store.update("webhookEvents", { eventId }, { outcome: changed ? `applied_${next}` : "no_change" });
  return { status: 200, body: { ok: true, status: next } };
}

/**
 * Callback-safe authoritative refresh: queries Didit's V3 decision endpoint server-side.
 * A browser redirect alone can never mark an account verified.
 */
export async function refreshVerificationStatus(deps: Deps, userId: string) {
  await requireViewer(deps, userId);
  const rows = await deps.store.select("verifications", { userId }, { order: ["createdAt", "desc"], limit: 10 });
  const latest = rows[0] ?? null;
  if (!latest) return { status: null, verified: false, provider: null, decisionReason: null };
  if (latest.status === "verified" && (latest.expiresAt == null || latest.expiresAt > deps.now())) {
    return { status: "verified", verified: true, provider: latest.provider, decisionReason: latest.decisionReason };
  }
  if (latest.provider === "didit" && latest.providerSessionId && deps.didit?.getDecision && !TERMINAL.has(latest.status)) {
    try {
      const authDecision = await deps.didit.getDecision(latest.providerSessionId);
      if (authDecision && (!authDecision.vendorData || authDecision.vendorData === userId)) {
        const next = mapDiditStatus(authDecision.status);
        if (next !== latest.status && (!TERMINAL.has(latest.status) || latest.status === next)) {
          await applyStatus(deps, latest, next, {
            ...(authDecision.decisionReason ? { decisionReason: text(authDecision.decisionReason, 300) } : {}),
          });
          return {
            status: next,
            verified: next === "verified",
            provider: latest.provider,
            decisionReason: authDecision.decisionReason ?? latest.decisionReason,
          };
        }
      }
    } catch {
      // Return current persisted status without mutating on transient errors
    }
  }
  return {
    status: latest.status,
    verified: latest.status === "verified",
    provider: latest.provider,
    decisionReason: latest.decisionReason,
  };
}

// ------------------------------------------------------------------ manual review fallback
export async function requestManualReview(deps: Deps, userId: string, note: string, evidenceRef?: string | null) {
  await requireViewer(deps, userId);
  const rows = await deps.store.select("verifications", { userId });
  if (rows.some((r) => r.status === "verified" && (r.expiresAt == null || r.expiresAt > deps.now()))) return fail(409, "already_verified", "You are already verified");
  if (rows.some((r) => r.provider === "manual" && r.status === "manual_review")) return fail(409, "already_pending", "A review is already in progress");
  await enforceRate(deps, userId, "verification_manual", 3, 7 * DAY_MS);
  const now = deps.now();
  const rec = await deps.store.insert("verifications", {
    userId, provider: "manual", step: "identity_liveness", status: "manual_review", providerSessionId: null, providerEventId: null, verifiedAt: null,
    expiresAt: null, reviewerId: null, decisionReason: text(note, 300) || null, evidenceRef: evidenceRef ?? null, createdAt: now, updatedAt: now,
  });
  await audit(deps, { id: userId }, "verification_manual_requested", "verification", rec.id, {});
  return { id: rec.id, status: rec.status };
}

export async function reviewQueue(deps: Deps) {
  return deps.store.select("verifications", { status: "manual_review" }, { order: ["createdAt", "asc"], limit: 100 });
}

export async function decideManual(deps: Deps, actor: { id: string; role: string }, recordId: string, decision: "verified" | "rejected", reason: string) {
  const r = reason.trim();
  if (r.length < 3) return fail(400, "reason_required", "A decision reason is required");
  const rec = await deps.store.one("verifications", { id: needUuid(recordId, "record id") });
  if (!rec || rec.status !== "manual_review") return fail(404, "not_found", "No review is waiting for that record");
  if (rec.userId === actor.id) return fail(403, "self_review", "You cannot review your own verification");
  const ok = await applyStatus(deps, rec, decision, { reviewerId: actor.id, decisionReason: r.slice(0, 300) });
  if (!ok) return fail(409, "conflict", "This review was just decided by someone else");
  await audit(deps, actor, `verification_manual_${decision}`, "verification", rec.id, { userId: rec.userId, reason: r });
  return { id: rec.id, status: decision };
}
