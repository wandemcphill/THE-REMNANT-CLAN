import { describe, expect, it } from "vitest";
import {
  FACE_CLIP_NAMES,
  HAND_POSE_CLIP_NAMES,
  buildBodyOnlyRetargetProfile,
  buildBoxerRetargetProfile,
  extractTrackBoneName,
  isFacialBoneName,
  isFingerBoneName,
  shouldKeepTrackForFace,
  shouldKeepTrackForHandSide,
} from "./BoxerRetargetProfile";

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

describe("54-joint alternative finger overlay helpers", () => {
  const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"].flatMap((digit) =>
    [1, 2, 3].flatMap((seg) => [`LeftHand${digit}${seg}`, `RightHand${digit}${seg}`]),
  );

  it("exposes all 10 required hand-pose clip names", () => {
    expect(HAND_POSE_CLIP_NAMES).toHaveLength(10);
    expect(HAND_POSE_CLIP_NAMES).toContain("pose_open_hand");
    expect(HAND_POSE_CLIP_NAMES).toContain("pose_closed_fist");
    expect(HAND_POSE_CLIP_NAMES).toContain("pose_boxing_guard_closed_fists");
  });

  it("excludes all 30 finger bones from full-body retargeting", () => {
    const profile = buildBodyOnlyRetargetProfile(
      [...TARGET_BONES, ...FINGERS],
      [...SOURCE_BONES, ...FINGERS],
    );
    expect(profile.mappedTargetBones).toHaveLength(22);
    expect(profile.mappedTargetBones.some((name) => isFingerBoneName(name))).toBe(false);
    expect(profile.names.LeftHand).toBe("LeftHand");
    expect(profile.names.RightHand).toBe("RightHand");
  });

  it("isolates left and right finger tracks independently", () => {
    expect(extractTrackBoneName(".bones[LeftHandIndex2].quaternion")).toBe("LeftHandIndex2");
    expect(extractTrackBoneName("RightHandThumb1.quaternion")).toBe("RightHandThumb1");

    expect(shouldKeepTrackForHandSide("LeftHandIndex2.quaternion", "left")).toBe(true);
    expect(shouldKeepTrackForHandSide("RightHandIndex2.quaternion", "left")).toBe(false);
    expect(shouldKeepTrackForHandSide("RightHandIndex2.quaternion", "right")).toBe(true);
    expect(shouldKeepTrackForHandSide("LeftHandIndex2.quaternion", "right")).toBe(false);
    expect(shouldKeepTrackForHandSide("LeftArm.quaternion", "left")).toBe(false);
    expect(shouldKeepTrackForHandSide("LeftArm.quaternion", "both", true)).toBe(true);
  });

  it("exposes 5 facial clips and isolates Jaw/LeftEye/RightEye overlay tracks", () => {
    expect(FACE_CLIP_NAMES).toHaveLength(5);
    expect(isFacialBoneName("Jaw")).toBe(true);
    expect(isFacialBoneName("LeftEye")).toBe(true);
    expect(isFacialBoneName("RightEye")).toBe(true);
    expect(isFacialBoneName("Head")).toBe(false);
    expect(shouldKeepTrackForFace("Jaw.quaternion")).toBe(true);
    expect(shouldKeepTrackForFace("LeftEye.quaternion")).toBe(true);
    expect(shouldKeepTrackForFace("Head.quaternion")).toBe(false);
    expect(shouldKeepTrackForFace("LeftHandIndex1.quaternion")).toBe(false);

    const profile = buildBodyOnlyRetargetProfile(
      [...TARGET_BONES, "Jaw", "LeftEye", "RightEye"],
      SOURCE_BONES,
    );
    expect(profile.mappedTargetBones).toHaveLength(22);
    expect(profile.mappedTargetBones.some((name) => isFacialBoneName(name))).toBe(false);
  });
});
