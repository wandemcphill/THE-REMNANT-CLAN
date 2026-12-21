#!/usr/bin/env node
/**
 * Build the TRC boxing fighter from the committed user-supplied 69-joint GLB,
 * 97 boxing FBXs and seven celebration FBXs.
 *
 * Usage: node scripts/assets/generate-boxing-mixamo-clips.mjs --source-root source-assets
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { NodeIO } from "@gltf-transform/core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const at = args.indexOf("--source-root");
const sourceRoot = path.resolve(ROOT, at >= 0 ? args[at + 1] : "scripts/assets/source/boxing");
const boxingZip = path.join(sourceRoot, "BOXING SKILLS.zip");
const celebrationsZip = ["celebrations.zip", "CELEBRATIONS.zip", "Celebrations.zip"]
  .map((name) => path.join(sourceRoot, name)).find((name) => fs.existsSync(name));
const rigZip = path.join(sourceRoot, "The_MMA_Fighter_rigged_all.zip");
const outputModel = path.join(ROOT, "public/assets/boxing/characters/boxer_male_ara.glb");
const PACK_ID = "trc-boxing-mixamo";
const expectedBoxing = 97;
const expectedCelebrations = [
  "celebration_backflip",
  "celebration_bboy_hip_hop_move",
  "celebration_house_dancing",
  "celebration_moonwalk",
  "celebration_robot_hip_hop_dance",
  "celebration_silly_dancing",
  "celebration_tai_chi_dance",
];
const requiredActions = [
  "long_head_jab", "medium_head_jab", "mid_hook_punch_to_the_head", "long_hook_punch_to_the_head",
  "hook_to_body", "long_hook_punch_to_body", "uppercut_to_the_body", "4_punch_combo",
  "high_center_block", "high_left_block", "high_right_block", "low_center_block",
  "low_left_block", "low_right_block", "walking_advancing_forward", "walking_backwards",
  "left_side_step_walk", "long_right_side_step", "knocked_out_falling_on_back",
  "knocked_out_falling_on_stomach", "livershot_knockdown", "getting_up_from_back", "getting_up_from_stomach",
];
const fail = (message) => { throw new Error("[boxing-mixamo] " + message); };
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(full) : entry.isFile() ? [full] : [];
});
const readFbxZip = (zipPath) => {
  if (!zipPath || !fs.existsSync(zipPath)) fail("Missing source archive: " + (zipPath ?? "celebrations.zip"));
  const entries = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
  return Object.entries(entries)
    .filter(([name, data]) => name.toLowerCase().endsWith(".fbx") && data.length > 0)
    .map(([name, data]) => ({ name: path.basename(name), data }));
};
const animationId = (file) => file.replace(/\.fbx$/i, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "animation";
const runAra = (commandArgs, label) => {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  console.log("[boxing-mixamo] " + label);
  const result = spawnSync(npm, ["exec", "--", "ara3d", ...commandArgs], {
    cwd: ROOT, env: process.env, stdio: "inherit", shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(label + " failed with exit code " + (result.status ?? "unknown") + ".");
};

async function main() {
  for (const file of [boxingZip, celebrationsZip, rigZip]) {
    if (!file || !fs.existsSync(file)) fail("Required source asset is missing: " + (file ?? "celebrations.zip"));
  }
  const boxing = readFbxZip(boxingZip);
  const celebrations = readFbxZip(celebrationsZip);
  if (boxing.length !== expectedBoxing) fail("Expected 97 boxing FBXs, found " + boxing.length + ".");
  if (celebrations.length !== expectedCelebrations.length) fail("Expected seven celebration FBXs, found " + celebrations.length + ".");

  const catalogue = fs.readFileSync(path.join(ROOT, "src/lib/boxing/mixamo-skill-catalog.ts"), "utf8");
  const manifest = [...catalogue.matchAll(/\{file:"([^"]+\.fbx)",category:"([^"]+)"/g)]
    .map((m) => ({ file: m[1], category: m[2] }));
  if (manifest.length !== expectedBoxing) fail("The checked-in boxing catalogue has " + manifest.length + " entries, not 97.");
  const sourceNames = new Set(boxing.map((item) => item.name));
  const missingSource = manifest.filter((item) => !sourceNames.has(item.file)).map((item) => item.file);
  const unclassified = boxing.map((item) => item.name).filter((name) => !manifest.some((item) => item.file === name));
  if (missingSource.length || unclassified.length) {
    fail("Boxing ZIP/catalogue mismatch. Missing: " + (missingSource.join(", ") || "none") + "; unclassified: " + (unclassified.join(", ") || "none") + ".");
  }

  const rigEntries = unzipSync(new Uint8Array(fs.readFileSync(rigZip)));
  const rigEntry = Object.entries(rigEntries).find(([name, data]) =>
    /(?:^|\/)The_MMA_Fighter\/glb\/The_MMA_Fighter\.glb$/i.test(name) && data.length > 0);
  if (!rigEntry) fail("The rig ZIP lacks The_MMA_Fighter/glb/The_MMA_Fighter.glb.");
  const [rigName, rigBytes] = rigEntry;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "trc-boxing-build-"));
  const fbxDir = path.join(temp, "mixamo");
  const packFile = path.join(temp, PACK_ID + ".ara-pack.json");
  const exportDir = path.join(temp, "export");
  const targetModel = path.join(temp, "The_MMA_Fighter.glb");
  fs.mkdirSync(fbxDir, { recursive: true });
  fs.mkdirSync(exportDir, { recursive: true });

  try {
    const rigDoc = await new NodeIO().readBinary(new Uint8Array(rigBytes));
    const rigRoot = rigDoc.getRoot();
    const skins = rigRoot.listSkins();
    const joints = new Set(skins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())));
    const bones = [
      "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftShoulder", "LeftArm",
      "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand",
      "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot",
    ];
    const missingBones = bones.filter((bone) => !joints.has(bone));
    if (!skins.length || joints.size < 65 || missingBones.length || !rigRoot.listMeshes().length) {
      fail("Uploaded MMA GLB rig invalid: " + joints.size + " joints; missing " + (missingBones.join(", ") || "none") + ".");
    }
    fs.writeFileSync(targetModel, rigBytes);
    console.log("[boxing-mixamo] Using " + rigName + " with " + joints.size + " joints.");

    for (const item of boxing) fs.writeFileSync(path.join(fbxDir, item.name), item.data);
    for (const item of celebrations) fs.writeFileSync(path.join(fbxDir, "Celebration - " + item.name), item.data);

    const expectedIds = [
      ...manifest.map((item) => animationId(item.file)),
      ...celebrations.map((item) => animationId("Celebration - " + item.name)),
    ];
    if (new Set(expectedIds).size !== 104) fail("Source filenames do not produce 104 unique clip IDs.");
    const missingCelebrations = expectedCelebrations.filter((id) => !expectedIds.includes(id));
    const extraCelebrations = expectedIds.filter((id) => id.startsWith("celebration_") && !expectedCelebrations.includes(id));
    if (missingCelebrations.length || extraCelebrations.length) {
      fail("Celebration filename map mismatch. Missing: " + (missingCelebrations.join(", ") || "none") + "; unexpected: " + (extraCelebrations.join(", ") || "none") + ".");
    }

    runAra(["pack", fbxDir, "--name", "TRC Boxing Mixamo", "--out", packFile], "Importing the 97 boxing and seven celebration FBXs into one pack");
    const pack = JSON.parse(fs.readFileSync(packFile, "utf8"));
    if (pack.id !== PACK_ID || pack.animations?.length !== 104) {
      fail("Ara pack is not complete: id=" + pack.id + ", imported clips=" + (pack.animations?.length ?? 0) + "/104.");
    }
    const packIds = new Set(pack.animations.map((animation) => animation.id));
    const missingPackIds = expectedIds.filter((id) => !packIds.has(id));
    const extraPackIds = [...packIds].filter((id) => !expectedIds.includes(id));
    if (missingPackIds.length || extraPackIds.length) {
      fail("Imported pack clip IDs differ from the runtime catalogue. Missing: " + (missingPackIds.join(", ") || "none") + "; extra: " + (extraPackIds.join(", ") || "none") + ".");
    }
    runAra(["pack", "check", packFile], "Validating the 104-entry Ara pack");

    runAra([
      "export", "--model", targetModel, "--pack", packFile, "--animations", PACK_ID,
      "--formats", "glb", "--detail", "high", "--out", exportDir,
    ], "Baking the full Mixamo pack onto the uploaded 69-joint MMA model");

    const outputs = walk(exportDir).filter((file) => file.toLowerCase().endsWith(".glb"));
    if (outputs.length !== 1) fail("Expected one animated fighter GLB, found " + outputs.length + ".");
    const exportedDoc = await new NodeIO().read(outputs[0]);
    const exportedRoot = exportedDoc.getRoot();
    const exportedAnimations = exportedRoot.listAnimations();
    if (exportedAnimations.length !== 104) {
      fail("The exported fighter has " + exportedAnimations.length + " animation tracks; expected 104.");
    }

    // Ara writes GLB animation names using display labels. Restore the stable
    // pack IDs used by the TRC runtime before validating and publishing.
    const unused = new Set(exportedAnimations);
    for (const entry of pack.animations) {
      const candidates = [entry.name, entry.name + " (" + pack.name + ")"];
      const match = [...unused].find((animation) => candidates.includes(animation.getName()));
      if (!match) {
        fail("Ara exported no animation matching " + candidates.join(" or ") + ". Found: " +
          exportedAnimations.map((animation) => animation.getName()).join(" | "));
      }
      match.setName(PACK_ID + "/" + entry.id);
      unused.delete(match);
    }
    if (unused.size) {
      fail("The exported GLB contains unassigned animations: " +
        [...unused].map((animation) => animation.getName()).join(", ") + ".");
    }
    fs.writeFileSync(outputs[0], await new NodeIO().writeBinary(exportedDoc));

    const finalDoc = await new NodeIO().read(outputs[0]);
    const finalRoot = finalDoc.getRoot();
    const allAnimations = finalRoot.listAnimations();
    const animations = allAnimations.filter((animation) => animation.getName().startsWith(PACK_ID + "/"));
    const actualIds = new Set(animations.map((animation) => animation.getName().slice(PACK_ID.length + 1)));
    const absentIds = expectedIds.filter((id) => !actualIds.has(id));
    const unexpectedIds = [...actualIds].filter((id) => !expectedIds.includes(id));
    if (animations.length !== 104 || absentIds.length || unexpectedIds.length) {
      fail("Final GLB clip inventory is incomplete after canonical naming. Found " + animations.length + "/104; missing " + (absentIds.join(", ") || "none") + "; extra " + (unexpectedIds.join(", ") || "none") + ".");
    }

    const finalSkins = finalRoot.listSkins();
    const finalJoints = new Set(finalSkins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())));
    const lostBones = bones.filter((bone) => !finalJoints.has(bone));
    if (!finalSkins.length || finalJoints.size < 65 || lostBones.length) fail("Export lost fighter rig bones: " + (lostBones.join(", ") || finalJoints.size + " joints only") + ".");

    const byName = new Map(allAnimations.map((animation) => [animation.getName(), animation]));
    const assertChannels = (ids, names, label) => {
      for (const id of ids) {
        const channels = byName.get(PACK_ID + "/" + id)?.listChannels() ?? [];
        const targets = new Set(channels.map((channel) => channel.getTargetNode()?.getName()).filter(Boolean));
        if (!names.some((name) => targets.has(name))) fail(label + " clip " + id + " has no expected skeletal channels.");
      }
    };
    assertChannels(
      ["long_head_jab", "medium_head_jab", "mid_hook_punch_to_the_head", "long_hook_punch_to_the_head", "hook_to_body", "long_hook_punch_to_body", "uppercut_to_the_body", "4_punch_combo"],
      ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"], "Punch",
    );
    assertChannels(
      ["high_center_block", "high_left_block", "high_right_block", "low_center_block", "low_left_block", "low_right_block"],
      ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"], "Guard",
    );
    assertChannels(
      ["walking_advancing_forward", "walking_backwards", "left_side_step_walk", "long_right_side_step"],
      ["Hips", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"], "Footwork",
    );
    assertChannels(
      ["knocked_out_falling_on_back", "knocked_out_falling_on_stomach", "livershot_knockdown", "getting_up_from_back", "getting_up_from_stomach"],
      ["Hips", "Spine", "Spine1", "LeftUpLeg", "RightUpLeg"], "Knockdown/recovery",
    );
    assertChannels(expectedCelebrations, ["Hips", "Spine", "Spine1", "LeftArm", "RightArm", "LeftUpLeg", "RightUpLeg"], "Celebration");

    const bytes = fs.statSync(outputs[0]).size;
    if (bytes < 1_000_000) fail("The combined GLB is unexpectedly small (" + bytes + " bytes).");
    fs.mkdirSync(path.dirname(outputModel), { recursive: true });
    const staging = outputModel + ".tmp";
    fs.copyFileSync(outputs[0], staging);
    fs.renameSync(staging, outputModel);
    console.log("[boxing-mixamo] SUCCESS: exact 104-clip pack, source rig and action channels validated.");
    console.log("[boxing-mixamo] Boxing clips: 97; celebrations: 7; rig joints: " + finalJoints.size + "; GLB size: " + (bytes / 1024 / 1024).toFixed(1) + " MB.");
    console.log("[boxing-mixamo] Punches, guards, footwork, knockdowns, recoveries and seven celebrations all have animation channels.");
    console.log("[boxing-mixamo] Wrote " + path.relative(ROOT, outputModel) + ".");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
