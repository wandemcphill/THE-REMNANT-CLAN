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
const expectedPack = "trc-boxing-mixamo/";
const expectedClips = 104;

async function main() {
  if (!fs.existsSync(model)) {
    throw new Error("The approved TRC MMA fighter asset is missing. Build it with the boxing animation asset workflow before running dev, tests or production builds.");
  }
  const doc = await new NodeIO().read(model);
  const gltf = doc.getRoot();
  const skins = gltf.listSkins();
  const jointNames = new Set(skins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())));
  const clips = gltf.listAnimations().filter((animation) => animation.getName().startsWith(expectedPack));
  const required = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftArm", "RightArm", "LeftHand", "RightHand", "LeftUpLeg", "RightUpLeg"];
  const missing = required.filter((name) => !jointNames.has(name));
  if (skins.length === 0 || jointNames.size < 65 || missing.length) {
    throw new Error("The approved MMA fighter rig is incomplete: " + jointNames.size + " joints; missing " + (missing.join(", ") || "none") + ".");
  }
  if (clips.length !== expectedClips) {
    throw new Error("The approved MMA fighter must include exactly 104 Mixamo clips (97 boxing + 7 celebrations); found " + clips.length + ".");
  }
  console.log("[boxing-assets] Validated user-supplied MMA rig: " + jointNames.size + " joints, " + clips.length + " Mixamo clips.");
}
main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
