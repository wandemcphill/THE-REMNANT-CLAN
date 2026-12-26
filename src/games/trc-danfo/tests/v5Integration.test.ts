import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveCampaignForSlot } from '../game/advertising/billboardSystem';
import {
  getV5DistrictAt,
  QUALITY_STREAMING_PRESETS,
  selectTileState,
  type StreamingManifest,
  type V5NavData,
} from '../game/world/oshodiTileStreamer';
import type { AdCampaign, BillboardSlot } from '../types';

const PUBLIC_V5_DIR = path.resolve(process.cwd(), 'public/assets/world/oshodi_v5');

describe('TRC Danfo V5 Lagos World Integration', () => {
  it('ships valid Oshodi V5 streaming manifest, nav data, and GLB assets on disk', () => {
    const manifestPath = path.join(PUBLIC_V5_DIR, 'oshodi_v5_streaming_manifest.json');
    const navPath = path.join(PUBLIC_V5_DIR, 'oshodi_v5_nav.json');
    const basePath = path.join(PUBLIC_V5_DIR, 'oshodi_core_base.glb');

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
      const lod0Disk = path.join(process.cwd(), 'public', tile.lod0Url);
      expect(fs.existsSync(lod0Disk)).toBe(true);
    }

    expect(nav.terminals.length).toBe(3);
    expect(nav.busStops.length).toBe(49);
  });

  it('ships valid Oshodi V6 streaming manifest, nav data, and GLB assets on disk', () => {
    const v6Dir = path.resolve(process.cwd(), 'public/assets/world/oshodi_v6');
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
