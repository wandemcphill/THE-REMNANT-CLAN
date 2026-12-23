import { hashStringToSeed, seededRandom } from "./seeded-random";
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
  return Array.from({ length: tableCount }, (_, index) => base + (index < extra ? 1 : 0));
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
  if (entrants === finalTableSize) return { stages: [], finalists: entrants, playedTables: 0 };
  if (entrants < finalTableSize || entrants < 2) return null;
  if (memo.has(entrants)) return memo.get(entrants) ?? null;

  const minTables = Math.ceil(entrants / tableSize);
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

  candidates.sort((a, b) => a.stages.length - b.stages.length || a.playedTables - b.playedTables);
  const best = candidates[0] ?? null;
  memo.set(entrants, best);
  return best;
}

function renderSolvedBracket(solved: SolvedBracket): PlannedTable[] {
  const out: PlannedTable[] = [];
  let previousTableCount = 0;
  solved.stages.forEach((stageSizes, stageIndex) => {
    const roundNumber = stageIndex + 1;
    const feeders = previousTableCount === 0
      ? []
      : Array.from({ length: previousTableCount }, (_, index) => index + 1);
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
    feeders: previousTableCount === 0 ? [] : Array.from({ length: previousTableCount }, (_, index) => index + 1),
  });
  return out;
}

function exactBracket(
  entrants: number,
  tableSize: number,
  qualifiersPerTable: number,
  finalTableSize: number
): PlannedTable[] {
  const solved = solveBracket(entrants, tableSize, qualifiersPerTable, finalTableSize, new Map());
  if (!solved || solved.finalists !== finalTableSize) {
    throw new Error("These tournament settings cannot produce a valid final");
  }
  return renderSolvedBracket(solved);
}

/** Build a bracket for the actual number of verified players currently advancing (2–36).
 * When no-shows make the requested final size unreachable, it safely selects the largest
 * achievable final size below the organiser's maximum rather than stalling the tournament.
 */
export function planBracketForEntrants(
  entrants: number,
  tableSize: number,
  qualifiersPerTable: number,
  finalTableSize: number
): PlannedTable[] {
  if (!Number.isInteger(entrants) || entrants < 2 || entrants > 36) {
    throw new Error("A Ludo bracket needs between 2 and 36 entrants");
  }
  if (![2, 3, 4].includes(tableSize)) throw new Error("Ludo tables must seat 2, 3 or 4 players");
  if (!Number.isInteger(qualifiersPerTable) || qualifiersPerTable < 1 || qualifiersPerTable >= tableSize) {
    throw new Error("Qualifiers per table must be at least 1 and fewer than the table size");
  }
  if (![2, 3, 4].includes(finalTableSize)) throw new Error("The final table size must be 2, 3 or 4");

  const maxFinalSize = Math.min(finalTableSize, entrants);
  for (let target = maxFinalSize; target >= 2; target -= 1) {
    try {
      return exactBracket(entrants, tableSize, qualifiersPerTable, target);
    } catch {
      // Try a smaller final when the actual qualifier count cannot fill the requested size.
    }
  }
  throw new Error("The remaining qualifiers cannot be arranged into a valid final");
}

/** Supported public tournament sizes retain the original size-specific final defaults. */
export function planBracket(
  size: TournamentSize,
  tableSize = 4,
  qualifiersPerTable = 1,
  finalTableSize?: number
): PlannedTable[] {
  if (![8, 16, 32, 36].includes(size)) throw new Error("Tournament size must be 8, 16, 32 or 36");
  const targetFinalTableSize = finalTableSize ?? (size === 16 ? 4 : size === 36 ? 3 : 2);
  return exactBracket(size, tableSize, qualifiersPerTable, targetFinalTableSize);
}

export function seededShuffle<T>(items: T[], key: string): T[] {
  const rng = seededRandom(hashStringToSeed(key));
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(rng() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
