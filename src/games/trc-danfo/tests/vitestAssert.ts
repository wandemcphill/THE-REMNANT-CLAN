/**
 * Shim so `node:assert/strict`-style tests run under vitest (CI runs vitest over src/**).
 * Typed as assertion functions so `assert.ok(x)` narrows like node's assert.
 */
import { expect } from 'vitest';

interface StrictAssert {
  equal(actual: unknown, expected: unknown, message?: string): void;
  notEqual(actual: unknown, expected: unknown, message?: string): void;
  ok(value: unknown, message?: string): asserts value;
  deepEqual(actual: unknown, expected: unknown, message?: string): void;
}

const assert: StrictAssert = {
  equal: (actual, expected, message) => {
    expect(actual, message).toBe(expected);
  },
  notEqual: (actual, expected, message) => {
    expect(actual, message).not.toBe(expected);
  },
  ok: (value, message) => {
    expect(!!value, message).toBe(true);
  },
  deepEqual: (actual, expected, message) => {
    expect(actual, message).toStrictEqual(expected);
  },
};

export default assert;