import { randomUUID } from "node:crypto";
import { singleElimination } from "@/lib/tournaments/brackets";
import type { BoardTournamentMatchRow } from "./model";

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
  return nodes.map((node) => {
    const previousByes = nodes.filter(
      (candidate) => candidate.status === "bye" && candidate.winnerNextKey === node.key,
    );
    const slotOneReady =
      node.round === 1 ||
      previousByes.some((candidate) => candidate.winnerNextSlot === 1);
    const slotTwoReady =
      node.round === 1 ||
      previousByes.some((candidate) => candidate.winnerNextSlot === 2);
    const status =
      node.status === "bye"
        ? "bye"
        : node.status === "ready" && slotOneReady && slotTwoReady
          ? "ready"
          : "pending";

    return {
      id: idByKey.get(node.key)!,
      tournamentId,
      matchKey: node.key,
      roundNumber: node.round,
      matchNumber: node.position + 1,
      label: node.label ?? (node.round === Math.log2(Math.pow(2, Math.ceil(Math.log2(seededUserIds.length)))) ? "Final" : `Round ${node.round}`),
      status,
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
