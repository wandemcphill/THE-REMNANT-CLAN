#!/usr/bin/env node
/**
 * Runtime preparation is validation-only. The 69-joint user-supplied MMA
 * fighter and all 104 Mixamo clips are built by boxing-animation-build.yml.
 * Never regenerate a different Ara character over the approved fighter.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const model = path.join(root, "public/assets/boxing/characters/boxer_male_ara.glb");
const packPrefix = "trc-boxing-mixamo/";
const expectedClips = 104;

const requiredBones = [
  "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
  "LeftArm", "LeftForeArm", "LeftHand", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot",
];
const requiredTrackGroups = [
  {
    label: "punch",
    ids: ["long_head_jab", "medium_head_jab", "mid_hook_punch_to_the_head", "long_hook_punch_to_the_head", "hook_to_body", "long_hook_punch_to_body", "uppercut_to_the_body", "4_punch_combo"],
    bones: ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"],
  },
  {
    label: "guard",
    ids: ["high_center_block", "high_left_block", "high_right_block", "low_center_block", "low_left_block", "low_right_block"],
    bones: ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"],
  },
  {
    label: "footwork",
    ids: ["walking_advancing_forward", "walking_backwards", "left_side_step_walk", "long_right_side_step"],
    bones: ["Hips", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"],
  },
  {
    label: "knockdown/recovery",
    ids: ["knocked_out_falling_on_back", "knocked_out_falling_on_stomach", "livershot_knockdown", "getting_up_from_back", "getting_up_from_stomach"],
    bones: ["Hips", "Spine", "Spine1", "LeftUpLeg", "RightUpLeg"],
  },
  {
    label: "celebration",
    ids: [
      "celebration_backflip",
      "celebration_bboy_hip_hop_move",
      "celebration_house_dancing",
      "celebration_moonwalk",
      "celebration_robot_hip_hop_dance",
      "celebration_silly_dancing",
      "celebration_tai_chi_dance",
    ],
    bones: ["Hips", "Spine", "Spine1", "LeftArm", "RightArm", "LeftUpLeg", "RightUpLeg"],
  },
];

async function main() {
  if (!fs.existsSync(model)) {
    throw new Error("The approved TRC MMA fighter is missing. Build it with the boxing animation asset workflow before running dev, tests or production builds.");
  }

  const doc = await new NodeIO().read(model);
  const gltf = doc.getRoot();
  const skins = gltf.listSkins();
  const joints = new Set(skins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())));
  const missingBones = requiredBones.filter((bone) => !joints.has(bone));
  if (skins.length === 0 || joints.size < 65 || missingBones.length) {
    throw new Error("The approved MMA fighter rig is incomplete: " + joints.size + " joints; missing " + (missingBones.join(", ") || "none") + ".");
  }

  const allAnimations = gltf.listAnimations();
  const clips = allAnimations.filter((animation) => animation.getName().startsWith(packPrefix));
  if (clips.length !== expectedClips) {
    throw new Error("The approved MMA fighter must include exactly 104 Mixamo clips (97 boxing + 7 celebrations); found " + clips.length + ".");
  }
  const ids = clips.map((animation) => animation.getName().slice(packPrefix.length));
  const uniqueIds = new Set(ids);
  if (uniqueIds.size !== expectedClips) {
    throw new Error("The approved MMA fighter contains duplicate canonical animation IDs (" + uniqueIds.size + "/" + expectedClips + ").");
  }

  const animationById = new Map(clips.map((animation) => [
    animation.getName().slice(packPrefix.length),
    animation,
  ]));
  for (const group of requiredTrackGroups) {
    for (const id of group.ids) {
      const animation = animationById.get(id);
      if (!animation) throw new Error("The approved MMA fighter is missing its " + group.label + " clip: " + id + ".");
      const targets = new Set(
        animation.listChannels()
          .map((channel) => channel.getTargetNode()?.getName())
          .filter(Boolean),
      );
      if (!group.bones.some((bone) => targets.has(bone))) {
        throw new Error("The " + group.label + " clip " + id + " has no animation track on its expected bones.");
      }
    }
  }

  console.log("[boxing-assets] Validated uploaded MMA rig: " + joints.size + " joints, " + clips.length + " unique Mixamo clips.");
  console.log("[boxing-assets] Confirmed live skeletal channels for punches, guards, footwork, knockdowns/recovery and all seven celebrations.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
