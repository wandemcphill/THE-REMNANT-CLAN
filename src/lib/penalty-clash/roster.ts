/**
 * Server-side roster sanitisation. A roster arrives from an untrusted client; only validated,
 * cosmetic-and-technique fields are ever stored. Height and skin tone are purely cosmetic:
 * competitive goalkeeper reach and hit-boxes are defined by the rules config, never by roster data.
 */

import {
  clampHeightCm,
  sanitizeCharacterName,
  type PlayerBodyBuild,
  type CharacterAppearance,
  type DominantFoot,
  type JerseyPattern,
  type RunUpStyle,
  type ShooterOrderMode,
  type ShotTechnique,
  type TeamRoster,
} from "./game-types";
import { PC_MAX_SHOOTERS, PC_MIN_SHOOTERS } from "./rules";

const HEX = /^#[0-9a-fA-F]{6}$/;

const RUN_UPS: readonly RunUpStyle[] = [
  "classic",
  "short_quick",
  "angled",
  "stutter_step",
  "stop_and_go",
  "long_accelerating",
  "slow_deliberate",
];
const TECHNIQUES: readonly ShotTechnique[] = [
  "panenka",
  "power",
  "placed",
  "low_driven",
  "finesse",
  "delayed_chip",
];
const ORDER_MODES: readonly ShooterOrderMode[] = ["designated", "fixed_rotation", "manual"];
const FEET: readonly DominantFoot[] = ["left", "right"];
const PATTERNS: readonly JerseyPattern[] = [
  "solid",
  "vertical_stripes",
  "horizontal_hoops",
  "diagonal_sash",
  "chevron",
  "half_split",
];
const BUILDS: readonly PlayerBodyBuild[] = ["lean", "athletic", "powerful"];

export class RosterValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RosterValidationError";
  }
}

function hex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value) ? value.toUpperCase() : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function safeId(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  return cleaned.length >= 1 ? cleaned : fallback;
}

export function sanitizeAppearance(
  raw: unknown,
  fallbackId: string,
  base: CharacterAppearance,
): CharacterAppearance {
  const src = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const displayName = sanitizeCharacterName(
    typeof src.displayName === "string" ? src.displayName : "",
    base.displayName,
  );
  const squad = Number(src.squadNumber);
  const heightRaw = Number(src.heightCm);
  return {
    id: safeId(src.id, fallbackId),
    displayName,
    shortTag:
      typeof src.shortTag === "string" && /^[A-Za-z0-9]{2,4}$/.test(src.shortTag)
        ? src.shortTag.toUpperCase()
        : displayName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || base.shortTag,
    squadNumber: Number.isInteger(squad) && squad >= 1 && squad <= 99 ? squad : base.squadNumber,
    skinToneHex: hex(src.skinToneHex, base.skinToneHex),
    hairHex: hex(src.hairHex, base.hairHex),
    heightCm: Number.isFinite(heightRaw) ? clampHeightCm(heightRaw) : base.heightCm,
    shirtHex: hex(src.shirtHex, base.shirtHex),
    shirtSecondaryHex: hex(src.shirtSecondaryHex, base.shirtSecondaryHex ?? base.socksHex),
    jerseyPattern: oneOf(src.jerseyPattern, PATTERNS, base.jerseyPattern ?? "solid"),
    bodyBuild: oneOf(src.bodyBuild, BUILDS, (base.bodyBuild as PlayerBodyBuild) ?? "athletic"),
    shortsHex: hex(src.shortsHex, base.shortsHex),
    socksHex: hex(src.socksHex, base.socksHex),
    bootsHex: hex(src.bootsHex, base.bootsHex),
    gloveHex: hex(src.gloveHex, base.gloveHex ?? "#F4F7FA"),
    dominantFoot: oneOf(src.dominantFoot, FEET, base.dominantFoot),
    runUpStyle: oneOf(src.runUpStyle, RUN_UPS, base.runUpStyle),
    shotTechnique: oneOf(src.shotTechnique, TECHNIQUES, base.shotTechnique),
  };
}

/**
 * Validates and normalises an untrusted roster. Throws `RosterValidationError` when the
 * structure is unusable (not 1-5 shooters, no goalkeeper, duplicate ids).
 */
export function sanitizeRoster(raw: unknown, base: TeamRoster): TeamRoster {
  if (typeof raw !== "object" || raw === null) {
    throw new RosterValidationError("Roster is required");
  }
  const src = raw as Record<string, unknown>;
  const shootersRaw = Array.isArray(src.shooters) ? src.shooters : [];
  if (shootersRaw.length < PC_MIN_SHOOTERS || shootersRaw.length > PC_MAX_SHOOTERS) {
    throw new RosterValidationError(
      `A team needs ${PC_MIN_SHOOTERS}-${PC_MAX_SHOOTERS} shooters (received ${shootersRaw.length})`,
    );
  }
  if (typeof src.goalkeeper !== "object" || src.goalkeeper === null) {
    throw new RosterValidationError("A team needs exactly one goalkeeper");
  }

  const seen = new Set<string>();
  const shooters = shootersRaw.map((s, i) => {
    const fallback = base.shooters[i % base.shooters.length];
    const sanitized = sanitizeAppearance(s, `shooter-${i + 1}`, fallback);
    if (seen.has(sanitized.id)) {
      throw new RosterValidationError(`Duplicate shooter id "${sanitized.id}"`);
    }
    seen.add(sanitized.id);
    return sanitized;
  });
  const goalkeeper = sanitizeAppearance(src.goalkeeper, "keeper-1", base.goalkeeper);
  if (seen.has(goalkeeper.id)) {
    goalkeeper.id = `${goalkeeper.id}-gk`;
  }

  const orderMode = oneOf(src.orderMode, ORDER_MODES, base.orderMode);
  const designatedRaw = safeId(src.designatedShooterId, shooters[0].id);
  const designatedShooterId = shooters.some((s) => s.id === designatedRaw)
    ? designatedRaw
    : shooters[0].id;

  const teamNameRaw = typeof src.teamName === "string" ? src.teamName : "";
  const teamName = sanitizeCharacterName(teamNameRaw, base.teamName).slice(0, 18);

  return {
    teamId: safeId(src.teamId, base.teamId),
    teamName,
    shooters,
    goalkeeper,
    orderMode,
    designatedShooterId,
  };
}
