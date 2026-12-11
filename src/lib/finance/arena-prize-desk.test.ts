import { describe, expect, it } from "vitest";
import {
  buildArenaPrizePostPayload,
  canPostArenaPrizePayout,
} from "@/lib/finance/arena-prize-desk";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  renderTemplate,
  templateForEvent,
} from "@/lib/communications/templates";

describe("arena prize desk helpers (D1)", () => {
  it("allows post only for funded statuses with a winner and positive amount", () => {
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "prize_funded",
        winnerUserId: "u1",
        requiredPrizeTrc: 10,
      })
    ).toEqual({ ok: true });
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "projected",
        winnerUserId: "u1",
        requiredPrizeTrc: 10,
      }).ok
    ).toBe(false);
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "prize_funded",
        winnerUserId: null,
        requiredPrizeTrc: 10,
      }).ok
    ).toBe(false);
  });

  it("builds RPC payload with event_id fallback to match id", () => {
    expect(
      buildArenaPrizePostPayload({
        arenaMatchId: "m-1",
        eventId: null,
        winnerUserId: "u-1",
        requiredPrizeTrc: 25,
      })
    ).toEqual({
      arena_match_id: "m-1",
      event_id: "m-1",
      payouts: [{ user_id: "u-1", amount_trc: 25 }],
    });
  });
});

describe("arena win templates (N2)", () => {
  it("maps arena_winner event to trc_arena_winner and renders payout copy", () => {
    expect(templateForEvent("arena_winner")).toBe("trc_arena_winner");
    expect(
      renderTemplate("trc_arena_winner", {
        title: "Arena prize",
        payout: "12.5",
        url: "/wallet",
      })
    ).toContain("12.5");
  });

  it("migration always notifies via trc_notify with arena-inapp key", () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20261291_trc_arena_prize_desk_and_win_notify.sql"
      ),
      "utf8"
    );
    expect(sql).toMatch(/arena_result/);
    expect(sql).toMatch(/arena_winner/);
    expect(sql).toMatch(/trc_arena_notify_prize_payouts/);
    expect(sql).toMatch(/arena-inapp:arena_winner:/);
  });
});
