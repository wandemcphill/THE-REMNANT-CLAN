import { beforeEach, describe, expect, it } from "vitest";
import { LIMITS } from "../settings";
import { DAY, makeWorld, T0, uid, type World } from "../testing/harness";

let w: World;
beforeEach(async () => { w = await makeWorld(); });

const feedIds = (r: Record<string, any>) => (r.items as Array<{ id: string }>).map((x) => x.id); // eslint-disable-line @typescript-eslint/no-explicit-any

async function publish(owner: string, extra: Record<string, unknown> = {}) {
  const c = await w.ok(owner, "POST", "requests", { title: "Looking for a serious partner", description: "Kind, driven, family-minded.", category: "req_serious", ...extra });
  await w.ok(owner, "POST", `requests/${c.id}/publish`);
  return c.id as string;
}

describe("Requests lifecycle", () => {
  it("is a draft until published and only then appears in the feed of eligible members", async () => {
    const owner = await w.member(1); const viewer = await w.member(2);
    const c = await w.ok(owner, "POST", "requests", { title: "Hello there", description: "x", category: "req_serious" });
    expect(c.status).toBe("draft");
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed"))).toEqual([]);
    await w.ok(owner, "POST", `requests/${c.id}/publish`);
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed"))).toEqual([c.id]);
  });

  it("scopes by audience, age range, blocks, visibility rules and own requests", async () => {
    const owner = await w.member(1); // man
    const woman = await w.member(2);
    const young = await w.member(4, { dob: "2005-01-01" });
    const id = await publish(owner, { audience: "women", ageMin: 25, ageMax: 40 });
    const sameGender = await w.member(3, { gender: "man", interestedIn: ["man"], dob: "1992-01-01" });
    expect(feedIds(await w.ok(woman, "GET", "requests/feed"))).toEqual([id]);
    expect(feedIds(await w.ok(young, "GET", "requests/feed"))).toEqual([]); // below ageMin
    expect(feedIds(await w.ok(sameGender, "GET", "requests/feed"))).toEqual([]); // audience
    expect(feedIds(await w.ok(owner, "GET", "requests/feed"))).toEqual([]); // never your own
    await w.ok(woman, "POST", "blocks", { targetId: owner });
    expect(feedIds(await w.ok(woman, "GET", "requests/feed"))).toEqual([]);
  });

  it("verified_only requests are invisible to unverified members", async () => {
    const owner = await w.member(1); const viewer = await w.member(2);
    await publish(owner, { visibility: "verified_only" });
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed"))).toEqual([]);
    await w.store.insert("verifications", { userId: viewer, provider: "didit", step: "identity_liveness", status: "verified", providerSessionId: "s1", providerEventId: null, verifiedAt: w.clock.t, expiresAt: w.clock.t + DAY, reviewerId: null, decisionReason: null, evidenceRef: null } as never);
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed"))).toHaveLength(1);
  });

  it("submit -> owner accepts -> a match (and chat) exists; duplicates, self and strangers are refused", async () => {
    const owner = await w.member(1); const sub = await w.member(2); const other = await w.member(4);
    const reqId = await publish(owner);
    expect((await w.api(owner, "POST", `requests/${reqId}/interests`, { message: "hi" })).status).toBe(400);
    const i = await w.ok(sub, "POST", `requests/${reqId}/interests`, { message: "I would love to chat" });
    expect((await w.api(sub, "POST", `requests/${reqId}/interests`, { message: "again" })).body.code).toBe("already_submitted");
    expect(w.noticesFor(owner).some((n) => n.contextType === "connections_request")).toBe(true);
    // only the owner can decide
    expect((await w.api(other, "POST", `interests/${i.id}/decide`, { decision: "accepted" })).status).toBe(404);
    expect(w.store.all("matches")).toHaveLength(0);
    const d = await w.ok(owner, "POST", `interests/${i.id}/decide`, { decision: "accepted" });
    expect(d.matchId).toBeTruthy();
    expect(w.store.all("matches")[0].originType).toBe("request_accepted");
    // idempotent: re-accepting never creates a second match or a second notification
    const before = w.noticesFor(sub).length;
    const again = await w.ok(owner, "POST", `interests/${i.id}/decide`, { decision: "accepted" });
    expect(again.matchId).toBe(d.matchId);
    expect(w.store.all("matches")).toHaveLength(1);
    expect(w.noticesFor(sub).length).toBe(before);
  });

  it("decline, reopen, withdraw and expiry behave and never leak across requests", async () => {
    const owner = await w.member(1); const sub = await w.member(2);
    const reqId = await publish(owner);
    const i = await w.ok(sub, "POST", `requests/${reqId}/interests`, { message: "hello" });
    await w.ok(owner, "POST", `interests/${i.id}/decide`, { decision: "declined" });
    expect(w.store.all("matches")).toHaveLength(0);
    await w.ok(owner, "POST", `interests/${i.id}/reopen`);
    await w.ok(sub, "POST", `interests/${i.id}/withdraw`);
    expect((await w.api(owner, "POST", `interests/${i.id}/decide`, { decision: "accepted" })).status).toBe(409);
    w.advance(40 * DAY);
    expect((await w.api(await w.member(6), "POST", `requests/${reqId}/interests`, { message: "late" })).status).toBe(404); // request expired
  });

  it("a paid-tier request needs the matching entitlement, and free members are capped", async () => {
    const owner = await w.member(1);
    expect((await w.api(owner, "POST", "requests", { title: "Featured ask", description: "x", category: "req_serious", tier: "featured" })).status).toBe(402);
    const ids: string[] = [];
    for (let k = 0; k < LIMITS.requestsActiveFree; k++) ids.push(await publish(owner));
    const extra = await w.ok(owner, "POST", "requests", { title: "One too many", description: "x", category: "req_serious" });
    const r = await w.api(owner, "POST", `requests/${extra.id}/publish`);
    expect(r.status).toBe(402);
    expect(r.body.code).toBe("request_limit");
  });

  it("a paused/blocked relationship removes the submission from the owner's inbox", async () => {
    const owner = await w.member(1); const sub = await w.member(2);
    const reqId = await publish(owner);
    await w.ok(sub, "POST", `requests/${reqId}/interests`, { message: "hello there" });
    await w.ok(owner, "POST", "blocks", { targetId: sub });
    expect((await w.ok(owner, "GET", `requests/${reqId}/interests`)).items).toHaveLength(0);
  });
});

describe("Events", () => {
  const eventProduct = (code: string, key: string, price: number) => w.store.insert("products", {
    code, name: code, category: "event", description: "", priceTrc: price, durationDays: 14, entitlementKey: key,
    limits: {}, maxPerDay: 5, refundPolicy: "full_before_use", displayPrices: {}, isActive: true, updatedBy: null, updatedAt: T0,
  } as never);
  const post = (u: string, extra: Record<string, unknown> = {}) => w.api(u, "POST", "events", {
    category: "req_event_hangout", title: "Looking for a hangout", description: "Come through", eventPlace: "Lekki Conservation Centre", eventWhen: "weekend", ...extra,
  });

  it("gives one free live event, then charges an Event listing before another can go up", async () => {
    const host = await w.member(1);
    const viewer = await w.member(2);
    await eventProduct("event_standard", "event_standard", 30);
    const first = await post(host);
    expect(first.status).toBe(200);
    expect(first.body.eventPlace).toBe("Lekki Conservation Centre");
    expect(first.body.eventWhen).toBe("weekend");
    const events = await w.ok(viewer, "GET", "requests/feed?events=1");
    expect(feedIds(events)).toEqual([first.body.id]);
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed"))).toEqual([]);
    const blocked = await post(host, { title: "Another hangout", eventPlace: "Lekki" });
    expect(blocked.status).toBe(402);
    expect(blocked.body.code).toBe("event_limit");
    expect(w.store.ledger.revenue()).toBe(0);
    w.store.ledger.setBalance(host, 30);
    expect((await w.api(host, "POST", "purchases", { productCode: "event_standard", idempotencyKey: "event-list-0001" })).status).toBe(200);
    expect(w.store.ledger.balanceOf(host)).toBe(0);
    expect(w.store.ledger.revenue()).toBe(30);
    expect((await post(host, { title: "Rave this month", category: "req_event_rave", eventPlace: "Lagos", eventWhen: "month" })).status).toBe(200);
  });

  it("sells featured placement without showing the event to someone who is blocked or abroad", async () => {
    const host = await w.member(1);
    const other = await w.member(3);
    const viewer = await w.member(2);
    await eventProduct("event_featured", "event_featured", 100);
    w.store.ledger.setBalance(host, 100);
    expect((await post(host, { tier: "featured", title: "Club this weekend", category: "req_event_club", eventPlace: "Victoria Island" })).body.code).toBe("entitlement_required");
    expect((await w.api(host, "POST", "purchases", { productCode: "event_featured", idempotencyKey: "event-feat-0001" })).status).toBe(200);
    const featured = await post(host, { tier: "featured", title: "Club this weekend", category: "req_event_club", eventPlace: "Victoria Island" });
    const standard = await post(other, { title: "Beach hangout", eventPlace: "Elegushi" });
    const feed = (await w.ok(viewer, "GET", "requests/feed?events=1")).items as Array<{ id: string; featured: boolean }>;
    expect(feed.map((x) => x.id)).toEqual([featured.body.id, standard.body.id]);
    expect(feed[0].featured).toBe(true);
    await w.ok(viewer, "POST", "blocks", { targetId: host });
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed?events=1"))).toEqual([standard.body.id]);
    await w.ok(viewer, "PATCH", "profile", { countryCode: "GH" });
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed?events=1"))).toEqual([]);
  });

  it("finds a Senegal trip by place, and a weekend ask leaves the board when the weekend ends", async () => {
    const host = await w.member(1);
    const viewer = await w.member(2);
    const trip = await w.ok(host, "POST", "events", { category: "req_event_travel", title: "Looking for travel buddies to Senegal", description: "Holiday", eventPlace: "Senegal", eventWhen: "weekend" });
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed?events=1&place=senegal"))).toEqual([trip.id]);
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed?events=1&place=lekki"))).toEqual([]);
    expect((await w.api(host, "POST", "events", { category: "req_event_party", title: "Old party", description: "x", eventPlace: "Ikeja", eventWhen: "date", eventOn: "2020-01-01" })).status).toBe(400);
    w.advance(5 * DAY);
    expect(feedIds(await w.ok(viewer, "GET", "requests/feed?events=1"))).toEqual([]);
  });
});

describe("Introductions require double consent", () => {
  async function trio() {
    const ref = await w.member(1); const a = await w.member(2); const b = await w.member(3);
    await w.store.ensureMatch(ref, a, "love", "love_like", null);
    await w.store.ensureMatch(ref, b, "love", "love_like", null);
    return { ref, a, b };
  }
  const intro = (ref: string, a: string, b: string, extra: Record<string, unknown> = {}) =>
    w.api(ref, "POST", "introductions", { participantA: a, participantB: b, context: "love", note: "I think you two would get along", ...extra });

  it("creates NO match and NO chat until both accept; the introducer is never in the chat", async () => {
    const { ref, a, b } = await trio();
    const created = await intro(ref, a, b);
    expect(created.status).toBe(200);
    const id = created.body.id as string;
    const matchesBefore = w.store.all("matches").length;
    await w.ok(a, "POST", `introductions/${id}/respond`, { accept: true });
    expect(w.store.all("matches")).toHaveLength(matchesBefore);
    expect(w.store.all("introductions")[0].status).toBe("pending");
    const done = await w.ok(b, "POST", `introductions/${id}/respond`, { accept: true });
    expect(done.status).toBe("connected");
    const m = w.store.all("matches").find((x) => x.originType === "introduction_accepted")!;
    expect([m.userA, m.userB].sort()).toEqual([a, b].sort());
    expect([m.userA, m.userB]).not.toContain(ref);
    // the introducer cannot open the new chat
    expect((await w.api(ref, "GET", `matches/${m.id}/chat`)).status).toBe(404);
  });

  it("one decline ends it, tells the introducer generically, and nothing is shared", async () => {
    const { ref, a, b } = await trio();
    const id = (await intro(ref, a, b)).body.id as string;
    await w.ok(a, "POST", `introductions/${id}/respond`, { accept: false });
    expect(w.store.all("introductions")[0].status).toBe("declined");
    expect(w.store.all("matches").filter((m) => m.originType === "introduction_accepted")).toHaveLength(0);
    expect((await w.api(b, "POST", `introductions/${id}/respond`, { accept: true })).body.status).toBe("declined");
    const note = w.noticesFor(ref).find((n) => n.title === "Introduction not taken forward")!;
    expect(note.body).not.toMatch(/declin|refus|reject/i);
  });

  it("respects consent controls: introducer must know both, no blocked/opted-out/ineligible pairs, no duplicates, cooldown", async () => {
    const { ref, a, b } = await trio();
    const stranger = await w.member(5);
    expect((await intro(ref, a, stranger)).body.code).toBe("not_connected");
    expect((await intro(ref, a, ref)).status).toBe(400);
    const first = await intro(ref, a, b);
    expect(first.status).toBe(200);
    expect((await intro(ref, b, a)).body.code).toBe("cooldown"); // reversed duplicate while pending
    await w.ok(a, "POST", `introductions/${first.body.id}/respond`, { accept: false });
    expect((await intro(ref, a, b)).body.code).toBe("cooldown"); // 30-day cooldown after a decline
    w.advance(31 * DAY);
    expect((await intro(ref, a, b)).status).toBe(200);
  });

  it("refuses when either participant opted out or they are blocked, without saying why", async () => {
    const { ref, a, b } = await trio();
    await w.ok(a, "PATCH", "profile", { allowIntroductions: false });
    const r = await intro(ref, a, b);
    expect(r.status).toBe(422);
    expect(r.body.code).toBe("not_eligible");
    await w.ok(a, "PATCH", "profile", { allowIntroductions: true });
    await w.ok(a, "POST", "blocks", { targetId: b });
    expect((await intro(ref, a, b)).body).toEqual(r.body);
  });

  it("expires after 14 days and a non-participant cannot respond", async () => {
    const { ref, a, b } = await trio();
    const id = (await intro(ref, a, b)).body.id as string;
    expect((await w.api(ref, "POST", `introductions/${id}/respond`, { accept: true })).status).toBeGreaterThanOrEqual(400);
    w.advance(15 * DAY);
    expect((await w.ok(a, "POST", `introductions/${id}/respond`, { accept: true })).status).toBe("expired");
    expect(w.store.all("matches").filter((m) => m.originType === "introduction_accepted")).toHaveLength(0);
  });

  it("the other participant sees a card of the OTHER person only after being introduced, never the introducer's chat history", async () => {
    const { ref, a, b } = await trio();
    await intro(ref, a, b);
    const list = await w.ok(a, "GET", "introductions");
    expect(JSON.stringify(list)).toContain("Member 3");
    expect(JSON.stringify(list)).not.toMatch(/whatsapp|originals\//i);
    void uid;
  });
});
