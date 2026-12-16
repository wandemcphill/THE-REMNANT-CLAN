import { generateQualificationHeats } from "@/lib/tournaments/brackets";
import { TOURNAMENT } from "@/lib/games/property-tycoon/catalogue";

/** Pure planning for Property Tycoon tournaments (2..32 entrants, tables of up to 4). */

export const MAX_ENTRANTS = TOURNAMENT.max_entrants; // 32
export const PLAYERS_PER_TABLE = TOURNAMENT.players_per_table; // 4

export interface PlannedTable {
  tableNumber: number;
  playerIds: string[];
  advancingCount: number;
}

export interface PlannedRound {
  roundNumber: number;
  isFinal: boolean;
  tables: PlannedTable[];
}

/** 32 -> 8 tables x top2 -> 16 -> 4 tables x top1 -> 4 -> final table. */
export function advancingPerTable(playersInRound: number): number {
  return playersInRound > 16 ? 2 : 1;
}

export function planRound(seededPlayerIds: string[], roundNumber: number): PlannedRound {
  const n = seededPlayerIds.length;
  if (n < 2) throw new Error("A round needs at least 2 players");
  if (n > MAX_ENTRANTS) throw new Error(`At most ${MAX_ENTRANTS} entrants`);
  if (n <= PLAYERS_PER_TABLE) {
    return { roundNumber, isFinal: true, tables: [{ tableNumber: 1, playerIds: [...seededPlayerIds], advancingCount: 1 }] };
  }
  const heats = generateQualificationHeats(seededPlayerIds, PLAYERS_PER_TABLE);
  const adv = advancingPerTable(n);
  return {
    roundNumber,
    isFinal: false,
    tables: heats.map((h) => ({
      tableNumber: h.heatNumber,
      playerIds: h.participantIds,
      // never advance a whole table
      advancingCount: Math.max(1, Math.min(adv, h.participantIds.length - 1)),
    })),
  };
}

/** Number of rounds (including the final) for n entrants. */
export function roundCountFor(n: number): number {
  let players = n;
  let rounds = 1;
  while (players > PLAYERS_PER_TABLE) {
    const plan = planRound(Array.from({ length: players }, (_, i) => `p${i}`), rounds);
    players = plan.tables.reduce((a, t) => a + t.advancingCount, 0);
    rounds += 1;
  }
  return rounds;
}

/** Pick advancers from a finished table's ranked standings (best first). */
export function pickAdvancers(rankedPlayerIds: string[], advancingCount: number): string[] {
  return rankedPlayerIds.slice(0, advancingCount);
}

/** Final placings -> prize shares from the shipped tournament config (55/30/15, renormalised). */
export function tournamentPrizeShares(rankedPlayerIds: string[]): { playerId: string; rank: number; sharePct: number }[] {
  const places = Math.min(3, rankedPlayerIds.length);
  if (places === 0) return [];
  const base = TOURNAMENT.prize_distribution.slice(0, places).map((p) => p.share_pct);
  const total = base.reduce((a, b) => a + b, 0);
  const shares = base.map((s) => Math.floor((s / total) * 100));
  shares[0] += 100 - shares.reduce((a, b) => a + b, 0);
  return shares.map((sharePct, i) => ({ playerId: rankedPlayerIds[i], rank: i + 1, sharePct }));
}
