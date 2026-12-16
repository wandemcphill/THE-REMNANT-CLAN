#!/usr/bin/env node
/**
 * Validate a staged JAPA asset: open glTF/GLB, measure triangles/materials, optional optimize.
 *
 * Usage:
 *   node scripts/japa/validate.mjs --asset japa.furniture_appliance.foo
 *   node scripts/japa/validate.mjs --asset japa.furniture_appliance.foo --optimize
 */

import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './lib/paths.mjs';
import { findAssetAnywhere, sha256File, upsertAsset, writeJson } from './lib/catalogIO.mjs';

function parseArgs(argv) {
  const out = { asset: null, optimize: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--asset') out.asset = argv[++i];
    else if (a === '--optimize') out.optimize = true;
  }
  return out;
}

async function createIO() {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  return io;
}

async function loadDocument(filePath) {
  const io = await createIO();
  return io.read(filePath);
}

function measureDocument(document) {
  let triangles = 0;
  const materialNames = new Set();
  let textureCount = 0;
  let maxRes = 0;
  let hasSkin = false;
  const animNames = [];

  for (const mesh of document.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      if (indices) {
        triangles += Math.floor(indices.getCount() / 3);
      } else {
        const pos = prim.getAttribute('POSITION');
        if (pos) triangles += Math.floor(pos.getCount() / 3);
      }
      const mat = prim.getMaterial();
      if (mat) materialNames.add(mat.getName() || 'unnamed');
    }
  }

  for (const tex of document.getRoot().listTextures()) {
    textureCount += 1;
    const size = tex.getSize();
    if (size) maxRes = Math.max(maxRes, size[0] || 0, size[1] || 0);
  }

  for (const skin of document.getRoot().listSkins()) {
    if (skin) hasSkin = true;
  }
  for (const anim of document.getRoot().listAnimations()) {
    animNames.push(anim.getName() || 'animation');
  }

  return {
    triangles,
    materials: [...materialNames],
    textures: { count: textureCount, maxResolutionPx: maxRes || null },
    rig: {
      hasSkeleton: hasSkin,
      hasAnimations: animNames.length > 0,
      animationNames: animNames,
      notes: null,
    },
    dimensions: {
      widthM: null,
      heightM: null,
      depthM: null,
      units: 'meters',
    },
  };
}

async function ensureGlb(sourcePath, workDir) {
  const ext = path.extname(sourcePath).toLowerCase();
  if (ext === '.glb') return sourcePath;
  if (ext === '.zip') {
    // Extract zip and find .gltf/.glb
    const { execFileSync } = await import('node:child_process');
    const extractDir = path.join(workDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });
    // Use PowerShell Expand-Archive on Windows; unzip elsewhere
    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `Expand-Archive -LiteralPath '${sourcePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        { stdio: 'inherit' },
      );
    } else {
      execFileSync('unzip', ['-o', sourcePath, '-d', extractDir], { stdio: 'inherit' });
    }
    const found = walkFind(extractDir, (f) => f.endsWith('.glb') || f.endsWith('.gltf'));
    if (!found) throw new Error(`No glTF/GLB inside zip: ${sourcePath}`);
    return found;
  }
  if (ext === '.gltf') return sourcePath;
  throw new Error(`Unsupported source format: ${ext}`);
}

function walkFind(dir, pred) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const hit = walkFind(p, pred);
      if (hit) return hit;
    } else if (pred(p.toLowerCase())) {
      return p;
    }
  }
  return null;
}

async function optimizeToGlb(inputPath, outputPath) {
  const { dedup, prune } = await import('@gltf-transform/functions');
  const io = await createIO();
  const document = await io.read(inputPath);
  await document.transform(dedup(), prune());
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, document);
  return outputPath;
}

async function writeGlb(inputPath, outputPath) {
  const io = await createIO();
  const document = await io.read(inputPath);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, document);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.asset) {
    console.error('Usage: node scripts/japa/validate.mjs --asset <japa.id> [--optimize]');
    process.exit(1);
  }

  const found = findAssetAnywhere(opts.asset);
  if (!found) {
    console.error(`Asset not in catalogues: ${opts.asset}`);
    process.exit(1);
  }

  const record = { ...found.record };
  if (!record.localSourcePath) {
    console.error('No localSourcePath on record');
    process.exit(1);
  }

  const sourceAbs = path.join(PATHS.repoRoot, record.localSourcePath);
  if (!fs.existsSync(sourceAbs)) {
    record.validationStatus = 'failed';
    record.concerns = [...(record.concerns || []), 'source_file_missing'];
    upsertAsset(found.file, record);
    console.error(`Source missing: ${sourceAbs}`);
    process.exit(1);
  }

  const workDir = path.join(PATHS.staging, '_work', record.id.replace(/\./g, '_'));
  fs.mkdirSync(workDir, { recursive: true });

  let openedPath;
  try {
    openedPath = await ensureGlb(sourceAbs, workDir);
    const document = await loadDocument(openedPath);
    const metrics = measureDocument(document);
    record.triangleCount = metrics.triangles;
    record.materials = metrics.materials;
    record.textures = metrics.textures;
    record.rig = metrics.rig;
    record.dimensions = metrics.dimensions;
    record.flags = {
      ...record.flags,
      animated: metrics.rig.hasAnimations,
    };
    record.validationStatus = 'validated';
    record.concerns = (record.concerns || []).filter((c) => c !== 'source_file_missing');

    const outGlb = path.join(workDir, 'runtime.glb');
    if (opts.optimize) {
      await optimizeToGlb(openedPath, outGlb);
      record.optimisationStatus = 'optimised';
    } else {
      await writeGlb(openedPath, outGlb);
      record.optimisationStatus = 'skipped';
    }

    record.localRuntimePath = path.relative(PATHS.repoRoot, outGlb).replace(/\\/g, '/');
    record.fileFormat = 'glb';
    record.fileSizeBytes = fs.statSync(outGlb).size;
    record.checksumSha256 = sha256File(sourceAbs);

    upsertAsset(found.file, record);
    writeJson(path.join(PATHS.reports, `validate-${record.id.replace(/\./g, '_')}.json`), {
      at: new Date().toISOString(),
      assetId: record.id,
      triangles: record.triangleCount,
      materials: record.materials,
      textures: record.textures,
      workGlb: record.localRuntimePath,
      optimisationStatus: record.optimisationStatus,
    });
    console.log(`Validated ${record.id}: tris=${record.triangleCount} work=${record.localRuntimePath}`);
  } catch (err) {
    record.validationStatus = 'failed';
    record.concerns = [...new Set([...(record.concerns || []), `validate_error:${err.message}`])];
    upsertAsset(found.file, record);
    console.error(err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
