/** Likes, passes, matches, saved profiles, blocks and reports. Matching is decided inside one DB transaction. */
import { dealbreakerConflicts } from "../engines/compatibility";
import { isCandidateEligible } from "../engines/eligibility";
import { fail, LIMITS } from "../settings";
import type { MatchRow, Pillar, ReportRow } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { assertCanReach } from "./discovery";
import { hasEntitlement } from "./entitlements";
import { activeQuestions, blockedSet, loadFactsBatch, requireViewer } from "./facts";
import { mediaForViewer } from "./media";
import { audit, enforceRate, needUuid, oneOf, text } from "./util";
import { waliMilestone } from "./wali";

const PILLARS = ["love", "friends", "nikah"] as const;

export async function react(deps: Deps, userId: string, targetId: string, pillarIn: Pillar, kind: "like" | "pass") {
  const pillar = oneOf<Pillar>(pillarIn, PILLARS, "pillar");
  const { viewer, target } = await assertCanReach(deps, userId, targetId, pillar);
  if (!viewer.profile.enabledPillars.includes(pillar)) return fail(403, "pillar_disabled", "Turn this section on in your settings first");
  if (dealbreakerConflicts(viewer, target, pillar, await activeQuestions(deps, pillar)).length > 0) {
    return fail(404, "not_found", "Member not found");
  }
  if (kind === "like") {
    const premium = await hasEntitlement(deps, userId, "premium");
    if (!premium) await enforceRate(deps, userId, "like", LIMITS.likesPerDayFree, DAY_MS);
  }
  let res;
  try {
    res = await deps.store.recordReaction(userId, targetId, pillar, kind);
  } catch (e) {
    if (e instanceof Error && /Blocked/.test(e.message)) return fail(404, "not_found", "Member not found");
    throw e;
  }
  if (res.matched && res.matchId) {
    const url = `/connections/matches/${res.matchId}`;
    await Promise.all([
      deps.notifier.notify({ recipientId: userId, actorId: targetId, kind: "connections", title: "It's a match", body: `You and ${target.profile.displayName} like each other.`, url, contextType: "connections_match", contextId: res.matchId }),
      deps.notifier.notify({ recipientId: targetId, actorId: userId, kind: "connections", title: "It's a match", body: `You and ${viewer.profile.displayName} like each other.`, url, contextType: "connections_match", contextId: res.matchId }),
    ]);
    if (pillar === "nikah") {
      await waliMilestone(deps, userId, "A Nikah match was made.");
      await waliMilestone(deps, targetId, "A Nikah match was made.");
    }
  }
  return res;
}

export async function save(deps: Deps, userId: string, targetId: string, pillar: Pillar, on: boolean) {
  await assertCanReach(deps, userId, targetId, oneOf<Pillar>(pillar, PILLARS, "pillar"));
  if (on) await deps.store.upsert("savedProfiles", { userId, targetUserId: targetId, createdAt: deps.now() }, ["userId", "targetUserId"]);
  else await deps.store.remove("savedProfiles", { userId, targetUserId: targetId });
  return { saved: on };
}

export async function listSaved(deps: Deps, userId: string, pillar: Pillar) {
  const viewer = await requireViewer(deps, userId);
  const rows = await deps.store.select("savedProfiles", { userId }, { order: ["createdAt", "desc"], limit: 100 });
  const facts = await loadFactsBatch(deps, rows.map((r) => r.targetUserId));
  const out = [];
  for (const r of rows) {
    const f = facts.get(r.targetUserId);
    if (!f || f.profile.status !== "active") continue;
    try {
      await assertCanReach(deps, userId, r.targetUserId, pillar); // saved profiles that became hidden/blocked disappear
    } catch { continue; }
    out.push({ userId: f.profile.userId, displayName: f.profile.displayName, age: f.age, cover: (await mediaForViewer(deps, userId, f.profile.userId, { coverOnly: true }))[0] ?? null, savedAt: r.createdAt });
  }
  void viewer;
  return out;
}

export async function listMatches(deps: Deps, userId: string, pillar?: Pillar) {
  await requireViewer(deps, userId);
  const [a, b] = await Promise.all([
    deps.store.select("matches", { userA: userId, status: "active", ...(pillar ? { pillar } : {}) }),
    deps.store.select("matches", { userB: userId, status: "active", ...(pillar ? { pillar } : {}) }),
  ]);
  const matches = [...a, ...b].sort((x, y) => y.createdAt - x.createdAt);
  const facts = await loadFactsBatch(deps, matches.map((m) => (m.userA === userId ? m.userB : m.userA)));
  const out = [];
  for (const m of matches) {
    const otherId = m.userA === userId ? m.userB : m.userA;
    const f = facts.get(otherId);
    if (!f || f.profile.status !== "active") continue;
    out.push({
      matchId: m.id, pillar: m.pillar, origin: m.originType, createdAt: m.createdAt, threadId: m.threadId,
      other: { userId: otherId, displayName: f.profile.displayName, age: f.age, verified: f.verified, cover: (await mediaForViewer(deps, userId, otherId, { coverOnly: true }))[0] ?? null },
    });
  }
  return out;
}

/** The authorisation primitive for every chat-level feature: the caller's ACTIVE match, or a 404. */
export async function requireActiveMatch(deps: Deps, userId: string, matchId: string): Promise<MatchRow> {
  const m = await deps.store.one("matches", { id: needUuid(matchId, "match id") });
  if (!m || (m.userA !== userId && m.userB !== userId)) return fail(404, "not_found", "Match not found");
  if (m.status !== "active") return fail(409, "match_inactive", "This connection has ended");
  return m;
}

export async function unmatch(deps: Deps, userId: string, matchId: string) {
  const m = await requireActiveMatch(deps, userId, matchId);
  const now = deps.now();
  await deps.store.update("matches", { id: m.id, status: "active" }, { status: "unmatched", unmatchedAt: now, unmatchedBy: userId });
  // Remove both reactions for this pillar so a later like cannot instantly re-match without fresh consent.
  await deps.store.remove("reactions", { actorUserId: m.userA, targetUserId: m.userB, pillar: m.pillar });
  await deps.store.remove("reactions", { actorUserId: m.userB, targetUserId: m.userA, pillar: m.pillar });
  await deps.store.update("photoPermissions", { ownerUserId: m.userA, granteeUserId: m.userB, revokedAt: null }, { revokedAt: now });
  await deps.store.update("photoPermissions", { ownerUserId: m.userB, granteeUserId: m.userA, revokedAt: null }, { revokedAt: now });
  const open = await deps.store.select("chatChallenges", { matchId: m.id, status: "proposed" });
  for (const c of open) {
    await deps.store.update("chatChallenges", { id: c.id }, { status: "cancelled", respondedAt: now });
    if (c.challengeId) await deps.challenges?.cancel(c.challengeId).catch(() => undefined);
  }
  await deps.store.update("chatWhatsapp", { matchId: m.id }, { enabled: false, enabledAt: null, updatedAt: now });
  await audit(deps, { id: userId }, "unmatched", "match", m.id, {});
  return { status: "unmatched" as const };
}

export async function block(deps: Deps, userId: string, targetId: string, reason?: string) {
  needUuid(targetId, "member id");
  if (userId === targetId) return fail(400, "invalid_target", "You cannot block yourself");
  if (!(await deps.store.one("accounts", { id: targetId }))) return fail(404, "not_found", "Member not found");
  await deps.store.blockUser(userId, targetId, reason ? text(reason, 200) : null);
  await audit(deps, { id: userId }, "blocked", "user", targetId, {});
  return { blocked: true };
}

export async function unblock(deps: Deps, userId: string, targetId: string) {
  await deps.store.remove("blocks", { blockerUserId: userId, blockedUserId: needUuid(targetId, "member id") });
  await audit(deps, { id: userId }, "unblocked", "user", targetId, {});
  return { blocked: false };
}

export async function listBlocked(deps: Deps, userId: string) {
  const rows = await deps.store.select("blocks", { blockerUserId: userId });
  const accts = await deps.store.select("accounts", { id: { in: rows.map((r) => r.blockedUserId) } });
  const names = new Map(accts.map((a) => [a.id, a.username]));
  return rows.map((r) => ({ userId: r.blockedUserId, username: names.get(r.blockedUserId) ?? null, createdAt: r.createdAt }));
}

/** Premium: who liked me. Always revalidated; hidden/blocked/underage senders never appear. Free members get a count. */
export async function whoLikedMe(deps: Deps, userId: string, pillar: Pillar) {
  const viewer = await requireViewer(deps, userId);
  const raw = await deps.store.select("reactions", { targetUserId: userId, pillar, kind: "like" }, { order: ["createdAt", "desc"], limit: 200 });
  const mine = new Set((await deps.store.select("reactions", { actorUserId: userId, pillar })).map((r) => r.targetUserId));
  const ids = raw.map((r) => r.actorUserId).filter((id) => !mine.has(id));
  const facts = await loadFactsBatch(deps, ids);
  const blocked = await blockedSet(deps, userId);
  const eligible = ids.filter((id) => {
    const f = facts.get(id);
    return f && isCandidateEligible(viewer, f, pillar, { now: deps.now(), blocked, mode: "direct" }).ok;
  });
  if (!(await hasEntitlement(deps, userId, "see_likes"))) return { premium: false as const, count: eligible.length, items: [] };
  const items = [];
  for (const id of eligible.slice(0, 50)) {
    const f = facts.get(id)!;
    items.push({ userId: id, displayName: f.profile.displayName, age: f.age, cover: (await mediaForViewer(deps, userId, id, { coverOnly: true }))[0] ?? null });
  }
  return { premium: true as const, count: eligible.length, items };
}

const REPORT_TARGETS = ["profile", "request", "introduction", "media", "message", "activity"] as const;
export async function report(
  deps: Deps, userId: string,
  input: { targetType: ReportRow["targetType"]; targetId: string; targetUserId?: string | null; reason: string; details?: string },
) {
  await enforceRate(deps, userId, "report", 10, DAY_MS);
  const targetType = oneOf(input.targetType, REPORT_TARGETS, "target type");
  const row = await deps.store.insert("reports", {
    reporterUserId: userId, targetUserId: input.targetUserId ? needUuid(input.targetUserId) : null, targetType,
    targetId: text(input.targetId, 80, 1, "Target"), reason: text(input.reason, 80, 3, "Reason"), details: text(input.details ?? "", 1000),
    status: "open", handledBy: null, resolution: null, createdAt: deps.now(), resolvedAt: null,
  });
  await audit(deps, { id: userId }, "report_filed", "report", row.id, { targetType });
  return { id: row.id };
}