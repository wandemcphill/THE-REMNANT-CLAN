import type { RoomRecord, RoomStatus, RoomStore, SeatRecord } from "./types";

/** In-process RoomStore used by unit tests and local rehearsal. Mirrors the DB constraints. */
export class InMemoryRoomStore implements RoomStore {
  private rooms = new Map<string, RoomRecord>();
  private seats = new Map<string, SeatRecord>();

  private seatKey(roomId: string, userId: string) {
    return `${roomId}:${userId}`;
  }

  async createRoom(room: RoomRecord): Promise<RoomRecord> {
    for (const r of this.rooms.values()) {
      if (r.code === room.code) throw new Error("duplicate key value violates unique constraint (code)");
    }
    this.rooms.set(room.id, structuredClone(room));
    return structuredClone(room);
  }
  async getRoom(id: string) {
    const r = this.rooms.get(id);
    return r ? structuredClone(r) : null;
  }
  async getRoomByCode(code: string) {
    for (const r of this.rooms.values()) if (r.code === code) return structuredClone(r);
    return null;
  }
  async getRoomByMatchId(matchId: string) {
    for (const r of this.rooms.values()) if (r.matchId === matchId) return structuredClone(r);
    return null;
  }
  async updateRoom(id: string, patch: Partial<RoomRecord>) {
    const cur = this.rooms.get(id);
    if (!cur) throw new Error("room not found");
    const next = { ...cur, ...structuredClone(patch) };
    this.rooms.set(id, next);
    return structuredClone(next);
  }
  async claimRoomStatus(id: string, from: RoomStatus, to: RoomStatus) {
    const cur = this.rooms.get(id);
    if (!cur || cur.status !== from) return false;
    cur.status = to;
    return true;
  }
  async listOpenPublicRooms(limit: number, nowMs: number) {
    return [...this.rooms.values()]
      .filter((r) => r.visibility === "public" && r.status === "lobby" && r.expiresAtMs > nowMs)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }
  async listRoomsByStatus(status: RoomStatus, limit: number) {
    return [...this.rooms.values()]
      .filter((r) => r.status === status)
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }
  async listSeats(roomId: string) {
    return [...this.seats.values()]
      .filter((s) => s.roomId === roomId && s.leftAtMs === null)
      .sort((a, b) => a.seat - b.seat)
      .map((s) => structuredClone(s));
  }
  async getSeat(roomId: string, userId: string) {
    const s = this.seats.get(this.seatKey(roomId, userId));
    return s ? structuredClone(s) : null;
  }
  async insertSeat(seat: SeatRecord) {
    const taken = [...this.seats.values()].some(
      (s) => s.roomId === seat.roomId && s.seat === seat.seat && s.leftAtMs === null
    );
    if (taken) throw new Error("duplicate key value violates unique constraint (room_id, seat)");
    this.seats.set(this.seatKey(seat.roomId, seat.userId), structuredClone(seat));
    return structuredClone(seat);
  }
  async updateSeat(roomId: string, userId: string, patch: Partial<SeatRecord>) {
    const cur = this.seats.get(this.seatKey(roomId, userId));
    if (!cur) throw new Error("seat not found");
    const next = { ...cur, ...structuredClone(patch) };
    this.seats.set(this.seatKey(roomId, userId), next);
    return structuredClone(next);
  }
  async findActiveSeatForUser(userId: string) {
    for (const s of this.seats.values()) {
      if (s.userId !== userId || s.leftAtMs !== null) continue;
      const room = this.rooms.get(s.roomId);
      if (room && (room.status === "lobby" || room.status === "starting" || room.status === "in_progress")) {
        return structuredClone(s);
      }
    }
    return null;
  }
}
