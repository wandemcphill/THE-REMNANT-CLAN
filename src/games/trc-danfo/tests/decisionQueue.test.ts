import { describe, expect, it } from 'vitest';
import {
  buildLagosRoadsideEvent,
  createDecisionQueue,
  enqueueDecision,
  expireDecisions,
  resolveActiveDecision,
} from '../game/encounters/decisionQueue';

describe('Phase 6 — Unified Single-Modal Contextual Decision Queue', () => {
  it('shows only one major contextual decision at a time and orders queued events by priority', () => {
    let q = createDecisionQueue();
    q = enqueueDecision(q, buildLagosRoadsideEvent('roadside_seller', 'Ojota', 10), 10);
    expect(q.active?.kind).toBe('roadside_seller');
    expect(q.pending).toHaveLength(0);

    // Normal priority queues behind active
    q = enqueueDecision(q, buildLagosRoadsideEvent('police_checkpoint', 'Maryland', 12), 12);
    expect(q.active?.kind).toBe('roadside_seller');
    expect(q.pending).toHaveLength(1);

    // Critical breakdown preempts low-priority hawker cleanly (never overlaps!)
    q = enqueueDecision(q, buildLagosRoadsideEvent('breakdown', 'Ikorodu Rd', 14), 14);
    expect(q.active?.kind).toBe('breakdown');
    expect(q.pending[0].kind).toBe('police_checkpoint');

    // Resolving promotes highest-priority queued event
    q = resolveActiveDecision(q, 15);
    expect(q.active?.kind).toBe('police_checkpoint');
  });

  it('enforces cooldowns, deduplicates identical kinds, and expires stale decisions cleanly', () => {
    let q = createDecisionQueue();
    q = enqueueDecision(q, buildLagosRoadsideEvent('traffic_incident', 'Oshodi', 100), 100, 30);
    const same = enqueueDecision(q, buildLagosRoadsideEvent('traffic_incident', 'Oshodi', 105), 105, 30);
    expect(same.pending).toHaveLength(0);
    const afterExpiry = expireDecisions(same, 200);
    expect(afterExpiry.active).toBeNull();
  });
});
