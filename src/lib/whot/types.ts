/**
 * TRC Whot Arena: server-side row and service types. Times are epoch milliseconds, money is a plain number of
 * TRC Coin (integers for stakes; the database column is numeric(24,4)).
 */
import type { WhotMatchState } from "@/lib/games/whot/engine/whotEngine";
import type { PrizeDistributionFormula, PrizePoolBreakdown } from "@/lib/games/whot/marketplace/finance";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import type { TournamentState } from "@/lib/games/whot/tournament/tournamentEngine";

export type ServiceResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; code: string; message: string; status: number };

export const ok = <T extends object>(value: T): ServiceResult<T> => ({ ok: true, ...value });
export const fail = (status: number, code: string, message: string): { ok: false; code: string; message: string; status: number } => ({
  ok: false,
  code,
  message,
  status,
});

export interface SettingsRow {
  id: number;
  enabled: boolean;
  paidEnabled: boolean;
  stakeTiers: number[];
  minStakeTrc: number;
  maxStakeTrc: number;
  turnTimerSeconds: number;
  reconnectGraceSeconds: number;
  maxMissedTurns: number;
  queueTtlSeconds: number;
  roomTtlMinutes: number;
  maxActiveRoomsPerHost: number;
  updatedAt: number | null;
}

export const DEFAULT_SETTINGS: SettingsRow = {
  id: 1,
  enabled: true,
  paidEnabled: false,
  stakeTiers: [100, 500, 1000, 2000, 5000, 10000],
  minStakeTrc: 50,
  maxStakeTrc: 100000,
  turnTimerSeconds: 30,
  reconnectGraceSeconds: 90,
  maxMissedTurns: 3,
  queueTtlSeconds: 120,
  roomTtlMinutes: 180,
  maxActiveRoomsPerHost: 3,
  updatedAt: null,
};

export interface SuspensionRow {
  userId: string;
  reason: string;
  suspendedBy: string | null;
  suspendedAt: number;
  untilAt: number | null;
}

export interface PaidEligibilityRow {
  userId: string;
  ageVerifiedAt: number | null;
  jurisdictionOk: boolean;
  notes: string | null;
  updatedBy: string | null;
  updatedAt: number;
}

export type RoomKind = "casual" | "competition";
export type RoomStatus = "open" | "registration_closed" | "live" | "completed" | "cancelled";

export interface RoomRow {
  id: string;
  code: string;
  hostUserId: string;
  kind: RoomKind;
  visibility: "public" | "private";
  title: string;
  description: string;
  status: RoomStatus;
  rulesetId: string;
  rulesetVersion: string;
  ruleset: WhotRuleset;
  ranked: boolean;
  maxPlayers: number;
  minPlayers: number;
  stakeTrc: number;
  prizeFormula: PrizeDistributionFormula;
  spectatorsAllowed: boolean;
  waitlistAllowed: boolean;
  cardTheme: string;
  tableTheme: string;
  passcodeHash: string | null;
  startsAt: number | null;
  regOpensAt: number | null;
  regClosesAt: number | null;
  matchId: string | null;
  gamesPlayed: number;
  version: number;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number | null;
  closedAt: number | null;
}

export interface RoomSeatRow {
  roomId: string;
  userId: string;
  seat: number;
  entryId: string | null;
  ready: boolean;
  displayName: string;
  avatarId: string;
  joinedAt: number;
  leftAt: number | null;
}

export interface WaitlistRow {
  id: string;
  roomId: string;
  userId: string;
  target: "next_game" | "next_round";
  status: "queued" | "admitted" | "cancelled" | "declined" | "rejected" | "expired";
  termsAcceptedAt: number | null;
  displayName: string;
  avatarId: string;
  seq: number;
  createdAt: number;
  resolvedAt: number | null;
}

export interface TournamentRow {
  id: string;
  organiserUserId: string;
  name: string;
  description: string;
  status: "registration" | "live" | "completed" | "cancelled";
  rulesetId: string;
  rulesetVersion: string;
  ruleset: WhotRuleset;
  size: number;
  minPlayers: number;
  stakeTrc: number;
  prizeFormula: PrizeDistributionFormula;
  spectatorsAllowed: boolean;
  visibility: "public" | "private";
  code: string;
  seed: number;
  state: TournamentState | { progression?: { tableSize: number; qualifiersPerTable: number; finalTableSize: number } };
  currentRound: number;
  championUserId: string | null;
  startsAt: number;
  regClosesAt: number | null;
  version: number;
  createdAt: number;
  launchedAt: number | null;
  completedAt: number | null;
}

export interface TournamentEntryRow {
  tournamentId: string;
  userId: string;
  slot: number;
  entryId: string | null;
  status: "registered" | "active" | "eliminated" | "champion" | "withdrawn" | "no_show";
  displayName: string;
  avatarId: string;
  eliminatedRound: number | null;
  registeredAt: number;
}

export interface TournamentTableRow {
  id: string;
  tournamentId: string;
  roundNumber: number;
  tableNumber: number;
  tableKey: string;
  label: string;
  playerIds: string[];
  qualifyingSlots: number;
  matchId: string | null;
  status: "pending" | "live" | "completed";
  standings: { playerId: string; position: number; score: number }[] | null;
  createdAt: number;
}

export type MatchKind = "quick" | "room" | "competition" | "tournament";
export type MatchStatus = "waiting" | "live" | "completed" | "cancelled" | "abandoned";
export type SettlementStatus = "none" | "pending" | "settled" | "refunded" | "failed";

export interface MatchResult {
  reason: "completed" | "forfeit" | "cancelled" | "abandoned" | "server_error";
  standings: {
    userId: string;
    position: number;
    score: number;
    cardsLeft: number;
    forfeited: boolean;
    prizeTrc: number;
  }[];
  rounds: number;
  completedAt: number;
}

export interface MatchRow {
  id: string;
  kind: MatchKind;
  ranked: boolean;
  title: string;
  rulesetId: string;
  rulesetVersion: string;
  ruleset: WhotRuleset;
  playerCount: number;
  stakeTrc: number;
  status: MatchStatus;
  /** FULL authoritative state. Never leaves the server. */
  state: WhotMatchState;
  stateVersion: number;
  eventSeq: number;
  roomId: string | null;
  tournamentId: string | null;
  tournamentTableId: string | null;
  cardTheme: string;
  tableTheme: string;
  spectatorsAllowed: boolean;
  prize: PrizePoolBreakdown | null;
  winnerUserId: string | null;
  result: MatchResult | null;
  settlementStatus: SettlementStatus;
  turnDeadlineAt: number | null;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  updatedAt: number;
}

export interface MatchPlayerRow {
  matchId: string;
  seat: number;
  userId: string;
  displayName: string;
  avatarId: string;
  entryId: string | null;
  sessionTokenHash: string | null;
  sessionExpiresAt: number | null;
  connected: boolean;
  lastSeenAt: number | null;
  forfeited: boolean;
  missedTurns: number;
  finalPosition: number | null;
}

export interface MatchEventRow {
  id: number;
  matchId: string;
  seq: number;
  type: string;
  actorUserId: string | null;
  clientActionId: string | null;
  payload: Record<string, unknown>;
  createdAt: number;
}

export interface SpectatorRow {
  matchId: string;
  userId: string;
  joinedAt: number;
  lastSeenAt: number;
}

export type EntryStatus = "pending" | "held" | "free" | "in_match" | "settled" | "refunded" | "failed";

export interface EntryRow {
  id: string;
  userId: string;
  sourceType: "queue" | "room" | "tournament";
  sourceId: string;
  stakeTrc: number;
  dailyBonusStakeTrc?: number;
  referralStakeTrc?: number;
  status: EntryStatus;
  holdKey: string | null;
  matchId: string | null;
  createdAt: number;
  updatedAt: number;
}

export type LedgerRefKind = "entry_hold" | "entry_refund" | "prize_payout" | "commission";

export interface LedgerRefRow {
  id: string;
  scopeType: "entry" | "match" | "tournament" | "room";
  scopeId: string;
  userId: string | null;
  kind: LedgerRefKind;
  amountTrc: number;
  idempotencyKey: string;
  status: "pending" | "posted" | "failed";
  txnId: string | null;
  meta: Record<string, unknown> | null;
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface QueueTicketRow {
  id: string;
  userId: string;
  bucketKey: string;
  rulesetId: string;
  rulesetVersion: string;
  playerCount: number;
  stakeTrc: number;
  entryId: string | null;
  status: "queued" | "matched" | "cancelled" | "expired";
  matchId: string | null;
  displayName: string;
  avatarId: string;
  enqueuedAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export interface MatchHistoryRow {
  id: string;
  userId: string;
  matchId: string;
  kind: string;
  ranked: boolean;
  mode: "free" | "paid";
  stakeTrc: number;
  playerCount: number;
  position: number;
  won: boolean;
  forfeited: boolean;
  score: number;
  prizeTrc: number;
  rulesetId: string;
  tournamentChampion: boolean;
  rankPoints: number;
  finishedAt: number;
}

export interface PlayerStatsRow {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  forfeits: number;
  rankedPlayed: number;
  rankedWins: number;
  paidPlayed: number;
  paidWins: number;
  tournamentsPlayed: number;
  tournamentsWon: number;
  rankPoints: number;
  currentStreak: number;
  bestStreak: number;
  lastPlayedAt: number | null;
  updatedAt: number;
}

export interface PreferenceRow {
  userId: string;
  data: Record<string, unknown>;
  highestAiLevel: number;
  updatedAt: number;
}

export interface SavedRulesetRow {
  id: string;
  userId: string;
  name: string;
  ruleset: WhotRuleset;
  createdAt: number;
}

export interface SocialEventRow {
  id: string;
  matchId: string;
  userId: string;
  channel: "player" | "spectator";
  kind: "chat" | "emoji" | "sticker";
  body: string;
  targetUserId: string | null;
  clientEventId: string | null;
  createdAt: number;
}

export interface DisputeRow {
  id: string;
  matchId: string;
  raisedBy: string;
  reason: string;
  status: "open" | "reviewing" | "upheld" | "refunded" | "dismissed";
  resolvedBy: string | null;
  resolvedAt: number | null;
  createdAt: number;
}

export interface TableRows {
  settings: SettingsRow;
  suspensions: SuspensionRow;
  paidEligibility: PaidEligibilityRow;
  rooms: RoomRow;
  roomSeats: RoomSeatRow;
  waitlist: WaitlistRow;
  tournaments: TournamentRow;
  tournamentEntries: TournamentEntryRow;
  tournamentTables: TournamentTableRow;
  matches: MatchRow;
  matchPlayers: MatchPlayerRow;
  matchEvents: MatchEventRow;
  spectators: SpectatorRow;
  entries: EntryRow;
  ledgerRefs: LedgerRefRow;
  queueTickets: QueueTicketRow;
  matchHistory: MatchHistoryRow;
  playerStats: PlayerStatsRow;
  preferences: PreferenceRow;
  savedRulesets: SavedRulesetRow;
  socialEvents: SocialEventRow;
  disputes: DisputeRow;
}

export type TableName = keyof TableRows;

type Cond<V> = V | { in?: V[]; ne?: V; lt?: V; lte?: V; gt?: V; gte?: V; isNull?: boolean };
export type Where<T extends TableName> = { [K in keyof TableRows[T]]?: Cond<TableRows[T][K]> };

export interface SelectOptions<T extends TableName> {
  order?: [keyof TableRows[T] & string, "asc" | "desc"];
  limit?: number;
}

export interface CommitInput {
  matchId: string;
  expectedVersion: number;
  state: WhotMatchState;
  status: MatchStatus;
  events: { seq: number; type: string; actorUserId: string | null; clientActionId: string | null; payload: Record<string, unknown> }[];
  patch: {
    eventSeq?: number;
    turnDeadlineAt?: number | null;
    winnerUserId?: string | null;
    result?: MatchResult | null;
    prize?: PrizePoolBreakdown | null;
    settlementStatus?: SettlementStatus;
  };
}

export type CommitResult =
  | { ok: true; version: number }
  | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal"; version?: number };

export interface QueueClaim {
  ticketId: string;
  userId: string;
  entryId: string | null;
  displayName: string;
  avatarId: string;
}

export type SeatTakeResult = { ok: true; seat?: number; slot?: number } | { ok: false; reason: string };

export interface LeaderboardRow {
  userId: string;
  displayName: string;
  username: string | null;
  rankValue: number;
  gamesPlayed: number;
  wins: number;
  winRate: number;
}

export interface ResultRow {
  userId: string;
  position: number;
  won: boolean;
  forfeited: boolean;
  score: number;
  prizeTrc: number;
  tournamentChampion: boolean;
  /** True once per player per tournament (their first-round table). */
  tournamentPlayed?: boolean;
  rankPoints: number;
}

export class StoreConflictError extends Error {
  constructor(message = "unique constraint violated") {
    super(message);
    this.name = "StoreConflictError";
  }
}

/** Posting contract: the production poster calls trc_whot_post; the memory poster simulates the wallet. */
export interface CoinPostInput {
  idempotency_key: string;
  reference: string;
  reason: "whot_entry_hold" | "whot_entry_refund" | "whot_prize_payout" | "whot_commission";
  source_tag?: string;
  actor_user_id?: string;
  external_reference?: string;
  metadata?: Record<string, unknown>;
  postings: { account_code: string; amount: string; reason?: string }[];
}
export interface CoinPostResult {
  ok: boolean;
  transaction_id?: string;
  replayed?: boolean;
}
export interface CoinPoster {
  post(input: CoinPostInput): Promise<CoinPostResult>;
}

export interface WhotStore {
  dailyBonusWalletBalance(userId: string): Promise<number>;
  referralWalletBalance(userId: string): Promise<number>;
  select<T extends TableName>(table: T, where?: Where<T>, opts?: SelectOptions<T>): Promise<TableRows[T][]>;
  one<T extends TableName>(table: T, where: Where<T>): Promise<TableRows[T] | null>;
  count<T extends TableName>(table: T, where?: Where<T>): Promise<number>;
  /** Throws StoreConflictError on a unique violation. `id` / `createdAt`-style columns are defaulted by the store. */
  insert<T extends TableName>(table: T, row: Partial<TableRows[T]>): Promise<TableRows[T]>;
  /** Compare-and-set friendly: returns the rows that matched `where` and were updated (empty = lost the race). */
  update<T extends TableName>(table: T, where: Where<T>, patch: Partial<TableRows[T]>): Promise<TableRows[T][]>;
  upsert<T extends TableName>(table: T, row: Partial<TableRows[T]>, conflict: (keyof TableRows[T] & string)[]): Promise<TableRows[T]>;
  remove<T extends TableName>(table: T, where: Where<T>): Promise<number>;

  commitMatch(input: CommitInput): Promise<CommitResult>;
  claimQueue(bucketKey: string, count: number, matchId: string): Promise<QueueClaim[]>;
  takeRoomSeat(roomId: string, userId: string, entryId: string | null): Promise<SeatTakeResult>;
  takeTournamentSlot(tournamentId: string, userId: string, entryId: string | null): Promise<SeatTakeResult>;
  recordResult(matchId: string, rows: ResultRow[]): Promise<number>;
  leaderboard(category: string, period: string, limit: number): Promise<LeaderboardRow[]>;
  readonly poster: CoinPoster | null;
}

export const ESCROW_ACCOUNT = "platform:trc_coin:whot_escrow";
export const FEE_ACCOUNT = "platform:trc_coin:fee";
