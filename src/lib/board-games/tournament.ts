import { randomUUID } from "node:crypto";
import { singleElimination } from "@/lib/tournaments/brackets";
import type { BoardTournamentMatchRow, BoardTournamentMatchStatus } from "./model";

export const MIN_CHECKERS_TOURNAMENT_ENTRANTS = 2;
export const MAX_CHECKERS_TOURNAMENT_ENTRANTS = 64;

export function planCheckersTournamentBracket(
  tournamentId: string,
  seededUserIds: string[],
  thirdPlace = false,
  now = Date.now(),
): BoardTournamentMatchRow[] {
  if (
    seededUserIds.length < MIN_CHECKERS_TOURNAMENT_ENTRANTS ||
    seededUserIds.length > MAX_CHECKERS_TOURNAMENT_ENTRANTS ||
    new Set(seededUserIds).size !== seededUserIds.length
  ) {
    throw new Error("A Checkers tournament needs 2–64 unique entrants.");
  }

  const nodes = singleElimination(seededUserIds, false, thirdPlace);
  const idByKey = new Map(nodes.map((node) => [node.key, randomUUID()]));
  type PlannedNode = Omit<(typeof nodes)[number], "status"> & { status: BoardTournamentMatchStatus };
  const byKey = new Map<string, PlannedNode>(
    nodes.map((node) => [node.key, {
      ...node,
      status: node.status as BoardTournamentMatchStatus,
      slots: node.slots.map((slot) => ({ ...slot })),
    }]),
  );

  // Initial planner resolves first-round byes. Resolve every later bye as
  // feeder results become known, so 5/9/17/... entrants cannot stall in round 2+.
  const lastRound = Math.max(...nodes.map((node) => node.round));
  for (let round = 2; round <= lastRound; round += 1) {
    for (const original of nodes.filter((node) => node.round === round)) {
      const node = byKey.get(original.key)!;
      const resolveSlot = (slot: 1 | 2) => {
        const winnerFeeders = nodes.filter((source) =>
          source.winnerNextKey === node.key && source.winnerNextSlot === slot,
        );
        const loserFeeders = nodes.filter((source) =>
          source.loserNextKey === node.key && source.loserNextSlot === slot,
        );
        const feeders = [...winnerFeeders.map((source) => ({ source, kind: "winner" as const })), ...loserFeeders.map((source) => ({ source, kind: "loser" as const }))];
        if (feeders.length === 0) return { ready: node.slots[slot - 1].participantId !== null };
        const resolved = feeders.every(({ source }) => {
          const live = byKey.get(source.key);
          return Boolean(live && ["bye", "completed", "cancelled"].includes(live.status));
        });
        if (resolved) {
          const participant = feeders
            .map(({ source, kind }) => {
              const live = byKey.get(source.key)!;
              return kind === "winner" ? live.winnerId : live.loserId;
            })
            .find((id): id is string => Boolean(id));
          node.slots[slot - 1].participantId = participant ?? null;
        }
        return { ready: resolved };
      };

      const one = resolveSlot(1);
      const two = resolveSlot(2);
      if (!one.ready || !two.ready) {
        node.status = "pending";
        continue;
      }

      const players = node.slots.map((slot) => slot.participantId).filter((id): id is string => Boolean(id));
      if (players.length === 2) {
        node.status = "ready";
      } else if (players.length === 1) {
        node.status = "bye";
        node.winnerId = players[0];
        node.loserId = null;
        if (node.winnerNextKey && node.winnerNextSlot) {
          const next = byKey.get(node.winnerNextKey);
          if (next) next.slots[node.winnerNextSlot - 1].participantId = players[0];
        }
      } else {
        node.status = "cancelled";
      }
    }
  }

  return [...byKey.values()].map((node) => {
    const previousWinnerByes = nodes.filter((candidate) =>
      candidate.status === "bye" && candidate.winnerNextKey === node.key,
    );
    const previousLoserByes = nodes.filter((candidate) =>
      candidate.status === "bye" && candidate.loserNextKey === node.key,
    );
    const slotOneReady = node.round === 1 || previousWinnerByes.some((candidate) => candidate.winnerNextSlot === 1) ||
      previousLoserByes.some((candidate) => candidate.loserNextSlot === 1) ||
      nodes.filter((candidate) => candidate.winnerNextKey === node.key && candidate.winnerNextSlot === 1)
        .every((candidate) => ["bye", "completed", "cancelled"].includes(byKey.get(candidate.key)!.status)) &&
      nodes.filter((candidate) => candidate.loserNextKey === node.key && candidate.loserNextSlot === 1)
        .every((candidate) => ["bye", "completed", "cancelled"].includes(byKey.get(candidate.key)!.status));
    const slotTwoReady = node.round === 1 || previousWinnerByes.some((candidate) => candidate.winnerNextSlot === 2) ||
      previousLoserByes.some((candidate) => candidate.loserNextSlot === 2) ||
      nodes.filter((candidate) => candidate.winnerNextKey === node.key && candidate.winnerNextSlot === 2)
        .every((candidate) => ["bye", "completed", "cancelled"].includes(byKey.get(candidate.key)!.status)) &&
      nodes.filter((candidate) => candidate.loserNextKey === node.key && candidate.loserNextSlot === 2)
        .every((candidate) => ["bye", "completed", "cancelled"].includes(byKey.get(candidate.key)!.status));

    return {
      id: idByKey.get(node.key)!,
      tournamentId,
      matchKey: node.key,
      roundNumber: node.round,
      matchNumber: node.position + 1,
      label: node.label ?? (node.round === Math.log2(Math.pow(2, Math.ceil(Math.log2(seededUserIds.length)))) ? "Final" : `Round ${node.round}`),
      status: node.status === "ready" && slotOneReady && slotTwoReady ? "ready" : node.status,
      slotOneUserId: node.slots[0]?.participantId ?? null,
      slotTwoUserId: node.slots[1]?.participantId ?? null,
      slotOneReady,
      slotTwoReady,
      winnerUserId: node.winnerId,
      loserUserId: node.loserId,
      winnerNextMatchId: node.winnerNextKey ? idByKey.get(node.winnerNextKey) ?? null : null,
      winnerNextSlot: node.winnerNextSlot ?? null,
      loserNextMatchId: node.loserNextKey ? idByKey.get(node.loserNextKey) ?? null : null,
      loserNextSlot: node.loserNextSlot ?? null,
      boardRoomId: null,
      boardMatchId: null,
      roomCode: null,
      progressionAdvanced: false,
      createdAt: now,
      completedAt: null,
    };
  });
}

/** Splits the platform's third-place share between the two semifinal losers when no bronze match is configured. */
export function tournamentPrizePlacements(
  matches: readonly BoardTournamentMatchRow[],
  championUserId: string,
): Array<{ userId: string; position: number }> {
  const final = matches.find((match) => match.label === "Final" || match.matchKey.startsWith("U") && match.winnerNextMatchId === null && match.status === "completed");
  const runnerUp = final?.loserUserId ?? null;
  const bronze = matches.find((match) => match.matchKey === "3P");
  const bronzeWinner = bronze?.winnerUserId ?? null;
  const bronzeLoser = bronze?.loserUserId ?? null;
  const semifinalLosers = matches
    .filter((match) => match.status === "completed" && match.winnerNextMatchId === final?.id)
    .map((match) => match.loserUserId)
    .filter((id): id is string => Boolean(id));
  const rows: Array<{ userId: string; position: number }> = [{ userId: championUserId, position: 1 }];
  if (runnerUp) rows.push({ userId: runnerUp, position: 2 });
  if (bronzeWinner) rows.push({ userId: bronzeWinner, position: 3 });
  else if (semifinalLosers.length > 0) {
    for (const id of semifinalLosers) rows.push({ userId: id, position: 3 });
  }
  if (bronzeLoser) rows.push({ userId: bronzeLoser, position: 4 });
  return rows;
}
