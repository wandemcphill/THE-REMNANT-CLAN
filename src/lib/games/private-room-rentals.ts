import { createServiceRoleClient } from "@/lib/automation-auth";

export type RentableGame = "whot" | "scrabble" | "checkers";
export type RentalDurationHours = 24 | 48;

export const PRIVATE_ROOM_RENT_TRC: Record<RentalDurationHours, number> = {
  24: 200,
  48: 300,
};

export interface RoomRentalInput {
  game: RentableGame;
  roomId: string;
  hostUserId: string;
  durationHours: RentalDurationHours;
}

export interface RoomRentalGateway {
  hold(input: RoomRentalInput): Promise<{ amountTrc: number; expiresAt: number }>;
  settle(game: RentableGame, roomId: string): Promise<void>;
  refund(game: RentableGame, roomId: string): Promise<void>;
  reconcileActive?(): Promise<void>;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) return (value[0] ?? {}) as Record<string, unknown>;
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

async function callRpc(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const db = createServiceRoleClient();
  if (!db) throw new Error("Private room rentals require the Supabase service role.");
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message || "Room rental ledger operation failed.");
  const row = asRecord(data);
  if (row.ok === false) throw new Error(typeof row.error === "string" ? row.error : "Room rental ledger operation failed.");
  return row;
}

/** Used by persistent runtimes. Every movement is recorded in the TRC Coin ledger RPC. */
export const supabaseRoomRentalGateway: RoomRentalGateway = {
  async hold(input) {
    const result = await callRpc("trc_game_room_rent_hold", {
      p_game: input.game,
      p_room_id: input.roomId,
      p_host_user_id: input.hostUserId,
      p_duration_hours: input.durationHours,
    });
    const amount = Number(result.amount_trc);
    const expiresAt = typeof result.expires_at === "string" ? Date.parse(result.expires_at) : Number(result.expires_at);
    if (!Number.isFinite(amount) || amount !== PRIVATE_ROOM_RENT_TRC[input.durationHours] || !Number.isFinite(expiresAt)) {
      throw new Error("The room rental service returned an invalid receipt.");
    }
    return { amountTrc: amount, expiresAt };
  },
  async settle(game, roomId) {
    await callRpc("trc_game_room_rent_settle", { p_game: game, p_room_id: roomId });
  },
  async refund(game, roomId) {
    await callRpc("trc_game_room_rent_refund", { p_game: game, p_room_id: roomId });
  },
  async reconcileActive() {
    const db = createServiceRoleClient();
    if (!db) throw new Error("Private room rentals require the Supabase service role.");
    const { data, error } = await db.from("trc_game_room_rentals")
      .select("game,room_id,expires_at")
      .eq("status", "held")
      .limit(200);
    if (error) throw new Error(error.message || "Could not reconcile room rentals.");
    for (const rental of data ?? []) {
      const game = rental.game as RentableGame;
      let status: string | null = null;
      let matchId: string | null = null;
      if (game === "whot") {
        const { data: room, error: roomError } = await db.from("trc_whot_rooms").select("status,match_id,games_played").eq("id", rental.room_id).maybeSingle();
        if (roomError) throw new Error(roomError.message);
        status = room?.status ?? null;
        const { data: priorMatch, error: matchError } = await db.from("trc_whot_matches")
          .select("id")
          .eq("room_id", rental.room_id)
          .limit(1)
          .maybeSingle();
        if (matchError) throw new Error(matchError.message);
        matchId = typeof room?.match_id === "string"
          ? room.match_id
          : (typeof priorMatch?.id === "string" ? priorMatch.id : (Number(room?.games_played ?? 0) > 0 ? "completed-match" : null));
      } else {
        const { data: room, error: roomError } = await db.from("trc_board_rooms").select("status,match_id").eq("id", rental.room_id).eq("game", game).maybeSingle();
        if (roomError) throw new Error(roomError.message);
        status = room?.status ?? null;
        const { data: priorMatch, error: matchError } = await db.from("trc_board_matches")
          .select("id")
          .eq("room_id", rental.room_id)
          .eq("game", game)
          .limit(1)
          .maybeSingle();
        if (matchError) throw new Error(matchError.message);
        matchId = typeof room?.match_id === "string" ? room.match_id : (typeof priorMatch?.id === "string" ? priorMatch.id : null);
      }
      // A match id means the room was successfully started even if its room row has since
      // moved to "completed". Its host rent must settle, never be refunded by reconciliation.
      if (matchId || status === "live" || status === "in_progress") {
        await supabaseRoomRentalGateway.settle(game, rental.room_id);
      } else if (status === null || status === "cancelled" || status === "completed" || Date.parse(String(rental.expires_at)) <= Date.now()) {
        await supabaseRoomRentalGateway.refund(game, rental.room_id);
      }
    }
  },
};

/** Free-play unit tests and rehearsal mode never touch wallets. */
export const noOpRoomRentalGateway: RoomRentalGateway = {
  async hold(input) {
    return {
      amountTrc: PRIVATE_ROOM_RENT_TRC[input.durationHours],
      expiresAt: Date.now() + input.durationHours * 60 * 60_000,
    };
  },
  async settle() {},
  async refund() {},
};
