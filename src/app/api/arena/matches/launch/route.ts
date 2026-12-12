import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import type { OrchestratedEngineState } from "@/lib/arena/match-orchestrator";
import { loadQuizArenaRuntimeBank } from "@/lib/arena/queue-match";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createDiceRaceState } from "@/lib/games/dice-race";
import { createDropZoneState } from "@/lib/games/drop-zone";
import { createGameShowState, startTurnQuestion } from "@/lib/games/game-show";
import { createPenaltyRound } from "@/lib/games/penalty-clash";
import { createRollAndDropState } from "@/lib/games/roll-and-drop";

export const runtime = "nodejs";

type LaunchableStageGame =
  | "penalty_clash"
  | "quiz_game_show"
  | "dice_race"
  | "drop_zone"
  | "roll_and_drop";

const LAUNCHABLE_GAMES = new Set<LaunchableStageGame>([
  "penalty_clash",
  "quiz_game_show",
  "dice_race",
  "drop_zone",
  "roll_and_drop",
]);

/**
 * Staff Live Arena Stage Launcher.
 * Resolves real TRC member usernames into authoritative participant IDs and
 * creates a persisted live/scheduled match for Penalty Clash, Quiz Game Show,
 * Dice Race, Drop Zone, or Roll & Drop.
 */
export async function POST(request: Request) {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!auth.isStaff) {
    return NextResponse.json({ error: "Staff permission required" }, { status: 403 });
  }

  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return arenaStorageUnavailableResponse(
      new Error("Supabase service-role configuration is missing."),
    );
  }

  const body = await request.json().catch(() => null);
  const gameType = typeof body?.gameType === "string" ? body.gameType.trim() : "";
  if (!LAUNCHABLE_GAMES.has(gameType as LaunchableStageGame)) {
    return NextResponse.json(
      { error: "Unsupported stage gameType. Choose penalty_clash, quiz_game_show, dice_race, drop_zone, or roll_and_drop." },
      { status: 400 },
    );
  }

  const rawUsernames = Array.isArray(body?.usernames)
    ? body.usernames
        .map((u: unknown) =>
          typeof u === "string" ? u.replace(/^@+/, "").trim().toLowerCase() : "",
        )
        .filter((u: string) => u.length > 0)
    : [];
  const uniqueUsernames = Array.from(new Set<string>(rawUsernames));

  const maxAllowed = gameType === "quiz_game_show" ? 5 : gameType === "dice_race" ? 4 : 2;
  if (uniqueUsernames.length < 2 || uniqueUsernames.length > maxAllowed) {
    return NextResponse.json(
      { error: `${gameType.replace(/_/g, " ")} requires between 2 and ${maxAllowed} distinct member usernames.` },
      { status: 400 },
    );
  }

  const resolvedIds: string[] = [];
  for (const uname of uniqueUsernames) {
    const { data: prof } = await svc
      .from("profiles")
      .select("id, username")
      .ilike("username", uname)
      .maybeSingle();
    if (!prof?.id) {
      return NextResponse.json(
        { error: `No registered TRC member found for @${uname}` },
        { status: 404 },
      );
    }
    if (!resolvedIds.includes(prof.id)) {
      resolvedIds.push(prof.id);
    }
  }

  const status = body?.status === "scheduled" ? "scheduled" : "live";
  const delaySec = Math.max(0, Math.min(60, Math.round(Number(body?.broadcastDelaySec ?? 0))));
  const broadcastDelayMs = delaySec * 1000;
  const maxRounds = Math.max(3, Math.min(10, Math.round(Number(body?.maxRounds ?? 5))));
  const nowMs = Date.now();
  const matchId = randomUUID();

  let initialEngine: OrchestratedEngineState;
  let initialEvents: ArenaEventEnvelope[] = [];

  if (gameType === "penalty_clash") {
    const round = createPenaltyRound({
      matchId,
      round: 1,
      shooterId: resolvedIds[0],
      keeperId: resolvedIds[1],
    });
    initialEngine = {
      gameType: "penalty_clash",
      state: round,
      scores: { [resolvedIds[0]]: 0, [resolvedIds[1]]: 0 },
      seq: 1,
      maxRounds,
      autoResolve: Boolean(body?.autoResolve ?? true),
      status: "live",
      winnerId: null,
    };
    initialEvents = [
      createArenaEvent({
        matchId,
        gameType: "penalty_clash",
        type: "match.started",
        seq: 1,
        occurredAtMs: nowMs,
        broadcastDelayMs,
        visibility: "public",
        idempotencyKey: `${matchId}:start`,
        payload: { shooterId: resolvedIds[0], keeperId: resolvedIds[1], maxRounds },
      }),
    ];
  } else if (gameType === "quiz_game_show") {
    const bank = await loadQuizArenaRuntimeBank(svc);
    const questions = bank.slice(0, 12).map((q) => ({
      questionId: q.id,
      prompt: q.prompt,
      options: [...q.options],
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }));
    const base = createGameShowState({
      matchId,
      contestantIds: resolvedIds,
      questions,
    });
    const started = startTurnQuestion(base, resolvedIds[0], nowMs);
    initialEngine = { gameType: "quiz_game_show", state: started.nextState };
    initialEvents = started.events;
  } else if (gameType === "dice_race") {
    const state = createDiceRaceState({ matchId, playerIds: resolvedIds });
    initialEngine = { gameType: "dice_race", state, seq: 1 };
    initialEvents = [
      createArenaEvent({
        matchId,
        gameType: "dice_race",
        type: "match.started",
        seq: 1,
        occurredAtMs: nowMs,
        broadcastDelayMs,
        visibility: "public",
        idempotencyKey: `${matchId}:start`,
        payload: { playerIds: resolvedIds },
      }),
    ];
  } else if (gameType === "drop_zone") {
    const state = createDropZoneState({ matchId, playerIds: resolvedIds });
    initialEngine = { gameType: "drop_zone", state, seq: 1 };
    initialEvents = [
      createArenaEvent({
        matchId,
        gameType: "drop_zone",
        type: "match.started",
        seq: 1,
        occurredAtMs: nowMs,
        broadcastDelayMs,
        visibility: "public",
        idempotencyKey: `${matchId}:start`,
        payload: { playerIds: resolvedIds },
      }),
    ];
  } else {
    const state = createRollAndDropState({ matchId, playerIds: resolvedIds });
    initialEngine = { gameType: "roll_and_drop", state, seq: 1 };
    initialEvents = [
      createArenaEvent({
        matchId,
        gameType: "roll_and_drop",
        type: "match.started",
        seq: 1,
        occurredAtMs: nowMs,
        broadcastDelayMs,
        visibility: "public",
        idempotencyKey: `${matchId}:start`,
        payload: { playerIds: resolvedIds },
      }),
    ];
  }

  try {
    const record = await service.registerMatch({
      matchId,
      status,
      broadcastDelayMs,
      initialEngine,
      initialEvents,
    });
    return NextResponse.json(
      {
        ok: true,
        matchId: record.matchId,
        gameType: record.gameType,
        status: record.status,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to launch Arena room" },
      { status: 400 },
    );
  }
}
