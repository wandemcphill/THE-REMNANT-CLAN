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
