/**
 * Authorization contract tests for JAPA Phase 0 APIs.
 * Full Supabase RLS is enforced in the database; these tests lock the
 * application-level invariants that APIs must uphold.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

describe('JAPA Phase 0 authz contracts', () => {
  it('player API requires session user and keys on trc_user_id', () => {
    const src = readFileSync(path.join(repoRoot, 'src/app/api/japa/player/route.ts'), 'utf8');
    expect(src).toContain("auth.getUser()");
    expect(src).toContain('Sign in required');
    expect(src).toContain('trc_user_id');
    expect(src).toContain('japa_players');
  });

  it('character API scopes rows through japa_players ownership', () => {
    const src = readFileSync(path.join(repoRoot, 'src/app/api/japa/character/route.ts'), 'utf8');
    expect(src).toContain('requireUserAndPlayer');
    expect(src).toContain('assertCitySelectableAsStart');
    expect(src).toContain('.eq(\'player_id\'');
    expect(src).not.toMatch(/from\(['\"]profiles['\"]\).*select\(\*\)/s);
  });

  it('migration enables RLS and owner policies', () => {
    const sql = readFileSync(
      path.join(repoRoot, 'supabase/migrations/20261315_trc_japa_phase0.sql'),
      'utf8',
    );
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('japa_players_own');
    expect(sql).toContain('japa_characters_own');
    expect(sql).toContain('trc_user_id = auth.uid()');
    expect(sql).toContain('create table if not exists public.japa_players');
    expect(sql).toContain('create table if not exists public.japa_characters');
    // No economic tables created
    expect(sql).not.toMatch(/create table[\s\S]*trc_coin/i);
    expect(sql).not.toMatch(/create table[\s\S]*raffle/i);
  });

  it('bridge has identity + save/load only (no economic methods)', () => {
    const src = readFileSync(path.join(repoRoot, 'src/lib/japa/bridge.ts'), 'utf8');
    expect(src).toContain('ensurePlayer');
    expect(src).toContain('loadCharacter');
    expect(src).toContain('saveCharacter');
    expect(src).not.toMatch(/\btransferCoins\b|\btrcCoinBalance\b|\bwalletBalance\b/);
    expect(src).not.toContain('/api/wallet');
    expect(src).not.toContain('/api/raffle');
  });
});


