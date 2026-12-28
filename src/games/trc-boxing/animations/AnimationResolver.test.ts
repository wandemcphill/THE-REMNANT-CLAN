import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { mirrorClipForSouthpaw } from "./AnimationCatalogue";
import {
  ALL_SUPPORTED_MOVES,
  resolveFighterClip,
  resolveSynchronizedExchange,
  type CombatStateName,
} from "./AnimationResolver";

describe("TRC Boxing Animation Resolver & Southpaw Mirroring", () => {
  it("resolves distinct style silhouettes and equipped techniques accurately", () => {
    const slugger = resolveFighterClip(
      { fightingStyle: "slugger", stance: "orthodox", equippedTechniques: ["tech_overhand_bomb"] },
      "attack_overhand",
      55,
    );
    expect(slugger.descriptor.clipName).toBe("ara_punch");
    expect(slugger.mirrorForSouthpaw).toBe(false);

    const counter = resolveFighterClip(
      { fightingStyle: "counter_puncher", stance: "southpaw", equippedTechniques: ["tech_philly_shoulder_roll"] },
      "shoulder_rolling",
      85,
    );
    expect(counter.descriptor.clipName).toBe("bx_shoulder_roll");
    expect(counter.mirrorForSouthpaw).toBe(true);
    expect(counter.handSpeedScalar).toBeGreaterThan(1.0);
  });

  it("pairs attacker strikes with compatible defender reactions", () => {
    const hookExchange = resolveSynchronizedExchange({
      attackerProfile: { fightingStyle: "slugger", stance: "orthodox", equippedTechniques: [] },
      receiverProfile: { fightingStyle: "out_boxer", stance: "orthodox", equippedTechniques: [] },
      attackState: "attack_hook_left",
      outcome: "clean_hit",
    });
    expect(hookExchange.attackerCue.descriptor.clipName).toBe("bx_uppercut_right");
    expect(hookExchange.attackerCue.mirrorForSouthpaw).toBe(true);
    expect(hookExchange.receiverCue.descriptor.clipName).toBe("ara_hit_right");

    const rightHook = resolveFighterClip(
      { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      "attack_hook_right",
      70,
    );
    expect(rightHook.descriptor.clipName).toBe("bx_uppercut_right");
    expect(rightHook.mirrorForSouthpaw).toBe(false);

    const rightUpper = resolveFighterClip(
      { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      "attack_uppercut_right",
      70,
    );
    const leftUpper = resolveFighterClip(
      { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      "attack_uppercut_left",
      70,
    );
    expect(leftUpper.mirrorForSouthpaw).toBe(false);
    expect(rightUpper.mirrorForSouthpaw).toBe(true);

    const rightBody = resolveFighterClip(
      { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      "attack_body_right",
      70,
    );
    const leftBody = resolveFighterClip(
      { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      "attack_body_left",
      70,
    );
    expect(rightBody.mirrorForSouthpaw).toBe(false);
    expect(leftBody.mirrorForSouthpaw).toBe(true);

    const blockedExchange = resolveSynchronizedExchange({
      attackerProfile: { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      receiverProfile: { fightingStyle: "slugger", stance: "orthodox", equippedTechniques: ["tech_rope_a_dope"] },
      attackState: "attack_cross",
      outcome: "blocked",
    });
    expect(blockedExchange.receiverCue.descriptor.clipName).toBe("bx_rope_a_dope");

    expect(ALL_SUPPORTED_MOVES.length).toBeGreaterThanOrEqual(35);
  });

  it("mirrors Left* <-> Right* bone tracks and conjugates quaternion YZ reflection for Southpaw", () => {
    const times = new Float32Array([0, 0.5]);
    const qTrack = new THREE.QuaternionKeyframeTrack(
      "LeftArm.quaternion",
      times,
      [0.1, 0.2, 0.3, 0.927, 0.2, -0.3, 0.1, 0.927],
    );
    const hipTrack = new THREE.VectorKeyframeTrack("Hips.position", times, [0.15, 0.9, 0, -0.2, 0.88, 0.05]);
    const clip = new THREE.AnimationClip("test_jab", 0.5, [qTrack, hipTrack]);

    const mirrored = mirrorClipForSouthpaw(clip);
    const rArm = mirrored.tracks.find((t) => t.name === "RightArm.quaternion");
    const mHips = mirrored.tracks.find((t) => t.name === "Hips.position");
    expect(rArm).toBeDefined();
    expect(Array.from(rArm!.values).map((n) => +n.toFixed(3))).toEqual([
      0.1, -0.2, -0.3, 0.927, 0.2, 0.3, -0.1, 0.927,
    ]);
    expect(Array.from(mHips!.values).map((n) => +n.toFixed(3))).toEqual([
      -0.15, 0.9, 0, 0.2, 0.88, 0.05,
    ]);
  });

  it("resolves every core combat state without throwing", () => {
    const states: CombatStateName[] = [
      "idle",
      "low_stamina_idle",
      "moving_forward",
      "moving_back",
      "strafing_left",
      "strafing_right",
      "pivoting_left",
      "pivoting_right",
      "retreating",
      "guarding",
      "block_impact",
      "slipping_left",
      "slipping_right",
      "bobbing",
      "leaning_back",
      "shoulder_rolling",
      "rope_a_doping",
      "attack_jab",
      "attack_cross",
      "attack_hook_left",
      "attack_hook_right",
      "attack_uppercut_left",
      "attack_uppercut_right",
      "attack_overhand",
      "attack_body_left",
      "attack_body_right",
      "attack_combo",
      "hit_head",
      "hit_left",
      "hit_right",
      "hit_body",
      "hit_heavy",
      "staggered",
      "knocked_down",
      "grounded_down",
      "recovering_getup",
      "ring_walk",
      "salute",
      "victory",
      "victory_dance",
      "defeat",
    ];
    for (const st of states) {
      const res = resolveFighterClip(
        { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
        st,
      );
      expect(res.descriptor.clipName.length).toBeGreaterThan(2);
    }
  });
});
