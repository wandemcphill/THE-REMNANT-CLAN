import type {
  CompletionObjective,
  EconomyMode,
  PrizeStructure,
} from "@/lib/games/property-tycoon/types";

export type RoomVisibility = "public" | "private" | "invite";
export type RoomStatus = "lobby" | "starting" | "in_progress" | "completed" | "cancelled";

export interface RoomRecord {
  id: string;
  code: string;
  hostUserId: string;
  visibility: RoomVisibility;
  mode: EconomyMode;
  objective: CompletionObjective;
  prizeStructure: PrizeStructure;
  durationSec: number;
  turnTimerSec: number;
  seasonIntervalSec: number;
  entryTrc: number;
  minPlayers: number;
  maxPlayers: number;
  status: RoomStatus;
  matchId: string | null;
  tournamentId: string | null;
  invitedUserIds: string[];
  createdAtMs: number;
  startedAtMs: number | null;
  expiresAtMs: number;
  /** Set once real-value settlement (or a no-stake completion) has been finalised. */
  settledAtMs: number | null;
}

export interface SeatRecord {
  roomId: string;
  userId: string;
  seat: number;
  displayName: string;
  ready: boolean;
  connected: boolean;
  forfeited: boolean;
  entryPosted: boolean;
  lastHeartbeatMs: number;
  /** SHA-256 hex of the server-issued seat token. The token itself is never stored. */
  sessionTokenHash: string | null;
  sessionExpiresMs: number | null;
  joinedAtMs: number;
  leftAtMs: number | null;
}

export interface TournamentTableRecord {
  id: string;
  tournamentId: string;
  roundNumber: number;
  tableNumber: number;
  playerIds: string[];
  advancingCount: number;
  roomId: string | null;
  arenaMatchId: string | null;
  status: "pending" | "live" | "completed";
  advancedUserIds: string[];
  isFinal?: boolean;
}

/** Public, secret-free view of a room (hash/token fields never leave the server). */
export interface PublicRoomView {
  id: string;
  code: string | null;
  hostUserId: string;
  visibility: RoomVisibility;
  mode: EconomyMode;
  objective: CompletionObjective;
  prizeStructure: PrizeStructure;
  durationSec: number;
  turnTimerSec: number;
  entryTrc: number;
  minPlayers: number;
  maxPlayers: number;
  status: RoomStatus;
  matchId: string | null;
  tournamentId: string | null;
  seats: { userId: string; seat: number; displayName: string; ready: boolean; connected: boolean }[];
}

export interface RoomStore {
  createRoom(room: RoomRecord): Promise<RoomRecord>;
  getRoom(id: string): Promise<RoomRecord | null>;
  getRoomByCode(code: string): Promise<RoomRecord | null>;
  getRoomByMatchId(matchId: string): Promise<RoomRecord | null>;
  updateRoom(id: string, patch: Partial<RoomRecord>): Promise<RoomRecord>;
  /** Atomic compare-and-set on status. Returns true only for the single caller that won. */
  claimRoomStatus(id: string, from: RoomStatus, to: RoomStatus): Promise<boolean>;
  listOpenPublicRooms(limit: number, nowMs: number): Promise<RoomRecord[]>;
  listRoomsByStatus(status: RoomStatus, limit: number): Promise<RoomRecord[]>;
  listSeats(roomId: string): Promise<SeatRecord[]>;
  getSeat(roomId: string, userId: string): Promise<SeatRecord | null>;
  insertSeat(seat: SeatRecord): Promise<SeatRecord>;
  updateSeat(roomId: string, userId: string, patch: Partial<SeatRecord>): Promise<SeatRecord>;
  /** Active (not left) seat of the user in a lobby/in-progress room, if any. */
  findActiveSeatForUser(userId: string): Promise<SeatRecord | null>;
}
