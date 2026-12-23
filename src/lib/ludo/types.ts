import type { Difficulty, LudoEvent, LudoState, RulesetId } from "@/lib/games/ludo/types";

export type PlayerCount = 2 | 3 | 4;
export type TournamentSize = 8 | 16 | 32 | 36;
export type MatchKind = "quick" | "room" | "tournament";
export type MatchStatus = "waiting" | "live" | "completed" | "cancelled" | "abandoned";

export interface LudoSettings {
  enabled: boolean;
  classicEnabled: boolean;
  naijaEnabled: boolean;
  /** TRC Coin per player count, e.g. {"2": 5}. */
  roomFeeTrc: Record<string, number>;
  tournamentFeeTrc: Record<string, number>;
  tournamentSizes: number[];
  revenueBps: number;
  treasuryBps: number;
  burnBps: number;
  cancelRefundBps: number;
  expiryRefundBps: number;
  abandonedRefundBps: number;
  rentalDurationsDays: number[];
  roomTtlMinutes: number;
  queueTtlSeconds: number;
  turnTimerSeconds: number;
  reconnectGraceSeconds: number;
  tournamentReadyGraceSeconds: number;
  classicOverrides: Record<string, unknown>;
  naijaOverrides: Record<string, unknown>;
  updatedBy: string | null;
  updatedAtMs: number;
}

export interface MatchRecord {
  id: string;
  kind: MatchKind;
  rulesetId: RulesetId;
  rulesetVersion: string;
  playerCount: number;
  status: MatchStatus;
  state: LudoState;
  stateVersion: number;
  /** Server-only. Never serialised to clients until the match is over. */
  diceSeed: string;
  roomId: string | null;
  tournamentId: string | null;
  tournamentTableId: string | null;
  winnerUserId: string | null;
  winnerColor: number | null;
  result: Record<string, unknown> | null;
  turnDeadlineAtMs: number | null;
  createdAtMs: number;
  startedAtMs: number | null;
  completedAtMs: number | null;
  updatedAtMs: number;
}

export interface MatchPlayerRecord {
  matchId: string;
  seat: number;
  color: number;
  userId: string | null;
  displayName: string;
  /** Canonical TRC profile photo URL; null for AI or moderated/missing photos. */
  profilePhotoUrl: string | null;
  isAi: boolean;
  aiDifficulty: Difficulty | null;
  sessionTokenHash: string | null;
  sessionExpiresAtMs: number | null;
  connected: boolean;
  lastSeenAtMs: number | null;
  forfeited: boolean;
  missedTurns: number;
}

export interface MatchEventInput {
  seq: number;
  type: string;
  actorUserId?: string | null;
  clientActionId?: string | null;
  payload?: Record<string, unknown>;
}

export interface CommitInput {
  matchId: string;
  expectedVersion: number;
  state: LudoState;
  status: MatchStatus;
  events: MatchEventInput[];
  turnDeadlineAtMs: number | null;
  winnerUserId?: string | null;
  winnerColor?: number | null;
  result?: Record<string, unknown> | null;
}

export type CommitResult =
  | { ok: true; version: number }
  | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal" };

export interface QueueTicket {
  id: string;
  userId: string;
  rulesetId: RulesetId;
  rulesetVersion: string;
  playerCount: number;
  status: "queued" | "matched" | "cancelled" | "expired";
  matchId: string | null;
  enqueuedAtMs: number;
  lastSeenAtMs: number;
  expiresAtMs: number;
}

export type FeeState = "none" | "held" | "settled" | "refunded" | "partial_refund";
export type RoomStatus = "lobby" | "in_progress" | "completed" | "cancelled" | "expired";

export interface RoomRecord {
  id: string;
  code: string;
  hostUserId: string;
  name: string;
  rulesetId: RulesetId;
  rulesetVersion: string;
  playerCount: number;
  aiFill: boolean;
  aiDifficulty: Difficulty;
  status: RoomStatus;
  feeTrc: number;
  feeState: FeeState;
  matchId: string | null;
  rematchOf: string | null;
  createdAtMs: number;
  expiresAtMs: number;
  startedAtMs: number | null;
  closedAtMs: number | null;
}

export interface RoomSeatRecord {
  roomId: string;
  userId: string;
  seat: number;
  displayName: string;
  ready: boolean;
  connected: boolean;
  lastSeenAtMs: number;
  joinedAtMs: number;
  leftAtMs: number | null;
}

export interface RoomInviteRecord {
  id: string;
  roomId: string;
  invitedUserId: string;
  invitedBy: string;
  status: "pending" | "accepted" | "declined" | "revoked" | "expired";
  createdAtMs: number;
  respondedAtMs: number | null;
}

export type TournamentStatus = "registration" | "live" | "completed" | "cancelled";

export interface TournamentRecord {
  id: string;
  organiserUserId: string;
  name: string;
  rulesetId: RulesetId;
  rulesetVersion: string;
  size: TournamentSize;
  tableSize: PlayerCount;
  qualifiersPerTable: number;
  finalTableSize: PlayerCount;
  /** 0 = legacy pre-generated bracket; 1 = round-by-round verified bracket. */
  progressionVersion: 0 | 1;
  status: TournamentStatus;
  startsAtMs: number;
  feeTrc: number;
  feeState: FeeState;
  currentRound: number;
  championUserId: string | null;
  createdAtMs: number;
  launchedAtMs: number | null;
  completedAtMs: number | null;
}

export type EntryStatus =
  | "invited"
  | "registered"
  | "ready"
  | "active"
  | "eliminated"
  | "champion"
  | "no_show"
  | "withdrawn"
  | "declined";

export interface TournamentEntryRecord {
  tournamentId: string;
  userId: string;
  status: EntryStatus;
  slot: number | null;
  invitedBy: string | null;
  invitedAtMs: number;
  registeredAtMs: number | null;
  readyAtMs: number | null;
  eliminatedRound: number | null;
}

export interface TournamentTableRecord {
  id: string;
  tournamentId: string;
  roundNumber: number;
  tableNumber: number;
  label: string;
  isFinal: boolean;
  playerIds: string[];
  seatsExpected: number;
  matchId: string | null;
  status: "pending" | "ready" | "live" | "completed";
  winnerUserId: string | null;
  qualifierUserIds: string[];
  readyDeadlineAtMs: number | null;
  createdAtMs: number;
}

export interface LedgerRef {
  scopeType: "room" | "tournament" | "theme";
  scopeId: string;
  userId: string | null;
  kind: "fee_hold" | "fee_settle" | "fee_refund" | "theme_purchase";
  amountTrc: string;
  idempotencyKey: string;
  status: "pending" | "posted" | "failed";
  txnId: string | null;
  allocation: Record<string, string> | null;
  error: string | null;
  createdAtMs?: number;
}

export type ThemeKind = "board" | "dice" | "tokens" | "background" | "sfx" | "animation" | "bundle";

export interface ThemeRecord {
  id: string;
  name: string;
  description: string;
  kind: ThemeKind;
  priceTrc: number;
  rentalPriceTrc: number | null;
  isFreeStarter: boolean;
  isActive: boolean;
  sortOrder: number;
  seasonTag: string | null;
  bundleItems: string[];
  palette: Record<string, string>;
}

export interface OwnershipRecord {
  userId: string;
  themeId: string;
  source: "starter" | "purchase" | "rental" | "admin";
  acquiredAtMs: number;
  expiresAtMs: number | null;
  purchaseId: string | null;
}

export interface PurchaseRecord {
  id: string;
  userId: string;
  themeId: string;
  mode: "permanent" | "rental";
  rentalDays: number | null;
  priceTrc: number;
  idempotencyKey: string;
  status: "pending" | "posted" | "failed";
  txnId: string | null;
  allocation: Record<string, string> | null;
  createdAtMs: number;
}

export interface StatsRecord {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  forfeits: number;
  classicPlayed: number;
  classicWins: number;
  naijaPlayed: number;
  naijaWins: number;
  captures: number;
  tokensHome: number;
  tournamentsPlayed: number;
  tournamentsWon: number;
}

export interface HistoryRecord {
  userId: string;
  matchId: string;
  rulesetId: string;
  rulesetVersion: string;
  playerCount: number;
  kind: string;
  result: "win" | "loss" | "forfeit";
  tokensHome: number;
  captures: number;
  finishedAtMs: number;
}

export interface DirectoryUser {
  id: string;
  username: string;
  displayName: string;
  /** Moderation-safe profile photo URL. Null when absent or flagged. */
  avatarUrl: string | null;
}

export interface Suspension {
  userId: string;
  reason: string;
  suspendedBy: string | null;
  suspendedAtMs: number;
  untilAtMs: number | null;
}

export interface MatchListFilter {
  status?: MatchStatus | MatchStatus[];
  userId?: string;
  roomId?: string;
  tournamentId?: string;
  kind?: MatchKind;
  limit?: number;
}

export class SeatConflictError extends Error {}
export class DuplicateKeyError extends Error {}

/** Everything the Ludo services need from persistence. Implemented in-memory (tests/rehearsal) and on Supabase. */
export interface LudoStore {
  // settings
  getSettings(): Promise<LudoSettings>;
  updateSettings(patch: Partial<LudoSettings>, updatedBy: string): Promise<LudoSettings>;
  listSettingsAudit(limit: number): Promise<Array<{ id: number; changedBy: string | null; changedAtMs: number; before: unknown; after: unknown }>>;
  // identity
  resolveUsers(identifiers: string[]): Promise<DirectoryUser[]>;
  getUser(id: string): Promise<DirectoryUser | null>;
  getSuspension(userId: string): Promise<Suspension | null>;
  setSuspension(s: Suspension): Promise<void>;
  clearSuspension(userId: string): Promise<void>;
  // matches
  insertMatch(match: MatchRecord, players: MatchPlayerRecord[]): Promise<void>;
  getMatch(id: string): Promise<MatchRecord | null>;
  getPlayers(matchId: string): Promise<MatchPlayerRecord[]>;
  updatePlayer(matchId: string, seat: number, patch: Partial<MatchPlayerRecord>): Promise<void>;
  commitMatch(input: CommitInput): Promise<CommitResult>;
  listMatches(filter: MatchListFilter): Promise<MatchRecord[]>;
  listDueMatches(nowMs: number, limit: number): Promise<MatchRecord[]>;
  findActiveMatchForUser(userId: string): Promise<MatchRecord | null>;
  listEvents(matchId: string): Promise<Array<{ seq: number; type: string; actorUserId: string | null; payload: Record<string, unknown>; createdAtMs: number }>>;
  // queue
  insertTicket(t: QueueTicket): Promise<{ ticket: QueueTicket; inserted: boolean }>;
  getActiveTicket(userId: string): Promise<QueueTicket | null>;
  getTicket(id: string): Promise<QueueTicket | null>;
  updateTicket(id: string, patch: Partial<QueueTicket>): Promise<void>;
  expireTickets(nowMs: number): Promise<number>;
  claimQueue(rulesetId: RulesetId, version: string, count: number, matchId: string, nowMs: number): Promise<string[]>;
  countQueue(): Promise<Array<{ rulesetId: string; rulesetVersion: string; playerCount: number; queued: number }>>;
  // rooms
  insertRoom(r: RoomRecord): Promise<void>;
  getRoom(id: string): Promise<RoomRecord | null>;
  getRoomByCode(code: string): Promise<RoomRecord | null>;
  updateRoom(id: string, patch: Partial<RoomRecord>): Promise<RoomRecord>;
  claimRoomStatus(id: string, from: RoomStatus, to: RoomStatus): Promise<boolean>;
  listRooms(filter: { status?: RoomStatus; userId?: string; limit?: number; expiredBeforeMs?: number }): Promise<RoomRecord[]>;
  listSeats(roomId: string): Promise<RoomSeatRecord[]>;
  getSeat(roomId: string, userId: string): Promise<RoomSeatRecord | null>;
  insertSeat(s: RoomSeatRecord): Promise<void>;
  updateSeat(roomId: string, userId: string, patch: Partial<RoomSeatRecord>): Promise<void>;
  findActiveSeatForUser(userId: string): Promise<RoomSeatRecord | null>;
  upsertInvite(i: RoomInviteRecord): Promise<RoomInviteRecord>;
  getInvite(roomId: string, invitedUserId: string): Promise<RoomInviteRecord | null>;
  listInvites(roomId: string): Promise<RoomInviteRecord[]>;
  listInvitesForUser(userId: string): Promise<RoomInviteRecord[]>;
  updateInvite(id: string, patch: Partial<RoomInviteRecord>): Promise<void>;
  // tournaments
  insertTournament(t: TournamentRecord): Promise<void>;
  getTournament(id: string): Promise<TournamentRecord | null>;
  updateTournament(id: string, patch: Partial<TournamentRecord>): Promise<TournamentRecord>;
  claimTournamentStatus(id: string, from: TournamentStatus, to: TournamentStatus): Promise<boolean>;
  listTournaments(filter: { status?: TournamentStatus; userId?: string; limit?: number }): Promise<TournamentRecord[]>;
  upsertEntry(e: TournamentEntryRecord): Promise<void>;
  getEntry(tournamentId: string, userId: string): Promise<TournamentEntryRecord | null>;
  listEntries(tournamentId: string): Promise<TournamentEntryRecord[]>;
  listEntriesForUser(userId: string): Promise<TournamentEntryRecord[]>;
  updateEntry(tournamentId: string, userId: string, patch: Partial<TournamentEntryRecord>): Promise<void>;
  insertTables(tables: TournamentTableRecord[]): Promise<void>;
  listTables(tournamentId: string): Promise<TournamentTableRecord[]>;
  getTable(id: string): Promise<TournamentTableRecord | null>;
  getTableByMatch(matchId: string): Promise<TournamentTableRecord | null>;
  updateTable(id: string, patch: Partial<TournamentTableRecord>): Promise<void>;
  completeTableIfLive(id: string, patch: Pick<TournamentTableRecord, "winnerUserId" | "qualifierUserIds"> & Partial<Pick<TournamentTableRecord, "matchId">>): Promise<boolean>;
  populatePendingTable(id: string, patch: Pick<TournamentTableRecord, "playerIds" | "seatsExpected" | "winnerUserId" | "qualifierUserIds" | "readyDeadlineAtMs" | "status">): Promise<boolean>;
  claimTableStatus(id: string, from: TournamentTableRecord["status"], to: TournamentTableRecord["status"]): Promise<boolean>;
  // ledger
  insertRefIfAbsent(ref: LedgerRef): Promise<{ ref: LedgerRef; inserted: boolean }>;
  markRefPosted(key: string, txnId: string): Promise<void>;
  markRefFailed(key: string, error: string): Promise<void>;
  listRefs(scopeType: LedgerRef["scopeType"], scopeId: string): Promise<LedgerRef[]>;
  listRecentRefs(limit: number): Promise<LedgerRef[]>;
  // themes
  listThemes(activeOnly: boolean): Promise<ThemeRecord[]>;
  getTheme(id: string): Promise<ThemeRecord | null>;
  upsertTheme(t: ThemeRecord): Promise<void>;
  listOwnership(userId: string): Promise<OwnershipRecord[]>;
  upsertOwnership(o: OwnershipRecord): Promise<void>;
  deleteOwnership(userId: string, themeId: string): Promise<void>;
  insertPurchaseIfAbsent(p: PurchaseRecord): Promise<{ purchase: PurchaseRecord; inserted: boolean }>;
  updatePurchase(id: string, patch: Partial<PurchaseRecord>): Promise<void>;
  listPurchases(filter: { userId?: string; limit?: number }): Promise<PurchaseRecord[]>;
  getEquipped(userId: string): Promise<Record<string, string>>;
  setEquipped(userId: string, slots: Record<string, string>): Promise<void>;
  // stats
  bumpStats(input: { userId: string; rulesetId: RulesetId; won: boolean; forfeit: boolean; captures: number; tokensHome: number }): Promise<void>;
  bumpTournamentStats(userId: string, won: boolean): Promise<void>;
  getStats(userId: string): Promise<StatsRecord>;
  insertHistoryIfAbsent(h: HistoryRecord): Promise<boolean>;
  listHistory(userId: string, limit: number): Promise<HistoryRecord[]>;
}

export type ServiceResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; code: string; message: string; status: number };

export const fail = (status: number, code: string, message: string): { ok: false; code: string; message: string; status: number } => ({
  ok: false,
  code,
  message,
  status,
});

export type { LudoEvent, LudoState };
