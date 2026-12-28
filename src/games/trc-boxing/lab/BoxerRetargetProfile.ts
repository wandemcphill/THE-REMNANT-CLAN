export interface BoxerRetargetProfile {
  /** SkeletonUtils expects target bone names as keys and source bone names as values. */
  names: Record<string, string>;
  mappedTargetBones: string[];
  unmappedTargetBones: string[];
  sourceOnlyBones: string[];
}

const TARGET_TO_SOURCE_ALIASES: Readonly<Record<string, string>> = {
  // The alternative's hierarchy is Hips -> Spine02 -> Spine01 -> Spine -> neck.
  // Ara3D is Hips -> Spine -> Spine1 -> Spine2 -> Neck. Map by anatomical
  // height rather than assuming the numeric labels mean the same segment.
  Spine02: "Spine",
  Spine01: "Spine1",
  Spine: "Spine2",
  neck: "Neck",
};

/**
 * Builds a conservative mapping for the uploaded 24-joint boxer.
 * Exact-name matches are preferred; the four spine/neck naming differences
 * are mapped by anatomical height. Missing face/finger bones are not fabricated.
 */
export function buildBoxerRetargetProfile(
  targetBoneNames: readonly string[],
  sourceBoneNames: readonly string[],
): BoxerRetargetProfile {
  const source = new Set(sourceBoneNames);
  const names: Record<string, string> = {};

  for (const targetName of targetBoneNames) {
    const sourceName = TARGET_TO_SOURCE_ALIASES[targetName] ?? targetName;
    if (source.has(sourceName)) names[targetName] = sourceName;
  }

  const mappedSources = new Set(Object.values(names));
  return {
    names,
    mappedTargetBones: Object.keys(names),
    unmappedTargetBones: targetBoneNames.filter((name) => !(name in names)),
    sourceOnlyBones: sourceBoneNames.filter((name) => !mappedSources.has(name)),
  };
}

export const HAND_POSE_CLIP_NAMES = [
  "pose_open_hand",
  "pose_relaxed_natural",
  "pose_partial_curl",
  "pose_closed_fist",
  "pose_thumb_opposition",
  "pose_thumb_touch_index",
  "pose_index_extended",
  "pose_indep_middle_ring_pinky_curls",
  "pose_wide_spread",
  "pose_boxing_guard_closed_fists",
] as const;

export type HandPoseClipName = (typeof HAND_POSE_CLIP_NAMES)[number];
export type HandOverlaySide = "left" | "right" | "both";

export const FACE_CLIP_NAMES = [
  "face_neutral",
  "face_jaw_open",
  "face_jaw_clench",
  "face_eyes_left_right",
  "face_eyes_up_down",
] as const;

export type FaceClipName = (typeof FACE_CLIP_NAMES)[number];

export const FACIAL_BONE_NAMES = new Set(["Jaw", "LeftEye", "RightEye"]);

export function isFacialBoneName(boneName: string): boolean {
  return FACIAL_BONE_NAMES.has(boneName);
}

export const FINGER_BONE_NAME_RE =
  /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[1-3]$/;

export function isFingerBoneName(boneName: string): boolean {
  return FINGER_BONE_NAME_RE.test(boneName);
}

/**
 * Retarget profile that excludes all 30 finger deform bones and the 3 facial
 * bones (`Jaw`, `LeftEye`, `RightEye`) so full-body Ara3D boxing clips never
 * overwrite the independent Left/Right hand-pose or facial overlay mixers.
 */
export function buildBodyOnlyRetargetProfile(
  targetBoneNames: readonly string[],
  sourceBoneNames: readonly string[],
): BoxerRetargetProfile {
  const bodyTargets = targetBoneNames.filter(
    (name) => !isFingerBoneName(name) && !isFacialBoneName(name),
  );
  const bodySources = sourceBoneNames.filter(
    (name) => !isFingerBoneName(name) && !isFacialBoneName(name),
  );
  return buildBoxerRetargetProfile(bodyTargets, bodySources);
}

export function shouldKeepTrackForFace(trackName: string): boolean {
  const boneName = extractTrackBoneName(trackName);
  return Boolean(boneName && isFacialBoneName(boneName));
}

/** Extract target bone name from either `.bones[Name].prop` or `Name.prop` track names. */
export function extractTrackBoneName(trackName: string): string | null {
  const bracket = trackName.match(/\.bones\[([^\]]+)\]\./);
  if (bracket?.[1]) return bracket[1];
  const dotIdx = trackName.indexOf(".");
  if (dotIdx > 0) return trackName.slice(0, dotIdx);
  return null;
}

export function shouldKeepTrackForHandSide(
  trackName: string,
  side: HandOverlaySide,
  includeBodyTracks = false,
): boolean {
  const boneName = extractTrackBoneName(trackName);
  if (!boneName) return false;
  if (!isFingerBoneName(boneName)) return includeBodyTracks;
  if (side === "both") return true;
  if (side === "left") return boneName.startsWith("LeftHand");
  return boneName.startsWith("RightHand");
}
