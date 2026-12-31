import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  CLIP_CATALOGUE,
  MIXAMO_EXPECTED_CLIP_COUNT,
  MIXAMO_PACK_ID,
  mixamoMappedClipNames,
  mirrorClipForSouthpaw,
  clipHasPhysicalHand,
  expectedPhysicalHandForMove,
  shouldMirrorClipForPunchHand,
  physicalHandMotionScore,
} from "./AnimationCatalogue";
import { missingCatalogueClipNames } from "./ClipLibraryLoader";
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

  it("gives each fighting style a recognisable idle posture and glove guard shape", () => {
    const profile = (fightingStyle: "out_boxer" | "slugger" | "swarmer" | "counter_puncher" | "boxer_puncher") => ({
      fightingStyle,
      stance: "orthodox" as const,
      equippedTechniques: [] as string[],
    });

    expect(resolveFighterClip(profile("out_boxer"), "idle").descriptor.mixamoClipName)
      .toBe("trc-boxing-mixamo/fighting_idle");
    expect(resolveFighterClip(profile("slugger"), "idle").descriptor.clipName).toBe("bx_pro_idle");
    expect(resolveFighterClip(profile("swarmer"), "idle").descriptor.clipName).toBe("m2m_tired_hunched");
    expect(resolveFighterClip(profile("counter_puncher"), "idle").descriptor.mixamoClipName)
      .toBe("trc-boxing-mixamo/bouncing_boxing_idle");

    expect(resolveFighterClip(profile("slugger"), "guarding").descriptor.clipName).toBe("bx_guard_high");
    expect(resolveFighterClip(profile("swarmer"), "guarding").descriptor.clipName).toBe("m2m_defend");
    expect(resolveFighterClip(profile("out_boxer"), "guarding").descriptor.mixamoClipName)
      .toBe("trc-boxing-mixamo/bouncing_fight_idle_with_guard_up");
    expect(resolveFighterClip(profile("slugger"), "guarding_low").descriptor.mixamoClipName)
      .toBe("trc-boxing-mixamo/low_center_block");
    expect(resolveFighterClip(profile("out_boxer"), "attack_uppercut_right_head").descriptor.clipName)
      .toBe("bx_uppercut_right");
    expect(resolveFighterClip(profile("out_boxer"), "attack_uppercut_right_head").descriptor.mixamoClipName)
      .toBeUndefined();
  });

  it("resolves distinct lead/rear hooks, uppercuts and body hooks for orthodox and southpaw stances", () => {
    for (const stance of ["orthodox", "southpaw"] as const) {
      const profile = { fightingStyle: "boxer_puncher" as const, stance, equippedTechniques: [] as string[] };
      expect(resolveFighterClip(profile, "attack_hook_left").descriptor.clipName).toBe("m2m_melee_hook_rec");
      expect(resolveFighterClip(profile, "attack_hook_right").descriptor.clipName).toBe("m2m_melee_hook");
      expect(resolveFighterClip(profile, "attack_uppercut_left").descriptor.clipName).toBe("bx_uppercut_left");
      expect(resolveFighterClip(profile, "attack_uppercut_right").descriptor.clipName).toBe("bx_uppercut_right");
      expect(resolveFighterClip(profile, "attack_body_left").descriptor.clipName).toBe("bx_body_hook_left");
      expect(resolveFighterClip(profile, "attack_body_right").descriptor.clipName).toBe("ara_punch_low");
    }
  });

  it("pairs attacker strikes with compatible defender reactions", () => {
    const hookExchange = resolveSynchronizedExchange({
      attackerProfile: { fightingStyle: "slugger", stance: "orthodox", equippedTechniques: [] },
      receiverProfile: { fightingStyle: "out_boxer", stance: "orthodox", equippedTechniques: [] },
      attackState: "attack_hook_left",
      outcome: "clean_hit",
    });
    expect(hookExchange.attackerCue.descriptor.clipName).toBe("m2m_melee_hook_rec");
    expect(hookExchange.receiverCue.descriptor.clipName).toBe("ara_hit_right");

    const blockedImpact = resolveSynchronizedExchange({
      attackerProfile: { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      receiverProfile: { fightingStyle: "out_boxer", stance: "orthodox", equippedTechniques: [] },
      attackState: "attack_cross",
      outcome: "blocked",
    });
    expect(blockedImpact.receiverCue.descriptor.clipName).toBe("bx_block_impact");

    const blockedExchange = resolveSynchronizedExchange({
      attackerProfile: { fightingStyle: "boxer_puncher", stance: "orthodox", equippedTechniques: [] },
      receiverProfile: { fightingStyle: "slugger", stance: "orthodox", equippedTechniques: ["tech_rope_a_dope"] },
      attackState: "attack_cross",
      outcome: "blocked",
    });
    expect(blockedExchange.receiverCue.descriptor.clipName).toBe("bx_rope_a_dope");

    expect(ALL_SUPPORTED_MOVES.length).toBeGreaterThanOrEqual(35);
  });

  it("maps punches, defence, hit reactions, knockdowns and recovery to real Mixamo pack IDs", () => {
    expect(MIXAMO_PACK_ID).toBe("trc-boxing-mixamo");
    expect(MIXAMO_EXPECTED_CLIP_COUNT).toBe(104);
    const mapped = mixamoMappedClipNames();
    expect(mapped.length).toBeGreaterThanOrEqual(30);
    expect(new Set(mapped).size).toBe(mapped.length);

    for (const key of [
      "jab_fast",
      "jab_snap",
      "hook_left",
      "hook_right",
      "uppercut_right",
      "body_hook_left",
      "body_hook_right",
      "punch_combo",
      "guard_ara",
      "block_high_center",
      "block_low_center",
      "block_high_left",
      "block_high_right",
      "block_low_left",
      "block_low_right",
      "combo_body_long",
      "combo_body_medium",
      "combo_body_short",
      "combo_head_long",
      "combo_head_medium",
      "combo_head_short",
      "body_jab_long",
      "celebration_backflip",
      "celebration_bboy_hip_hop_move",
      "celebration_house_dancing",
      "celebration_moonwalk",
      "celebration_robot_hip_hop_dance",
      "celebration_silly_dancing",
      "celebration_tai_chi_dance",
      "pivot_left",
      "pivot_right",
      "hit_head",
      "hit_left",
      "hit_right",
      "hit_body",
      "hit_knockback",
      "knockdown",
      "get_up",
      "recovery_shakeoff",
    ]) {
      expect(CLIP_CATALOGUE[key]?.mixamoClipName, key).toMatch(/^trc-boxing-mixamo\//);
    }

    // The supplied pack has Jab-Cross combinations rather than a clean standalone
    // cross, and advance/retreat dodges rather than left/right slips. Keep the
    // existing dedicated controls for those actions instead of showing a mismatch.
    expect(CLIP_CATALOGUE.cross_straight.mixamoClipName).toBeUndefined();
    expect(CLIP_CATALOGUE.cross_power.mixamoClipName).toBeUndefined();
    expect(CLIP_CATALOGUE.slip_left.mixamoClipName).toBeUndefined();
    expect(CLIP_CATALOGUE.slip_right.mixamoClipName).toBeUndefined();
    expect(CLIP_CATALOGUE.retreat_dodge.mixamoClipName).toBe("trc-boxing-mixamo/boxing_dadge_retreat");
    expect(CLIP_CATALOGUE.jab_fast.mixamoClipName).toBe("trc-boxing-mixamo/long_head_jab");
    expect(CLIP_CATALOGUE.guard_ara.mixamoClipName).toBe("trc-boxing-mixamo/bouncing_fight_idle_with_guard_up");
    // The low swarmer guard deliberately uses the native M2M defend clip to
    // retain its distinct glove position rather than the high-guard Mixamo take.
    expect(CLIP_CATALOGUE.guard_m2m.mixamoClipName).toBeUndefined();
    expect(CLIP_CATALOGUE.block_high_center.mixamoClipName).toBe("trc-boxing-mixamo/high_center_block");
    expect(CLIP_CATALOGUE.block_low_center.mixamoClipName).toBe("trc-boxing-mixamo/low_center_block");
    expect(CLIP_CATALOGUE.knockdown.mixamoClipName).toBe("trc-boxing-mixamo/knocked_out_falling_on_back");
    expect(CLIP_CATALOGUE.get_up.mixamoClipName).toBe("trc-boxing-mixamo/getting_up_from_back");
  });

  it("uses the resolved Mixamo clip duration and playback rate for contact timing", () => {
    const profile = { fightingStyle: "out_boxer" as const, stance: "orthodox" as const, equippedTechniques: [] as string[] };
    const legacyTiming = resolveSynchronizedExchange({
      attackerProfile: profile,
      receiverProfile: profile,
      attackState: "attack_jab",
      outcome: "clean_hit",
      attackerHandSpeed: 70,
    });
    const mixamoTiming = resolveSynchronizedExchange({
      attackerProfile: profile,
      receiverProfile: profile,
      attackState: "attack_jab",
      outcome: "clean_hit",
      attackerHandSpeed: 70,
      attackerClipDurationSec: 1.2,
      attackerClipIsMixamo: true,
    });

    expect(mixamoTiming.attackerCue.descriptor.mixamoImpactFraction).toBe(0.47);
    expect(mixamoTiming.impactDelayMs).toBeGreaterThan(legacyTiming.impactDelayMs);
    expect(mixamoTiming.impactDelayMs).toBeGreaterThan(300);
    expect(mixamoTiming.impactDelayMs).toBeLessThan(500);
  });

  it("plays body reactions for aimed ribs/body combinations and uppercuts", () => {
    const profile = { fightingStyle: "slugger" as const, stance: "orthodox" as const, equippedTechniques: [] as string[] };
    const combo = resolveSynchronizedExchange({
      attackerProfile: profile,
      receiverProfile: profile,
      attackState: "attack_combo_body_long",
      outcome: "heavy_hit",
      attackerTargetIsBody: true,
    });
    const uppercut = resolveSynchronizedExchange({
      attackerProfile: profile,
      receiverProfile: profile,
      attackState: "attack_uppercut_right",
      outcome: "clean_hit",
      attackerTargetIsBody: true,
    });
    const head = resolveSynchronizedExchange({
      attackerProfile: profile,
      receiverProfile: profile,
      attackState: "attack_uppercut_right",
      outcome: "heavy_hit",
      attackerTargetIsBody: false,
    });

    expect(combo.receiverCue.descriptor.clipName).toBe("bx_hit_body_fold");
    expect(uppercut.receiverCue.descriptor.clipName).toBe("bx_hit_body_fold");
    expect(combo.receiverCue.descriptor.mixamoClipName).toBe("trc-boxing-mixamo/hit_to_body_by_straight_punch");
    expect(head.receiverCue.descriptor.clipName).toBe("m2m_hit_knockback");
  });

  it("validates that all registered boxing clips exist in the selected animation pack", () => {
    const core = Object.values(CLIP_CATALOGUE)
      .filter((entry) => entry.pack === "core")
      .map((entry) => entry.clipName);
    const showcase = Object.values(CLIP_CATALOGUE)
      .filter((entry) => entry.pack === "showcase")
      .map((entry) => entry.clipName);
    expect(missingCatalogueClipNames(core, "core")).toEqual([]);
    expect(missingCatalogueClipNames(showcase, "showcase")).toEqual([]);
    expect(missingCatalogueClipNames(core.filter((name) => name !== "m2m_punch_jab"), "core")).toContain("m2m_punch_jab");
  });

  it("corrects opposite-arm source clips before applying orthodox or southpaw stance", () => {
    const times = new Float32Array([0, 0.5]);
    const leftOnly = new THREE.AnimationClip("left_only", 0.5, [
      new THREE.QuaternionKeyframeTrack(
        "LeftArm.quaternion",
        times,
        [0, 0, 0, 1, 0.1, 0.2, 0.3, 0.9],
      ),
      new THREE.QuaternionKeyframeTrack(
        "LeftForeArm.quaternion",
        times,
        [0, 0, 0, 1, 0.2, 0.1, 0.2, 0.9],
      ),
    ]);

    expect(expectedPhysicalHandForMove("hook_left")).toBe("left");
    expect(expectedPhysicalHandForMove("hook_right")).toBe("right");
    expect(expectedPhysicalHandForMove("cross")).toBe("right");
    expect(clipHasPhysicalHand(leftOnly, "left")).toBe(true);
    expect(clipHasPhysicalHand(leftOnly, "right")).toBe(false);

    // An orthodox rear-hand punch must mirror a source take that only animates
    // the left arm. A southpaw rear-hand punch needs no second mirror because
    // the source correction and stance conversion cancel out.
    expect(shouldMirrorClipForPunchHand(leftOnly, "right", false)).toBe(true);
    expect(shouldMirrorClipForPunchHand(leftOnly, "right", true)).toBe(false);
    expect(shouldMirrorClipForPunchHand(leftOnly, "left", true)).toBe(true);

    const mislabeledRightTake = new THREE.AnimationClip("mislabeled_right_take", 0.5, [
      new THREE.QuaternionKeyframeTrack(
        "LeftArm.quaternion",
        times,
        [0, 0, 0, 1, 0.6, 0, 0, 0.8],
      ),
      new THREE.QuaternionKeyframeTrack(
        "RightArm.quaternion",
        times,
        [0, 0, 0, 1, 0, 0, 0, 1],
      ),
    ]);
    expect(physicalHandMotionScore(mislabeledRightTake, "left")).toBeGreaterThan(0.12);
    expect(physicalHandMotionScore(mislabeledRightTake, "right")).toBe(0);
    expect(shouldMirrorClipForPunchHand(mislabeledRightTake, "right", false)).toBe(true);

    const corrected = mirrorClipForSouthpaw(leftOnly);
    expect(clipHasPhysicalHand(corrected, "right")).toBe(true);
    expect(clipHasPhysicalHand(corrected, "left")).toBe(false);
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
      "blocking_high",
      "blocking_low",
      "blocking_high_left",
      "blocking_high_right",
      "blocking_low_left",
      "blocking_low_right",
      "attack_combo_body_long",
      "attack_combo_body_medium",
      "attack_combo_body_short",
      "attack_combo_head_long",
      "attack_combo_head_medium",
      "attack_combo_head_short",
      "attack_body_jab_long",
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
