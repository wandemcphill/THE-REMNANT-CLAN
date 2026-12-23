import { hashStringToSeed, seededRandom } from "@/lib/games/ludo/rng";
import type { TournamentSize } from "./types";

export interface PlannedTable {
  roundNumber: number;
  tableNumber: number;
  label: string;
  isFinal: boolean;
  seatsExpected: number;
  feeders: number[];
}

/** Winner-advances Ludo bracket; tables contain 2–4 players. */
export function planBracket(size: TournamentSize, tableSize = 4): PlannedTable[] {
  if (![8, 16, 32, 36].includes(size)) throw new Error("Tournament size must be 8, 16, 32 or 36");
  if (![2, 3, 4].includes(tableSize)) throw new Error("Ludo tables must seat 2, 3 or 4 players");
  const rounds: Array<{ count: number; sizes: number[] }> = [];
  let entrants = size;
  for (let guard = 0; guard < 16; guard += 1) {
    const count = Math.ceil(entrants / tableSize);
    const base = Math.floor(entrants / count);
    const extra = entrants % count;
    const sizes = Array.from({ length: count }, (_, i) => base + (i >= count - extra ? 1 : 0));
    rounds.push({ count, sizes });
    if (count === 1) break;
    entrants = count;
  }
  if (rounds[rounds.length - 1]?.count !== 1) throw new Error("Could not produce a final table");
  const out: PlannedTable[] = [];
  rounds.forEach((round, idx) => {
    let feeder = 1;
    for (let table = 1; table <= round.count; table += 1) {
      let feeders: number[] = [];
      if (idx > 0) {
        const prevCount = rounds[idx - 1].count;
        const per = Math.floor(prevCount / round.count);
        const extra = prevCount % round.count;
        const count = per + (table > round.count - extra ? 1 : 0);
        const start = (table - 1) * per + Math.min(table - 1, extra) + 1;
        feeders = Array.from({ length: count }, (_, i) => start + i);
      }
      out.push({
        roundNumber: idx + 1,
        tableNumber: table,
        label: round.count === 1 ? "Final" : idx === 0 ? `Round 1 · Table ${table}` : `Round ${idx + 1} · Table ${table}`,
        isFinal: round.count === 1,
        seatsExpected: idx === 0 ? round.sizes[table - 1] : feeders.length,
        feeders,
      });
      feeder += 1;
    }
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
