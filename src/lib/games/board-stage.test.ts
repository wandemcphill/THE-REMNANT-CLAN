import { describe, expect, it } from "vitest";
import {
  buildLadderSegment,
  buildSnakePath,
  computeTokenPositions,
  diceRaceSquareToPoint,
  groupBracketRounds,
  projectDropZoneLanes,
} from "@/lib/games/board-stage";
import { createDropZoneState } from "@/lib/games/drop-zone";
import { doubleElimination, singleElimination } from "@/lib/tournaments/brackets";

describe("board-stage geometry and layout helpers", () => {
  it("maps boustrophedon 1..100 squares consistently onto 500x500 SVG coordinates", () => {
    const sq1 = diceRaceSquareToPoint(1);
    const sq10 = diceRaceSquareToPoint(10);
    const sq11 = diceRaceSquareToPoint(11);
    const sq20 = diceRaceSquareToPoint(20);
    const sq100 = diceRaceSquareToPoint(100);

    expect(sq1).toEqual({ square: 1, row: 9, col: 0, x: 25, y: 475 });
    expect(sq10).toEqual({ square: 10, row: 9, col: 9, x: 475, y: 475 });
    expect(sq11).toEqual({ square: 11, row: 8, col: 9, x: 475, y: 425 });
    expect(sq20).toEqual({ square: 20, row: 8, col: 0, x: 25, y: 425 });
    expect(sq100).toEqual({ square: 100, row: 0, col: 0, x: 25, y: 25 });

    const snake = buildSnakePath(99, 7);
    expect(snake.startsWith("M ")).toBe(true);
    expect(snake).toContain(" C ");

    const ladder = buildLadderSegment(2, 38);
    expect(ladder.y2).toBeLessThan(ladder.y1);
  });

  it("fans overlapping player tokens on the same Dice Race square and projects Drop Zone lanes", () => {
    const markers = computeTokenPositions({ p1: 28, p2: 28, p3: 5 });
    const p1 = markers.find((m) => m.playerId === "p1")!;
    const p2 = markers.find((m) => m.playerId === "p2")!;
    const p3 = markers.find((m) => m.playerId === "p3")!;

    expect(p1.square).toBe(28);
    expect(p1.x).not.toBe(p2.x);
    expect(p3.slotIndex).toBe(0);

    const dropState = createDropZoneState({ matchId: "dz-ui", playerIds: ["p1", "p2"] });
    const lanes = projectDropZoneLanes(dropState);
    expect(lanes).toHaveLength(5);
    expect(lanes[2].multiplier).toBe(5);
    expect(lanes[2].frontEdgeCoins).toBe(dropState.config.cellCapacity);
  });

  it("groups single and double elimination brackets cleanly", () => {
    const se = singleElimination(["a", "b", "c", "d"], false, true);
    const groupedSe = groupBracketRounds(se);
    expect(groupedSe.upper).toHaveLength(2);
    expect(groupedSe.thirdPlace).toHaveLength(1);
    expect(groupedSe.lower).toHaveLength(0);

    const de = doubleElimination(["a", "b", "c", "d"]);
    const groupedDe = groupBracketRounds(de);
    expect(groupedDe.upper.length).toBeGreaterThanOrEqual(2);
    expect(groupedDe.lower.length).toBeGreaterThanOrEqual(2);
    expect(groupedDe.grandFinal).toHaveLength(1);
  });
});
