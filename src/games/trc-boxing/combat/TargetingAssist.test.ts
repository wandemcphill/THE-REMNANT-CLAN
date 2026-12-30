import { describe, expect, it } from "vitest";
import type { TechniqueDefinition } from "@/lib/boxing/rules";
import {
  chooseAlternatingBasicPunch,
  findBestTargetTechniqueIndex,
  isBodyTargetZone,
  isUpperBodyZoneGuarded,
  resolveBodyTargetPunchState,
  resolveFaceTargetPunchState,
  resolveDirectionalGuardZone,
  type UpperBodyZone,
} from "./TargetingAssist";

function skill(
  id: string,
  category: TechniqueDefinition["category"],
  clipKey: string,
  staminaCost: number,
  damageMultiplier: number,
  speedMultiplier: number,
): TechniqueDefinition {
  return {
    id,
    name: id,
    category,
    description: id,
    preferredStyles: ["out_boxer", "slugger", "swarmer", "counter_puncher", "boxer_puncher"],
    clipKey,
    staminaCost,
    damageMultiplier,
    speedMultiplier,
  };
}

describe("TRC Boxing target-zone combat assist", () => {
  it("alternates lead/rear hands for held head and body target attacks", () => {
    expect(chooseAlternatingBasicPunch("face_left", true)).toBe("jab");
    expect(chooseAlternatingBasicPunch("face_right", false)).toBe("cross");
    expect(chooseAlternatingBasicPunch("ribs_left", true)).toBe("body_hook_left");
    expect(chooseAlternatingBasicPunch("solar_plexus", false)).toBe("body_hook_right");
  });

  it("keeps body-aimed uppercuts on body-authored animations", () => {
    expect(resolveBodyTargetPunchState("jab", "attack_jab")).toBe("attack_body_left");
    expect(resolveBodyTargetPunchState("cross", "attack_cross")).toBe("attack_body_right");
    expect(resolveBodyTargetPunchState("hook_left", "attack_hook_left")).toBe("attack_body_left");
    expect(resolveBodyTargetPunchState("hook_right", "attack_hook_right")).toBe("attack_body_right");
    // The lead uppercut is chin-authored; switch it to a real left body strike.
    expect(resolveBodyTargetPunchState("uppercut_left", "attack_uppercut_left")).toBe("attack_body_left");
    // The right uppercut source is already authored to strike the body.
    expect(resolveBodyTargetPunchState("uppercut_right", "attack_uppercut_right")).toBe("attack_uppercut_right");
  });

  it("uses the head-authored rear uppercut when FACE is selected", () => {
    expect(resolveFaceTargetPunchState("uppercut_right", "attack_uppercut_right"))
      .toBe("attack_uppercut_right_head");
    expect(resolveFaceTargetPunchState("uppercut_left", "attack_uppercut_left"))
      .toBe("attack_uppercut_left");
    expect(resolveFaceTargetPunchState("cross", "attack_cross"))
      .toBe("attack_cross");
  });

  it("recognises only ribs and solar plexus as body targets", () => {
    expect(isBodyTargetZone("face_left")).toBe(false);
    expect(isBodyTargetZone("face_right")).toBe(false);
    expect(isBodyTargetZone("ribs_left")).toBe(true);
    expect(isBodyTargetZone("ribs_right")).toBe(true);
    expect(isBodyTargetZone("solar_plexus")).toBe(true);
  });

  it("never chooses a body skill for a face target or a head skill for a body target", () => {
    const techniques = {
      head_jab: skill("head_jab", "punch", "jab", 5, 1.1, 1.2),
      body_rip: skill("body_rip", "punch", "attack_body_left", 9, 1.6, 0.9),
      body_combo: skill("body_combo", "combo", "attack_body_left", 18, 2.1, 1),
    };
    const equipped = ["head_jab", "body_rip", "body_combo"];

    expect(findBestTargetTechniqueIndex({
      equippedTechniqueIds: equipped,
      techniques,
      targetZone: "face_right",
      power: 80,
      combinationFlow: 80,
      stamina: 100,
    })).toBe(0);

    expect(findBestTargetTechniqueIndex({
      equippedTechniqueIds: equipped,
      techniques,
      targetZone: "ribs_left",
      power: 80,
      combinationFlow: 80,
      stamina: 100,
    })).toBe(2);
  });

  it("filters moves by stamina before scoring power and combination strength", () => {
    const techniques = {
      fast_body: skill("fast_body", "punch", "attack_body_left", 5, 1.1, 1.2),
      heavy_body_combo: skill("heavy_body_combo", "combo", "attack_combo_body", 24, 2.2, 0.95),
    };
    const equipped = ["fast_body", "heavy_body_combo"];

    expect(findBestTargetTechniqueIndex({
      equippedTechniqueIds: equipped,
      techniques,
      targetZone: "solar_plexus",
      power: 92,
      combinationFlow: 95,
      stamina: 12,
    })).toBe(0);

    expect(findBestTargetTechniqueIndex({
      equippedTechniqueIds: equipped,
      techniques,
      targetZone: "solar_plexus",
      power: 92,
      combinationFlow: 95,
      stamina: 100,
    })).toBe(1);

    expect(findBestTargetTechniqueIndex({
      equippedTechniqueIds: equipped,
      techniques,
      targetZone: "solar_plexus",
      power: 92,
      combinationFlow: 95,
      stamina: 2,
    })).toBeNull();
  });

  it("uses the same face, rib and centre guard rules for either corner", () => {
    const guard = (targetZone: UpperBodyZone, heldGuardZones: UpperBodyZone[], cpuGuardActive?: boolean) =>
      isUpperBodyZoneGuarded({ targetZone, heldGuardZones, cpuGuardActive });

    expect(guard("face_left", ["face_left"])).toBe(true);
    expect(guard("face_right", ["face_left"])).toBe(false);
    expect(guard("ribs_right", ["ribs_right"])).toBe(true);
    expect(guard("solar_plexus", ["ribs_right"])).toBe(false);

    // The legacy held high guard covers both face sides, but not the ribs.
    expect(isUpperBodyZoneGuarded({
      targetZone: "face_right",
      heldGuardZones: [],
      faceGuardHeld: true,
    })).toBe(true);
    expect(isUpperBodyZoneGuarded({
      targetZone: "ribs_right",
      heldGuardZones: [],
      faceGuardHeld: true,
    })).toBe(false);

    // The CPU only protects its predicted zone during its reaction window.
    expect(guard("ribs_left", ["ribs_left"], true)).toBe(true);
    expect(guard("ribs_left", ["ribs_left"], false)).toBe(false);
  });

  it("makes left/right purchased block skills cover their named side", () => {
    expect(resolveDirectionalGuardZone("blocking_high_left", "face_right")).toBe("face_left");
    expect(resolveDirectionalGuardZone("blocking_high_right", "face_left")).toBe("face_right");
    expect(resolveDirectionalGuardZone("blocking_low_left", "ribs_right")).toBe("ribs_left");
    expect(resolveDirectionalGuardZone("blocking_low_right", "ribs_left")).toBe("ribs_right");
    expect(resolveDirectionalGuardZone("blocking_high_center", "ribs_left")).toBe("face_left");
    expect(resolveDirectionalGuardZone("blocking_low_center", "face_right")).toBe("ribs_left");
  });

  it("expires one-shot parries and never lets one block an unrelated target zone", () => {
    expect(isUpperBodyZoneGuarded({
      targetZone: "face_left",
      heldGuardZones: [],
      skillGuardZone: "face_left",
      skillGuardActive: true,
    })).toBe(true);
    expect(isUpperBodyZoneGuarded({
      targetZone: "face_right",
      heldGuardZones: [],
      skillGuardZone: "face_left",
      skillGuardActive: true,
    })).toBe(false);
    expect(isUpperBodyZoneGuarded({
      targetZone: "face_left",
      heldGuardZones: [],
      skillGuardZone: "face_left",
      skillGuardActive: false,
    })).toBe(false);
  });
});
