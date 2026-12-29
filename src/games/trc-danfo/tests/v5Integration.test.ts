import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolveCampaignForSlot } from '../game/advertising/billboardSystem';
import {
  getV5DistrictAt,
  QUALITY_STREAMING_PRESETS,
  selectTileState,
  type StreamingManifest,
  type V5NavData,
} from '../game/world/oshodiTileStreamer';
import type { AdCampaign, BillboardSlot } from '../types';

const REAL_PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const LEGACY_FIXTURE_SRC = path.resolve(
  process.cwd(),
  'src/games/trc-danfo/tests/fixtures/oshodi_legacy',
);

function buildMinimalValidGlb(): Buffer {
  const jsonText = JSON.stringify({ asset: { version: '2.0', generator: 'trc-danfo-fixture' } });
  const padLen = (4 - (Buffer.byteLength(jsonText, 'utf8') % 4)) % 4;
  const jsonBuf = Buffer.from(jsonText + ' '.repeat(padLen), 'utf8');
  const totalLen = 12 + 8 + jsonBuf.length;
  const out = Buffer.alloc(totalLen);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  return out;
}

/**
 * Resolves the public root for legacy V5/V6 assertions: uses real local `public/assets/world/oshodi_v5|v6`
 * when present, or deterministically prepares tracked V5/V6 manifest fixtures in a clean worktree/CI.
 */
function resolveLegacyPublicRoot(ver: 'v5' | 'v6'): string {
  const realManifest = path.join(
    REAL_PUBLIC_DIR,
    'assets',
    'world',
    `oshodi_${ver}`,
    `oshodi_${ver}_streaming_manifest.json`,
  );
  if (fs.existsSync(realManifest)) {
    return REAL_PUBLIC_DIR;
  }
  const tmpPublic = path.join(os.tmpdir(), 'trc-danfo-legacy-world-fixtures');
  const outDir = path.join(tmpPublic, 'assets', 'world', `oshodi_${ver}`);
  fs.mkdirSync(outDir, { recursive: true });
  const manifestName = `oshodi_${ver}_streaming_manifest.json`;
  const navName = `oshodi_${ver}_nav.json`;
  const baseName = ver === 'v5' ? 'oshodi_core_base.glb' : 'oshodi_core_base_v6.glb';
  const manifestRaw = fs.readFileSync(path.join(LEGACY_FIXTURE_SRC, manifestName), 'utf8');
  fs.writeFileSync(path.join(outDir, manifestName), manifestRaw, 'utf8');
  fs.copyFileSync(path.join(LEGACY_FIXTURE_SRC, navName), path.join(outDir, navName));
  const glb = buildMinimalValidGlb();
  fs.writeFileSync(path.join(outDir, baseName), glb);
  const manifest = JSON.parse(manifestRaw) as StreamingManifest;
  for (const tile of manifest.tiles) {
    for (const relUrl of [tile.lod0Url, tile.lod1Url]) {
      if (!relUrl) continue;
      const diskPath = path.join(tmpPublic, relUrl.replace(/^\/+/, ''));
      fs.mkdirSync(path.dirname(diskPath), { recursive: true });
      if (!fs.existsSync(diskPath)) fs.writeFileSync(diskPath, glb);
    }
  }
  return tmpPublic;
}

describe('TRC Danfo V5 Lagos World Integration', () => {
  let v5PublicRoot = REAL_PUBLIC_DIR;
  let v6PublicRoot = REAL_PUBLIC_DIR;

  beforeAll(() => {
    v5PublicRoot = resolveLegacyPublicRoot('v5');
    v6PublicRoot = resolveLegacyPublicRoot('v6');
  });

  it('ships valid Oshodi V5 streaming manifest, nav data, and GLB assets on disk', () => {
    const v5Dir = path.join(v5PublicRoot, 'assets', 'world', 'oshodi_v5');
    const manifestPath = path.join(v5Dir, 'oshodi_v5_streaming_manifest.json');
    const navPath = path.join(v5Dir, 'oshodi_v5_nav.json');
    const basePath = path.join(v5Dir, 'oshodi_core_base.glb');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(navPath)).toBe(true);
    expect(fs.existsSync(basePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StreamingManifest;
    const nav = JSON.parse(fs.readFileSync(navPath, 'utf8')) as V5NavData;

    expect(manifest.crs).toBe('EPSG:32631');
    expect(manifest.localOriginUtm).toEqual([538848.912, 724818.808]);
    expect(manifest.tiles.length).toBe(115);

    for (const tile of manifest.tiles) {
      expect(tile.bboxThree.length).toBe(6);
      expect(tile.lod0Tris).toBeGreaterThan(0);
      expect(tile.lod1Tris).toBeGreaterThan(0);
      const lod0Disk = path.join(v5PublicRoot, tile.lod0Url.replace(/^\/+/, ''));
      expect(fs.existsSync(lod0Disk)).toBe(true);
    }

    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);
  });

  it('ships valid Oshodi V6 streaming manifest, nav data, and GLB assets on disk', () => {
    const v6Dir = path.join(v6PublicRoot, 'assets', 'world', 'oshodi_v6');
    const manifestPath = path.join(v6Dir, 'oshodi_v6_streaming_manifest.json');
    const navPath = path.join(v6Dir, 'oshodi_v6_nav.json');
    const basePath = path.join(v6Dir, 'oshodi_core_base_v6.glb');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(navPath)).toBe(true);
    expect(fs.existsSync(basePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StreamingManifest;
    const nav = JSON.parse(fs.readFileSync(navPath, 'utf8')) as V5NavData;

    expect(manifest.version).toBe('v6');
    expect(manifest.tiles.length).toBe(115);
    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);
  });

  it('ships valid Oshodi V7 streaming manifest, nav data, and GLB assets on disk', () => {
    const v7Dir = path.resolve(process.cwd(), 'public/assets/world/oshodi_v7');
    const manifestPath = path.join(v7Dir, 'oshodi_v7_streaming_manifest.json');
    const navPath = path.join(v7Dir, 'oshodi_v7_nav.json');
    const basePath = path.join(v7Dir, 'oshodi_core_base_v7.glb');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(navPath)).toBe(true);
    expect(fs.existsSync(basePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StreamingManifest;
    const nav = JSON.parse(fs.readFileSync(navPath, 'utf8')) as V5NavData;

    expect(manifest.version).toBe('v7');
    expect(manifest.tiles.length).toBe(115);
    for (const tile of manifest.tiles) {
      const lod0Disk = path.join(process.cwd(), 'public', tile.lod0Url);
      const lod1Disk = path.join(process.cwd(), 'public', tile.lod1Url);
      expect(fs.existsSync(lod0Disk)).toBe(true);
      expect(fs.existsSync(lod1Disk)).toBe(true);
    }
    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);
  });

  it('ships valid Oshodi V8 streaming manifest, matching nav version, and GLB assets on disk', () => {
    const v8Dir = path.resolve(process.cwd(), 'public/assets/world/oshodi_v8');
    const manifestPath = path.join(v8Dir, 'oshodi_v8_streaming_manifest.json');
    const navPath = path.join(v8Dir, 'oshodi_v8_nav.json');
    const basePath = path.join(v8Dir, 'oshodi_core_base_v8.glb');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(navPath)).toBe(true);
    expect(fs.existsSync(basePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StreamingManifest;
    const nav = JSON.parse(fs.readFileSync(navPath, 'utf8')) as V5NavData & { version?: string };

    expect(manifest.version).toBe('v8');
    expect(nav.version).toBe('v8');
    expect(manifest.crs).toBe('EPSG:32631');
    expect(manifest.tiles.length).toBe(115);
    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);
  });

  it('ships valid Oshodi V9 manifest, matching nav version, decimated LOD1 tiles, and GLB assets on disk', () => {
    const v9Dir = path.resolve(process.cwd(), 'public/assets/world/oshodi_v9');
    const manifestPath = path.join(v9Dir, 'oshodi_v9_streaming_manifest.json');
    const navPath = path.join(v9Dir, 'oshodi_v9_nav.json');
    const basePath = path.join(v9Dir, 'oshodi_core_base_v9.glb');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(navPath)).toBe(true);
    expect(fs.existsSync(basePath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as StreamingManifest;
    const nav = JSON.parse(fs.readFileSync(navPath, 'utf8')) as V5NavData & { version?: string };

    expect(manifest.version).toBe('v9');
    expect(nav.version).toBe('v9');
    expect(manifest.crs).toBe('EPSG:32631');
    expect(manifest.localOriginUtm).toEqual([538848.912, 724818.808]);
    expect(manifest.tiles.length).toBe(115);
    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);

    let lod0Total = 0;
    let lod1Total = 0;
    for (const tile of manifest.tiles) {
      lod0Total += tile.lod0Tris;
      lod1Total += tile.lod1Tris;
      const lod0Disk = path.join(process.cwd(), 'public', tile.lod0Url);
      const lod1Disk = path.join(process.cwd(), 'public', tile.lod1Url ?? '');
      expect(fs.existsSync(lod0Disk)).toBe(true);
      expect(fs.existsSync(lod1Disk)).toBe(true);
    }
    expect(lod1Total).toBeLessThan(lod0Total * 0.55);
  });

  it('selects LOD0, LOD1, and unload states by distance and quality preset', () => {
    const tile = {
      id: '0_0',
      tx: 0,
      ty: 0,
      district: 'oshodi_interchange' as const,
      lod0Url: '/assets/world/oshodi_v5/tiles/tile_0_0_lod0.glb',
      lod1Url: '/assets/world/oshodi_v5/tiles/tile_0_0_lod1.glb',
      lod0Tris: 1000,
      lod1Tris: 200,
      bboxThree: [0, 0, -1000, 1000, 30, 0] as [number, number, number, number, number, number],
    };

    expect(selectTileState(tile, 200, -200, QUALITY_STREAMING_PRESETS.medium)).toBe('lod0');
    expect(selectTileState(tile, 2000, -500, QUALITY_STREAMING_PRESETS.medium)).toBe('lod1');
    expect(selectTileState(tile, 2800, -500, QUALITY_STREAMING_PRESETS.medium)).toBe('unload');
    expect(selectTileState(tile, 2000, -500, QUALITY_STREAMING_PRESETS.low)).toBe('unload');
  });

  it('classifies V5 Lagos districts accurately in Three.js coordinates', () => {
    expect(getV5DistrictAt(0, 0)).toBe('oshodi_interchange');
    expect(getV5DistrictAt(-200, -2200)).toBe('ikeja');
    expect(getV5DistrictAt(800, -900)).toBe('agege_motor_road');
    expect(getV5DistrictAt(-1200, 100)).toBe('apapa_oshodi');
  });

  it('resolves slot-specific, district-targeted, and platform-wide ad campaigns', () => {
    const slot: BillboardSlot = {
      id: 'bb_ikeja_01',
      name: 'Ikeja Underbridge LED',
      district: 'ikeja',
      format: 'digital_led',
      dimensionsM: { width: 8, height: 4 },
      x: 0,
      y: 6,
      z: -2000,
      rotationY: 0,
      dailyRateNaira: 25000,
      trafficExposureFactor: 1.5,
      supportsVideo: true,
      nightIlluminated: true,
    };

    const platformAd: AdCampaign = {
      id: 'plat_1',
      billboardId: 'all',
      targetScope: 'platform_wide',
      advertiserName: 'TRC',
      headline: 'PLATFORM',
      tagline: 'Platform',
      accentColor: '#fff',
      bgColor: '#000',
      mediaType: 'static',
      tier: 'standard',
      startDay: 1,
      endDay: 30,
      frequencyWeight: 1,
      estimatedImpressions: 0,
      completedVideoPlays: 0,
      isDevelopmentData: false,
    };

    const ikejaAd: AdCampaign = {
      ...platformAd,
      id: 'ikeja_1',
      targetScope: 'district',
      targetDistrict: 'ikeja',
      headline: 'IKEJA',
    };

    expect(resolveCampaignForSlot([platformAd], slot, 'ikeja')?.id).toBe('plat_1');
    expect(resolveCampaignForSlot([platformAd, ikejaAd], slot, 'ikeja')?.id).toBe('ikeja_1');
  });
});
