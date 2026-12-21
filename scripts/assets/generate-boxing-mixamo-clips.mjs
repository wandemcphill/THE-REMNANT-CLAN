#!/usr/bin/env node
/**
 * Import the maintainer's private Mixamo ZIP and retarget its FBX clips onto
 * the Ara male boxer. Only the final combined character+animation GLB is put
 * in public assets; raw Mixamo FBXs and the intermediate .ara-pack are not.
 *
 * Source ZIP (keep local; do not commit): 
 *   scripts/assets/source/boxing/BOXING SKILLS.zip
 *
 * Run: npm run boxing:mixamo-import
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { unzipSync } from "fflate";
import { NodeIO } from "@gltf-transform/core";

const root = process.cwd();
const sourceZip = path.join(root, "scripts/assets/source/boxing/BOXING SKILLS.zip");
const celebrationsZip = [
  "CELEBRATIONS.zip",
  "celebrations.zip",
  "Celebrations.zip",
].map((name) => path.join(root, "scripts/assets/source/boxing", name))
  .find((candidate) => fs.existsSync(candidate)) ?? path.join(root, "scripts/assets/source/boxing/CELEBRATIONS.zip");
const modelPath = path.join(root, "public/assets/boxing/characters/boxer_male_ara.glb");
const force = process.argv.includes("--force");
const PACK_ID = "trc-boxing-mixamo";
function araItemId(label) {
  const clean = path.basename(label).replace(/\.(fbx|glb|gltf|bvh)$/i, "")
    .replace(/^mixamo\.com$/i, "Animation")
    .replace(/[_]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s*\((\d+)\)\s*$/, " $1")
    .replace(/\s+/g, " ").trim();
  return clean.toLowerCase().replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "").slice(0, 48) || "animation";
}

const expectedIds = [
  "fighting_idle",
  "bouncing_boxing_idle",
  "long_head_jab",
  "medium_head_jab",
  "short_jab_cross",
  "jab_cross_long",
  "mid_hook_punch_to_the_head",
  "long_hook_punch_to_the_head",
  "hook_to_body",
  "long_hook_punch_to_body",
  "uppercut_to_the_body",
  "4_punch_combo",
  "bouncing_fight_idle_with_guard_up",
  "high_center_block",
  "high_left_block",
  "high_right_block",
  "low_center_block",
  "low_left_block",
  "low_right_block",
  "boxing_dodge_advance",
  "boxing_dadge_retreat",
  "walking_advancing_forward",
  "walking_backwards",
  "left_side_step_walk",
  "long_right_side_step",
  "high_left_pivot",
  "high_right_pivot",
  "low_left_pivot",
  "low_right_pivot",
  "medium_hit_to_head_from_straight_punch",
  "light_hit_to_head_from_left_punch",
  "light_hit_to_head_from_right_punch",
  "hit_to_body_by_straight_punch",
  "getting_rocked_by_a_big_uppercut",
  "stumble_backwards",
  "knocked_out_falling_on_back",
  "knocked_out_falling_on_stomach",
  "livershot_knockdown",
  "getting_up_from_back",
  "getting_up_from_stomach",
  "crouch_to_stand",
  "entring_ring",
  "quick_formal_bow",
  "quick_informal_bow",
  "victory_1",
  "taunt",
];
const walkFiles = (dir) => {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walkFiles(full));
    else if (entry.isFile()) result.push(full);
  }
  return result;
};
const fail = (message) => {
  console.error(`[boxing-mixamo] ERROR: ${message}`);
  process.exit(1);
};

if (!fs.existsSync(sourceZip) || !fs.existsSync(celebrationsZip)) {
  console.log("[boxing-mixamo] Private source archives not present; keeping the existing character/clip assets.");
  console.log(`[boxing-mixamo] Put the boxing archive at: ${path.relative(root, sourceZip)}`);
  console.log(`[boxing-mixamo] Put the seven-celebration archive at: ${path.relative(root, celebrationsZip)}`);
  process.exit(0);
}
if (!fs.existsSync(modelPath)) fail("The Ara male base model is missing. Run the boxing asset preparation step first.");

const existing = await new NodeIO().read(modelPath).catch(() => null);
const existingMixamo = existing?.getRoot().listAnimations().filter((a) => a.getName().startsWith(`${PACK_ID}/`)) ?? [];
if (!force && existingMixamo.length >= 104) {
  console.log(`[boxing-mixamo] Existing character already contains ${existingMixamo.length} Mixamo clips; skipping.`);
  process.exit(0);
}

const unzipFbx = (zipPath) => Object.entries(unzipSync(new Uint8Array(fs.readFileSync(zipPath))))
  .filter(([name, data]) => name.toLowerCase().endsWith(".fbx") && data.length > 0)
  .map(([name, data]) => ({ name: path.basename(name), data }));
const fbxEntries = unzipFbx(sourceZip);
const celebrationEntries = unzipFbx(celebrationsZip);
if (fbxEntries.length !== 97) {
  fail(`Expected all 97 boxing FBX exports, found ${fbxEntries.length}. Check that you used BOXING SKILLS.zip.`);
}
const skillManifest = fs.readFileSync(path.join(root, "src/lib/boxing/mixamo-skill-catalog.ts"), "utf8");
const manifestFiles = [...skillManifest.matchAll(/\{file:"([^"]+\.fbx)"/g)].map((match) => match[1]);
const sourceFileSet = new Set(fbxEntries.map((item) => item.name));
const missingSourceFiles = manifestFiles.filter((file) => !sourceFileSet.has(file));
const unclassifiedSourceFiles = fbxEntries.map((item) => item.name).filter((file) => !manifestFiles.includes(file));
if (manifestFiles.length !== 97 || missingSourceFiles.length || unclassifiedSourceFiles.length) {
  fail(`Mixamo source manifest mismatch. Manifest has ${manifestFiles.length}/97 entries. Missing source files: ${missingSourceFiles.join(", ") || "none"}. Unclassified archive files: ${unclassifiedSourceFiles.join(", ") || "none"}.`);
}
if (celebrationEntries.length !== 7) {
  fail(`Expected all seven celebration FBX exports, found ${celebrationEntries.length}. Check that you used CELEBRATIONS.zip.`);
}
const duplicateNames = fbxEntries.map((x) => x.name).filter((name, i, all) => all.indexOf(name) !== i);
if (duplicateNames.length) fail(`Boxing archive contains duplicate FBX filenames: ${[...new Set(duplicateNames)].join(", ")}`);
const expectedCelebrationIds = [
  "celebration_backflip",
  "celebration_bboy_hip_hop_move",
  "celebration_house_dancing",
  "celebration_moonwalk",
  "celebration_robot_hip_hop_dance",
  "celebration_silly_dancing",
  "celebration_tai_chi_dance",
];

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "trc-boxing-mixamo-"));
const inputDir = path.join(tempRoot, "fbx");
const boxingDir = path.join(inputDir, "boxing");
const celebrationsDir = path.join(inputDir, "celebrations");
const outputDir = path.join(tempRoot, "retargeted");
fs.mkdirSync(boxingDir, { recursive: true });
fs.mkdirSync(celebrationsDir, { recursive: true });
fs.mkdirSync(outputDir, { recursive: true });
try {
  for (const item of fbxEntries) fs.writeFileSync(path.join(boxingDir, item.name), item.data);
  for (const item of celebrationEntries) {
    fs.writeFileSync(path.join(celebrationsDir, `Celebration - ${item.name}`), item.data);
  }

  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec", "--", "ara3d", "retarget", boxingDir, celebrationsDir,
    "--model", modelPath,
    "--formats", "glb",
    "--name", "TRC Boxing Mixamo",
    "--detail", "high",
    "--save-pack",
    "--out", outputDir,
  ];
  console.log("[boxing-mixamo] Retargeting 97 boxing moves and seven celebrations to the Ara male rig...");
  const result = spawnSync(npm, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Ara retarget exited with code ${result.status ?? "unknown"}`);

  const outputGlbs = walkFiles(outputDir).filter((file) => file.toLowerCase().endsWith(".glb"));
  if (outputGlbs.length !== 1) {
    throw new Error(`Expected one combined animated GLB, found ${outputGlbs.length}: ${outputGlbs.map((file) => path.basename(file)).join(", ")}`);
  }
  const packFiles = walkFiles(outputDir).filter((file) => file.endsWith(".ara-pack.json"));
  if (packFiles.length !== 1) throw new Error(`Expected one Ara animation pack sidecar, found ${packFiles.length}`);

  const pack = JSON.parse(fs.readFileSync(packFiles[0], "utf8"));
  if (pack.id !== PACK_ID) throw new Error(`Expected pack id ${PACK_ID}, Ara generated ${pack.id}`);
  if ((pack.animations ?? []).length !== 104) {
    throw new Error(`Expected 104 retargeted animations (97 boxing + 7 celebrations), Ara imported ${(pack.animations ?? []).length}. The import is incomplete; inspect skipped-file reasons before shipping.`);
  }
  const packIds = new Set((pack.animations ?? []).map((a) => a.id));
  const expectedAllIds = [
    ...manifestFiles.map((file) => araItemId(file)),
    ...celebrationEntries.map((item) => araItemId(`Celebration - ${item.name}`)),
  ];
  if (new Set(expectedAllIds).size !== 104) {
    throw new Error(`Source filenames do not produce 104 unique Ara clip IDs (found ${new Set(expectedAllIds).size}).`);
  }
  const missingAllPackIds = expectedAllIds.filter((id) => !packIds.has(id));
  const extraPackIds = [...packIds].filter((id) => !expectedAllIds.includes(id));
  const missingPackIds = expectedIds.filter((id) => !packIds.has(id));
  const missingCelebrationIds = expectedCelebrationIds.filter((id) => !packIds.has(id));
  if (missingAllPackIds.length || extraPackIds.length || missingPackIds.length || missingCelebrationIds.length) {
    throw new Error(`Ara imported an incorrect animation set. Missing source-derived IDs: ${missingAllPackIds.join(", ") || "none"}. Unexpected IDs: ${extraPackIds.join(", ") || "none"}. Missing mapped boxing IDs: ${missingPackIds.join(", ") || "none"}. Missing celebration IDs: ${missingCelebrationIds.join(", ") || "none"}.`);
  }

  const outGlb = outputGlbs[0];
  const doc = await new NodeIO().read(outGlb);
  const rootDoc = doc.getRoot();
  const animations = rootDoc.listAnimations();
  const mixamoAnimations = animations.filter((animation) => animation.getName().startsWith(`${PACK_ID}/`));
  if (mixamoAnimations.length !== 104) {
    throw new Error(`Combined GLB must contain all 104 Mixamo clips (97 boxing + 7 celebrations); found ${mixamoAnimations.length}.`);
  }
  const glbIds = new Set(mixamoAnimations.map((animation) => animation.getName().slice(PACK_ID.length + 1)));
  const missingInGlb = [...packIds].filter((id) => !glbIds.has(id));
  if (missingInGlb.length) throw new Error(`Combined GLB lost imported clips: ${missingInGlb.join(", ")}`);
  const byName = new Map(animations.map((animation) => [animation.getName(), animation]));
  const missingGlb = expectedAllIds
    .map((id) => `${PACK_ID}/${id}`)
    .filter((name) => !byName.has(name));
  if (missingGlb.length) throw new Error(`Combined GLB is missing mapped clips: ${missingGlb.join(", ")}`);

  const channelTargets = (animation) => new Set(
    animation.listChannels().map((channel) => channel.getTargetNode()?.getName()).filter(Boolean),
  );
  const expectAnyBone = (id, bones, group) => {
    const animation = byName.get(`${PACK_ID}/${id}`);
    const targets = channelTargets(animation);
    if (!bones.some((bone) => targets.has(bone))) {
      throw new Error(`${group} clip ${id} contains no expected ${bones.join("/")} animation channels.`);
    }
  };

  for (const id of ["long_head_jab", "medium_head_jab", "mid_hook_punch_to_the_head", "long_hook_punch_to_the_head", "hook_to_body", "long_hook_punch_to_body", "uppercut_to_the_body", "4_punch_combo"]) {
    expectAnyBone(id, ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"], "Punch");
  }
  for (const id of ["bouncing_fight_idle_with_guard_up", "high_center_block", "high_left_block", "high_right_block", "low_center_block", "low_left_block", "low_right_block", "boxing_dodge_advance", "boxing_dadge_retreat", "high_left_pivot", "high_right_pivot", "low_left_pivot", "low_right_pivot"]) {
    expectAnyBone(id, ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "Spine", "Spine1", "Hips"], "Defence");
  }
  for (const id of ["medium_hit_to_head_from_straight_punch", "light_hit_to_head_from_left_punch", "light_hit_to_head_from_right_punch", "hit_to_body_by_straight_punch", "getting_rocked_by_a_big_uppercut"]) {
    expectAnyBone(id, ["Head", "Spine", "Spine1", "Hips"], "Hit reaction");
  }
  for (const id of ["knocked_out_falling_on_back", "knocked_out_falling_on_stomach", "livershot_knockdown"]) {
    expectAnyBone(id, ["Hips", "LeftUpLeg", "RightUpLeg", "Spine"], "Knockdown");
  }
  for (const id of ["getting_up_from_back", "getting_up_from_stomach"]) {
    expectAnyBone(id, ["Hips", "LeftUpLeg", "RightUpLeg", "Spine"], "Recovery");
  }
  expectAnyBone("crouch_to_stand", ["Hips", "LeftUpLeg", "RightUpLeg", "Spine"], "Stand recovery");

  const bytes = fs.statSync(outGlb).size;
  if (bytes < 1_000_000) throw new Error(`Retargeted GLB is unexpectedly small (${bytes} bytes)`);
  const targetPath = `${modelPath}.tmp`;
  fs.copyFileSync(outGlb, targetPath);
  fs.renameSync(targetPath, modelPath);

  console.log("[boxing-mixamo] VALIDATION PASSED");
  console.log(`[boxing-mixamo] Boxing source FBX files: ${fbxEntries.length} (all unique exports)`);
  console.log(`[boxing-mixamo] Celebration source FBX files: ${celebrationEntries.length}`);
  console.log(`[boxing-mixamo] Ara imported clips: ${pack.animations.length}/104`);
  console.log(`[boxing-mixamo] Combined GLB clips: ${animations.length}`);
  console.log(`[boxing-mixamo] Critical mapped clips verified: ${expectedIds.length}`);
  console.log(`[boxing-mixamo] Punches, blocks/dodges, hit reactions, knockdown and recovery all have rig channels.`);
  console.log(`[boxing-mixamo] Replaced ${path.relative(root, modelPath)} (${(bytes / 1024 / 1024).toFixed(1)} MB).`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
