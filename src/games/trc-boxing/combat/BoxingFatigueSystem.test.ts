import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyPunchFatigue,
  computeArmPerformance,
  createInitialFatigueState,
  recoverFatigueTick,
  resolvePhysicalArm,
  resolveStrikeArmRole,
} from "./BoxingFatigueSystem";
import { trcProductionAssetProvider } from "../integration/BoxingAssetProvider";

describe("BoxingFatigueSystem & Production Asset Provider", () => {
  it("resolves physical arm correctly for Orthodox vs Southpaw stances", () => {
    expect(resolvePhysicalArm("orthodox", "lead")).toBe("left");
    expect(resolvePhysicalArm("orthodox", "rear")).toBe("right");
    expect(resolvePhysicalArm("southpaw", "lead")).toBe("right");
    expect(resolvePhysicalArm("southpaw", "rear")).toBe("left");
    expect(resolvePhysicalArm("orthodox", "both")).toBe("both");
  });

  it("maps every single-hand punch state to the correct lead or rear physical arm", () => {
    const leadMoves = [
      "attack_jab",
      "attack_hook_left",
      "attack_uppercut_left",
      "attack_body_left",
      "attack_body_jab_long",
    ];
    const rearMoves = [
      "attack_cross",
      "attack_hook_right",
      "attack_uppercut_right",
      "attack_body_right",
      "attack_overhand",
    ];

    for (const move of leadMoves) {
      expect(resolveStrikeArmRole(move), move).toBe("lead");
      expect(resolvePhysicalArm("orthodox", resolveStrikeArmRole(move))).toBe("left");
      expect(resolvePhysicalArm("southpaw", resolveStrikeArmRole(move))).toBe("right");
    }
    for (const move of rearMoves) {
      expect(resolveStrikeArmRole(move), move).toBe("rear");
      expect(resolvePhysicalArm("orthodox", resolveStrikeArmRole(move))).toBe("right");
      expect(resolvePhysicalArm("southpaw", resolveStrikeArmRole(move))).toBe("left");
    }
    expect(resolveStrikeArmRole("attack_combo")).toBe("both");
  });

  it("compounds same-arm fatigue and degrades speed, power, accuracy & guard recovery", () => {
    const f = createInitialFatigueState();
    const fresh = computeArmPerformance({
      fatigue: f,
      stance: "orthodox",
      strikeArm: "lead",
      staminaRatio: 1.0,
    });
    expect(fresh.speedMultiplier).toBe(1);
    expect(fresh.powerMultiplier).toBe(1);
    expect(fresh.accuracyPenalty).toBe(0);

    for (let i = 0; i < 8; i++) {
      applyPunchFatigue({
        fatigue: f,
        stance: "orthodox",
        strikeArm: "lead",
        baseArmCost: 9,
        baseLegCost: 1.5,
        armEnduranceAttr: 55,
        legEnduranceAttr: 60,
        isExplosive: i % 2 === 0,
      });
    }

    expect(f.leftArmFatigue).toBeGreaterThan(50);
    expect(f.rightArmFatigue).toBe(0); // Only left arm fatigued from repeated lead jabs!
    expect(f.legFatigue).toBeGreaterThan(0);

    const tired = computeArmPerformance({
      fatigue: f,
      stance: "orthodox",
      strikeArm: "lead",
      staminaRatio: 0.25,
    });
    expect(tired.speedMultiplier).toBeLessThan(fresh.speedMultiplier);
    expect(tired.powerMultiplier).toBeLessThan(fresh.powerMultiplier);
    expect(tired.accuracyPenalty).toBeGreaterThan(0.1);
    expect(tired.guardRecoveryMult).toBeLessThan(fresh.guardRecoveryMult);
  });

  it("increases exertion stamina tax with body damage and recovers faster on corner breaks", () => {
    const f = createInitialFatigueState();
    f.bodyDamage = 80;
    const { bodyTaxMultiplier } = applyPunchFatigue({
      fatigue: f,
      stance: "southpaw",
      strikeArm: "rear",
      baseArmCost: 10,
      armEnduranceAttr: 60,
      legEnduranceAttr: 60,
    });
    expect(bodyTaxMultiplier).toBeGreaterThan(1.2);
    expect(f.leftArmFatigue).toBeGreaterThan(0); // Southpaw rear hand is LEFT

    const beforeBreak = f.leftArmFatigue;
    recoverFatigueTick({ fatigue: f, dtSec: 1.0, recoveryAttr: 75, isIdle: true, isCornerBreak: true });
    expect(f.leftArmFatigue).toBeLessThan(beforeBreak);
    expect(f.bodyDamage).toBeLessThan(80);
  });

  it("resolves verified real GLB assets for male/female fighters and venue", () => {
    const publicDir = path.resolve(process.cwd(), "public");
    const male = trcProductionAssetProvider.getFighterAsset({
      gender: "male",
      appearance: { hairId: "cornrows", entranceOutfit: "royal_robe" },
    });
    const female = trcProductionAssetProvider.getFighterAsset({
      gender: "female",
      appearance: { hairId: "box_braids", entranceOutfit: "none" },
    });
    const venue = trcProductionAssetProvider.getVenueAsset();

    expect(male.baseModelUrl).toBe("/assets/boxing/characters/boxer_male_ara.glb");
    expect(male.hairModelUrl).toBeNull();
    expect(male.glovesPackUrl).toBe("/assets/boxing/cosmetics/gloves_pack.glb");
    expect(male.entranceRobeUrl).toBe("/assets/boxing/cosmetics/entrance_robe.glb");

    const assetUrls = [
      male.baseModelUrl,
      male.hairModelUrl,
      male.glovesPackUrl,
      male.entranceRobeUrl,
      male.coreClipsUrl,
      male.showcaseClipsUrl,
      female.baseModelUrl,
      female.hairModelUrl,
      venue.ringGlbUrl,
    ].filter((url): url is string => typeof url === "string");

    for (const url of assetUrls) {
      expect(existsSync(path.join(publicDir, url.replace(/^\//, "")))).toBe(true);
    }
  });
});
