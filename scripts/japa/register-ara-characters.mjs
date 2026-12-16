import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PATHS } from './lib/paths.mjs';
import { upsertAsset, baseRecord } from './lib/catalogIO.mjs';

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const characters = [
  {
    id: 'japa.character.ara_adult_female_01',
    name: 'Ara Adult Female (Female Executive)',
    runtime: 'public/japa/runtime/global/characters/ara_adult_female_01.glb',
    source: 'japa/staging/ara/The_Female_Executive.glb',
    heightM: 1.71,
    tris: 48750,
    preset: 'The Female Executive',
  },
  {
    id: 'japa.character.ara_adult_male_01',
    name: 'Ara Adult Male (Gentleman)',
    runtime: 'public/japa/runtime/global/characters/ara_adult_male_01.glb',
    source: 'japa/staging/ara/The_Gentleman.glb',
    heightM: 1.97,
    tris: 41104,
    preset: 'The Gentleman',
  },
];

for (const c of characters) {
  const abs = path.join(PATHS.repoRoot, c.runtime);
  if (!fs.existsSync(abs)) throw new Error(`Missing ${c.runtime}`);
  const record = baseRecord({
    id: c.id,
    name: c.name,
    category: 'character',
    publisher: 'Ara 3D Gen (olatunde85/3d-gen)',
    originalCreator: 'MakeHuman CC0 data via Ara 3D Gen',
    sourcePageUrl: `https://ara3dgen.com/ (preset: ${c.preset})`,
    downloadSourceUrl: `npx ara3d export --preset "${c.preset}" --detail low --animations idle,walk,run`,
    licence: {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/ara3dgen-terms.txt',
      evidenceUrl: 'https://ara3dgen.com/terms/',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes: 'CMU mocap not for standalone resale; character export OK for commercial games.',
    },
    localSourcePath: c.source,
    localRuntimePath: c.runtime,
    publicRuntimeUrl: `/${c.runtime.replace(/^public\//, '')}`,
    checksumSha256: sha256File(abs),
    fileFormat: 'glb',
    fileSizeBytes: fs.statSync(abs).size,
    triangleCount: c.tris,
    dimensions: { widthM: null, heightM: c.heightM, depthM: null, units: 'meters' },
    rig: {
      hasSkeleton: true,
      hasAnimations: true,
      animationNames: ['idle', 'walk', 'run'],
      notes: 'Mixamo bone names (Ara game rig)',
    },
    cityTags: ['global'],
    environmentTags: ['phase0', 'ara3dgen'],
    validationStatus: 'validated',
    optimisationStatus: 'skipped',
    approvalStatus: 'approved',
    flags: { drivable: false, hasInterior: false, animated: true },
  });
  upsertAsset(PATHS.approvedCatalog, record);
  console.log('registered', c.id, record.publicRuntimeUrl);
}
