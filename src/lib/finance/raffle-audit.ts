import { createHash } from "node:crypto";
import { hasCompleteRaffleSchedule, type RaffleListDrawFields } from "@/lib/finance/raffle-listing";
import { selectWinnersSecure } from "@/lib/finance/raffle-draw";

export type OrphanSeedDraw = Pick<
  RaffleListDrawFields,
  "id" | "status" | "draw_at" | "sales_close_at"
> & {
  weekday?: number | null;
  ticket_price?: number | string | null;
};

/** Incomplete schedule rows — the 20261205 orphan seed shape (and any drift). */
export function isOrphanRaffleSeed(
  draw: Pick<RaffleListDrawFields, "draw_at" | "sales_close_at">
): boolean {
  return !hasCompleteRaffleSchedule(draw);
}

export function filterOrphanRaffleSeeds<T extends OrphanSeedDraw>(draws: readonly T[]): T[] {
  return draws.filter((d) => isOrphanRaffleSeed(d));
}

export function orphanSeedSummary(orphans: readonly OrphanSeedDraw[]) {
  const active = orphans.filter((d) => d.status === "scheduled" || d.status === "open");
  const cancelled = orphans.filter((d) => d.status === "cancelled_refunded");
  const other = orphans.filter(
    (d) =>
      d.status !== "scheduled" &&
      d.status !== "open" &&
      d.status !== "cancelled_refunded"
  );
  return {
    total: orphans.length,
    activeCount: active.length,
    cancelledCount: cancelled.length,
    otherCount: other.length,
    active,
    cancelled,
    other,
  };
}

/** sha256 hex of the reveal seed — must equal published seed_commit. */
export function commitFromReveal(seedReveal: string): string {
  return createHash("sha256").update(seedReveal).digest("hex");
}

export function commitMatchesReveal(
  seedCommit: string | null | undefined,
  seedReveal: string | null | undefined
): boolean {
  if (!seedCommit || !seedReveal) return false;
  return commitFromReveal(seedReveal) === seedCommit;
}

/**
 * Snapshot material matches freeze/settle: `ticket_id:user_id;` in ordinal order,
 * then sha256 hex (see trc_raffle_freeze_draw).
 */
export function hashTicketSnapshot(
  tickets: ReadonlyArray<{ ticket_id: string; user_id: string }>
): string {
  let concat = "";
  for (const t of tickets) {
    concat += `${t.ticket_id}:${t.user_id};`;
  }
  return createHash("sha256").update(concat, "utf8").digest("hex");
}

export type AuditWinner = {
  rank: number;
  ticket_id: string;
  winner_user_id: string;
  payout_amount?: number | string | null;
};

export type AuditDrawInput = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  status: string;
  draw_at?: string | null;
  seed_commit?: string | null;
  seed_reveal?: string | null;
  snapshot_hash?: string | null;
  selection_algorithm_version?: string | null;
  ranked_splits?: number[] | null;
  winner_count: number;
};

export type RaffleAuditReport = {
  draw: AuditDrawInput;
  commitOk: boolean;
  snapshotOk: boolean | null;
  winnersOk: boolean | null;
  ticketCount: number;
  winners: AuditWinner[];
  recomputedWinners: Array<{
    rank: number;
    ticket_id: string;
    user_id: string;
  }> | null;
  issues: string[];
};

export function buildRaffleAuditReport(params: {
  draw: AuditDrawInput;
  winners: AuditWinner[];
  snapshotTickets: Array<{ ticket_id: string; user_id: string; ordinal?: number }>;
}): RaffleAuditReport {
  const { draw } = params;
  const issues: string[] = [];
  const commitOk = commitMatchesReveal(draw.seed_commit, draw.seed_reveal);
  if (!draw.seed_commit) issues.push("Missing seed_commit");
  if (!draw.seed_reveal) issues.push("Missing seed_reveal (not revealed yet)");
  if (draw.seed_commit && draw.seed_reveal && !commitOk) {
    issues.push("seed_reveal does not hash to seed_commit");
  }

  const ordered = [...params.snapshotTickets].sort(
    (a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0)
  );
  const ticketCount = ordered.length;

  let snapshotOk: boolean | null = null;
  if (draw.snapshot_hash) {
    if (ticketCount === 0) {
      snapshotOk = false;
      issues.push("snapshot_hash present but no ticket snapshots");
    } else {
      const recomputed = hashTicketSnapshot(ordered);
      snapshotOk = recomputed === draw.snapshot_hash;
      if (!snapshotOk) issues.push("Ticket snapshot hash mismatch");
    }
  } else if (draw.status === "settled") {
    issues.push("Missing snapshot_hash on settled draw");
  }

  let recomputedWinners: RaffleAuditReport["recomputedWinners"] = null;
  let winnersOk: boolean | null = null;

  if (
    draw.status === "settled" &&
    draw.seed_reveal &&
    ticketCount > 0 &&
    draw.winner_count >= 1
  ) {
    recomputedWinners = selectWinnersSecure({
      seed: draw.seed_reveal,
      drawId: draw.id,
      winnerCount: draw.winner_count,
      tickets: ordered.map((t) => ({ id: t.ticket_id, user_id: t.user_id })),
    });
    const stored = [...params.winners].sort((a, b) => a.rank - b.rank);
    winnersOk =
      stored.length === recomputedWinners.length &&
      stored.every(
        (w, i) =>
          w.rank === recomputedWinners![i].rank &&
          w.ticket_id === recomputedWinners![i].ticket_id &&
          w.winner_user_id === recomputedWinners![i].user_id
      );
    if (!winnersOk) issues.push("Stored winners do not match recomputed selection");
  } else if (draw.status === "settled" && params.winners.length === 0) {
    winnersOk = false;
    issues.push("Settled draw has no result rows");
  }

  return {
    draw,
    commitOk,
    snapshotOk,
    winnersOk,
    ticketCount,
    winners: [...params.winners].sort((a, b) => a.rank - b.rank),
    recomputedWinners,
    issues,
  };
}
