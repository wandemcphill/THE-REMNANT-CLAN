/**
 * Framework-free JSON API for /api/connections/*. The Next route files only authenticate, rate-limit and call route().
 * Identity ALWAYS comes from the session (ctx.userId); no body or query field can name the acting user.
 * Because this layer has no Next/Supabase imports, the exact same table is exercised by the vitest suites.
 */
import { GEO_SEED } from "../data/geo";
import { suggestConversation } from "../engines/assist";
import { ConnectionsError, LIMITS, fail } from "../settings";
import type { Pillar } from "../types";
import type { Deps } from "../services/deps";
import { getConfig } from "../services/facts";
import * as admin from "../services/admin";
import * as blueprint from "../services/blueprint";
import * as chat from "../services/chat";
import * as discovery from "../services/discovery";
import * as intros from "../services/introductions";
import * as media from "../services/media";
import * as profile from "../services/profile";
import * as purchases from "../services/purchases";
import * as questionnaire from "../services/questionnaire";
import * as requests from "../services/requests";
import * as social from "../services/social";
import * as verification from "../services/verification";
import * as wali from "../services/wali";
import { needUuid, oneOf } from "../services/util";

export interface ApiContext { deps: Deps; userId: string; role: string; isStaff: boolean; origin: string }
export interface ApiRequest { method: string; path: string[]; query: URLSearchParams; body: Record<string, unknown> }
export interface ApiResult { status: number; body: Record<string, unknown> }

type Handler = (c: ApiContext, p: Record<string, string>, r: ApiRequest) => Promise<unknown>;
interface Route { method: string; segs: string[]; staff?: boolean; handler: Handler }

const routes: Route[] = [];
const add = (method: string, pattern: string, handler: Handler, staff = false) =>
  routes.push({ method, segs: pattern.split("/").filter(Boolean), handler, staff });

const PILLARS = ["love", "friends", "nikah"] as const;
const pillarOf = (v: unknown) => oneOf<Pillar>(v, PILLARS, "pillar");
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: string | null): number | undefined => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const actor = (c: ApiContext) => ({ id: c.userId, role: c.role });
const csv = (v: string | null) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined);
const json = (v: string | null): unknown => { if (!v) return undefined; try { return JSON.parse(v); } catch { return fail(400, "invalid_filters", "Filters must be valid JSON"); } };

function discoverQuery(r: ApiRequest) {
  const q = r.query;
  const b = r.body;
  const pick = <T>(k: string, parse: (s: string | null) => T) => (k in b ? (b[k] as T) : parse(q.get(k)));
  return {
    pillar: pillarOf(b.pillar ?? q.get("pillar")),
    page: pick("page", num), pageSize: pick("pageSize", num), ageMin: pick("ageMin", num), ageMax: pick("ageMax", num),
    genders: pick("genders", csv), country: pick("country", (s) => s ?? undefined), stateRegion: pick("stateRegion", (s) => s ?? undefined), city: pick("city", (s) => s ?? undefined),
    radiusKm: pick("radiusKm", num), verifiedOnly: "verifiedOnly" in b ? b.verifiedOnly === true : q.get("verifiedOnly") === "1",
    criteria: "criteria" in b ? b.criteria : json(q.get("criteria")),
    answers: "answers" in b ? b.answers : json(q.get("answers")),
    sort: (b.sort ?? q.get("sort") ?? undefined) as "recommended" | "distance" | "active" | "newest" | undefined,
    travel: "travel" in b ? (b.travel as { country: string }) : (json(q.get("travel")) as { country: string } | undefined),
  };
}

// ---------------------------------------------------------------- reference data
add("GET", "config", async (c) => {
  const cfg = await getConfig(c.deps);
  const countries = GEO_SEED.map((g) => ({ code: g.code, name: g.name, regions: g.regions.map((r) => ({ name: r.name, cities: (r.cities ?? []).map((ci) => ({ name: ci.name, localities: (ci.localities ?? []).map((l) => l[0]) })) })) }));
  return { categories: cfg.categories, religions: cfg.religions, ethnicities: cfg.ethnicities, blueprint: { defaultThreshold: cfg.blueprint.defaultThreshold, minThreshold: cfg.blueprint.minThreshold, maxThreshold: cfg.blueprint.maxThreshold }, countries, limits: { maxPhotos: LIMITS.maxPhotos, maxVideos: LIMITS.maxVideos, maxIntroVideoSeconds: LIMITS.maxIntroVideoSeconds, maxVideoSeconds: LIMITS.maxVideoSeconds } };
});
add("GET", "questions", (c, _p, r) => questionnaire.listQuestions(c.deps, r.query.get("pillar") ?? undefined));

// ---------------------------------------------------------------- own profile
add("GET", "me", (c) => profile.getMyProfile(c.deps, c.userId));
add("POST", "activate", (c, _p, r) => profile.activate(c.deps, c.userId, r.body));
add("PATCH", "profile", (c, _p, r) => profile.updateProfile(c.deps, c.userId, r.body));
add("POST", "profile/snooze", (c, _p, r) => profile.snooze(c.deps, c.userId, r.body.days == null ? null : Number(r.body.days)));
add("POST", "profile/status", (c, _p, r) => profile.deactivate(c.deps, c.userId, oneOf(r.body.mode, ["deactivate", "reactivate", "delete"] as const, "mode")));
add("POST", "profile/whatsapp", async (c, _p, r) => { await profile.setWhatsappNumber(c.deps, c.userId, r.body.number == null || r.body.number === "" ? null : str(r.body.number)); return profile.getMyProfile(c.deps, c.userId); });
add("GET", "answers", (c) => questionnaire.myAnswers(c.deps, c.userId));
add("PUT", "answers", (c, _p, r) => questionnaire.saveAnswers(c.deps, c.userId, r.body.answers));

// ---------------------------------------------------------------- discovery and reactions
add("GET", "discover", (c, _p, r) => discovery.discover(c.deps, c.userId, discoverQuery(r)));
add("POST", "discover", (c, _p, r) => discovery.discover(c.deps, c.userId, discoverQuery(r)));
add("GET", "profiles/:id", (c, p, r) => discovery.viewProfile(c.deps, c.userId, p.id, pillarOf(r.query.get("pillar"))));
add("POST", "react", (c, _p, r) => social.react(c.deps, c.userId, str(r.body.targetId), pillarOf(r.body.pillar), oneOf(r.body.kind, ["like", "pass"] as const, "kind")));
add("POST", "save", (c, _p, r) => social.save(c.deps, c.userId, str(r.body.targetId), pillarOf(r.body.pillar), r.body.on !== false));
add("GET", "saved", (c, _p, r) => social.listSaved(c.deps, c.userId, pillarOf(r.query.get("pillar"))));
add("GET", "likes", (c, _p, r) => social.whoLikedMe(c.deps, c.userId, pillarOf(r.query.get("pillar"))));
add("GET", "searches", async (c) => ({ items: await discovery.listSavedSearches(c.deps, c.userId) }));
add("POST", "searches", (c, _p, r) => discovery.saveSearch(c.deps, c.userId, { name: str(r.body.name), pillar: pillarOf(r.body.pillar), filters: (r.body.filters ?? {}) as Record<string, unknown> }));
add("DELETE", "searches/:id", (c, p) => discovery.deleteSavedSearch(c.deps, c.userId, p.id));
add("GET", "searches/:id/run", (c, p, r) => discovery.runSavedSearch(c.deps, c.userId, p.id, num(r.query.get("page"))));

// ---------------------------------------------------------------- matches and chat
add("GET", "matches", (c, _p, r) => social.listMatches(c.deps, c.userId, r.query.get("pillar") ? pillarOf(r.query.get("pillar")) : undefined));
add("POST", "matches/:id/unmatch", (c, p) => social.unmatch(c.deps, c.userId, p.id));
add("GET", "matches/:id/chat", (c, p) => chat.openChat(c.deps, c.userId, p.id));
add("GET", "matches/:id/messages", (c, p, r) => chat.listMessages(c.deps, c.userId, p.id, { before: num(r.query.get("before")), limit: num(r.query.get("limit")) }));
add("POST", "matches/:id/messages", (c, p, r) => chat.sendMessage(c.deps, c.userId, p.id, { body: typeof r.body.body === "string" ? r.body.body : undefined, stickerId: typeof r.body.stickerId === "string" ? r.body.stickerId : null }));
add("GET", "matches/:id/suggestions", (c, p) => chat.suggestions(c.deps, c.userId, p.id));
add("GET", "matches/:id/whatsapp", (c, p) => chat.whatsappState(c.deps, c.userId, p.id));
add("POST", "matches/:id/whatsapp", (c, p, r) => chat.setWhatsappShare(c.deps, c.userId, p.id, r.body.enabled === true));
add("POST", "matches/:id/whatsapp/request", (c, p) => chat.requestWhatsapp(c.deps, c.userId, p.id));
add("GET", "challenge-games", async (c) => ({ games: chat.challengeGames(c.deps) }));
add("GET", "matches/:id/challenges", (c, p) => chat.listChallenges(c.deps, c.userId, p.id));
add("POST", "matches/:id/challenges", (c, p, r) => chat.proposeChallenge(c.deps, c.userId, p.id, { gameType: str(r.body.gameType), mode: str(r.body.mode), message: str(r.body.message) }));
add("POST", "matches/:id/challenges/:cid/:action", (c, p) => chat.respondChallenge(c.deps, c.userId, p.id, p.cid, oneOf(p.action, ["accept", "decline", "cancel"] as const, "action")));

// ---------------------------------------------------------------- safety
add("GET", "blocks", async (c) => ({ items: await social.listBlocked(c.deps, c.userId) }));
add("POST", "blocks", (c, _p, r) => social.block(c.deps, c.userId, str(r.body.targetId), str(r.body.reason) || undefined));
add("DELETE", "blocks/:id", (c, p) => social.unblock(c.deps, c.userId, p.id));
add("POST", "reports", (c, _p, r) => social.report(c.deps, c.userId, { targetType: r.body.targetType as never, targetId: str(r.body.targetId), targetUserId: typeof r.body.targetUserId === "string" ? r.body.targetUserId : null, reason: str(r.body.reason), details: str(r.body.details) }));

// ---------------------------------------------------------------- requests and activities
add("GET", "requests", async (c) => ({ items: await requests.listMyRequests(c.deps, c.userId) }));
add("POST", "requests", (c, _p, r) => requests.createRequest(c.deps, c.userId, r.body));
add("GET", "requests/feed", (c, _p, r) => requests.requestFeed(c.deps, c.userId, { pillar: r.query.get("pillar") ? pillarOf(r.query.get("pillar")) : undefined, category: r.query.get("category") ?? undefined, page: num(r.query.get("page")), pageSize: num(r.query.get("pageSize")), events: r.query.get("events") === "1", eventWhen: r.query.get("eventWhen") ?? undefined, place: r.query.get("place") ?? undefined }));
add("POST", "events", (c, _p, r) => requests.createEvent(c.deps, c.userId, r.body));
add("PATCH", "requests/:id", (c, p, r) => requests.editRequest(c.deps, c.userId, p.id, r.body));
add("POST", "requests/:id/publish", (c, p) => requests.publishRequest(c.deps, c.userId, p.id));
add("POST", "requests/:id/status", (c, p, r) => requests.setRequestStatus(c.deps, c.userId, p.id, oneOf(r.body.status, ["paused", "completed", "cancelled"] as const, "status")));
add("POST", "requests/:id/interests", (c, p, r) => requests.submitInterest(c.deps, c.userId, p.id, str(r.body.message)));
add("GET", "requests/:id/interests", async (c, p, r) => ({ items: await requests.listSubmissions(c.deps, c.userId, p.id, (r.query.get("status") ?? undefined) as never) }));
add("GET", "interests/mine", async (c) => ({ items: await requests.listMyInterests(c.deps, c.userId) }));
add("POST", "interests/:id/decide", (c, p, r) => requests.decideInterest(c.deps, c.userId, p.id, oneOf(r.body.decision, ["accepted", "declined", "saved_for_later"] as const, "decision")));
add("POST", "interests/:id/reopen", (c, p) => requests.reopenInterest(c.deps, c.userId, p.id));
add("POST", "interests/:id/withdraw", (c, p) => requests.withdrawInterest(c.deps, c.userId, p.id));
add("GET", "activities", (c, _p, r) => requests.listActivities(c.deps, c.userId, { category: r.query.get("category") ?? undefined, page: num(r.query.get("page")) }));
add("POST", "activities", (c, _p, r) => requests.createActivity(c.deps, c.userId, r.body));
add("POST", "activities/:id/rsvp", (c, p, r) => requests.rsvp(c.deps, c.userId, p.id, r.body.on !== false));
add("POST", "activities/:id/cancel", (c, p) => requests.cancelActivity(c.deps, c.userId, p.id));

// ---------------------------------------------------------------- introductions and Wali
add("GET", "introductions", (c) => intros.listIntroductions(c.deps, c.userId));
add("POST", "introductions", (c, _p, r) => intros.createIntroduction(c.deps, c.userId, { participantA: str(r.body.participantA), participantB: str(r.body.participantB), context: pillarOf(r.body.context), note: str(r.body.note) }));
add("POST", "introductions/:id/respond", (c, p, r) => intros.respondToIntroduction(c.deps, c.userId, p.id, r.body.accept === true));
add("POST", "introductions/:id/revoke", (c, p) => intros.revokeIntroduction(c.deps, c.userId, p.id));
add("GET", "wali", (c) => wali.myWali(c.deps, c.userId));
add("POST", "wali/invite", (c, _p, r) => wali.inviteWali(c.deps, c.userId, { waliName: str(r.body.waliName), relationship: str(r.body.relationship), scopes: r.body.scopes }));
add("POST", "wali/accept", (c, _p, r) => wali.acceptWali(c.deps, c.userId, str(r.body.token)));
add("POST", "wali/decline", (c, _p, r) => wali.declineWali(c.deps, c.userId, str(r.body.token)));
add("POST", "wali/:id/revoke", (c, p) => wali.revokeWali(c.deps, c.userId, p.id));
add("PATCH", "wali/:id/scopes", (c, p, r) => wali.updateWaliScopes(c.deps, c.userId, p.id, r.body.scopes));
add("GET", "wali/members", async (c) => ({ items: await wali.waliMembers(c.deps, c.userId) }));
add("GET", "wali/members/:mid/profiles", (c, p) => wali.waliApprovedProfiles(c.deps, c.userId, p.mid));
add("GET", "wali/members/:mid/requests", (c, p) => wali.waliPendingNikahRequests(c.deps, c.userId, p.mid));
add("GET", "wali/members/:mid/introductions", (c, p) => wali.waliIntroductions(c.deps, c.userId, p.mid));
add("POST", "wali/members/:mid/advise", (c, p, r) => wali.waliAdvise(c.deps, c.userId, p.mid, str(r.body.interestId), oneOf(r.body.opinion, ["supportive", "concerns"] as const, "opinion"), str(r.body.note)));

// ---------------------------------------------------------------- media (uploads use their own multipart route)
add("GET", "me/media", async (c) => {
  const views = await media.mediaForViewer(c.deps, c.userId, c.userId);
  const owned = await c.deps.store.select("media", { ownerUserId: c.userId, moderationStatus: { ne: "removed" } });
  const status = new Map(owned.map((m) => [m.id, m.moderationStatus]));
  return { items: views.map((v) => ({ ...v, moderationStatus: status.get(v.id) ?? "pending" })) };
});
add("GET", "media/:id/url", (c, p, r) => media.authorisedMediaUrl(c.deps, c.userId, p.id, r.query.get("part") === "poster" ? "poster" : "main"));
add("DELETE", "media/:id", async (c, p) => { await media.removeMedia(c.deps, c.userId, p.id); return { removed: true }; });
add("POST", "media/:id/primary", async (c, p) => { await media.setPrimary(c.deps, c.userId, p.id); return { ok: true }; });
add("POST", "photo-access", async (c, _p, r) => {
  const row = await media.grantPhotoAccess(c.deps, c.userId, needUuid(r.body.granteeId, "member"), oneOf(r.body.scope, ["single_image", "selected_images", "private_album"] as const, "scope"), Array.isArray(r.body.mediaIds) ? (r.body.mediaIds as string[]) : []);
  return { id: row.id, scope: row.scope };
});
add("DELETE", "photo-access/:id", (c, p) => media.revokePhotoAccess(c.deps, c.userId, p.id));

// ---------------------------------------------------------------- verification
add("POST", "verification/start", (c) => verification.startVerification(c.deps, c.userId, `${c.origin}/connections/profile?verification=callback`));
add("POST", "verification/refresh", (c) => verification.refreshVerificationStatus(c.deps, c.userId));
add("POST", "verification/manual", (c, _p, r) => verification.requestManualReview(c.deps, c.userId, str(r.body.note), typeof r.body.evidenceRef === "string" ? r.body.evidenceRef : null));

// ---------------------------------------------------------------- products and purchases
add("GET", "products", async (c) => ({ purchasesEnabled: c.deps.flags.purchases(), items: await purchases.listProducts(c.deps) }));
add("GET", "purchases", (c) => purchases.purchaseHistory(c.deps, c.userId));
add("POST", "purchases", (c, _p, r) => purchases.purchase(c.deps, c.userId, str(r.body.productCode), str(r.body.idempotencyKey)));
add("POST", "purchases/:id/refund", (c, p) => purchases.requestRefund(c.deps, c.userId, p.id));

// ---------------------------------------------------------------- Blueprint
add("GET", "blueprints", async (c) => ({ items: await blueprint.listBlueprints(c.deps, c.userId) }));
add("POST", "blueprints", (c, _p, r) => blueprint.createBlueprint(c.deps, c.userId, r.body));
add("PATCH", "blueprints/:id", (c, p, r) => blueprint.updateBlueprint(c.deps, c.userId, p.id, r.body));
add("DELETE", "blueprints/:id", (c, p) => blueprint.deleteBlueprint(c.deps, c.userId, p.id));
add("GET", "blueprints/:id/recommendations", (c, p, r) => blueprint.recommendations(c.deps, c.userId, p.id, { page: num(r.query.get("page")), pageSize: num(r.query.get("pageSize")) }));
add("POST", "blueprints/:id/candidates/:cid", (c, p, r) => blueprint.candidateAction(c.deps, c.userId, p.id, p.cid, str(r.body.action) as never));

// ---------------------------------------------------------------- admin (clan_admin only; every mutation is audited)
add("GET", "admin/overview", (c, _p, r) => admin.overview(c.deps, num(r.query.get("days"))), true);
add("GET", "admin/media", async (c) => ({ items: await admin.mediaQueue(c.deps) }), true);
add("POST", "admin/media/:id/moderate", async (c, p, r) => { await media.moderateMedia(c.deps, actor(c), p.id, oneOf(r.body.decision, ["approved", "rejected", "removed"] as const, "decision"), str(r.body.reason)); return { ok: true }; }, true);
add("GET", "admin/reports", async (c, _p, r) => ({ items: await admin.listReports(c.deps, { status: r.query.get("status") ?? undefined, page: num(r.query.get("page")) }) }), true);
add("POST", "admin/reports/:id", (c, p, r) => admin.resolveReport(c.deps, actor(c), p.id, oneOf(r.body.status, ["under_review", "resolved", "dismissed"] as const, "status"), str(r.body.resolution)), true);
add("POST", "admin/profiles/:id/:action", (c, p, r) => admin.setProfileStatus(c.deps, actor(c), p.id, oneOf(p.action, ["suspend", "reinstate"] as const, "action"), str(r.body.reason)), true);
add("GET", "admin/verification", async (c) => ({ items: await verification.reviewQueue(c.deps) }), true);
add("POST", "admin/verification/:id/decide", (c, p, r) => verification.decideManual(c.deps, actor(c), p.id, oneOf(r.body.decision, ["verified", "rejected"] as const, "decision"), str(r.body.reason)), true);
add("GET", "admin/products", async (c) => ({ items: await c.deps.store.select("products", {}, { order: ["priceTrc", "asc"] }) }), true);
add("PATCH", "admin/products/:code", (c, p, r) => purchases.updateProduct(c.deps, actor(c), p.code, r.body), true);
add("GET", "admin/purchases", async (c, _p, r) => ({ items: await admin.listPurchases(c.deps, { status: r.query.get("status") ?? undefined, page: num(r.query.get("page")) }) }), true);
add("POST", "admin/purchases/:id/refund", (c, p, r) => purchases.adminRefund(c.deps, actor(c), p.id, str(r.body.reason)), true);
add("GET", "admin/audit", async (c, _p, r) => ({ items: await admin.listAudit(c.deps, { action: r.query.get("action") ?? undefined, subjectId: r.query.get("subjectId") ?? undefined, page: num(r.query.get("page")) }) }), true);
add("GET", "admin/questions", async (c) => ({ items: await c.deps.store.select("questions", {}, { order: ["sortOrder", "asc"] }) }), true);
add("PATCH", "admin/questions/:id", (c, p, r) => admin.updateQuestion(c.deps, actor(c), p.id, r.body), true);
add("GET", "admin/settings", async (c) => ({ blueprint: (await admin.getSettings(c.deps)).blueprint }), true);
add("PATCH", "admin/settings", async (c, _p, r) => ({ blueprint: await admin.updateBlueprintSettings(c.deps, actor(c), r.body) }), true);

// ---------------------------------------------------------------- dispatcher
function match(route: Route, method: string, path: string[]): Record<string, string> | null {
  if (route.method !== method || route.segs.length !== path.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < path.length; i++) {
    const s = route.segs[i];
    if (s.startsWith(":")) params[s.slice(1)] = path[i];
    else if (s !== path[i]) return null;
  }
  return params;
}

export async function route(ctx: ApiContext, req: ApiRequest): Promise<ApiResult> {
  const method = req.method.toUpperCase();
  let pathKnown = false;
  try {
    for (const r of routes) {
      const params = match(r, method, req.path);
      if (!params) {
        if (r.segs.length === req.path.length && r.segs.every((s, i) => s.startsWith(":") || s === req.path[i])) pathKnown = true;
        continue;
      }
      if (r.staff && !ctx.isStaff) return { status: 403, body: { ok: false, code: "forbidden", error: "Clan admin access required" } };
      const data = await r.handler(ctx, params, req);
      return { status: 200, body: { ok: true, ...(data !== null && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : { data }) } };
    }
  } catch (e) {
    if (e instanceof ConnectionsError) return { status: e.status, body: { ok: false, code: e.code, error: e.message } };
    console.error("[connections]", e instanceof Error ? e.message : e);
    return { status: 500, body: { ok: false, code: "internal", error: "Connections request failed" } };
  }
  return pathKnown ? { status: 405, body: { ok: false, code: "method_not_allowed", error: "Method not allowed" } } : { status: 404, body: { ok: false, code: "not_found", error: "Unknown endpoint" } };
}

export const ROUTE_COUNT = routes.length;
export { suggestConversation };
