import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OSHODI_BASE_LOD1_URL,
  selectBaseWorldLod,
} from '../game/world/oshodiTileStreamer';

const V9_BASE_PATH = path.resolve(
  process.cwd(),
  'public/assets/world/oshodi_v9/oshodi_core_base_v9.glb',
);
const LOD1_BASE_PATH = path.resolve(
  process.cwd(),
  'public/assets/world/oshodi_v9_lod/oshodi_core_base_lod1_r1.glb',
);

describe('Phase 2 — V9 Base-World LOD1 Asset & Hysteresis Switching', () => {
  it('ships an independent, valid, significantly smaller decimated LOD1 GLB without touching protected V9 base', () => {
    expect(OSHODI_BASE_LOD1_URL).toBe('/assets/world/oshodi_v9_lod/oshodi_core_base_lod1_r1.glb');
    expect(fs.existsSync(V9_BASE_PATH)).toBe(true);
    expect(fs.existsSync(LOD1_BASE_PATH)).toBe(true);

    const v9Stat = fs.statSync(V9_BASE_PATH);
    const lod1Stat = fs.statSync(LOD1_BASE_PATH);
    expect(v9Stat.size).toBeGreaterThan(2_000_000);
    expect(lod1Stat.size).toBeGreaterThan(200_000);
    expect(lod1Stat.size).toBeLessThan(v9Stat.size * 0.65);

    // Verify GLB binary magic header (`glTF`) and canonical V9 materials with zero unrelated meshes
    const buf = fs.readFileSync(LOD1_BASE_PATH);
    expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
    const jsonChunkLen = buf.readUInt32LE(12);
    const gltfJson = JSON.parse(buf.subarray(20, 20 + jsonChunkLen).toString('utf8')) as {
      meshes?: Array<{ name?: string }>;
      materials?: Array<{ name?: string }>;
    };
    const meshNames = (gltfJson.meshes ?? []).map((m) => m.name ?? '');
    const matNames = (gltfJson.materials ?? []).map((m) => m.name ?? '');

    expect(meshNames.some((n) => n.includes('Terminal_1'))).toBe(true);
    expect(meshNames.some((n) => n.includes('Flyover'))).toBe(true);
    expect(meshNames.some((n) => n.toLowerCase().includes('glove'))).toBe(false);
    expect(matNames).toContain('TRC_V9_Wall_Cream');
    expect(matNames.some((n) => /\.\d{3}$/.test(n))).toBe(false);
  });

  it('switches cleanly between base LOD0 and LOD1 with hysteresis and zero preset popping', () => {
    // Ultra-Low and Low always select decimated LOD1 to save ~68k triangles every frame
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 85, quality: 'ultra_low', currentLod: 'lod0' })).toBe('lod1');
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 85, quality: 'low', currentLod: 'lod0' })).toBe('lod1');

    // Medium uses full V9 base inside Oshodi core, switches to LOD1 past 330m, holds LOD1 in hysteresis band (275..330m)
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 85, quality: 'medium', currentLod: 'lod1' })).toBe('lod0');
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 390, quality: 'medium', currentLod: 'lod0' })).toBe('lod0'); // 305m < 330m
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 440, quality: 'medium', currentLod: 'lod0' })).toBe('lod1'); // 355m > 330m
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 390, quality: 'medium', currentLod: 'lod1' })).toBe('lod1'); // hysteresis holds lod1 at 305m!
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 340, quality: 'medium', currentLod: 'lod1' })).toBe('lod0'); // 255m < 275m returns to lod0

    // High preserves full V9 base out to 600m
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 600, quality: 'high', currentLod: 'lod0' })).toBe('lod0');
    expect(selectBaseWorldLod({ playerX: 0, playerZ: 720, quality: 'high', currentLod: 'lod0' })).toBe('lod1');
  });
});
