import { createServiceRoleClient } from "@/lib/automation-auth";
import type { TournamentEntry, TournamentStore, TycoonTournament } from "./tournament-service";
import type { TournamentTableRecord } from "./types";

type Row = Record<string, unknown>;

function db() {
  const c = createServiceRoleClient();
  if (!c) throw new Error("Supabase service-role configuration is missing for Property Tycoon tournaments.");
  return c;
}

function ok<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

async function tournamentFromRow(row: Row): Promise<TycoonTournament> {
  const meta = ok(
    await db().from("trc_property_tournament_meta").select("*").eq("tournament_id", row.id as string).maybeSingle()
  ) as Row | null;
  return {
    id: row.id as string,
    title: row.title as string,
    status: row.status as TycoonTournament["status"],
    maxEntrants: (meta?.max_entrants as number | undefined) ?? 32,
    createdBy: (row.created_by as string | null) ?? "",
    currentRound: (meta?.current_round as number | undefined) ?? 0,
    finalRanking: (meta?.final_ranking as string[] | null | undefined) ?? null,
  };
}

function tableFromRow(r: Row): TournamentTableRecord {
  return {
    id: r.id as string,
    tournamentId: r.tournament_id as string,
    roundNumber: r.round_number as number,
    tableNumber: r.table_number as number,
    playerIds: r.player_ids as string[],
    advancingCount: r.advancing_count as number,
    roomId: (r.room_id as string | null) ?? null,
    arenaMatchId: (r.arena_match_id as string | null) ?? null,
    status: r.status as TournamentTableRecord["status"],
    advancedUserIds: (r.advanced_user_ids as string[] | null) ?? [],
  };
}

/** Maps the tournament service onto the existing trc_tournament_* tables plus the tycoon table/meta tables. */
export const supabaseTournamentStore: TournamentStore = {
  async createTournament(t) {
    const row = ok(
      await db()
        .from("trc_tournaments")
        .insert({
          id: t.id,
          slug: `property-tycoon-${t.id.slice(0, 8)}`,
          title: t.title,
          game_type: "property_tycoon",
          format: "hybrid_heats",
          status: t.status,
          created_by: t.createdBy || null,
        })
        .select("*")
        .single()
    ) as Row;
    ok(
      await db().from("trc_property_tournament_meta").insert({ tournament_id: t.id, max_entrants: t.maxEntrants, current_round: 0 }).select("tournament_id").single()
    );
    return tournamentFromRow(row);
  },
  async getTournament(id) {
    const row = ok(await db().from("trc_tournaments").select("*").eq("id", id).eq("game_type", "property_tycoon").maybeSingle()) as Row | null;
    return row ? tournamentFromRow(row) : null;
  },
  async updateTournament(id, patch) {
    if (patch.status || patch.title) {
      ok(await db().from("trc_tournaments").update({ ...(patch.status ? { status: patch.status } : {}), ...(patch.title ? { title: patch.title } : {}) }).eq("id", id).select("id").single());
    }
    const metaPatch: Row = {};
    if (patch.currentRound !== undefined) metaPatch.current_round = patch.currentRound;
    if (patch.finalRanking !== undefined) metaPatch.final_ranking = patch.finalRanking;
    if (patch.maxEntrants !== undefined) metaPatch.max_entrants = patch.maxEntrants;
    if (Object.keys(metaPatch).length) {
      ok(await db().from("trc_property_tournament_meta").update(metaPatch).eq("tournament_id", id).select("tournament_id").single());
    }
    const row = ok(await db().from("trc_tournaments").select("*").eq("id", id).single()) as Row;
    return tournamentFromRow(row);
  },
  async listEntries(tournamentId) {
    const rows = ok(await db().from("trc_tournament_entries").select("*").eq("tournament_id", tournamentId).order("seed", { ascending: true })) as Row[] | null;
    return (rows ?? []).map(
      (r): TournamentEntry => ({
        tournamentId,
        userId: r.user_id as string,
        seed: (r.seed as number | null) ?? 0,
        status: (["registered", "active", "eliminated", "winner"].includes(r.status as string) ? r.status : "registered") as TournamentEntry["status"],
      })
    );
  },
  async addEntry(e) {
    ok(await db().from("trc_tournament_entries").insert({ tournament_id: e.tournamentId, user_id: e.userId, seed: e.seed, status: e.status }).select("id").single());
    return e;
  },
  async updateEntry(tournamentId, userId, patch) {
    const row: Row = {};
    if (patch.status) row.status = patch.status;
    if (patch.seed !== undefined) row.seed = patch.seed;
    ok(await db().from("trc_tournament_entries").update(row).eq("tournament_id", tournamentId).eq("user_id", userId).select("id").maybeSingle());
  },
  async listTables(tournamentId) {
    const rows = ok(
      await db().from("trc_property_tournament_tables").select("*").eq("tournament_id", tournamentId).order("round_number").order("table_number")
    ) as Row[] | null;
    return (rows ?? []).map(tableFromRow);
  },
  async insertTable(t) {
    // Stage (heats/final) + one bracket fixture per table so existing tournament views keep working.
    const stageOrder = t.roundNumber;
    let stage = ok(
      await db().from("trc_tournament_stages").select("id").eq("tournament_id", t.tournamentId).eq("stage_order", stageOrder).maybeSingle()
    ) as { id: string } | null;
    if (!stage) {
      stage = ok(
        await db()
          .from("trc_tournament_stages")
          .insert({
            tournament_id: t.tournamentId,
            stage_order: stageOrder,
            title: t.isFinal ? "Grand Final Table" : `Round ${t.roundNumber} Tables`,
            format: t.isFinal ? "final" : "heats",
            heat_size: t.isFinal ? null : 4,
            advancing_per_heat: t.isFinal ? null : t.advancingCount,
            status: "live",
          })
          .select("id")
          .single()
      ) as { id: string };
    }
    const fixture = ok(
      await db()
        .from("trc_tournament_fixtures")
        .insert({
          tournament_id: t.tournamentId,
          stage_id: stage.id,
          match_key: `r${t.roundNumber}t${t.tableNumber}`,
          round_number: t.roundNumber,
          slot_a_user_id: t.playerIds[0] ?? null,
          slot_b_user_id: t.playerIds[1] ?? null,
          status: "ready",
        })
        .select("id")
        .single()
    ) as { id: string };
    const row = ok(
      await db()
        .from("trc_property_tournament_tables")
        .insert({
          id: t.id,
          tournament_id: t.tournamentId,
          stage_id: stage.id,
          fixture_id: fixture.id,
          round_number: t.roundNumber,
          table_number: t.tableNumber,
          player_ids: t.playerIds,
          advancing_count: t.advancingCount,
          room_id: t.roomId,
          status: t.status,
        })
        .select("*")
        .single()
    ) as Row;
    return tableFromRow(row);
  },
  async updateTable(id, patch) {
    const row: Row = {};
    if (patch.status) row.status = patch.status;
    if (patch.arenaMatchId !== undefined) row.arena_match_id = patch.arenaMatchId;
    if (patch.advancedUserIds) row.advanced_user_ids = patch.advancedUserIds;
    if (patch.roomId !== undefined) row.room_id = patch.roomId;
    const updated = ok(await db().from("trc_property_tournament_tables").update(row).eq("id", id).select("*").single()) as Row;
    if (patch.status === "completed" && updated.fixture_id) {
      await db()
        .from("trc_tournament_fixtures")
        .update({
          status: "completed",
          winner_user_id: ((updated.advanced_user_ids as string[] | null) ?? [])[0] ?? null,
          arena_match_id: (updated.arena_match_id as string | null) ?? null,
        })
        .eq("id", updated.fixture_id as string);
    }
  },
  async listLiveTournaments() {
    const rows = ok(
      await db().from("trc_tournaments").select("*").eq("game_type", "property_tycoon").eq("status", "live")
    ) as Row[] | null;
    return Promise.all((rows ?? []).map(tournamentFromRow));
  },
};
