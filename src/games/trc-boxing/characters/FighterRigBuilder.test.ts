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

  it("uses the compact compatible male rig for mobile-safe fights", () => {
    expect(resolveFighterModelAsset("male", undefined, "mobile_safe")).toEqual({
      url: "/assets/boxing/characters/boxer_male_base.glb",
      nominalHeightCm: 186,
      bakedHair: "cornrows",
    });
  });

  it("keeps explicit fighter model overrides ahead of the mobile fallback", () => {
    expect(resolveFighterModelAsset("male", "/custom/fighter.glb", "mobile_safe")).toEqual({
      url: "/custom/fighter.glb",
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
