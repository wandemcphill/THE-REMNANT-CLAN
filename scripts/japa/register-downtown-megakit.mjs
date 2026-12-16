#!/usr/bin/env node
/**
 * Register Quaternius Downtown City MegaKit [Standard] CC0 assets.
 * Source zip: Desktop/JAPA/Downtown City MegaKit[Standard].zip
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS } from './lib/paths.mjs';
import { upsertAsset, baseRecord } from './lib/catalogIO.mjs';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const packPage = 'https://quaternius.com/packs/downtowncity.html';
const licence = {
  name: 'CC0',
  version: '1.0',
  evidencePath: 'japa/evidence/quaternius-downtown-city-megakit-cc0.txt',
  evidenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  commercialUse: 'yes',
  modification: 'yes',
  attributionRequired: 'no',
  redistributionStandalone: 'yes',
    notes:
    'Quaternius Downtown City MegaKit Standard (free portion). Converted glTF→GLB, texture-size 1024, no Draco (Three.js-friendly).',
};

const assets = [
  {
    id: 'japa.architecture.quaternius_downtown_building_large',
    name: 'Downtown Building Large',
    category: 'architecture',
    slug: 'quaternius_downtown_building_large',
    sourceGlb: 'Building_Large_2.glb',
    folder: 'architecture',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    id: 'japa.architecture.quaternius_downtown_building_medium',
    name: 'Downtown Building Medium',
    category: 'architecture',
    slug: 'quaternius_downtown_building_medium',
    sourceGlb: 'Building_Medium_2_001.glb',
    folder: 'architecture',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    id: 'japa.architecture.quaternius_downtown_building_small',
    name: 'Downtown Building Small',
    category: 'architecture',
    slug: 'quaternius_downtown_building_small',
    sourceGlb: 'Building_Small_1.glb',
    folder: 'architecture',
    flags: { drivable: false, hasInterior: true, animated: false },
  },
  {
    id: 'japa.architecture.quaternius_downtown_door_1',
    name: 'Downtown Door 1',
    category: 'architecture',
    slug: 'quaternius_downtown_door_1',
    sourceGlb: 'Door_1.glb',
    folder: 'architecture',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.road_infrastructure.quaternius_downtown_street_2lane',
    name: 'Downtown Street 2-Lane',
    category: 'road_infrastructure',
    slug: 'quaternius_downtown_street_2lane',
    sourceGlb: 'Street_2Lane.glb',
    folder: 'road_infrastructure',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    id: 'japa.road_infrastructure.quaternius_downtown_street_4way',
    name: 'Downtown Street 4-Way Intersection',
    category: 'road_infrastructure',
    slug: 'quaternius_downtown_street_4way',
    sourceGlb: 'Street_4WayIntersection.glb',
    folder: 'road_infrastructure',
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    id: 'japa.road_infrastructure.quaternius_downtown_sidewalk_3m',
    name: 'Downtown Sidewalk 3m',
    category: 'road_infrastructure',
    slug: 'quaternius_downtown_sidewalk_3m',
    sourceGlb: 'Sidewalk_Straight_3m.glb',
    folder: 'road_infrastructure',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.street_object.quaternius_downtown_sidewalk_planter',
    name: 'Downtown Sidewalk Planter',
    category: 'street_object',
    slug: 'quaternius_downtown_sidewalk_planter',
    sourceGlb: 'Sidewalk_Planter.glb',
    folder: 'street_object',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.street_object.quaternius_downtown_bollard',
    name: 'Downtown Bollard',
    category: 'street_object',
    slug: 'quaternius_downtown_bollard',
    sourceGlb: 'Prop_Bollard.glb',
    folder: 'street_object',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.street_object.quaternius_downtown_planter',
    name: 'Downtown Planter',
    category: 'street_object',
    slug: 'quaternius_downtown_planter',
    sourceGlb: 'Prop_Planter_Single.glb',
    folder: 'street_object',
    flags: { drivable: false, hasInterior: false, animated: false },
  },
];

for (const a of assets) {
  const runtime = `public/japa/runtime/global/${a.folder}/${a.slug}.glb`;
  const abs = path.join(PATHS.repoRoot, runtime);
  if (!fs.existsSync(abs)) throw new Error(`Missing ${runtime}`);

  const record = baseRecord({
    id: a.id,
    name: a.name,
    category: a.category,
    publisher: 'Quaternius',
    originalCreator: 'Quaternius',
    sourcePageUrl: packPage,
    downloadSourceUrl:
      'Local zip: Downtown City MegaKit[Standard].zip (Exports/glTF Godot → optimized GLB)',
    licence,
    localSourcePath: runtime,
    localRuntimePath: runtime,
    publicRuntimeUrl: `/${runtime.replace(/^public\//, '')}`,
    checksumSha256: sha256File(abs),
    fileFormat: 'glb',
    fileSizeBytes: fs.statSync(abs).size,
    cityTags: ['global', 'downtown'],
    environmentTags: ['quaternius', 'downtown-city-megakit', 'standard'],
    validationStatus: 'validated',
    optimisationStatus: 'optimized',
    approvalStatus: 'approved',
    flags: a.flags,
  });
  upsertAsset(PATHS.approvedCatalog, record);
  console.log('registered', a.id, record.publicRuntimeUrl);
}
