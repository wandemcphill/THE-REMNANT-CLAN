import { describe, expect, it } from "vitest";
import {
  GIVEAWAY_DENIAL,
  GIVEAWAY_DRAW_RPC,
  GIVEAWAY_ENTER_RPC,
  PAID_RAFFLE_RPCS,
  assertGiveawayDrawResult,
  assertGiveawayEnterResult,
  assertRechargePinAssigned,
  giveawayJourneyRpcInventory,
  matchesGiveawayDenial,
} from "./journeys";
import { giveawayDrawMessage, giveawayEnterMessage } from "./result";
import { PRODUCT_ROUTES, productSurfaceSeparation } from "./product-separation";

/**
 * FP-GIVEAWAY unit contracts for recharge PIN / lucky-draw journeys.
 * RPC happy+denial paths live in scripts/db/giveaway-journeys.test.mjs.
 */
describe("FP-GIVEAWAY enter / draw result contracts", () => {
  it("accepts a first enter and marks replay as already entered", () => {
    expect(assertGiveawayEnterResult({ entered: true, replayed: false }, { entered: true, replayed: false }).ok).toBe(
      true
    );
    expect(assertGiveawayEnterResult({ entered: true, replayed: true }, { entered: true, replayed: true }).ok).toBe(
      true
    );
    expect(assertGiveawayEnterResult({ entered: true, replayed: false }, { entered: true, replayed: true }).ok).toBe(
      false
    );
    expect(giveawayEnterMessage({ replayed: false })).toMatch(/\+10/);
    expect(giveawayEnterMessage({ replayed: true })).not.toMatch(/\+10/);
  });

  it("accepts a first draw and a completed-draw replay without new winners", () => {
    expect(
      assertGiveawayDrawResult(
        { winners_selected: 1, replayed: false },
        { winners_selected: 1, replayed: false }
      ).ok
    ).toBe(true);
    expect(
      assertGiveawayDrawResult(
        { winners_selected: 1, replayed: true },
        { winners_selected: 1, replayed: true }
      ).ok
    ).toBe(true);
    expect(giveawayDrawMessage({ winners_selected: 1, replayed: true })).toMatch(/already finished/i);
  });

  it("requires winner, reveal timestamp, and secret for an assigned recharge PIN", () => {
    expect(
      assertRechargePinAssigned({
        winner_user_id: "u1",
        revealed_at: "2026-12-11T12:00:00Z",
        secret_pin: "123456789012",
      }).ok
    ).toBe(true);
    expect(
      assertRechargePinAssigned({
        winner_user_id: null,
        revealed_at: null,
        secret_pin: "123456789012",
      }).ok
    ).toBe(false);
    expect(
      assertRechargePinAssigned({
        winner_user_id: "u1",
        revealed_at: "2026-12-11T12:00:00Z",
        secret_pin: "",
      }).ok
    ).toBe(false);
  });
});

describe("FP-GIVEAWAY denial message contracts", () => {
  it("matches known enter / draw denial phrases from the RPCs", () => {
    expect(
      matchesGiveawayDenial("Sign in required to enter giveaway", "unsigned")
    ).toBe(true);
    expect(
      matchesGiveawayDenial("This giveaway is no longer active", "inactive")
    ).toBe(true);
    expect(
      matchesGiveawayDenial(
        "This giveaway is exclusively for Mumcy Imisi Subscribers",
        "subscribersOnly"
      )
    ).toBe(true);
    expect(
      matchesGiveawayDenial(
        "Not enough Raffle Tickets — complete Missions to earn more",
        "insufficientTickets"
      )
    ).toBe(true);
    expect(
      matchesGiveawayDenial(
        "Only Mumcy Imisi or Chief Moderators can run the official draw",
        "drawForbidden"
      )
    ).toBe(true);
    expect(matchesGiveawayDenial("unrelated", "inactive")).toBe(false);
    expect(Object.keys(GIVEAWAY_DENIAL).length).toBeGreaterThanOrEqual(5);
  });
});

describe("FP-GIVEAWAY stays separate from paid raffle", () => {
  it("inventories only giveaway enter/draw RPCs — never paid raffle settle paths", () => {
    const inventory = giveawayJourneyRpcInventory();
    expect(inventory.enter).toBe(GIVEAWAY_ENTER_RPC);
    expect(inventory.draw).toBe(GIVEAWAY_DRAW_RPC);
    expect(inventory.enter).not.toMatch(/trc_raffle/);
    expect(inventory.draw).not.toMatch(/trc_raffle/);
    for (const rpc of PAID_RAFFLE_RPCS) {
      expect(inventory.forbiddenPaidRaffle).toContain(rpc);
    }
    const surfaces = productSurfaceSeparation();
    expect(surfaces.giveaways.route).toBe(PRODUCT_ROUTES.giveaways);
    expect(surfaces.giveaways.winnerAuthority).toMatch(/draw_giveaway_winners/);
    expect(surfaces.giveaways.winnerAuthority).not.toMatch(/trc_raffle/);
    expect(surfaces.raffle.route).toBe(PRODUCT_ROUTES.raffle);
  });
});
