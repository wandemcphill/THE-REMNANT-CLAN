import { randomUUID } from "node:crypto";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import {
  MatchmakingQueue,
  type MatchmakingQueueMode,
  type QueueTicket,
} from "@/lib/arena/matchmaking-leaderboards";
import type { ArenaEventEnvelope } from "@/lib/arena/events";
import type { OrchestratedEngineState } from "@/lib/arena/match-orchestrator";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";

export const SERVER_QUEUE_RATING = 1000;

export function groupForUser(
  tickets: readonly QueueTicket[],
  userId: string,
  nowMs: number
): { participantIds: string[] } | null {
  const queue = new MatchmakingQueue();
  for (const ticket of tickets) queue.enqueue(ticket);
  const group = queue
    .matchReadyGroups(nowMs)
    .find((ready) => ready.participantIds.includes(userId));
  return group ? { participantIds: group.participantIds } : null;
}

/** True only when every claimed ticket is still waiting at the same timestamp. */
export function claimKeepsEveryTicket(
  waiting: readonly { userId: string; enqueuedAtMs: number }[],
  claimed: readonly { userId: string; enqueuedAtMs: number }[]
): boolean {
  if (claimed.length < 2) return false;
  return claimed.every((member) =>
    waiting.some(
      (row) => row.userId === member.userId && row.enqueuedAtMs === member.enqueuedAtMs
    )
  );
}

export function buildQueuedQuizMatch(input: {
  mode: MatchmakingQueueMode;
  participantIds: readonly string[];
  serverRngSalt: string;
  nowMs: number;
  matchId?: string;
}): {
  matchId: string;
  initialEngine: OrchestratedEngineState;
  initialEvents: ArenaEventEnvelope[];
} {
  const salt = input.serverRngSalt.trim();
  if (!salt) {
    throw new Error("Competitive Arena matches require TRC_ARENA_RNG_SALT.");
  }
  const matchId = input.matchId ?? randomUUID();
  const { state, events } = createQuizArenaMatch({
    matchId,
    mode: input.mode,
    participantIds: [...input.participantIds],
    participantExposedFamilyIds: {},
    bank: NAIJA_QUIZ_SEED_PACK,
    questionCount: 5,
    seed: `${salt}:${matchId}`,
    nowMs: input.nowMs,
  });
  return {
    matchId,
    initialEngine: { gameType: "quiz_arena", state },
    initialEvents: events,
  };
}
