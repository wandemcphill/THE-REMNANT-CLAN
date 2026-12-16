#!/usr/bin/env node
/**
 * Register Ara 3D Gen vehicle props exported via `npx ara3d export --vehicle …`.
 * Vehicles are separate GLBs from the character zip (rider-fitted props).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS } from './lib/paths.mjs';
import { upsertAsset, baseRecord } from './lib/catalogIO.mjs';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const vehicles = [
  {
    id: 'japa.automobile.ara_car',
    name: 'Ara Convertible Car',
    slug: 'ara_car',
    vehicle: 'car',
    clip: 'drive_car',
  },
  {
    id: 'japa.automobile.ara_sports_car',
    name: 'Ara Sports Car',
    slug: 'ara_sports_car',
    vehicle: 'sports_car',
    clip: 'drive_sports_car',
  },
  {
    id: 'japa.automobile.ara_suv',
    name: 'Ara SUV / Danfo-class',
    slug: 'ara_suv',
    vehicle: 'suv',
    clip: 'drive_suv',
  },
  {
    id: 'japa.automobile.ara_pickup',
    name: 'Ara Pickup',
    slug: 'ara_pickup',
    vehicle: 'pickup',
    clip: 'drive_pickup',
  },
  {
    id: 'japa.automobile.ara_motorcycle',
    name: 'Ara Motorcycle / Keke-class',
    slug: 'ara_motorcycle',
    vehicle: 'motorcycle',
    clip: 'ride_motorcycle',
  },
  {
    id: 'japa.automobile.ara_bicycle',
    name: 'Ara Bicycle',
    slug: 'ara_bicycle',
    vehicle: 'bicycle',
    clip: 'ride_bicycle',
  },
];

for (const v of vehicles) {
  const source = `japa/staging/ara/vehicle-props/${v.slug}.glb`;
  const runtime = `public/japa/runtime/global/automobile/${v.slug}.glb`;
  const abs = path.join(PATHS.repoRoot, runtime);
  if (!fs.existsSync(abs)) throw new Error(`Missing ${runtime}`);
  const srcAbs = path.join(PATHS.repoRoot, source);
  if (!fs.existsSync(srcAbs)) throw new Error(`Missing ${source}`);

  const record = baseRecord({
    id: v.id,
    name: v.name,
    category: 'automobile',
    publisher: 'Ara 3D Gen (olatunde85/3d-gen)',
    originalCreator: 'Ara 3D Gen vehicle props',
    sourcePageUrl: 'https://ara3dgen.com/docs/cli/',
    downloadSourceUrl: `npx ara3d export --preset "The Gentleman" --detail low --vehicle ${v.vehicle} --animations ${v.clip} --formats glb`,
    licence: {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/ara3dgen-terms.txt',
      evidenceUrl: 'https://ara3dgen.com/terms/',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes:
        'Ara vehicle props exported with character zip; CMU mocap not for standalone resale. Prop GLB usable in commercial games.',
    },
    localSourcePath: source,
    localRuntimePath: runtime,
    publicRuntimeUrl: `/${runtime.replace(/^public\//, '')}`,
    checksumSha256: sha256File(abs),
    fileFormat: 'glb',
    fileSizeBytes: fs.statSync(abs).size,
    cityTags: ['global'],
    environmentTags: ['ara3dgen', 'vehicle-prop'],
    validationStatus: 'validated',
    optimisationStatus: 'skipped',
    approvalStatus: 'approved',
    flags: { drivable: true, hasInterior: false, animated: true },
    rig: {
      hasSkeleton: true,
      hasAnimations: true,
      animationNames: [v.clip],
      notes: 'Rider-fitted vehicle prop; place at same origin as matching ride/drive clip.',
    },
  });
  upsertAsset(PATHS.approvedCatalog, record);
  console.log('registered', v.id, record.publicRuntimeUrl, `${record.fileSizeBytes}b`);
}
