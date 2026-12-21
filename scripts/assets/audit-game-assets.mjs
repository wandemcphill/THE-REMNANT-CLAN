#!/usr/bin/env node
/**
 * TRC Continuous Game Asset & Character Consistency Auditor (`npm run assets:audit`).
 *
 * Reads the canonical TypeScript registry (`src/lib/assets/gameAssetRegistry.ts`),
 * validates every registered asset on disk and in Git, parses binary GLB & FBX
 * assets (meshes, triangles, skins/bones, animation clips, FBX version), checks
 * Godot web export SHA-256 manifests, and writes a structured audit report to
 * `docs/engineering/reports/latest-asset-audit.json`.
 *
 * Intentionally procedural games (`requiresExternal3DModels: false`) are audited
 * accurately without false-positive GLB requirements.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import ts from 'typescript';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = process.cwd();
const REPORT_DIR = path.join(ROOT, 'docs', 'engineering', 'reports');
const REPORT_PATH = path.join(REPORT_DIR, 'latest-asset-audit.json');

function loadCanonicalRegistry() {
  const regPath = path.join(ROOT, 'src', 'lib', 'assets', 'gameAssetRegistry.ts');
  const source = fs.readFileSync(regPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  const fn = new vm.Script(transpiled.outputText, { filename: regPath });
  const ctx = vm.createContext({ exports: mod.exports, module: mod });
  fn.runInContext(ctx);
  return mod.exports;
}

function isGitIgnored(relPath) {
  try {
    execFileSync('git', ['check-ignore', '-q', relPath], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch (err) {
    // exit code 1 means NOT ignored; exit code 128 means not a git repo (treat as false in non-git build)
    return false;
  }
}

async function inspectGlb(io, absPath, asset) {
  const doc = await io.read(absPath);
  const root = doc.getRoot();
  const meshes = root.listMeshes();
  const materials = root.listMaterials();
  const textures = root.listTextures();
  const skins = root.listSkins();
  const animations = root.listAnimations();

  let triangles = 0;
  let vertices = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (const mesh of meshes) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (pos) {
        vertices += pos.getCount();
        const mn = pos.getMin([0, 0, 0]);
        const mx = pos.getMax([0, 0, 0]);
        if (mn[0] < minX) minX = mn[0];
        if (mn[1] < minY) minY = mn[1];
        if (mn[2] < minZ) minZ = mn[2];
        if (mx[0] > maxX) maxX = mx[0];
        if (mx[1] > maxY) maxY = mx[1];
        if (mx[2] > maxZ) maxZ = mx[2];
      }
      const indices = prim.getIndices();
      if (indices) {
        triangles += Math.floor(indices.getCount() / 3);
      } else if (pos) {
        triangles += Math.floor(pos.getCount() / 3);
      }
    }
  }

  const jointCount = skins.reduce((max, s) => Math.max(max, s.listJoints().length), 0);
  const clipNames = animations.map((a) => a.getName());
  const errors = [];

  if (meshes.length === 0 || triangles === 0) {
    errors.push(`Degenerate GLB: meshes=${meshes.length}, triangles=${triangles}`);
  }
  if (asset.rigSpec?.skinnedMeshRequired && skins.length === 0) {
    errors.push('Missing required skin/armature in rigged character GLB');
  }
  if (asset.rigSpec?.minBones && jointCount < asset.rigSpec.minBones) {
    errors.push(`Bone count ${jointCount} < required minimum ${asset.rigSpec.minBones}`);
  }
  if (asset.expectedAnimationClips && asset.expectedAnimationClips.length > 0) {
    const missingClips = asset.expectedAnimationClips.filter((c) => !clipNames.includes(c));
    if (missingClips.length > 0) {
      errors.push(`Missing expected animation clips: ${missingClips.join(', ')}`);
    }
  }

  const bounds = Number.isFinite(minX)
    ? { x: +(maxX - minX).toFixed(3), y: +(maxY - minY).toFixed(3), z: +(maxZ - minZ).toFixed(3) }
    : null;

  return {
    ok: errors.length === 0,
    errors,
    metrics: {
      meshes: meshes.length,
      vertices,
      triangles,
      materials: materials.length,
      textures: textures.length,
      skins: skins.length,
      joints: jointCount,
      clips: clipNames,
      bounds,
    },
  };
}

function inspectFbx(absPath, asset) {
  const buf = fs.readFileSync(absPath);
  const errors = [];
  const header = buf.subarray(0, 21).toString('ascii');
  if (!header.startsWith('Kaydara FBX Binary')) {
    errors.push(`Invalid FBX binary header: "${header}"`);
    return { ok: false, errors, metrics: { bytes: buf.length } };
  }
  const version = buf.readUInt32LE(23);
  if (version < 7100) {
    errors.push(`Unsupported legacy FBX FileVersion ${version} (Three.js FBXLoader requires >= 7100)`);
  }
  const latin = buf.toString('latin1');
  const hasMixamorig = latin.includes('mixamorig');
  const hasAnimStack = latin.includes('AnimStack') || latin.includes('AnimationStack');
  const hasGeometry = latin.includes('Geometry') && latin.includes('Vertices');

  if (asset.rigSpec?.skeletonPrefix === 'mixamorig' && !hasMixamorig) {
    errors.push('Expected mixamorig skeleton tokens not found in FBX');
  }
  if (asset.rigSpec?.skinnedMeshRequired && !hasGeometry) {
    errors.push('Expected skinned mesh geometry not found in FBX');
  }
  if (asset.category === 'animation_fbx' && !hasAnimStack) {
    errors.push('Expected AnimStack animation track not found in FBX');
  }

  return {
    ok: errors.length === 0,
    errors,
    metrics: {
      bytes: buf.length,
      fbxVersion: version,
      hasMixamorig,
      hasAnimStack,
      hasGeometry,
    },
  };
}

function inspectBinaryFile(absPath, format) {
  const buf = fs.readFileSync(absPath);
  const errors = [];
  if (buf.length === 0) errors.push('Empty 0-byte file');
  if (format === 'webp' && buf.subarray(0, 4).toString('ascii') !== 'RIFF') {
    errors.push('Invalid WebP RIFF signature');
  }
  if (format === 'jpg' && !(buf[0] === 0xff && buf[1] === 0xd8)) {
    errors.push('Invalid JPEG SOI signature');
  }
  if (format === 'png' && !(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
    errors.push('Invalid PNG signature');
  }
  if (format === 'pck' && buf.subarray(0, 4).toString('ascii') !== 'GDPC') {
    errors.push('Invalid Godot PCK GDPC signature');
  }
  return { ok: errors.length === 0, errors, metrics: { bytes: buf.length } };
}

function verifyGodotExportManifest(gameDirRel) {
  const manifestAbs = path.join(ROOT, gameDirRel, 'export-manifest.json');
  if (!fs.existsSync(manifestAbs)) {
    return { gameDir: gameDirRel, ok: false, errors: ['Missing export-manifest.json'], checked: 0 };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8'));
  const rawFiles = manifest.files || [];
  const entries = Array.isArray(rawFiles)
    ? rawFiles.map((item) => [item.name, item])
    : Object.entries(rawFiles);
  const errors = [];
  let checked = 0;

  for (const [name, info] of entries) {
    const target = path.join(ROOT, gameDirRel, name);
    if (!fs.existsSync(target)) {
      errors.push(`Missing Godot export file: ${gameDirRel}/${name}`);
      continue;
    }
    checked += 1;
    const raw = fs.readFileSync(target);
    const shaRaw = crypto.createHash('sha256').update(raw).digest('hex');
    if (shaRaw === info.sha256) continue;
    // Allow LF-normalized text match on Windows CRLF checkouts
    const isText = /\.(html|js|css|json|svg)$/i.test(name);
    if (isText) {
      const lf = Buffer.from(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
      const shaLf = crypto.createHash('sha256').update(lf).digest('hex');
      if (shaLf === info.sha256) continue;
    }
    errors.push(`SHA-256 mismatch on ${gameDirRel}/${name} (expected ${info.sha256}, got ${shaRaw})`);
  }

  return { gameDir: gameDirRel, ok: errors.length === 0, errors, checked };
}

async function main() {
  const registry = loadCanonicalRegistry();
  const games = registry.TRC_GAME_INVENTORY || [];
  const assets = registry.TRC_GAME_ASSET_REGISTER || [];
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const results = [];
  const failures = [];
  const pendingDownloads = [];

  for (const asset of assets) {
    if (asset.auditStatus === 'PENDING_DOWNLOAD') {
      pendingDownloads.push({
        id: asset.id,
        displayName: asset.displayName,
        games: asset.games,
        repoPath: asset.repoPath,
        status: 'PENDING_DOWNLOAD',
      });
      continue;
    }

    const absPath = path.join(ROOT, asset.repoPath);
    const exists = fs.existsSync(absPath);
    const ignored = isGitIgnored(asset.repoPath);
    const entryErrors = [];

    if (!exists) {
      entryErrors.push(`File missing on disk: ${asset.repoPath}`);
    }
    if (ignored) {
      entryErrors.push(`File is excluded by .gitignore (will 404 in CI/prod): ${asset.repoPath}`);
    }
    if (asset.licenseStatus !== 'LICENSE_VERIFIED' && asset.licenseStatus !== 'INTERNAL_ORIGINAL') {
      entryErrors.push(`Unverified licenseStatus: ${asset.licenseStatus}`);
    }

    let parseResult = { ok: true, errors: [], metrics: {} };
    if (exists) {
      try {
        if (asset.format === 'glb') {
          parseResult = await inspectGlb(io, absPath, asset);
        } else if (asset.format === 'fbx') {
          parseResult = inspectFbx(absPath, asset);
        } else {
          parseResult = inspectBinaryFile(absPath, asset.format);
        }
      } catch (err) {
        parseResult = { ok: false, errors: [err instanceof Error ? err.message : String(err)], metrics: {} };
      }
      entryErrors.push(...parseResult.errors);
    }

    const passed = entryErrors.length === 0;
    const record = {
      id: asset.id,
      displayName: asset.displayName,
      category: asset.category,
      games: asset.games,
      format: asset.format,
      repoPath: asset.repoPath,
      runtimeUrl: asset.runtimeUrl,
      required: asset.required,
      licenseStatus: asset.licenseStatus,
      exists,
      gitIgnored: ignored,
      passed,
      errors: entryErrors,
      metrics: parseResult.metrics,
    };
    results.push(record);
    if (!passed && asset.required) {
      failures.push(record);
    }
  }

  const godotManifests = [
    verifyGodotExportManifest('public/games/trc-ludo-3d'),
    verifyGodotExportManifest('public/games/lagos-property-tycoon'),
  ];
  for (const gm of godotManifests) {
    if (!gm.ok) {
      failures.push({
        id: `godot_manifest:${gm.gameDir}`,
        repoPath: `${gm.gameDir}/export-manifest.json`,
        errors: gm.errors,
        required: true,
      });
    }
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    gamesRegistered: games.length,
    proceduralGames: games.filter((g) => !g.requiresExternal3DModels).map((g) => g.id),
    assetsChecked: results.length,
    assetsPassed: results.filter((r) => r.passed).length,
    assetsFailed: results.filter((r) => !r.passed).length,
    mandatoryFailures: failures.length,
    pendingDownloadCount: pendingDownloads.length,
    godotManifests,
    pendingDownloads,
    failures,
    results,
  };

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(summary, null, 2) + '\n');

  console.log(`TRC Asset Audit Summary:`);
  console.log(`  Games registered:      ${summary.gamesRegistered} (${summary.proceduralGames.length} procedural/2D exempt from GLB requirement)`);
  console.log(`  Assets validated:      ${summary.assetsPassed}/${summary.assetsChecked}`);
  console.log(`  Pending downloads:     ${summary.pendingDownloadCount} (Lagos Property Tycoon Ara3DGen packs)`);
  console.log(`  Godot export checks:   ${godotManifests.filter((g) => g.ok).length}/${godotManifests.length} passed`);
  console.log(`  Mandatory failures:    ${summary.mandatoryFailures}`);
  console.log(`  Report written:        docs/engineering/reports/latest-asset-audit.json`);

  if (failures.length > 0) {
    console.error('\nMANDATORY ASSET AUDIT FAILURES:');
    for (const f of failures) {
      console.error(`  - ${f.id} (${f.repoPath}): ${f.errors.join(' | ')}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
