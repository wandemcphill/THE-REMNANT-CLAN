import type { PrizeFormula } from "./finance";

export type GameId = "scrabble" | "checkers";
export type RoomVisibility = "public" | "private";
export type RoomStatus = "forming" | "open" | "in_progress" | "completed" | "cancelled";
export type MatchStatus = "active" | "completed" | "cancelled";
export type SettlementStatus = "none" | "pending" | "settled" | "refunded";
export type EntryStatus = "pending" | "held" | "free" | "in_match" | "settled" | "refunded" | "failed";
export type TicketStatus = "queued" | "matched" | "cancelled" | "expired";
export type DisputeStatus = "open" | "reviewing" | "upheld" | "dismissed";
export type BoardTournamentStatus = "registration" | "live" | "settling" | "completed" | "cancelled";
export type BoardTournamentEntryStatus = "registered" | "active" | "eliminated" | "champion" | "withdrawn";
export type BoardTournamentMatchStatus = "pending" | "ready" | "creating" | "live" | "completed" | "bye" | "cancelled";

export interface GameSettings {
  game: GameId;
  enabled: boolean;
  wageringEnabled: boolean;
  commissionBps: number;
  minBuyIn: number;
  maxBuyIn: number;
  rulesets: string[];
  spectatorsEnabled: boolean;
  defaultSpectatorDelay: number;
  minTurnTimer: number;
  maxTurnTimer: number;
  minMatchMinutes: number;
  maxMatchMinutes: number;
  nigerianPackEnabled: boolean;
  updatedAt: number;
}

export interface ProfileCard {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  rating: number;
}

export interface RoomRow {
  id: string;
  game: GameId;
  name: string;
  hostId: string;
  visibility: RoomVisibility;
  code: string | null;
  entryFee: number;
  maxPlayers: number;
  ruleset: string;
  turnTimerSeconds: number;
  matchDurationMinutes: number;
  allowSpectators: boolean;
  allowSpectatorChat: boolean;
  spectatorDelaySeconds: number;
  formula: PrizeFormula;
  status: RoomStatus;
  ratingMin: number | null;
  ratingMax: number | null;
  matchId: string | null;
  expiresAt: number;
  createdAt: number;
}

export interface SeatRow {
  roomId: string;
  userId: string;
  seat: number;
  entryId: string;
  ready: boolean;
  displayName: string;
  rating: number;
  tokenHash: string;
  leftAt: number | null;
  joinedAt: number;
}

export interface InviteRow {
  roomId: string;
  userId: string;
  invitedBy: string | null;
  status: "pending" | "accepted" | "declined";
  createdAt: number;
}

export interface PublicSnap {
  at: number;
  version: number;
  state: unknown;
}

export interface MatchRow {
  id: string;
  roomId: string | null;
  roomName: string;
  game: GameId;
  ruleset: string;
  state: unknown;
  version: number;
  stake: number;
  formula: PrizeFormula;
  status: MatchStatus;
  settlementStatus: SettlementStatus;
  turnDeadlineAt: number;
  matchDeadlineAt: number;
  turnTimerSeconds: number;
  spectatorDelaySeconds: number;
  allowSpectators: boolean;
  allowSpectatorChat: boolean;
  visibility: RoomVisibility;
  code: string | null;
  publicLog: PublicSnap[];
  payouts: Record<string, number> | null;
  commission: number;
  suspiciousFlag: string | null;
  createdAt: number;
  completedAt: number | null;
  ranked: boolean;
}

export interface PlayerRow {
  matchId: string;
  userId: string;
  seat: number;
  tokenHash: string;
  lastSeenAt: number;
  connected: boolean;
}

export interface EventRow {
  matchId: string;
  clientActionId: string;
  version: number;
  kind: string;
  userId: string;
  createdAt: number;
}

export interface SpectatorRow {
  matchId: string;
  userId: string;
  joinedAt: number;
  lastSeenAt: number;
}

export interface EntryRow {
  id: string;
  userId: string;
  sourceType: "room" | "queue" | "tournament";
  sourceId: string;
  stake: number;
  /** Funding split is fixed when the stake is escrowed. */
  dailyBonusStake?: number;
  referralStake?: number;
  status: EntryStatus;
  matchId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LedgerRefRow {
  idempotencyKey: string;
  scopeType: "entry" | "match";
  scopeId: string;
  userId: string | null;
  kind: "entry_hold" | "entry_refund" | "prize_payout" | "commission";
  amount: number;
  status: "pending" | "posted" | "failed";
  txnId: string | null;
  createdAt: number;
}

export interface TicketRow {
  id: string;
  userId: string;
  game: GameId;
  ruleset: string;
  playerCount: number;
  stake: number;
  bucketKey: string;
  entryId: string;
  rating: number;
  ratingMin: number | null;
  ratingMax: number | null;
  status: TicketStatus;
  matchId: string | null;
  displayName: string;
  expiresAt: number;
  enqueuedAt: number;
}

export interface HistoryOpponent {
  userId: string;
  displayName: string;
  score: number;
  ratingBefore: number;
  ratingAfter: number;
}

export interface HistoryRow {
  userId: string;
  matchId: string;
  game: GameId;
  ruleset: string;
  mode: "free" | "paid";
  stake: number;
  result: "win" | "loss" | "draw";
  score: number;
  captures: number;
  kings: number;
  prize: number;
  durationSeconds: number;
  ratingBefore: number;
  ratingAfter: number;
  opponents: HistoryOpponent[];
  replayMoves: Array<Record<string, unknown>>;
  finishedAt: number;
}

export interface StatsRow {
  userId: string;
  game: GameId;
  ruleset: string;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  points: number;
  bestScore: number;
  captures: number;
  kings: number;
  streak: number;
  bestStreak: number;
  soloPlayed: number;
  soloWins: number;
  updatedAt: number;
}

export interface SocialRow {
  id: string;
  matchId: string;
  userId: string;
  senderName: string;
  senderRole: "player" | "spectator";
  kind: "chat" | "emoji" | "sticker";
  body: string;
  createdAt: number;
}

export interface DisputeRow {
  id: string;
  matchId: string;
  game: GameId;
  userId: string;
  note: string;
  status: DisputeStatus;
  resolutionNote: string;
  createdAt: number;
  updatedAt: number;
}

export interface SuspensionRow {
  userId: string;
  game: GameId;
  untilAt: number | null;
  reason: string;
  createdAt: number;
}

export interface BoardTournamentRow {
  id: string;
  organiserUserId: string;
  name: string;
  visibility: RoomVisibility;
  accessCode: string | null;
  ruleset: string;
  entryFee: number;
  maxEntrants: number;
  prizeFormula: PrizeFormula;
  status: BoardTournamentStatus;
  currentRound: number;
  championUserId: string | null;
  settlementStatus: "none" | "pending" | "settled";
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
}

export interface BoardTournamentEntryRow {
  id: string;
  tournamentId: string;
  userId: string;
  entryId: string;
  seed: number;
  rating: number;
  status: BoardTournamentEntryStatus;
  joinedAt: number;
  finalPlace: number | null;
}

export interface BoardTournamentMatchRow {
  id: string;
  tournamentId: string;
  matchKey: string;
  roundNumber: number;
  matchNumber: number;
  label: string;
  status: BoardTournamentMatchStatus;
  slotOneUserId: string | null;
  slotTwoUserId: string | null;
  slotOneReady: boolean;
  slotTwoReady: boolean;
  winnerUserId: string | null;
  loserUserId: string | null;
  winnerNextMatchId: string | null;
  winnerNextSlot: 1 | 2 | null;
  loserNextMatchId: string | null;
  loserNextSlot: 1 | 2 | null;
  boardRoomId: string | null;
  boardMatchId: string | null;
  roomCode: string | null;
  progressionAdvanced: boolean;
  createdAt: number;
  completedAt: number | null;
}

export interface RoomFilters {
  game?: GameId;
  status?: "open" | "in_progress" | "all";
  visibility?: RoomVisibility | "all";
  free?: boolean;
  wagered?: boolean;
  minBuyIn?: number;
  maxBuyIn?: number;
  available?: boolean;
  ruleset?: string;
  entry?: number;
  playerCount?: number;
  spectators?: boolean;
  rating?: number;
  q?: string;
  mineUserId?: string;
}

export const SCRABBLE_RULES = ["standard_english", "tournament_challenge", "nigerian_pack_scrabble"] as const;
export const CHECKERS_RULES = ["english_american", "international_draughts"] as const;

export function defaultSettings(game: GameId, now = Date.now()): GameSettings {
  return {
    game,
    enabled: true,
    wageringEnabled: true,
    commissionBps: 1000,
    minBuyIn: 10,
    maxBuyIn: 100_000,
    rulesets: game === "scrabble" ? [...SCRABBLE_RULES] : [...CHECKERS_RULES],
    spectatorsEnabled: true,
    defaultSpectatorDelay: 15,
    minTurnTimer: 15,
    maxTurnTimer: 300,
    minMatchMinutes: 5,
    maxMatchMinutes: 180,
    nigerianPackEnabled: true,
    updatedAt: now,
  };
}

export function bucketKey(game: GameId, ruleset: string, playerCount: number, stake: number): string {
  return `${game}|${ruleset}|${playerCount}|${stake}`;
}

export function periodStart(period: "daily" | "weekly" | "monthly" | "seasonal" | "all_time", now: number): number {
  if (period === "all_time") return 0;
  const date = new Date(now);
  if (period === "daily") return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  if (period === "weekly") {
    const day = date.getUTCDay() || 7;
    const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return start - (day - 1) * 86_400_000;
  }
  if (period === "monthly") return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  const quarter = Math.floor(date.getUTCMonth() / 3) * 3;
  return Date.UTC(date.getUTCFullYear(), quarter, 1);
}

export function outcomeOf(won: boolean, draw: boolean): "win" | "loss" | "draw" {
  if (draw) return "draw";
  return won ? "win" : "loss";
}

/** Pairwise Elo. Draws and shared wins score 0.5. Rating never drops below 100. */
export function ratePlayers(players: ReadonlyArray<{ userId: string; rating: number; result: "win" | "loss" | "draw" }>): Map<string, number> {
  const delta = new Map(players.map((player) => [player.userId, 0]));
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const scoreA = a.result === "draw" || b.result === "draw" || (a.result === "win" && b.result === "win") ? 0.5 : a.result === "win" ? 1 : 0;
      const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
      const k = 24;
      delta.set(a.userId, (delta.get(a.userId) ?? 0) + k * (scoreA - expected));
      delta.set(b.userId, (delta.get(b.userId) ?? 0) + k * ((1 - scoreA) - (1 - expected)));
    }
  }
  const pairs = Math.max(1, players.length - 1);
  return new Map(players.map((player) => [player.userId, Math.max(100, Math.round(player.rating + (delta.get(player.userId) ?? 0) / pairs))]));
}
