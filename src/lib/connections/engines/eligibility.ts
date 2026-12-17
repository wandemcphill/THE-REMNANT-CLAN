/**
 * Eligibility engine: the single authority for "may viewer see/act on candidate in this pillar?".
 * Pure and deterministic; the server runs it before ANY candidate is returned, scored, recommended or notified.
 * Order matters and mirrors the product spec: adult -> pillar -> intention -> visibility -> blocks.
 */
import type { Gender, MemberFacts, Pillar, ProfileRow, VisibilityMode } from "../types";

export const ADULT_ONLY_INTENTIONS = new Set(["casual_dating", "short_term", "fwb", "swinging"]);

export const visibilityFor = (p: ProfileRow, pillar: Pillar): VisibilityMode =>
  pillar === "love" ? p.visLove : pillar === "friends" ? p.visFriends : p.visNikah;

export const pillarEnabled = (p: ProfileRow, pillar: Pillar) => p.enabledPillars.includes(pillar);
export const isSnoozed = (p: ProfileRow, now: number) => p.snoozedUntil != null && p.snoozedUntil > now;

export type Denial =
  | "self" | "underage" | "inactive" | "snoozed" | "pillar_disabled" | "hidden" | "blocked" | "gender_mismatch"
  | "intention_mismatch" | "friendship_gender_mismatch" | "age_preference" | "dealbreaker" | "role" | "adult_wall";

export interface EligibilityContext {
  now: number;
  blocked: ReadonlySet<string>;
  minAge?: number;
  /** discover: public discovery (needs `discoverable`). direct: the viewer holds a legitimate relationship route. */
  mode?: "discover" | "direct";
}

export type Verdict = { ok: true } | { ok: false; reason: Denial };
const no = (reason: Denial): Verdict => ({ ok: false, reason });

/** Candidate profile is a live, adult, non-suspended member who has opted in to this pillar. */
export function memberLive(m: MemberFacts, pillar: Pillar, ctx: EligibilityContext): Verdict {
  const min = ctx.minAge ?? 18;
  if (m.age < min) return no("underage");
  if (m.profile.status !== "active") return no("inactive");
  if (isSnoozed(m.profile, ctx.now)) return no("snoozed");
  if (!pillarEnabled(m.profile, pillar)) return no("pillar_disabled");
  if (m.role !== "member") return no("role");
  return { ok: true };
}

const sees = (g: Gender, list: readonly string[], opposite: Gender[]) => (list.length === 0 ? opposite.includes(g) : list.includes(g));
const OPPOSITE: Record<Gender, Gender[]> = { man: ["woman"], woman: ["man"], non_binary: ["man", "woman", "non_binary"] };

function intentionsCompatible(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  if (a.some((x) => b.includes(x))) return true;
  // "undecided" is a wildcard for ordinary intentions only; it can never unlock the adult-only intentions.
  const nonAdult = (l: readonly string[]) => l.some((x) => !ADULT_ONLY_INTENTIONS.has(x) && x !== "undecided");
  if (a.includes("undecided") && nonAdult(b)) return true;
  if (b.includes("undecided") && nonAdult(a)) return true;
  return false;
}

function friendGenderOk(owner: ProfileRow, other: ProfileRow): boolean {
  const list = owner.friendshipGenders;
  if (list.length === 0 || list.includes("any")) return true;
  return list.includes(other.gender);
}

function ageWithin(prefMin: number | undefined, prefMax: number | undefined, age: number) {
  if (prefMin != null && age < prefMin) return false;
  if (prefMax != null && age > prefMax) return false;
  return true;
}

/**
 * Full discovery eligibility. Friendship matching deliberately never reads romantic gender/intention fields, and
 * romantic matching never reads friendship fields, so activity in one pillar is never read as attraction in another.
 */
export function isCandidateEligible(viewer: MemberFacts, cand: MemberFacts, pillar: Pillar, ctx: EligibilityContext): Verdict {
  if (viewer.profile.userId === cand.profile.userId) return no("self");
  const vLive = memberLive(viewer, pillar, ctx);
  if (!vLive.ok) return vLive;
  const cLive = memberLive(cand, pillar, ctx);
  if (!cLive.ok) return cLive;
  if (ctx.blocked.has(cand.profile.userId)) return no("blocked");
  if ((ctx.mode ?? "discover") === "discover" && visibilityFor(cand.profile, pillar) !== "discoverable") return no("hidden");
  if (visibilityFor(cand.profile, pillar) === "completely_hidden") return no("hidden");

  const v = viewer.profile;
  const c = cand.profile;
  if (pillar === "friends") {
    if (!friendGenderOk(v, c) || !friendGenderOk(c, v)) return no("friendship_gender_mismatch");
    if (v.friendshipCategories.length > 0 && c.friendshipCategories.length > 0
      && !v.friendshipCategories.some((x) => c.friendshipCategories.includes(x))) return no("intention_mismatch");
    return { ok: true };
  }

  // love + nikah: romantic attraction must be mutual
  if (!sees(c.gender, v.romanticInterestedIn, OPPOSITE[v.gender]) || !sees(v.gender, c.romanticInterestedIn, OPPOSITE[c.gender])) {
    return no("gender_mismatch");
  }
  if (pillar === "love") {
    if (!intentionsCompatible(v.romanticIntentions, c.romanticIntentions)) return no("intention_mismatch");
  }
  const va = v.attributes;
  const ca = c.attributes;
  if (!ageWithin(va.preferredPartnerAgeMin, va.preferredPartnerAgeMax, cand.age)) return no("age_preference");
  if (!ageWithin(ca.preferredPartnerAgeMin, ca.preferredPartnerAgeMax, viewer.age)) return no("age_preference");
  return { ok: true };
}

/**
 * May `viewer` initiate contact-style actions (like, interest, introduction target) toward `cand`?
 * `request_only` profiles are never discoverable, but they can be reached through a request/introduction they are
 * part of (mode "direct"). `completely_hidden` is never reachable.
 */
export const canReach = (viewer: MemberFacts, cand: MemberFacts, pillar: Pillar, ctx: EligibilityContext): Verdict =>
  isCandidateEligible(viewer, cand, pillar, { ...ctx, mode: "direct" });
