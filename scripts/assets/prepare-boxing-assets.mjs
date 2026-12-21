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

function validateGlb(buffer, name) {
  if (buffer.byteLength < 32) throw new Error(`${name}: file is unexpectedly small`);
  if (buffer.toString("ascii", 0, 4) !== "glTF") throw new Error(`${name}: invalid GLB magic`);
  if (buffer.readUInt32LE(4) !== 2) throw new Error(`${name}: expected glTF binary version 2`);
  if (buffer.readUInt32LE(8) !== buffer.byteLength) throw new Error(`${name}: GLB header length mismatch`);
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(buffer.toString("utf8", 20, 20 + jsonLength).replace(/\\0+$/g, "").trim());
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

async function ensureAsset(asset) {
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

  const response = await fetch(asset.url, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`${asset.file}: download returned HTTP ${response.status}`);
  const downloaded = Buffer.from(await response.arrayBuffer());
  validateGlb(downloaded, asset.file);
  await fs.mkdir(SPECTATOR_DIR, { recursive: true });
  await fs.writeFile(target, downloaded);
  return {
    ...asset,
    bytes: downloaded.byteLength,
    sha256: crypto.createHash("sha256").update(downloaded).digest("hex"),
    action: "downloaded",
  };
}

async function main() {
  await fs.mkdir(SPECTATOR_DIR, { recursive: true });
  await ensureBasisTranscoder();

  const results = [];
  const errors = [];
  for (const asset of assets) {
    try {
      const result = await ensureAsset(asset);
      results.push(result);
      console.log(`[boxing-assets] ${result.action}: ${asset.file} (${result.bytes.toLocaleString()} bytes)`);
    } catch (error) {
      errors.push({ file: asset.file, message: error instanceof Error ? error.message : String(error) });
      console.error(`[boxing-assets] failed: ${asset.file}: ${errors.at(-1).message}`);
      if (REQUIRED) break;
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

  if (REQUIRED && (errors.length > 0 || results.length !== assets.length)) {
    throw new Error(`Boxing spectator asset preparation failed: ${errors.map((e) => e.file).join(", ")}`);
  }
  if (errors.length > 0) {
    console.warn("[boxing-assets] dev mode will not be able to render the full spectator crowd until the missing assets are fetched.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
