/**
 * Identity verification. Didit is the automated provider; a manual admin review is the documented fallback.
 * A verification is NEVER marked successful without a signed provider webhook (or an audited staff decision).
 * Without Didit credentials the start endpoint refuses (503); nothing is simulated.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { fail } from "../settings";
import { StoreConflictError } from "../store";
import type { VerificationRow, VerificationStatus, VerificationSourceContext } from "../types";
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

export interface WebhookHeaders { signatureV2?: string | null; signature?: string | null; signatureV2Previous?: string | null; signaturePrevious?: string | null; timestamp?: string | null }

/**
 * Accepts the V2 signature (HMAC-SHA256 over canonical JSON) or the raw-body signature, and rejects anything older
 * (or further in the future) than the tolerance window so a captured webhook cannot be replayed later.
 */
export function verifyDiditSignature(
  rawBody: string,
  h: WebhookHeaders,
  secret: string,
  nowMs: number,
  previousSecret = "",
): { ok: true } | { ok: false; reason: string } {
  if (!secret) return { ok: false, reason: "not_configured" };
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "missing_timestamp" };
  if (Math.abs(nowMs / 1000 - ts) > WEBHOOK_TOLERANCE_SECONDS) return { ok: false, reason: "stale_timestamp" };
  let parsed: unknown;
  try { parsed = JSON.parse(rawBody); } catch { return { ok: false, reason: "bad_json" }; }

  const canonical = canonicalJson(parsed);
  const currentV2 = createHmac("sha256", secret).update(canonical).digest("hex");
  const currentRaw = createHmac("sha256", secret).update(rawBody).digest("hex");
  if (h.signatureV2 && safeEq(currentV2, h.signatureV2.trim().toLowerCase())) return { ok: true };
  if (h.signature && safeEq(currentRaw, h.signature.trim().toLowerCase())) return { ok: true };

  // Didit emits the -Previous headers for up to 24 hours during secret rotation.
  if (previousSecret) {
    const previousV2 = createHmac("sha256", previousSecret).update(canonical).digest("hex");
    const previousRaw = createHmac("sha256", previousSecret).update(rawBody).digest("hex");
    if (h.signatureV2Previous && safeEq(previousV2, h.signatureV2Previous.trim().toLowerCase())) return { ok: true };
    if (h.signaturePrevious && safeEq(previousRaw, h.signaturePrevious.trim().toLowerCase())) return { ok: true };
  }
  return { ok: false, reason: "bad_signature" };
}

export function mapDiditStatus(s: string): VerificationStatus {
  switch (s.trim().toLowerCase()) {
    case "approved": return "verified";
    case "declined": return "rejected";
    case "in review": case "in_review": return "manual_review";
    case "expired": case "kyc expired": case "abandoned": case "cancelled": case "canceled": return "expired";
    case "failed": return "failed";
    case "resubmitted": case "awaiting user": case "not started": case "in progress": return "pending";
    default: return "pending";
  }
}

/**
 * Didit does not guarantee webhook delivery order. In Review is non-terminal
 * at the provider, but it must still be protected from a delayed older
 * In Progress / Not Started event. Re-fetch the current Didit decision when a
 * webhook conflicts with one of these already-decided local states.
 */
const RECONCILE_ON_CONFLICT = new Set<VerificationStatus>([
  "verified", "rejected", "failed", "expired", "manual_review",
]);

export async function startVerification(
  deps: Deps,
  userId: string,
  callbackUrl: string,
  sourceContext: VerificationSourceContext = "connections",
) {
  // Connections users must have an active Connections profile. Ajo and Trader
  // reuse the same platform identity proof without requiring a Connections
  // profile to be created first.
  if (sourceContext === "connections") {
    await requireViewer(deps, userId);
  } else if (!(await deps.store.one("accounts", { id: userId }))) {
    return fail(404, "account_not_found", "Your TRC account could not be found.");
  }

  const now = deps.now();
  const rows = await deps.store.select("verifications", { userId }, {
    order: ["createdAt", "desc"],
    limit: 10,
  });
  const latest = rows[0] ?? null;
  if (latest?.status === "verified" && (latest.expiresAt == null || latest.expiresAt > now)) {
    return fail(409, "already_verified", "Your TRC identity is already verified across the platform.");
  }
  if (latest?.status === "manual_review") {
    return fail(409, "manual_review_pending", "Your identity is already with the TRC admin review team.");
  }
  // A still-live pending session is reused when the member enters another TRC
  // product. This prevents duplicate Didit checks and repeated document capture.
  if (
    latest?.provider === "didit" &&
    latest.status === "pending" &&
    latest.providerSessionId &&
    latest.providerSessionUrl &&
    now - latest.createdAt < DAY_MS
  ) {
    return { url: latest.providerSessionUrl, sessionId: latest.providerSessionId, reused: true };
  }

  if (!deps.didit || !deps.didit.configured()) {
    return fail(503, "verification_unavailable", "Automated identity verification is not available yet. You can request an admin review instead.");
  }
  await enforceRate(deps, userId, "verification_start", 5, DAY_MS);
  const session = await deps.didit.createSession({ userId, callbackUrl });
  await deps.store.insert("verifications", {
    userId,
    provider: "didit",
    step: "identity_liveness",
    status: "pending",
    providerSessionId: session.sessionId,
    providerSessionUrl: session.url,
    providerEventId: null,
    sourceContext,
    verifiedAt: null,
    expiresAt: null,
    reviewerId: null,
    decisionReason: null,
    evidenceRef: null,
    createdAt: now,
    updatedAt: now,
  });
  await audit(deps, { id: userId }, "platform_identity_verification_started", "verification", session.sessionId, {
    provider: "didit",
    sourceContext,
  });
  return { url: session.url, sessionId: session.sessionId, reused: false };
}

/** Current account-level identity decision shared by Connections, Ajo and Trader. */
export async function getPlatformIdentityStatus(deps: Deps, userId: string) {
  const rows = await deps.store.select("verifications", { userId }, {
    order: ["createdAt", "desc"],
    limit: 1,
  });
  const latest = rows[0] ?? null;
  if (!latest) {
    return { status: null, verified: false, provider: null, sourceContext: null, verifiedAt: null, expiresAt: null, decisionReason: null };
  }
  const expired =
    latest.status === "verified" &&
    latest.expiresAt != null &&
    latest.expiresAt <= deps.now();
  const verified = latest.status === "verified" && !expired;
  return {
    status: expired ? "expired" : latest.status,
    verified,
    provider: latest.provider,
    sourceContext: latest.sourceContext ?? "connections",
    verifiedAt: latest.verifiedAt,
    expiresAt: latest.expiresAt,
    decisionReason: latest.decisionReason,
  };
}

/** Admin fallback writes the same account-level record regardless of which TRC desk initiated it. */
export async function recordPlatformIdentityDecision(
  deps: Deps,
  actor: { id: string; role: string },
  targetUserId: string,
  decision: "verified" | "rejected",
  reason: string,
  sourceContext: VerificationSourceContext,
  evidenceRef?: string | null,
) {
  const target = needUuid(targetUserId, "targetUserId");
  if (target === actor.id) return fail(403, "self_verification_forbidden", "Administrators cannot verify their own identity.");
  const note = text(reason, 300);
  if (!note) return fail(400, "reason_required", "A reason is required for an admin identity decision.");
  if (!(await deps.store.one("accounts", { id: target }))) {
    return fail(404, "account_not_found", "The target TRC account was not found.");
  }

  const now = deps.now();
  const row = await deps.store.insert("verifications", {
    userId: target,
    provider: "manual",
    step: "identity_liveness",
    status: decision,
    providerSessionId: null,
    providerSessionUrl: null,
    providerEventId: null,
    sourceContext,
    verifiedAt: decision === "verified" ? now : null,
    expiresAt: decision === "verified" ? now + VERIFICATION_VALID_DAYS * DAY_MS : null,
    reviewerId: actor.id,
    decisionReason: note,
    evidenceRef: evidenceRef ? text(evidenceRef, 120) || null : null,
    createdAt: now,
    updatedAt: now,
  });
  await audit(deps, actor, `platform_identity_${decision}`, "verification", row.id, {
    sourceContext,
    reason: note,
    evidenceRef: row.evidenceRef,
  });
  await deps.notifier.notify({
    recipientId: target,
    kind: "connections",
    title: decision === "verified" ? "Your TRC identity is verified" : "Your TRC identity review was declined",
    body: decision === "verified"
      ? "Your identity verification is now recognised across Connections, Ajo and Trader."
      : "TRC Operations could not approve your identity verification. Please contact support or submit updated evidence.",
    url: sourceContext === "ajo" ? "/ajo" : sourceContext === "trader" ? "/traders/apply" : "/connections/profile",
    contextType: "platform_identity_verification",
    contextId: row.id,
  });
  return {
    id: row.id,
    status: row.status,
    verified: decision === "verified",
    sourceContext,
    verifiedAt: row.verifiedAt,
    expiresAt: row.expiresAt,
  };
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

export async function handleDiditWebhook(
  deps: Deps,
  rawBody: string,
  headers: WebhookHeaders,
  secret: string,
  previousSecret = "",
): Promise<WebhookResult> {
  const sig = verifyDiditSignature(rawBody, headers, secret, deps.now(), previousSecret);
  if (!sig.ok) return { status: sig.reason === "not_configured" ? 503 : 401, body: { ok: false, error: sig.reason } };

  const p = JSON.parse(rawBody) as Record<string, unknown>;
  const sessionId = typeof p.session_id === "string" ? p.session_id : null;
  const rawStatus = typeof p.status === "string" ? p.status : "";
  if (!sessionId || !rawStatus) return { status: 400, body: { ok: false, error: "malformed" } };

  const providerEventKey =
    typeof p.event_id === "string" && p.event_id.trim()
      ? p.event_id.trim()
      : typeof p.webhook_id === "string" && p.webhook_id.trim()
        ? p.webhook_id.trim()
        : null;
  const eventId = providerEventKey
    ? `didit:${providerEventKey}`
    : `didit:${sessionId}:${rawStatus.toLowerCase()}:${createHash("sha256").update(rawBody).digest("hex").slice(0, 24)}`;

  const rec = await deps.store.one("verifications", { providerSessionId: sessionId });
  if (!rec || (typeof p.vendor_data === "string" && p.vendor_data !== rec.userId)) {
    try {
      await deps.store.insert("webhookEvents", { eventId, provider: "didit", sessionId, receivedAt: deps.now(), outcome: "unknown_session" });
    } catch (e) {
      if (e instanceof StoreConflictError) return { status: 200, body: { ok: true, duplicate: true } };
      throw e;
    }
    return { status: 202, body: { ok: true, ignored: true } };
  }

  let effectiveRawStatus = rawStatus;
  let decisionReason =
    p.decision && typeof p.decision === "object" && typeof (p.decision as Record<string, unknown>).reason === "string"
      ? String((p.decision as Record<string, unknown>).reason)
      : null;
  const nextFromWebhook = mapDiditStatus(rawStatus);

  // A webhook is a change signal, not an ordered event log. Didit may deliver an
  // older In Progress event after a newer In Review / Approved / Declined result.
  // Reconcile every conflicting delivery after a decision-like state against the
  // current V3 decision before changing the local record.
  if (RECONCILE_ON_CONFLICT.has(rec.status) && rec.status !== nextFromWebhook) {
    if (!deps.didit?.getDecision) {
      return { status: 503, body: { ok: false, error: "decision_reconciliation_unavailable" } };
    }
    try {
      const authoritative = await deps.didit.getDecision(sessionId);
      if (!authoritative) return { status: 503, body: { ok: false, error: "decision_reconciliation_unavailable" } };
      if (authoritative.vendorData && authoritative.vendorData !== rec.userId) {
        try {
          await deps.store.insert("webhookEvents", { eventId, provider: "didit", sessionId, receivedAt: deps.now(), outcome: "vendor_mismatch" });
        } catch (e) {
          if (e instanceof StoreConflictError) return { status: 200, body: { ok: true, duplicate: true } };
          throw e;
        }
        return { status: 202, body: { ok: true, ignored: true } };
      }
      effectiveRawStatus = authoritative.status;
      decisionReason = authoritative.decisionReason ?? decisionReason;
    } catch {
      // Do not consume the idempotency key: Didit may retry after a transient decision API failure.
      return { status: 503, body: { ok: false, error: "decision_reconciliation_failed" } };
    }
  }

  // Insert only after reconciliation so a transient GET failure can be safely retried with the same event_id.
  try {
    await deps.store.insert("webhookEvents", { eventId, provider: "didit", sessionId, receivedAt: deps.now(), outcome: "received" });
  } catch (e) {
    if (e instanceof StoreConflictError) return { status: 200, body: { ok: true, duplicate: true } };
    throw e;
  }

  const next = mapDiditStatus(effectiveRawStatus);
  const changed =
    next !== rec.status &&
    (await applyStatus(deps, rec, next, {
      providerEventId: eventId,
      ...(next === "pending" ? { decisionReason: null } : {}),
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

  // Refresh even a previously verified/rejected/expired Didit record: V3 can later emit
  // Kyc Expired, In Review, Declined or Resubmitted for that same session.
  if (latest.provider === "didit" && latest.providerSessionId && deps.didit?.getDecision) {
    try {
      const authDecision = await deps.didit.getDecision(latest.providerSessionId);
      if (authDecision && (!authDecision.vendorData || authDecision.vendorData === userId)) {
        const next = mapDiditStatus(authDecision.status);
        if (next !== latest.status) {
          await applyStatus(deps, latest, next, {
            ...(next === "pending" ? { decisionReason: null } : {}),
            ...(authDecision.decisionReason ? { decisionReason: text(authDecision.decisionReason, 300) } : {}),
          });
          return {
            status: next,
            verified: next === "verified",
            provider: latest.provider,
            decisionReason: authDecision.decisionReason ?? (next === "pending" ? null : latest.decisionReason),
          };
        }
      }
    } catch {
      // Return current persisted status without mutating on transient errors.
    }
  }

  return {
    status: latest.status,
    verified: latest.status === "verified" && (latest.expiresAt == null || latest.expiresAt > deps.now()),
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
