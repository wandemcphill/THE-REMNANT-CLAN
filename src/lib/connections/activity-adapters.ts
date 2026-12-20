/**
 * Real authoritative 2-player session adapters for Connections Chat Play.
 * Reuses each game/quiz module's own room/match/tournament service — never
 * creates duplicate game engines or demo rooms.
 */
import { createServiceRoleClient } from "@/lib/automation-auth";
import { buildChallengePath } from "@/lib/challenges/challenge-service";
import type { CompetitiveMode, QuizCategoryId } from "@/games/trc-quiz-arena/types";

export interface LaunchedChatSession {
  /** Authoritative room/match/tournament ID stored on trc_challenges.arena_match_id (when UUID) or null. */
  arenaMatchId: string | null;
  /** Exact route where both participants enter the same shared session. */
  redirectTo: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const asUuidOrNull = (v: string | null | undefined) => (v && UUID_RE.test(v) ? v : null);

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
  if (gameType === "boxing") return `/games/boxing`;
  if (gameType === "quiz_show") return `/quizzes?challenge=${encodeURIComponent(token)}`;
  if (gameType.startsWith("quiz_pack:")) {
    const packId = gameType.slice("quiz_pack:".length);
    return `/quiz?pack=${encodeURIComponent(packId)}&challenge=${encodeURIComponent(token)}`;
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
    const joined = await rt.games.joinRoom(recipientId, created.room.id, created.room.code);
    if (!joined.ok) throw new Error(joined.message);
    return {
      arenaMatchId: asUuidOrNull(created.room.id),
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
      rulesetId: mode === "rapid" ? "rapid" : "classic",
      maxPlayers: 2,
      stake: 0,
      spectatorsAllowed: false,
    });
    if (!created.ok) throw new Error(created.message);
    const joined = await rt.rooms.join(created.room.id, recipientId, { code: created.room.code ?? undefined });
    if (!joined.ok) throw new Error(joined.message);
    return {
      arenaMatchId: asUuidOrNull(created.room.id),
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
    await rt.rooms.invite(challengerId, created.view.room.id, [recipientId]);
    await rt.rooms.respond(recipientId, created.view.room.id, true);
    return {
      arenaMatchId: asUuidOrNull(created.view.room.id),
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
    await svc.joinRoom(recipientId, { roomId: created.room.id, code: created.room.code ?? undefined });
    return {
      arenaMatchId: asUuidOrNull(created.room.id),
      redirectTo: `/property-tycoon/room/${created.room.id}`,
    };
  }

  // 5. TRC Boxing Championship
  if (gameType === "boxing") {
    const db = createServiceRoleClient();
    if (db) {
      const [{ data: f1 }, { data: f2 }] = await Promise.all([
        db.from("trc_bx_fighters").select("id").eq("user_id", challengerId).limit(1).maybeSingle(),
        db.from("trc_bx_fighters").select("id").eq("user_id", recipientId).limit(1).maybeSingle(),
      ]);
      if (f1?.id && f2?.id) {
        const { getBoxingEcosystemService } = await import("@/lib/boxing/ecosystem-service");
        const room = await getBoxingEcosystemService().createRoom({
          userId: challengerId,
          fighterId: f1.id as string,
          roomMode: "practice",
          visibility: "private",
        });
        return {
          arenaMatchId: asUuidOrNull(room.id),
          redirectTo: `/games/boxing?room=${encodeURIComponent(room.id)}`,
        };
      }
    }
    return { arenaMatchId: null, redirectTo: "/games/boxing" };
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
    await rt.tournaments.joinTournament({
      tournamentIdOrSlug: t.id,
      userId: recipientId,
      roomCode: created.revealedOneTimeRoomCode ?? undefined,
    });
    return {
      arenaMatchId: null,
      redirectTo: `/games/trc-quiz-arena/tournaments/${encodeURIComponent(t.inviteSlug)}`,
    };
  }

  // 7. Standalone Quiz Packs (all 18 fields) & Quiz Show Studio
  if (gameType.startsWith("quiz_pack:") || gameType === "quiz_show") {
    return {
      arenaMatchId: null,
      redirectTo: resolveChallengeRedirect({ gameType, mode, arenaMatchId: null, token }),
    };
  }

  return null;
}
