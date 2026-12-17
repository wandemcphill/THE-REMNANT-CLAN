import { beforeEach, describe, expect, it } from "vitest";
import { ROUTE_COUNT } from "../api/router";
import { DAY, HOUR, makeWorld, uid, type World } from "../testing/harness";

let w: World;
const staffId = uid(9000);

const PRODUCTS = [
  { code: "premium_30d", name: "Connections Premium", category: "premium", description: "", priceTrc: 300, durationDays: 30, entitlementKey: "premium", limits: {}, maxPerDay: 3, refundPolicy: "no_refund" },
  { code: "boost_24h", name: "Profile Boost", category: "boost", description: "", priceTrc: 60, durationDays: 1, entitlementKey: "boost", limits: {}, maxPerDay: 2, refundPolicy: "full_before_use" },
  { code: "spotlight_7d", name: "Spotlight", category: "spotlight", description: "", priceTrc: 250, durationDays: 7, entitlementKey: "spotlight", limits: {}, maxPerDay: 2, refundPolicy: "full_before_use" },
];

beforeEach(async () => {
  w = await makeWorld();
  for (const p of PRODUCTS) await w.store.insert("products", { ...p, displayPrices: {}, isActive: true, updatedBy: null } as never);
  w.store.seedAccount(staffId, "staff", "clan_admin");
});

const buy = (u: string, code: string, key: string) => w.api(u, "POST", "purchases", { productCode: code, idempotencyKey: key });
const total = () => [...w.store.ledger.balances.values()].reduce((s, v) => s + v, 0);

describe("Monetisation on the existing TRC Coin ledger", () => {
  it("charges exactly once through the ledger, credits platform revenue and grants the entitlement", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    const r = await buy(a, "boost_24h", "key-boost-0001");
    expect(r.status).toBe(200);
    expect(w.store.ledger.balanceOf(a)).toBe(440);
    expect(w.store.ledger.revenue()).toBe(60);
    expect(total()).toBe(500); // conservation: nothing minted, nothing lost
    const ents = (await w.ok(a, "GET", "purchases")).entitlements;
    expect(ents[0]).toMatchObject({ key: "boost", active: true });
  });

  it("is idempotent: a retry with the same key never double-charges", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    await buy(a, "boost_24h", "key-boost-0001");
    const again = await buy(a, "boost_24h", "key-boost-0001");
    expect(again.body.replayed).toBe(true);
    expect(w.store.ledger.balanceOf(a)).toBe(440);
    expect(w.store.all("purchases")).toHaveLength(1);
    expect(w.store.all("entitlements")).toHaveLength(1);
    expect((await buy(a, "spotlight_7d", "key-boost-0001")).body.code).toBe("idempotency_conflict");
    const b = await w.member(2);
    w.store.ledger.setBalance(b, 500);
    expect((await buy(b, "boost_24h", "key-boost-0001")).body.code).toBe("idempotency_conflict"); // keys are not shareable across users
  });

  it("refuses when funds are short, grants nothing and leaves balances untouched", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 10);
    const r = await buy(a, "boost_24h", "key-short-0001");
    expect(r.status).toBe(402);
    expect(r.body.code).toBe("insufficient_funds");
    expect(w.store.ledger.balanceOf(a)).toBe(10);
    expect(w.store.all("entitlements")).toHaveLength(0);
    expect(w.store.all("purchases")[0].status).toBe("failed");
  });

  it("survives an unknown ledger outcome: stays pending, and a retry settles with exactly one charge", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    w.store.ledger.failNext = "socket hang up";
    expect((await buy(a, "boost_24h", "key-flaky-0001")).status).toBe(502);
    expect(w.store.all("purchases")[0].status).toBe("pending");
    expect(w.store.all("entitlements")).toHaveLength(0);
    expect((await buy(a, "boost_24h", "key-flaky-0001")).status).toBe(200);
    expect(w.store.ledger.balanceOf(a)).toBe(440);
    expect(w.store.ledger.txns.size).toBe(1);
  });

  it("stacks repeat purchases end-to-end and the entitlement expires on time", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 1000);
    await buy(a, "spotlight_7d", "key-stack-0001");
    await buy(a, "spotlight_7d", "key-stack-0002");
    const [first, second] = w.store.all("entitlements").sort((x, y) => x.startsAt - y.startsAt);
    expect(second.startsAt).toBe(first.expiresAt);
    expect(second.expiresAt - first.startsAt).toBe(14 * DAY);
    w.advance(8 * DAY);
    const ents = (await w.ok(a, "GET", "purchases")).entitlements as Array<{ active: boolean }>;
    expect(ents.filter((e) => e.active)).toHaveLength(1);
    w.advance(7 * DAY);
    expect(((await w.ok(a, "GET", "purchases")).entitlements as Array<{ active: boolean }>).some((e) => e.active)).toBe(false);
  });

  it("enforces per-product daily limits and the purchases kill-switch", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 5000);
    await buy(a, "boost_24h", "key-limit-0001"); await buy(a, "boost_24h", "key-limit-0002");
    expect((await buy(a, "boost_24h", "key-limit-0003")).body.code).toBe("daily_limit");
    w.flags.purchases = false;
    expect((await buy(a, "spotlight_7d", "key-off-000001")).status).toBe(503);
  });

  it("refunds eligible products inside one hour, returning the exact amount once", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    await buy(a, "boost_24h", "key-refund-001");
    const id = w.store.all("purchases")[0].id;
    expect((await w.ok(a, "POST", `purchases/${id}/refund`)).status).toBe("refunded");
    expect(w.store.ledger.balanceOf(a)).toBe(500);
    expect(w.store.ledger.revenue()).toBe(0);
    await w.ok(a, "POST", `purchases/${id}/refund`); // replay is a no-op
    expect(w.store.ledger.balanceOf(a)).toBe(500);
    expect(w.store.all("entitlements")[0].status).toBe("refunded");
    expect(total()).toBe(500);
  });

  it("will not self-refund non-refundable products, or after the window, or someone else's purchase", async () => {
    const a = await w.member(1); const b = await w.member(2);
    w.store.ledger.setBalance(a, 1000);
    await buy(a, "premium_30d", "key-norefund-01");
    await buy(a, "boost_24h", "key-late-000001");
    const [prem, boost] = w.store.all("purchases");
    expect((await w.api(a, "POST", `purchases/${prem.id}/refund`)).body.code).toBe("not_refundable");
    expect((await w.api(b, "POST", `purchases/${boost.id}/refund`)).status).toBe(404);
    w.advance(2 * HOUR);
    expect((await w.api(a, "POST", `purchases/${boost.id}/refund`)).body.code).toBe("refund_window");
  });

  it("admin refunds need staff, a reason, and leave an audit trail", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 1000);
    await buy(a, "premium_30d", "key-admin-00001");
    const id = w.store.all("purchases")[0].id;
    expect((await w.api(a, "POST", `admin/purchases/${id}/refund`, { reason: "x" })).status).toBe(403);
    expect((await w.api(staffId, "POST", `admin/purchases/${id}/refund`, { reason: "" }, { staff: true })).status).toBe(400);
    expect((await w.api(staffId, "POST", `admin/purchases/${id}/refund`, { reason: "Duplicate charge reported" }, { staff: true })).status).toBe(200);
    expect(w.store.ledger.balanceOf(a)).toBe(1000);
    expect(w.store.all("audit").some((x) => x.action === "purchase_refunded" && x.actorUserId === staffId)).toBe(true);
  });

  it("touches nothing but the two Connections accounts: every posting balances to zero", async () => {
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    await buy(a, "boost_24h", "key-ledger-0001");
    for (const { input } of w.store.ledger.txns.values()) {
      expect(input.postings).toHaveLength(2);
      expect(input.postings.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(0, 9);
      expect(input.postings.map((p) => p.account_code).some((c) => c === `user:${a}:trc_coin` || c === "platform:trc_coin:connections_revenue")).toBe(true);
    }
    await expect(w.store.ledger.post({ reference: "x", idempotency_key: "k", actor_user_id: a, reason: "bad", postings: [{ account_code: "platform:trc_coin:treasury", amount: -1, reason: "x" }, { account_code: `user:${a}:trc_coin`, amount: 1, reason: "x" }] } as never)).rejects.toThrow(/not permitted/);
  });

  it("paid status never bypasses mandatory filters (premium + boost do not reveal a hidden member)", async () => {
    const a = await w.member(1); const hidden = await w.member(2, { vis: "completely_hidden" });
    w.store.ledger.setBalance(hidden, 1000);
    await buy(hidden, "spotlight_7d", "key-hidden-0001");
    const res = await w.ok(a, "GET", "discover", undefined, { pillar: "love" });
    expect(res.items).toHaveLength(0);
  });
});

describe("Router authorisation and admin console", () => {
  it("every admin endpoint refuses non-staff members", async () => {
    const a = await w.member(1);
    const gets = ["overview", "media", "reports", "verification", "products", "purchases", "audit", "questions", "settings"];
    for (const p of gets) expect((await w.api(a, "GET", `admin/${p}`)).status, p).toBe(403);
    expect((await w.api(a, "PATCH", "admin/settings", { enabled: false })).status).toBe(403);
    expect((await w.api(a, "PATCH", "admin/products/boost_24h", { priceTrc: 1 })).status).toBe(403);
    expect((await w.api(a, "POST", `admin/profiles/${uid(2)}/suspend`, { reason: "nope" })).status).toBe(403);
    for (const p of gets) expect((await w.api(staffId, "GET", `admin/${p}`, {}, { staff: true })).status, p).toBe(200);
  });

  it("returns 404 for unknown endpoints and 405 for wrong methods; the route table is non-trivial", async () => {
    const a = await w.member(1);
    expect((await w.api(a, "GET", "nope/nope")).status).toBe(404);
    expect((await w.api(a, "DELETE", "config")).status).toBe(405);
    expect(ROUTE_COUNT).toBeGreaterThan(80);
  });

  it("analytics are aggregate-only: no names, usernames, DOBs or message text", async () => {
    const a = await w.member(1, { name: "Zuriel Okonkwo" }); const b = await w.member(2);
    const m = await w.store.ensureMatch(a, b, "love", "love_like", null);
    await w.ok(a, "POST", `matches/${m}/messages`, { body: "super secret message" });
    const res = await w.api(staffId, "GET", "admin/overview", {}, { staff: true });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/Zuriel|Okonkwo|user1|1994-06-01|super secret/);
    expect(res.body).toMatchObject({ members: { active: 2 }, connections: { activeMatches: 1 } });
  });

  it("suspension removes a member everywhere, ends their matches, is reversible and audited with a reason", async () => {
    const a = await w.member(1); const b = await w.member(2);
    await w.store.ensureMatch(a, b, "love", "love_like", null);
    expect((await w.api(staffId, "POST", `admin/profiles/${b}/suspend`, { reason: "" }, { staff: true })).status).toBe(400);
    expect((await w.api(staffId, "POST", `admin/profiles/${b}/suspend`, { reason: "harassment" }, { staff: true })).status).toBe(200);
    expect(w.store.all("matches")[0].status).toBe("unmatched");
    expect((await w.api(b, "GET", "discover", {}, { query: { pillar: "love" } })).status).toBe(403);
    expect((await w.api(b, "POST", "profile/status", { mode: "reactivate" })).status).toBe(403); // cannot self-reinstate
    await w.api(staffId, "POST", `admin/profiles/${b}/reinstate`, { reason: "appeal upheld" }, { staff: true });
    expect(w.store.all("profiles").find((p) => p.userId === b)!.status).toBe("active");
    expect(w.store.all("audit").filter((x) => x.action.startsWith("profile_")).map((x) => x.action)).toEqual(expect.arrayContaining(["profile_suspend", "profile_reinstate"]));
  });

  it("the audit log is append-only", async () => {
    await w.member(1);
    expect(w.store.all("audit").length).toBeGreaterThan(0);
    await expect(w.store.update("audit", {}, { action: "tampered" } as never)).rejects.toThrow(/append-only/);
    await expect(w.store.remove("audit", {})).rejects.toThrow(/append-only/);
  });

  it("validates Blueprint settings and records the change", async () => {
    const bad = await w.api(staffId, "PATCH", "admin/settings", { defaultThreshold: 500 }, { staff: true });
    expect(bad.status).toBe(400);
    expect((await w.api(staffId, "PATCH", "admin/settings", { bogus: 1 }, { staff: true })).status).toBe(400);
    expect((await w.api(staffId, "PATCH", "admin/settings", { minThreshold: 90, maxThreshold: 50 }, { staff: true })).status).toBe(400);
    const ok = await w.api(staffId, "PATCH", "admin/settings", { defaultThreshold: 80, notifyCooldownHours: 12 }, { staff: true });
    expect(ok.status).toBe(200);
    expect((await w.ok(await w.member(1), "GET", "config")).blueprint.defaultThreshold).toBe(80);
    expect(w.store.all("audit").some((x) => x.action === "settings_updated")).toBe(true);
  });

  it("product pricing edits are validated and audited", async () => {
    expect((await w.api(staffId, "PATCH", "admin/products/boost_24h", { priceTrc: -5 }, { staff: true })).status).toBe(400);
    expect((await w.api(staffId, "PATCH", "admin/products/boost_24h", { priceTrc: 75 }, { staff: true })).status).toBe(200);
    const a = await w.member(1);
    w.store.ledger.setBalance(a, 500);
    await buy(a, "boost_24h", "key-price-00001");
    expect(w.store.ledger.balanceOf(a)).toBe(425);
    expect(w.store.all("audit").some((x) => x.action === "product_updated")).toBe(true);
  });
});
