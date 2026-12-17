import { describe, expect, it } from 'vitest';
import { sanitizeTelemetryBatch, sanitizeTelemetryProps, TELEMETRY_MAX_EVENTS_PER_BATCH } from './telemetry';

describe('JAPA telemetry sanitising', () => {
  it('keeps only allowlisted events', () => {
    const batch = sanitizeTelemetryBatch([
      { name: 'module_loaded' },
      { name: 'player_walked_into_bank' },
      'not an object',
      null,
    ]);
    expect(batch.map((e) => e.name)).toEqual(['module_loaded']);
  });

  it('caps the batch size', () => {
    const many = Array.from({ length: 50 }, () => ({ name: 'module_loaded' }));
    expect(sanitizeTelemetryBatch(many)).toHaveLength(TELEMETRY_MAX_EVENTS_PER_BATCH);
  });

  it('drops free-form props: bad keys, nested values and long strings', () => {
    const props = sanitizeTelemetryProps({
      errorName: 'x'.repeat(500),
      'bad key': 'x',
      nested: { a: 1 },
      list: [1],
      ok: true,
      count: 3,
      nan: Number.NaN,
    });
    expect(props.errorName).toHaveLength(120);
    expect(Object.keys(props).sort()).toEqual(['count', 'errorName', 'ok']);
  });

  it('returns nothing for non-array input', () => {
    expect(sanitizeTelemetryBatch({ name: 'module_loaded' })).toEqual([]);
    expect(sanitizeTelemetryProps(undefined)).toEqual({});
  });
});