import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
} from "@/lib/arena/http-handlers";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";
import { buildQueuedMatch, loadQuizArenaRuntimeBank } from "@/lib/arena/queue-match";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { buildChallengePath } from "@/lib/challenges/challenge-service";
import { loadChaseRuntimeConfigAndBank } from "@/lib/games/chase-runtime";
import {
  buildCoinPusherSeat,
  createCoinPusherMatch,
  createCoinPusherMatchStartEvents,
} from "@/lib/games/coin-pusher/match";
import { dropZonePlayEnabled } from "@/lib/games/coin-pusher/rules";
import { getPenaltyClashService } from "@/lib/penalty-clash/runtime";
import { createClient } from "@/lib/supabase/server";
import {
  launchConnectionsActivitySession,
  resolveChallengeRedirect,
} from "@/lib/connections/activity-adapters";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const cleanToken = typeof token === "string" ? token.trim() : "";

  if (!cleanToken) {
    return NextResponse.json({ error: "Challenge token is required" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Authentication required to accept challenge" },
      { status: 401 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const confirmedEntryFee = body?.confirmedEntryFee === true;

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json(
      { error: "Challenge service is unavailable" },
      { status: 503 },
    );
  }

  const { data: challenge, error: chErr } = await svc
    .from("trc_challenges")
    .select("*")
    .eq("token", cleanToken)
    .maybeSingle();

  if (chErr) {
    return NextResponse.json({ error: chErr.message }, { status: 500 });
  }
  if (!challenge) {
    return NextResponse.json({ error: "Challenge invitation not found" }, { status: 404 });
  }

  const { data: creatorProfile } = await svc
    .from("profiles")
    .select("id")
    .eq("id", challenge.creator_user_id)
    .maybeSingle();
  if (!creatorProfile) {
    return NextResponse.json(
      { error: "The challenger account is no longer available", reason: "deleted_challenger" },
      { status: 410 },
    );
  }

  if (challenge.status === "open" && new Date(challenge.expires_at).getTime() < Date.now()) {
    await svc
      .from("trc_challenges")
      .update({ status: "expired" })
      .eq("id", challenge.id)
      .eq("status", "open");
    return NextResponse.json(
      { error: "This challenge invitation has expired", reason: "expired" },
      { status: 409 },
    );
  }

  if (challenge.status === "cancelled" || challenge.status === "expired" || challenge.status === "completed") {
    return NextResponse.json(
      { error: `Challenge is ${challenge.status}`, reason: challenge.status },
      { status: 409 },
    );
  }

  // Bidirectional block enforcement
  const { data: blocks } = await svc
    .from("trc_dm_blocks")
    .select("blocker_user_id")
    .or(
      `and(blocker_user_id.eq.${challenge.creator_user_id},blocked_user_id.eq.${user.id}),and(blocker_user_id.eq.${user.id},blocked_user_id.eq.${challenge.creator_user_id})`,
    )
    .limit(1);

  if (blocks && blocks.length > 0) {
    return NextResponse.json(
      { error: "You cannot join this challenge due to an account block", reason: "blocked" },
      { status: 403 },
    );
  }

  const { data: existingParticipants } = await svc
    .from("trc_challenge_participants")
    .select("user_id, joined_at")
    .eq("challenge_id", challenge.id)
    .order("joined_at", { ascending: true });

  const participantsBefore = existingParticipants ?? [];
  const alreadyJoined = participantsBefore.some((p) => p.user_id === user.id);

  if (alreadyJoined) {
    return NextResponse.json({
      ok: true,
      rejoin: true,
      status: challenge.status,
      joinedCount: participantsBefore.length,
      maxPlayers: challenge.max_players,
      matchId: challenge.arena_match_id,
      redirectTo:
        challenge.status === "started" || challenge.status === "completed"
          ? challenge.activity_redirect_to || resolveChallengeRedirect({
              gameType: challenge.game_type,
              mode: challenge.mode,
              arenaMatchId: challenge.arena_match_id,
              token: cleanToken,
            })
          : buildChallengePath(cleanToken),
    });
  }

  if (challenge.status !== "open" || participantsBefore.length >= challenge.max_players) {
    return NextResponse.json(
      { error: "This challenge already has a full lobby", reason: "full" },
      { status: 409 },
    );
  }

  if (challenge.challenge_type === "direct" && challenge.target_user_id !== user.id) {
    return NextResponse.json(
      {
        error: "This direct challenge is reserved for the specifically invited player",
        reason: "direct_mismatch",
      },
      { status: 403 },
    );
  }

  if (Number(challenge.entry_fee_trc ?? 0) > 0 && !confirmedEntryFee) {
    return NextResponse.json(
      {
        error: "Explicit confirmation of the displayed entry terms is required",
        requiresConfirmation: true,
        entryFeeTrc: Number(challenge.entry_fee_trc),
      },
      { status: 400 },
    );
  }

  const usesLegacyArenaEngine =
    challenge.game_type === "chase" ||
    challenge.game_type === "quiz_arena" ||
    challenge.game_type === "drop_zone";

  // If this acceptance fills the final seat, verify Arena service + salt ONLY for Arena-backed games
  const willFillLobby = participantsBefore.length + 1 >= challenge.max_players;
  const rngSalt =
    (process.env.TRC_ARENA_RNG_SALT ?? "").trim() ||
    (process.env.NODE_ENV !== "production" ? "trc-local-challenge-rng-salt" : "");

  if (willFillLobby && usesLegacyArenaEngine) {
    if (!rngSalt) {
      return NextResponse.json(
        { error: "Arena RNG configuration is missing", storageConfigured: false },
        { status: 503 },
      );
    }
    try {
      getRuntimeArenaService();
    } catch (err) {
      return arenaStorageUnavailableResponse(err);
    }
  }

  const { error: insertPartErr } = await svc.from("trc_challenge_participants").insert({
    challenge_id: challenge.id,
    user_id: user.id,
  });

  if (insertPartErr) {
    if (insertPartErr.code === "23505") {
      return NextResponse.json({
        ok: true,
        rejoin: true,
        status: challenge.status,
        joinedCount: participantsBefore.length,
        maxPlayers: challenge.max_players,
        matchId: challenge.arena_match_id,
      });
    }
    return NextResponse.json({ error: insertPartErr.message }, { status: 500 });
  }

  const { data: updatedParticipants } = await svc
    .from("trc_challenge_participants")
    .select("user_id, joined_at")
    .eq("challenge_id", challenge.id)
    .order("joined_at", { ascending: true });

  const participantIds = (updatedParticipants ?? []).map((p) => p.user_id);

  if (participantIds.length >= challenge.max_players) {
    // Claim lock to start match atomically across concurrent joiners
    const { data: claimedRow } = await svc
      .from("trc_challenges")
      .update({ status: "full" })
      .eq("id", challenge.id)
      .eq("status", "open")
      .select("id")
      .maybeSingle();

    if (!claimedRow) {
      // Another concurrent acceptor already filled & started it
      const { data: latest } = await svc
        .from("trc_challenges")
        .select("status, arena_match_id, activity_redirect_to")
        .eq("id", challenge.id)
        .maybeSingle();
      return NextResponse.json({
        ok: true,
        status: latest?.status ?? "started",
        joinedCount: participantIds.length,
        maxPlayers: challenge.max_players,
        matchId: latest?.arena_match_id ?? null,
        redirectTo: latest?.activity_redirect_to || resolveChallengeRedirect({
          gameType: challenge.game_type,
          mode: challenge.mode,
          arenaMatchId: latest?.arena_match_id ?? null,
          token: cleanToken,
        }),
      });
    }

    try {
      // Legacy box_battle challenges route directly to /battles (never silently spawn quiz_arena)
      if (challenge.game_type === "box_battle") {
        await svc
          .from("trc_challenges")
          .update({ status: "started", activity_redirect_to: "/battles" })
          .eq("id", challenge.id);
        return NextResponse.json({
          ok: true,
          status: "started",
          joinedCount: participantIds.length,
          maxPlayers: challenge.max_players,
          matchId: null,
          redirectTo: "/battles",
        });
      }

      // Unified Connections Play activity adapters (Scrabble, Checkers, WHOT, Ludo, Tycoon, Boxing, Quiz Arena, Quiz Packs, Quiz Show)
      const launched = await launchConnectionsActivitySession({
        gameType: challenge.game_type,
        mode: challenge.mode,
        challengerId: challenge.creator_user_id,
        recipientId: user.id,
        token: cleanToken,
      });

      if (launched) {
        await svc
          .from("trc_challenges")
          .update({ status: "started", arena_match_id: launched.arenaMatchId, activity_redirect_to: launched.redirectTo })
          .eq("id", challenge.id);

        await Promise.all(
          participantIds
            .filter((pid) => pid !== user.id)
            .map((pid) =>
              svc.rpc("trc_notify", {
                p_recipient: pid,
                p_actor: user.id,
                p_kind: "challenge_invite",
                p_title: "Activity match ready!",
                p_body: "Your Connections game/quiz invite was accepted. Jump in now.",
                p_context_type: "challenge_session",
                p_context_id: launched.arenaMatchId ?? challenge.id,
                p_payload: { url: launched.redirectTo, matchId: launched.arenaMatchId },
              }),
            ),
        );

        return NextResponse.json({
          ok: true,
          status: "started",
          joinedCount: participantIds.length,
          maxPlayers: challenge.max_players,
          matchId: launched.arenaMatchId,
          redirectTo: launched.redirectTo,
        });
      }

      const nowMs = Date.now();
      let matchId: string;
      let penaltyChallenge = false;

      if (challenge.game_type === "penalty_clash") {
        // Penalty Clash challenges now start the server-authoritative shootout (Quiz roles are no longer involved).
        const players = participantIds.slice(0, 2);
        if (players.length < 2) {
          return NextResponse.json({ error: "A Penalty Clash challenge needs two players." }, { status: 409 });
        }
        matchId = (await getPenaltyClashService().startHeadToHead({ homeUserId: players[0], awayUserId: players[1] })).matchId;
        penaltyChallenge = true;
      } else if (challenge.game_type === "drop_zone") {
        const arenaService = getRuntimeArenaService();
        if (!dropZonePlayEnabled()) {
          await svc
            .from("trc_challenges")
            .update({ status: "open" })
            .eq("id", challenge.id);
          return NextResponse.json(
            { error: "Drop Zone is temporarily paused by moderators." },
            { status: 403 },
          );
        }
        const players = participantIds.slice(0, 2);
        if (players.length < 2) {
          return NextResponse.json({ error: "A Drop Zone challenge needs two players." }, { status: 409 });
        }
        const { data: profiles } = await svc
          .from("profiles")
          .select("id, display_name, username, avatar_url")
          .in("id", players);
        const byId = new Map((profiles ?? []).map((row) => [row.id as string, row]));
        const seats = players.map((playerId, index) => {
          const profile = byId.get(playerId);
          return buildCoinPusherSeat({
            playerId,
            displayName:
              profile?.display_name?.trim() || profile?.username?.trim() || `Player ${index + 1}`,
            avatarUrl: profile?.avatar_url,
            accentColor: index === 0 ? "#D4AF37" : "#38BDF8",
          });
        });
        matchId = randomUUID();
        const state = createCoinPusherMatch({
          matchId,
          mode: "public",
          ranked: true,
          seats,
          nowMs,
        });
        await arenaService.registerMatch({
          matchId,
          status: "live",
          broadcastDelayMs: 0,
          initialEngine: { gameType: "drop_zone", state, seq: 1 },
          initialEvents: createCoinPusherMatchStartEvents(state, nowMs),
        });
      } else {
        const arenaService = getRuntimeArenaService();
        const isChase = challenge.game_type === "chase" || challenge.mode.startsWith("chase_");
        const chaseRuntime = isChase ? await loadChaseRuntimeConfigAndBank(svc) : null;
        const quizBank = !isChase ? await loadQuizArenaRuntimeBank(svc) : undefined;
        if (chaseRuntime && !chaseRuntime.enabled) {
          await svc
            .from("trc_challenges")
            .update({ status: "open" })
            .eq("id", challenge.id);
          return NextResponse.json(
            { error: "CHASE matches are temporarily paused by moderators." },
            { status: 403 },
          );
        }
        const built = buildQueuedMatch({
          mode: challenge.mode as MatchmakingQueueMode,
          participantIds: participantIds.slice(0, challenge.max_players),
          serverRngSalt: rngSalt,
          nowMs,
          chaseBank: chaseRuntime?.bank,
          chaseRules: chaseRuntime?.rules,
          quizBank,
        });
        matchId = built.matchId;
        await arenaService.registerMatch({
          matchId: built.matchId,
          status: "live",
          broadcastDelayMs: 0,
          initialEngine: built.initialEngine,
          initialEvents: built.initialEvents,
        });
      }

      const matchRedirectTo = penaltyChallenge
        ? `/penalty-clash/matches/${matchId}`
        : `/arena/${matchId}`;
      await svc
        .from("trc_challenges")
        .update({ status: "started", arena_match_id: penaltyChallenge ? null : matchId, activity_redirect_to: matchRedirectTo })
        .eq("id", challenge.id);

      // Notify participants other than caller
      await Promise.all(
        participantIds
          .filter((pid) => pid !== user.id)
          .map((pid) =>
            svc.rpc("trc_notify", {
              p_recipient: pid,
              p_actor: user.id,
              p_kind: "challenge_invite",
              p_title: "Challenge match ready!",
              p_body: "Your challenge lobby is full and live. Jump into the arena.",
              p_context_type: penaltyChallenge ? "penalty_clash_match" : "arena_match",
              p_context_id: matchId,
              p_payload: { url: matchRedirectTo, matchId },
            }),
          ),
      );

      return NextResponse.json({
        ok: true,
        status: "started",
        joinedCount: participantIds.length,
        maxPlayers: challenge.max_players,
        matchId,
        redirectTo: matchRedirectTo,
      });
    } catch (err) {
      // Revert clean state so another player can join once service recovers
      await svc
        .from("trc_challenge_participants")
        .delete()
        .eq("challenge_id", challenge.id)
        .eq("user_id", user.id);
      await svc
        .from("trc_challenges")
        .update({ status: "open", activity_redirect_to: null })
        .eq("id", challenge.id)
        .eq("status", "full");
      return arenaStorageUnavailableResponse(err);
    }
  }

  return NextResponse.json({
    ok: true,
    status: "open",
    joinedCount: participantIds.length,
    maxPlayers: challenge.max_players,
    matchId: null,
    redirectTo: buildChallengePath(cleanToken),
  });
}
