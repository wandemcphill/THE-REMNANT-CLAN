#!/usr/bin/env node
/**
 * Run the JAPA pilot acquisition batch from Poly Haven (CC0).
 * Idempotent: re-running skips unchanged checksums.
 */

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from './lib/paths.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Representative CC0 pilot set verified against Poly Haven /assets?type=models.
 * True automobile meshes are scarce on Poly Haven; transport-adjacent props are
 * included and inherited Danfo vehicles remain quarantined until licensed.
 */
const POLYHAVEN_PILOT = [
  // Furniture / appliances
  { slug: 'Sofa_01', category: 'furniture_appliance', city: 'global' },
  { slug: 'GothicBed_01', category: 'furniture_appliance', city: 'global' },
  { slug: 'WoodenChair_01', category: 'furniture_appliance', city: 'global' },
  { slug: 'WoodenTable_01', category: 'furniture_appliance', city: 'global' },
  { slug: 'Television_01', category: 'furniture_appliance', city: 'global' },
  { slug: 'modern_wooden_cabinet', category: 'furniture_appliance', city: 'global' },
  { slug: 'drawer_cabinet', category: 'furniture_appliance', city: 'global' },
  // Environment
  { slug: 'potted_plant_01', category: 'environment', city: 'global' },
  { slug: 'tree_small_02', category: 'environment', city: 'global' },
  { slug: 'fir_tree_01', category: 'environment', city: 'global' },
  // Street / infrastructure
  { slug: 'concrete_road_barrier', category: 'road_infrastructure', city: 'global' },
  { slug: 'street_lamp_01', category: 'street_object', city: 'global' },
  { slug: 'modular_street_seating', category: 'street_object', city: 'global' },
  { slug: 'modular_chainlink_fence', category: 'street_object', city: 'global' },
  { slug: 'WetFloorSign_01', category: 'street_object', city: 'global' },
  { slug: 'cardboard_box_01', category: 'street_object', city: 'global' },
  { slug: 'wooden_crate_01', category: 'furniture_appliance', city: 'global' },
  // Architecture components / facade
  { slug: 'modular_urban_apartments_facade', category: 'architecture', city: 'global' },
  { slug: 'rollershutter_door', category: 'architecture', city: 'global' },
  { slug: 'rollershutter_window_01', category: 'architecture', city: 'global' },
  { slug: 'painted_wooden_bench', category: 'street_object', city: 'global' },
];

const QUATERNIUS_PILOT_IDS = [
  'japa.automobile.quaternius_normal_car_1',
  'japa.automobile.quaternius_suv',
  'japa.automobile.quaternius_taxi',
  'japa.automobile.quaternius_normal_car_2',
  'japa.automobile.quaternius_sports_car',
];

function run(script, args) {
  const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: PATHS.repoRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    throw new Error(`${script} failed with code ${result.status}`);
  }
}

function japaIdFor(item) {
  const safe = item.slug.replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase();
  return `japa.${item.category}.${safe}`;
}

async function main() {
  const failures = [];
  const successes = [];

  for (const item of POLYHAVEN_PILOT) {
    const japaId = japaIdFor(item);
    try {
      console.log(`\n=== Pilot Poly Haven ${item.slug} → ${japaId} ===`);
      run('ingest.mjs', [
        '--source',
        'polyhaven',
        '--id',
        item.slug,
        '--category',
        item.category,
      ]);
      run('validate.mjs', ['--asset', japaId, '--optimize']);
      run('publish.mjs', ['--asset', japaId, '--city', item.city]);
      successes.push(japaId);
    } catch (err) {
      console.error(`Pilot item failed: ${item.slug}`, err.message);
      failures.push({ slug: item.slug, japaId, error: err.message });
    }
  }

  for (const japaId of QUATERNIUS_PILOT_IDS) {
    try {
      console.log(`\n=== Pilot Quaternius ${japaId} ===`);
      run('ingest.mjs', ['--source', 'quaternius', '--id', japaId]);
      run('validate.mjs', ['--asset', japaId, '--optimize']);
      run('publish.mjs', ['--asset', japaId, '--city', 'global']);
      successes.push(japaId);
    } catch (err) {
      console.error(`Pilot item failed: ${japaId}`, err.message);
      failures.push({ slug: japaId, japaId, error: err.message });
    }
  }

  const report = {
    at: new Date().toISOString(),
    successes,
    failures,
    approvedCount: JSON.parse(fs.readFileSync(PATHS.approvedCatalog, 'utf8')).assets.length,
  };
  fs.writeFileSync(
    path.join(PATHS.reports, 'pilot-batch.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );

  console.log('\n=== Pilot complete ===');
  console.log(JSON.stringify(report, null, 2));
  if (successes.length === 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
