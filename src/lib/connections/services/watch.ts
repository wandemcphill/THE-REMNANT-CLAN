/**
 * Blueprint Watch: event-driven alerts on a durable queue. A profile change enqueues ONE coalesced job; the worker
 * evaluates only Blueprints whose indexed selection keys can match, never every Blueprint. connections_blueprint_deliveries
 * (unique per blueprint + candidate + material profile version) is the de-duplication authority, so retries, concurrent
 * workers and ordinary profile edits can never produce a second alert. A reconciliation sweep catches any missed event.
 */
import { materialVersion } from "../engines/blueprint";
import { StoreConflictError } from "../store";
import type { BlueprintRow, DeliveryRow, JobRow, MemberFacts } from "../types";
import { HOUR_MS, type Deps } from "./deps";
import { blockedSet, getConfig, loadFacts, loadFactsBatch, activeQuestions } from "./facts";
import { enqueue, type ProfileEventReason } from "./jobs";
import { evaluateCandidate, limitsFor, refreshBlueprint } from "./blueprint";
import { expireDue } from "./requests";
import { pairKey } from "./util";

export type NotifyOutcome = "sent" | "queued" | "suppressed" | "baseline" | "duplicate";
const MAX_DELIVERY_ATTEMPTS = 5;

export function inQuietHours(bp: Pick<BlueprintRow, "quietHoursStart" | "quietHoursEnd">, owner: MemberFacts, nowMs: number): boolean {
  if (bp.quietHoursStart == null || bp.quietHoursEnd == null || bp.quietHoursStart === bp.quietHoursEnd) return false;
  const offset = owner.profile.countryCode === "NG" ? 1 : 0; // documented: NG is UTC+1; other countries default to UTC
  const h = (new Date(nowMs).getUTCHours() + offset) % 24;
  return bp.quietHoursStart < bp.quietHoursEnd ? h >= bp.quietHoursStart && h < bp.quietHoursEnd : h >= bp.quietHoursStart || h < bp.quietHoursEnd;
}

async function sendAlert(deps: Deps, bp: BlueprintRow, cand: MemberFacts, fit: number, deliveryId: string, candidateId: string) {
  try {
    await deps.notifier.notify({
      recipientId: bp.ownerUserId, actorId: null, kind: "connections", title: "New Blueprint match",
      body: `${cand.profile.displayName} matches “${bp.name}” (${fit}% fit).`, url: `/connections/blueprint/${bp.id}`, contextType: "connections_blueprint", contextId: bp.id,
    });
  } catch (e) {
    const d = await deps.store.one("deliveries", { id: deliveryId });
    await deps.store.update("deliveries", { id: deliveryId }, { status: "failed", attempts: (d?.attempts ?? 0) + 1, lastError: e instanceof Error ? e.message.slice(0, 200) : "notify failed" });
    throw e;
  }
  const now = deps.now();
  await deps.store.update("deliveries", { id: deliveryId }, { status: "sent", sentAt: now, lastError: null });
  await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: candidateId }, { lastNotifiedAt: now });
}

/** Decides what to do about ONE qualifying (blueprint, candidate) and records it in the delivery ledger. */
export async function notifyQualified(
  deps: Deps, bp: BlueprintRow, owner: MemberFacts, cand: MemberFacts, fit: number,
  reason: DeliveryRow["triggerReason"], opts: { silent?: boolean } = {},
): Promise<NotifyOutcome> {
  const version = materialVersion(cand);
  const candidateId = cand.profile.userId;
  const existing = await deps.store.one("deliveries", { blueprintId: bp.id, candidateUserId: candidateId, candidateVersion: version });
  if (existing) {
    // Only an explicit retry of a FAILED send is ever repeated; everything else is a duplicate by construction.
    if (existing.status === "failed" && existing.attempts < MAX_DELIVERY_ATTEMPTS && !opts.silent) {
      await sendAlert(deps, bp, cand, fit, existing.id, candidateId);
      return "sent";
    }
    return "duplicate";
  }
  const cfg = await getConfig(deps);
  const now = deps.now();
  const row = await deps.store.one("blueprintCandidates", { blueprintId: bp.id, candidateUserId: candidateId });
  const [ua, ub] = pairKey(owner.profile.userId, candidateId);
  const alreadyActed =
    (await deps.store.count("reactions", { actorUserId: owner.profile.userId, targetUserId: candidateId, pillar: bp.pillar })) > 0 ||
    (await deps.store.count("matches", { userA: ua, userB: ub, pillar: bp.pillar, status: "active" })) > 0 ||
    row?.actionState === "dismissed" || row?.actionState === "muted";
  const base = { blueprintId: bp.id, ownerUserId: owner.profile.userId, candidateUserId: candidateId, triggerReason: reason, fitAtAlert: fit, candidateVersion: version, channel: "in_app", attempts: 0, lastError: null, qualifiedAt: now, sentAt: null, createdAt: now } as const;
  const record = async (status: DeliveryRow["status"]) => {
    try {
      return await deps.store.insert("deliveries", { ...base, status });
    } catch (e) {
      if (e instanceof StoreConflictError) return null; // a concurrent worker won: that worker owns the alert
      throw e;
    }
  };
  if (opts.silent) return (await record("suppressed_duplicate")) ? "baseline" : "duplicate";
  if (alreadyActed || bp.watchFrequency === "off") return (await record("suppressed_duplicate")) ? "suppressed" : "duplicate";
  if (row?.lastNotifiedAt && now - row.lastNotifiedAt < cfg.blueprint.notifyCooldownHours * HOUR_MS) return (await record("suppressed_duplicate")) ? "suppressed" : "duplicate";
  if (bp.watchFrequency !== "instant" || inQuietHours(bp, owner, now)) return (await record("queued_digest")) ? "queued" : "duplicate";
  const d = await record("queued_digest");
  if (!d) return "duplicate";
  await sendAlert(deps, bp, cand, fit, d.id, candidateId);
  return "sent";
}

const toReason = (r: ProfileEventReason): DeliveryRow["triggerReason"] => r;

/** A member joined / changed a material attribute / changed visibility or verification. */
export async function processProfileEvent(deps: Deps, userId: string, reason: ProfileEventReason) {
  const stats = { checked: 0, alerted: 0, queued: 0, withdrawn: 0 };
  const cand = await loadFacts(deps, userId);
  const now = deps.now();
  const cfg = await getConfig(deps);
  if (!cfg.blueprint.enabled) return stats;
  // A member who is no longer discoverable stops qualifying everywhere, immediately.
  const live = cand && cand.profile.status === "active";
  const rows = await deps.store.select("blueprintCandidates", { candidateUserId: userId, qualified: true });
  if (!live) {
    for (const r of rows) await deps.store.update("blueprintCandidates", { blueprintId: r.blueprintId, candidateUserId: userId }, { qualified: false, updatedAt: now });
    stats.withdrawn = rows.length;
    return stats;
  }
  const questionsCache = new Map<string, Awaited<ReturnType<typeof activeQuestions>>>();
  const seen = new Set<string>();
  for (const pillar of cand.profile.enabledPillars) {
    const bps = await deps.store.select("blueprints", {
      pillar, watchEnabled: true, status: "active", watchStatus: "active", deletedAt: null,
    }, { limit: 2000 });
    const relevant = bps.filter((b) => (!b.keyCountry || b.keyCountry === cand.profile.countryCode) && (b.keyGenders.length === 0 || b.keyGenders.includes(cand.profile.gender)) && b.ownerUserId !== userId);
    const owners = await loadFactsBatch(deps, [...new Set(relevant.map((b) => b.ownerUserId))]);
    if (!questionsCache.has(pillar)) questionsCache.set(pillar, await activeQuestions(deps, pillar));
    for (const bp of relevant) {
      const owner = owners.get(bp.ownerUserId);
      if (!owner || owner.profile.status !== "active") continue;
      if (!(await limitsFor(deps, bp.ownerUserId, cfg)).watch) {
        await deps.store.update("blueprints", { id: bp.id }, { watchStatus: "paused" });
        continue;
      }
      stats.checked += 1;
      seen.add(bp.id);
      const ev = evaluateCandidate(bp, owner, cand, { now, blocked: await blockedSet(deps, bp.ownerUserId), questions: questionsCache.get(pillar)!, cfg });
      const prior = await deps.store.one("blueprintCandidates", { blueprintId: bp.id, candidateUserId: userId });
      if (ev.qualifies && ev.score) {
        await deps.store.upsert("blueprintCandidates", {
          blueprintId: bp.id, candidateUserId: userId, actionState: prior?.actionState ?? "new", qualified: true, fit: ev.score.fit, matchedCount: ev.score.matchedCount,
          assessableCount: ev.score.assessableCount, mustHavePassed: true, score: { undisclosed: ev.score.undisclosed } as Record<string, unknown>, candidateVersion: materialVersion(cand),
          firstQualifiedAt: prior?.firstQualifiedAt ?? now, lastQualifiedAt: now, lastNotifiedAt: prior?.lastNotifiedAt ?? null, updatedAt: now,
        }, ["blueprintId", "candidateUserId"]);
        const out = await notifyQualified(deps, bp, owner, cand, ev.score.fit, toReason(reason));
        if (out === "sent") stats.alerted += 1;
        if (out === "queued") stats.queued += 1;
      } else if (prior?.qualified) {
        await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: userId }, { qualified: false, updatedAt: now });
        stats.withdrawn += 1;
      }
    }
  }
  // Blueprints that no longer even select this member (e.g. they switched pillar/visibility) must drop them too.
  for (const r of rows) if (!seen.has(r.blueprintId)) {
    await deps.store.update("blueprintCandidates", { blueprintId: r.blueprintId, candidateUserId: userId }, { qualified: false, updatedAt: now });
    stats.withdrawn += 1;
  }
  return stats;
}

/** Sends one batched notification for a Blueprint's queued deliveries after re-validating every candidate. */
export async function processDigest(deps: Deps, bpId: string) {
  const bp = await deps.store.one("blueprints", { id: bpId, deletedAt: null });
  if (!bp || !bp.watchEnabled || bp.watchStatus !== "active" || bp.status !== "active") return { sent: 0, dropped: 0 };
  const owner = await loadFacts(deps, bp.ownerUserId);
  const queued = await deps.store.select("deliveries", { blueprintId: bp.id, status: "queued_digest" }, { limit: 200 });
  if (!owner || queued.length === 0) return { sent: 0, dropped: 0 };
  const now = deps.now();
  if (bp.watchFrequency === "instant" && inQuietHours(bp, owner, now)) return { sent: 0, dropped: 0 };
  const cfg = await getConfig(deps);
  const [facts, blocked, questions] = await Promise.all([loadFactsBatch(deps, queued.map((q) => q.candidateUserId)), blockedSet(deps, bp.ownerUserId), activeQuestions(deps, bp.pillar)]);
  const ok: DeliveryRow[] = [];
  let dropped = 0;
  for (const d of queued) {
    const c = facts.get(d.candidateUserId);
    const ev = c ? evaluateCandidate(bp, owner, c, { now, blocked, questions, cfg }) : null;
    if (!c || !ev?.qualifies) {
      await deps.store.update("deliveries", { id: d.id }, { status: "suppressed_ineligible" });
      dropped += 1;
    } else ok.push(d);
  }
  if (ok.length > 0) {
    await deps.notifier.notify({
      recipientId: bp.ownerUserId, actorId: null, kind: "connections", title: "Blueprint digest",
      body: `${ok.length} new member${ok.length === 1 ? "" : "s"} match “${bp.name}”.`, url: `/connections/blueprint/${bp.id}`, contextType: "connections_blueprint", contextId: bp.id,
    });
    for (const d of ok) {
      await deps.store.update("deliveries", { id: d.id }, { status: "sent", sentAt: now });
      await deps.store.update("blueprintCandidates", { blueprintId: bp.id, candidateUserId: d.candidateUserId }, { lastNotifiedAt: now });
    }
  }
  await deps.store.update("blueprints", { id: bp.id }, { lastDigestAt: now });
  return { sent: ok.length, dropped };
}

/** Safety net: re-evaluates stale Watch Blueprints and schedules due digests. Idempotent and cheap to over-run. */
export async function reconcile(deps: Deps) {
  const cfg = await getConfig(deps);
  const now = deps.now();
  const watched = await deps.store.select("blueprints", { watchEnabled: true, status: "active", watchStatus: "active", deletedAt: null }, { limit: 5000 });
  let evals = 0, digests = 0;
  for (const bp of watched) {
    if (!bp.lastEvaluatedAt || bp.lastEvaluatedAt < now - cfg.blueprint.reconcileHours * HOUR_MS) {
      if ((await enqueue(deps, "blueprint_eval", `bp:${bp.id}:eval`, { blueprintId: bp.id, reason: "reconciliation", alert: true })) === "queued") evals += 1;
    }
    const period = bp.watchFrequency === "weekly" ? 7 * 24 * HOUR_MS : bp.watchFrequency === "daily" ? 24 * HOUR_MS : 0;
    if (bp.watchFrequency !== "off" && now - (bp.lastDigestAt ?? 0) >= period) {
      if ((await deps.store.count("deliveries", { blueprintId: bp.id, status: "queued_digest" })) > 0) {
        if ((await enqueue(deps, "digest", `bp:${bp.id}:digest`, { blueprintId: bp.id })) === "queued") digests += 1;
      }
    }
  }
  return { evals, digests };
}

const backoffMs = (attempts: number) => Math.min(HOUR_MS, 30_000 * 2 ** Math.max(0, attempts - 1));

async function runJob(deps: Deps, job: JobRow) {
  const p = job.payload as Record<string, unknown>;
  switch (job.kind) {
    case "profile_event": return processProfileEvent(deps, String(p.userId), (p.reason as ProfileEventReason) ?? "profile_updated");
    case "blueprint_eval": return refreshBlueprint(deps, String(p.blueprintId), { alert: p.alert === true, reason: p.reason === "reconciliation" ? "reconciliation" : "blueprint_changed" });
    case "digest": return processDigest(deps, String(p.blueprintId));
    case "reconcile": return reconcile(deps);
    case "expire": return expireDue(deps);
  }
}

/** One worker tick: schedule housekeeping, claim due jobs (SKIP LOCKED in SQL), run them, retry with backoff, dead-letter. */
export async function runWorker(deps: Deps, limit = 50) {
  const now = deps.now();
  const bucket = Math.floor(now / HOUR_MS);
  // Housekeeping is bucketed (hourly / 15 min). The pending-only unique index would let a finished job be re-created on the
  // very next tick, so check for ANY job with this bucket key first.
  const schedule = async (kind: "reconcile" | "expire", key: string) => {
    if (!(await deps.store.one("jobs", { dedupeKey: key }))) await enqueue(deps, kind, key, {});
  };
  await schedule("reconcile", `reconcile:${bucket}`);
  await schedule("expire", `expire:${Math.floor(now / (15 * 60_000))}`);
  const jobs = await deps.store.claimJobs(limit);
  const out = { claimed: jobs.length, done: 0, retried: 0, dead: 0 };
  for (const job of jobs) {
    try {
      await runJob(deps, job);
      await deps.store.update("jobs", { id: job.id }, { status: "done", finishedAt: deps.now(), lastError: null });
      out.done += 1;
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      if (job.attempts >= job.maxAttempts) {
        await deps.store.update("jobs", { id: job.id }, { status: "dead", finishedAt: deps.now(), lastError: msg });
        out.dead += 1;
      } else {
        await deps.store.update("jobs", { id: job.id }, { status: "pending", lockedAt: null, runAfter: deps.now() + backoffMs(job.attempts), lastError: msg });
        out.retried += 1;
      }
    }
  }
  return out;
}
