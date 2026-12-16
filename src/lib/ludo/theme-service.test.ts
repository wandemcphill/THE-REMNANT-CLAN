import { describe, expect, it } from "vitest";
import { LUDO_BURN_ACCOUNT, LUDO_FEE_ACCOUNT } from "./ledger";
import { setup } from "./test-kit";
import { rentalPriceFor } from "./theme-service";

const REQ = (n: number) => `req-${n.toString().padStart(8, "0")}`;
const DAY = 86_400_000;

describe("theme catalogue", () => {
  it("gives every player the free starters and shows paid themes as locked", async () => {
    const ctx = setup({ paid: true });
    const cat = await ctx.themes.catalogue(ctx.users[0].id);
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;
    const byId = new Map(cat.items.map((i) => [i.id, i]));
    for (const id of ["classic", "wooden", "african_heritage"]) {
      expect(byId.get(id)).toMatchObject({ owned: true, ownership: "starter" });
    }
    for (const id of ["marble", "royal_gold", "neon", "luxury", "seasonal"]) {
      expect(byId.get(id)).toMatchObject({ owned: false, ownership: null });
    }
    expect(byId.get("marble")!.rentalOptions.map((r) => r.days)).toEqual([7, 30]);
    expect(cat.equipped.board).toBe("classic");
    expect(cat.purchasesEnabled).toBe(true);
  });

  it("themes are per-user cosmetics: equipping needs ownership and never touches another user", async () => {
    const ctx = setup({ paid: true });
    const [a, b] = ctx.users;
    expect(await ctx.themes.equip(a.id, "marble")).toMatchObject({ ok: false, code: "NOT_OWNED" });
    expect((await ctx.themes.equip(a.id, "wooden")).ok).toBe(true);
    expect((await ctx.themes.resolveEquipped(a.id)).board).toBe("wooden");
    expect((await ctx.themes.resolveEquipped(b.id)).board).toBe("classic");
    expect(await ctx.themes.equip(a.id, "no_such_theme")).toMatchObject({ ok: false, code: "THEME_NOT_FOUND" });
    expect(await ctx.themes.equip(a.id, "Bad Id!")).toMatchObject({ ok: false, code: "BAD_THEME" });
  });
});

describe("theme purchases", () => {
  it("is unavailable while paid features are off and moves no coin", async () => {
    const ctx = setup();
    const res = await ctx.themes.purchase(ctx.users[0].id, { themeId: "marble", mode: "permanent", requestId: REQ(1) });
    expect(res).toMatchObject({ ok: false, code: "REAL_VALUE_DISABLED" });
    expect(ctx.coin.calls).toBe(0);
  });

  it("buys permanently, once per request id, at the server-side price, and splits revenue/treasury/burn", async () => {
    const ctx = setup({ paid: true });
    await ctx.store.updateSettings({ revenueBps: 8000, treasuryBps: 1000, burnBps: 1000 }, ctx.users[0].id);
    const u = ctx.users[1];
    const input = { themeId: "marble", mode: "permanent" as const, requestId: REQ(2) };
    const [a, b] = await Promise.all([ctx.themes.purchase(u.id, input), ctx.themes.purchase(u.id, input)]);
    expect(a.ok && b.ok).toBe(true);
    expect(ctx.coin.walletBal(u.id)).toBe(940); // 60 TRC, charged once
    expect(ctx.coin.bal(LUDO_FEE_ACCOUNT)).toBeCloseTo(48, 6);
    expect(ctx.coin.bal(LUDO_BURN_ACCOUNT)).toBeCloseTo(6, 6);
    expect((await ctx.themes.equip(u.id, "marble")).ok).toBe(true);
    // Buying it again with a new request id is refused rather than charged.
    expect(await ctx.themes.purchase(u.id, { ...input, requestId: REQ(3) })).toMatchObject({ ok: false, code: "ALREADY_OWNED" });
    expect(ctx.coin.walletBal(u.id)).toBe(940);
    // Other users are unaffected.
    expect((await ctx.themes.owns(ctx.users[2].id, (await ctx.store.getTheme("marble"))!))).toBe(false);
  });

  it("rents for an offered duration, prices it from the catalogue, and extends rather than stacks", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    expect(rentalPriceFor({ rentalPriceTrc: 12 }, 7)).toBe(12);
    expect(rentalPriceFor({ rentalPriceTrc: 12 }, 30)).toBeCloseTo(51.43, 2);
    expect(await ctx.themes.purchase(u.id, { themeId: "marble", mode: "rental", rentalDays: 5, requestId: REQ(4) })).toMatchObject({ ok: false, code: "BAD_RENTAL_DAYS" });
    const first = await ctx.themes.purchase(u.id, { themeId: "marble", mode: "rental", rentalDays: 7, requestId: REQ(5) });
    expect(first.ok && first.ownership.expiresAtMs).toBe(ctx.clock.t + 7 * DAY);
    expect(ctx.coin.walletBal(u.id)).toBe(988);
    const second = await ctx.themes.purchase(u.id, { themeId: "marble", mode: "rental", rentalDays: 7, requestId: REQ(6) });
    expect(second.ok && second.ownership.expiresAtMs).toBe(ctx.clock.t + 14 * DAY);
  });

  it("an expired rental falls back to the starter theme and can no longer be equipped", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    await ctx.themes.purchase(u.id, { themeId: "neon", mode: "rental", rentalDays: 7, requestId: REQ(7) });
    await ctx.themes.equip(u.id, "neon");
    expect((await ctx.themes.resolveEquipped(u.id)).board).toBe("neon");
    ctx.clock.t += 8 * DAY;
    expect((await ctx.themes.resolveEquipped(u.id)).board).toBe("classic");
    expect(await ctx.themes.equip(u.id, "neon")).toMatchObject({ ok: false, code: "NOT_OWNED" });
    const cat = await ctx.themes.catalogue(u.id);
    expect(cat.ok && cat.items.find((i) => i.id === "neon")?.owned).toBe(false);
  });

  it("upgrading a rental to permanent keeps the theme forever", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    await ctx.themes.purchase(u.id, { themeId: "luxury", mode: "rental", rentalDays: 7, requestId: REQ(8) });
    const bought = await ctx.themes.purchase(u.id, { themeId: "luxury", mode: "permanent", requestId: REQ(9) });
    expect(bought.ok && bought.ownership.expiresAtMs).toBeNull();
    ctx.clock.t += 400 * DAY;
    expect((await ctx.themes.resolveEquipped(u.id)).board).toBe("classic"); // not equipped, still the default
    expect((await ctx.themes.equip(u.id, "luxury")).ok).toBe(true);
  });

  it("refuses free starters, unknown themes, reused request ids and an empty wallet", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    expect(await ctx.themes.purchase(u.id, { themeId: "classic", mode: "permanent", requestId: REQ(10) })).toMatchObject({ ok: false, code: "FREE_THEME" });
    expect(await ctx.themes.purchase(u.id, { themeId: "ghost", mode: "permanent", requestId: REQ(11) })).toMatchObject({ ok: false, code: "THEME_NOT_FOUND" });
    expect(await ctx.themes.purchase(u.id, { themeId: "marble", mode: "permanent", requestId: "short" })).toMatchObject({ ok: false, code: "BAD_REQUEST_ID" });
    await ctx.themes.purchase(u.id, { themeId: "marble", mode: "permanent", requestId: REQ(12) });
    expect(await ctx.themes.purchase(u.id, { themeId: "neon", mode: "permanent", requestId: REQ(12) })).toMatchObject({ ok: false, code: "REQUEST_ID_REUSED" });
    ctx.coin.fund(u.id, 3);
    expect(await ctx.themes.purchase(u.id, { themeId: "royal_gold", mode: "permanent", requestId: REQ(13) })).toMatchObject({
      ok: false,
      code: "INSUFFICIENT_FUNDS_OR_REJECTED",
      status: 402,
    });
    expect(ctx.coin.walletBal(u.id)).toBe(3);
    expect(await ctx.themes.owns(u.id, (await ctx.store.getTheme("royal_gold"))!)).toBe(false);
  });

  it("honours suspensions and the admin catalogue switches", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    await ctx.store.setSuspension({ userId: u.id, reason: "x", suspendedBy: null, suspendedAtMs: ctx.clock.t, untilAtMs: null });
    expect(await ctx.themes.purchase(u.id, { themeId: "marble", mode: "permanent", requestId: REQ(14) })).toMatchObject({ ok: false, code: "SUSPENDED" });
    const theme = (await ctx.store.getTheme("neon"))!;
    await ctx.themes.upsertTheme({ ...theme, isActive: false });
    expect(await ctx.themes.purchase(ctx.users[2].id, { themeId: "neon", mode: "permanent", requestId: REQ(15) })).toMatchObject({ ok: false, code: "THEME_NOT_FOUND" });
  });

  it("re-drives a purchase that was debited but not yet granted", async () => {
    const ctx = setup({ paid: true });
    const u = ctx.users[1];
    // Simulate a crash after the wallet debit but before ownership was granted.
    await ctx.store.insertPurchaseIfAbsent({
      id: "11111111-aaaa-4aaa-8aaa-111111111111",
      userId: u.id,
      themeId: "marble",
      mode: "permanent",
      rentalDays: null,
      priceTrc: 60,
      idempotencyKey: `ludo:theme:${u.id}:${REQ(16)}`,
      status: "pending",
      txnId: null,
      allocation: null,
      createdAtMs: ctx.clock.t - 120_000,
    });
    const out = await ctx.themes.sweep();
    expect(out.reconciled).toBe(1);
    expect(ctx.coin.walletBal(u.id)).toBe(940);
    expect(await ctx.themes.owns(u.id, (await ctx.store.getTheme("marble"))!)).toBe(true);
    // Running the sweeper again changes nothing.
    await ctx.themes.sweep();
    expect(ctx.coin.walletBal(u.id)).toBe(940);
  });

  it("validates admin catalogue changes", async () => {
    const ctx = setup({ paid: true });
    const base = (await ctx.store.getTheme("marble"))!;
    expect(await ctx.themes.upsertTheme({ ...base, priceTrc: -1 })).toMatchObject({ ok: false, code: "BAD_PRICE" });
    expect(await ctx.themes.upsertTheme({ ...base, isFreeStarter: true, priceTrc: 10 })).toMatchObject({ ok: false, code: "BAD_PRICE" });
    expect(await ctx.themes.upsertTheme({ ...base, id: "Bad Id" })).toMatchObject({ ok: false, code: "BAD_THEME_ID" });
    expect(await ctx.themes.upsertTheme({ ...base, kind: "weapon" as never })).toMatchObject({ ok: false, code: "BAD_KIND" });
    expect((await ctx.themes.upsertTheme({ ...base, priceTrc: 70 })).ok).toBe(true);
  });
});
