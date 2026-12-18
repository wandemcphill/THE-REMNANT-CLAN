import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createArenaEvent } from "@/lib/arena/events";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import { createComputerOpponent } from "@/lib/games/coin-pusher/computer";
import { createCoinPusherMatch, hashInviteCode, type CoinPusherSeat } from "@/lib/games/coin-pusher/match";
import { DROP_ZONE_COMPUTER_ID, dropZonePlayEnabled } from "@/lib/games/coin-pusher/rules";
import type { ComputerDifficulty } from "@/lib/games/coin-pusher/types";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function inviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join("");
}

async function memberSeat(userId: string): Promise<CoinPusherSeat> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name, username, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  const displayName = data?.display_name?.trim() || data?.username?.trim() || "Player";
  return {
    playerId: userId,
    displayName,
    ...(data?.avatar_url ? { avatarUrl: data.avatar_url } : {}),
    initials: initialsOf(displayName),
    accentColor: "#D4AF37",
    isComputer: false,
  };
}

export async function GET() {
  if (!dropZonePlayEnabled()) {
    return NextResponse.json({ error: "Drop Zone is not available." }, { status: 403 });
  }
  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }
  const listed = await service.listMatches({ status: "live", limit: 30 });
  const matches = [];
  for (const match of listed) {
    if (match.gameType !== "drop_zone") continue;
    const record = await service.getMatchRecord(match.matchId);
    if (!record || record.engine.gameType !== "drop_zone") continue;
    const state = record.engine.state;
    if (state.mode !== "public" || state.status === "completed") continue;
    matches.push({
      matchId: match.matchId,
      mode: state.mode,
      status: state.status,
      phase: state.phase,
      openSeat: state.openSeat,
      turnNumber: state.turnNumber,
      players: state.seats.map((seat) => ({
        playerId: seat.playerId,
        displayName: seat.displayName,
        score: state.scores[seat.playerId] ?? 0,
        isComputer: seat.isComputer,
      })),
    });
  }
  return NextResponse.json({ ok: true, matches });
}

export async function POST(request: Request) {
  if (!dropZonePlayEnabled()) {
    return NextResponse.json({ error: "Drop Zone is not available." }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const mode = typeof body?.mode === "string" ? body.mode : "";
  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }

  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const seat = await memberSeat(auth.userId);

  if (mode === "join") {
    const matchId = typeof body?.matchId === "string" ? body.matchId.trim() : "";
    if (!matchId) return NextResponse.json({ error: "matchId is required" }, { status: 400 });
    try {
      await service.dispatchCommand({
        matchId,
        clientActionId: `join:${auth.userId}:${matchId}`,
        occurredAtMs: Date.now(),
        action: {
          gameType: "drop_zone",
          type: "join",
          playerId: auth.userId,
          displayName: seat.displayName,
          ...(seat.avatarUrl ? { avatarUrl: seat.avatarUrl } : {}),
          initials: seat.initials,
          ...(typeof body?.inviteCode === "string" ? { inviteCode: body.inviteCode } : {}),
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not join Drop Zone";
      if (!/already seated/i.test(message)) {
        return NextResponse.json({ error: message }, { status: 400 });
      }
    }
    return NextResponse.json({ ok: true, matchId });
  }

  if (mode === "public") {
    const listed = await service.listMatches({ status: "live", limit: 30 });
    for (const match of listed) {
      if (match.gameType !== "drop_zone") continue;
      const record = await service.getMatchRecord(match.matchId);
      if (!record || record.engine.gameType !== "drop_zone") continue;
      const table = record.engine.state;
      if (table.mode !== "public" || !table.openSeat) continue;
      if (table.seats.some((item) => item.playerId === auth.userId)) {
        return NextResponse.json({ ok: true, matchId: match.matchId });
      }
      try {
        await service.dispatchCommand({
          matchId: match.matchId,
          clientActionId: `join:${auth.userId}:${match.matchId}`,
          occurredAtMs: Date.now(),
          action: {
            gameType: "drop_zone",
            type: "join",
            playerId: auth.userId,
            displayName: seat.displayName,
            ...(seat.avatarUrl ? { avatarUrl: seat.avatarUrl } : {}),
            initials: seat.initials,
          },
        });
        return NextResponse.json({ ok: true, matchId: match.matchId });
      } catch {
        // The seat was taken between the list and the join. Open a new table.
      }
    }
  }

  if (mode !== "public" && mode !== "private" && mode !== "solo") {
    return NextResponse.json({ error: "Choose solo, public, private, or join." }, { status: 400 });
  }

  const requestedDifficulty = body?.difficulty;
  const difficulty: ComputerDifficulty =
    requestedDifficulty === "easy" || requestedDifficulty === "normal" || requestedDifficulty === "hard"
      ? requestedDifficulty
      : "normal";
  const cpu = createComputerOpponent(difficulty);
  const code = mode === "private" ? inviteCode() : null;
  const matchId = randomUUID();
  const seats: CoinPusherSeat[] =
    mode === "solo"
      ? [
          seat,
          {
            playerId: DROP_ZONE_COMPUTER_ID,
            displayName: cpu.displayName,
            initials: cpu.initials,
            accentColor: cpu.accentColor,
            isComputer: true,
            difficulty,
            ...(cpu.tagline ? { tagline: cpu.tagline } : {}),
          },
        ]
      : [seat];
  const state = createCoinPusherMatch({
    matchId,
    mode,
    nowMs: Date.now(),
    ...(mode === "solo" ? { ranked: false } : {}),
    seats,
    ...(code ? { inviteCodeHash: hashInviteCode(code) } : {}),
  });
  try {
    await service.registerMatch({
      matchId,
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
      initialEvents: [
        createArenaEvent({
          matchId,
          gameType: "drop_zone",
          type: "match.started",
          seq: 1,
          occurredAtMs: Date.now(),
          visibility: "public",
          idempotencyKey: `${matchId}:start`,
          payload: { mode, playerIds: seats.map((item) => item.playerId) },
        }),
      ],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not start Drop Zone";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  return NextResponse.json(
    { ok: true, matchId, ...(code ? { inviteCode: code } : {}) },
    { status: 201 },
  );
}
