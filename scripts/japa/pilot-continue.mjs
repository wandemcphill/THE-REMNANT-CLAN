#!/usr/bin/env node
/** Continue pilot for assets not yet approved — smaller / critical coverage set. */

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from './lib/paths.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const POLYHAVEN = [
  { slug: 'street_lamp_01', category: 'street_object' },
  { slug: 'modular_street_seating', category: 'street_object' },
  { slug: 'modular_chainlink_fence', category: 'street_object' },
  { slug: 'WetFloorSign_01', category: 'street_object' },
  { slug: 'concrete_road_barrier', category: 'road_infrastructure' },
  { slug: 'painted_wooden_bench', category: 'street_object' },
  { slug: 'cardboard_box_01', category: 'street_object' },
  { slug: 'modular_urban_apartments_facade', category: 'architecture' },
  { slug: 'rollershutter_door', category: 'architecture' },
  { slug: 'rollershutter_window_01', category: 'architecture' },
  { slug: 'island_tree_01', category: 'environment' },
  { slug: 'planter_pot_clay', category: 'environment' },
];

const QUATERNIUS = [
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
  });
  if (result.status !== 0) throw new Error(`${script} exit ${result.status}`);
}

function japaId(category, slug) {
  return `japa.${category}.${slug.replace(/[^a-zA-Z0-9_]+/g, '_').toLowerCase()}`;
}

function isApproved(id) {
  const cat = JSON.parse(fs.readFileSync(PATHS.approvedCatalog, 'utf8'));
  return cat.assets.some((a) => a.id === id && a.approvalStatus === 'approved');
}

async function main() {
  const successes = [];
  const failures = [];

  for (const item of POLYHAVEN) {
    const id = japaId(item.category, item.slug);
    if (isApproved(id)) {
      console.log(`skip approved ${id}`);
      successes.push(id);
      continue;
    }
    try {
      console.log(`\n=== ${id} ===`);
      run('ingest.mjs', ['--source', 'polyhaven', '--id', item.slug, '--category', item.category]);
      run('validate.mjs', ['--asset', id, '--optimize']);
      run('publish.mjs', ['--asset', id, '--city', 'global']);
      successes.push(id);
    } catch (err) {
      failures.push({ id, error: err.message });
      // reclaim space between failures
      try {
        fs.rmSync(PATHS.staging, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  for (const id of QUATERNIUS) {
    if (isApproved(id)) {
      console.log(`skip approved ${id}`);
      successes.push(id);
      continue;
    }
    try {
      console.log(`\n=== ${id} ===`);
      run('ingest.mjs', ['--source', 'quaternius', '--id', id]);
      run('validate.mjs', ['--asset', id, '--optimize']);
      run('publish.mjs', ['--asset', id, '--city', 'global']);
      successes.push(id);
    } catch (err) {
      failures.push({ id, error: err.message });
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
  console.log(JSON.stringify(report, null, 2));
  if (successes.length < 10) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
