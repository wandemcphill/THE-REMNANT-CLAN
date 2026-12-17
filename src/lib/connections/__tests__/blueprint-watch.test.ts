import { beforeEach, describe, expect, it } from "vitest";
import { materialVersion } from "../engines/blueprint";
import { loadFacts } from "../services/facts";
import { inQuietHours, runWorker } from "../services/watch";
import { DAY, HOUR, makeWorld, T0, type World } from "../testing/harness";

let w: World;
beforeEach(async () => { w = await makeWorld(); });

const CRITERIA = {
  age: { priority: "must_have", min: 25, max: 35 },
  smoking: { priority: "important", values: ["Never"] },
  interests: { priority: "flexible", values: ["chess"] },
};

async function premium(userId: string) {
  await w.store.insert("entitlements", { userId, entitlementKey: "premium", productCode: "premium_30d", purchaseId: null, startsAt: w.clock.t - HOUR, expiresAt: w.clock.t + 365 * DAY, status: "active" } as never);
}
/** Runs the worker until the queue is quiet (jobs are debounced by 5s, so time must move). */
async function drain() {
  for (let i = 0; i < 12; i++) {
    w.advance(6_000);
    const r = await runWorker(w.deps, 100);
    if (r.claimed === 0) return;
  }
}
async function owner(opts: { watch?: boolean; freq?: string; criteria?: Record<string, unknown>; quiet?: [number, number]; threshold?: number } = {}) {
  const o = await w.member(1);
  await premium(o);
  const bp = await w.ok(o, "POST", "blueprints", {
    name: "My person", pillar: "love", criteria: opts.criteria ?? CRITERIA, threshold: opts.threshold ?? 50,
    watchEnabled: opts.watch ?? true, watchFrequency: opts.freq ?? "instant",
    ...(opts.quiet ? { quietHoursStart: opts.quiet[0], quietHoursEnd: opts.quiet[1] } : {}),
  });
  return { o, id: bp.id as string };
}
const woman = (n: number, o: Record<string, unknown> = {}) => w.member(n, { gender: "woman", ...o } as never);
const recs = async (o: string, id: string) => (await w.ok(o, "GET", `blueprints/${id}/recommendations`)).items as Array<{ card: { userId: string }; fit: number; breakdown: Array<{ label: string; outcome: string }>; undisclosed: number }>;
const alerts = (o: string) => w.noticesFor(o).filter((n) => n.title === "New Blueprint match");

describe("Blueprint matching rules", () => {
  it("MUST HAVE is a hard exclusion regardless of how well everything else fits", async () => {
    const { o, id } = await owner();
    const good = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" }, interests: ["chess"] });
    const tooOld = await woman(4, { dob: "1980-01-01", attributes: { smoking: "Never" }, interests: ["chess"] });
    await drain();
    const ids = (await recs(o, id)).map((r) => r.card.userId);
    expect(ids).toContain(good);
    expect(ids).not.toContain(tooOld);
  });

  it("treats undisclosed attributes as NOT matching, shows them as undisclosed, and a must-have on one excludes the member", async () => {
    const { o, id } = await owner({ criteria: { age: { priority: "important", min: 25, max: 35 }, smoking: { priority: "important", values: ["Never"] } } });
    const quiet = await woman(2, { dob: "1996-01-01" }); // smoking undisclosed
    const open = await woman(4, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    const list = await recs(o, id);
    const q = list.find((r) => r.card.userId === quiet)!;
    expect(q.breakdown.find((b) => /smok/i.test(b.label))!.outcome).toBe("undisclosed");
    expect(q.undisclosed).toEqual(["Smoking"]);
    expect(list.find((r) => r.card.userId === open)!.fit).toBeGreaterThan(q.fit);
    await w.ok(o, "PATCH", `blueprints/${id}`, { criteria: { smoking: { priority: "must_have", values: ["Never"] } } });
    await drain();
    expect((await recs(o, id)).map((r) => r.card.userId)).toEqual([open]);
  });

  it("applies mandatory eligibility before scoring: hidden, blocked, wrong-gender and dealbreaker members never qualify", async () => {
    const { o, id } = await owner({ criteria: { age: { priority: "must_have", min: 18, max: 99 } } });
    const hidden = await woman(2, { vis: "completely_hidden" });
    const blocked = await woman(4);
    const man = await w.member(3, { gender: "man", interestedIn: ["woman"] });
    const ok = await woman(6);
    await w.ok(o, "POST", "blocks", { targetId: blocked });
    await w.ok(o, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never", isDealbreaker: true }] });
    await w.ok(ok, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never" }] });
    const smoker = await woman(8);
    await w.ok(smoker, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Regularly" }] });
    await w.ok(o, "PATCH", `blueprints/${id}`, { threshold: 50 });
    await drain();
    expect((await recs(o, id)).map((r) => r.card.userId)).toEqual([ok]);
    void hidden; void man;
  });

  it("revalidates on every read: a cached candidate who becomes hidden or blocked vanishes at once, before any worker runs", async () => {
    const { o, id } = await owner();
    const c = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect((await recs(o, id)).map((r) => r.card.userId)).toEqual([c]);
    await w.ok(c, "PATCH", "profile", { visLove: "completely_hidden" });
    expect(await recs(o, id)).toEqual([]);
    await w.ok(c, "PATCH", "profile", { visLove: "discoverable" });
    await drain();
    await w.ok(o, "POST", "blocks", { targetId: c });
    expect(await recs(o, id)).toEqual([]);
  });

  it("a Blueprint only recommends within its plan limits and enforces the Blueprint cap", async () => {
    const free = await w.member(5);
    await w.ok(free, "POST", "blueprints", { name: "one", pillar: "love", criteria: CRITERIA });
    expect((await w.api(free, "POST", "blueprints", { name: "two", pillar: "love", criteria: CRITERIA })).body.code).toBe("blueprint_limit");
    expect((await w.api(free, "PATCH", `blueprints/${(await w.ok(free, "GET", "blueprints")).items[0].id}`, { watchEnabled: true })).body.code).toBe("entitlement_required");
  });

  it("validates criteria and ownership", async () => {
    const { o, id } = await owner();
    const other = await w.member(7);
    expect((await w.api(o, "POST", "blueprints", { name: "x", pillar: "love", criteria: {} })).body.code).toBe("invalid_criteria");
    expect((await w.api(o, "POST", "blueprints", { name: "x", pillar: "love", criteria: { bogus: { priority: "must_have" } } })).status).toBe(400);
    expect((await w.api(other, "GET", `blueprints/${id}/recommendations`)).status).toBe(404);
    expect((await w.api(other, "DELETE", `blueprints/${id}`)).status).toBe(404);
  });
});

describe("Blueprint Watch", () => {
  it("does not alert about members who already qualify when a Blueprint is created (silent baseline)", async () => {
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    const { o, id } = await owner();
    await drain();
    expect(alerts(o)).toHaveLength(0);
    expect(await recs(o, id)).toHaveLength(1);
  });

  it("alerts once when a NEW qualifying member joins, and only that Blueprint's owner hears about it", async () => {
    const { o } = await owner();
    const bystander = await w.member(9);
    await drain();
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" }, interests: ["chess"] });
    await drain();
    expect(alerts(o)).toHaveLength(1);
    expect(alerts(o)[0].url).toMatch(/^\/connections\/blueprint\//);
    expect(w.noticesFor(bystander).filter((n) => n.title === "New Blueprint match")).toHaveLength(0);
  });

  it("does not alert for members who do not qualify, or after a plain edit that changes nothing material", async () => {
    const { o } = await owner();
    await drain();
    await woman(2, { dob: "1975-01-01" }); // must-have age fails
    await drain();
    expect(alerts(o)).toHaveLength(0);
    const c = await woman(4, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(1);
    await w.ok(c, "PATCH", "profile", { headline: "New headline", bio: "Brand new bio text that is long enough to count." });
    await drain();
    w.advance(2 * DAY);
    await drain();
    expect(alerts(o)).toHaveLength(1); // headline/bio are not material
  });

  it("is idempotent: replaying the same profile event, or running two workers, can never double-alert", async () => {
    const { o } = await owner();
    await drain();
    const c = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    w.advance(6_000);
    await Promise.all([runWorker(w.deps), runWorker(w.deps)]);
    await drain();
    const { processProfileEvent } = await import("../services/watch");
    await processProfileEvent(w.deps, c, "profile_updated");
    await processProfileEvent(w.deps, c, "profile_updated");
    expect(alerts(o)).toHaveLength(1);
    expect(w.store.all("deliveries").filter((d) => d.status === "sent")).toHaveLength(1);
  });

  it("does not repeat the alert when a member leaves and re-enters with the same material profile", async () => {
    const { o } = await owner();
    await drain();
    const c = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    await w.ok(c, "PATCH", "profile", { visLove: "completely_hidden" });
    await drain();
    await w.ok(c, "PATCH", "profile", { visLove: "discoverable" });
    await drain();
    expect(alerts(o)).toHaveLength(1);
  });

  it("re-alerts for a genuinely new material state only after the cooldown", async () => {
    const { o } = await owner();
    await drain();
    const c = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" }, interests: ["music"] });
    await drain();
    expect(alerts(o)).toHaveLength(1);
    await w.ok(c, "PATCH", "profile", { interests: ["music", "chess"] });
    await drain();
    expect(alerts(o)).toHaveLength(1); // inside the 24h cooldown: suppressed
    expect(w.store.all("deliveries").some((d) => d.status === "suppressed_duplicate")).toBe(true);
    w.advance(25 * HOUR);
    await w.ok(c, "PATCH", "profile", { interests: ["music", "chess", "golf"] });
    await drain();
    expect(alerts(o)).toHaveLength(2);
  });

  it("never alerts about someone the owner already liked, matched with, dismissed or blocked", async () => {
    const { o, id } = await owner();
    await drain();
    const liked = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" }, vis: "private_browsing" });
    await w.store.recordReaction(o, liked, "love", "like");
    await w.ok(liked, "PATCH", "profile", { visLove: "discoverable" });
    await drain();
    const blocked = await woman(4, { dob: "1996-01-01", attributes: { smoking: "Never" }, skipActivation: false });
    await w.ok(o, "POST", "blocks", { targetId: blocked });
    await w.ok(blocked, "PATCH", "profile", { interests: ["chess", "golf"] });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    void id;
  });

  it("holds alerts during quiet hours (UTC+1 for Nigeria) and delivers a digest afterwards", async () => {
    const start = Date.UTC(2026, 11, 17, 22, 30); // 23:30 in Lagos, inside 22:00-07:00
    w.clock.t = start;
    const { o } = await owner({ quiet: [22, 7] });
    await drain();
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    expect(w.store.all("deliveries").some((d) => d.status === "queued_digest")).toBe(true);
    w.clock.t = Date.UTC(2026, 11, 18, 8, 0); // 09:00 Lagos
    await drain(); await drain();
    expect(w.noticesFor(o).filter((n) => n.title === "Blueprint digest")).toHaveLength(1);
    expect(w.store.all("deliveries").every((d) => d.status === "sent")).toBe(true);
  });

  it("computes quiet hours across midnight", async () => {
    const o = await w.member(1);
    const facts = (await loadFacts(w.deps, o))!;
    const bp = { quietHoursStart: 22, quietHoursEnd: 7 };
    expect(inQuietHours(bp, facts, Date.UTC(2026, 0, 1, 21, 30))).toBe(true); // 22:30 Lagos
    expect(inQuietHours(bp, facts, Date.UTC(2026, 0, 1, 12, 0))).toBe(false);
    expect(inQuietHours(bp, facts, Date.UTC(2026, 0, 1, 5, 59))).toBe(true); // 06:59 Lagos
    expect(inQuietHours({ quietHoursStart: null, quietHoursEnd: null }, facts, T0)).toBe(false);
  });

  it("daily frequency batches into one digest and drops members who stopped qualifying", async () => {
    const { o } = await owner({ freq: "daily" });
    await drain();
    const a = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    const b = await woman(4, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    await w.ok(b, "PATCH", "profile", { visLove: "completely_hidden" });
    w.advance(DAY + HOUR);
    await drain(); await drain();
    const digests = w.noticesFor(o).filter((n) => n.title === "Blueprint digest");
    expect(digests).toHaveLength(1);
    expect(digests[0].body).toMatch(/^1 new member/);
    expect(w.store.all("deliveries").find((d) => d.candidateUserId === b)!.status).toBe("suppressed_ineligible");
    void a;
  });

  it("pauses cleanly: a paused Blueprint, a switched-off Watch and frequency 'off' send nothing", async () => {
    const { o, id } = await owner();
    await drain();
    await w.ok(o, "PATCH", `blueprints/${id}`, { status: "paused" });
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    await w.ok(o, "PATCH", `blueprints/${id}`, { status: "active", watchFrequency: "off" });
    await woman(4, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(0);
  });

  it("stops watching when the entitlement lapses and never alerts for a deleted Blueprint", async () => {
    const { o, id } = await owner();
    await drain();
    w.advance(366 * DAY);
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    expect(w.store.all("blueprints")[0].watchStatus).toBe("paused");
    await w.ok(o, "DELETE", `blueprints/${id}`);
    expect(await w.store.count("blueprintCandidates")).toBe(0);
  });
});

describe("Event reliability", () => {
  it("coalesces a burst of edits into ONE pending job and debounces it", async () => {
    const o = await w.member(1);
    for (let k = 0; k < 6; k++) await w.ok(o, "PATCH", "profile", { interests: [`i${k}`, "music", "travel"] });
    const pending = w.store.all("jobs").filter((j) => j.kind === "profile_event" && j.status === "pending" && j.payload.userId === o);
    expect(pending).toHaveLength(1);
    await runWorker(w.deps); // housekeeping only: the debounced profile event is not due yet (5s)
    expect(w.store.all("jobs").filter((j) => j.kind === "profile_event" && j.status === "pending")).toHaveLength(1);
  });

  it("retries a failing job with exponential backoff and dead-letters it after the maximum attempts", async () => {
    const { o } = await owner();
    await drain();
    const orig = w.deps.notifier.notify;
    w.deps.notifier.notify = async () => { throw new Error("push provider down"); };
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    w.advance(6_000);
    let r = await runWorker(w.deps);
    expect(r.retried).toBeGreaterThanOrEqual(1);
    const job = () => w.store.all("jobs").find((j) => j.kind === "profile_event" && j.status !== "done")!;
    const gap1 = job().runAfter - w.clock.t;
    expect(gap1).toBeGreaterThanOrEqual(29_000);
    w.clock.t = job().runAfter + 1;
    await runWorker(w.deps);
    const gap2 = job().runAfter - w.clock.t;
    expect(gap2).toBeGreaterThan(gap1); // backoff grows
    for (let k = 0; k < 6; k++) { w.clock.t = job().runAfter + 1; r = await runWorker(w.deps); if (job().status === "dead") break; }
    expect(job().status).toBe("dead");
    expect(job().attempts).toBe(5);
    w.deps.notifier.notify = orig;
    void o;
  });

  it("recovers after the outage: a failed alert is retried exactly once, never duplicated", async () => {
    const { o } = await owner();
    await drain();
    const orig = w.deps.notifier.notify;
    let fail = true;
    w.deps.notifier.notify = async (n) => { if (fail) throw new Error("down"); return orig(n); };
    await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    w.advance(6_000);
    await runWorker(w.deps);
    expect(alerts(o)).toHaveLength(0);
    fail = false;
    for (let k = 0; k < 4; k++) { const j = w.store.all("jobs").find((x) => x.kind === "profile_event" && x.status === "pending"); if (j) w.clock.t = j.runAfter + 1; await runWorker(w.deps); }
    expect(alerts(o)).toHaveLength(1);
    expect(w.store.all("deliveries")).toHaveLength(1);
  });

  it("reconciliation re-evaluates stale Blueprints and catches a missed event", async () => {
    const { o, id } = await owner();
    await drain();
    // simulate a lost event: the member exists and qualifies but no job was ever enqueued for them
    const c = await woman(2, { dob: "1996-01-01", attributes: { smoking: "Never" } });
    for (const j of w.store.all("jobs").filter((x) => x.status === "pending")) await w.store.update("jobs", { id: j.id }, { status: "done" });
    await drain();
    expect(alerts(o)).toHaveLength(0);
    w.advance(30 * HOUR);
    await drain(); await drain();
    expect(alerts(o)).toHaveLength(1);
    expect(w.store.all("blueprintCandidates").find((x) => x.candidateUserId === c && x.blueprintId === id)!.qualified).toBe(true);
  });

  it("materialVersion ignores non-material edits and changes on material ones", async () => {
    const c = await woman(2, { dob: "1996-01-01" });
    const v1 = materialVersion((await loadFacts(w.deps, c))!);
    await w.ok(c, "PATCH", "profile", { headline: "hello", bio: "something else entirely", showDistance: false });
    expect(materialVersion((await loadFacts(w.deps, c))!)).toBe(v1);
    await w.ok(c, "PATCH", "profile", { city: "Lekki" });
    expect(materialVersion((await loadFacts(w.deps, c))!)).not.toBe(v1);
  });
});
