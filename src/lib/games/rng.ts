import { sha256Hex } from "@/lib/arena/sha256";

/**
 * Deterministic cryptographic integer sampler using uint64 rejection sampling.
 * Mirrors TRC's raffle `sampleIndexRejectionV2` invariant so zero `Math.random()`
 * ever enters authoritative competition state.
 */
export function deriveDeterministicInt(
  seed: string,
  scope: string,
  counter: number,
  maxExclusive: number
): number {
  if (!seed.trim()) {
    throw new Error("seed is required");
  }
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1) {
    throw new Error("maxExclusive must be an integer >= 1");
  }
  if (!Number.isInteger(counter) || counter < 0) {
    throw new Error("counter must be a non-negative integer");
  }

  const maxU64 = 2n ** 64n;
  const n = BigInt(maxExclusive);
  const limit = (maxU64 / n) * n;

  for (let attempt = 0; attempt <= 128; attempt += 1) {
    const material = `${seed}|${scope}|ctr:${counter}|att:${attempt}`;
    // First 8 bytes of SHA-256, big-endian (same value as digest.readBigUInt64BE(0)).
    const val = BigInt(`0x${sha256Hex(material).slice(0, 16)}`);
    if (val < limit) {
      return Number(val % n);
    }
  }

  throw new Error("deterministic rejection sampling failed to converge");
}

/** Roll a fair 1..6 die deterministically from server commit seed + counter. */
export function deriveDeterministicRoll(
  seed: string,
  scope: string,
  counter: number
): 1 | 2 | 3 | 4 | 5 | 6 {
  return (deriveDeterministicInt(seed, scope, counter, 6) + 1) as
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6;
}
