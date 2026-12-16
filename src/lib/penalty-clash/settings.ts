/**
 * Penalty Clash pricing + feature settings (pure helpers). The database row (`trc_pc_settings`) is the source
 * of truth; these helpers parse it, compute the quote a member must explicitly confirm, and validate admin edits.
 */

import type { TournamentFormat } from "./game-types";
import { PC_RULES_VERSION } from "./rules";
import {
  PcError,
  type PcCareerModel,
  type PcPaidOperation,
  type PcQuote,
  type PcSettings,
} from "./types";

export const MAX_FEE_TRC = 1_000_000;
const CAREER_MODELS: readonly PcCareerModel[] = ["session", "challenge", "season_pass"];
const FORMATS: readonly TournamentFormat[] = ["single_elimination", "round_robin"];
const TOURNAMENT_SIZES = [2, 3, 4, 5, 6, 7, 8, 12, 16, 24, 32];

/** Safe launch defaults: product available, every price off (free), nothing wagered. */
export const DEFAULT_PC_SETTINGS: PcSettings = {
  enabled: true,
  rankedEnabled: true,
  pricesEnabled: false,
  roomFeeTrc: 0,
  tournamentFeeTrc: 0,
  careerFeeTrc: 0,
  careerModel: "session",
  seasonPassDays: 30,
  careerSessionAttempts: 10,
  tournamentSizes: [4, 8],
  tournamentFormats: ["single_elimination", "round_robin"],
  penaltiesPerTeamDefault: 5,
  maxSubstitutions: 10,
  lockTimeoutSeconds: 45,
  roomTtlMinutes: 120,
  rulesVersion: PC_RULES_VERSION,
  pricingVersion: 1,
};

/** Rows come back from PostgREST in snake_case with numerics as strings. */
export function parseSettingsRow(row: Record<string, unknown>): PcSettings {
  const num = (v: unknown, d: number) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : d;
  };
  const d = DEFAULT_PC_SETTINGS;
  return {
    enabled: row.enabled === undefined ? d.enabled : Boolean(row.enabled),
    rankedEnabled: row.ranked_enabled === undefined ? d.rankedEnabled : Boolean(row.ranked_enabled),
    pricesEnabled: row.prices_enabled === undefined ? d.pricesEnabled : Boolean(row.prices_enabled),
    roomFeeTrc: num(row.room_fee_trc, d.roomFeeTrc),
    tournamentFeeTrc: num(row.tournament_fee_trc, d.tournamentFeeTrc),
    careerFeeTrc: num(row.career_fee_trc, d.careerFeeTrc),
    careerModel: CAREER_MODELS.includes(row.career_model as PcCareerModel)
      ? (row.career_model as PcCareerModel)
      : d.careerModel,
    seasonPassDays: num(row.season_pass_days, d.seasonPassDays),
    careerSessionAttempts: num(row.career_session_attempts, d.careerSessionAttempts),
    tournamentSizes: Array.isArray(row.tournament_sizes) ? (row.tournament_sizes as unknown[]).map(Number) : d.tournamentSizes,
    tournamentFormats: Array.isArray(row.tournament_formats)
      ? ((row.tournament_formats as unknown[]).filter((f) => FORMATS.includes(f as TournamentFormat)) as TournamentFormat[])
      : d.tournamentFormats,
    penaltiesPerTeamDefault: num(row.penalties_per_team_default, d.penaltiesPerTeamDefault),
    maxSubstitutions: num(row.max_substitutions, d.maxSubstitutions),
    lockTimeoutSeconds: num(row.lock_timeout_seconds, d.lockTimeoutSeconds),
    roomTtlMinutes: num(row.room_ttl_minutes, d.roomTtlMinutes),
    rulesVersion: typeof row.rules_version === "string" ? row.rules_version : d.rulesVersion,
    pricingVersion: num(row.pricing_version, d.pricingVersion),
  };
}

export function settingsToRow(patch: Partial<PcSettings>): Record<string, unknown> {
  const m: Record<string, string> = {
    enabled: "enabled",
    rankedEnabled: "ranked_enabled",
    pricesEnabled: "prices_enabled",
    roomFeeTrc: "room_fee_trc",
    tournamentFeeTrc: "tournament_fee_trc",
    careerFeeTrc: "career_fee_trc",
    careerModel: "career_model",
    seasonPassDays: "season_pass_days",
    careerSessionAttempts: "career_session_attempts",
    tournamentSizes: "tournament_sizes",
    tournamentFormats: "tournament_formats",
    penaltiesPerTeamDefault: "penalties_per_team_default",
    maxSubstitutions: "max_substitutions",
    lockTimeoutSeconds: "lock_timeout_seconds",
    roomTtlMinutes: "room_ttl_minutes",
  };
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(m)) {
    const v = (patch as Record<string, unknown>)[k];
    if (v !== undefined) out[col] = v;
  }
  return out;
}

/** The amount a member would be charged for `operation` right now. */
export function quoteFor(
  settings: PcSettings,
  operation: PcPaidOperation,
  opts: { seasonPassActive?: boolean } = {},
): PcQuote {
  const raw =
    operation === "room" ? settings.roomFeeTrc : operation === "tournament" ? settings.tournamentFeeTrc : settings.careerFeeTrc;
  let amount = settings.pricesEnabled ? raw : 0;
  const seasonPassActive = operation === "career" && settings.careerModel === "season_pass" && amount > 0 && Boolean(opts.seasonPassActive);
  if (seasonPassActive) amount = 0;
  return {
    operation,
    amount,
    pricesEnabled: settings.pricesEnabled,
    pricingVersion: settings.pricingVersion,
    requiresConfirmation: amount > 0,
    ...(operation === "career" ? { seasonPassActive, careerModel: settings.careerModel } : {}),
  };
}

/** Validates an admin edit; throws PcError(400) on anything out of range. Unknown keys are rejected. */
export function validateSettingsPatch(input: unknown): Partial<PcSettings> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new PcError("invalid_settings", "Settings must be an object");
  const src = input as Record<string, unknown>;
  const out: Partial<PcSettings> = {};
  const allowed = new Set([
    "enabled", "rankedEnabled", "pricesEnabled", "roomFeeTrc", "tournamentFeeTrc", "careerFeeTrc", "careerModel",
    "seasonPassDays", "careerSessionAttempts", "tournamentSizes", "tournamentFormats", "penaltiesPerTeamDefault",
    "maxSubstitutions", "lockTimeoutSeconds", "roomTtlMinutes",
  ]);
  for (const k of Object.keys(src)) {
    if (!allowed.has(k)) throw new PcError("invalid_settings", `Unknown setting "${k}"`);
  }
  const bool = (k: keyof PcSettings) => {
    if (src[k] === undefined) return;
    if (typeof src[k] !== "boolean") throw new PcError("invalid_settings", `${k} must be a boolean`);
    (out as Record<string, unknown>)[k] = src[k];
  };
  const int = (k: keyof PcSettings, min: number, max: number) => {
    if (src[k] === undefined) return;
    const n = Number(src[k]);
    if (!Number.isInteger(n) || n < min || n > max) throw new PcError("invalid_settings", `${k} must be an integer ${min}-${max}`);
    (out as Record<string, unknown>)[k] = n;
  };
  const fee = (k: keyof PcSettings) => {
    if (src[k] === undefined) return;
    const n = Number(src[k]);
    if (!Number.isFinite(n) || n < 0 || n > MAX_FEE_TRC || Math.round(n * 10_000) !== n * 10_000) {
      throw new PcError("invalid_settings", `${k} must be 0-${MAX_FEE_TRC} with at most 4 decimals`);
    }
    (out as Record<string, unknown>)[k] = n;
  };
  bool("enabled");
  bool("rankedEnabled");
  bool("pricesEnabled");
  fee("roomFeeTrc");
  fee("tournamentFeeTrc");
  fee("careerFeeTrc");
  if (src.careerModel !== undefined) {
    if (!CAREER_MODELS.includes(src.careerModel as PcCareerModel)) throw new PcError("invalid_settings", "Unknown career model");
    out.careerModel = src.careerModel as PcCareerModel;
  }
  int("seasonPassDays", 1, 365);
  int("careerSessionAttempts", 3, 50);
  int("penaltiesPerTeamDefault", 1, 10);
  int("maxSubstitutions", 0, 30);
  int("lockTimeoutSeconds", 10, 300);
  int("roomTtlMinutes", 5, 1440);
  if (src.tournamentSizes !== undefined) {
    const arr = Array.isArray(src.tournamentSizes) ? src.tournamentSizes.map(Number) : [];
    if (arr.length === 0 || arr.some((n) => !TOURNAMENT_SIZES.includes(n))) {
      throw new PcError("invalid_settings", `tournamentSizes must be a non-empty subset of ${TOURNAMENT_SIZES.join(",")}`);
    }
    out.tournamentSizes = [...new Set(arr)].sort((a, b) => a - b);
  }
  if (src.tournamentFormats !== undefined) {
    const arr = Array.isArray(src.tournamentFormats) ? (src.tournamentFormats as string[]) : [];
    if (arr.length === 0 || arr.some((f) => !FORMATS.includes(f as TournamentFormat))) {
      throw new PcError("invalid_settings", "tournamentFormats must be a non-empty subset of single_elimination, round_robin");
    }
    out.tournamentFormats = [...new Set(arr)] as TournamentFormat[];
  }
  return out;
}
