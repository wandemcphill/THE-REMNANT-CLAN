/**
 * Real authoritative 2-player session adapters for Connections Chat Play.
 * Reuses each game/quiz module's own room/match/tournament service — never
 * creates duplicate game engines or demo rooms.
 */
import { createServiceRoleClient } from "@/lib/automation-auth";
import { buildChallengePath } from "@/lib/challenges/challenge-service";
import type { CompetitiveMode, QuizCategoryId } from "@/games/trc-quiz-arena/types";
import { ALL_QUIZ_PACK_IDS, isValidQuizPackId } from "@/lib/quiz-packs/catalog";
import type { QuizPackId } from "@/lib/quiz-packs/types";
import { CLASSIC_WHOT_PRESET, LAGOS_BLITZ_PRESET } from "@/lib/games/whot/rulesets/presets";

export interface LaunchedChatSession {
  /** ID only when the launched session is actually backed by public.trc_arena_matches; native room IDs stay in their own engine tables. */
  arenaMatchId: string | null;
  /** Exact route where both participants enter the same shared session. */
  redirectTo: string;
}


/**
 * Pure URL resolver for an already-started challenge (used by both accept/route.ts and Connections chat sync).
 */
export function resolveChallengeRedirect(input: {
  gameType: string;
  mode: string;
  arenaMatchId: string | null;
  token: string;
}): string {
  const { gameType, arenaMatchId, token } = input;
  if (gameType === "box_battle") return "/battles";
  if (gameType === "penalty_clash" && arenaMatchId) return `/penalty-clash/matches/${arenaMatchId}`;
  if (gameType === "scrabble" && arenaMatchId) return `/games/scrabble/rooms/${arenaMatchId}`;
  if (gameType === "checkers" && arenaMatchId) return `/games/checkers/rooms/${arenaMatchId}`;
  if (gameType === "whot" && arenaMatchId) return `/games/whot-arena/rooms/${arenaMatchId}`;
  if (gameType === "ludo" && arenaMatchId) return `/ludo/room/${arenaMatchId}`;
  if (gameType === "property_tycoon" && arenaMatchId) return `/property-tycoon/room/${arenaMatchId}`;
  if (gameType === "boxing") return "/games/boxing";
  if (gameType === "quiz_show" || gameType.startsWith("quiz_pack:")) {
    return `/connections/play/quiz/${encodeURIComponent(token)}`;
  }
  if (gameType.startsWith("trc_quiz_arena:")) {
    return arenaMatchId
      ? `/games/trc-quiz-arena/tournaments/${encodeURIComponent(arenaMatchId)}`
      : `/games/trc-quiz-arena`;
  }
  if (arenaMatchId) return `/arena/${arenaMatchId}`;
  return buildChallengePath(token);
}

/**
 * Launches a real 2-player authoritative room/tournament/session for the given activity.
 * Returns null if the gameType belongs to the legacy Arena / Penalty Clash / Drop Zone pipeline.
 */
export async function launchConnectionsActivitySession(input: {
  gameType: string;
  mode: string;
  challengerId: string;
  recipientId: string;
  token: string;
}): Promise<LaunchedChatSession | null> {
  const { gameType, mode, challengerId, recipientId, token } = input;

  // 1. Scrabble & Checkers / Draughts (Board Games)
  if (gameType === "scrabble" || gameType === "checkers") {
    const { getBoardRuntime } = await import("@/lib/board-games/http");
    const rt = getBoardRuntime();
    const created = await rt.games.createRoom(challengerId, {
      game: gameType,
      name: `Connections ${gameType === "scrabble" ? "Scrabble" : "Checkers"} 1v1`,
      visibility: "private",
      entryFee: 0,
      maxPlayers: 2,
      ruleset: mode,
      turnTimerSeconds: 60,
      matchDurationMinutes: 30,
      allowSpectators: false,
      allowSpectatorChat: false,
    });
    if (!created.ok) throw new Error(created.message);
    const accessCode = created.room.code;
    if (!accessCode) throw new Error("Private Connections room was created without an access code.");
    const joined = await rt.games.joinRoom(recipientId, created.room.id, accessCode);
    if (!joined.ok) throw new Error(joined.message);
    return {
      arenaMatchId: null,
      redirectTo: `/games/${gameType}/rooms/${created.room.id}`,
    };
  }

  // 2. WHOT Arena
  if (gameType === "whot") {
    const { getWhotRuntime } = await import("@/lib/whot/http");
    const rt = getWhotRuntime();
    const created = await rt.rooms.createRoom(challengerId, {
      kind: "casual",
      title: "Connections WHOT 1v1",
      visibility: "private",
      rulesetId: mode === LAGOS_BLITZ_PRESET.id ? LAGOS_BLITZ_PRESET.id : CLASSIC_WHOT_PRESET.id,
      maxPlayers: 2,
      stake: 0,
      spectatorsAllowed: false,
    });
    if (!created.ok) throw new Error(created.message);
    const joined = await rt.rooms.join(created.room.id, recipientId, { code: created.room.code ?? undefined });
    if (!joined.ok) throw new Error(joined.message);
    return {
      arenaMatchId: null,
      redirectTo: `/games/whot-arena/rooms/${created.room.id}`,
    };
  }

  // 3. Ludo 3D (Classic 1-die & Naija 2-dice)
  if (gameType === "ludo") {
    const { getLudoRuntime } = await import("@/lib/ludo/http");
    const rt = getLudoRuntime();
    const rulesetId = mode === "naija_2p" ? "naija" : "classic";
    const created = await rt.rooms.create(challengerId, {
      name: `Connections Ludo (${rulesetId === "naija" ? "Naija 2-Dice" : "Classic"})`,
      rulesetId,
      playerCount: 2,
      aiFill: false,
    });
    if (!created.ok) throw new Error(created.message);
    const invited = await rt.rooms.invite(challengerId, created.view.room.id, [recipientId]);
    if (!invited.ok || invited.invited.length !== 1) {
      throw new Error(invited.ok ? "The Ludo invite was not issued to the invited player." : invited.message);
    }
    const accepted = await rt.rooms.respond(recipientId, created.view.room.id, true);
    if (!accepted.ok || !accepted.view) {
      throw new Error(accepted.ok ? "The invited player did not receive a Ludo seat." : accepted.message);
    }
    return {
      arenaMatchId: null,
      redirectTo: `/ludo/room/${created.view.room.id}`,
    };
  }

  // 4. Lagos Property Tycoon
  if (gameType === "property_tycoon") {
    const { getRuntimeTycoonService } = await import("@/lib/property-tycoon/http");
    const svc = getRuntimeTycoonService();
    const created = await svc.createRoom(challengerId, {
      visibility: "private",
      mode: "FRIENDLY",
      minPlayers: 2,
      maxPlayers: 2,
      entryTrc: 0,
    });
    if (!created.ok) throw new Error(created.message);
    const joined = await svc.joinRoom(recipientId, { roomId: created.room.id, code: created.room.code ?? undefined });
    if (!joined.ok) throw new Error(joined.message);
    return {
      arenaMatchId: null,
      redirectTo: `/property-tycoon/room/${created.room.id}`,
    };
  }

  // 5. TRC Boxing Championship — create the private room, then actually seat the invited fighter.
  if (gameType === "boxing") {
    const db = createServiceRoleClient();
    if (!db) throw new Error("Boxing challenge service is unavailable.");
    const [{ data: f1 }, { data: f2 }] = await Promise.all([
      db.from("trc_bx_fighters").select("id").eq("user_id", challengerId).limit(1).maybeSingle(),
      db.from("trc_bx_fighters").select("id").eq("user_id", recipientId).limit(1).maybeSingle(),
    ]);
    if (!f1?.id || !f2?.id) {
      throw new Error("Both participants must create a TRC boxer before starting a Boxing challenge.");
    }
    const { getBoxingEcosystemService } = await import("@/lib/boxing/ecosystem-service");
    const boxing = getBoxingEcosystemService();
    const room = await boxing.createRoom({
      userId: challengerId,
      fighterId: f1.id as string,
      roomMode: "practice",
      visibility: "private",
    });
    await boxing.joinRoom({
      userId: recipientId,
      roomId: room.id,
      fighterId: f2.id as string,
    });
    return {
      // Boxing rooms live in trc_bx_rooms, not trc_arena_matches.
      arenaMatchId: null,
      redirectTo: `/boxing/rooms/${encodeURIComponent(room.id)}`,
    };
  }

  // 6. TRC Quiz Arena (22,000+ bank, all 14 categories)
  if (gameType.startsWith("trc_quiz_arena:")) {
    const category = (gameType.slice("trc_quiz_arena:".length) || "mixed") as QuizCategoryId;
    const { getQuizArenaRuntime } = await import("@/lib/quiz-arena/runtime");
    const rt = getQuizArenaRuntime();
    const competitiveMode: CompetitiveMode =
      mode === "RISK_REWARD" || mode === "ELADA_LADDER" ? mode : "SPEED_CHALLENGE";
    const nowIso = new Date().toISOString();
    const deadlineIso = new Date(Date.now() + 24 * 3_600_000).toISOString();
    const created = await rt.tournaments.createTournament({
      organizerId: challengerId,
      settings: {
        title: `Connections Quiz Duel · ${category}`,
        description: "Private 1v1 challenge started from TRC Connections chat.",
        category,
        artworkTheme: "electric-cyan",
        competitiveMode,
        matchFormat: 2,
        advancingPerMatch: 1,
        maxCapacity: 2,
        difficulty: "standard",
        questionsPerMatch: 10,
        aiLevel: "contender",
        launchMode: "MANUAL",
        scheduledStartIso: nowIso,
        registrationDeadlineIso: deadlineIso,
        checkInWindowMinutes: 15,
        visibility: "PRIVATE",
        isRoomLocked: true,
        roomCode: null,
        allowSpectators: false,
        allowSpectatorsWithoutCode: false,
        entryType: "FREE",
        entryFeeCoins: 0,
        prizeDistribution: {
          preset: "WINNER_TAKES_ALL",
          tiers: [{ rank: 1, label: "Winner", percentage: 100 }],
        },
      },
    });
    if (!created.ok) throw new Error(created.error);
    const t = created.tournament;
    const joined = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: t.id,
      userId: recipientId,
      roomCode: created.revealedOneTimeRoomCode ?? undefined,
    });
    if (!joined.ok) throw new Error(joined.error);
    return {
      arenaMatchId: null,
      redirectTo: `/games/trc-quiz-arena/tournaments/${encodeURIComponent(t.inviteSlug)}`,
    };
  }

  // 7. Standalone Quiz Packs (all 18 fields) & Quiz Show Studio — one persistent timed duel for both users.
  if (gameType.startsWith("quiz_pack:") || gameType === "quiz_show") {
    const db = createServiceRoleClient();
    if (!db) throw new Error("Shared quiz challenge storage is unavailable.");

    const { data: challenge, error: challengeError } = await db
      .from("trc_challenges")
      .select("id, status")
      .eq("token", token)
      .maybeSingle();
    if (challengeError || !challenge) {
      throw new Error(challengeError?.message ?? "The Connections quiz invitation could not be found.");
    }
    const { data: participants, error: participantsError } = await db
      .from("trc_challenge_participants")
      .select("user_id")
      .eq("challenge_id", challenge.id);
    if (participantsError) throw new Error(participantsError.message);
    const participantIds = new Set((participants ?? []).map((p) => String(p.user_id)));
    if (!participantIds.has(challengerId) || !participantIds.has(recipientId)) {
      throw new Error("Both invited participants must be in the challenge before the quiz can start.");
    }

    const { data: existing } = await db
      .from("trc_connections_quiz_duels")
      .select("id")
      .eq("challenge_id", challenge.id)
      .maybeSingle();
    if (!existing) {
      const requestedPack = gameType === "quiz_show" ? "all_mixed" : gameType.slice("quiz_pack:".length);
      const packIds: QuizPackId[] =
        requestedPack === "all_mixed"
          ? [...ALL_QUIZ_PACK_IDS]
          : isValidQuizPackId(requestedPack)
            ? [requestedPack]
            : [];
      if (packIds.length === 0) throw new Error("This quiz pack is not supported.");

      const questionCount = mode === "shared_20q" ? 20 : 10;
      const { drawPackQuestions } = await import("@/lib/quiz-packs/service");
      const questions = drawPackQuestions({
        packIds,
        count: questionCount,
        difficulty: "mixed",
        seed: `trc-connections-quiz-duel:${token}`,
      });
      if (questions.length !== questionCount) {
        throw new Error("The shared quiz could not prepare the same question set for both players.");
      }

      // Give both invited players time to enter and explicitly ready up before the shared clock starts.
      const readyDeadline = new Date(Date.now() + 15 * 60_000);
      const { error: insertError } = await db.from("trc_connections_quiz_duels").insert({
        challenge_id: challenge.id,
        challenge_token: token,
        game_type: gameType,
        pack_id: requestedPack,
        question_ids: questions.map((q) => q.id),
        question_count: questionCount,
        question_seconds: 25,
        started_at: null,
        expires_at: readyDeadline.toISOString(),
        status: "waiting",
      });
      if (insertError && insertError.code !== "23505") throw new Error(insertError.message);
    }

    return {
      arenaMatchId: null,
      redirectTo: `/connections/play/quiz/${encodeURIComponent(token)}`,
    };
  }

  return null;
}
