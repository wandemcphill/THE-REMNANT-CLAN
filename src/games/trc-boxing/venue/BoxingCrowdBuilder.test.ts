import { describe, expect, it } from "vitest";
import { buildCrowdLayout } from "./BoxingCrowdBuilder";

describe("boxing spectator layout", () => {
  it("fills the requested audience count and caps high quality at 420 figures", () => {
    expect(buildCrowdLayout(96, 1.75)).toHaveLength(96);
    expect(buildCrowdLayout(240, 1.75)).toHaveLength(240);
    expect(buildCrowdLayout(900, 1.75)).toHaveLength(420);
  });

  it("distributes the audience around the ring in five rising rows", () => {
    const crowd = buildCrowdLayout(420, 1.6);
    expect(new Set(crowd.map((person) => person.yaw)).size).toBeGreaterThan(4);
    expect(new Set(crowd.map((person) => person.y)).size).toBe(5);
    expect(crowd.every((person) => person.scale > 0.7 && Number.isFinite(person.phase))).toBe(true);
  });

  it("mixes seated, standing, arms-crossed and waving poses", () => {
    const crowd = buildCrowdLayout(420);
    const firstRow = crowd.filter((person) => person.y === 0.35);
    const rearRows = crowd.filter((person) => person.y > 0.35);
    expect(firstRow.some((person) => person.seated)).toBe(true);
    expect(rearRows.some((person) => person.archetype === "arms_crossed")).toBe(true);
    expect(rearRows.some((person) => person.archetype === "waving")).toBe(true);
  });
});
