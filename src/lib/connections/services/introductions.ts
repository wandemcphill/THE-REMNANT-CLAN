/** Introductions: a member introduces two others; NOTHING connects until BOTH participants accept. */
import { dealbreakerConflicts } from "../engines/compatibility";
import { isCandidateEligible } from "../engines/eligibility";
import { fail, LIMITS } from "../settings";
import { StoreConflictError } from "../store";
import type { IntroductionRow, Pillar } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { activeQuestions, blockedSet, loadFactsBatch, requireViewer } from "./facts";
import { mediaForViewer } from "./media";
import { projectCard } from "./projection";
import { waliMilestone } from "./wali";
import { audit, enforceRate, needUuid, oneOf, pairKey, text } from "./util";

export async function createIntroduction(
  deps: Deps, referrerId: string, input: { participantA: string; participantB: string; context: Pillar; note: string },
): Promise<IntroductionRow> {
  const referrer = await requireViewer(deps, referrerId);
  const context = oneOf<Pillar>(input.context, ["love", "friends", "nikah"], "context");
  const a = needUuid(input.participantA, "member"), b = needUuid(input.participantB, "member");
  if (a === b || a === referrerId || b === referrerId) return fail(400, "invalid_target", "Choose two other members");
  const note = text(input.note, 400, 3, "Note");
  const generic = () => fail(422, "not_eligible", "These two members cannot be introduced");

  const facts = await loadFactsBatch(deps, [a, b]);
  const fa = facts.get(a), fb = facts.get(b);
  if (!fa || !fb) return generic();
  const [ua, ub] = pairKey(referrerId, a), [va, vb] = pairKey(referrerId, b);
  // The referrer must genuinely know both people on TRC: an active connection with each.
  const [ma, mb] = await Promise.all([
    deps.store.count("matches", { userA: ua, userB: ub, status: "active" }),
    deps.store.count("matches", { userA: va, userB: vb, status: "active" }),
  ]);
  if (ma === 0 || mb === 0) return fail(403, "not_connected", "You can only introduce people you are connected with");

  const blocked = await blockedSet(deps, referrerId);
  const pairBlocked = (await deps.store.count("blocks", { blockerUserId: a, blockedUserId: b })) + (await deps.store.count("blocks", { blockerUserId: b, blockedUserId: a }));
  if (blocked.has(a) || blocked.has(b) || pairBlocked > 0) return generic();
  if (!fa.profile.allowIntroductions || !fb.profile.allowIntroductions) return generic();
  const ctx = { now: deps.now(), blocked: new Set<string>(), mode: "direct" as const };
  if (!isCandidateEligible(fa, fb, context, ctx).ok || !isCandidateEligible(fb, fa, context, ctx).ok) return generic();
  if (dealbreakerConflicts(fa, fb, context, await activeQuestions(deps, context)).length > 0) return generic();

  const [pa, pb] = pairKey(a, b);
  if ((await deps.store.count("matches", { userA: pa, userB: pb, pillar: context, status: "active" })) > 0) return fail(409, "already_connected", "They are already connected");
  const since = deps.now() - LIMITS.introPairCooldownDays * DAY_MS;
  const prior = [
    ...(await deps.store.select("introductions", { participantA: a, participantB: b, context })),
    ...(await deps.store.select("introductions", { participantA: b, participantB: a, context })),
  ].filter((i) => i.status === "pending" || (["declined", "expired"].includes(i.status) && i.updatedAt > since));
  if (prior.length > 0) return fail(409, "cooldown", "An introduction for this pair is already open or was recently declined");

  await enforceRate(deps, referrerId, "introduction", LIMITS.introductionsPerDay, DAY_MS);
  let row: IntroductionRow;
  try {
    row = await deps.store.insert("introductions", {
      referrerUserId: referrerId, context, participantA: a, participantB: b, note, aStatus: "pending", bStatus: "pending", status: "pending",
      matchId: null, createdAt: deps.now(), updatedAt: deps.now(), expiresAt: deps.now() + 14 * DAY_MS,
    });
  } catch (e) {
    if (e instanceof StoreConflictError) return fail(409, "cooldown", "An introduction for this pair is already open");
    throw e;
  }
  await audit(deps, { id: referrerId }, "introduction_created", "introduction", row.id, { context });
  for (const [to, other] of [[a, fb], [b, fa]] as const) {
    await deps.notifier.notify({ recipientId: to, actorId: referrerId, kind: "connections", title: "You have been introduced", body: `${referrer.profile.displayName} thinks you should meet ${other.profile.displayName}. Nothing is shared until you both accept.`, url: `/connections/introductions/${row.id}`, contextType: "connections_introduction", contextId: row.id });
  }
  return row;
}

async function loadInvolved(deps: Deps, userId: string, id: string) {
  const i = await deps.store.one("introductions", { id: needUuid(id, "introduction id") });
  if (!i || ![i.referrerUserId, i.participantA, i.participantB].includes(userId)) return fail(404, "not_found", "Introduction not found");
  return i;
}

export async function respondToIntroduction(deps: Deps, userId: string, id: string, accept: boolean) {
  const i = await loadInvolved(deps, userId, id);
  if (userId !== i.participantA && userId !== i.participantB) return fail(403, "not_participant", "Only the two introduced members can respond");
  let res;
  try {
    res = await deps.store.respondIntroduction(i.id, userId, accept);
  } catch (e) {
    if (e instanceof Error && /Blocked/.test(e.message)) return fail(404, "not_found", "Introduction not found");
    throw e;
  }
  if (!res.idempotent) {
    await audit(deps, { id: userId }, accept ? "introduction_accepted" : "introduction_declined", "introduction", i.id, { status: res.status });
    if (res.status === "connected" && res.matchId) {
      for (const to of [i.participantA, i.participantB, i.referrerUserId]) {
        await deps.notifier.notify({ recipientId: to, actorId: userId, kind: "connections", title: "Introduction connected", body: to === i.referrerUserId ? "Your introduction worked. They both accepted." : "You both accepted. You can start chatting.", url: `/connections/matches/${res.matchId}`, contextType: "connections_match", contextId: res.matchId });
      }
      if (i.context === "nikah") {
        await waliMilestone(deps, i.participantA, "A Nikah introduction was accepted by both sides.");
        await waliMilestone(deps, i.participantB, "A Nikah introduction was accepted by both sides.");
      }
    }
    // Neither side is told WHO declined; the referrer only learns the outcome.
    if (res.status === "declined") {
      await deps.notifier.notify({ recipientId: i.referrerUserId, actorId: null, kind: "connections", title: "Introduction not taken forward", body: "The introduction did not go ahead.", url: "/connections/introductions", contextType: "connections_introduction", contextId: i.id });
    }
  }
  return res;
}

export async function revokeIntroduction(deps: Deps, referrerId: string, id: string) {
  const i = await loadInvolved(deps, referrerId, id);
  if (i.referrerUserId !== referrerId) return fail(403, "not_referrer", "Only the introducer can withdraw it");
  const [u] = await deps.store.update("introductions", { id: i.id, status: "pending" }, { status: "revoked", updatedAt: deps.now() });
  return u ?? fail(409, "invalid_state", "This introduction is no longer pending");
}

/** What a viewer may see of an introduction. Participants see the OTHER participant (media per their photo mode). */
export async function listIntroductions(deps: Deps, userId: string) {
  const viewer = await requireViewer(deps, userId);
  const [r, a, b] = await Promise.all([
    deps.store.select("introductions", { referrerUserId: userId }),
    deps.store.select("introductions", { participantA: userId }),
    deps.store.select("introductions", { participantB: userId }),
  ]);
  const all = [...new Map([...r, ...a, ...b].map((i) => [i.id, i])).values()].sort((x, y) => y.createdAt - x.createdAt).slice(0, 100);
  const facts = await loadFactsBatch(deps, all.flatMap((i) => [i.participantA, i.participantB, i.referrerUserId]));
  const out = [];
  for (const i of all) {
    const role = i.referrerUserId === userId ? "referrer" : "participant";
    const mine = i.participantA === userId ? "a" : i.participantB === userId ? "b" : null;
    const view = async (uid: string) => {
      const f = facts.get(uid);
      if (!f || f.profile.status !== "active") return null;
      return projectCard(viewer, f, i.context, await mediaForViewer(deps, userId, uid, { coverOnly: true }));
    };
    const other = mine ? (mine === "a" ? i.participantB : i.participantA) : null;
    out.push({
      id: i.id, role, context: i.context, note: i.note, status: i.status, expiresAt: i.expiresAt, matchId: i.status === "connected" ? i.matchId : null,
      myResponse: mine === "a" ? i.aStatus : mine === "b" ? i.bStatus : null,
      // The referrer sees progress but never who declined; a participant never sees the other side's decision until connected.
      progress: role === "referrer" ? { aResponded: i.aStatus !== "pending", bResponded: i.bStatus !== "pending" } : null,
      referrer: role === "participant" ? { userId: i.referrerUserId, displayName: facts.get(i.referrerUserId)?.profile.displayName ?? "Member" } : null,
      other: other ? await view(other) : null,
      participants: role === "referrer" ? [await view(i.participantA), await view(i.participantB)] : null,
    });
  }
  return out;
}
