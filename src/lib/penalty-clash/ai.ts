/**
 * Seeded, deterministic computer opponent for Penalty Clash.
 *
 * Fairness contract (enforced by the function signatures, covered by tests):
 *  - The AI NEVER receives the human's unrevealed current selection.
 *  - Its only memory is the list of already-revealed attempts.
 *  - Randomness comes from the server-held match seed, never from `Math.random()`.
 */

import { DEFAULT_AI_ROSTER } from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import type {
  AIDifficulty,
  CharacterAppearance,
  PenaltyZone,
  TeamRoster,
} from "./game-types";
import { PC_MAX_SHOOTERS, PC_MIN_SHOOTERS, clampInt } from "./rules";

export const AI_DIFFICULTIES: readonly AIDifficulty[] = ["easy", "normal", "hard", "elite"];

export function isAiDifficulty(value: unknown): value is AIDifficulty {
  return typeof value === "string" && (AI_DIFFICULTIES as readonly string[]).includes(value);
}

/** 32-bit avalanche hash of (seed, index, salt). Pure and platform independent. */
export function hash32(seed: number, index: number, salt = 0): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) + Math.imul(index + 1, 0x85ebca6b) + Math.imul(salt | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

const CORNERS: readonly PenaltyZone[] = [0, 2, 6, 8];
const EDGES: readonly PenaltyZone[] = [0, 2, 3, 5, 6, 8];
const CENTRE: readonly PenaltyZone[] = [1, 4, 7];

export interface AiZoneInput {
  seed: number;
  /** Zero-based attempt index within the match. */
  attemptIndex: number;
  difficulty: AIDifficulty;
  aiRole: "shooter" | "goalkeeper";
  /** Zones the human has already had revealed while shooting (public history only). */
  revealedHumanShooterZones: readonly PenaltyZone[];
}

export function chooseAiZone(input: AiZoneInput): PenaltyZone {
  const { seed, attemptIndex, difficulty, aiRole, revealedHumanShooterZones } = input;
  const h = hash32(seed, attemptIndex, aiRole === "shooter" ? 1 : 2);

  if (aiRole === "shooter") {
    if (difficulty === "easy") {
      const pool: PenaltyZone[] = [...CENTRE, 3, 5, 6, 8];
      return pool[h % pool.length];
    }
    if (difficulty === "normal") return (h % 9) as PenaltyZone;
    if (difficulty === "hard") return EDGES[h % EDGES.length];
    const elite: PenaltyZone[] = [...CORNERS, ...CORNERS, 1, 3, 5];
    return elite[h % elite.length];
  }

  // Goalkeeper: only already-revealed shooter history may be used.
  if ((difficulty === "hard" || difficulty === "elite") && revealedHumanShooterZones.length >= 2) {
    const last = revealedHumanShooterZones[revealedHumanShooterZones.length - 1];
    const prev = revealedHumanShooterZones[revealedHumanShooterZones.length - 2];
    if (last === prev && h % 3 === 0) return last;
    if (difficulty === "elite") {
      // Elite keepers lean toward the human's most frequent historical corner.
      const counts = new Map<PenaltyZone, number>();
      for (const z of revealedHumanShooterZones) counts.set(z, (counts.get(z) ?? 0) + 1);
      let best: PenaltyZone = last;
      let bestCount = 0;
      for (const [zone, count] of counts) {
        if (count > bestCount) {
          best = zone;
          bestCount = count;
        }
      }
      if (bestCount >= 2 && h % 4 === 0) return best;
    }
  }
  if (difficulty === "easy") {
    const pool: PenaltyZone[] = [4, 7, 3, 5, 6, 8];
    return pool[h % pool.length];
  }
  return (h % 9) as PenaltyZone;
}

const AI_TEAM_NAMES = ["LAGOS ROYALS", "ABUJA TITANS", "ENUGU RANGERS", "KANO PILLARS", "IBADAN CROWN"];

/** Builds a configured computer team with 1-5 shooters and one goalkeeper. */
export function buildAiRoster(input: {
  difficulty: AIDifficulty;
  shooterCount: number;
  seed: number;
}): TeamRoster {
  const count = clampInt(input.shooterCount, PC_MIN_SHOOTERS, PC_MAX_SHOOTERS, PC_MAX_SHOOTERS);
  const shooters: CharacterAppearance[] = DEFAULT_AI_ROSTER.shooters
    .slice(0, count)
    .map((s) => ({ ...s }));
  const name = AI_TEAM_NAMES[hash32(input.seed, 0, 7) % AI_TEAM_NAMES.length];
  return {
    ...DEFAULT_AI_ROSTER,
    teamId: `ai-${input.difficulty}`,
    teamName: `${name} AI`,
    orderMode: count === 1 ? "designated" : "fixed_rotation",
    designatedShooterId: shooters[0].id,
    shooters,
    goalkeeper: { ...DEFAULT_AI_ROSTER.goalkeeper },
  };
}
