/**
 * Godot Raffle Platform (`clients/trc-raffle-platform`) JSON shapes.
 * Field names match `TRCApiContracts.adapt_*` expectations (camelCase).
 */

const WEEKDAYS = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export type TrcRaffleDrawRow = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null | undefined;
  draw_at: string | null | undefined;
  seed_commit?: string | null;
  seed_reveal?: string | null;
  snapshot_hash?: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  sponsorship_pool?: number | string | null;
  config_frozen?: boolean;
  audience_scope?: string | null;
};

export type TrcRaffleResultRow = {
  draw_id: string;
  rank: number;
  payout_amount: number | string;
  winner_user_id: string;
  winner_label?: string | null;
};

export type TrcRaffleTicketRow = {
  draw_id: string;
  ticket_number?: string | number | null;
  id?: string;
};

/** Deterministic wheel slot (0..slotCount-1) from backend identifiers — never RNG. */
export function derivePresentationWinnerIndex(
  seed: string,
  slotCount = 12,
): number {
  const slots = Math.max(1, Math.floor(slotCount));
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % slots;
}

function num(v: number | string | null | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function mapDrawStatus(status: string): string {
  switch (status) {
    case "scheduled":
      return "SCHEDULED";
    case "open":
      return "OPEN";
    case "closed":
      return "CLOSED";
    case "drawn":
      return "DRAWN";
    case "settled":
      return "SETTLED";
    case "cancelled_refunded":
      return "CANCELLED";
    default:
      return status.toUpperCase();
  }
}

function countdownSeconds(closeAt: string | null | undefined, nowMs: number): number {
  if (!closeAt) return 0;
  const t = Date.parse(closeAt);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((t - nowMs) / 1000));
}

function formatWatClock(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  try {
    return (
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Lagos",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso)) + " WAT"
    );
  } catch {
    return fallback;
  }
}

function formatWatDate(iso: string | null | undefined): string {
  if (!iso) return "Pending";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function toV1DrawDto(
  draw: TrcRaffleDrawRow,
  options: { nowMs?: number; ticketQuantity?: number; eligibleParticipants?: number } = {},
): Record<string, unknown> {
  const nowMs = options.nowMs ?? Date.now();
  const price = Math.max(0, Math.round(num(draw.ticket_price)));
  const winners = Math.max(1, Math.floor(num(draw.winner_count)));
  const prizePool = Math.max(0, Math.round(num(draw.prize_pool)));
  const weekdayLabel = WEEKDAYS[draw.weekday] ?? `Day ${draw.weekday}`;
  const share = Math.floor(100 / winners);
  const distribution = Array.from({ length: winners }, (_, i) => ({
    position: i + 1,
    label: i === 0 ? "1st Prize" : `${i + 1}th Prize`,
    sharePercent: i === winners - 1 ? 100 - share * (winners - 1) : share,
    amount: Math.floor(prizePool / winners),
  }));

  return {
    drawId: draw.id,
    drawNumber: draw.weekday,
    title: `${weekdayLabel} Weekly Draw`,
    denomination: price,
    accentHex: "#D4AF37",
    drawDate: formatWatDate(draw.draw_at),
    openTimeWat: formatWatClock(draw.sales_close_at, "08:00 WAT"),
    closeTimeWat: formatWatClock(
      draw.sales_close_at,
      `${draw.draw_time_local || "20:00"} WAT`,
    ),
    countdownSeconds: countdownSeconds(draw.sales_close_at, nowMs),
    ticketQuantity: Math.max(0, options.ticketQuantity ?? 0),
    maxTickets: 100_000,
    eligibleParticipants: Math.max(0, options.eligibleParticipants ?? 0),
    prizePool,
    winnerQuantity: winners,
    prizeDistribution: distribution,
    drawStatus: mapDrawStatus(draw.status),
    verificationStatus: draw.seed_commit
      ? draw.seed_reveal
        ? "REVEALED"
        : "COMMITTED"
      : "PENDING_SNAPSHOT",
    settlementStatus:
      draw.status === "settled"
        ? "SETTLED"
        : draw.status === "drawn"
          ? "PENDING_SETTLEMENT"
          : "NOT_STARTED",
    description: `TRC weekly raffle · ${price} TRC per ticket · draws ${draw.draw_time_local} WAT`,
    isMock: false,
  };
}

export function toV1VerificationDto(draw: TrcRaffleDrawRow): Record<string, unknown> {
  return {
    drawId: draw.id,
    ticketSnapshotStatus: draw.config_frozen ? "FROZEN" : "NOT_FROZEN",
    eligibleTicketCount: 0,
    commitmentHash: draw.snapshot_hash || "Awaiting backend publication",
    seedCommitment: draw.seed_commit || "Awaiting backend publication",
    seedReveal: draw.seed_reveal || "Pending draw closure",
    winnerVerification:
      draw.status === "settled" || draw.status === "drawn" ? "VERIFIED" : "PENDING",
    drawTimestampWat: formatWatClock(draw.draw_at, "Pending"),
    settlementReference:
      draw.status === "settled" ? `settle:${draw.id}` : "Not yet settled",
    isMock: false,
  };
}

export function toV1BroadcastOutcomeDto(
  draw: TrcRaffleDrawRow,
  winners: readonly TrcRaffleResultRow[],
): Record<string, unknown> {
  const settled = [...winners]
    .sort((a, b) => a.rank - b.rank)
    .map((w) => {
      const winnerIndex = derivePresentationWinnerIndex(
        `${draw.id}:${w.winner_user_id}:${w.rank}`,
      );
      return {
        position: w.rank,
        positionLabel:
          w.rank === 1 ? "1st Prize" : w.rank === 2 ? "2nd Prize" : `${w.rank}th Prize`,
        winnerIndex,
        winningTicketId: `${draw.id}-rank-${w.rank}`,
        publicDisplayName: w.winner_label || "Anonymous Participant",
        prizeAmount: Math.max(0, Math.round(num(w.payout_amount))),
        verificationStatus: "VERIFIED",
        settlementStatus:
          draw.status === "settled" ? "SETTLED" : "SETTLEMENT_PENDING",
        winnerPlayerId: w.winner_user_id,
      };
    });

  const primary = settled[0];
  return {
    drawId: draw.id,
    winnerIndex: primary?.winnerIndex ?? 0,
    winningTicketId: primary?.winningTicketId ?? "",
    winningPlayerId: primary?.winnerPlayerId ?? winners[0]?.winner_user_id ?? "",
    verificationStatus: draw.seed_reveal ? "REVEALED" : "PENDING",
    settlementStatus: draw.status === "settled" ? "SETTLED" : "SETTLEMENT_PENDING",
    settledWinners: settled,
    isMock: false,
  };
}

export function toV1BalancesDto(input: {
  ordinary: number;
  promotional: number;
  prizeWithdrawable?: number;
}): Record<string, unknown> {
  const entry = Math.max(0, Math.round(input.ordinary + input.promotional));
  return {
    availableEntryBalance: entry,
    ordinaryBalance: Math.max(0, Math.round(input.ordinary)),
    promotionalBalance: Math.max(0, Math.round(input.promotional)),
    withdrawablePrizeBalance: Math.max(
      0,
      Math.round(input.prizeWithdrawable ?? 0),
    ),
    isMock: false,
  };
}

export function toV1AuthSessionDto(input: {
  userId: string;
  username: string;
  displayName: string;
  role: string;
}): Record<string, unknown> {
  const mapped =
    input.role === "mumcy_imisi" || input.role === "platform_owner"
      ? "ADMIN"
      : input.role === "chief_moderator"
        ? "CHIEF_MODERATOR"
        : "PLAYER";
  return {
    authenticated: true,
    userId: input.userId,
    username: input.username,
    displayName: input.displayName,
    role: mapped,
    apiVersion: "1.0.0",
    isMock: false,
  };
}

export function toV1MyTicketsDto(
  tickets: readonly TrcRaffleTicketRow[],
): Record<string, unknown> {
  const byDraw = new Map<string, number>();
  for (const t of tickets) {
    byDraw.set(t.draw_id, (byDraw.get(t.draw_id) ?? 0) + 1);
  }
  return {
    tickets: tickets.map((t, idx) => ({
      ticketId: String(t.id ?? t.ticket_number ?? `${t.draw_id}-${idx}`),
      drawId: t.draw_id,
      ticketNumber: String(t.ticket_number ?? idx + 1),
    })),
    countsByDrawId: Object.fromEntries(byDraw),
    isMock: false,
  };
}

export function toV1PurchaseResultDto(input: {
  ok: boolean;
  transactionId: string;
  idempotencyKey: string;
  drawId: string;
  issuedTicketNumbers: string[];
  message: string;
  state:
    | "SUCCESS"
    | "FAILED"
    | "INSUFFICIENT_BALANCE"
    | "PROCESSING"
    | "PENDING_CONFIRMATION"
    | "NETWORK_INTERRUPTED"
    | "RECONCILIATION_REQUIRED";
  timestampWat?: string;
}): Record<string, unknown> {
  return {
    ok: input.ok,
    state: input.state,
    message: input.message,
    transactionId: input.transactionId,
    idempotencyKey: input.idempotencyKey,
    drawId: input.drawId,
    issued_tickets: input.issuedTicketNumbers,
    issuedTickets: input.issuedTicketNumbers,
    timestamp_wat: input.timestampWat ?? "",
    timestampWat: input.timestampWat ?? "",
    isMock: false,
  };
}
