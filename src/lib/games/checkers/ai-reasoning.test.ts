import { describe, expect, it } from "vitest";
import { formatCheckersEval, formatScrabbleEval } from "./ai-reasoning";
import { computeCheckersAIMove, computeCheckersAIMoveWithReasoning } from "./ai";
import { applyCheckersMove, createCheckersGame, getLegalCheckersMoves } from "./engine";
import { computeScrabbleAIMove } from "@/lib/games/scrabble/ai";
import { createScrabbleGame } from "@/lib/games/scrabble/engine";
import { getScrabbleDictionary } from "@/lib/games/scrabble/dictionary";

describe("board games AI strategic reasoning", () => {
  it("formats Checkers and Scrabble evaluations cleanly", () => {
    expect(formatCheckersEval(90040)).toEqual({ value: "Winning", label: "Forced Win", tone: "positive" });
    expect(formatCheckersEval(-90020).value).toBe("Lost");
    expect(formatCheckersEval(145)).toEqual({ value: "+1.5", label: "AI Winning", tone: "positive" });
    expect(formatCheckersEval(3)).toEqual({ value: "0.0", label: "Balanced", tone: "neutral" });
    expect(formatScrabbleEval(18, 18, "beginner").value).toBe("+18 pts");
    expect(formatScrabbleEval(34, 38.4, "expert")).toEqual({ value: "+38.4 eval", label: "High-Value Play", tone: "positive" });
  });

  it("attaches strategic reasoning on Scrabble and Checkers AI turns", () => {
    const dict = getScrabbleDictionary("standard_english");
    const scr = createScrabbleGame({
      matchId: "test_scr_reason_1",
      ruleset: "standard_english",
      dictionaryVersion: dict.version,
      validationMode: "strict_auto",
      turnTimerSeconds: 90,
      players: [
        { id: "ai", displayName: "TRC AI", avatarInitials: "AI", avatarColor: "#10B981", rating: 1900, isBot: true },
        { id: "u1", displayName: "Player", avatarInitials: "PL", avatarColor: "#D4A359", rating: 1500 },
      ],
    });
    scr.players[0].rack = ["S", "T", "O", "N", "E", "R", "A"].map((letter, idx) => ({
      id: `t${idx}`,
      letter,
      points: 1,
      isBlank: false,
    }));
    const scrDecision = computeScrabbleAIMove(scr, "expert", dict);
    expect(scrDecision.action).toBe("play");
    expect(scrDecision.reasoning?.factors).toHaveLength(4);
    expect(scrDecision.reasoning?.candidatesEvaluated).toBeGreaterThan(0);

    const chk = createCheckersGame({
      matchId: "test_chk_reason_1",
      rulesetId: "english_american",
      turnTimerSeconds: 60,
      allowUndo: true,
      darkPlayer: { id: "u1", displayName: "Player", avatarInitials: "PL", avatarColor: "#D4A359", rating: 1500 },
      lightPlayer: { id: "ai", displayName: "TRC AI", avatarInitials: "AI", avatarColor: "#F59E0B", rating: 1580, isBot: true },
    });
    const opening = getLegalCheckersMoves(chk.board, "dark", chk.rulesetId);
    const after = applyCheckersMove(chk, "u1", opening[0]);
    expect(after.ok).toBe(true);
    if (!after.ok) return;

    const { move, reasoning } = computeCheckersAIMoveWithReasoning(after.state, "intermediate");
    expect(move).toBeTruthy();
    expect(reasoning?.factors).toHaveLength(4);
    expect(reasoning?.alternative).toMatch(/^Runner-up:/);
    expect(computeCheckersAIMove(after.state, "beginner")).toBeTruthy();
  });
});
