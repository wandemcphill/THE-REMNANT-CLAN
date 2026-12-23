import { describe, expect, it } from "vitest";
import {
  allocateTournamentGroups,
  planConfigurableTournament,
  selectVerifiedQualifiers,
  validateTournamentRules,
  type TournamentRulesConfig,
} from "./configurable-rules";

const base: TournamentRulesConfig = {
  game: "whot",
  victoryMode: "finish_out",
  format: "qualifying",
  participantLimit: 36,
  tableSize: 4,
  qualifiersPerTable: 2,
  finalTableSize: 4,
  prizePercentages: [70, 20, 10],
  tieBreak: "game_defined",
  turnTimerSeconds: 30,
};

describe("configurable tournament rules", () => {
  it("supports 36 entrants through balanced four-player heats and a final four", () => {
    const plan = planConfigurableTournament(Array.from({ length: 36 }, (_, i) => `p${i + 1}`), base);
    expect(plan.rounds.map((round) => [round.entrants, round.tables.length, round.advancing])).toEqual([
      [36, 9, 18], [18, 5, 10], [10, 3, 6], [6, 2, 4], [4, 1, 1],
    ]);
    expect(plan.rounds.flatMap((round) => round.tables).every((table) => table.playerIds.length >= 2)).toBe(true);
  });

  it("plans the organiser's 36-player WHOT progression to a final four", () => {
    const plan = planConfigurableTournament(Array.from({ length: 36 }, (_, i) => `p${i + 1}`), base);
    expect(plan.rounds.map((round) => [round.entrants, round.advancing])).toEqual([
      [36, 18], [18, 10], [10, 6], [6, 4], [4, 1],
    ]);
    expect(plan.rounds[0].tables).toHaveLength(9);
  });

  it("balances groups without one-player tables", () => {
    expect(allocateTournamentGroups(Array.from({ length: 10 }, (_, i) => i), 4).map((g) => g.length)).toEqual([3, 3, 4]);
  });

  it("rejects paid prize percentages that do not total 100", () => {
    expect(validateTournamentRules({ ...base, prizePercentages: [70, 20] }, { paid: true })).toContain(
      "Paid tournament prize percentages must total exactly 100.",
    );
  });

  it("accepts WHOT finish-out and deck exhaustion modes", () => {
    expect(validateTournamentRules({ ...base, victoryMode: "finish_out" })).toEqual([]);
    expect(validateTournamentRules({ ...base, victoryMode: "deck_exhaustion_lowest_cards" })).toEqual([]);
  });

  it("only advances unique, complete, consecutive verified standings", () => {
    const standings = [
      { playerId: "b", position: 2 },
      { playerId: "a", position: 1 },
      { playerId: "c", position: 3 },
      { playerId: "d", position: 4 },
    ];
    expect(selectVerifiedQualifiers(standings, ["a", "b", "c", "d"], 2).map((x) => x.playerId)).toEqual(["a", "b"]);
    expect(() => selectVerifiedQualifiers(standings.slice(0, 3), ["a", "b", "c", "d"], 2)).toThrow("complete verified");
  });
});
