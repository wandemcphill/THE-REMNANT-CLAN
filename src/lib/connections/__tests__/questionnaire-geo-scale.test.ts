import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../config";
import { QUESTION_SEED } from "../data/questions";
import { approximateDistanceLabel, boundingBox, cellDistanceKm, haversineKm, normaliseRadius, roundCell } from "../engines/age-geo";
import { normaliseAnswer, seedQuestionBank } from "../services/questionnaire";
import { makeWorld, T0, type World } from "../testing/harness";
import type { QuestionRow } from "../types";

let w: World;
beforeEach(async () => { w = await makeWorld(); });

const q = (over: Partial<QuestionRow>): QuestionRow => ({
  id: "q", category: "c", pillars: ["love"], type: "single_choice", prompt: "p", options: ["A", "B", "C"], minValue: null, maxValue: null,
  weight: 3, dimension: "values", isDealbreakerCapable: true, isOptional: true, isActive: true, sortOrder: 1, updatedAt: T0, ...over,
} as QuestionRow);
const bad = (row: QuestionRow, v: unknown) => { try { normaliseAnswer(row, v); } catch (e) { return (e as { status?: number }).status; } return null; };

describe("Questionnaire", () => {
  it("seeds the bank idempotently and never overwrites an admin edit", async () => {
    const before = w.store.all("questions").length;
    expect(before).toBe(QUESTION_SEED.length);
    expect(await seedQuestionBank(w.store, T0)).toBe(0);
    await w.store.update("questions", { id: "life-smoking" }, { prompt: "Edited by admin", isActive: false });
    await seedQuestionBank(w.store, T0 + 1);
    const row = w.store.all("questions").find((x) => x.id === "life-smoking")!;
    expect(row.prompt).toBe("Edited by admin");
    expect(row.isActive).toBe(false);
  });

  it("adds activities and video-game types without rewriting a prompt an admin already changed", async () => {
    await w.store.update("questions", { id: "int-activities" }, {
      options: ["Football", "Gym"], pillars: ["friends"], prompt: "Admin kept this",
    });
    await w.store.remove("questions", { id: "vg-types" });
    expect(await seedQuestionBank(w.store, T0 + 5)).toBe(2);
    const activities = w.store.all("questions").find((x) => x.id === "int-activities")!;
    expect(activities.prompt).toBe("Admin kept this");
    expect(activities.options.slice(0, 2)).toEqual(["Football", "Gym"]);
    for (const option of ["Track and field", "Arcade", "Beach going", "Video games", "Dancing", "Rave", "Cooking", "Hiking"]) expect(activities.options).toContain(option);
    expect(activities.pillars).toEqual(expect.arrayContaining(["friends", "love", "nikah"]));
    const games = w.store.all("questions").find((x) => x.id === "vg-types")!;
    expect(games.options).toEqual(expect.arrayContaining(["Sports", "Football", "Fighting", "Shooter", "Racing", "Battle royale", "Role-playing", "Adventure", "Strategy", "Simulation", "Puzzle", "Party", "Horror", "Rhythm", "Card and board", "Mobile"]));
    expect(await seedQuestionBank(w.store, T0 + 6)).toBe(0);
    await w.store.update("questions", { id: "int-activities" }, { prompt: "Activities you would do with a friend" });
    expect(await seedQuestionBank(w.store, T0 + 7)).toBe(1);
    expect(w.store.all("questions").find((x) => x.id === "int-activities")!.prompt).toBe("Activities you enjoy");
  });

  it("only offers active questions for the requested pillar, and never leaks admin fields", async () => {
    const me = await w.member(1);
    const friends = (await w.ok(me, "GET", "questions?pillar=friends")).data as Array<Record<string, unknown>>;
    expect(friends.length).toBeGreaterThan(5);
    expect(friends.every((x) => (x.pillars as string[]).includes("friends"))).toBe(true);
    expect(Object.keys(friends[0])).not.toContain("weight");
    expect((await w.api(me, "GET", "questions?pillar=nope")).status).toBe(400);
    await w.store.update("questions", { id: "life-smoking" }, { isActive: false });
    expect(((await w.ok(me, "GET", "questions")).data as Array<{ id: string }>).some((x) => x.id === "life-smoking")).toBe(false);
  });

  it("validates every answer type and rejects out-of-range or malformed values", () => {
    expect(normaliseAnswer(q({}), "A")).toBe("A");
    expect(bad(q({}), "Z")).toBe(400);
    expect(bad(q({}), 3)).toBe(400);
    const multi = q({ type: "multiple_choice" });
    expect(normaliseAnswer(multi, ["A", "A", "B"])).toEqual(["A", "B"]);
    expect(bad(multi, [])).toBe(400);
    expect(bad(multi, ["A", "X"])).toBe(400);
    expect(bad(multi, "A")).toBe(400);
    const yn = q({ type: "yes_no", options: [] });
    expect(normaliseAnswer(yn, true)).toBe(true);
    expect(normaliseAnswer(yn, "no")).toBe(false);
    expect(bad(yn, "maybe")).toBe(400);
    const scale = q({ type: "rating_scale", minValue: 1, maxValue: 5, options: [] });
    expect(normaliseAnswer(scale, "4")).toBe(4);
    expect(bad(scale, 6)).toBe(400);
    expect(bad(scale, 0)).toBe(400);
    expect(bad(scale, "abc")).toBe(400);
    expect(bad(scale, Infinity)).toBe(400);
    expect(normaliseAnswer(q({ type: "a_or_b", options: ["X", "Y"] }), "Y")).toBe("Y");
    expect(bad(q({ type: "short_text", options: [] }), "   ")).toBe(400);
    expect(bad(q({ type: "short_text", options: [] }), "x".repeat(161))).toBe(400);
    expect(bad(q({ type: "long_text", options: [] }), "x".repeat(801))).toBe(400);
    expect(normaliseAnswer(q({ type: "long_text", options: [] }), "  hello  ")).toBe("hello");
  });

  it("saves, updates and removes answers through the API, with a dealbreaker only where the question allows it", async () => {
    const me = await w.member(1);
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never", isDealbreaker: true }, { questionId: "val-honesty", value: 5 }] });
    let mine = (await w.ok(me, "GET", "answers")).data as Array<{ questionId: string; value: unknown; isDealbreaker: boolean }>;
    expect(mine.find((a) => a.questionId === "life-smoking")).toMatchObject({ value: "Never", isDealbreaker: true });
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Socially" }] });
    mine = (await w.ok(me, "GET", "answers")).data;
    expect(mine.find((a) => a.questionId === "life-smoking")).toMatchObject({ value: "Socially", isDealbreaker: false });
    const notCapable = w.store.all("questions").find((x) => !x.isDealbreakerCapable && x.type === "rating_scale")!;
    expect((await w.api(me, "PUT", "answers", { answers: [{ questionId: notCapable.id, value: 3, isDealbreaker: true }] })).body.code).toBe("not_dealbreaker_capable");
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: null }] });
    mine = (await w.ok(me, "GET", "answers")).data;
    expect(mine.some((a) => a.questionId === "life-smoking")).toBe(false);
  });

  it("rejects bad payloads atomically: one invalid answer saves nothing", async () => {
    const me = await w.member(1);
    expect((await w.api(me, "PUT", "answers", { answers: [] })).status).toBe(400);
    expect((await w.api(me, "PUT", "answers", { answers: "x" })).status).toBe(400);
    expect((await w.api(me, "PUT", "answers", { answers: [{ questionId: "ghost", value: "A" }] })).body.code).toBe("unknown_question");
    const r = await w.api(me, "PUT", "answers", { answers: [{ questionId: "val-honesty", value: 4 }, { questionId: "life-smoking", value: "Always" }] });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe("invalid_answer");
    expect(((await w.ok(me, "GET", "answers")).data as unknown[]).length).toBe(0);
    expect((await w.api(me, "PUT", "answers", { answers: Array.from({ length: 81 }, () => ({ questionId: "val-honesty", value: 3 })) })).status).toBe(400);
  });

  it("enforces dealbreakers in both directions before ranking, only on dealbreaker-marked answers", async () => {
    const me = await w.member(1);
    const smoker = await w.member(2);
    const clean = await w.member(4);
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never", isDealbreaker: true }] });
    await w.ok(smoker, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Regularly" }] });
    await w.ok(clean, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never" }] });
    const seen = async (u: string) => ((await w.ok(u, "GET", "discover?pillar=love")).items as Array<{ userId: string }>).map((c) => c.userId);
    expect(await seen(me)).toEqual([clean]);
    expect(await seen(smoker)).not.toContain(me); // the dealbreaker holds from the other side too
    // a non-dealbreaker preference never excludes
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never", isDealbreaker: false }] });
    expect((await seen(me)).sort()).toEqual([clean, smoker].sort());
  });

  it("lets Love and Friends search by disclosed answers, including shows, films, music and genres", async () => {
    const me = await w.member(1);
    const match = await w.member(2);
    const otherShow = await w.member(4);
    const quiet = await w.member(6);
    const hidden = await w.member(8, { vis: "completely_hidden" });
    const shared = [
      { questionId: "taste-series", value: "The Office, Atlanta" },
      { questionId: "taste-movies", value: "Living in Bondage" },
      { questionId: "taste-music-titles", value: "Asake" },
      { questionId: "taste-genres", value: ["Comedy", "Drama"] },
      { questionId: "work-pattern", value: "Remote" },
      { questionId: "fam-birth-order", value: "First born" },
      { questionId: "work-off-days", value: 2 },
      { questionId: "origin-hail", value: "Enugu" },
      { questionId: "love-language", value: ["Quality time", "Acts of service"] },
      { questionId: "date-ideal", value: "A walk" },
      { questionId: "fam-parents", value: "Close with parents and siblings" },
      { questionId: "life-model", value: "Chimamanda Adichie" },
    ];
    await w.ok(match, "PUT", "answers", { answers: shared });
    await w.ok(otherShow, "PUT", "answers", { answers: [{ questionId: "taste-series", value: "Succession" }, { questionId: "work-pattern", value: "Remote" }] });
    await w.ok(hidden, "PUT", "answers", { answers: shared });
    const ids = (body: Record<string, unknown>) => w.ok(me, "POST", "discover", body).then((r) => (r.items as Array<{ userId: string }>).map((c) => c.userId));
    expect(await ids({
      pillar: "love",
      answers: [
        { questionId: "taste-series", contains: "office" },
        { questionId: "taste-movies", contains: "bondage" },
        { questionId: "taste-music-titles", contains: "asake" },
        { questionId: "taste-genres", values: ["Comedy"] },
        { questionId: "work-pattern", values: ["Remote", "Hybrid"] },
        { questionId: "fam-birth-order", values: ["First born"] },
        { questionId: "work-off-days", min: 1, max: 3 },
        { questionId: "origin-hail", contains: "enu" },
      ],
    })).toEqual([match]);
    expect(await ids({ pillar: "love", answers: [{ questionId: "love-language", values: ["Quality time"] }] })).toContain(match);
    expect(await ids({ pillar: "love", answers: [{ questionId: "date-ideal", values: ["A walk"] }] })).toEqual([match]);
    expect(await ids({ pillar: "love", answers: [{ questionId: "life-model", contains: "chimamanda" }] })).toEqual([match]);
    expect(await ids({ pillar: "friends", answers: [{ questionId: "taste-genres", values: ["Comedy"] }, { questionId: "fam-parents", values: ["Close with parents and siblings"] }] })).toContain(match);
    expect(await ids({ pillar: "love", answers: [{ questionId: "taste-series", contains: "office" }] })).not.toContain(quiet);
    expect(await ids({ pillar: "love", answers: [{ questionId: "taste-series", contains: "office" }] })).not.toContain(otherShow);
    expect(await ids({ pillar: "love", answers: [{ questionId: "taste-series", contains: "office" }] })).not.toContain(hidden);
    expect((await w.api(me, "POST", "discover", { pillar: "love", answers: [{ questionId: "work-pattern", values: ["Astronaut"] }] })).status).toBe(400);
    expect((await w.api(me, "POST", "discover", { pillar: "love", answers: [{ questionId: "origin-hail", contains: "a" }] })).status).toBe(400);
    const listed = (await w.ok(me, "GET", "questions?pillar=love")).data as Array<{ id: string }>;
    for (const id of ["date-ideal", "fam-parents", "soc-friend-mix", "origin-hail", "taste-series", "taste-movies", "taste-music-titles", "taste-genres", "life-model", "work-off-days", "work-pattern", "love-language", "fam-birth-order"]) {
      expect(listed.some((q) => q.id === id)).toBe(true);
    }
  });

  it("lets Love and Friends search by activities and video-game types", async () => {
    const me = await w.member(1);
    const match = await w.member(2);
    const gymOnly = await w.member(4);
    await w.ok(match, "PUT", "answers", { answers: [
      { questionId: "int-activities", value: ["Gym", "Track and field", "Arcade", "Beach going", "Video games"] },
      { questionId: "vg-types", value: ["Football", "Fighting", "Racing"] },
    ] });
    await w.ok(gymOnly, "PUT", "answers", { answers: [
      { questionId: "int-activities", value: ["Gym"] },
      { questionId: "vg-types", value: ["Puzzle"] },
    ] });
    const ids = (body: Record<string, unknown>) => w.ok(me, "POST", "discover", body).then((r) => (r.items as Array<{ userId: string }>).map((c) => c.userId));
    expect(await ids({ pillar: "love", answers: [{ questionId: "int-activities", values: ["Track and field"] }, { questionId: "vg-types", values: ["Fighting"] }] })).toEqual([match]);
    expect(await ids({ pillar: "friends", answers: [{ questionId: "int-activities", values: ["Beach going", "Arcade"] }] })).toEqual([match]);
    expect(await ids({ pillar: "love", answers: [{ questionId: "vg-types", values: ["Puzzle"] }] })).toEqual([gymOnly]);
    const love = (await w.ok(me, "GET", "questions?pillar=love")).data as Array<{ id: string; options?: string[] }>;
    const activities = love.find((q) => q.id === "int-activities");
    expect(activities?.options).toEqual(expect.arrayContaining(["Gym", "Track and field", "Arcade", "Beach going", "Video games", "Dancing", "Rave", "Clubbing", "Concerts", "Cooking", "Art", "Reading"]));
    expect(love.some((q) => q.id === "vg-types")).toBe(true);
    await w.ok(me, "PATCH", "profile", { friendshipCategories: ["gym", "track_field", "arcade", "beach", "dancing", "rave", "video_games", "gaming"] });
    const mine = w.store.all("profiles").find((p) => p.userId === me)!;
    expect(mine.friendshipCategories).toEqual(["gym", "track_field", "arcade", "beach", "dancing", "rave", "video_games", "gaming"]);
    for (const id of ["gym", "track_field", "arcade", "beach", "dancing", "rave", "video_games", "gaming"]) {
      expect(DEFAULT_CONFIG.categories.friendship.some((c) => c.id === id)).toBe(true);
    }
    for (const id of ["req_gym", "req_track_field", "req_arcade", "req_beach", "req_dancing", "req_rave", "req_gaming", "req_video_games"]) {
      expect(DEFAULT_CONFIG.categories.request.some((c) => c.id === id)).toBe(true);
    }
  });
});

describe("Location hierarchy and radius search", () => {
  const LAGOS = { lat: 6.5244, lng: 3.3792 };
  const place = (n: number, lat: number, lng: number, extra: Record<string, unknown> = {}) => w.member(n, { extra: { lat, lng, ...extra } });

  it("stores coarse cells only, never an exact coordinate", async () => {
    const a = await place(1, 6.524417, 3.379233);
    const p = w.store.all("profiles").find((x) => x.userId === a)!;
    expect(p.latCell).toBe(roundCell(6.524417));
    expect(String(p.latCell).replace(/^-?\d+\.?/, "").length).toBeLessThanOrEqual(3);
    expect(Math.abs((p.latCell as number) - 6.524417)).toBeLessThan(0.02);
  });

  it("resolves a cell from the place hierarchy when no coordinates are sent", async () => {
    const a = await w.member(1);
    const p = w.store.all("profiles").find((x) => x.userId === a)!;
    expect(p.latCell).not.toBeNull();
    expect(haversineKm(p.latCell as number, p.lngCell as number, LAGOS.lat, LAGOS.lng)).toBeLessThan(60);
  });

  it("returns only members inside the radius, and orders by distance when asked", async () => {
    const me = await w.member(1, { extra: { lat: LAGOS.lat, lng: LAGOS.lng } });
    const near = await place(2, 6.55, 3.4);
    const mid = await place(4, 6.9, 3.4);
    const far = await place(6, 9.07, 7.4); // Abuja
    const ids = async (r: number, sort?: string) => ((await w.ok(me, "GET", `discover?pillar=love&radiusKm=${r}${sort ? `&sort=${sort}` : ""}`)).items as Array<{ userId: string }>).map((c) => c.userId);
    expect(await ids(25)).toEqual([near]);
    expect(await ids(80, "distance")).toEqual([near, mid]);
    expect(await ids(1000, "distance")).toEqual([near, mid, far]);
  });

  it("radius search never bypasses privacy, blocks or visibility", async () => {
    const me = await w.member(1, { extra: { lat: LAGOS.lat, lng: LAGOS.lng } });
    const hidden = await place(2, 6.53, 3.38, {});
    await w.ok(hidden, "PATCH", "profile", { visLove: "completely_hidden" });
    const blocked = await place(4, 6.53, 3.38);
    await w.ok(me, "POST", "blocks", { targetId: blocked });
    const ok = await place(6, 6.53, 3.38);
    const ids = ((await w.ok(me, "GET", "discover?pillar=love&radiusKm=25")).items as Array<{ userId: string }>).map((c) => c.userId);
    expect(ids).toEqual([ok]);
    void hidden;
  });

  it("validates the radius and requires a location", async () => {
    const me = await w.member(1);
    expect((await w.api(me, "GET", "discover?pillar=love&radiusKm=-5")).status).toBe(400);
    expect((await w.api(me, "GET", "discover?pillar=love&radiusKm=abc")).status).toBeLessThan(500);
    await w.store.update("profiles", { userId: me }, { latCell: null, lngCell: null });
    expect((await w.api(me, "GET", "discover?pillar=love&radiusKm=25")).body.code).toBe("no_location");
  });

  it("only reveals an approximate distance label, and only when the member allows it", async () => {
    const me = await w.member(1, { extra: { lat: LAGOS.lat, lng: LAGOS.lng } });
    const other = await place(2, 6.62, 3.4);
    const card = async () => ((await w.ok(me, "GET", "discover?pillar=love")).items as Array<{ distance: string | null }>)[0];
    const c1 = await card();
    expect(c1.distance).toMatch(/km/);
    expect(JSON.stringify(c1)).not.toMatch(/latCell|lngCell/);
    await w.ok(other, "PATCH", "profile", { showDistance: false });
    expect((await card()).distance).toBeNull();
  });

  it("travel mode needs the entitlement and an existing place", async () => {
    const me = await w.member(1);
    const r = await w.api(me, "POST", "discover", { pillar: "love", travel: { country: "NG", stateRegion: "Lagos", city: "Ikeja" } });
    expect(r.status).toBe(402);
    await w.store.insert("entitlements", { userId: me, entitlementKey: "travel_mode", productCode: "travel_7d", purchaseId: null, startsAt: T0, expiresAt: T0 + 1e10, status: "active" } as never);
    expect((await w.api(me, "POST", "discover", { pillar: "love", travel: { country: "NG", stateRegion: "Lagos", city: "Ikeja" } })).status).toBe(200);
    expect((await w.api(me, "POST", "discover", { pillar: "love", travel: { country: "ZZ" } })).status).toBe(400);
  });

  it("geo helpers are numerically sane", () => {
    expect(haversineKm(6.5244, 3.3792, 6.5244, 3.3792)).toBe(0);
    expect(haversineKm(6.5244, 3.3792, 9.0765, 7.3986)).toBeGreaterThan(450);
    expect(haversineKm(6.5244, 3.3792, 9.0765, 7.3986)).toBeLessThan(560);
    expect(cellDistanceKm({ latCell: null, lngCell: 1 }, { latCell: 1, lngCell: 1 })).toBeNull();
    expect(normaliseRadius("25")).toBe(25);
    expect(normaliseRadius(0)).toBeNull();
    expect(normaliseRadius(1e9)).toBe(20000);
    const b = boundingBox(6.5, 3.4, 50);
    expect(b.maxLat - b.minLat).toBeGreaterThan(0.8);
    expect(approximateDistanceLabel(0.4, true)).not.toBeNull();
    expect(approximateDistanceLabel(12, false)).toBeNull();
    expect(approximateDistanceLabel(null, true)).toBeNull();
  });
});

describe("Scale", () => {
  it("serves a bounded page from a 2,000-member pool quickly and never returns more than the page size", async () => {
    const me = await w.member(1);
    for (let n = 2; n <= 2000; n++) await w.member(n, { gender: "woman", interests: ["music", `i${n % 17}`] });
    const t0 = performance.now();
    const r = await w.ok(me, "GET", "discover?pillar=love&pageSize=24");
    const ms = performance.now() - t0;
    expect(r.items).toHaveLength(24);
    expect(r.hasMore).toBe(true);
    expect(ms).toBeLessThan(3000);
    const p2 = await w.ok(me, "GET", "discover?pillar=love&pageSize=24&page=2");
    const ids1 = new Set((r.items as Array<{ userId: string }>).map((c) => c.userId));
    expect((p2.items as Array<{ userId: string }>).some((c) => ids1.has(c.userId))).toBe(false);
  }, 120_000);

  it("keeps a Watch event cheap: one new member only evaluates Blueprints that could select them", async () => {
    const owners: string[] = [];
    for (let n = 1; n <= 60; n++) {
      const o = await w.member(n * 2 - 1, { gender: "man" });
      await w.store.insert("entitlements", { userId: o, entitlementKey: "premium", productCode: "premium_30d", purchaseId: null, startsAt: T0, expiresAt: T0 + 1e11, status: "active" } as never);
      // half target women, half target non-binary members, who never match the newcomer
      await w.ok(o, "POST", "blueprints", { name: "bp", pillar: "love", criteria: { genders: { priority: "must_have", values: [n % 2 ? "woman" : "non_binary"] }, age: { priority: "important", min: 20, max: 40 } }, watchEnabled: true });
      owners.push(o);
    }
    const { runWorker, processProfileEvent } = await import("../services/watch");
    w.advance(6_000);
    await runWorker(w.deps, 500);
    const newcomer = await w.member(500, { gender: "woman" });
    const stats = await processProfileEvent(w.deps, newcomer, "new_member");
    expect(stats.checked).toBe(30);
    expect(stats.alerted + stats.queued).toBeLessThanOrEqual(30);
  }, 120_000);
});
