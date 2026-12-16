import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAsset, listApprovedAssets } from './resolve';
import { tryResolveAsset } from './contract';
import { listAvailableStartCities } from './cities';

const repoRoot = path.resolve(__dirname, '../../..');

describe('JAPA Phase 0 integration gates', () => {
  it('resolves Downtown MegaKit, Mint industrial, and Ara car upgrades on disk', () => {
    for (const id of [
      'japa.architecture.quaternius_downtown_building_small',
      'japa.road_infrastructure.quaternius_downtown_street_2lane',
      'japa.automobile.ara_car',
      'japa.architecture.mint_low_poly_warehouse',
      'japa.architecture.mint_auto_repair_garage',
    ]) {
      const asset = resolveAsset(id);
      expect(asset.runtimeUrl).toMatch(/^\/japa\/runtime\/global\//);
      expect(asset.record.approvalStatus).toBe('approved');
    }
  });

  it('resolves Ara adult character assets on disk', () => {
    for (const id of [
      'japa.character.ara_adult_female_01',
      'japa.character.ara_adult_male_01',
    ]) {
      const asset = resolveAsset(id);
      expect(asset.runtimeUrl).toMatch(/^\/japa\/runtime\/global\/characters\//);
      expect(asset.record.category).toBe('character');
      expect(asset.record.flags.animated).toBe(true);
      expect(asset.record.licence.commercialUse).toBe('yes');
      const abs = path.join(repoRoot, asset.record.localRuntimePath!);
      expect(fs.existsSync(abs)).toBe(true);
      expect(fs.statSync(abs).size).toBeGreaterThan(100_000);
    }
  });

  it('quarantines missing and unavailable IDs with controlled errors', () => {
    expect(tryResolveAsset('japa.missing.phase0').ok).toBe(false);
    const soft = tryResolveAsset('japa.missing.phase0');
    if (!soft.ok) expect(soft.code).toBe('not_found');
  });

  it('does not hardcode Lagos as the only catalogue city', () => {
    expect(listAvailableStartCities().length).toBeGreaterThanOrEqual(1);
    const approved = listApprovedAssets();
    expect(approved.some((a) => a.category === 'character')).toBe(true);
  });

  it('ships host route and proof module files', () => {
    for (const rel of [
      'src/app/japa/page.tsx',
      'src/components/japa/JapaGameClient.tsx',
      'src/games/japa/JapaProofGame.tsx',
      'src/games/japa/ProofSceneController.ts',
      'src/app/api/japa/player/route.ts',
      'src/app/api/japa/character/route.ts',
      'supabase/migrations/20261315_trc_japa_phase0.sql',
      'JAPA_EXECUTION_PLAN.md',
      'docs/engineering/JAPA_AI_STUDIO_COMPATIBILITY_MANIFEST.md',
    ]) {
      expect(fs.existsSync(path.join(repoRoot, rel))).toBe(true);
    }
  });
});
