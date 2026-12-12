import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  buildChallengePath,
  buildChallengeShareUrl,
  CHALLENGE_GAME_CONFIG,
  generateChallengeToken,
} from "@/lib/challenges/challenge-service";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("trc_challenges")
    .select(
      "id, token, game_type, mode, challenge_type, target_user_id, daring_message, max_players, entry_fee_trc, status, arena_match_id, expires_at, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, challenges: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const gameType = typeof body?.gameType === "string" ? body.gameType.trim() : "chase";
  const mode = typeof body?.mode === "string" ? body.mode.trim() : "";
  const challengeType =
    body?.challengeType === "direct" ? "direct" : body?.challengeType === "open" ? "open" : "";
  const rawDaring = typeof body?.daringMessage === "string" ? body.daringMessage : "";
  const daringMessage = rawDaring.replace(/[<>]/g, "").trim().slice(0, 220);
  const targetUsername =
    typeof body?.targetUsername === "string"
      ? body.targetUsername.replace(/^@+/, "").trim().toLowerCase()
      : "";
  const rawHours = Number(body?.expiresHours ?? 24);
  const expiresHours = Number.isFinite(rawHours)
    ? Math.max(1, Math.min(168, Math.round(rawHours)))
    : 24;

  const gameCfg = CHALLENGE_GAME_CONFIG[gameType];
  if (!gameCfg) {
    return NextResponse.json({ error: "Unsupported challenge gameType" }, { status: 400 });
  }
  const modeCfg = gameCfg.modes.find((m) => m.id === mode);
  if (!modeCfg) {
    return NextResponse.json({ error: "Unsupported mode for selected game" }, { status: 400 });
  }
  if (!challengeType) {
    return NextResponse.json({ error: "challengeType must be direct or open" }, { status: 400 });
  }
  if (daringMessage.length < 3) {
    return NextResponse.json(
      { error: "Please include a daring challenge message (at least 3 characters)" },
      { status: 400 },
    );
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json(
      { error: "Challenge service is temporarily unavailable" },
      { status: 503 },
    );
  }

  // Anti-spam limit: max 12 active open challenges & max 5 created in last 60s
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recentCount } = await svc
    .from("trc_challenges")
    .select("id", { count: "exact", head: true })
    .eq("creator_user_id", user.id)
    .gte("created_at", oneMinuteAgo);
  if ((recentCount ?? 0) >= 5) {
    return NextResponse.json(
      { error: "Too many challenges created recently. Wait a moment and try again." },
      { status: 429 },
    );
  }

  const { count: activeOpenCount } = await svc
    .from("trc_challenges")
    .select("id", { count: "exact", head: true })
    .eq("creator_user_id", user.id)
    .eq("status", "open")
    .gt("expires_at", new Date().toISOString());
  if ((activeOpenCount ?? 0) >= 12) {
    return NextResponse.json(
      { error: "You have too many open challenges active. Cancel an old one first." },
      { status: 429 },
    );
  }

  let targetUserId: string | null = null;
  if (challengeType === "direct") {
    if (!targetUsername) {
      return NextResponse.json(
        { error: "Direct challenges require targetUsername" },
        { status: 400 },
      );
    }
    const { data: targetProfile } = await svc
      .from("profiles")
      .select("id, username")
      .ilike("username", targetUsername)
      .maybeSingle();

    if (!targetProfile) {
      return NextResponse.json(
        { error: `No TRC member found for @${targetUsername}` },
        { status: 404 },
      );
    }
    if (targetProfile.id === user.id) {
      return NextResponse.json(
        { error: "You cannot create a direct challenge against yourself" },
        { status: 400 },
      );
    }

    const { data: blockedRows } = await svc
      .from("trc_dm_blocks")
      .select("blocker_user_id")
      .or(
        `and(blocker_user_id.eq.${user.id},blocked_user_id.eq.${targetProfile.id}),and(blocker_user_id.eq.${targetProfile.id},blocked_user_id.eq.${user.id})`,
      )
      .limit(1);

    if (blockedRows && blockedRows.length > 0) {
      return NextResponse.json(
        { error: "Cannot create a direct challenge because a safety block is active" },
        { status: 403 },
      );
    }
    targetUserId = targetProfile.id;
  }

  const token = generateChallengeToken();
  const expiresAt = new Date(Date.now() + expiresHours * 3600_000).toISOString();

  const { data: created, error: createErr } = await svc
    .from("trc_challenges")
    .insert({
      token,
      creator_user_id: user.id,
      game_type: gameType,
      mode: modeCfg.id,
      challenge_type: challengeType,
      target_user_id: targetUserId,
      daring_message: daringMessage,
      max_players: modeCfg.maxPlayers,
      entry_fee_trc: 0,
      status: "open",
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (createErr || !created) {
    return NextResponse.json(
      { error: createErr?.message ?? "Failed to create challenge" },
      { status: 500 },
    );
  }

  const { error: partErr } = await svc.from("trc_challenge_participants").insert({
    challenge_id: created.id,
    user_id: user.id,
  });

  if (partErr) {
    await svc.from("trc_challenges").delete().eq("id", created.id);
    return NextResponse.json({ error: partErr.message }, { status: 500 });
  }

  const sharePath = buildChallengePath(token);
  const requestOrigin = new URL(request.url).origin;
  const shareUrl = buildChallengeShareUrl(
    token,
    process.env.NEXT_PUBLIC_SITE_URL || requestOrigin,
  );

  if (targetUserId) {
    await svc.rpc("trc_notify", {
      p_recipient: targetUserId,
      p_actor: user.id,
      p_kind: "challenge_invite",
      p_title: `${gameCfg.label} Challenge`,
      p_body: daringMessage,
      p_context_type: "challenge",
      p_context_id: created.id,
      p_payload: {
        url: sharePath,
        token,
        game_type: gameType,
        mode: modeCfg.id,
      },
    });
  }

  return NextResponse.json(
    {
      ok: true,
      challenge: created,
      sharePath,
      shareUrl,
    },
    { status: 201 },
  );
}
