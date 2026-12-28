import { describe, expect, it } from 'vitest';
import { evaluateSpectatorFreshness } from '../ui/SpectatorPanel';

describe('Phase 6 — Read-Only Spectator Freshness Evaluation', () => {
  it('classifies LIVE (<=6s), LAGGING (7-15s), STALE (>15s), WAITING, and DISCONNECTED cleanly', () => {
    const now = 1_760_300_000_000;
    const live = evaluateSpectatorFreshness(new Date(now - 2_000).toISOString(), true, now);
    expect(live.state).toBe('live');
    expect(live.label).toContain('LIVE');

    const lag = evaluateSpectatorFreshness(new Date(now - 10_000).toISOString(), true, now);
    expect(lag.state).toBe('lagging');
    expect(lag.label).toContain('LAGGING');

    const stale = evaluateSpectatorFreshness(new Date(now - 28_000).toISOString(), true, now);
    expect(stale.state).toBe('stale');
    expect(stale.label).toContain('STALE (28s)');

    const disc = evaluateSpectatorFreshness(new Date(now - 1_000).toISOString(), false, now);
    expect(disc.state).toBe('disconnected');
    expect(disc.label).toBe('DISCONNECTED');

    const wait = evaluateSpectatorFreshness(null, true, now);
    expect(wait.state).toBe('waiting');
  });
});
