/**
 * Pure tournament math for Penalty Clash: fixture generation, bracket advancement, round-robin standings
 * and champion/runner-up resolution. All state transitions are expressed as fixture patches so the service can
 * re-run them safely (every patch is idempotent).
 */

import { roundRobinRounds, singleElimination } from "@/lib/tournaments/brackets";
import type { TournamentFormat } from "./game-types";
import type { PcFixture } from "./types";

export interface FixturePatch {
  key: string;
  patch: Partial<Pick<PcFixture, "slot1UserId" | "slot2UserId" | "status">>;
}

export function buildFixtures(tournamentId: string, format: TournamentFormat, seededUserIds: string[]): PcFixture[] {
  if (seededUserIds.length < 2) throw new Error("At least 2 entrants are required");
  if (format === "single_elimination") {
    return singleElimination(seededUserIds).map((n) => ({
      tournamentId,
      fixtureKey: n.key,
      roundNumber: n.round,
      position: n.position,
      label: n.label ?? null,
      slot1UserId: n.slots[0].participantId,
      slot2UserId: n.slots[1].participantId,
      status: n.status === "bye" ? "bye" : n.status === "ready" ? "ready" : "pending",
      winnerUserId: n.status === "bye" ? n.winnerId : null,
      slot1Score: null,
      slot2Score: null,
      arenaMatchId: null,
      winnerNextKey: n.winnerNextKey ?? null,
      winnerNextSlot: n.winnerNextSlot ?? null,
    }));
  }
  const rounds = roundRobinRounds(seededUserIds);
  return rounds.flatMap((pairs, r) =>
    pairs.map(([a, b], i) => ({
      tournamentId,
      fixtureKey: `RR${r + 1}-${i}`,
      roundNumber: r + 1,
      position: i,
      label: `Round ${r + 1}`,
      slot1UserId: a,
      slot2UserId: b,
      status: "ready" as const,
      winnerUserId: null,
      slot1Score: null,
      slot2Score: null,
      arenaMatchId: null,
      winnerNextKey: null,
      winnerNextSlot: null,
    })),
  );
}

/**
 * After fixtures complete, place winners into their next-round slots and mark fixtures `ready` once both slots
 * are filled. Safe to call repeatedly: it only emits patches that change something.
 */
export function advancementPatches(fixtures: readonly PcFixture[]): FixturePatch[] {
  const byKey = new Map(fixtures.map((f) => [f.fixtureKey, { ...f }]));
  const patches: FixturePatch[] = [];
  for (const f of fixtures) {
    if ((f.status !== "completed" && f.status !== "bye") || !f.winnerUserId || !f.winnerNextKey || !f.winnerNextSlot) continue;
    const next = byKey.get(f.winnerNextKey);
    if (!next || next.status === "completed" || next.status === "live") continue;
    const field = f.winnerNextSlot === 1 ? "slot1UserId" : "slot2UserId";
    const patch: FixturePatch["patch"] = {};
    if (next[field] !== f.winnerUserId) {
      next[field] = f.winnerUserId;
      patch[field] = f.winnerUserId;
    }
    if (next.status === "pending" && next.slot1UserId && next.slot2UserId) {
      next.status = "ready";
      patch.status = "ready";
    }
    if (Object.keys(patch).length) patches.push({ key: next.fixtureKey, patch });
  }
  return patches;
}

export interface RoundRobinRow {
  userId: string;
  played: number;
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

export function roundRobinStandings(fixtures: readonly PcFixture[], seededUserIds: readonly string[]): RoundRobinRow[] {
  const rows = new Map<string, RoundRobinRow>(
    seededUserIds.map((u) => [u, { userId: u, played: 0, wins: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }]),
  );
  const h2h = new Map<string, string>();
  for (const f of fixtures) {
    if (f.status !== "completed" || !f.slot1UserId || !f.slot2UserId || !f.winnerUserId) continue;
    const a = rows.get(f.slot1UserId);
    const b = rows.get(f.slot2UserId);
    if (!a || !b) continue;
    a.played += 1;
    b.played += 1;
    a.goalsFor += f.slot1Score ?? 0;
    a.goalsAgainst += f.slot2Score ?? 0;
    b.goalsFor += f.slot2Score ?? 0;
    b.goalsAgainst += f.slot1Score ?? 0;
    const w = f.winnerUserId === a.userId ? a : b;
    const l = w === a ? b : a;
    w.wins += 1;
    w.points += 3;
    l.losses += 1;
    h2h.set([a.userId, b.userId].sort().join("|"), w.userId);
  }
  const seedIndex = new Map(seededUserIds.map((u, i) => [u, i]));
  return [...rows.values()].sort((x, y) => {
    if (y.points !== x.points) return y.points - x.points;
    const gd = y.goalsFor - y.goalsAgainst - (x.goalsFor - x.goalsAgainst);
    if (gd !== 0) return gd;
    if (y.goalsFor !== x.goalsFor) return y.goalsFor - x.goalsFor;
    const head = h2h.get([x.userId, y.userId].sort().join("|"));
    if (head === x.userId) return -1;
    if (head === y.userId) return 1;
    return (seedIndex.get(x.userId) ?? 0) - (seedIndex.get(y.userId) ?? 0);
  });
}

export interface TournamentOutcome {
  championUserId: string;
  runnerUpUserId: string | null;
  finalScore: string;
}

/** Returns null while the tournament is still undecided. */
export function resolveOutcome(
  format: TournamentFormat,
  fixtures: readonly PcFixture[],
  seededUserIds: readonly string[],
): TournamentOutcome | null {
  if (fixtures.length === 0) return null;
  if (format === "single_elimination") {
    const maxRound = Math.max(...fixtures.map((f) => f.roundNumber));
    const final = fixtures.find((f) => f.roundNumber === maxRound && !f.winnerNextKey);
    if (!final || final.status !== "completed" || !final.winnerUserId) return null;
    const champion = final.winnerUserId;
    const runnerUp = final.slot1UserId === champion ? final.slot2UserId : final.slot1UserId;
    const championScore = final.slot1UserId === champion ? final.slot1Score : final.slot2Score;
    const runnerScore = final.slot1UserId === champion ? final.slot2Score : final.slot1Score;
    return { championUserId: champion, runnerUpUserId: runnerUp, finalScore: `${championScore ?? 0}-${runnerScore ?? 0}` };
  }
  if (!fixtures.every((f) => f.status === "completed")) return null;
  const table = roundRobinStandings(fixtures, seededUserIds);
  const top = table[0];
  if (!top) return null;
  return {
    championUserId: top.userId,
    runnerUpUserId: table[1]?.userId ?? null,
    finalScore: `${top.wins}W-${top.losses}L`,
  };
}
