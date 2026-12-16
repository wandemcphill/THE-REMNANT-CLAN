import { createServiceRoleClient } from "@/lib/automation-auth";
import type { RoomRecord, RoomStatus, RoomStore, SeatRecord } from "./types";

type Row = Record<string, unknown>;

function client() {
  const c = createServiceRoleClient();
  if (!c) throw new Error("Supabase service-role configuration is missing for Property Tycoon.");
  return c;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const ms = (v: unknown): number | null => (typeof v === "string" ? Date.parse(v) : null);

function roomFromRow(r: Row): RoomRecord {
  return {
    id: r.id as string,
    code: r.code as string,
    hostUserId: r.host_user_id as string,
    visibility: r.visibility as RoomRecord["visibility"],
    mode: r.mode as RoomRecord["mode"],
    objective: r.objective as RoomRecord["objective"],
    prizeStructure: r.prize_structure as RoomRecord["prizeStructure"],
    durationSec: r.duration_sec as number,
    turnTimerSec: r.turn_timer_sec as number,
    seasonIntervalSec: r.season_interval_sec as number,
    entryTrc: r.entry_trc as number,
    minPlayers: r.min_players as number,
    maxPlayers: r.max_players as number,
    status: r.status as RoomStatus,
    matchId: (r.match_id as string | null) ?? null,
    tournamentId: (r.tournament_id as string | null) ?? null,
    invitedUserIds: (r.invited_user_ids as string[] | null) ?? [],
    createdAtMs: ms(r.created_at) ?? 0,
    startedAtMs: ms(r.started_at),
    expiresAtMs: ms(r.expires_at) ?? 0,
    settledAtMs: ms(r.settled_at),
  };
}

function roomToRow(p: Partial<RoomRecord>): Row {
  const row: Row = {};
  const map: [keyof RoomRecord, string][] = [
    ["id", "id"], ["code", "code"], ["hostUserId", "host_user_id"], ["visibility", "visibility"], ["mode", "mode"],
    ["objective", "objective"], ["prizeStructure", "prize_structure"], ["durationSec", "duration_sec"],
    ["turnTimerSec", "turn_timer_sec"], ["seasonIntervalSec", "season_interval_sec"], ["entryTrc", "entry_trc"],
    ["minPlayers", "min_players"], ["maxPlayers", "max_players"], ["status", "status"], ["matchId", "match_id"],
    ["tournamentId", "tournament_id"], ["invitedUserIds", "invited_user_ids"],
  ];
  for (const [k, col] of map) if (k in p) row[col] = p[k];
  if ("createdAtMs" in p) row.created_at = iso(p.createdAtMs ?? null);
  if ("startedAtMs" in p) row.started_at = iso(p.startedAtMs ?? null);
  if ("expiresAtMs" in p) row.expires_at = iso(p.expiresAtMs ?? null);
  if ("settledAtMs" in p) row.settled_at = iso(p.settledAtMs ?? null);
  return row;
}

function seatFromRow(r: Row): SeatRecord {
  return {
    roomId: r.room_id as string,
    userId: r.user_id as string,
    seat: r.seat as number,
    displayName: r.display_name as string,
    ready: r.ready as boolean,
    connected: r.connected as boolean,
    forfeited: r.forfeited as boolean,
    entryPosted: r.entry_posted as boolean,
    lastHeartbeatMs: ms(r.last_heartbeat_at) ?? 0,
    sessionTokenHash: (r.session_token_hash as string | null) ?? null,
    sessionExpiresMs: ms(r.session_expires_at),
    joinedAtMs: ms(r.joined_at) ?? 0,
    leftAtMs: ms(r.left_at),
  };
}

function seatToRow(p: Partial<SeatRecord>): Row {
  const row: Row = {};
  const map: [keyof SeatRecord, string][] = [
    ["roomId", "room_id"], ["userId", "user_id"], ["seat", "seat"], ["displayName", "display_name"], ["ready", "ready"],
    ["connected", "connected"], ["forfeited", "forfeited"], ["entryPosted", "entry_posted"],
    ["sessionTokenHash", "session_token_hash"],
  ];
  for (const [k, col] of map) if (k in p) row[col] = p[k];
  if ("lastHeartbeatMs" in p) row.last_heartbeat_at = iso(p.lastHeartbeatMs ?? null);
  if ("sessionExpiresMs" in p) row.session_expires_at = iso(p.sessionExpiresMs ?? null);
  if ("joinedAtMs" in p) row.joined_at = iso(p.joinedAtMs ?? null);
  if ("leftAtMs" in p) row.left_at = iso(p.leftAtMs ?? null);
  return row;
}

function check(res: { data: unknown; error: { message: string } | null }): unknown {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export const supabaseRoomStore: RoomStore = {
  async createRoom(room) {
    const data = check(await client().from("trc_property_rooms").insert(roomToRow(room)).select("*").single());
    return roomFromRow(data as Row);
  },
  async getRoom(id) {
    const data = check(await client().from("trc_property_rooms").select("*").eq("id", id).maybeSingle());
    return data ? roomFromRow(data as Row) : null;
  },
  async getRoomByCode(code) {
    const data = check(await client().from("trc_property_rooms").select("*").eq("code", code).maybeSingle());
    return data ? roomFromRow(data as Row) : null;
  },
  async getRoomByMatchId(matchId) {
    const data = check(await client().from("trc_property_rooms").select("*").eq("match_id", matchId).maybeSingle());
    return data ? roomFromRow(data as Row) : null;
  },
  async updateRoom(id, patch) {
    const row = { ...roomToRow(patch), updated_at: new Date().toISOString() };
    const data = check(await client().from("trc_property_rooms").update(row).eq("id", id).select("*").single());
    return roomFromRow(data as Row);
  },
  async claimRoomStatus(id, from, to) {
    const { data, error } = await client()
      .from("trc_property_rooms")
      .update({ status: to, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", from)
      .select("id");
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length === 1;
  },
  async listOpenPublicRooms(limit, nowMs) {
    const data = check(
      await client()
        .from("trc_property_rooms")
        .select("*")
        .eq("visibility", "public")
        .eq("status", "lobby")
        .gt("expires_at", new Date(nowMs).toISOString())
        .order("created_at", { ascending: false })
        .limit(limit)
    );
    return ((data ?? []) as Row[]).map(roomFromRow);
  },
  async listRoomsByStatus(status, limit) {
    const data = check(
      await client().from("trc_property_rooms").select("*").eq("status", status).order("created_at", { ascending: true }).limit(limit)
    );
    return ((data ?? []) as Row[]).map(roomFromRow);
  },
  async listSeats(roomId) {
    const data = check(
      await client().from("trc_property_room_seats").select("*").eq("room_id", roomId).is("left_at", null).order("seat", { ascending: true })
    );
    return ((data ?? []) as Row[]).map(seatFromRow);
  },
  async getSeat(roomId, userId) {
    const data = check(
      await client().from("trc_property_room_seats").select("*").eq("room_id", roomId).eq("user_id", userId).maybeSingle()
    );
    return data ? seatFromRow(data as Row) : null;
  },
  async insertSeat(seat) {
    const data = check(await client().from("trc_property_room_seats").insert(seatToRow(seat)).select("*").single());
    return seatFromRow(data as Row);
  },
  async updateSeat(roomId, userId, patch) {
    const data = check(
      await client().from("trc_property_room_seats").update(seatToRow(patch)).eq("room_id", roomId).eq("user_id", userId).select("*").single()
    );
    return seatFromRow(data as Row);
  },
  async findActiveSeatForUser(userId) {
    const seats = check(
      await client().from("trc_property_room_seats").select("*").eq("user_id", userId).is("left_at", null)
    ) as Row[] | null;
    for (const s of seats ?? []) {
      const room = check(
        await client().from("trc_property_rooms").select("status").eq("id", s.room_id as string).maybeSingle()
      ) as { status: string } | null;
      if (room && ["lobby", "starting", "in_progress"].includes(room.status)) return seatFromRow(s);
    }
    return null;
  },
};
