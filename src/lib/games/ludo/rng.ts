import { randomBytes } from "node:crypto";
import { deriveDeterministicInt } from "@/lib/games/rng";

/**
 * Dice authority. Online dice are derived from a per-match secret seed that never leaves the server
 * (HMAC-free SHA-256 rejection sampling, the same primitive used by TRC raffles) plus a monotonic
 * counter. This makes every roll unbiased, impossible for a client to predict or choose, auditable
 * after the match (the seed is revealed in the audit record once the match ends) and idempotent:
 * replaying the same action number yields the same dice instead of re-rolling.
 */

export function newMatchSeed(): string {
  return randomBytes(32).toString("hex");
}

/** Roll `count` dice for the roll that will become action number `actionSeq`. */
export function rollDiceFromSeed(seed: string, matchId: string, actionSeq: number, count: number): number[] {
  const dice: number[] = [];
  for (let i = 0; i < count; i += 1) {
    dice.push(deriveDeterministicInt(seed, `ludo:${matchId}`, actionSeq * 4 + i, 6) + 1);
  }
  return dice;
}

/** Small seeded PRNG (mulberry32) used ONLY for computer-opponent tie-breaking and tests, never for dice. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
