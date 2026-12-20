#!/usr/bin/env node
/** Verify every approved catalogue entry has a readable runtime GLB. */

import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from './lib/paths.mjs';

async function createIO() {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  return new NodeIO().registerExtensions(ALL_EXTENSIONS);
}

async function main() {
  const catalog = JSON.parse(fs.readFileSync(PATHS.approvedCatalog, 'utf8'));
  const io = await createIO();
  const results = [];

  for (const asset of catalog.assets) {
    if (asset.approvalStatus !== 'approved') continue;
    const rel = asset.localRuntimePath;
    const abs = rel ? path.join(PATHS.repoRoot, rel) : null;
    const exists = abs && fs.existsSync(abs);
    let triangles = null;
    let error = null;
    if (exists) {
      try {
        const doc = await io.read(abs);
        let tris = 0;
        for (const mesh of doc.getRoot().listMeshes()) {
          for (const prim of mesh.listPrimitives()) {
            const indices = prim.getIndices();
            if (indices) {
              tris += Math.floor(indices.getCount() / 3);
            } else {
              const pos = prim.getAttribute('POSITION');
              if (pos) tris += Math.floor(pos.getCount() / 3);
            }
          }
        }
        triangles = tris;
      } catch (err) {
        error = err.message;
      }
    } else {
      error = 'runtime_file_missing';
    }
    results.push({
      id: asset.id,
      url: asset.publicRuntimeUrl,
      exists: !!exists,
      triangles,
      error,
    });
  }

  const report = {
    at: new Date().toISOString(),
    checked: results.length,
    ok: results.filter((r) => r.exists && !r.error && (r.triangles ?? 0) > 0).length,
    results,
  };
  fs.writeFileSync(
    path.join(PATHS.reports, 'verify-runtime.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(JSON.stringify({ checked: report.checked, ok: report.ok }, null, 2));
  if (report.ok < report.checked) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
