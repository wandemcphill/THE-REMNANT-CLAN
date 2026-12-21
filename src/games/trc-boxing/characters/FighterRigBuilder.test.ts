import { describe, expect, it } from "vitest";
import { resolveFighterModelAsset } from "./FighterRigBuilder";

describe("TRC boxing fighter model assets", () => {
  it("uses the generated 219 cm Ara MMA fighter for male boxers", () => {
    expect(resolveFighterModelAsset("male")).toEqual({
      url: "/assets/boxing/characters/boxer_male_ara.glb",
      nominalHeightCm: 219,
      bakedHair: "cornrows",
    });
  });

  it("preserves the existing female boxer asset and its 166 cm scale basis", () => {
    expect(resolveFighterModelAsset("female")).toEqual({
      url: "/assets/boxing/characters/boxer_female_base.glb",
      nominalHeightCm: 166,
      bakedHair: null,
    });
  });
});
