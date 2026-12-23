import { hashStringToSeed, seededRandom } from "@/lib/games/ludo/rng";
import type { TournamentSize } from "./types";

export interface PlannedTable {
  roundNumber: number;
  tableNumber: number;
  label: string;
  isFinal: boolean;
  /** Actual number of entrants planned for this table; a value of 1 represents a bye. */
  seatsExpected: number;
  /** All tables in the preceding round must finish before this table can be populated. */
  feeders: number[];
}

interface SolvedBracket {
  stages: number[][];
  finalists: number;
  playedTables: number;
}

function balancedSizes(entrants: number, tableCount: number): number[] {
  const base = Math.floor(entrants / tableCount);
  const extra = entrants % tableCount;
  return Array.from({ length: tableCount }, (_, i) => base + (i < extra ? 1 : 0));
}

/** A singleton is a bye; any played table advances at most one fewer player than it seats. */
function qualifiersFromSizes(sizes: number[], qualifiersPerTable: number): number {
  return sizes.reduce((sum, size) => sum + (size === 1 ? 1 : Math.min(qualifiersPerTable, size - 1)), 0);
}

function solveBracket(
  entrants: number,
  tableSize: number,
  qualifiersPerTable: number,
  finalTableSize: number,
  memo: Map<number, SolvedBracket | null>
): SolvedBracket | null {
  if (entrants >= 2 && entrants <= finalTableSize) {
    return { stages: [], finalists: entrants, playedTables: 0 };
  }
  if (memo.has(entrants)) return memo.get(entrants) ?? null;

  const minTables = Math.ceil(entrants / tableSize);
  // Allow a single-player bye when an odd number of entrants must be split into 2-player tables.
  const maxTables = Math.ceil(entrants / 2);
  const candidates: SolvedBracket[] = [];

  for (let count = minTables; count <= maxTables; count += 1) {
    const sizes = balancedSizes(entrants, count);
    const nextEntrants = qualifiersFromSizes(sizes, qualifiersPerTable);
    if (nextEntrants < 2 || nextEntrants >= entrants) continue;

    const tail = solveBracket(nextEntrants, tableSize, qualifiersPerTable, finalTableSize, memo);
    if (!tail) continue;
    candidates.push({
      stages: [sizes, ...tail.stages],
      finalists: tail.finalists,
      playedTables: sizes.filter((size) => size > 1).length + tail.playedTables,
    });
  }

  candidates.sort((a, b) =>
    Math.abs(a.finalists - finalTableSize) - Math.abs(b.finalists - finalTableSize) ||
    a.stages.length - b.stages.length ||
    a.playedTables - b.playedTables
  );
  const best = candidates[0] ?? null;
  memo.set(entrants, best);
  return best;
}

/** Configurable Ludo bracket; two-player heats advance one, and odd rounds may contain a bye. */
export function planBracket(
  size: TournamentSize,
  tableSize = 4,
  qualifiersPerTable = 1,
  finalTableSize?: number
): PlannedTable[] {
  if (![8, 16, 32, 36].includes(size)) throw new Error("Tournament size must be 8, 16, 32 or 36");
  if (![2, 3, 4].includes(tableSize)) throw new Error("Ludo tables must seat 2, 3 or 4 players");
  if (!Number.isInteger(qualifiersPerTable) || qualifiersPerTable < 1 || qualifiersPerTable >= tableSize) {
    throw new Error("Qualifiers per table must be at least 1 and fewer than the table size");
  }
  const targetFinalTableSize = finalTableSize ?? (size === 16 ? 4 : size === 36 ? 3 : 2);
  if (![2, 3, 4].includes(targetFinalTableSize)) throw new Error("The final table must seat 2, 3 or 4 players");

  const solved = solveBracket(size, tableSize, qualifiersPerTable, targetFinalTableSize, new Map());
  if (!solved || solved.finalists < 2 || solved.finalists > 4) {
    throw new Error("These tournament settings cannot produce a valid final");
  }

  const out: PlannedTable[] = [];
  let previousTableCount = 0;
  solved.stages.forEach((stageSizes, stageIndex) => {
    const roundNumber = stageIndex + 1;
    const feeders = previousTableCount === 0
      ? []
      : Array.from({ length: previousTableCount }, (_, i) => i + 1);
    stageSizes.forEach((seatsExpected, index) => {
      const tableNumber = index + 1;
      out.push({
        roundNumber,
        tableNumber,
        label: seatsExpected === 1
          ? "Round " + roundNumber + " · Bye " + tableNumber
          : "Round " + roundNumber + " · Table " + tableNumber,
        isFinal: false,
        seatsExpected,
        feeders,
      });
    });
    previousTableCount = stageSizes.length;
  });

  const finalRound = solved.stages.length + 1;
  out.push({
    roundNumber: finalRound,
    tableNumber: 1,
    label: "Final",
    isFinal: true,
    seatsExpected: solved.finalists,
    feeders: previousTableCount === 0 ? [] : Array.from({ length: previousTableCount }, (_, i) => i + 1),
  });
  return out;
}

export function seededShuffle<T>(items: T[], key: string): T[] {
  const rng = seededRandom(hashStringToSeed(key));
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
