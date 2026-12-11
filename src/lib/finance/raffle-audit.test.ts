import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  buildRaffleAuditReport,
  commitFromReveal,
  commitMatchesReveal,
  hashTicketSnapshot,
} from "./raffle-audit";
import { selectWinnersSecure } from "./raffle-selection";

const DRAW = "00000000-0000-4000-8000-000000000099";

describe("raffle commit-reveal auditor", () => {
  it("matches sha256 reveal to commit", () => {
    const reveal = "deadbeef".repeat(8);
    const commit = commitFromReveal(reveal);
    expect(commit).toBe(createHash("sha256").update(reveal).digest("hex"));
    expect(commitMatchesReveal(commit, reveal)).toBe(true);
    expect(commitMatchesReveal(commit, "other")).toBe(false);
  });

  it("hashes ticket snapshots like freeze_draw", () => {
    const tickets = [
      { ticket_id: "t1", user_id: "u1" },
      { ticket_id: "t2", user_id: "u2" },
    ];
    expect(hashTicketSnapshot(tickets)).toBe(
      createHash("sha256").update("t1:u1;t2:u2;", "utf8").digest("hex")
    );
  });

  it("builds a passing audit when commit, snapshot, and winners align", () => {
    const seed = "audit-seed-fixed";
    const commit = commitFromReveal(seed);
    const snapshotTickets = [
      { ticket_id: "t1", user_id: "u1", ordinal: 1 },
      { ticket_id: "t2", user_id: "u2", ordinal: 2 },
      { ticket_id: "t3", user_id: "u3", ordinal: 3 },
    ];
    const snapshot_hash = hashTicketSnapshot(snapshotTickets);
    const recomputed = selectWinnersSecure({
      seed,
      drawId: DRAW,
      winnerCount: 2,
      tickets: snapshotTickets.map((t) => ({ id: t.ticket_id, user_id: t.user_id })),
    });
    const report = buildRaffleAuditReport({
      draw: {
        id: DRAW,
        weekday: 1,
        ticket_price: 100,
        status: "settled",
        seed_commit: commit,
        seed_reveal: seed,
        snapshot_hash,
        selection_algorithm_version: "rejection_sha256_v2",
        winner_count: 2,
      },
      winners: recomputed.map((w) => ({
        rank: w.rank,
        ticket_id: w.ticket_id,
        winner_user_id: w.user_id,
        payout_amount: 50,
      })),
      snapshotTickets,
    });
    expect(report.commitOk).toBe(true);
    expect(report.snapshotOk).toBe(true);
    expect(report.winnersOk).toBe(true);
    expect(report.issues).toEqual([]);
  });

  it("flags commit mismatch", () => {
    const report = buildRaffleAuditReport({
      draw: {
        id: DRAW,
        weekday: 2,
        ticket_price: 500,
        status: "settled",
        seed_commit: "abc",
        seed_reveal: "def",
        snapshot_hash: null,
        winner_count: 1,
      },
      winners: [],
      snapshotTickets: [],
    });
    expect(report.commitOk).toBe(false);
    expect(report.issues.some((i) => /does not hash/i.test(i))).toBe(true);
  });
});
