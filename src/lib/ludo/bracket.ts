import { hashStringToSeed, seededRandom } from "@/lib/games/ludo/rng";
import type { TournamentSize } from "./types";

/**
 * Pure bracket planner. Every table seats at most four players and its winner advances:
 *   8 players  -> Round 1: 2 tables of 4            -> Final: 2 players
 *   16 players -> Round 1: 4 tables of 4            -> Final: 4 players
 *   32 players -> Round 1: 8 tables of 4 -> Round 2: 2 semi-finals of 4 -> Final: 2 players
 */
export interface PlannedTable {
  roundNumber: number;
  tableNumber: number;
  label: string;
  isFinal: boolean;
  /** Seats expected at this table (4 for round 1, the number of feeder tables afterwards). */
  seatsExpected: number;
  /** Feeder table numbers in the previous round (empty for round 1). */
  feeders: number[];
}

export function planBracket(size: TournamentSize): PlannedTable[] {
  if (size !== 8 && size !== 16 && size !== 32) throw new Error("Tournament size must be 8, 16 or 32");
  const rounds: number[] = [size / 4]; // tables per round
  while (rounds[rounds.length - 1] > 1) {
    const prev = rounds[rounds.length - 1];
    rounds.push(prev >= 8 ? prev / 4 : 1);
  }
  const out: PlannedTable[] = [];
  rounds.forEach((tables, idx) => {
    const roundNumber = idx + 1;
    const isFinalRound = tables === 1;
    for (let t = 1; t <= tables; t += 1) {
      let feeders: number[] = [];
      if (idx > 0) {
        const per = rounds[idx - 1] / tables;
        feeders = Array.from({ length: per }, (_, k) => (t - 1) * per + k + 1);
      }
      out.push({
        roundNumber,
        tableNumber: t,
        label: isFinalRound ? "Final" : idx === 0 ? `Round 1 · Table ${t}` : `Semi-final ${t}`,
        isFinal: isFinalRound,
        seatsExpected: idx === 0 ? 4 : feeders.length,
        feeders,
      });
    }
  });
  return out;
}

/** Deterministic Fisher-Yates shuffle keyed by the tournament id (auditable, not client-influenced). */
export function seededShuffle<T>(items: T[], key: string): T[] {
  const rng = seededRandom(hashStringToSeed(key));
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
