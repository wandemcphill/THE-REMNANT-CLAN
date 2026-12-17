/**
 * TRC Blueprint: saved partner/friend criteria with transparent weighted fit. Order of evaluation (never reordered):
 * eligibility -> dealbreakers -> MUST HAVE -> weighted fit -> threshold -> rank. Stored candidate rows are a CACHE:
 * every read re-validates against live state, so a stale row can never expose a member who is now hidden/blocked/underage.
 */
import { cellDistanceKm } from "../engines/age-geo";
import { materialVersion, scoreBlueprint, selectionKeys } from "../engines/blueprint";
import { dealbreakerConflicts } from "../engines/compatibility";
import { hasCriteria, sanitiseCriteria } from "../engines/criteria";
import { isCandidateEligible } from "../engines/eligibility";
import { fail } from "../settings";
import type { BlueprintCandidateRow, BlueprintRow, CandidateActionState, ConnectionsConfig, MemberFacts, Pillar, QuestionRow, WatchFrequency } from "../types";
import { type Deps } from "./deps";
import { activeQuestions, blockedSet, getConfig, loadFacts, loadFactsBatch, requireViewer } from "./facts";
import { entitlementKeys } from "./entitlements";
import { enqueue } from "./jobs";
import { mediaForViewer } from "./media";
import { projectCard } from "./projection";
import { react, save } from "./social";
import { notifyQualified } from "./watch";
import { audit, clampPage, int, needUuid, oneOf, text } from "./util";

const FREQ = ["instant", "daily", "weekly", "off"] as const;
const PREFETCH = 1000;

export interface Evaluation { qualifies: boolean; score: ReturnType<typeof scoreBlueprint> | null; denied?: string }

/** The single evaluation path used by recommendations, Watch events, reconciliation and digests. */
export function evaluateCandidate(
  bp: Pick<BlueprintRow, "criteria" | "threshold" | "pillar">, owner: MemberFacts, cand: MemberFacts,
  ctx: { now: number; blocked: ReadonlySet<string>; questions: readonly QuestionRow[]; cfg: ConnectionsConfig },
): Evaluation {
  const v = isCandidateEligible(owner, cand, bp.pillar, { now: ctx.now, blocked: ctx.blocked, mode: "discover" });
  if (!v.ok) return { qualifies: false, score: null, denied: v.reason };
  if (dealbreakerConflicts(owner, cand, bp.pillar, ctx.questions).length > 0) return { qualifies: false, score: null, denied: "dealbreaker" };
  const score = scoreBlueprint(bp.criteria, bp.threshold, cand, { pillar: bp.pillar, distanceKm: cellDistanceKm(owner.profile, cand.profile) }, ctx.cfg.blueprint);
  return { qualifies: score.mustHavePassed && score.meetsThreshold, score };
}

export async function limitsFor(deps: Deps, userId: string, cfg: ConnectionsConfig) {
  const keys = await entitlementKeys(deps, userId);
  const plus = keys.has("blueprint_plus") || keys.has("premium");
  return { plus, maxBlueprints: plus ? cfg.blueprint.premiumMaxBlueprints : cfg.blueprint.freeMaxBlueprints, watch: plus || cfg.blueprint.freeWatch, recLimit: plus ? cfg.blueprint.premiumRecommendationLimit : cfg.blueprint.freeRecommendationLimit };
}

export async function createBlueprint(deps: Deps, userId: string, input: Record<string, unknown>): Promise<BlueprintRow> {
  const owner = await requireViewer(deps, userId);
  const cfg = await getConfig(deps);
  if (!cfg.blueprint.enabled) return fail(503, "blueprint_disabled", "Blueprint is not available right now");
  const pillar = oneOf<Pillar>(input.pillar, ["love", "friends", "nikah"], "pillar");
  if (!owner.profile.enabledPillars.includes(pillar)) return fail(403, "pillar_disabled", "Turn this section on in your settings first");
  const parsed = sanitiseCriteria(input.criteria);
  if (!parsed.ok) return fail(400, "invalid_criteria", parsed.error);
  if (!hasCriteria(parsed.criteria)) return fail(400, "invalid_criteria", "Add at least one preference");
  const lim = await limitsFor(deps, userId, cfg);
  if ((await deps.store.count("blueprints", { ownerUserId: userId, deletedAt: null })) >= lim.maxBlueprints) {
    return fail(402, "blueprint_limit", `You can keep ${lim.maxBlueprints} Blueprint${lim.maxBlueprints === 1 ? "" : "s"}. Upgrade for more.`);
  }
  const watch = input.watchEnabled === true;
  if (watch && !lim.watch) return fail(402, "entitlement_required", "Blueprint Watch needs Blueprint Plus or Premium");
  const threshold = int(input.threshold, cfg.blueprint.minThreshold, cfg.blueprint.maxThreshold, cfg.blueprint.defaultThreshold);
  const keys = selectionKeys(parsed.criteria);
  const now = deps.now();
  const bp = await deps.store.insert("blueprints", {
    ownerUserId: userId, name: text(input.name, 60, 1, "Name"), pillar, criteria: parsed.criteria, threshold, status: "active", watchEnabled: watch,
    watchFrequency: oneOf<WatchFrequency>(input.watchFrequency, FREQ, "frequency", "instant"), watchStatus: "active",
    quietHoursStart: input.quietHoursStart != null ? int(input.quietHoursStart, 0, 23, 22) : null, quietHoursEnd: input.quietHoursEnd != null ? int(input.quietHoursEnd, 0, 23, 7) : null,
    keyCountry: keys.keyCountry, keyGenders: keys.keyGenders, version: 1, lastEvaluatedAt: null, lastDigestAt: null, createdAt: now, updatedAt: now, deletedAt: null,
  });
  await audit(deps, { id: userId }, "blueprint_created", "blueprint", bp.id, { pillar, watch });
  await enqueue(deps, "blueprint_eval", `bp:${bp.id}:eval`, { blueprintId: bp.id, reason: "blueprint_changed", alert: false });
  return bp;
}

async function ownBlueprint(deps: Deps, userId: string, id: string): Promise<BlueprintRow> {
  const bp = await deps.store.one("blueprints", { id: needUuid(id, "blueprint id"), ownerUserId: userId, deletedAt: null });
  return bp ?? fail(404, "not_found", "Blueprint not found");
}

export async function updateBlueprint(deps: Deps, userId: string, id: string, input: Record<string, unknown>) {
  const bp = await ownBlueprint(deps, userId, id);
  const cfg = await getConfig(deps);
  const lim = await limitsFor(deps, userId, cfg);
  const patch: Partial<BlueprintRow> = { updatedAt: deps.now(), version: bp.version + 1 };
  let re = false;
  if ("name" in input) patch.name = text(input.name, 60, 1, "Name");
  if ("criteria" in input) {
    const parsed = sanitiseCriteria(input.criteria);
    if (!parsed.ok) return fail(400, "invalid_criteria", parsed.error);
    if (!hasCriteria(parsed.criteria)) return fail(400, "invalid_criteria", "Add at least one preference");
    patch.criteria = parsed.criteria;
    Object.assign(patch, selectionKeys(parsed.criteria));
    re = true;
  }
  if ("threshold" in input) { patch.threshold = int(input.threshold, cfg.blueprint.minThreshold, cfg.blueprint.maxThreshold, bp.threshold); re = true; }
  if ("status" in input) patch.status = oneOf(input.status, ["active", "paused"] as const, "status");
  if ("watchEnabled" in input) {
    if (input.watchEnabled === true && !lim.watch) return fail(402, "entitlement_required", "Blueprint Watch needs Blueprint Plus or Premium");
    patch.watchEnabled = input.watchEnabled === true;
    if (patch.watchEnabled) patch.watchStatus = "active";
  }
  if ("watchFrequency" in input) patch.watchFrequency = oneOf<WatchFrequency>(input.watchFrequency, FREQ, "frequency");
  if ("quietHoursStart" in input) patch.quietHoursStart = input.quietHoursStart == null ? null : int(input.quietHoursStart, 0, 23, 22);
  if ("quietHoursEnd" in input) patch.quietHoursEnd = input.quietHoursEnd == null ? null : int(input.quietHoursEnd, 0, 23, 7);
  const [u] = await deps.store.update("blueprints", { id: bp.id }, patch);
  if (re) await enqueue(deps, "blueprint_eval", `bp:${bp.id}:eval`, { blueprintId: bp.id, reason: "blueprint_changed", alert: false });
  await audit(deps, { id: userId }, "blueprint_updated", "blueprint", bp.id, { fields: Object.keys(input) });
  return u;
}

export async function deleteBlueprint(deps: Deps, userId: string, id: string) {
  const bp = await ownBlueprint(deps, userId, id);
  await deps.store.update("blueprints", { id: bp.id }, { deletedAt: deps.now(), status: "paused", watchEnabled: false, updatedAt: deps.now() });
  await deps.store.remove("blueprintCandidates", { blueprintId: bp.id });
  return { deleted: true };
}

export const listBlueprints = (deps: Deps, userId: string) => deps.store.select("blueprints", { ownerUserId: userId, deletedAt: null }, { order: ["createdAt", "desc"] });

// ------------------------------------------------------------------ evaluation of the whole candidate pool
async function poolFor(deps: Deps, bp: BlueprintRow, now: number) {
  const visCol = bp.pillar === "love" ? "visLove" : bp.pillar === "friends" ? "visFriends" : "visNikah";
  const where: Record<string, unknown> = { status: "active", enabledPillars: { contains: [bp.pillar] }, [visCol]: "discoverable" };
  if (bp.keyCountry) where.countryCode = bp.keyCountry;
  if (bp.keyGenders.length > 0) where.gender = { in: bp.keyGenders };
  void now;
  return deps.store.select("profiles", where as never, { order: ["lastActiveAt", "desc"], limit: PREFETCH });
}

/**
 * Re-scores the whole pool for one Blueprint and refreshes the cached candidate rows. When `alert` is false (a new or
 * edited Blueprint) the currently-qualifying members become a silent baseline so only FUTURE entrants alert.
 */
export async function refreshBlueprint(deps: Deps, bpId: string, opts: { alert: boolean; reason: "blueprint_changed" | "reconciliation" }) {
  const bp = await deps.store.one("blueprints", { id: bpId, deletedAt: null });
  if (!bp) return { qualified: 0, alerted: 0 };
  const owner = await loadFacts(deps, bp.ownerUserId);
  const now = deps.now();
  if (!owner || owner.profile.status !== "active") return { qualified: 0, alerted: 0 };
  const cfg = await getConfig(deps);
  const [pool, blocked, questions, existing] = await Promise.all([
    poolFor(deps, bp, now), blockedSet(deps, owner.profile.userId), activeQuestions(deps, bp.pillar),
    deps.store.select("blueprintCandidates", { blueprintId: bp.id }),
  ]);
  const facts = await loadFactsBatch(deps, pool.map((p) => p.userId).filter((id) => id !== owner.profile.userId));
  const prior = new Map(existing.map((c) => [c.candidateUserId, c]));
  const seen = new Set<string>();
  let qualified = 0, alerted = 0;
  for (const [id, cand] of facts) {
    const ev = evaluateCandidate(bp, owner, cand, { now, blocked, questions, cfg });
    seen.add(id);
    const old = prior.get(id);
    const version = materialVersion(cand);
    if (ev.qualifies && ev.score) {
      qualified += 1;
      await deps.store.upsert("blueprintCandidates", {
        blueprintId: bp.id, candidateUserId: id, actionState: old?.actionState ?? "new", qualified: true, fit: ev.score.fit, matchedCount: ev.score.matchedCount,
        assessableCount: ev.score.assessableCount, mustHavePassed: true, score: { undisclosed: ev.score.undisclosed } as Record<string, unknown>, candidateVersion: version,
        firstQualifiedAt: old?.firstQualifiedAt ?? now, lastQualifiedAt: now, lastNotifiedAt: old?.lastNotifiedAt ?? null, updatedAt: now,
      }, ["blueprintId", "candidateUserId"]);
      if (bp.watchEnabled && bp.watchStatus === "active" && bp.status === "active") {
        const r = await notifyQualified(deps, bp, owner, cand, ev.score.fit, opts.alert ? opts.reason : "blueprint_changed", { silent: !opts.alert });
        if (r === "sent") alerted += 1;
      }
    } else if (old?.qualified) {
      await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: id }, { qualified: false, updatedAt: now });
    }
  }
  // Candidates that left the pool entirely (hidden, deactivated, deleted) stop qualifying.
  for (const old of existing) if (old.qualified && !seen.has(old.candidateUserId)) await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: old.candidateUserId }, { qualified: false, updatedAt: now });
  await deps.store.update("blueprints", { id: bp.id }, { lastEvaluatedAt: now });
  return { qualified, alerted };
}

// ------------------------------------------------------------------ recommendations (always revalidated on read)
export async function recommendations(deps: Deps, userId: string, id: string, q: { page?: number; pageSize?: number } = {}) {
  const bp = await ownBlueprint(deps, userId, id);
  const owner = await requireViewer(deps, userId);
  const cfg = await getConfig(deps);
  const lim = await limitsFor(deps, userId, cfg);
  const now = deps.now();
  const rows = (await deps.store.select("blueprintCandidates", { blueprintId: bp.id, qualified: true, actionState: { in: ["new", "viewed", "saved", "liked", "interest_submitted"] } }, { order: ["fit", "desc"], limit: 400 }));
  const [facts, blocked, questions] = await Promise.all([loadFactsBatch(deps, rows.map((r) => r.candidateUserId)), blockedSet(deps, userId), activeQuestions(deps, bp.pillar)]);
  const live: Array<{ row: BlueprintCandidateRow; cand: MemberFacts; ev: Evaluation }> = [];
  for (const row of rows) {
    const cand = facts.get(row.candidateUserId);
    const ev = cand ? evaluateCandidate(bp, owner, cand, { now, blocked, questions, cfg }) : null;
    if (!cand || !ev || !ev.qualifies) {
      // Stale cache entry: the member is no longer eligible. Drop it silently and never expose it.
      await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: row.candidateUserId }, { qualified: false, updatedAt: now });
      continue;
    }
    live.push({ row, cand, ev });
  }
  live.sort((a, b) => (b.ev.score?.fit ?? 0) - (a.ev.score?.fit ?? 0) || b.cand.profile.lastActiveAt - a.cand.profile.lastActiveAt);
  const capped = live.slice(0, lim.recLimit);
  const { page, pageSize, offset } = clampPage(q.page, q.pageSize);
  const items = [];
  for (const l of capped.slice(offset, offset + pageSize)) {
    const media = await mediaForViewer(deps, userId, l.cand.profile.userId, { coverOnly: true });
    items.push({
      card: projectCard(owner, l.cand, bp.pillar, media),
      fit: l.ev.score!.fit, matchedCount: l.ev.score!.matchedCount, assessableCount: l.ev.score!.assessableCount, explanation: l.ev.score!.explanation,
      breakdown: l.ev.score!.breakdown.map((b) => ({ label: b.label, priority: b.priority, outcome: b.outcome })),
      undisclosed: l.ev.score!.undisclosed, actionState: l.row.actionState, disclaimer: l.ev.score!.disclaimer,
    });
  }
  return { blueprintId: bp.id, items, page, pageSize, total: capped.length, limitedByPlan: live.length > capped.length, hasMore: offset + pageSize < capped.length };
}

export async function candidateAction(deps: Deps, userId: string, id: string, candidateId: string, action: CandidateActionState | "like") {
  const bp = await ownBlueprint(deps, userId, id);
  const act = oneOf(action, ["viewed", "saved", "dismissed", "muted", "like", "interest_submitted"] as const, "action");
  const row = await deps.store.one("blueprintCandidates", { blueprintId: bp.id, candidateUserId: needUuid(candidateId, "member id") });
  if (!row) return fail(404, "not_found", "Candidate not found");
  const now = deps.now();
  if (act === "like") {
    const r = await react(deps, userId, candidateId, bp.pillar, "like");
    await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: candidateId }, { actionState: "liked", updatedAt: now });
    return r;
  }
  if (act === "saved") await save(deps, userId, candidateId, bp.pillar, true);
  await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: candidateId }, { actionState: act, updatedAt: now });
  return { actionState: act };
}
