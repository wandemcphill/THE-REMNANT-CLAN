#!/usr/bin/env node
/**
 * Generate the production male boxing base model from the checked-in Ara recipe.
 *
 * The source GLB is intentionally generated during predev/prebuild rather than
 * committed as a 15 MB binary. The npm dependency supplies the Ara CLI; its
 * first run downloads and caches the character data required for deterministic
 * local generation.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const paramsPath = path.join(
  root,
  "src/games/trc-boxing/characters/ara-mma-fighter.params.json",
);
const outputPath = path.join(
  root,
  "public/assets/boxing/characters/boxer_male_ara.glb",
);
const force = process.env.TRC_REBUILD_BOXING_FIGHTER === "1";

if (!fs.existsSync(paramsPath)) {
  throw new Error(`Ara boxer recipe is missing: ${paramsPath}`);
}

if (!force && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 1_000_000) {
  console.log("[boxing-assets] Ara male boxer already exists; skipping regeneration.");
  process.exit(0);
}

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "trc-ara-boxer-"));
try {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec", "--",
    "ara3d", "export",
    "--params", paramsPath,
    "--formats", "glb",
    "--no-animations",
    "--detail", "high",
    "--out", tempDir,
  ];

  console.log("[boxing-assets] Generating the Ara MMA fighter from the checked-in recipe...");
  const result = spawnSync(npm, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Ara character generation failed with exit code ${result.status ?? "unknown"}`);
  }

  const glbFiles = [];
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) walk(full);
      else if (item.isFile() && item.name.toLowerCase().endsWith(".glb")) glbFiles.push(full);
    }
  };
  walk(tempDir);

  if (glbFiles.length !== 1) {
    throw new Error(`Expected exactly one generated GLB, found ${glbFiles.length}`);
  }

  const generated = glbFiles[0];
  const bytes = fs.statSync(generated).size;
  if (bytes < 1_000_000) {
    throw new Error(`Generated Ara boxer GLB is unexpectedly small (${bytes} bytes)`);
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const stagedPath = `${outputPath}.tmp`;
  fs.copyFileSync(generated, stagedPath);
  fs.renameSync(stagedPath, outputPath);

  // Validate the generated binary before Next.js can publish its URL.
  const { NodeIO } = await import("@gltf-transform/core");
  const document = await new NodeIO().read(outputPath);
  const gltfRoot = document.getRoot();
  const skins = gltfRoot.listSkins();
  const jointNames = new Set(skins.flatMap((skin) => skin.listJoints().map((joint) => joint.getName())));
  const requiredBones = [
    "Hips", "Spine", "Spine1", "Spine2", "Head",
    "LeftArm", "LeftForeArm", "LeftHand",
    "RightArm", "RightForeArm", "RightHand",
  ];
  const missingBones = requiredBones.filter((name) => !jointNames.has(name));
  if (skins.length === 0 || jointNames.size < 65 || missingBones.length > 0) {
    throw new Error(
      `Generated Ara boxer has an invalid rig: skins=${skins.length}, joints=${jointNames.size}, missing=${missingBones.join(", ")}`,
    );
  }

  let triangles = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const mesh of gltfRoot.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute("POSITION");
      if (position) {
        minY = Math.min(minY, position.getMin([0, 0, 0])[1]);
        maxY = Math.max(maxY, position.getMax([0, 0, 0])[1]);
      }
      const indices = primitive.getIndices();
      if (indices) triangles += Math.floor(indices.getCount() / 3);
      else if (position) triangles += Math.floor(position.getCount() / 3);
    }
  }
  const height = maxY - minY;
  if (triangles < 50_000 || height < 2.0 || height > 2.4) {
    throw new Error(
      `Generated Ara boxer failed mesh checks: triangles=${triangles}, height=${height.toFixed(3)}m`,
    );
  }

  console.log(
    `[boxing-assets] Validated ${jointNames.size}-bone rig, ${triangles.toLocaleString()} triangles, ${height.toFixed(2)}m source height.`,
  );
  console.log(
    `[boxing-assets] Wrote ${path.relative(root, outputPath)} (${(bytes / 1024 / 1024).toFixed(1)} MB).`,
  );
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
