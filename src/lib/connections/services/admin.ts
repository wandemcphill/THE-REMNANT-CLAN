/**
 * Admin Connections console services. Every mutation takes an `actor` ({id, role}) and writes an append-only audit row.
 * Analytics are AGGREGATES only: no names, no photos, no DOB, no answers, no message content.
 */
import { resolveConfig } from "../config";
import { fail } from "../settings";
import type { ConnectionsConfig, ReportRow } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { enqueueProfileEvent } from "./jobs";
import { revenueReport } from "./purchases";
import { audit, clampPage, needUuid, oneOf, text } from "./util";

type Actor = { id: string; role: string };

export async function overview(deps: Deps, days = 30) {
  const since = deps.now() - Math.max(1, Math.min(365, days)) * DAY_MS;
  const c = <N extends Parameters<Deps["store"]["count"]>[0]>(t: N, w?: Parameters<Deps["store"]["count"]>[1]) => deps.store.count(t, w as never);
  const [active, deactivated, suspended, love, friends, nikah, newProfiles, matches, newMatches, activeRequests, intros, connectedIntros, openReports, pendingMedia, pendingVerif, verified, bpActive, bpWatch, deliveriesSent, deadJobs, pendingJobs] = await Promise.all([
    c("profiles", { status: "active" }), c("profiles", { status: "deactivated" }), c("profiles", { status: "suspended" }),
    c("profiles", { status: "active", enabledPillars: { contains: ["love"] } }),
    c("profiles", { status: "active", enabledPillars: { contains: ["friends"] } }),
    c("profiles", { status: "active", enabledPillars: { contains: ["nikah"] } }),
    c("profiles", { createdAt: { gte: since } }),
    c("matches", { status: "active" }), c("matches", { createdAt: { gte: since } }),
    c("requests", { status: "published" }),
    c("introductions", { createdAt: { gte: since } }), c("introductions", { status: "connected", createdAt: { gte: since } }),
    c("reports", { status: { in: ["open", "under_review"] } }), c("media", { moderationStatus: "pending" }),
    c("verifications", { status: "manual_review" }), c("verifications", { status: "verified" }),
    c("blueprints", { status: "active", deletedAt: null }), c("blueprints", { status: "active", watchEnabled: true, deletedAt: null }),
    c("deliveries", { status: "sent", createdAt: { gte: since } }),
    c("jobs", { status: "dead" }), c("jobs", { status: "pending" }),
  ]);
  return {
    windowDays: Math.round((deps.now() - since) / DAY_MS),
    members: { active, deactivated, suspended, byPillar: { love, friends, nikah }, newInWindow: newProfiles, verified },
    connections: { activeMatches: matches, newMatchesInWindow: newMatches, publishedRequests: activeRequests, introductionsInWindow: intros, introductionsConnectedInWindow: connectedIntros },
    blueprint: { active: bpActive, watching: bpWatch, alertsSentInWindow: deliveriesSent },
    queues: { openReports, pendingMedia, pendingVerification: pendingVerif, pendingJobs, deadJobs },
    revenue: await revenueReport(deps, since),
  };
}

export async function mediaQueue(deps: Deps, limit = 50) {
  const rows = await deps.store.select("media", { moderationStatus: "pending" }, { order: ["createdAt", "asc"], limit });
  return Promise.all(rows.map(async (m) => ({
    id: m.id, ownerUserId: m.ownerUserId, kind: m.kind, isIntro: m.isIntro, isPrivateAlbum: m.isPrivateAlbum, durationSeconds: m.durationSeconds, createdAt: m.createdAt,
    // Reviewers see the unblurred derivative through a short-lived signed URL; it is never cached or listed publicly.
    reviewUrl: deps.media ? await deps.media.sign(m.kind === "photo" ? (m.displayKey ?? m.originalKey) : m.originalKey, 120).catch(() => null) : null,
  })));
}

export async function listReports(deps: Deps, q: { status?: string; page?: number } = {}) {
  const { pageSize, offset } = clampPage(q.page, 30);
  const where = q.status ? { status: oneOf<ReportRow["status"]>(q.status, ["open", "under_review", "resolved", "dismissed"], "status") } : { status: { in: ["open", "under_review"] } };
  return deps.store.select("reports", where, { order: ["createdAt", "asc"], limit: pageSize, offset });
}

export async function resolveReport(deps: Deps, actor: Actor, id: string, status: "under_review" | "resolved" | "dismissed", resolution: string) {
  const r = await deps.store.one("reports", { id: needUuid(id, "report id") });
  if (!r) return fail(404, "not_found", "Report not found");
  const note = text(resolution, 500, status === "under_review" ? 0 : 3, "Resolution");
  const [row] = await deps.store.update("reports", { id: r.id }, {
    status, handledBy: actor.id, resolution: note || null, resolvedAt: status === "under_review" ? null : deps.now(),
  });
  await audit(deps, actor, `report_${status}`, "report", r.id, { targetType: r.targetType, targetUserId: r.targetUserId });
  return row;
}

/** Suspension removes the member from discovery everywhere immediately and ends live relationships. */
export async function setProfileStatus(deps: Deps, actor: Actor, userId: string, action: "suspend" | "reinstate", reason: string) {
  const why = text(reason, 300, 3, "Reason");
  const p = await deps.store.one("profiles", { userId: needUuid(userId, "member id") });
  if (!p) return fail(404, "not_found", "Profile not found");
  if (p.status === "deleted") return fail(409, "deleted", "That profile was deleted by the member");
  const now = deps.now();
  if (action === "suspend") {
    await deps.store.update("profiles", { userId }, { status: "suspended", updatedAt: now });
    await deps.store.update("matches", { status: "active", userA: userId }, { status: "unmatched", unmatchedAt: now, unmatchedBy: actor.id });
    await deps.store.update("matches", { status: "active", userB: userId }, { status: "unmatched", unmatchedAt: now, unmatchedBy: actor.id });
    await deps.store.update("requests", { ownerUserId: userId, status: { in: ["published", "paused"] } }, { status: "cancelled", updatedAt: now });
  } else {
    if (p.status !== "suspended") return fail(409, "not_suspended", "That profile is not suspended");
    await deps.store.update("profiles", { userId }, { status: "active", updatedAt: now });
  }
  await audit(deps, actor, `profile_${action}`, "profile", userId, { reason: why });
  await enqueueProfileEvent(deps, userId, "visibility_changed");
  return { userId, status: action === "suspend" ? "suspended" : "active" };
}

export async function updateQuestion(deps: Deps, actor: Actor, id: string, input: Record<string, unknown>) {
  const q = await deps.store.one("questions", { id: text(id, 60, 1, "Question id") });
  if (!q) return fail(404, "not_found", "Question not found");
  const patch: Partial<typeof q> = { updatedAt: deps.now() };
  if ("isActive" in input) patch.isActive = input.isActive === true;
  if ("weight" in input) {
    const w = Number(input.weight);
    if (!Number.isInteger(w) || w < 1 || w > 10) return fail(400, "invalid_input", "Weight must be 1 to 10");
    patch.weight = w;
  }
  if ("prompt" in input) patch.prompt = text(input.prompt, 240, 5, "Prompt");
  if ("isDealbreakerCapable" in input) patch.isDealbreakerCapable = input.isDealbreakerCapable === true;
  const [row] = await deps.store.update("questions", { id: q.id }, patch);
  await audit(deps, actor, "question_updated", "question", q.id, { fields: Object.keys(patch).filter((k) => k !== "updatedAt") });
  return row;
}

export async function getSettings(deps: Deps): Promise<ConnectionsConfig> {
  return resolveConfig((await deps.store.one("settings", { id: "default" }))?.config);
}

/** Only the numeric/boolean Blueprint tuning knobs are editable here; categories use their own list endpoints. */
export async function updateBlueprintSettings(deps: Deps, actor: Actor, input: Record<string, unknown>) {
  const cur = await deps.store.one("settings", { id: "default" });
  const bp = { ...(((cur?.config ?? {}) as Partial<ConnectionsConfig>).blueprint ?? {}) } as Record<string, unknown>;
  const ranges: Record<string, [number, number]> = {
    importantWeight: [1, 100], flexibleWeight: [1, 100], mustHaveWeight: [1, 100], defaultThreshold: [1, 100], minThreshold: [1, 100], maxThreshold: [1, 100],
    freeMaxBlueprints: [0, 20], premiumMaxBlueprints: [1, 50], freeRecommendationLimit: [1, 200], premiumRecommendationLimit: [1, 500], reconcileHours: [1, 168], notifyCooldownHours: [0, 168],
  };
  for (const [k, v] of Object.entries(input)) {
    if (k === "enabled" || k === "freeWatch") bp[k] = v === true;
    else if (ranges[k]) {
      const n = Number(v);
      if (!Number.isFinite(n) || n < ranges[k][0] || n > ranges[k][1]) return fail(400, "invalid_input", `${k} must be ${ranges[k][0]} to ${ranges[k][1]}`);
      bp[k] = Math.round(n);
    } else return fail(400, "invalid_input", `Unknown setting "${k}"`);
  }
  const next = resolveConfig({ ...(cur?.config ?? {}), blueprint: bp });
  if (next.blueprint.minThreshold > next.blueprint.maxThreshold) return fail(400, "invalid_input", "minThreshold cannot exceed maxThreshold");
  await deps.store.upsert("settings", { id: "default", config: { ...(cur?.config ?? {}), blueprint: bp }, version: (cur?.version ?? 0) + 1, updatedBy: actor.id, updatedAt: deps.now() }, ["id"]);
  await audit(deps, actor, "settings_updated", "settings", "default", { keys: Object.keys(input) });
  return next.blueprint;
}

export async function listAudit(deps: Deps, q: { action?: string; subjectId?: string; page?: number } = {}) {
  const { pageSize, offset } = clampPage(q.page, 50);
  const where: Record<string, unknown> = {};
  if (q.action) where.action = text(q.action, 60);
  if (q.subjectId) where.subjectId = text(q.subjectId, 80);
  return deps.store.select("audit", where, { order: ["createdAt", "desc"], limit: pageSize, offset });
}

export async function listPurchases(deps: Deps, q: { status?: string; page?: number } = {}) {
  const { pageSize, offset } = clampPage(q.page, 50);
  const where = q.status ? { status: oneOf(q.status, ["pending", "completed", "failed", "refunded"] as const, "status") } : {};
  return deps.store.select("purchases", where, { order: ["createdAt", "desc"], limit: pageSize, offset });
}
