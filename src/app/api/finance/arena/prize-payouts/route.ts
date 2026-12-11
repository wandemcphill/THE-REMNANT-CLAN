import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  buildArenaPrizePostPayload,
  canPostArenaPrizePayout,
  type ArenaPrizeAwaitingRow,
} from "@/lib/finance/arena-prize-desk";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: me } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };
  const denied = denyUnlessPrivilege(
    { userId: user?.id ?? null, role: (me as Profile | null)?.role },
    "platform_owner",
    { unauth: "Sign in required", forbid: "Owner only" }
  );
  return { denied, service: createServiceRoleClient() };
}

export async function GET() {
  const { denied, service } = await requireOwner();
  if (denied) return denied;
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const { data, error } = await service
    .from("trc_prize_funding_reserves")
    .select(
      "id, arena_match_id, event_id, required_prize_trc, reserved_trc, funding_status, created_at, match:trc_arena_matches!trc_prize_funding_reserves_arena_match_id_fkey(id, status, winner_user_id, game_type)"
    )
    .in("funding_status", ["prize_funded", "winners_verified"])
    .not("arena_match_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const awaiting: ArenaPrizeAwaitingRow[] = ((data as Array<Record<string, unknown>>) || []).map(
    (row) => {
      const match = (row.match as Record<string, unknown> | null) ?? null;
      return {
        reserveId: String(row.id),
        arenaMatchId: String(row.arena_match_id),
        eventId: row.event_id ? String(row.event_id) : null,
        fundingStatus: String(row.funding_status),
        requiredPrizeTrc: Number(row.required_prize_trc),
        reservedTrc: Number(row.reserved_trc),
        matchStatus: match?.status != null ? String(match.status) : null,
        winnerUserId: match?.winner_user_id != null ? String(match.winner_user_id) : null,
        gameType: match?.game_type != null ? String(match.game_type) : null,
        createdAt: row.created_at != null ? String(row.created_at) : null,
      };
    }
  );

  return NextResponse.json({ ok: true, awaiting });
}

export async function POST(request: Request) {
  const { denied, service } = await requireOwner();
  if (denied) return denied;
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  let body: {
    arenaMatchId?: string;
    winnerUserId?: string;
    eventId?: string | null;
    requiredPrizeTrc?: number;
    fundingStatus?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const arenaMatchId = body.arenaMatchId?.trim();
  if (!arenaMatchId) {
    return NextResponse.json({ error: "arenaMatchId required" }, { status: 400 });
  }

  // Load live truth from DB (do not trust client amounts alone).
  const { data: reserve, error: reserveErr } = await service
    .from("trc_prize_funding_reserves")
    .select(
      "id, arena_match_id, event_id, required_prize_trc, reserved_trc, funding_status, match:trc_arena_matches!trc_prize_funding_reserves_arena_match_id_fkey(id, status, winner_user_id)"
    )
    .eq("arena_match_id", arenaMatchId)
    .neq("funding_status", "cancelled_refunded")
    .maybeSingle();

  if (reserveErr) {
    return NextResponse.json({ error: reserveErr.message }, { status: 400 });
  }
  if (!reserve) {
    return NextResponse.json({ error: "Prize reserve not found for match" }, { status: 404 });
  }

  const match = (reserve.match as {
    winner_user_id?: string | null;
  } | null) ?? null;
  const winnerUserId =
    body.winnerUserId?.trim() ||
    (match?.winner_user_id ? String(match.winner_user_id) : null);
  const gate = canPostArenaPrizePayout({
    fundingStatus: String(reserve.funding_status),
    winnerUserId,
    requiredPrizeTrc: Number(reserve.required_prize_trc),
  });
  if (!gate.ok || !winnerUserId) {
    return NextResponse.json(
      { error: !gate.ok ? gate.reason : "winnerUserId required" },
      { status: 400 }
    );
  }

  const payload = buildArenaPrizePostPayload({
    arenaMatchId,
    eventId: reserve.event_id ? String(reserve.event_id) : body.eventId ?? null,
    winnerUserId,
    requiredPrizeTrc: Number(reserve.required_prize_trc),
  });

  const { data, error } = await service.rpc("trc_arena_post_winner_payouts", {
    p_payload: payload,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data });
}
