import { describe, expect, it } from "vitest";
import {
  buildArenaPrizePostPayload,
  canPostArenaPrizePayout,
  canUnwindArenaPrizeReserve,
} from "@/lib/finance/arena-prize-desk";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  renderTemplate,
  templateForEvent,
} from "@/lib/communications/templates";

describe("arena prize desk helpers (D1)", () => {
  it("allows post only for funded statuses with a winner, positive amount, and completed match", () => {
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "prize_funded",
        matchStatus: "completed",
        winnerUserId: "u1",
        requiredPrizeTrc: 10,
      })
    ).toEqual({ ok: true });
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "prize_funded",
        matchStatus: "live",
        winnerUserId: "u1",
        requiredPrizeTrc: 10,
      }).ok
    ).toBe(false);
    expect(
      canPostArenaPrizePayout({
        fundingStatus: "prize_funded",
        matchStatus: "cancelled",
        winnerUserId: "u1",
        requiredPrizeTrc: 10,
      }).ok
    ).toBe(false);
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

  it("allows reserve unwind only for cancelled matches or completed matches with no winner", () => {
    expect(
      canUnwindArenaPrizeReserve({
        fundingStatus: "prize_funded",
        matchStatus: "cancelled",
        winnerUserId: null,
      })
    ).toEqual({ ok: true });
    expect(
      canUnwindArenaPrizeReserve({
        fundingStatus: "reserved",
        matchStatus: "completed",
        winnerUserId: null,
      })
    ).toEqual({ ok: true });
    expect(
      canUnwindArenaPrizeReserve({
        fundingStatus: "prize_funded",
        matchStatus: "live",
        winnerUserId: null,
      }).ok
    ).toBe(false);
    expect(
      canUnwindArenaPrizeReserve({
        fundingStatus: "prize_funded",
        matchStatus: "completed",
        winnerUserId: "u1",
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

describe("arena win templates (N2) and 20261292 leftovers migration", () => {
  it("maps arena_winner, platform_live, and sponsor_offer templates cleanly", () => {
    expect(templateForEvent("arena_winner")).toBe("trc_arena_winner");
    expect(templateForEvent("platform_live")).toBe("trc_host_live");
    expect(templateForEvent("sponsor_offer")).toBe("trc_sponsor_offer");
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

  it("20261292 migration hardens queue, sponsor campaigns, comms outbox safety, and prize completion gate", () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        "supabase/migrations/20261292_trc_queue_sponsor_comms_arena_leftovers.sql"
      ),
      "utf8"
    );
    expect(sql).toMatch(/trc_arena_prune_stale_queue_tickets/);
    expect(sql).toMatch(/trc_arena_restore_queue_group\s*\(\s*p_members jsonb,\s*p_match_id uuid default null\s*\)/i);
    expect(sql).toMatch(/trc_ad_revenue_settlement_reconcile/);
    expect(sql).toMatch(/trc_sponsor_public_gift_beneficiary/);
    expect(sql).toMatch(/grant execute on function public\.track_ad_interaction\(uuid, text\) to service_role/i);
    expect(sql).toMatch(/trc_comm_admin_list_outbox/);
    expect(sql).toMatch(/trc_comm_requeue_message/);
    expect(sql).toMatch(/trc_comm_scheduler_status/);
    expect(sql).toMatch(/platform_live/);
    // Outbox inspector must never select or return raw destination PII.
    const outboxFn = sql.slice(
      sql.indexOf("function public.trc_comm_admin_list_outbox"),
      sql.indexOf("function public.trc_comm_requeue_message")
    );
    expect(outboxFn).not.toMatch(/\bo\.destination\b/);
    expect(outboxFn).not.toMatch(/'destination'/);
  });
});
