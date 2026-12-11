import { describe, expect, it } from "vitest";
import {
  filterMemberRaffleDraws,
  hasCompleteRaffleSchedule,
  isMemberRaffleListCandidate,
} from "./raffle-listing";

const now = new Date("2026-12-11T12:00:00+01:00");

function draw(
  partial: Partial<{
    id: string;
    status: string;
    draw_at: string | null;
    sales_close_at: string | null;
  }> = {}
) {
  return {
    id: partial.id ?? "d1",
    status: partial.status ?? "scheduled",
    draw_at: partial.draw_at === undefined ? "2026-12-11T19:00:00.000Z" : partial.draw_at,
    sales_close_at:
      partial.sales_close_at === undefined
        ? "2026-12-11T18:00:00.000Z"
        : partial.sales_close_at,
  };
}

describe("hasCompleteRaffleSchedule", () => {
  it("rejects the 20261205 orphan seed shape", () => {
    expect(
      hasCompleteRaffleSchedule({ draw_at: null, sales_close_at: null })
    ).toBe(false);
  });

  it("requires both timestamps", () => {
    expect(
      hasCompleteRaffleSchedule({
        draw_at: "2026-12-11T19:00:00.000Z",
        sales_close_at: null,
      })
    ).toBe(false);
  });
});

describe("isMemberRaffleListCandidate", () => {
  it("hides incomplete orphans", () => {
    expect(
      isMemberRaffleListCandidate(
        draw({ draw_at: null, sales_close_at: null, status: "scheduled" }),
        { now }
      )
    ).toBe(false);
  });

  it("shows open and scheduled draws inside the horizon", () => {
    expect(isMemberRaffleListCandidate(draw({ status: "open" }), { now })).toBe(
      true
    );
    expect(
      isMemberRaffleListCandidate(draw({ status: "scheduled" }), { now })
    ).toBe(true);
  });

  it("hides settled history without tickets", () => {
    expect(
      isMemberRaffleListCandidate(draw({ status: "settled" }), { now })
    ).toBe(false);
  });

  it("keeps settled draws the member entered", () => {
    expect(
      isMemberRaffleListCandidate(draw({ id: "mine", status: "settled" }), {
        now,
        heldTicketDrawIds: new Set(["mine"]),
      })
    ).toBe(true);
  });

  it("hides draws far outside the horizon", () => {
    expect(
      isMemberRaffleListCandidate(
        draw({
          status: "scheduled",
          draw_at: "2025-01-01T19:00:00.000Z",
          sales_close_at: "2025-01-01T18:00:00.000Z",
        }),
        { now, horizonDays: 14 }
      )
    ).toBe(false);
  });

  it("hides cancelled refunds unless held", () => {
    expect(
      isMemberRaffleListCandidate(draw({ status: "cancelled_refunded" }), {
        now,
      })
    ).toBe(false);
  });
});

describe("filterMemberRaffleDraws", () => {
  it("drops orphans and keeps actionable rows", () => {
    const rows = [
      draw({ id: "orphan", draw_at: null, sales_close_at: null }),
      draw({ id: "live", status: "open" }),
      draw({ id: "old", status: "settled" }),
    ];
    expect(filterMemberRaffleDraws(rows, { now }).map((d) => d.id)).toEqual([
      "live",
    ]);
  });
});
