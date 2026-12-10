import { describe, expect, it } from "vitest";
import { toPadiShooterRendererCue, resolvePenaltyShot } from "./penalty-clash";
import {
  computePenaltyStageFrame,
  getAllPenaltyZoneBoxes,
  PADI_ZONE_LABELS,
} from "./penalty-clash-stage";

describe("Penalty Clash PaDi Shooter 89 stage bridge", () => {
  it("provides all 9 goal zone boxes spanning GOAL {x:250, y:170, w:300, h:82}", () => {
    const boxes = getAllPenaltyZoneBoxes();
    expect(boxes).toHaveLength(9);
    expect(boxes[0]).toMatchObject({ zone: 0, label: "Top Left", x: 250, y: 170 });
    expect(boxes[4]).toMatchObject({ zone: 4, label: PADI_ZONE_LABELS[4] });
    expect(boxes[8].x + boxes[8].w).toBeCloseTo(550, 4);
    expect(boxes[8].y + boxes[8].h).toBeCloseTo(252, 4);
  });

  it("interpolates ball arc and easeOut keeper dive deterministically without NaN", () => {
    const res = resolvePenaltyShot({ shooterZone: 2, keeperZone: 4 });
    const cue = toPadiShooterRendererCue(res, false);
    const mid = computePenaltyStageFrame(cue, 0.5);
    const end = computePenaltyStageFrame(cue, 1);

    expect(mid.ballScale).toBeCloseTo(0.71, 2);
    expect(end.ballScale).toBeCloseTo(0.42, 2);
    expect(end.ballX).toBeCloseTo(cue.ballTo.x, 2);
    expect(end.keeperX).toBeCloseTo(cue.keeperTo.x, 2);
  });
});
