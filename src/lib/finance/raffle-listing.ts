/**
 * Member-facing raffle list rules.
 *
 * The 20261205 seed inserted seven `trc_raffle_draws` rows without `draw_at` /
 * `sales_close_at`. The weekday generator creates real scheduled instances later.
 * The member `/raffle` page must not treat incomplete seeds (or old settled
 * history) as the current board.
 */

export type RaffleListDrawFields = {
  id: string;
  status: string;
  draw_at: string | null | undefined;
  sales_close_at: string | null | undefined;
};

/** A draw can accept entries only when both schedule timestamps exist. */
export function hasCompleteRaffleSchedule(
  draw: Pick<RaffleListDrawFields, "draw_at" | "sales_close_at">
): boolean {
  return Boolean(draw.draw_at && draw.sales_close_at);
}

const ACTIVE_STATUSES = new Set(["scheduled", "open"]);
const RECENT_POST_SALE_STATUSES = new Set(["closed", "drawn"]);

export type MemberRaffleListOptions = {
  now?: Date;
  /** Draw ids where the signed-in member already holds tickets. */
  heldTicketDrawIds?: ReadonlySet<string>;
  /** How far past/future a draw_at may be and still appear (default 14 days). */
  horizonDays?: number;
};

/**
 * Whether a draw belongs on the member raffle board.
 * Incomplete schedules are always excluded. Cancelled refunds are excluded
 * unless the member still holds tickets (should be rare). Settled history is
 * hidden unless the member holds tickets on that draw.
 */
export function isMemberRaffleListCandidate(
  draw: RaffleListDrawFields,
  options: MemberRaffleListOptions = {}
): boolean {
  const held = options.heldTicketDrawIds?.has(draw.id) === true;
  if (!hasCompleteRaffleSchedule(draw)) {
    return held;
  }
  if (draw.status === "cancelled_refunded") {
    return held;
  }
  if (held) {
    return true;
  }

  const now = options.now?.getTime() ?? Date.now();
  const horizonMs = Math.max(1, options.horizonDays ?? 14) * 24 * 60 * 60 * 1000;
  const drawAt = Date.parse(String(draw.draw_at));
  if (!Number.isFinite(drawAt)) {
    return false;
  }
  if (Math.abs(drawAt - now) > horizonMs) {
    return false;
  }

  if (ACTIVE_STATUSES.has(draw.status)) {
    return true;
  }
  if (RECENT_POST_SALE_STATUSES.has(draw.status)) {
    return true;
  }
  return false;
}

export function filterMemberRaffleDraws<T extends RaffleListDrawFields>(
  draws: readonly T[],
  options: MemberRaffleListOptions = {}
): T[] {
  return draws.filter((d) => isMemberRaffleListCandidate(d, options));
}

/** Incomplete-schedule rows (20261205 orphan seed shape and any drift). */
export type OrphanSeedDraw = Pick<
  RaffleListDrawFields,
  "id" | "status" | "draw_at" | "sales_close_at"
> & {
  weekday?: number | null;
  ticket_price?: number | string | null;
};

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
