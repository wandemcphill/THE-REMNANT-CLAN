#!/usr/bin/env node
/**
 * TRC Danfo — Reproducible Legacy World Test Fixture Preparation
 *
 * `oshodi_v7`, `oshodi_v8`, and `oshodi_v9` are tracked directly in git under
 * `public/assets/world/`. Historical `oshodi_v5` and `oshodi_v6` (~226 MB of
 * superseded tiles) are intentionally not checked into git.
 *
 * This script deterministically materializes the tracked canonical V5/V6
 * streaming manifests and nav files together with valid minimal glTF 2.0 binary
 * (.glb) fixture files for clean worktrees and CI environments so every assertion
 * in `v5Integration.test.ts` runs reproducibly without skipping assertions or
 * polluting `public/` in git.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Builds a valid minimal glTF 2.0 binary (.glb) buffer (`glTF` magic + JSON chunk). */
export function buildMinimalValidGlbBuffer() {
  const jsonText = JSON.stringify({ asset: { version: '2.0', generator: 'trc-danfo-fixture' } });
  const padLen = (4 - (Buffer.byteLength(jsonText, 'utf8') % 4)) % 4;
  const jsonBuf = Buffer.from(jsonText + ' '.repeat(padLen), 'utf8');
  const totalLen = 12 + 8 + jsonBuf.length;
  const out = Buffer.alloc(totalLen);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // JSON
  jsonBuf.copy(out, 20);
  return out;
}

export function prepareLegacyWorldFixtures(options = {}) {
  const repoRoot = options.repoRoot || process.cwd();
  const fixtureSrcDir = path.join(
    repoRoot,
    'src/games/trc-danfo/tests/fixtures/oshodi_legacy',
  );
  const targetPublicDir =
    options.targetPublicDir || path.join(os.tmpdir(), 'trc-danfo-legacy-world-fixtures');

  const glbBuf = buildMinimalValidGlbBuffer();

  for (const ver of ['v5', 'v6']) {
    const manifestName = `oshodi_${ver}_streaming_manifest.json`;
    const navName = `oshodi_${ver}_nav.json`;
    const baseName = ver === 'v5' ? 'oshodi_core_base.glb' : 'oshodi_core_base_v6.glb';
    const outVerDir = path.join(targetPublicDir, 'assets', 'world', `oshodi_${ver}`);
    fs.mkdirSync(outVerDir, { recursive: true });

    const manifestSrc = path.join(fixtureSrcDir, manifestName);
    const navSrc = path.join(fixtureSrcDir, navName);
    if (!fs.existsSync(manifestSrc) || !fs.existsSync(navSrc)) {
      throw new Error(`Missing tracked fixture source in ${fixtureSrcDir} for ${ver}`);
    }

    const manifestRaw = fs.readFileSync(manifestSrc, 'utf8');
    fs.writeFileSync(path.join(outVerDir, manifestName), manifestRaw, 'utf8');
    fs.copyFileSync(navSrc, path.join(outVerDir, navName));
    fs.writeFileSync(path.join(outVerDir, baseName), glbBuf);

    const manifest = JSON.parse(manifestRaw);
    for (const tile of manifest.tiles || []) {
      for (const relUrl of [tile.lod0Url, tile.lod1Url]) {
        if (!relUrl) continue;
        const rel = relUrl.replace(/^\/+/, '');
        const diskPath = path.join(targetPublicDir, rel);
        fs.mkdirSync(path.dirname(diskPath), { recursive: true });
        if (!fs.existsSync(diskPath)) {
          fs.writeFileSync(diskPath, glbBuf);
        }
      }
    }
  }

  return targetPublicDir;
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isCli) {
  const dir = prepareLegacyWorldFixtures();
  console.log(`Prepared TRC Danfo legacy V5/V6 test fixtures at: ${dir}`);
}
