#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = path.join(ROOT, "public");
const SPECTATOR_DIR = path.join(PUBLIC, "assets/boxing/spectators");
const BASIS_SOURCE = path.join(ROOT, "node_modules/three/examples/jsm/libs/basis");
const BASIS_DEST = path.join(PUBLIC, "assets/three/basis");
const REQUIRED = process.argv.includes("--required");
// The six downloaded poses are optional alternate crowd layouts. Production builds
// must not depend on the third-party CDN; the primary TRC crowd is tracked in-repo.
const STRICT_SPECTATOR_ASSETS = process.argv.includes("--strict-spectator-assets");

const assets = [
  {
    file: "standing-idle.glb",
    url: "https://cdn.3dassets.dev/assets/36337/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "standing idle",
  },
  {
    file: "standing-arms-crossed.glb",
    url: "https://cdn.3dassets.dev/assets/36339/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "standing with arms crossed",
  },
  {
    file: "standing-hands-in-pockets.glb",
    url: "https://cdn.3dassets.dev/assets/36340/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "standing with hands in pockets",
  },
  {
    file: "seated.glb",
    url: "https://cdn.3dassets.dev/assets/36344/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "seated",
  },
  {
    file: "seated-leaning-back.glb",
    url: "https://cdn.3dassets.dev/assets/36343/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "seated leaning back",
  },
  {
    file: "waving.glb",
    url: "https://cdn.3dassets.dev/assets/36347/v1/model.glb",
    page: "https://3dassets.dev/assets/low-poly-character-figures-town-plaza-cr-4d577d05-starter-scene",
    pose: "waving",
  },
];

function readGlbJson(buffer, name) {
  if (buffer.byteLength < 32) throw new Error(`${name}: file is unexpectedly small`);
  if (buffer.toString("ascii", 0, 4) !== "glTF") throw new Error(`${name}: invalid GLB magic`);
  if (buffer.readUInt32LE(4) !== 2) throw new Error(`${name}: expected glTF binary version 2`);
  if (buffer.readUInt32LE(8) !== buffer.byteLength) throw new Error(`${name}: GLB header length mismatch`);

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLength;
    if (chunkEnd > buffer.byteLength) throw new Error(`${name}: GLB chunk exceeds file length`);
    if (chunkType === 0x4e4f534a) {
      const source = buffer.toString("utf8", chunkStart, chunkEnd).replace(/\0+$/g, "").trim();
      return JSON.parse(source);
    }
    offset = chunkEnd;
  }
  throw new Error(`${name}: GLB JSON chunk is missing`);
}

function validateGlb(buffer, name) {
  const json = readGlbJson(buffer, name);
  if (!Array.isArray(json.meshes) || json.meshes.length === 0) throw new Error(`${name}: no mesh found`);
}

async function ensureBasisTranscoder() {
  await fs.mkdir(BASIS_DEST, { recursive: true });
  for (const file of ["basis_transcoder.js", "basis_transcoder.wasm"]) {
    const source = path.join(BASIS_SOURCE, file);
    const target = path.join(BASIS_DEST, file);
    try {
      await fs.access(target);
    } catch {
      await fs.copyFile(source, target);
    }
  }
}

async function ensureAsset(asset, allowDownload = true) {
  const target = path.join(SPECTATOR_DIR, asset.file);
  try {
    const existing = await fs.readFile(target);
    validateGlb(existing, asset.file);
    return { ...asset, bytes: existing.byteLength, sha256: crypto.createHash("sha256").update(existing).digest("hex"), action: "cached" };
  } catch (error) {
    if (error?.code !== "ENOENT") {
      await fs.rm(target, { force: true });
    }
  }

  if (!allowDownload) {
    throw new Error(`${asset.file}: optional spectator model is absent from the checkout; production builds skip third-party CDN downloads`);
  }

  let downloaded = null;
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) {
        throw new Error(`${asset.file}: download returned HTTP ${response.status}`);
      }
      const candidate = Buffer.from(await response.arrayBuffer());
      validateGlb(candidate, asset.file);
      downloaded = candidate;
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 3) break;
      const delayMs = attempt * 1500;
      console.warn(
        `[boxing-assets] retry ${attempt}/3 for ${asset.file} after ${error instanceof Error ? error.message : String(error)}; waiting ${delayMs}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  if (!downloaded) {
    throw lastError instanceof Error
      ? lastError
      : new Error(`${asset.file}: download failed after three attempts`);
  }
  await fs.mkdir(SPECTATOR_DIR, { recursive: true });
  await fs.writeFile(target, downloaded);
  return {
    ...asset,
    bytes: downloaded.byteLength,
    sha256: crypto.createHash("sha256").update(downloaded).digest("hex"),
    action: "downloaded",
  };
}


async function validateBoxingFighter(required) {
  const model = path.join(PUBLIC, "assets/boxing/characters/boxer_male_ara.glb");
  let buffer;
  try {
    buffer = await fs.readFile(model);
  } catch (error) {
    if (error?.code === "ENOENT" && !required) {
      console.warn("[boxing-assets] The combined 104-clip MMA fighter is not present yet; skipping local predev validation.");
      return;
    }
    if (error?.code === "ENOENT") {
      throw new Error("The approved TRC MMA fighter GLB is missing. Run npm run boxing:mixamo-import using the committed source archives.");
    }
    throw error;
  }

  // Parse the GLB's standard JSON chunk directly. Runtime prebuilds run in
  // production installs where devDependencies (including gltf-transform) are
  // intentionally omitted, so this validation must use only Node built-ins.
  const gltf = readGlbJson(buffer, path.basename(model));
  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const skins = Array.isArray(gltf.skins) ? gltf.skins : [];
  const joints = new Set(
    skins.flatMap((skin) => (Array.isArray(skin.joints) ? skin.joints : [])
      .map((nodeIndex) => nodes[nodeIndex]?.name)
      .filter(Boolean)),
  );
  const expectedBones = [
    "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
    "LeftArm", "LeftForeArm", "LeftHand", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot",
  ];
  const missingBones = expectedBones.filter((bone) => !joints.has(bone));
  if (skins.length === 0 || joints.size < 65 || missingBones.length) {
    throw new Error("The approved MMA fighter rig is invalid: " + joints.size + " joints; missing " + (missingBones.join(", ") || "none") + ".");
  }

  const prefix = "trc-boxing-mixamo/";
  const animations = Array.isArray(gltf.animations) ? gltf.animations : [];
  const clips = animations.filter((animation) => typeof animation.name === "string" && animation.name.startsWith(prefix));
  if (clips.length !== 104) {
    throw new Error("Expected exactly 104 Mixamo clips (97 boxing + 7 celebrations), found " + clips.length + ".");
  }
  const ids = clips.map((animation) => animation.name.slice(prefix.length));
  const byId = new Map(clips.map((animation) => [animation.name.slice(prefix.length), animation]));
  if (new Set(ids).size !== 104) throw new Error("The Mixamo animation pack contains duplicate clip IDs.");

  const checks = [
    ["punch", ["long_head_jab", "medium_head_jab", "mid_hook_punch_to_the_head", "long_hook_punch_to_the_head", "hook_to_body", "long_hook_punch_to_body", "uppercut_to_the_body", "4_punch_combo"], ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"]],
    ["guard", ["high_center_block", "high_left_block", "high_right_block", "low_center_block", "low_left_block", "low_right_block"], ["LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"]],
    ["footwork", ["walking_advancing_forward", "walking_backwards", "left_side_step_walk", "long_right_side_step"], ["Hips", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"]],
    ["knockdown/recovery", ["knocked_out_falling_on_back", "knocked_out_falling_on_stomach", "livershot_knockdown", "getting_up_from_back", "getting_up_from_stomach"], ["Hips", "Spine", "Spine1", "LeftUpLeg", "RightUpLeg"]],
    ["celebration", ["celebration_backflip", "celebration_bboy_hip_hop_move", "celebration_house_dancing", "celebration_moonwalk", "celebration_robot_hip_hop_dance", "celebration_silly_dancing", "celebration_tai_chi_dance"], ["Hips", "Spine", "Spine1", "LeftArm", "RightArm", "LeftUpLeg", "RightUpLeg"]],
  ];
  for (const [label, clipIds, expectedTargets] of checks) {
    for (const id of clipIds) {
      const clip = byId.get(id);
      if (!clip) throw new Error("The approved MMA fighter is missing its " + label + " clip " + id + ".");
      const targets = new Set(
        (Array.isArray(clip.channels) ? clip.channels : [])
          .map((channel) => nodes[channel.target?.node]?.name)
          .filter(Boolean),
      );
      if (!expectedTargets.some((bone) => targets.has(bone))) {
        throw new Error("The " + label + " clip " + id + " has no expected skeletal channels.");
      }
    }
  }

  console.log("[boxing-assets] Validated uploaded MMA fighter: " + joints.size + " joints, 104 unique Mixamo clips.");
  console.log("[boxing-assets] Punch, guard, footwork, knockdown/recovery and seven celebration channels verified.");
}

async function main() {
  await fs.mkdir(SPECTATOR_DIR, { recursive: true });
  await ensureBasisTranscoder();

  const results = [];
  const errors = [];
  for (const asset of assets) {
    try {
      const result = await ensureAsset(asset, !REQUIRED || STRICT_SPECTATOR_ASSETS);
      results.push(result);
      console.log(`[boxing-assets] ${result.action}: ${asset.file} (${result.bytes.toLocaleString()} bytes)`);
    } catch (error) {
      errors.push({ file: asset.file, message: error instanceof Error ? error.message : String(error) });
      console.error(`[boxing-assets] failed: ${asset.file}: ${errors.at(-1).message}`);
      if (STRICT_SPECTATOR_ASSETS) break;
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    license: "CC0 1.0 (no attribution required)",
    sourceCollection: "3DAssets.dev Low Poly Character Figures / Town Plaza Crowd",
    assets: results.map(({ file, url, page, pose, bytes, sha256 }) => ({
      file, url, page, pose, bytes, sha256,
    })),
    errors,
  };
  await fs.writeFile(
    path.join(SPECTATOR_DIR, "asset-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );

  if (STRICT_SPECTATOR_ASSETS && (errors.length > 0 || results.length !== assets.length)) {
    throw new Error(`Boxing spectator asset preparation failed: ${errors.map((e) => e.file).join(", ")}`);
  }
  if (errors.length > 0) {
    console.warn("[boxing-assets] Optional alternate spectator poses are unavailable. The primary TRC crowd asset and procedural runtime fallback remain available.");
  }

  await validateBoxingFighter(REQUIRED);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
