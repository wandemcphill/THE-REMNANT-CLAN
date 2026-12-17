import { test } from 'vitest';
import assert from './vitestAssert';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeNormalizedModelTransform,
  JAPA_GLB_ASSETS,
} from '../world/assetModelLoader';

test('computeNormalizedModelTransform grounds height-fitted GLB flush at y=0 and centers X/Z', () => {
  const tr = computeNormalizedModelTransform(
    { x: -1, y: 0.4, z: -2 },
    { x: 3, y: 2.4, z: 2 },
    { fitMode: 'height', targetHeight: 4.0 },
  );
  // Raw height = 2.0 -> scale = 2.0; center X = 1.0 -> posX = -2.0; minY = 0.4 -> posY = -0.8
  assert.equal(tr.scale.x, 2);
  assert.equal(tr.scale.y, 2);
  assert.equal(tr.scale.z, 2);
  assert.equal(tr.position.x, -2);
  assert.equal(tr.position.y, -0.8);
  assert.equal(tr.position.z, 0);
});

test('computeNormalizedModelTransform contain mode preserves aspect ratio inside bounds', () => {
  const tr = computeNormalizedModelTransform(
    { x: -2, y: 0, z: -1 },
    { x: 2, y: 2, z: 1 },
    { fitMode: 'contain', targetWidth: 2.0, targetHeight: 2.0, targetDepth: 2.0 },
  );
  // Raw width = 4 -> limiting ratio is 2/4 = 0.5
  assert.equal(tr.scale.x, 0.5);
  assert.equal(tr.scale.y, 0.5);
  assert.equal(tr.scale.z, 0.5);
  assert.equal(tr.position.y, 0);
});

test('computeNormalizedModelTransform width mode scales uniformly and grounds the mesh', () => {
  const tr = computeNormalizedModelTransform(
    { x: -2, y: 0.2, z: -4 },
    { x: 2, y: 1.2, z: 4 },
    { fitMode: 'width', targetWidth: 8, yOffset: 0.05 },
  );
  assert.equal(tr.scale.x, 2);
  assert.equal(tr.scale.y, 2);
  assert.equal(tr.scale.z, 2);
  assert.equal(tr.position.y, -0.4 + 0.05);
});

test('computeNormalizedModelTransform footprint mode matches exact building collider dimensions', () => {
  const tr = computeNormalizedModelTransform(
    { x: -3, y: -0.5, z: -2 },
    { x: 3, y: 5.5, z: 2 },
    { fitMode: 'footprint', targetWidth: 12, targetHeight: 18, targetDepth: 12 },
  );
  assert.equal(tr.scale.x, 2);
  assert.equal(tr.scale.y, 3);
  assert.equal(tr.scale.z, 3);
  assert.equal(tr.position.y, 1.5);
});

test('every JAPA_GLB_ASSETS entry exists in public/models with a valid binary glTF header', () => {
  const entries = Object.entries(JAPA_GLB_ASSETS);
  assert.ok(entries.length >= 30, 'expected full Quaternius + Mint 3D CC0 asset library');

  let quaterniusCount = 0;
  let mintCount = 0;
  for (const [key, relUrl] of entries) {
    const absPath = path.resolve(process.cwd(), 'public', relUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing downloaded GLB for ${key}: ${absPath}`);
    const fd = fs.openSync(absPath, 'r');
    const header = Buffer.alloc(4);
    fs.readSync(fd, header, 0, 4, 0);
    fs.closeSync(fd);
    assert.equal(header.toString('ascii'), 'glTF', `${key} (${relUrl}) must be a valid binary GLB`);
    if (relUrl.includes('/quaternius/')) quaterniusCount++;
    if (relUrl.includes('/mint/')) mintCount++;
  }
  assert.ok(quaterniusCount >= 20, `expected >= 20 Quaternius models (got ${quaterniusCount})`);
  assert.ok(mintCount >= 14, `expected >= 14 Mint 3D models (got ${mintCount})`);
});
