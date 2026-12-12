import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { buildAccomplishmentShareTargets } from "@/lib/accomplishments/accomplishment-service";
import { formatGameLabel } from "@/lib/accomplishments/card-renderer";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
} from "@/lib/arena/http-handlers";
import { ArenaMatchCoordinator } from "@/lib/arena/match-orchestrator";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { extractArenaWinnerUserId } from "@/lib/monetization/arena-prize-ledger";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const matchId = typeof body?.matchId === "string" ? body.matchId.trim() : "";
  if (!matchId) {
    return NextResponse.json({ error: "matchId is required" }, { status: 400 });
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json(
      { error: "Accomplishment service unavailable" },
      { status: 503 },
    );
  }

  const { data: ownerProf } = await svc
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  const username = ownerProf?.username ?? "player";
  const requestOrigin = new URL(request.url).origin;
  const origin = process.env.NEXT_PUBLIC_SITE_URL || requestOrigin;

  // Return existing verified accomplishment if already minted for this match & user
  const { data: existingList } = await svc
    .from("trc_accomplishments")
    .select("*")
    .eq("user_id", user.id)
    .eq("verified_source_type", "arena_match")
    .eq("verified_source_id", matchId)
    .limit(1);

  if (existingList && existingList.length > 0) {
    const existing = existingList[0];
    return NextResponse.json({
      ok: true,
      accomplishment: existing,
      shareTargets: buildAccomplishmentShareTargets({
        slug: existing.share_slug,
        title: existing.title,
        username,
        origin,
      }),
    });
  }

  let matchRecord;
  try {
    matchRecord = await getRuntimeArenaService().getMatchRecord(matchId);
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }

  if (!matchRecord) {
    return NextResponse.json({ error: "Match not found" }, { status: 404 });
  }
  if (matchRecord.status !== "completed") {
    return NextResponse.json(
      { error: "Only verified completed matches can be shared as accomplishments" },
      { status: 409 },
    );
  }
  if (
    matchRecord.engine.gameType === "chase" &&
    (matchRecord.engine.state.isPractice ||
      matchRecord.engine.state.mode === "chase_solo_practice" ||
      !matchRecord.engine.state.isRanked)
  ) {
    return NextResponse.json(
      { error: "Unranked solo practice matches cannot mint verified competitive win cards" },
      { status: 409 },
    );
  }

  const coord = new ArenaMatchCoordinator(
    matchRecord.engine,
    matchRecord.events,
    matchRecord.broadcastDelayMs,
    matchRecord.status,
  );
  const projected = coord.projectForViewer({
    viewerRole: "spectator",
    mode: "low_data",
  });

  if (!(user.id in projected.scores)) {
    return NextResponse.json(
      { error: "Only verified match participants may create a match result card" },
      { status: 403 },
    );
  }

  const sortedStandings = Object.entries(projected.scores).sort(([, a], [, b]) => b - a);
  const rankIdx = sortedStandings.findIndex(([uid]) => uid === user.id);
  const rank = rankIdx >= 0 ? rankIdx + 1 : sortedStandings.length;
  const score = projected.scores[user.id] ?? 0;
  const winnerId = extractArenaWinnerUserId(matchRecord.engine);
  const isWinner = winnerId === user.id;

  const gameLabel = formatGameLabel(matchRecord.gameType);
  const accomplishmentType = isWinner ? "match_win" : "achievement";
  const title = isWinner
    ? `Won ${gameLabel} Match`
    : `Placed #${rank} in ${gameLabel}`;
  const subtitle = isWinner
    ? `Scored ${score} points across ${sortedStandings.length} competitors`
    : `Completed ${sortedStandings.length}-player match with ${score} points`;

  const slug = `${accomplishmentType}-${matchRecord.gameType}-${crypto.randomBytes(5).toString("hex")}`;

  const { data: inserted, error: insErr } = await svc
    .from("trc_accomplishments")
    .upsert(
      {
        share_slug: slug,
        user_id: user.id,
        game_type: matchRecord.gameType,
        accomplishment_type: accomplishmentType,
        title,
        subtitle,
        stats_snapshot: {
          score,
          rank,
          total_players: sortedStandings.length,
        },
        verified_source_type: "arena_match",
        verified_source_id: matchId,
        is_public: true,
        achieved_at: new Date().toISOString(),
      },
      { onConflict: "user_id,verified_source_type,verified_source_id,accomplishment_type" },
    )
    .select("*")
    .single();

  if (insErr || !inserted) {
    return NextResponse.json(
      { error: insErr?.message ?? "Could not record verified accomplishment" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    accomplishment: inserted,
    shareTargets: buildAccomplishmentShareTargets({
      slug: inserted.share_slug,
      title: inserted.title,
      username,
      origin,
    }),
  });
}
