#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const FIGHTER_PATH = "public/assets/boxing/characters/boxer_male_base.glb";
const CORE_CLIPS_PATH = "public/assets/boxing/animations/boxing_core_clips.glb";
const ROBE_PATH = "public/assets/boxing/cosmetics/entrance_robe.glb";
const GLOVES_PATH = "public/assets/boxing/cosmetics/gloves_pack.glb";
const REFEREE_PATH = "public/assets/boxing/characters/referee_rig.glb";

function readGlbJson(relativePath) {
  const absolutePath = path.join(ROOT, relativePath);
  const binary = fs.readFileSync(absolutePath);
  assert.equal(binary.toString("ascii", 0, 4), "glTF", `${relativePath} is not a GLB file.`);
  assert.equal(binary.readUInt32LE(4), 2, `${relativePath} is not glTF 2.0.`);
  const jsonLength = binary.readUInt32LE(12);
  const jsonType = binary.readUInt32LE(16);
  assert.equal(jsonType, 0x4e4f534a, `${relativePath} does not start with a JSON chunk.`);
  assert.ok(jsonLength > 0 && 20 + jsonLength <= binary.length, `${relativePath} has an invalid JSON chunk.`);
  return { json: JSON.parse(binary.toString("utf8", 20, 20 + jsonLength)), bytes: binary.length };
}

const fighter = readGlbJson(FIGHTER_PATH);
const clips = readGlbJson(CORE_CLIPS_PATH);
const robe = readGlbJson(ROBE_PATH);
const referee = readGlbJson(REFEREE_PATH);
const glovesStats = fs.statSync(path.join(ROOT, GLOVES_PATH));

assert.ok(fighter.bytes <= 1.5 * 1024 * 1024, `Compact mobile boxer grew to ${fighter.bytes} bytes.`);
assert.ok(clips.bytes <= 2 * 1024 * 1024, `Native core clip pack grew to ${clips.bytes} bytes.`);
assert.ok(referee.bytes <= 100 * 1024, `Lightweight referee grew to ${referee.bytes} bytes.`);
assert.ok(glovesStats.size <= 150 * 1024, `Mobile gloves pack grew to ${glovesStats.size} bytes.`);
const refereeNodeNames = new Set((referee.json.nodes ?? []).map((node) => node.name));
const requiredRefereeNodes = [
  "ref_arm_l", "ref_arm_r", "ref_forearm_r",
  "ref_leg_l", "ref_leg_r", "ref_torso", "ref_head",
];
const missingRefereeNodes = requiredRefereeNodes.filter((name) => !refereeNodeNames.has(name));
assert.deepEqual(
  missingRefereeNodes,
  [],
  `Lightweight procedural referee is missing animation nodes: ${missingRefereeNodes.join(", ")}`,
);
assert.ok(robe.bytes <= 600 * 1024, `Mobile entrance robe grew to ${robe.bytes} bytes.`);

const skin = fighter.json.skins?.[0];
assert.ok(skin?.joints?.length >= 60, "Compact mobile boxer is missing its production skeleton.");
const jointNames = new Set(
  skin.joints.map((nodeIndex) => fighter.json.nodes[nodeIndex]?.name).filter(Boolean),
);
const requiredBones = [
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
  "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
  "RightShoulder", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot",
  "RightUpLeg", "RightLeg", "RightFoot",
];
const missingBones = requiredBones.filter((name) => !jointNames.has(name));
assert.deepEqual(missingBones, [], `Compact boxer is missing combat rig bones: ${missingBones.join(", ")}`);

const robeSkin = robe.json.skins?.[0];
assert.ok(robeSkin?.joints?.length, "Entrance robe has no skinned mesh.");
const robeJointNames = robeSkin.joints.map((nodeIndex) => robe.json.nodes[nodeIndex]?.name);
const fighterJointNames = skin.joints.map((nodeIndex) => fighter.json.nodes[nodeIndex]?.name);
assert.deepEqual(
  robeJointNames,
  fighterJointNames,
  "The mobile entrance robe skeleton does not exactly match the compact male fighter joint order.",
);

const nativeAnimations = clips.json.animations ?? [];
assert.ok(nativeAnimations.length >= 80, `Native combat clip pack is incomplete: ${nativeAnimations.length} clips.`);
const clipNodeNames = new Set();
for (const animation of nativeAnimations) {
  for (const channel of animation.channels ?? []) {
    const nodeName = clips.json.nodes[channel.target?.node]?.name;
    if (nodeName) clipNodeNames.add(nodeName);
  }
}
const missingClipBones = [...clipNodeNames].filter((name) => !jointNames.has(name));
assert.deepEqual(
  missingClipBones,
  [],
  `Native combat clips target bones absent from the mobile boxer: ${missingClipBones.join(", ")}`,
);

console.log(JSON.stringify({
  status: "passed",
  compactFighter: { path: FIGHTER_PATH, bytes: fighter.bytes, joints: skin.joints.length },
  nativeCombatClips: { path: CORE_CLIPS_PATH, bytes: clips.bytes, count: nativeAnimations.length, uniqueRigTargets: clipNodeNames.size },
  entranceRobe: { path: ROBE_PATH, bytes: robe.bytes, joints: robeJointNames.length, jointOrderMatchesMobileFighter: true },
  gloves: { path: GLOVES_PATH, bytes: glovesStats.size },
  lightweightReferee: { path: REFEREE_PATH, bytes: referee.bytes, proceduralAnimationNodes: requiredRefereeNodes.length },
}, null, 2));
