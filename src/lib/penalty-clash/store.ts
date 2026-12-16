/**
 * Persistence port for Penalty Clash. Two implementations exist:
 *  - `supabase-store.ts`: production (service-role client; money paths go through the `trc_pc_*_paid` RPCs).
 *  - `memory-store.ts`: unit tests and the local rehearsal runtime (never used when TRC_ARENA_DB_ENABLED=1).
 */

import type {
  BallSkinId,
  CareerFormat,
  CharacterAppearance,
  CustomBallConfig,
  StadiumEnvironmentConfig,
  TeamRoster,
  TournamentFormat,
} from "./game-types";
import type {
  PcCareerIdentity,
  PcCareerSession,
  PcFinalizePayload,
  PcFixture,
  PcInvite,
  PcInviteStatus,
  PcLeaderboardEntry,
  PcLeaderboardMetric,
  PcLineup,
  PcMatchSummary,
  PcPaidResult,
  PcProfileRef,
  PcRoom,
  PcRoomConfig,
  PcRoomStatus,
  PcSettings,
  PcStatsRow,
  PcStoredCharacter,
  PcTournament,
  PcTournamentEntry,
  PcTournamentStatus,
  PcTrophy,
} from "./types";

export type PcQueueResult =
  | { status: "idle" }
  | { status: "waiting" }
  | { status: "matched"; matchId: string; homeUserId: string; awayUserId: string };

export interface PcPaidArgs {
  userId: string;
  idempotencyKey: string;
  confirm: boolean;
  expectedAmount: number;
}

export interface PcRoomPatch {
  guestUserId?: string | null;
  status?: PcRoomStatus;
  hostReady?: boolean;
  guestReady?: boolean;
  arenaMatchId?: string | null;
}

export interface PcStore {
  // settings
  getSettings(): Promise<PcSettings>;
  updateSettings(patch: Partial<PcSettings>, adminUserId: string): Promise<PcSettings>;

  // identities / social
  getProfiles(ids: string[]): Promise<PcProfileRef[]>;
  findProfilesByUsername(usernames: string[]): Promise<PcProfileRef[]>;
  isBlockedEitherWay(a: string, b: string): Promise<boolean>;
  listMutualFollows(userId: string, limit: number): Promise<PcProfileRef[]>;

  // team setup
  getActiveLineup(userId: string): Promise<PcLineup | null>;
  saveLineup(
    userId: string,
    input: {
      roster: TeamRoster;
      environment: StadiumEnvironmentConfig;
      ballSkin: BallSkinId;
      customBall: CustomBallConfig | null;
    },
  ): Promise<PcLineup>;
  listCharacters(userId: string): Promise<PcStoredCharacter[]>;
  saveCharacter(userId: string, characterId: string, kind: "shooter" | "goalkeeper", appearance: CharacterAppearance): Promise<void>;
  deleteCharacter(userId: string, characterId: string): Promise<void>;
  getCareerIdentity(userId: string): Promise<PcCareerIdentity | null>;
  saveCareerIdentity(identity: PcCareerIdentity): Promise<void>;

  // paid operations (atomic debit + resource creation; idempotent by key)
  hasActiveSeasonPass(userId: string, days: number): Promise<boolean>;
  /** Ordinary spendable TRC Coin balance (display only; the paid RPCs re-check under a row lock). */
  getSpendableBalance(userId: string): Promise<number>;
  createRoomPaid(args: PcPaidArgs & { room: { name: string; config: PcRoomConfig } }): Promise<PcPaidResult>;
  createTournamentPaid(
    args: PcPaidArgs & {
      tournament: {
        name: string;
        description: string;
        visibility: "public" | "private";
        format: TournamentFormat;
        maxEntries: number;
        penaltiesPerTeam: number;
        environment: StadiumEnvironmentConfig;
        ballSkin: BallSkinId;
        edition: string;
        organiserPlays: boolean;
        organiserTeamName: string;
      };
    },
  ): Promise<PcPaidResult>;
  startCareerPaid(
    args: PcPaidArgs & {
      career: { format: CareerFormat; config: Record<string, unknown>; targetAttempts: number; matchId: string };
    },
  ): Promise<PcPaidResult>;

  // rooms + invites
  getRoom(id: string): Promise<PcRoom | null>;
  getRoomByCode(code: string): Promise<PcRoom | null>;
  listRoomsForUser(userId: string, limit: number): Promise<PcRoom[]>;
  /** Compare-and-set style: only applies when the room is currently in one of `expectStatus`. */
  updateRoom(id: string, patch: PcRoomPatch, expectStatus?: PcRoomStatus[]): Promise<PcRoom | null>;
  createInvite(roomId: string, fromUserId: string, toUserId: string): Promise<PcInvite>;
  getInvite(id: string): Promise<PcInvite | null>;
  listInvitesForUser(userId: string): Promise<PcInvite[]>;
  listInvitesForRoom(roomId: string): Promise<PcInvite[]>;
  updateInvite(id: string, status: PcInviteStatus): Promise<PcInvite | null>;
  expireDueRooms(nowIso: string): Promise<number>;

  // matches / career
  finalizeMatch(payload: PcFinalizePayload): Promise<{ finalized: boolean; already: boolean }>;
  listMatchesForUser(userId: string, limit: number): Promise<PcMatchSummary[]>;
  listCareerSessions(userId: string, limit: number): Promise<PcCareerSession[]>;
  getCareerSession(id: string): Promise<PcCareerSession | null>;

  // tournaments
  getTournament(id: string): Promise<PcTournament | null>;
  getTournamentByCode(code: string): Promise<PcTournament | null>;
  listTournaments(opts: { userId?: string; status?: PcTournamentStatus[]; limit: number }): Promise<PcTournament[]>;
  listEntries(tournamentId: string): Promise<PcTournamentEntry[]>;
  addEntry(tournamentId: string, userId: string, teamName: string): Promise<boolean>;
  removeEntry(tournamentId: string, userId: string): Promise<void>;
  setTournamentStatus(id: string, status: PcTournamentStatus, expect: PcTournamentStatus[]): Promise<boolean>;
  /** Atomic + idempotent: cancels a tournament still in registration and returns the creation fee exactly once. */
  cancelTournament(
    tournamentId: string,
    organiserUserId: string,
  ): Promise<{ cancelled: boolean; already: boolean; refunded: boolean; amount: number }>;
  upsertFixtures(tournamentId: string, fixtures: PcFixture[]): Promise<void>;
  seedEntries(tournamentId: string, order: string[]): Promise<void>;
  listFixtures(tournamentId: string): Promise<PcFixture[]>;
  updateFixture(tournamentId: string, fixtureKey: string, patch: Partial<PcFixture>, expectStatus?: PcFixture["status"][]): Promise<PcFixture | null>;
  /** Atomic: the arena match id is only issued (launch=true) once BOTH fixture players have checked in. */
  checkinFixture(
    tournamentId: string,
    fixtureKey: string,
    userId: string,
  ): Promise<{ status: "ready" | "live"; launch: boolean; arenaMatchId: string | null; checkins: string[] }>;
  completeTournament(input: {
    tournamentId: string;
    championUserId: string;
    runnerUpUserId: string | null;
    finalScore: string;
  }): Promise<{ completed: boolean; already: boolean }>;

  // quick-match queue (free, human versus human)
  queueJoin(userId: string): Promise<PcQueueResult>;
  /** Waiting / matched (one-shot: consumes the assignment) / idle. */
  queueStatus(userId: string): Promise<PcQueueResult>;
  queueLeave(userId: string): Promise<boolean>;

  // records
  listTrophies(userId: string): Promise<PcTrophy[]>;
  listStats(userId: string): Promise<PcStatsRow[]>;
  leaderboard(metric: PcLeaderboardMetric, limit: number): Promise<PcLeaderboardEntry[]>;
}
