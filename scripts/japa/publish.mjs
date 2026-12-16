#!/usr/bin/env node
/**
 * Publish a validated asset into public/japa/runtime and approved catalogue.
 *
 * Usage:
 *   node scripts/japa/publish.mjs --asset japa.furniture_appliance.foo
 *   node scripts/japa/publish.mjs --asset japa.furniture_appliance.foo --reject --reason "licence unclear"
 *   node scripts/japa/publish.mjs --remove japa.furniture_appliance.foo
 */

import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './lib/paths.mjs';
import {
  findAssetAnywhere,
  readJson,
  removeAsset,
  upsertAsset,
  writeJson,
} from './lib/catalogIO.mjs';

function parseArgs(argv) {
  const out = { asset: null, reject: false, reason: null, remove: null, city: 'global' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--asset') out.asset = argv[++i];
    else if (a === '--reject') out.reject = true;
    else if (a === '--reason') out.reason = argv[++i];
    else if (a === '--remove') out.remove = argv[++i];
    else if (a === '--city') out.city = argv[++i];
  }
  return out;
}

function categoryFolder(category) {
  return category;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.remove) {
    removeAsset(PATHS.approvedCatalog, opts.remove);
    removeAsset(PATHS.quarantineCatalog, opts.remove);
    console.log(`Removed catalogue entries for ${opts.remove} (runtime files left intact)`);
    return;
  }

  if (!opts.asset) {
    console.error(
      'Usage: node scripts/japa/publish.mjs --asset <id> [--city global|lagos] | --reject --reason ... | --remove <id>',
    );
    process.exit(1);
  }

  const found = findAssetAnywhere(opts.asset);
  if (!found) {
    console.error(`Asset not found: ${opts.asset}`);
    process.exit(1);
  }

  const record = { ...found.record };

  if (opts.reject) {
    record.approvalStatus = 'rejected';
    if (opts.reason) record.concerns = [...new Set([...(record.concerns || []), opts.reason])];
    removeAsset(PATHS.approvedCatalog, record.id);
    upsertAsset(PATHS.quarantineCatalog, record);
    console.log(`Rejected ${record.id}`);
    return;
  }

  if (record.validationStatus !== 'validated' && record.validationStatus !== 'optimised') {
    console.error(`Cannot publish until validated (status=${record.validationStatus})`);
    process.exit(1);
  }

  const workGlb = record.localRuntimePath
    ? path.join(PATHS.repoRoot, record.localRuntimePath)
    : null;
  if (!workGlb || !fs.existsSync(workGlb)) {
    console.error('Validated runtime GLB missing — run validate first');
    process.exit(1);
  }

  const citySeg = opts.city === 'global' ? 'global' : path.join('cities', opts.city);
  const destDir = path.join(PATHS.runtime, citySeg, categoryFolder(record.category));
  fs.mkdirSync(destDir, { recursive: true });
  const destName = `${record.id.split('.').slice(2).join('_') || 'asset'}.glb`;
  const destAbs = path.join(destDir, destName);
  fs.copyFileSync(workGlb, destAbs);

  const relRuntime = path.relative(PATHS.repoRoot, destAbs).replace(/\\/g, '/');
  const publicUrl = `/${relRuntime.replace(/^public\//, '')}`;

  record.localRuntimePath = relRuntime;
  record.publicRuntimeUrl = publicUrl;
  record.approvalStatus = 'approved';
  record.fileFormat = 'glb';
  record.fileSizeBytes = fs.statSync(destAbs).size;
  if (opts.city !== 'global') {
    record.cityTags = [...new Set([...(record.cityTags || []).filter((t) => t !== 'global'), opts.city])];
  } else if (!record.cityTags?.length) {
    record.cityTags = ['global'];
  }

  removeAsset(PATHS.quarantineCatalog, record.id);
  upsertAsset(PATHS.approvedCatalog, record);

  // Free disk: drop staging originals + work GLB after runtime copy exists
  try {
    if (record.localSourcePath) {
      const srcAbs = path.join(PATHS.repoRoot, record.localSourcePath);
      const stagingAssetDir = path.dirname(srcAbs);
      if (stagingAssetDir.includes(`${path.sep}staging${path.sep}`)) {
        fs.rmSync(stagingAssetDir, { recursive: true, force: true });
      }
    }
    const workDir = path.join(PATHS.staging, '_work', record.id.replace(/\./g, '_'));
    fs.rmSync(workDir, { recursive: true, force: true });
  } catch (err) {
    console.warn('staging cleanup warning:', err.message);
  }

  writeJson(path.join(PATHS.reports, `publish-${record.id.replace(/\./g, '_')}.json`), {
    at: new Date().toISOString(),
    assetId: record.id,
    publicRuntimeUrl: publicUrl,
    localRuntimePath: relRuntime,
  });

  console.log(`Published ${record.id} → ${publicUrl}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
