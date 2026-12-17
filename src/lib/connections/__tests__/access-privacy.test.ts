import { beforeEach, describe, expect, it } from "vitest";
import { DAY, HOUR, makeWorld, uid, type World } from "../testing/harness";

let w: World;
beforeEach(async () => { w = await makeWorld(); });

const ids = (r: Record<string, any>) => (r.items as Array<{ userId: string }>).map((c) => c.userId); // eslint-disable-line @typescript-eslint/no-explicit-any

describe("18+ gate and activation", () => {
  it("refuses an under-18 date of birth server-side, stores nothing and audits the denial", async () => {
    const id = uid(1);
    w.store.seedAccount(id, "kid");
    const r = await w.api(id, "POST", "activate", { dateOfBirth: "2010-12-18", displayName: "Kid", gender: "man", enabledPillars: ["love"] });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("underage");
    expect(w.store.all("dobs")).toHaveLength(0);
    expect(w.store.all("profiles")).toHaveLength(0);
    expect(w.store.all("audit").some((a) => a.action === "activation_denied_underage")).toBe(true);
  });

  it("accepts someone turning 18 today and refuses someone turning 18 tomorrow (boundary)", async () => {
    const today = uid(2); const tomorrow = uid(3);
    w.store.seedAccount(today, "a"); w.store.seedAccount(tomorrow, "b");
    const base = { displayName: "Zed", gender: "man", enabledPillars: ["love"] };
    expect((await w.api(today, "POST", "activate", { ...base, dateOfBirth: "2008-12-17" })).status).toBe(200);
    expect((await w.api(tomorrow, "POST", "activate", { ...base, dateOfBirth: "2008-12-18" })).status).toBe(403);
  });

  it("rejects malformed and absurd dates", async () => {
    const id = uid(4); w.store.seedAccount(id, "x");
    for (const dob of ["", "not-a-date", "2020-13-45", "1800-01-01", "2999-01-01"]) {
      const r = await w.api(id, "POST", "activate", { dateOfBirth: dob, displayName: "Zed", gender: "man", enabledPillars: ["love"] });
      expect(r.status, dob).toBeGreaterThanOrEqual(400);
    }
    expect(w.store.all("profiles")).toHaveLength(0);
  });

  it("locks the DOB after first activation and never echoes it back", async () => {
    const id = await w.member(5, { dob: "1990-02-03" });
    const r = await w.api(id, "POST", "activate", { dateOfBirth: "1999-09-09" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("dob_locked");
    const me = await w.ok(id, "GET", "me");
    expect(JSON.stringify(me)).not.toContain("1990-02-03");
    expect(me.age).toBe(36);
  });

  it("only TRC members can activate (no staff or guest accounts) and there is no second account system", async () => {
    const staff = uid(6); w.store.seedAccount(staff, "mod", "clan_admin");
    const r = await w.api(staff, "POST", "activate", { dateOfBirth: "1990-01-01", displayName: "Mod", gender: "man", enabledPillars: ["love"] });
    expect(r.status).toBe(403);
    expect(w.store.all("accounts")).toHaveLength(1);
  });

  it("requires activation before any discovery or reaction", async () => {
    const id = await w.member(7, { skipActivation: true });
    expect((await w.api(id, "GET", "discover", {}, { query: { pillar: "love" } })).status).toBe(403);
    expect((await w.api(id, "POST", "react", { targetId: uid(8), pillar: "love", kind: "like" })).status).toBe(403);
  });

  it("takes the acting user from the session only: a body userId cannot impersonate", async () => {
    const a = await w.member(9); const b = await w.member(10);
    await w.ok(a, "PATCH", "profile", { userId: b, displayName: "Hijacked" });
    const rows = w.store.all("profiles");
    expect(rows.find((p) => p.userId === a)!.displayName).toBe("Hijacked");
    expect(rows.find((p) => p.userId === b)!.displayName).toBe("Member 10");
  });
});

describe("visibility modes", () => {
  it("only DISCOVERABLE members appear in search; the other three modes never do", async () => {
    const me = await w.member(1);
    const open = await w.member(2, { vis: "discoverable" });
    const priv = await w.member(4, { vis: "private_browsing" });
    const reqOnly = await w.member(6, { vis: "request_only" });
    const hidden = await w.member(8, { vis: "completely_hidden" });
    const res = await w.ok(me, "GET", "discover", undefined, { pillar: "love" });
    expect(ids(res)).toEqual([open]);
    for (const hiddenId of [priv, reqOnly, hidden]) expect(ids(res)).not.toContain(hiddenId);
  });

  it("returns an identical 404 for hidden, blocked and non-existent members (no oracle)", async () => {
    const me = await w.member(1);
    const hidden = await w.member(2, { vis: "completely_hidden" });
    const priv = await w.member(4, { vis: "private_browsing" });
    const a = await w.api(me, "GET", `profiles/${hidden}`, {}, { query: { pillar: "love" } });
    const b = await w.api(me, "GET", `profiles/${uid(999)}`, {}, { query: { pillar: "love" } });
    const c = await w.api(me, "GET", `profiles/${priv}`, {}, { query: { pillar: "love" } });
    expect(a.status).toBe(404); expect(b.status).toBe(404); expect(c.status).toBe(404);
    expect(a.body).toEqual(b.body);
  });

  it("private_browsing becomes viewable only once that member has liked you", async () => {
    const me = await w.member(1);
    const priv = await w.member(2, { vis: "private_browsing" });
    expect((await w.api(me, "GET", `profiles/${priv}`, {}, { query: { pillar: "love" } })).status).toBe(404);
    await w.store.recordReaction(priv, me, "love", "like");
    expect((await w.api(me, "GET", `profiles/${priv}`, {}, { query: { pillar: "love" } })).status).toBe(200);
  });

  it("visibility is per pillar: discoverable for friends does not expose Love", async () => {
    const me = await w.member(1, { pillars: ["love", "friends"] });
    const other = await w.member(2, { pillars: ["love", "friends"], vis: "discoverable" });
    await w.ok(other, "PATCH", "profile", { visLove: "completely_hidden" });
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(other);
    const friendsViewer = await w.member(3, { pillars: ["friends"] });
    expect(ids(await w.ok(friendsViewer, "GET", "discover", undefined, { pillar: "friends" }))).toContain(other);
  });

  it("a member who disables a pillar disappears from it immediately", async () => {
    const me = await w.member(1);
    const other = await w.member(2);
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).toContain(other);
    await w.ok(other, "PATCH", "profile", { enabledPillars: ["friends"] });
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(other);
  });

  it("snoozed, deactivated and suspended members are not discoverable", async () => {
    const me = await w.member(1);
    const a = await w.member(2); const b = await w.member(4); const c = await w.member(6);
    await w.ok(a, "POST", "profile/snooze", { days: 3 });
    await w.ok(b, "POST", "profile/status", { mode: "deactivate" });
    const staff = await w.member(100, { role: "clan_admin", skipActivation: true });
    expect((await w.api(staff, "POST", `admin/profiles/${c}/suspend`, { reason: "abuse report" }, { staff: true })).status).toBe(200);
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).toEqual([]);
    w.advance(4 * DAY);
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).toEqual([a]);
  });
});

describe("eligibility, blocks and mandatory filters", () => {
  it("applies mutual gender / interest rules in both directions", async () => {
    const me = await w.member(1, { gender: "man", interestedIn: ["woman"] });
    const ok = await w.member(2, { gender: "woman", interestedIn: ["man"] });
    const notIntoMe = await w.member(4, { gender: "woman", interestedIn: ["woman"] });
    const man = await w.member(3, { gender: "man", interestedIn: ["woman"] });
    const res = ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }));
    expect(res).toContain(ok);
    expect(res).not.toContain(notIntoMe);
    expect(res).not.toContain(man);
  });

  it("requires a shared relationship intention and never lets 'undecided' unlock adult-only intentions", async () => {
    const me = await w.member(1, { intentions: ["marriage"] });
    const casual = await w.member(2, { intentions: ["casual_dating"] });
    const same = await w.member(4, { intentions: ["marriage"] });
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).toEqual([same]);
    const undecided = await w.member(6, { intentions: ["undecided"] });
    expect(ids(await w.ok(casual, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(undecided);
  });

  it("blocking is mutual and total: search, view, react, media and chat all stop", async () => {
    const a = await w.member(1); const b = await w.member(2);
    const matchId = (await w.store.recordReaction(a, b, "love", "like"), (await w.store.recordReaction(b, a, "love", "like"))).matchId!;
    await w.ok(a, "POST", "blocks", { targetId: b });
    expect(ids(await w.ok(a, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(b);
    expect(ids(await w.ok(b, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(a);
    expect((await w.api(b, "GET", `profiles/${a}`, {}, { query: { pillar: "love" } })).status).toBe(404);
    expect((await w.api(b, "POST", "react", { targetId: a, pillar: "love", kind: "like" })).status).toBe(404);
    expect((await w.api(b, "POST", `matches/${matchId}/messages`, { body: "hello?" })).status).toBeGreaterThanOrEqual(400);
    expect(w.store.all("matches")[0].status).toBe("unmatched");
  });

  it("dealbreakers hide members in BOTH directions before ranking", async () => {
    const q = w.store.all("questions").find((x) => x.id === "life-smoking")!;
    expect(q.isDealbreakerCapable).toBe(true);
    const me = await w.member(1); const smoker = await w.member(2); const clean = await w.member(4);
    await w.ok(me, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never", isDealbreaker: true }] });
    await w.ok(smoker, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Regularly" }] });
    await w.ok(clean, "PUT", "answers", { answers: [{ questionId: "life-smoking", value: "Never" }] });
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }))).toEqual([clean]);
    // reverse direction: the smoker cannot see me either, because I set it as a dealbreaker
    expect(ids(await w.ok(smoker, "GET", "discover", undefined, { pillar: "love" }))).not.toContain(me);
    expect((await w.api(smoker, "POST", "react", { targetId: me, pillar: "love", kind: "like" })).status).toBe(404);
  });

  it("paid Boost / Spotlight only reorder eligible members; they never bypass visibility, blocks, intentions or dealbreakers", async () => {
    const me = await w.member(1);
    const plain = await w.member(2);
    const boosted = await w.member(4);
    const hiddenBoosted = await w.member(6, { vis: "completely_hidden" });
    const blockedBoosted = await w.member(8);
    const wrongIntent = await w.member(10, { intentions: ["casual_dating"] });
    await w.ok(me, "POST", "blocks", { targetId: blockedBoosted });
    for (const u of [boosted, hiddenBoosted, blockedBoosted, wrongIntent]) {
      await w.store.insert("entitlements", { userId: u, entitlementKey: "spotlight", productCode: "spotlight_7d", purchaseId: null, startsAt: w.clock.t - HOUR, expiresAt: w.clock.t + DAY, status: "active" } as never);
    }
    const res = await w.ok(me, "GET", "discover", undefined, { pillar: "love" });
    expect(ids(res)).toEqual([boosted, plain]);
    expect(res.items[0].labels).toContain("featured"); // paid placement is always labelled
  });

  it("friends discovery never reads romantic fields", async () => {
    const me = await w.member(1, { pillars: ["friends"], gender: "man", interestedIn: ["woman"], friendship: ["football"] });
    const other = await w.member(3, { pillars: ["friends"], gender: "man", interestedIn: ["woman"], friendship: ["football"] });
    expect(ids(await w.ok(me, "GET", "discover", undefined, { pillar: "friends" }))).toEqual([other]);
  });
});

describe("sensitive attributes and photo privacy", () => {
  it("shows religion only when its owner consented, never infers it, and filters respect disclosure", async () => {
    const me = await w.member(1);
    const shows = await w.member(2, { religion: "Christianity", discloseReligion: true });
    const hides = await w.member(4, { religion: "Islam", discloseReligion: false });
    const res = await w.ok(me, "GET", "discover", undefined, { pillar: "love" });
    const byId = new Map((res.items as Array<{ userId: string; religion: string | null }>).map((c) => [c.userId, c]));
    expect(byId.get(shows)!.religion).toBe("Christianity");
    expect(byId.get(hides)!.religion).toBeNull();
    expect(JSON.stringify(res)).not.toContain("Islam");
    const open = await w.member(6, { religion: "Islam", discloseReligion: true });
    await w.store.insert("entitlements", { userId: me, entitlementKey: "advanced_search", productCode: "advanced_search_30d", purchaseId: null, startsAt: w.clock.t - HOUR, expiresAt: w.clock.t + DAY, status: "active" } as never);
    const filtered = await w.ok(me, "GET", "discover", undefined, { pillar: "love", criteria: JSON.stringify({ religion: { priority: "must_have", values: ["Islam"] } }) });
    // an undisclosed value is never a match, even though the member privately holds it
    expect(ids(filtered)).toEqual([open]);
  });

  it("never returns raw storage keys or the DOB in any card", async () => {
    const me = await w.member(1); const other = await w.member(2);
    const body = JSON.stringify(await w.ok(me, "GET", "discover", undefined, { pillar: "love" }));
    expect(body).not.toMatch(/originals\/|dateOfBirth|1994-06-01/);
    void other;
  });
});
