#!/usr/bin/env node
/**
 * Register inherited Danfo GLB/FBX paths into quarantine as inherited_awaiting_review.
 * Does not copy or approve binaries.
 */

import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './lib/paths.mjs';
import { baseRecord, upsertAsset, writeJson } from './lib/catalogIO.mjs';

const INHERITED = [
  {
    id: 'japa.automobile.inherited_keke_napep',
    name: 'Lagos Keke Napep (inherited)',
    category: 'automobile',
    rel: 'public/assets/vehicles/keke-napep.glb',
    concerns: ['licence_evidence_missing', 'brand_design_review'],
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    id: 'japa.automobile.inherited_korope_bus',
    name: 'Lagos Korope (inherited)',
    category: 'automobile',
    rel: 'public/assets/vehicles/korope-bus.glb',
    concerns: ['licence_evidence_missing'],
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    id: 'japa.automobile.inherited_lagos_danfo_bus',
    name: 'Yellow Lagos Danfo (inherited)',
    category: 'automobile',
    rel: 'public/assets/vehicles/lagos-danfo-bus.glb',
    concerns: ['licence_evidence_missing'],
    flags: { drivable: true, hasInterior: false, animated: false },
  },
  {
    id: 'japa.architecture.inherited_1_kanal_house',
    name: '1-Kanal House (inherited)',
    category: 'architecture',
    rel: 'public/assets/houses/1-kanal-house.glb',
    concerns: ['licence_evidence_missing'],
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.architecture.inherited_10_marla_house',
    name: '10-Marla House (inherited)',
    category: 'architecture',
    rel: 'public/assets/houses/10-marla-house.glb',
    concerns: ['licence_evidence_missing'],
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.architecture.inherited_30x40_house',
    name: '30x40 House (inherited)',
    category: 'architecture',
    rel: 'public/assets/houses/30x40-house.glb',
    concerns: ['licence_evidence_missing'],
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.street_object.inherited_stop_sign',
    name: 'Stop Sign (inherited, CC BY claimed in-pack)',
    category: 'street_object',
    rel: 'public/assets/world/street/stop-sign.glb',
    concerns: ['verify_cc_by_attribution_notice'],
    flags: { drivable: false, hasInterior: false, animated: false },
  },
  {
    id: 'japa.architecture.inherited_surulere_pack',
    name: 'Naija Surulere Free Pack (inherited directory)',
    category: 'architecture',
    rel: 'public/assets/world/surulere',
    concerns: ['marketplace_licence_not_copied', 'commercial_redistribution_unverified'],
    flags: { drivable: false, hasInterior: true, animated: false },
  },
];

function main() {
  for (const item of INHERITED) {
    const abs = path.join(PATHS.repoRoot, item.rel);
    const exists = fs.existsSync(abs);
    const record = baseRecord({
      id: item.id,
      name: item.name,
      category: item.category,
      publisher: 'Inherited TRC Danfo supply',
      originalCreator: 'unknown',
      sourcePageUrl: 'https://github.com/wandemcphill/TRC-DANFO',
      downloadSourceUrl: null,
      licence: {
        name: 'unverified',
        version: null,
        evidencePath: 'japa/evidence/inherited-unverified.txt',
        evidenceUrl: null,
        commercialUse: 'unknown',
        modification: 'unknown',
        attributionRequired: 'unknown',
        redistributionStandalone: 'unknown',
        notes: 'Do not promote to approved catalogue until licence evidence is filed.',
      },
      localSourcePath: exists ? item.rel : null,
      fileFormat: item.rel.endsWith('.glb') ? 'glb' : 'directory',
      cityTags: ['lagos'],
      validationStatus: 'skipped',
      optimisationStatus: 'skipped',
      approvalStatus: 'inherited_awaiting_review',
      concerns: [
        ...item.concerns,
        ...(exists ? [] : ['local_path_missing_on_this_machine']),
      ],
      flags: item.flags,
    });
    upsertAsset(PATHS.quarantineCatalog, record);
    console.log(`Quarantined ${item.id} exists=${exists}`);
  }

  writeJson(path.join(PATHS.evidence, 'inherited-unverified.txt'), null);
  fs.writeFileSync(
    path.join(PATHS.evidence, 'inherited-unverified.txt'),
    `Inherited Danfo assets registered ${new Date().toISOString()}

These files were already present via the local public/assets junction / TRC-DANFO supply.
They are NOT approved in the JAPA production catalogue until per-asset licence evidence
is confirmed. Danfo may continue to load them through its existing hardcoded catalogs.
`,
    'utf8',
  );

  console.log('Inherited registration complete');
}

main();
