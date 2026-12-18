/**
 * Discovery, advanced search, radius search and the single "may viewer reach candidate" gate used by every action.
 * Pipeline order (never reordered, never bypassed by paid status):
 *   candidate pre-filter -> adult/pillar/intention/visibility/blocks (eligibility) -> dealbreakers -> member filters
 *   -> rank (paid placement only reorders ALREADY-eligible members) -> paginate -> project.
 */
import { answerSatisfies, parseAnswerSearches } from "../engines/answer-search";
import { boundingBox, cellDistanceKm, normaliseRadius } from "../engines/age-geo";
import { dealbreakerConflicts, explainCompatibility } from "../engines/compatibility";
import { evaluateCriteria, hasCriteria, sanitiseCriteria } from "../engines/criteria";
import { canReach, isCandidateEligible, visibilityFor } from "../engines/eligibility";
import { fail } from "../settings";
import type { BlueprintCriteria, MemberFacts, Pillar, SavedSearchRow } from "../types";
import type { Deps } from "./deps";
import { activeQuestions, blockedSet, loadFacts, loadFactsBatch, requireViewer } from "./facts";
import { entitlementKeys, hasEntitlement } from "./entitlements";
import { mediaForViewer } from "./media";
import { projectCard, type ProfileCard } from "./projection";
import { getSafePublicAjoTrustMap } from "@/lib/ajo/public-trust";
import { resolveCell } from "./profile";
import { clampPage, list, needUuid, oneOf, pairKey, text } from "./util";

const PREFETCH = 600;
const BASIC_CRITERIA = new Set(["age", "genders", "country", "city", "radiusKm", "verifiedOnly"]);

export interface DiscoverQuery {
  pillar: Pillar;
  page?: number; pageSize?: number;
  ageMin?: number; ageMax?: number;
  genders?: string[];
  country?: string; stateRegion?: string; city?: string;
  radiusKm?: number;
  verifiedOnly?: boolean;
  criteria?: unknown;
  /** Questionnaire filters. Unanswered questions never count as a match. */
  answers?: unknown;
  sort?: "recommended" | "distance" | "active" | "newest";
  /** Travel mode: browse as if you were in this city (needs the travel_mode entitlement). */
  travel?: { country: string; stateRegion?: string; city?: string };
}

const visKey = (pillar: Pillar) => (pillar === "love" ? "visLove" : pillar === "friends" ? "visFriends" : "visNikah");

/** Is there a legitimate relationship route between two members (match, request, introduction)? */
export async function hasRelationship(deps: Deps, a: string, b: string): Promise<boolean> {
  const [ua, ub] = pairKey(a, b);
  if ((await deps.store.count("matches", { userA: ua, userB: ub, status: "active" })) > 0) return true;
  const live = { in: ["pending", "connected"] };
  const [i1, i2] = await Promise.all([
    deps.store.select("introductions", { status: live, participantA: a, participantB: b }),
    deps.store.select("introductions", { status: live, participantA: b, participantB: a }),
  ]);
  if (i1.length + i2.length > 0) return true;
  const open = { in: ["pending", "accepted", "saved_for_later"] };
  for (const [owner, submitter] of [[a, b], [b, a]] as const) {
    const reqs = await deps.store.select("requests", { ownerUserId: owner });
    if (reqs.length === 0) continue;
    const n = await deps.store.count("interests", { requestId: { in: reqs.map((r) => r.id) }, submitterUserId: submitter, status: open });
    if (n > 0) return true;
  }
  return false;
}

/**
 * Single reach gate for view / like / save / interest / introduction target. Returns facts for both parties.
 * request_only and private_browsing profiles are never found by search, and are reachable only through a real
 * relationship (or, for private_browsing, a member the owner already liked/was liked by).
 */
export async function assertCanReach(deps: Deps, viewerId: string, targetId: string, pillar: Pillar): Promise<{ viewer: MemberFacts; target: MemberFacts }> {
  needUuid(targetId, "member id");
  const viewer = await requireViewer(deps, viewerId);
  const target = await loadFacts(deps, targetId);
  const notFound = () => fail(404, "not_found", "Member not found");
  if (!target) return notFound();
  const blocked = await blockedSet(deps, viewerId);
  const v = canReach(viewer, target, pillar, { now: deps.now(), blocked });
  if (!v.ok) return notFound(); // never reveal *why* (blocked/hidden/underage look identical to "does not exist")
  const mode = visibilityFor(target.profile, pillar);
  if (mode !== "discoverable") {
    const rel = await hasRelationship(deps, viewerId, targetId);
    const liked = mode === "private_browsing" && (await deps.store.count("reactions", { actorUserId: targetId, targetUserId: viewerId, kind: "like" })) > 0;
    if (!rel && !liked) return notFound();
  }
  return { viewer, target };
}

function parseCriteria(deps: Deps, q: DiscoverQuery, entitled: boolean): BlueprintCriteria {
  if (q.criteria == null) return {};
  const r = sanitiseCriteria(q.criteria);
  if (!r.ok) return fail(400, "invalid_filters", r.error);
  const advanced = Object.keys(r.criteria).filter((k) => !BASIC_CRITERIA.has(k));
  if (advanced.length > 0 && !entitled) return fail(402, "entitlement_required", "Advanced filters need Connections Premium or Advanced Search");
  void deps;
  return r.criteria;
}

export async function discover(deps: Deps, viewerId: string, q: DiscoverQuery) {
  const pillar = oneOf<Pillar>(q.pillar, ["love", "friends", "nikah"], "pillar");
  const viewer = await requireViewer(deps, viewerId);
  if (!viewer.profile.enabledPillars.includes(pillar)) return fail(403, "pillar_disabled", "Turn this section on in your settings first");
  const now = deps.now();
  const keys = await entitlementKeys(deps, viewerId);
  const criteria = parseCriteria(deps, q, keys.has("advanced_search"));

  // origin (own cell, or travel mode)
  let origin = { latCell: viewer.profile.latCell, lngCell: viewer.profile.lngCell };
  let country = (q.country ?? "").toUpperCase() || viewer.profile.countryCode;
  if (q.travel) {
    if (!keys.has("travel_mode")) return fail(402, "entitlement_required", "Travel Mode is required to browse another city");
    const c = resolveCell(q.travel.country.toUpperCase(), q.travel.stateRegion ?? "", q.travel.city ?? "", "");
    if (!c) return fail(400, "invalid_filters", "Unknown travel location");
    origin = { latCell: c.lat, lngCell: c.lng };
    country = q.travel.country.toUpperCase();
  }
  const radius = q.radiusKm != null ? normaliseRadius(q.radiusKm) : null;
  if (q.radiusKm != null && radius == null) return fail(400, "invalid_filters", "Invalid radius");
  if (radius != null && (origin.latCell == null || origin.lngCell == null)) return fail(400, "no_location", "Set your location to search by radius");

  const where: Record<string, unknown> = {
    status: "active", enabledPillars: { contains: [pillar] }, [visKey(pillar)]: "discoverable",
  };
  if (country && !q.country && radius == null) where.countryCode = country;
  if (q.country) where.countryCode = q.country.toUpperCase();
  if (q.genders && q.genders.length > 0) where.gender = { in: q.genders };
  if (radius != null) {
    const b = boundingBox(origin.latCell!, origin.lngCell!, radius + 3);
    where.latCell = { gte: b.minLat, lte: b.maxLat };
    where.lngCell = { gte: b.minLng, lte: b.maxLng };
  }
  const rows = await deps.store.select("profiles", where as never, { order: ["lastActiveAt", "desc"], limit: PREFETCH });
  const ids = rows.map((r) => r.userId).filter((id) => id !== viewerId);

  const [facts, blocked, questions, mine, matches, ents] = await Promise.all([
    loadFactsBatch(deps, ids),
    blockedSet(deps, viewerId),
    activeQuestions(deps, pillar),
    deps.store.select("reactions", { actorUserId: viewerId, pillar }),
    deps.store.select("matches", { status: "active", pillar }),
    deps.store.select("entitlements", { status: "active", expiresAt: { gt: now }, entitlementKey: { in: ["boost", "spotlight"] } }),
  ]);
  const answerFilters = parseAnswerSearches(q.answers, questions);
  const questionById = new Map(questions.map((qn) => [qn.id, qn]));
  const seen = new Set(mine.map((r) => r.targetUserId));
  for (const m of matches) { if (m.userA === viewerId) seen.add(m.userB); if (m.userB === viewerId) seen.add(m.userA); }
  const boost = new Map<string, number>();
  for (const e of ents) boost.set(e.userId, Math.max(boost.get(e.userId) ?? 0, e.entitlementKey === "spotlight" ? 2 : 1));

  const scored: Array<{ f: MemberFacts; distanceKm: number | null; rank: number }> = [];
  for (const id of ids) {
    const f = facts.get(id);
    if (!f || seen.has(id)) continue;
    // 1) eligibility (adult, pillar, intention, visibility, blocks)
    if (!isCandidateEligible(viewer, f, pillar, { now, blocked, mode: "discover" }).ok) continue;
    // 2) dealbreakers are enforced BEFORE ranking, in both directions
    if (dealbreakerConflicts(viewer, f, pillar, questions).length > 0) continue;
    // 3) member filters
    if (q.ageMin != null && f.age < q.ageMin) continue;
    if (q.ageMax != null && f.age > q.ageMax) continue;
    if (q.verifiedOnly && !f.verified) continue;
    if (q.city && f.profile.city.toLowerCase() !== q.city.trim().toLowerCase()) continue;
    if (q.stateRegion && f.profile.stateRegion.toLowerCase() !== q.stateRegion.trim().toLowerCase()) continue;
    const distanceKm = cellDistanceKm(origin, f.profile);
    if (radius != null && (distanceKm == null || distanceKm > radius)) continue;
    if (answerFilters.some((s) => !answerSatisfies(questionById.get(s.questionId)!, f.answers[s.questionId]?.value, s))) continue;
    if (hasCriteria(criteria)) {
      const ev = evaluateCriteria(criteria, f, { pillar, distanceKm });
      // search filters are hard filters: every applicable criterion must be a disclosed match
      if (ev.some((e) => e.outcome !== "matched" && e.outcome !== "not_applicable")) continue;
    }
    const paid = boost.get(id) ?? 0;
    const sort = q.sort ?? "recommended";
    let rank = 0;
    if (sort === "distance") rank = -(distanceKm ?? 99999);
    else if (sort === "newest") rank = f.profile.activatedAt;
    else if (sort === "active") rank = f.profile.lastActiveAt;
    else rank = paid * 1_000_000_000_000 + f.profile.completionScore * 1_000_000_000 + (f.verified ? 500_000_000 : 0) + f.profile.lastActiveAt / 10_000;
    scored.push({ f, distanceKm, rank });
  }
  scored.sort((a, b) => b.rank - a.rank);

  const { page, pageSize, offset } = clampPage(q.page, q.pageSize);
  const slice = scored.slice(offset, offset + pageSize);
  const ajoTrustMap = await getSafePublicAjoTrustMap(slice.map((s) => s.f.profile.userId));
  const items: ProfileCard[] = [];
  for (const s of slice) {
    const media = await mediaForViewer(deps, viewerId, s.f.profile.userId, { coverOnly: true });
    const compat = explainCompatibility(viewer, s.f, pillar, questions);
    const level = boost.get(s.f.profile.userId) ?? 0;
    items.push(projectCard({ ...viewer, profile: { ...viewer.profile, latCell: origin.latCell, lngCell: origin.lngCell } }, s.f, pillar, media, {
      labels: level === 2 ? ["featured"] : level === 1 ? ["boosted"] : [],
      compat,
      ajoTrust: ajoTrustMap.get(s.f.profile.userId) ?? null,
    }));
  }
  return { items, page, pageSize, total: scored.length, hasMore: offset + pageSize < scored.length };
}

export async function viewProfile(deps: Deps, viewerId: string, targetId: string, pillar: Pillar) {
  const { viewer, target } = await assertCanReach(deps, viewerId, targetId, pillar);
  const questions = await activeQuestions(deps, pillar);
  const compat = explainCompatibility(viewer, target, pillar, questions);
  const [media, ajoTrustMap] = await Promise.all([
    mediaForViewer(deps, viewerId, targetId),
    getSafePublicAjoTrustMap([targetId]),
  ]);
  await deps.store.upsert("profileViews", { viewerUserId: viewerId, targetUserId: targetId, viewedAt: deps.now() }, ["viewerUserId", "targetUserId"]);
  const [ua, ub] = pairKey(viewerId, targetId);
  const [match, mineReact, saved] = await Promise.all([
    deps.store.one("matches", { userA: ua, userB: ub, pillar, status: "active" }),
    deps.store.one("reactions", { actorUserId: viewerId, targetUserId: targetId, pillar }),
    deps.store.one("savedProfiles", { userId: viewerId, targetUserId: targetId }),
  ]);
  return {
    card: projectCard(viewer, target, pillar, media, { compat, ajoTrust: ajoTrustMap.get(targetId) ?? null }),
    compatibility: compat,
    state: { matchId: match?.id ?? null, reaction: mineReact?.kind ?? null, saved: Boolean(saved) },
  };
}

// ------------------------------------------------------------------ saved searches
export async function saveSearch(deps: Deps, userId: string, input: { name: string; pillar: Pillar; filters: Record<string, unknown> }): Promise<SavedSearchRow> {
  await requireViewer(deps, userId);
  if (!(await hasEntitlement(deps, userId, "advanced_search"))) return fail(402, "entitlement_required", "Saved searches need Advanced Search or Premium");
  const name = text(input.name, 40, 1, "Name");
  const pillar = oneOf<Pillar>(input.pillar, ["love", "friends", "nikah"], "pillar");
  if ((await deps.store.count("savedSearches", { userId })) >= 10) return fail(409, "limit", "You can keep up to 10 saved searches");
  const filters = JSON.parse(JSON.stringify(input.filters ?? {})) as Record<string, unknown>;
  delete filters.page; delete filters.pageSize;
  if (filters.genders) filters.genders = list(filters.genders, 3);
  try {
    return await deps.store.insert("savedSearches", { userId, name, pillar, filters, createdAt: deps.now() });
  } catch {
    return fail(409, "duplicate", "You already have a search with that name");
  }
}
export const listSavedSearches = (deps: Deps, userId: string) => deps.store.select("savedSearches", { userId }, { order: ["createdAt", "desc"] });
export async function deleteSavedSearch(deps: Deps, userId: string, id: string) {
  const n = await deps.store.remove("savedSearches", { id: needUuid(id), userId });
  if (!n) fail(404, "not_found", "Saved search not found");
}
export async function runSavedSearch(deps: Deps, userId: string, id: string, page?: number) {
  const s = await deps.store.one("savedSearches", { id: needUuid(id), userId });
  if (!s) return fail(404, "not_found", "Saved search not found");
  return discover(deps, userId, { ...(s.filters as object), pillar: s.pillar, page } as DiscoverQuery);
}