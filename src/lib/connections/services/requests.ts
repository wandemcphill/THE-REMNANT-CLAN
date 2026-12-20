/** Requests (public asks scoped to an eligible audience), submissions, and Friends activities (RSVP list). */
import { dealbreakerConflicts } from "../engines/compatibility";
import { canReach } from "../engines/eligibility";
import { fail, LIMITS } from "../settings";
import { StoreConflictError } from "../store";
import type { ActivityRow, InterestRow, MemberFacts, Pillar, RequestRow } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { entitlementKeys } from "./entitlements";
import { activeQuestions, blockedSet, getConfig, loadFactsBatch, requireViewer } from "./facts";
import { grantPhotoAccess, mediaForViewer } from "./media";
import { assertCanReach } from "./discovery";
import { waliMilestone } from "./wali";
import { audit, clampPage, enforceRate, int, needUuid, oneOf, text } from "./util";

const AUDIENCE = ["men", "women", "any"] as const;
const VISIBILITY = ["all_eligible", "verified_only", "same_city_only"] as const;
const EVENT_WHEN = ["weekend", "month", "date"] as const;
const LAGOS_MS = 60 * 60 * 1000;
const TIER_ENTITLEMENT = { premium: "request_premium", featured: "request_featured" } as const;
const TIER_MIN_DAYS = { standard: 1, premium: 30, featured: 7 } as const;

export const isEventCategory = (id: string) => id.startsWith("req_event_");

/** End of a Lagos calendar day, as a UTC timestamp. `month` is 0-based. */
function lagosDayEnd(year: number, month: number, day: number) {
  return Date.UTC(year, month, day + 1) - LAGOS_MS - 1;
}

function lagosParts(now: number) {
  const d = new Date(now + LAGOS_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay() };
}

function parseLagosDate(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return fail(400, "invalid_input", "Pick a date");
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return fail(400, "invalid_input", "Pick a real date");
  return lagosDayEnd(y, mo - 1, d);
}

/** Deadline for an event ask. Weekend and month are measured from `now` in Lagos. A chosen date is the end of that Lagos day. */
export function eventWindowEnd(now: number, when: (typeof EVENT_WHEN)[number], eventAt: number | null): number {
  if (when === "date") {
    if (eventAt == null || !Number.isFinite(eventAt)) return fail(400, "invalid_input", "Pick a date");
    if (eventAt <= now) return fail(400, "invalid_input", "That date has already passed");
    if (eventAt - now > 90 * DAY_MS) return fail(400, "invalid_input", "Pick a date within the next 90 days");
    return eventAt;
  }
  const p = lagosParts(now);
  if (when === "weekend") {
    const untilSun = p.dow === 0 ? 0 : 7 - p.dow;
    const end = lagosDayEnd(p.y, p.m, p.day + untilSun);
    if (end <= now) return fail(400, "invalid_input", "This weekend has already passed");
    return end;
  }
  return Date.UTC(p.y, p.m + 1, 1) - LAGOS_MS - 1;
}

function readEvent(input: Record<string, unknown>, now: number) {
  const eventPlace = text(input.eventPlace, 120, 2, "Place");
  const eventWhen = oneOf(input.eventWhen, EVENT_WHEN, "when");
  const eventAt = eventWhen === "date" ? parseLagosDate(typeof input.eventOn === "string" ? input.eventOn : "") : null;
  eventWindowEnd(now, eventWhen, eventAt);
  return { eventPlace, eventWhen, eventAt };
}

const audienceOk = (a: RequestRow["audience"] | ActivityRow["audience"], viewer: MemberFacts) =>
  a === "any" || (a === "men" && viewer.profile.gender === "man") || (a === "women" && viewer.profile.gender === "woman");

export async function createRequest(deps: Deps, userId: string, input: Record<string, unknown>): Promise<RequestRow> {
  const owner = await requireViewer(deps, userId);
  const cfg = await getConfig(deps);
  const cat = cfg.categories.request.find((c) => c.id === input.category && c.active);
  if (!cat || !cat.pillar) return fail(400, "invalid_input", "Choose a request category");
  const pillar = cat.pillar;
  if (!owner.profile.enabledPillars.includes(pillar)) return fail(403, "pillar_disabled", "Turn this section on in your settings first");
  const eventCat = isEventCategory(cat.id);
  const tier = oneOf(input.tier, ["standard", "premium", "featured"] as const, "tier", "standard");
  const keys = await entitlementKeys(deps, userId);
  if (eventCat && tier === "premium") return fail(400, "invalid_input", "Events are standard or featured");
  if (eventCat && tier === "featured" && !keys.has("event_featured")) return fail(402, "entitlement_required", "A featured event needs Event Featured. Buy it in Account, then post again.");
  if (!eventCat && tier !== "standard" && !keys.has(TIER_ENTITLEMENT[tier])) return fail(402, "entitlement_required", `A ${tier} request needs the matching product`);
  const ageMin = input.ageMin != null ? int(input.ageMin, 18, 99, 18) : null;
  const ageMax = input.ageMax != null ? int(input.ageMax, 18, 99, 99) : null;
  if (ageMin != null && ageMax != null && ageMin > ageMax) return fail(400, "invalid_input", "Age range is inverted");
  const audience = oneOf(input.audience, AUDIENCE, "audience", "any");
  const visibility = oneOf(input.visibility, VISIBILITY, "visibility", "all_eligible");
  const publicPreview = Boolean(input.publicPreview);
  if (publicPreview && (cat.adultOnly || audience !== "any" || visibility !== "all_eligible")) {
    return fail(
      400,
      "invalid_input",
      "Public discovery previews are only allowed for non-adult listings open to everyone (all eligible).",
    );
  }
  const event = isEventCategory(cat.id) ? readEvent(input, deps.now()) : { eventPlace: "", eventWhen: null, eventAt: null };
  const row = await deps.store.insert("requests", {
    ownerUserId: userId, title: text(input.title, 120, 3, "Title"), description: text(input.description, 1500), category: cat.id, pillar,
    audience, ageMin, ageMax,
    countryCode: (text(input.countryCode, 2) || owner.profile.countryCode).toUpperCase(), stateRegion: text(input.stateRegion, 80) || owner.profile.stateRegion,
    city: text(input.city, 80) || owner.profile.city, locality: text(input.locality, 80), radiusKm: int(input.radiusKm, 1, 20000, 25),
    durationDays: Math.max(TIER_MIN_DAYS[tier], int(input.durationDays, 1, 90, 14)), visibility,
    mediaPermission: oneOf(input.mediaPermission, ["none", "on_accept"] as const, "media permission", "none"), messageRequired: Boolean(input.messageRequired),
    publicPreview,
    status: "draft", tier, promotedUntil: null, publishedAt: null, expiresAt: null, submissionCount: 0, createdAt: deps.now(), updatedAt: deps.now(),
    ...event,
  });
  await audit(deps, { id: userId }, "request_created", "request", row.id, { pillar, tier });
  return row;
}

/** Posts an event ask and publishes it. A failed publish cancels the draft so it does not sit in the limit. */
export async function createEvent(deps: Deps, userId: string, input: Record<string, unknown>): Promise<RequestRow> {
  if (!isEventCategory(String(input.category ?? ""))) return fail(400, "invalid_input", "Choose an event");
  const row = await createRequest(deps, userId, input);
  try {
    return await publishRequest(deps, userId, row.id);
  } catch (e) {
    try { await setRequestStatus(deps, userId, row.id, "cancelled"); } catch { /* the publish error is the one to surface */ }
    throw e;
  }
}

async function ownRequest(deps: Deps, userId: string, id: string) {
  const r = await deps.store.one("requests", { id: needUuid(id, "request id"), ownerUserId: userId });
  return r ?? fail(404, "not_found", "Request not found");
}

export async function publishRequest(deps: Deps, userId: string, id: string) {
  await requireViewer(deps, userId);
  const r = await ownRequest(deps, userId, id);
  if (r.status === "published") return r;
  if (r.status !== "draft" && r.status !== "paused") return fail(409, "invalid_state", `A ${r.status} request cannot be published`);
  const keys = await entitlementKeys(deps, userId);
  const event = isEventCategory(r.category);
  const liveRows = await deps.store.select("requests", { ownerUserId: userId, status: { in: ["published", "paused"] } });
  const live = liveRows.filter((row) => isEventCategory(row.category) === event).length;
  const cap = event
    ? (keys.has("premium") ? LIMITS.eventsActivePremium : keys.has("event_standard") ? LIMITS.eventsActivePass : LIMITS.eventsActiveFree)
    : (keys.has("premium") ? LIMITS.requestsActivePremium : LIMITS.requestsActiveFree + (keys.has("request_standard") ? 2 : 0));
  if (r.status === "draft" && live >= cap) {
    return fail(402, event ? "event_limit" : "request_limit", event
      ? `You can keep ${cap} live ${cap === 1 ? "event" : "events"}. Close one, or buy an Event listing in Account.`
      : `You can keep ${cap} active requests. Close one or buy an extra request.`);
  }
  if (event && r.tier === "featured" && !keys.has("event_featured")) return fail(402, "entitlement_required", "A featured event needs Event Featured. Buy it in Account, then post again.");
  if (!event && r.tier !== "standard" && !keys.has(TIER_ENTITLEMENT[r.tier])) return fail(402, "entitlement_required", `A ${r.tier} request needs the matching product`);
  const now = deps.now();
  let expiresAt = now + r.durationDays * DAY_MS;
  let durationDays = r.durationDays;
  if (r.eventWhen) {
    const end = eventWindowEnd(now, r.eventWhen, r.eventAt);
    durationDays = Math.max(1, Math.min(90, Math.ceil((end - now) / DAY_MS)));
    expiresAt = end;
  }
  const patch = r.status === "draft"
    ? { status: "published" as const, publishedAt: now, expiresAt, durationDays, promotedUntil: r.tier === "featured" ? now + 7 * DAY_MS : null, updatedAt: now }
    : { status: "published" as const, updatedAt: now };
  const [u] = await deps.store.update("requests", { id: r.id, status: r.status }, patch);
  if (!u) return fail(409, "conflict", "The request changed; refresh and try again");
  await audit(deps, { id: userId }, "request_published", "request", r.id, {});
  return u;
}

export async function setRequestStatus(deps: Deps, userId: string, id: string, status: "paused" | "completed" | "cancelled") {
  const r = await ownRequest(deps, userId, id);
  try {
    const [u] = await deps.store.update("requests", { id: r.id, status: r.status }, { status, updatedAt: deps.now() });
    if (!u) return fail(409, "conflict", "The request changed; refresh and try again");
    if (status !== "paused") await deps.store.update("interests", { requestId: r.id, status: { in: ["pending", "saved_for_later"] } }, { status: "expired", reviewedAt: deps.now() });
    return u;
  } catch (e) {
    if (e instanceof Error && /Request is|Invalid request|Draft requests/.test(e.message)) return fail(409, "invalid_state", e.message);
    throw e;
  }
}

export async function editRequest(deps: Deps, userId: string, id: string, input: Record<string, unknown>) {
  const r = await ownRequest(deps, userId, id);
  if (!["draft", "published", "paused"].includes(r.status)) return fail(409, "invalid_state", "This request can no longer be edited");
  const patch: Partial<RequestRow> = { updatedAt: deps.now() };
  if ("title" in input) patch.title = text(input.title, 120, 3, "Title");
  if ("description" in input) patch.description = text(input.description, 1500);
  if ("messageRequired" in input) patch.messageRequired = Boolean(input.messageRequired);
  if ("mediaPermission" in input) patch.mediaPermission = oneOf(input.mediaPermission, ["none", "on_accept"] as const, "media permission");
  const [u] = await deps.store.update("requests", { id: r.id }, patch);
  return u;
}

export async function listMyRequests(deps: Deps, userId: string) {
  return deps.store.select("requests", { ownerUserId: userId }, { order: ["createdAt", "desc"], limit: 100 });
}

/** Eligible audience only: every row is re-checked against the viewer on every read. */
export async function requestFeed(deps: Deps, viewerId: string, q: { pillar?: Pillar; category?: string; page?: number; pageSize?: number; events?: boolean; eventWhen?: string; place?: string }) {
  const viewer = await requireViewer(deps, viewerId);
  const now = deps.now();
  const place = (q.place ?? "").trim();
  if (place.length > 80) return fail(400, "invalid_input", "Place search is too long");
  const eventWhen = q.eventWhen ? oneOf(q.eventWhen, EVENT_WHEN, "when") : undefined;
  const where: Record<string, unknown> = { status: "published", expiresAt: { gt: now } };
  if (q.pillar) where.pillar = q.pillar;
  if (q.category) where.category = q.category;
  const rows = (await deps.store.select("requests", where as never, { order: ["publishedAt", "desc"], limit: 400 })).filter((r) => r.ownerUserId !== viewerId);
  const owners = await loadFactsBatch(deps, rows.map((r) => r.ownerUserId));
  const blocked = await blockedSet(deps, viewerId);
  const questions = new Map<Pillar, Awaited<ReturnType<typeof activeQuestions>>>();
  const mineInterests = new Set((await deps.store.select("interests", { submitterUserId: viewerId, status: { in: ["pending", "accepted", "saved_for_later"] } })).map((i) => i.requestId));
  const visible: Array<{ r: RequestRow; owner: MemberFacts; rank: number }> = [];
  for (const r of rows) {
    const owner = owners.get(r.ownerUserId);
    if (!owner || !viewer.profile.enabledPillars.includes(r.pillar)) continue;
    if (!audienceOk(r.audience, viewer)) continue;
    if (r.ageMin != null && viewer.age < r.ageMin) continue;
    if (r.ageMax != null && viewer.age > r.ageMax) continue;
    if (r.countryCode && r.countryCode !== viewer.profile.countryCode) continue;
    if (r.visibility === "verified_only" && !viewer.verified) continue;
    if (r.visibility === "same_city_only" && r.city.toLowerCase() !== viewer.profile.city.toLowerCase()) continue;
    const event = isEventCategory(r.category);
    if (Boolean(q.events) !== event) continue;
    if (eventWhen && r.eventWhen !== eventWhen) continue;
    if (place.length >= 2 && !(r.eventPlace ?? "").toLowerCase().includes(place.toLowerCase())) continue;
    if (!canReach(viewer, owner, r.pillar, { now, blocked }).ok) continue;
    if (!questions.has(r.pillar)) questions.set(r.pillar, await activeQuestions(deps, r.pillar));
    if (dealbreakerConflicts(viewer, owner, r.pillar, questions.get(r.pillar)!).length > 0) continue;
    const paid = r.tier === "featured" && (r.promotedUntil ?? 0) > now ? 2 : r.tier === "premium" ? 1 : 0;
    visible.push({ r, owner, rank: paid * 1e13 + (r.publishedAt ?? 0) });
  }
  visible.sort((a, b) => b.rank - a.rank);
  const { page, pageSize, offset } = clampPage(q.page, q.pageSize);
  const items = [];
  for (const v of visible.slice(offset, offset + pageSize)) {
    items.push({
      id: v.r.id, title: v.r.title, description: v.r.description, category: v.r.category, pillar: v.r.pillar, tier: v.r.tier,
      featured: v.r.tier === "featured", expiresAt: v.r.expiresAt, submissionCount: v.r.submissionCount, messageRequired: v.r.messageRequired,
      eventPlace: v.r.eventPlace ?? "", eventWhen: v.r.eventWhen ?? null, eventAt: v.r.eventAt ?? null,
      alreadySubmitted: mineInterests.has(v.r.id),
      owner: { userId: v.owner.profile.userId, displayName: v.owner.profile.displayName, age: v.owner.age, verified: v.owner.verified, location: v.r.city || v.owner.profile.city },
    });
  }
  return { items, page, pageSize, total: visible.length, hasMore: offset + pageSize < visible.length };
}

export async function submitInterest(deps: Deps, userId: string, requestId: string, messageIn: string): Promise<InterestRow> {
  const r = await deps.store.one("requests", { id: needUuid(requestId, "request id") });
  if (!r || r.status !== "published" || (r.expiresAt ?? 0) <= deps.now()) return fail(404, "not_found", "This request is not open");
  if (r.ownerUserId === userId) return fail(400, "own_request", "You cannot respond to your own request");
  const { viewer, target } = await assertCanReach(deps, userId, r.ownerUserId, r.pillar).catch(async (e) => {
    // request_only/private owners are reachable through their own request; re-check with direct eligibility only.
    const v = await requireViewer(deps, userId);
    const o = (await loadFactsBatch(deps, [r.ownerUserId])).get(r.ownerUserId);
    if (!o || !canReach(v, o, r.pillar, { now: deps.now(), blocked: await blockedSet(deps, userId) }).ok) throw e;
    return { viewer: v, target: o };
  });
  if (!audienceOk(r.audience, viewer) || (r.ageMin != null && viewer.age < r.ageMin) || (r.ageMax != null && viewer.age > r.ageMax)) {
    return fail(403, "not_eligible", "This request is not open to you");
  }
  if (r.visibility === "verified_only" && !viewer.verified) return fail(403, "not_eligible", "This request is open to verified members only");
  if (r.visibility === "same_city_only" && r.city.toLowerCase() !== viewer.profile.city.toLowerCase()) return fail(403, "not_eligible", "This request is for members in the same city");
  if (dealbreakerConflicts(viewer, target, r.pillar, await activeQuestions(deps, r.pillar)).length > 0) return fail(403, "not_eligible", "This request is not open to you");
  const message = text(messageIn, 500, r.messageRequired ? 3 : 0, "Message");
  await enforceRate(deps, userId, "interest", LIMITS.interestsPerDay, DAY_MS);
  let row: InterestRow;
  try {
    row = await deps.store.insert("interests", {
      requestId: r.id, submitterUserId: userId, message, status: "pending", matchId: null, reopenedByOwner: false,
      createdAt: deps.now(), reviewedAt: null, expiresAt: deps.now() + 30 * DAY_MS,
    });
  } catch (e) {
    if (e instanceof StoreConflictError) return fail(409, "already_submitted", "You already responded to this request");
    throw e;
  }
  await deps.store.update("requests", { id: r.id }, { submissionCount: await deps.store.count("interests", { requestId: r.id }) });
  const board = isEventCategory(r.category) ? "events" : "requests";
  await deps.notifier.notify({ recipientId: r.ownerUserId, actorId: userId, kind: "connections", title: "New response to your request", body: `${viewer.profile.displayName} responded to “${r.title}”.`, url: `/connections/${board}/${r.id}`, contextType: "connections_request", contextId: r.id });
  return row;
}

export async function withdrawInterest(deps: Deps, userId: string, interestId: string) {
  const [u] = await deps.store.update("interests", { id: needUuid(interestId), submitterUserId: userId, status: { in: ["pending", "saved_for_later"] } }, { status: "withdrawn", reviewedAt: deps.now() });
  return u ?? fail(404, "not_found", "Submission not found or already decided");
}

export async function listMyInterests(deps: Deps, userId: string) {
  const rows = await deps.store.select("interests", { submitterUserId: userId }, { order: ["createdAt", "desc"], limit: 100 });
  const reqs = await deps.store.select("requests", { id: { in: rows.map((r) => r.requestId) } });
  const by = new Map(reqs.map((r) => [r.id, r]));
  return rows.map((i) => {
    const req = by.get(i.requestId);
    return { ...i, request: req ? { id: i.requestId, title: req.title, status: req.status, category: req.category, eventPlace: req.eventPlace ?? "", eventWhen: req.eventWhen ?? null, eventAt: req.eventAt ?? null } : null };
  });
}

export async function listSubmissions(deps: Deps, ownerId: string, requestId: string, status?: InterestRow["status"]) {
  const r = await ownRequest(deps, ownerId, requestId);
  const viewer = await requireViewer(deps, ownerId);
  const rows = await deps.store.select("interests", { requestId: r.id, ...(status ? { status } : {}) }, { order: ["createdAt", "desc"], limit: 200 });
  const facts = await loadFactsBatch(deps, rows.map((i) => i.submitterUserId));
  const blocked = await blockedSet(deps, ownerId);
  const out = [];
  for (const i of rows) {
    const f = facts.get(i.submitterUserId);
    if (!f || blocked.has(i.submitterUserId) || f.profile.status !== "active") continue;
    out.push({
      id: i.id, status: i.status, message: i.message, createdAt: i.createdAt, matchId: i.matchId,
      submitter: { userId: f.profile.userId, displayName: f.profile.displayName, age: f.age, verified: f.verified, location: f.profile.city, cover: (await mediaForViewer(deps, ownerId, f.profile.userId, { coverOnly: true }))[0] ?? null },
    });
  }
  void viewer;
  return out;
}

export async function decideInterest(deps: Deps, ownerId: string, interestId: string, decision: "accepted" | "declined" | "saved_for_later") {
  const d = oneOf(decision, ["accepted", "declined", "saved_for_later"] as const, "decision");
  const i = await deps.store.one("interests", { id: needUuid(interestId, "submission id") });
  const r = i ? await deps.store.one("requests", { id: i.requestId }) : null;
  if (!i || !r || r.ownerUserId !== ownerId) return fail(404, "not_found", "Submission not found");
  let res;
  try {
    res = await deps.store.decideInterest(i.id, ownerId, d);
  } catch (e) {
    if (e instanceof Error && /Blocked/.test(e.message)) return fail(404, "not_found", "Submission not found");
    if (e instanceof Error && /no longer|not open|Only the request owner/.test(e.message)) return fail(409, "invalid_state", e.message);
    throw e;
  }
  if (!res.idempotent) {
    await audit(deps, { id: ownerId }, `interest_${d}`, "interest", i.id, { requestId: r.id });
    if (d === "accepted" && res.matchId) {
      if (r.mediaPermission === "on_accept") {
        const photos = await deps.store.select("media", { ownerUserId: ownerId, kind: "photo", isPrivateAlbum: false, moderationStatus: "approved" });
        if (photos.length > 0) await grantPhotoAccess(deps, ownerId, i.submitterUserId, "selected_images", photos.map((p) => p.id));
      }
      if (r.pillar === "nikah") {
        await waliMilestone(deps, ownerId, "A Nikah request response was accepted.");
        await waliMilestone(deps, i.submitterUserId, "A Nikah request response was accepted.");
      }
      await deps.notifier.notify({ recipientId: i.submitterUserId, actorId: ownerId, kind: "connections", title: "Your response was accepted", body: `You can now chat about “${r.title}”.`, url: `/connections/matches/${res.matchId}`, contextType: "connections_match", contextId: res.matchId });
    }
  }
  return res;
}

/** Owner reopens a declined/expired submission so the submitter may be reconsidered. */
export async function reopenInterest(deps: Deps, ownerId: string, interestId: string) {
  const i = await deps.store.one("interests", { id: needUuid(interestId) });
  const r = i ? await deps.store.one("requests", { id: i.requestId }) : null;
  if (!i || !r || r.ownerUserId !== ownerId) return fail(404, "not_found", "Submission not found");
  if (!["declined", "expired", "withdrawn"].includes(i.status) || !["published", "paused"].includes(r.status)) return fail(409, "invalid_state", "This submission cannot be reopened");
  const [u] = await deps.store.update("interests", { id: i.id, status: i.status }, { status: "pending", reopenedByOwner: true, reviewedAt: null, expiresAt: deps.now() + 30 * DAY_MS });
  return u ?? fail(409, "conflict", "Submission changed");
}

// ------------------------------------------------------------------ Friends activities (RSVP list; groupRef is a boundary only)
export async function createActivity(deps: Deps, userId: string, input: Record<string, unknown>): Promise<ActivityRow> {
  const host = await requireViewer(deps, userId);
  if (!host.profile.enabledPillars.includes("friends")) return fail(403, "pillar_disabled", "Turn on Friends first");
  const cfg = await getConfig(deps);
  const cat = cfg.categories.friendship.find((c) => c.id === input.category && c.active);
  if (!cat) return fail(400, "invalid_input", "Choose an activity category");
  const startsAt = input.startsAt != null ? Number(input.startsAt) : null;
  if (startsAt != null && (!Number.isFinite(startsAt) || startsAt < deps.now())) return fail(400, "invalid_input", "Start time must be in the future");
  const audience = oneOf(input.audience, AUDIENCE, "audience", "any");
  const publicPreview = Boolean(input.publicPreview);
  if (publicPreview && audience !== "any") {
    return fail(400, "invalid_input", "Public discovery previews are only allowed for activities open to everyone.");
  }
  await enforceRate(deps, userId, "activity", 10, DAY_MS);
  const row = await deps.store.insert("activities", {
    hostUserId: userId, title: text(input.title, 120, 3, "Title"), category: cat.id, description: text(input.description, 1000),
    countryCode: host.profile.countryCode, stateRegion: host.profile.stateRegion, city: text(input.city, 80) || host.profile.city, locality: text(input.locality, 80),
    startsAt, audience, maxParticipants: int(input.maxParticipants, 2, 100, 6),
    publicPreview,
    status: "open", groupRef: null, createdAt: deps.now(),
  });
  await deps.store.upsert("activityRsvps", { activityId: row.id, userId, createdAt: deps.now() }, ["activityId", "userId"]);
  return row;
}

export async function listActivities(deps: Deps, viewerId: string, q: { category?: string; page?: number } = {}) {
  const viewer = await requireViewer(deps, viewerId);
  const blocked = await blockedSet(deps, viewerId);
  const rows = await deps.store.select("activities", { status: { in: ["open", "full"] }, countryCode: viewer.profile.countryCode, ...(q.category ? { category: q.category } : {}) }, { order: ["createdAt", "desc"], limit: 200 });
  const hosts = await loadFactsBatch(deps, rows.map((a) => a.hostUserId));
  const mine = new Set((await deps.store.select("activityRsvps", { userId: viewerId })).map((r) => r.activityId));
  const out = [];
  for (const a of rows) {
    const h = hosts.get(a.hostUserId);
    if (!h || blocked.has(a.hostUserId) || h.profile.status !== "active" || (a.startsAt != null && a.startsAt < deps.now())) continue;
    if (!audienceOk(a.audience, viewer) && a.hostUserId !== viewerId) continue;
    out.push({ id: a.id, title: a.title, category: a.category, description: a.description, city: a.city, startsAt: a.startsAt, status: a.status, max: a.maxParticipants, going: await deps.store.count("activityRsvps", { activityId: a.id }), joined: mine.has(a.id), host: { userId: h.profile.userId, displayName: h.profile.displayName } });
  }
  const { page, pageSize, offset } = clampPage(q.page, 20);
  return { items: out.slice(offset, offset + pageSize), page, pageSize, total: out.length };
}

export async function rsvp(deps: Deps, userId: string, activityId: string, on: boolean) {
  const viewer = await requireViewer(deps, userId);
  const a = await deps.store.one("activities", { id: needUuid(activityId, "activity id") });
  if (!a) return fail(404, "not_found", "Activity not found");
  if (!on) {
    await deps.store.remove("activityRsvps", { activityId: a.id, userId });
    if (a.status === "full") await deps.store.update("activities", { id: a.id, status: "full" }, { status: "open" });
    return { joined: false };
  }
  if (a.status !== "open") return fail(409, "full", "This activity is not accepting RSVPs");
  if (!audienceOk(a.audience, viewer)) return fail(403, "not_eligible", "This activity is not open to you");
  if ((await blockedSet(deps, userId)).has(a.hostUserId)) return fail(404, "not_found", "Activity not found");
  await deps.store.upsert("activityRsvps", { activityId: a.id, userId, createdAt: deps.now() }, ["activityId", "userId"]);
  const going = await deps.store.count("activityRsvps", { activityId: a.id });
  if (going > a.maxParticipants) {
    await deps.store.remove("activityRsvps", { activityId: a.id, userId });
    return fail(409, "full", "This activity just filled up");
  }
  if (going === a.maxParticipants) await deps.store.update("activities", { id: a.id, status: "open" }, { status: "full" });
  if (a.hostUserId !== userId) await deps.notifier.notify({ recipientId: a.hostUserId, actorId: userId, kind: "connections", title: "New RSVP", body: `${viewer.profile.displayName} is joining “${a.title}”.`, url: `/connections/friends/activities/${a.id}`, contextType: "connections_activity", contextId: a.id });
  return { joined: true, going };
}

export async function cancelActivity(deps: Deps, hostId: string, activityId: string) {
  const [u] = await deps.store.update("activities", { id: needUuid(activityId), hostUserId: hostId, status: { in: ["open", "full"] } }, { status: "cancelled" });
  if (!u) return fail(404, "not_found", "Activity not found");
  for (const r of await deps.store.select("activityRsvps", { activityId: u.id })) {
    if (r.userId !== hostId) await deps.notifier.notify({ recipientId: r.userId, actorId: hostId, kind: "connections", title: "Activity cancelled", body: `“${u.title}” was cancelled by the host.`, url: "/connections/friends", contextType: "connections_activity", contextId: u.id });
  }
  return u;
}

// ------------------------------------------------------------------ expiry (called by the worker)
export async function expireDue(deps: Deps) {
  const now = deps.now();
  const reqs = await deps.store.update("requests", { status: { in: ["published", "paused"] }, expiresAt: { lt: now } }, { status: "expired", updatedAt: now });
  const ints = await deps.store.update("interests", { status: { in: ["pending", "saved_for_later"] }, expiresAt: { lt: now } }, { status: "expired", reviewedAt: now });
  const intros = await deps.store.update("introductions", { status: "pending", expiresAt: { lt: now } }, { status: "expired", updatedAt: now });
  return { requests: reqs.length, interests: ints.length, introductions: intros.length };
}
