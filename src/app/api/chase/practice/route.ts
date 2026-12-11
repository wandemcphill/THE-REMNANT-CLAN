import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createArenaEvent } from "@/lib/arena/events";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
} from "@/lib/arena/http-handlers";
import type { ArenaServerService } from "@/lib/arena/server-service";
import { CHASE_QUESTION_SEED_PACK } from "@/lib/games/chase-question-seed";
import { createChaseMatch } from "@/lib/games/chase";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let service: ArenaServerService;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }

  const nowMs = Date.now();
  const matchId = randomUUID();
  const seed = `${process.env.TRC_ARENA_RNG_SALT?.trim() || "trc-chase-practice"}:${user.id}:${matchId}`;

  const state = createChaseMatch({
    matchId,
    mode: "chase_solo_practice",
    participantIds: [user.id],
    bank: CHASE_QUESTION_SEED_PACK,
    seed,
    nowMs,
    isRanked: false,
  });

  const startEvent = createArenaEvent({
    matchId,
    gameType: "chase",
    type: "match.started",
    seq: 1,
    occurredAtMs: nowMs,
    broadcastDelayMs: 0,
    visibility: "public",
    idempotencyKey: `${matchId}:practice:start`,
    payload: {
      mode: "chase_solo_practice",
      isRanked: false,
      participantIds: [user.id],
    },
  });

  await service.registerMatch({
    matchId,
    status: "live",
    broadcastDelayMs: 0,
    initialEngine: { gameType: "chase", state, seq: 1 },
    initialEvents: [startEvent],
  });

  return NextResponse.json({ ok: true, matchId, isRanked: false });
}
