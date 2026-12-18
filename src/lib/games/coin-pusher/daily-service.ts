import type { ArenaServerService } from "@/lib/arena/server-service";
import {
  computeDailyBoardSeed,
  createDailyTournamentState,
  getUtcDateKey,
  sortTournamentLeaderboard,
} from "./engine/dailyTournament";
import type { CoinPusherMatchState } from "./match";
import type { DailyTournamentState, TournamentEntry } from "./types";

/**
 * Aggregates real completed Daily Seeded Tournament runs for a UTC day into one
 * best-run-per-player leaderboard with zero synthetic/demo entries.
 */
export function buildDailyTournamentLeaderboard(
  matches: ReadonlyArray<CoinPusherMatchState>,
  opts?: { dateKey?: string; viewerUserId?: string | null },
): TournamentEntry[] {
  const dateKey = opts?.dateKey ?? getUtcDateKey();
  const viewerUserId = opts?.viewerUserId ?? null;
  const rawEntries: Array<{ playerId: string; entry: TournamentEntry }> = [];

  for (const state of matches) {
    if (state.mode !== "daily_tournament" || state.status !== "completed") continue;
    if (state.dailyDateKey !== dateKey) continue;
    const seat = state.seats.find((s) => !s.isComputer);
    if (!seat) continue;
    rawEntries.push({
      playerId: seat.playerId,
      entry: {
        entryId: state.matchId,
        playerName: seat.displayName,
        initials: seat.initials,
        score: state.scores[seat.playerId] ?? 0,
        coinsCollected: state.coinsCollectedByPlayer[seat.playerId] ?? 0,
        dropsUsed: state.history.length,
        dateKey,
        submittedAt: state.phaseStartedAtMs || 0,
        isCurrentUser: Boolean(viewerUserId && seat.playerId === viewerUserId),
      },
    });
  }

  // Keep only each player's highest-scoring (then earliest) run for the UTC day.
  const sorted = sortTournamentLeaderboard(rawEntries.map((item) => item.entry));
  const playerByMatch = new Map(rawEntries.map((item) => [item.entry.entryId, item.playerId]));
  const seenPlayers = new Set<string>();
  const bestByPlayer: TournamentEntry[] = [];
  for (const entry of sorted) {
    const pid = playerByMatch.get(entry.entryId);
    if (!pid || seenPlayers.has(pid)) continue;
    seenPlayers.add(pid);
    bestByPlayer.push(entry);
  }
  return bestByPlayer;
}

export async function loadDailyTournamentSummary(
  service: ArenaServerService,
  opts?: { viewerUserId?: string | null; nowMs?: number },
): Promise<DailyTournamentState> {
  const dateKey = getUtcDateKey(opts?.nowMs ? new Date(opts.nowMs) : new Date());
  const listed = await service.listMatches({ status: "completed", limit: 50 });
  const dailyMatches: CoinPusherMatchState[] = [];
  for (const match of listed) {
    if (match.gameType !== "drop_zone") continue;
    const record = await service.getMatchRecord(match.matchId);
    if (!record || record.engine.gameType !== "drop_zone") continue;
    dailyMatches.push(record.engine.state);
  }
  const leaderboard = buildDailyTournamentLeaderboard(dailyMatches, {
    dateKey,
    viewerUserId: opts?.viewerUserId,
  });
  return {
    ...createDailyTournamentState(dateKey, leaderboard),
    boardSeed: computeDailyBoardSeed(dateKey),
  };
}
