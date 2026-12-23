/**
 * Shared, game-agnostic tournament configuration and progression planner.
 *
 * Game engines remain responsible for verifying match results. This module only
 * validates organiser-selected rules and plans table/qualification structure.
 */
export type TournamentGame = "whot" | "ludo" | "checkers" | "monopoly";
export type WhotVictoryMode = "finish_out" | "deck_exhaustion_lowest_cards";
export type LudoVictoryMode = "race_finish" | "placement_points";
export type CheckersVictoryMode = "decisive_win" | "points";
export type MonopolyVictoryMode = "last_tycoon" | "timed_net_worth" | "target_net_worth";
export type TournamentFormat = "knockout" | "qualifying" | "points";
export type TieBreakRule = "game_defined" | "head_to_head" | "lowest_score" | "seed_order";

export interface TournamentRulesConfig {
  game: TournamentGame;
  /** Match-level victory condition. The selected game adapter validates support. */
  victoryMode: WhotVictoryMode | LudoVictoryMode | CheckersVictoryMode | MonopolyVictoryMode;
  format: TournamentFormat;
  participantLimit: number;
  tableSize: number;
  qualifiersPerTable: number;
  finalTableSize: number;
  /** Percentages by finishing position; must total exactly 100 for paid tournaments. */
  prizePercentages: number[];
  tieBreak: TieBreakRule;
  turnTimerSeconds: number;
}

export interface PlannedTournamentTable {
  round: number;
  table: number;
  label: string;
  playerIds: string[];
  qualifiersRequired: number;
  isFinal: boolean;
}

export interface PlannedTournamentRound {
  round: number;
  label: string;
  tables: PlannedTournamentTable[];
  entrants: number;
  advancing: number;
}

export interface TournamentPlan {
  rounds: PlannedTournamentRound[];
  finalTableSize: number;
  totalEntrants: number;
}

export function validateTournamentRules(
  rules: TournamentRulesConfig,
  options: { paid?: boolean } = {},
): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(rules.participantLimit) || rules.participantLimit < 2 || rules.participantLimit > 256)
    errors.push("Participant limit must be between 2 and 256.");
  if (!Number.isInteger(rules.tableSize) || rules.tableSize < 2 || rules.tableSize > 6)
    errors.push("Table size must be between 2 and 6.");
  if (!Number.isInteger(rules.finalTableSize) || rules.finalTableSize < 2 || rules.finalTableSize > 6)
    errors.push("Final table size must be between 2 and 6.");
  if (!Number.isInteger(rules.qualifiersPerTable) || rules.qualifiersPerTable < 1 || rules.qualifiersPerTable >= rules.tableSize)
    errors.push("Each qualifying table must advance at least one player and eliminate at least one player.");
  if (!Number.isInteger(rules.turnTimerSeconds) || rules.turnTimerSeconds < 10 || rules.turnTimerSeconds > 300)
    errors.push("Turn timer must be between 10 and 300 seconds.");
  if (!Array.isArray(rules.prizePercentages) || rules.prizePercentages.some((v) => !Number.isFinite(v) || v < 0 || v > 100))
    errors.push("Prize percentages must be between 0 and 100.");
  else if (options.paid && (rules.prizePercentages.length === 0 || Math.abs(rules.prizePercentages.reduce((a, b) => a + b, 0) - 100) > 0.0001))
    errors.push("Paid tournament prize percentages must total exactly 100.");
  if (rules.prizePercentages.length > rules.participantLimit)
    errors.push("Prize positions cannot exceed the participant limit.");
  if (rules.format === "points" && rules.game !== "ludo" && rules.game !== "checkers")
    errors.push("Points progression is only supported by game adapters that provide verified scoring.");
  const validVictoryModes: Record<TournamentGame, string[]> = {
    whot: ["finish_out", "deck_exhaustion_lowest_cards"],
    ludo: ["race_finish", "placement_points"],
    checkers: ["decisive_win", "points"],
    monopoly: ["last_tycoon", "timed_net_worth", "target_net_worth"],
  };
  if (!validVictoryModes[rules.game].includes(rules.victoryMode))
    errors.push("The selected victory condition is not supported by this game.");
  return errors;
}

/** Balanced deterministic grouping; never creates a one-player table. */
export function allocateTournamentGroups<T>(entrants: readonly T[], maxTableSize: number): T[][] {
  if (!Number.isInteger(maxTableSize) || maxTableSize < 2 || maxTableSize > 6)
    throw new Error("Table size must be between 2 and 6.");
  if (entrants.length < 2) throw new Error("At least two entrants are required.");
  const tableCount = Math.ceil(entrants.length / maxTableSize);
  const base = Math.floor(entrants.length / tableCount);
  const extra = entrants.length % tableCount;
  const groups: T[][] = [];
  let cursor = 0;
  for (let i = 0; i < tableCount; i += 1) {
    const size = base + (i >= tableCount - extra ? 1 : 0);
    groups.push(entrants.slice(cursor, cursor + size));
    cursor += size;
  }
  if (groups.some((group) => group.length < 2 || group.length > maxTableSize))
    throw new Error("Could not allocate a valid set of tournament tables.");
  return groups;
}

/**
 * Plans rounds from organiser rules. Qualifier counts apply to every non-final
 * table; the final table contains all remaining entrants and crowns ranked places.
 */
export function planConfigurableTournament(
  entrantIds: readonly string[],
  rules: TournamentRulesConfig,
): TournamentPlan {
  const errors = validateTournamentRules(rules);
  if (errors.length) throw new Error(errors.join(" "));
  if (entrantIds.length < 2 || entrantIds.length > rules.participantLimit)
    throw new Error("Entrant count must be between 2 and the configured participant limit.");
  if (new Set(entrantIds).size !== entrantIds.length)
    throw new Error("Tournament entrant IDs must be unique.");

  let remaining = entrantIds.slice();
  const rounds: PlannedTournamentRound[] = [];
  let round = 1;
  while (remaining.length > rules.finalTableSize && !(remaining.length === rules.finalTableSize + 1 && remaining.length <= rules.tableSize + 1)) {
    const effectiveTableSize = remaining.length <= rules.tableSize && remaining.length % rules.finalTableSize === 0 ? rules.finalTableSize : rules.tableSize;
    const groups = allocateTournamentGroups(remaining, effectiveTableSize);
    const tables: PlannedTournamentTable[] = groups.map((players, index) => ({
      round,
      table: index + 1,
      label: `Round ${round} · Table ${index + 1}`,
      playerIds: players,
      qualifiersRequired: Math.min(rules.qualifiersPerTable, players.length - 1),
      isFinal: false,
    }));
    const advancing = tables.reduce((sum, table) => sum + table.qualifiersRequired, 0);
    if (advancing >= remaining.length)
      throw new Error("These settings do not eliminate enough players to reach a final.");
    rounds.push({
      round,
      label: round === 1 ? "Qualifiers" : `Round ${round}`,
      tables,
      entrants: remaining.length,
      advancing,
    });
    // Placeholder IDs are not selected here. The next round is materialised only
    // after the server verifies each table's standings.
    remaining = Array.from({ length: advancing }, (_, index) => `__qualifier_${round}_${index + 1}`);
    round += 1;
    if (round > 32) throw new Error("Tournament progression exceeded the safe round limit.");
  }
  rounds.push({
    round,
    label: "Final",
    entrants: remaining.length,
    advancing: 1,
    tables: [{
      round,
      table: 1,
      label: "Final",
      playerIds: remaining,
      qualifiersRequired: 1,
      isFinal: true,
    }],
  });
  return { rounds, finalTableSize: remaining.length, totalEntrants: entrantIds.length };
}

/** Resolves a verified table ranking into qualifiers; never trusts client-supplied positions. */
export function selectVerifiedQualifiers<T extends { playerId: string; position: number }>(
  standings: readonly T[],
  expectedPlayerIds: readonly string[],
  qualifiersRequired: number,
): T[] {
  if (standings.length !== expectedPlayerIds.length) throw new Error("A complete verified standing is required.");
  const expected = new Set(expectedPlayerIds);
  const actual = new Set(standings.map((row) => row.playerId));
  if (actual.size !== standings.length || [...actual].some((id) => !expected.has(id)))
    throw new Error("Standings contain duplicate or unexpected players.");
  if (standings.some((row) => !Number.isInteger(row.position) || row.position < 1))
    throw new Error("Every player must have a valid finishing position.");
  if (!Number.isInteger(qualifiersRequired) || qualifiersRequired < 1 || qualifiersRequired >= standings.length)
    throw new Error("Invalid qualifier count.");
  const ordered = standings.slice().sort((a, b) => a.position - b.position);
  if (ordered.some((row, index) => row.position !== index + 1))
    throw new Error("Finishing positions must be unique and consecutive.");
  return ordered.slice(0, qualifiersRequired);
}
