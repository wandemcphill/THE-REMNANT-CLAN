import { describe, expect, it } from "vitest";
import { buildBoxerRetargetProfile } from "./BoxerRetargetProfile";

const TARGET_BONES = [
  "Hips", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
  "Spine02", "Spine01", "Spine", "LeftShoulder", "LeftArm",
  "LeftForeArm", "LeftHand", "neck", "Head", "head_end", "headfront",
  "RightShoulder", "RightArm", "RightForeArm", "RightHand",
];

const SOURCE_BONES = [
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "HeadTop_End",
  "Jaw", "LeftEye", "RightEye", "LeftShoulder", "LeftArm", "LeftForeArm",
  "LeftHand", "LeftHandThumb1", "LeftHandIndex1", "RightShoulder",
  "RightArm", "RightForeArm", "RightHand", "RightHandThumb1",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
  "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
];

describe("boxer-rigged retarget profile", () => {
  it("maps exact names and the three verified spine/neck aliases", () => {
    const profile = buildBoxerRetargetProfile(TARGET_BONES, SOURCE_BONES);

    expect(profile.mappedTargetBones).toHaveLength(22);
    expect(profile.names.Spine02).toBe("Spine");
    expect(profile.names.Spine01).toBe("Spine1");
    expect(profile.names.Spine).toBe("Spine2");
    expect(profile.names.neck).toBe("Neck");
    expect(profile.names.LeftArm).toBe("LeftArm");
    expect(profile.names.RightHand).toBe("RightHand");
  });

  it("reports helper bones with no source match instead of inventing mappings", () => {
    const profile = buildBoxerRetargetProfile(TARGET_BONES, SOURCE_BONES);

    expect(profile.unmappedTargetBones).toEqual(["head_end", "headfront"]);
    expect(profile.sourceOnlyBones).toContain("Jaw");
    expect(profile.sourceOnlyBones).toContain("LeftHandThumb1");
    expect(profile.sourceOnlyBones).toContain("RightHandThumb1");
  });

  it("does not create a mapping when the source skeleton lacks a required bone", () => {
    const profile = buildBoxerRetargetProfile(["Hips", "LeftArm", "RightArm"], ["Hips", "LeftArm"]);

    expect(profile.names).toEqual({ Hips: "Hips", LeftArm: "LeftArm" });
    expect(profile.unmappedTargetBones).toEqual(["RightArm"]);
  });
});
