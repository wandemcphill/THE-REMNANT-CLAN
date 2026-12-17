/**
 * Server-side validation for cosmetic setup (environment, ball skin, custom ball, room config).
 * Cosmetic values can never influence an outcome; they are only clamped to known sets so storage stays clean.
 */

import {
  BALL_SKINS,
  DEFAULT_CUSTOM_BALL,
  type BallSkinId,
  type CustomBallConfig,
  type StadiumEnvironmentConfig,
  type TeamRoster,
} from "./game-types";
import { clampInt, PC_MAX_PENALTIES, PC_MAX_SHOOTERS, PC_MIN_PENALTIES, PC_MIN_SHOOTERS } from "./rules";
import { DEFAULT_USER_ROSTER } from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import type { PcRoomConfig, PcSettings } from "./types";

const HEX = /^#[0-9a-fA-F]{6}$/;
const TIMES = ["morning", "day", "night"] as const;
const SEASONS = ["summer", "winter"] as const;
const PATTERNS = ["pentagon", "star_burst", "rings"] as const;

export const DEFAULT_ENVIRONMENT: StadiumEnvironmentConfig = { timeOfDay: "day", season: "summer" };
export const DEFAULT_BALL_SKIN: BallSkinId = "classic_white";

export function sanitizeEnvironment(raw: unknown): StadiumEnvironmentConfig {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    timeOfDay: (TIMES as readonly unknown[]).includes(src.timeOfDay) ? (src.timeOfDay as StadiumEnvironmentConfig["timeOfDay"]) : DEFAULT_ENVIRONMENT.timeOfDay,
    season: (SEASONS as readonly unknown[]).includes(src.season) ? (src.season as StadiumEnvironmentConfig["season"]) : DEFAULT_ENVIRONMENT.season,
  };
}

export function sanitizeBallSkin(raw: unknown): BallSkinId {
  return BALL_SKINS.some((b) => b.id === raw) ? (raw as BallSkinId) : DEFAULT_BALL_SKIN;
}

export function sanitizeCustomBall(raw: unknown): CustomBallConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  if (src.enabled !== true) return null;
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v : fallback);
  return {
    enabled: true,
    baseHex: hex(src.baseHex, DEFAULT_CUSTOM_BALL.baseHex),
    panelHex: hex(src.panelHex, DEFAULT_CUSTOM_BALL.panelHex),
    accentHex: hex(src.accentHex, DEFAULT_CUSTOM_BALL.accentHex),
    seamHex: hex(src.seamHex, DEFAULT_CUSTOM_BALL.seamHex),
    pattern: (PATTERNS as readonly unknown[]).includes(src.pattern) ? (src.pattern as CustomBallConfig["pattern"]) : DEFAULT_CUSTOM_BALL.pattern,
  };
}

export function sanitizeRoomConfig(raw: unknown, settings: PcSettings): PcRoomConfig {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    penaltiesPerTeam: clampInt(src.penaltiesPerTeam, PC_MIN_PENALTIES, PC_MAX_PENALTIES, settings.penaltiesPerTeamDefault),
    shooterCountLimit: clampInt(src.shooterCountLimit, PC_MIN_SHOOTERS, PC_MAX_SHOOTERS, PC_MAX_SHOOTERS),
    allowSubstitutions: src.allowSubstitutions === undefined ? true : src.allowSubstitutions === true,
    environment: sanitizeEnvironment(src.environment),
    ballSkin: sanitizeBallSkin(src.ballSkin),
  };
}

export function cleanName(raw: unknown, min: number, max: number): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.replace(/[^\p{L}\p{N} .'\-_]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
  return v.length >= min ? v : null;
}

export function defaultRosterFor(displayName: string): TeamRoster {
  const base = cleanName(displayName, 2, 18) ?? "TRC";
  return { ...DEFAULT_USER_ROSTER, teamName: `${base} XI` };
}

/** Limit a roster to the room's shooter cap (1-5), keeping the designated shooter valid. */
export function capRoster(roster: TeamRoster, limit: number): TeamRoster {
  if (roster.shooters.length <= limit) return roster;
  const shooters = roster.shooters.slice(0, limit);
  const designated = shooters.some((s) => s.id === roster.designatedShooterId) ? roster.designatedShooterId : shooters[0].id;
  return { ...roster, shooters, designatedShooterId: designated };
}
