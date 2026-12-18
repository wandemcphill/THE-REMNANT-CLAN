import { describe, expect, it } from "vitest";
import {
  buildCheckersReplayFrames,
  buildScrabbleReplayFrames,
  coordToPdnSquare,
  exportMatchNotation,
  formatScrabbleCoordinate,
  type ReplayMatchPayload,
} from "./replay-engine";
import {
  analyzeReplayPayload,
  parseExternalNotation,
  pdnSquareToCoord,
  SAMPLE_IMPORT_GCG,
  SAMPLE_IMPORT_PDN,
} from "./notation-analyzer";

describe("replay engine and notation parser", () => {
  it("maps 8x8 and 10x10 dark squares to official PDN indices cleanly", () => {
    expect(coordToPdnSquare(0, 1, 8)).toBe(1);
    expect(coordToPdnSquare(5, 0, 8)).toBe(21);
    expect(coordToPdnSquare(7, 6, 8)).toBe(32);
    expect(coordToPdnSquare(0, 1, 10)).toBe(1);
    expect(coordToPdnSquare(9, 8, 10)).toBe(50);

    expect(pdnSquareToCoord(1, 8)).toEqual({ row: 0, col: 1 });
    expect(pdnSquareToCoord(21, 8)).toEqual({ row: 5, col: 0 });
    expect(pdnSquareToCoord(50, 10)).toEqual({ row: 9, col: 8 });
    expect(pdnSquareToCoord(99, 8)).toBeNull();
  });

  it("reconstructs Checkers replay frames and exports PDN / PGN", () => {
    const payload: ReplayMatchPayload = {
      matchId: "chk_test_1",
      game: "checkers",
      ruleset: "english_american",
      playedAt: "2026-12-15T20:15:00Z",
      players: [
        { id: "p1", name: "Adebayo K.", role: "dark" },
        { id: "p2", name: "Kwame Mensah", role: "light" },
      ],
      resultCode: "1-0",
      rawMoves: [
        { turn: 1, player: "dark", from: [5, 0], to: [4, 1], captured: [], promoted: false, notation: "a3-b4" },
        { turn: 2, player: "light", from: [2, 3], to: [3, 2], captured: [], promoted: false, notation: "d6-c5" },
        { turn: 3, player: "dark", from: [4, 1], to: [2, 3], captured: [[3, 2]], promoted: false, notation: "b4xd6" },
        { turn: 4, player: "light", from: [1, 4], to: [3, 2], captured: [[2, 3]], promoted: false, notation: "e7xc5" },
      ],
    };

    const frames = buildCheckersReplayFrames(payload);
    expect(frames).toHaveLength(5);
    expect(frames[0].darkPieces).toBe(12);
    expect(frames[3].lightPieces).toBe(11);
    expect(frames[3].darkCaptures).toBe(1);
    expect(frames[4].darkPieces).toBe(11);
    expect(frames[4].lightCaptures).toBe(1);

    const pdn = exportMatchNotation(payload, "pdn_numeric");
    expect(pdn.filename).toBe("trc-checkers-chk_test_1.pdn");
    expect(pdn.content).toContain('[GameType "21"]');
    expect(pdn.content).toMatch(/1\. 21-17 10-14 2\. 17x10/);

    const alg = exportMatchNotation(payload, "pgn_algebraic");
    expect(alg.filename).toBe("trc-checkers-chk_test_1.pgn");
    expect(alg.content).toMatch(/1\. a3-b4 d6-c5 2\. b4xd6/);
  });

  it("reconstructs Scrabble frames, exports PGN/GCG with racks redacted, and imports external transcripts", () => {
    const payload: ReplayMatchPayload = {
      matchId: "scr_test_1",
      game: "scrabble",
      ruleset: "standard_english",
      dictionaryVersion: "TRC-EN-2026.1",
      playedAt: "2026-12-16T18:40:00Z",
      players: [
        { id: "p1", name: "Adebayo K.", finalScore: 52 },
        { id: "p2", name: "Chidinma Okafor", finalScore: 44 },
      ],
      resultCode: "1-0",
      rawMoves: [
        {
          turn: 1,
          player: "Adebayo K.",
          action: "play",
          words: ["QUARTZ"],
          points: 52,
          placements: [
            { row: 7, col: 4, letter: "Q", points: 10, isBlank: false },
            { row: 7, col: 5, letter: "U", points: 1, isBlank: false },
            { row: 7, col: 6, letter: "A", points: 1, isBlank: false },
            { row: 7, col: 7, letter: "R", points: 1, isBlank: false },
            { row: 7, col: 8, letter: "T", points: 1, isBlank: false },
            { row: 7, col: 9, letter: "Z", points: 10, isBlank: false },
          ],
        },
        {
          turn: 2,
          player: "Chidinma Okafor",
          action: "play",
          words: ["ZENITH"],
          points: 44,
          placements: [
            { row: 8, col: 9, letter: "E", points: 1, isBlank: false },
            { row: 9, col: 9, letter: "N", points: 1, isBlank: false },
            { row: 10, col: 9, letter: "I", points: 1, isBlank: false },
            { row: 11, col: 9, letter: "T", points: 1, isBlank: false },
            { row: 12, col: 9, letter: "H", points: 4, isBlank: false },
          ],
        },
      ],
    };

    expect(formatScrabbleCoordinate(payload.rawMoves[0].placements as never)).toBe("8E");
    expect(formatScrabbleCoordinate(payload.rawMoves[1].placements as never)).toBe("J9");

    const frames = buildScrabbleReplayFrames(payload);
    expect(frames).toHaveLength(3);
    expect(frames[1].board[7][4].tile?.letter).toBe("Q");
    expect(frames[2].scores["Chidinma Okafor"]).toBe(44);

    const gcg = exportMatchNotation(payload, "scrabble_gcg");
    expect(gcg.content).toContain(">Adebayo_K: ??????? 8E QUARTZ +52 52");

    const pdnIn = parseExternalNotation(SAMPLE_IMPORT_PDN);
    expect(pdnIn.ok).toBe(true);
    if (pdnIn.ok) {
      expect(pdnIn.detectedFormat).toBe("checkers_pdn");
      const analysis = analyzeReplayPayload(pdnIn.payload);
      expect(analysis.steps).toHaveLength(6);
      expect(analysis.steps[2].quality).toBe("forced");
    }

    const gcgIn = parseExternalNotation(SAMPLE_IMPORT_GCG);
    expect(gcgIn.ok).toBe(true);
    if (gcgIn.ok) {
      const analysis = analyzeReplayPayload(gcgIn.payload);
      expect(analysis.steps[0].quality).toBe("brilliant");
    }
  });
});
