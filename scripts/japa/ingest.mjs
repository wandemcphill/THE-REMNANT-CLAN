#!/usr/bin/env node
/**
 * JAPA ingest: discover → download → checksum → stage → catalogue (awaiting_review / quarantine until validated).
 *
 * Usage:
 *   node scripts/japa/ingest.mjs --source polyhaven --id ceramic_vase_01
 *   node scripts/japa/ingest.mjs --source polyhaven --id ceramic_vase_01 --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS, USER_AGENT } from './lib/paths.mjs';
import {
  baseRecord,
  findAssetAnywhere,
  sha256File,
  upsertAsset,
  writeJson,
} from './lib/catalogIO.mjs';
import {
  authorsLabel,
  getAssetInfo,
  getFiles,
  mapPolyHavenCategory,
  pickGltfDownload,
} from './sources/polyhaven.mjs';
import {
  QUATERNIUS_PILOT,
  downloadQuaterniusGlb,
  quaterniusDownloadUrl,
} from './sources/quaternius-hf.mjs';
import {
  findMintSpec,
  downloadMintGlb,
  mintDownloadUrl,
} from './sources/mint.mjs';

function parseArgs(argv) {
  const out = { source: null, id: null, dryRun: false, japaId: null, category: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--source') out.source = argv[++i];
    else if (a === '--id') out.id = argv[++i];
    else if (a === '--japa-id') out.japaId = argv[++i];
    else if (a === '--category') out.category = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
  }
  return out;
}

function slugToJapaId(category, slug) {
  const safe = slug.replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase();
  return `japa.${category}.${safe}`;
}

async function downloadToFile(url, destPath, expectedMd5) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (expectedMd5) {
    const md5 = crypto.createHash('md5').update(buf).digest('hex');
    if (md5 !== expectedMd5) {
      throw new Error(`MD5 mismatch for ${url}: expected ${expectedMd5}, got ${md5}`);
    }
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function ingestPolyHaven(slug, opts) {
  const info = await getAssetInfo(slug);
  const files = await getFiles(slug);
  const download = pickGltfDownload(files);
  const category = opts.category || mapPolyHavenCategory(info);
  const japaId = opts.japaId || slugToJapaId(category, slug);

  const existing = findAssetAnywhere(japaId);
  if (existing?.record?.approvalStatus === 'approved' && existing.record.publicRuntimeUrl) {
    const runtimeAbs = existing.record.localRuntimePath
      ? path.join(PATHS.repoRoot, existing.record.localRuntimePath)
      : null;
    if (runtimeAbs && fs.existsSync(runtimeAbs)) {
      console.log(`Idempotent skip: ${japaId} already approved with runtime file`);
      return { japaId, skipped: true, record: existing.record };
    }
  }
  if (existing?.record?.checksumSha256 && existing.record.localSourcePath) {
    const srcPath = path.join(PATHS.repoRoot, existing.record.localSourcePath);
    if (fs.existsSync(srcPath)) {
      const checksum = sha256File(srcPath);
      if (checksum === existing.record.checksumSha256) {
        console.log(`Idempotent skip: ${japaId} already staged with matching checksum`);
        return { japaId, skipped: true, record: existing.record };
      }
    }
  }

  const stagingDir = path.join(PATHS.staging, 'polyhaven', slug, download.resolution);
  const archiveName = path.basename(new URL(download.url).pathname) || `${slug}.gltf`;
  const stagingFile = path.join(stagingDir, archiveName);

  console.log(`Ingest ${slug} → ${japaId}`);
  console.log(`  resolution=${download.resolution} url=${download.url}`);

  if (opts.dryRun) {
    console.log('  dry-run: not downloading');
    return { japaId, dryRun: true };
  }

  await downloadToFile(download.url, stagingFile, download.md5);

  // Companion .bin / textures referenced by the glTF
  for (const [relName, meta] of Object.entries(download.includes || {})) {
    if (!meta?.url) continue;
    const includePath = path.join(stagingDir, relName);
    await downloadToFile(meta.url, includePath, meta.md5);
  }

  const checksum = sha256File(stagingFile);
  const size = fs.statSync(stagingFile).size;
  const relSource = path.relative(PATHS.repoRoot, stagingFile).replace(/\\/g, '/');

  const record = baseRecord({
    id: japaId,
    name: info.name || slug,
    category,
    publisher: 'Poly Haven',
    originalCreator: authorsLabel(info),
    sourcePageUrl: `https://polyhaven.com/a/${slug}`,
    downloadSourceUrl: download.url,
    licence: {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/polyhaven-cc0.txt',
      evidenceUrl: 'https://polyhaven.com/license',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes: 'API usage credit to Poly Haven required when calling live API from a product UI.',
    },
    localSourcePath: relSource,
    checksumSha256: checksum,
    fileFormat: path.extname(stagingFile).replace('.', '') || 'gltf',
    fileSizeBytes: size,
    cityTags: ['global'],
    environmentTags: info.categories || [],
    validationStatus: 'pending',
    optimisationStatus: 'pending',
    approvalStatus: 'awaiting_review',
    concerns: [],
    flags: {
      drivable: category === 'automobile',
      hasInterior: category === 'interior' || category === 'architecture',
      animated: false,
    },
  });

  // New downloads start in quarantine until validate+publish approves them.
  upsertAsset(PATHS.quarantineCatalog, record);

  // Ensure not duplicated in approved under same id with stale data
  const approved = JSON.parse(fs.readFileSync(PATHS.approvedCatalog, 'utf8'));
  if (approved.assets.some((a) => a.id === japaId && a.approvalStatus !== 'approved')) {
    approved.assets = approved.assets.filter((a) => a.id !== japaId);
    writeJson(PATHS.approvedCatalog, approved);
  }

  const report = {
    at: new Date().toISOString(),
    action: 'ingest',
    source: 'polyhaven',
    slug,
    japaId,
    stagingFile: relSource,
    checksumSha256: checksum,
    bytes: size,
  };
  writeJson(path.join(PATHS.reports, `ingest-${japaId.replace(/\./g, '_')}.json`), report);
  console.log(`  staged ${relSource} sha256=${checksum}`);
  return { japaId, record, skipped: false };
}

async function ingestQuaternius(id, opts) {
  const spec =
    QUATERNIUS_PILOT.find((p) => p.japaId === id || p.fileKey === id || p.fileKey.endsWith(`/${id}`)) ||
    QUATERNIUS_PILOT.find((p) => p.japaId.endsWith(id) || p.name.toLowerCase().includes(String(id).toLowerCase()));
  if (!spec) {
    throw new Error(
      `Unknown Quaternius pilot id: ${id}. Known: ${QUATERNIUS_PILOT.map((p) => p.japaId).join(', ')}`,
    );
  }

  const japaId = opts.japaId || spec.japaId;
  const existing = findAssetAnywhere(japaId);
  if (existing?.record?.approvalStatus === 'approved' && existing.record.localRuntimePath) {
    const runtimeAbs = path.join(PATHS.repoRoot, existing.record.localRuntimePath);
    if (fs.existsSync(runtimeAbs)) {
      console.log(`Idempotent skip: ${japaId} already approved`);
      return { japaId, skipped: true, record: existing.record };
    }
  }
  if (existing?.record?.checksumSha256 && existing.record.localSourcePath) {
    const srcPath = path.join(PATHS.repoRoot, existing.record.localSourcePath);
    if (fs.existsSync(srcPath) && sha256File(srcPath) === existing.record.checksumSha256) {
      console.log(`Idempotent skip: ${japaId}`);
      return { japaId, skipped: true, record: existing.record };
    }
  }

  const stagingFile = path.join(PATHS.staging, 'quaternius', spec.pack, path.basename(spec.fileKey));
  console.log(`Ingest Quaternius ${spec.name} → ${japaId}`);
  if (opts.dryRun) {
    console.log(`  dry-run: ${quaterniusDownloadUrl(spec.fileKey)}`);
    return { japaId, dryRun: true };
  }

  const { url, bytes } = await downloadQuaterniusGlb(spec.fileKey, stagingFile);
  const checksum = sha256File(stagingFile);
  const relSource = path.relative(PATHS.repoRoot, stagingFile).replace(/\\/g, '/');

  const record = baseRecord({
    id: japaId,
    name: spec.name,
    category: opts.category || spec.category,
    publisher: 'Quaternius (via codepawl/quaternius-glb HF mirror)',
    originalCreator: 'Quaternius',
    sourcePageUrl: spec.packPage,
    downloadSourceUrl: url,
    licence: {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/quaternius-cc0.txt',
      evidenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes: 'Original Quaternius CC0 pack; HF mirror used for permitted GLB redistribution.',
    },
    localSourcePath: relSource,
    checksumSha256: checksum,
    fileFormat: 'glb',
    fileSizeBytes: bytes,
    cityTags: ['global'],
    environmentTags: [spec.pack],
    validationStatus: 'pending',
    optimisationStatus: 'pending',
    approvalStatus: 'awaiting_review',
    concerns: [],
    flags: spec.flags,
  });

  upsertAsset(PATHS.quarantineCatalog, record);
  writeJson(path.join(PATHS.reports, `ingest-${japaId.replace(/\./g, '_')}.json`), {
    at: new Date().toISOString(),
    action: 'ingest',
    source: 'quaternius',
    japaId,
    stagingFile: relSource,
    checksumSha256: checksum,
    bytes,
  });
  console.log(`  staged ${relSource} sha256=${checksum}`);
  return { japaId, record, skipped: false };
}

async function ingestMint(id, opts) {
  const spec = findMintSpec(id);
  if (!spec) {
    throw new Error(`Unknown Mint industrial id: ${id}. See scripts/japa/sources/mint.mjs MINT_INDUSTRIAL.`);
  }

  const japaId = opts.japaId || spec.japaId;
  const existing = findAssetAnywhere(japaId);
  if (existing?.record?.approvalStatus === 'approved' && existing.record.localRuntimePath) {
    const runtimeAbs = path.join(PATHS.repoRoot, existing.record.localRuntimePath);
    if (fs.existsSync(runtimeAbs)) {
      console.log(`Idempotent skip: ${japaId} already approved`);
      return { japaId, skipped: true, record: existing.record };
    }
  }
  if (existing?.record?.checksumSha256 && existing.record.localSourcePath) {
    const srcPath = path.join(PATHS.repoRoot, existing.record.localSourcePath);
    if (fs.existsSync(srcPath) && sha256File(srcPath) === existing.record.checksumSha256) {
      console.log(`Idempotent skip: ${japaId}`);
      return { japaId, skipped: true, record: existing.record };
    }
  }

  const stagingFile = path.join(PATHS.staging, 'mint', `${spec.slug}.glb`);
  console.log(`Ingest Mint ${spec.name} → ${japaId}`);
  if (opts.dryRun) {
    console.log(`  dry-run: ${mintDownloadUrl(spec.slug)}`);
    return { japaId, dryRun: true };
  }

  const { url, requestUrl, bytes } = await downloadMintGlb(spec.slug, stagingFile);
  const checksum = sha256File(stagingFile);
  const relSource = path.relative(PATHS.repoRoot, stagingFile).replace(/\\/g, '/');

  const record = baseRecord({
    id: japaId,
    name: spec.name,
    category: opts.category || spec.category,
    publisher: 'Mint',
    originalCreator: 'Mint free 3D models',
    sourcePageUrl: `https://mint.gg/free-3d-models/${spec.slug}`,
    downloadSourceUrl: requestUrl,
    licence: {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/mint-cc0.txt',
      evidenceUrl: 'https://mint.gg/free-3d-models/',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes: `Downloaded via permitted redirect ${requestUrl} → ${url}`,
    },
    localSourcePath: relSource,
    checksumSha256: checksum,
    fileFormat: 'glb',
    fileSizeBytes: bytes,
    cityTags: ['global'],
    environmentTags: ['mint', 'industrial', 'warehouse-factory-plant'],
    validationStatus: 'pending',
    optimisationStatus: 'pending',
    approvalStatus: 'awaiting_review',
    concerns: [],
    flags: spec.flags,
  });

  upsertAsset(PATHS.quarantineCatalog, record);
  writeJson(path.join(PATHS.reports, `ingest-${japaId.replace(/\./g, '_')}.json`), {
    at: new Date().toISOString(),
    action: 'ingest',
    source: 'mint',
    slug: spec.slug,
    japaId,
    stagingFile: relSource,
    checksumSha256: checksum,
    bytes,
    cdnUrl: url,
  });
  console.log(`  staged ${relSource} sha256=${checksum}`);
  return { japaId, record, skipped: false };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.source || !opts.id) {
    console.error(
      'Usage: node scripts/japa/ingest.mjs --source polyhaven|quaternius|mint --id <slug> [--japa-id ...] [--category ...] [--dry-run]',
    );
    process.exit(1);
  }
  fs.mkdirSync(PATHS.staging, { recursive: true });
  fs.mkdirSync(PATHS.reports, { recursive: true });

  let result;
  if (opts.source === 'polyhaven') {
    result = await ingestPolyHaven(opts.id, opts);
  } else if (opts.source === 'quaternius') {
    result = await ingestQuaternius(opts.id, opts);
  } else if (opts.source === 'mint') {
    result = await ingestMint(opts.id, opts);
  } else {
    console.error(`Unsupported source: ${opts.source}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, ...result, record: undefined }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
