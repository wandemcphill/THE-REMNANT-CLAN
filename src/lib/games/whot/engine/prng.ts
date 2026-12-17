/**
 * Deterministic seeded PRNG (Mulberry32) for offline solo play, fair seeded shuffles, tournament table
 * allocations and automated tests.
 *
 * Mulberry32 only carries 32 bits of state. That is fine for offline solo play, but a server-authoritative
 * match must NOT be shuffled from a 32-bit seed: a player who knows their own opening hand could enumerate
 * every possible seed and learn the whole deck. Server matches therefore use `WideRNG`, an sfc32 generator
 * keyed by 128 bits of secret entropy (see `createWhotMatch({ entropy })`).
 */

export interface RandomSource {
  next(): number;
  int(min: number, max: number): number;
  shuffle<T>(items: readonly T[]): T[];
  pick<T>(items: readonly T[]): T;
}

abstract class BaseRNG implements RandomSource {
  abstract next(): number;

  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Deterministic Fisher-Yates shuffle returning a new array. */
  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /** Picks one item deterministically. */
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

export class SeededRNG extends BaseRNG {
  private state: number;

  constructor(seed: number | string) {
    super();
    this.state = typeof seed === 'number' ? seed >>> 0 : hashStringToSeed(seed);
    if (this.state === 0) {
      this.state = 0x9e3779b9;
    }
  }

  /** Returns a float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

/**
 * sfc32 keyed by a 128-bit (32 hex chars) secret plus a numeric label (round number, reshuffle counter, ...).
 * Same entropy + same label => same sequence (replayable for audit); without the entropy it is not
 * predictable from anything a client ever sees.
 */
export class WideRNG extends BaseRNG {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(entropyHex: string, label: number) {
    super();
    const clean = entropyHex.replace(/[^0-9a-fA-F]/g, '').padEnd(32, '0');
    const word = (i: number) => parseInt(clean.slice(i * 8, i * 8 + 8), 16) >>> 0;
    const l = label >>> 0;
    this.a = word(0) ^ Math.imul(l, 0x9e3779b1);
    this.b = word(1) ^ Math.imul(l, 0x85ebca6b);
    this.c = word(2) ^ Math.imul(l, 0xc2b2ae35);
    this.d = word(3) ^ Math.imul(l, 0x27d4eb2f);
    // Warm-up so structurally similar labels diverge immediately.
    for (let i = 0; i < 15; i++) this.next();
  }

  next(): number {
    this.a >>>= 0;
    this.b >>>= 0;
    this.c >>>= 0;
    this.d >>>= 0;
    const t = (((this.a + this.b) >>> 0) + this.d) >>> 0;
    this.d = (this.d + 1) >>> 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) >>> 0;
    this.c = ((this.c << 21) | (this.c >>> 11)) >>> 0;
    this.c = (this.c + t) >>> 0;
    return t / 4294967296;
  }
}

export function hashStringToSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
