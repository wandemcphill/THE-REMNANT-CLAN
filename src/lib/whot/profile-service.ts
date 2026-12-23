/**
 * Profile, preferences and saved rulesets. Identity (display name) always comes from TRC `profiles`; the game
 * never stores its own profile. Preferences are cosmetic/UX only and are sanitised field by field.
 */
import { createHash } from "node:crypto";
import { NIGERIAN_AVATAR_REGISTRY } from "@/lib/games/whot/avatars/registry";
import { CARD_THEMES } from "@/lib/games/whot/cards/catalogue";
import { parseRulesetJson } from "@/lib/games/whot/rulesets/validator";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import type { ProfileLookup } from "./matchmaking";
import { fail, ok, StoreConflictError, type PlayerStatsRow, type PreferenceRow, type SavedRulesetRow, type ServiceResult, type WhotStore } from "./types";

export const DEFAULT_AVATAR = "modern_male_young";
export const TABLE_THEMES = ["obsidian_gold", "lagos_emerald", "royal_mahogany", "heritage_indigo"] as const;
export const GRAPHICS_MODES = ["auto", "high", "balanced", "low"] as const;
const MAX_SAVED_RULESETS = 12;

export const isAvatarId = (id: unknown): id is string => typeof id === "string" && NIGERIAN_AVATAR_REGISTRY.some((a) => a.avatarId === id);
export const isCardThemeId = (id: unknown): id is string => typeof id === "string" && CARD_THEMES.some((t) => t.id === id);
export const isTableTheme = (id: unknown): id is string => typeof id === "string" && (TABLE_THEMES as readonly string[]).includes(id);

export interface PlayerPreferences {
  avatarId: string;
  cardTheme: string;
  tableTheme: string;
  soundEnabled: boolean;
  musicEnabled: boolean;
  announcerEnabled: boolean;
  reduceEffects: boolean;
  muteGifts: boolean;
  muteChat: boolean;
  graphics: (typeof GRAPHICS_MODES)[number];
}

export interface AIPracticeProgress {
  version: 1;
  level: number;
  gamesPlayed: number;
  wins: number;
  processedMatchIds: string[];
}

const MAX_AI_LEVEL = 5;

function initialAIPracticeProgress(level: number): AIPracticeProgress {
  return { version: 1, level, gamesPlayed: 0, wins: 0, processedMatchIds: [] };
}

function sanitizeAIPracticeProgress(raw: unknown, highestAiLevel: number): AIPracticeProgress {
  const base = initialAIPracticeProgress(highestAiLevel);
  if (!raw || typeof raw !== "object") return base;
  const value = raw as Record<string, unknown>;
  if (value.version !== 1) return base;
  const gamesPlayed = typeof value.gamesPlayed === "number" && Number.isFinite(value.gamesPlayed)
    ? Math.max(0, Math.min(4, Math.floor(value.gamesPlayed)))
    : 0;
  const wins = typeof value.wins === "number" && Number.isFinite(value.wins)
    ? Math.max(0, Math.min(gamesPlayed, Math.floor(value.wins)))
    : 0;
  const processedMatchIds = Array.isArray(value.processedMatchIds)
    ? value.processedMatchIds.filter((id): id is string => typeof id === "string" && id.length <= 120).slice(-128)
    : [];
  return { version: 1, level: highestAiLevel, gamesPlayed, wins, processedMatchIds };
}

export const DEFAULT_PREFERENCES: PlayerPreferences = {
  avatarId: DEFAULT_AVATAR,
  cardTheme: "classic_nigerian",
  tableTheme: "obsidian_gold",
  soundEnabled: true,
  musicEnabled: true,
  announcerEnabled: true,
  reduceEffects: false,
  muteGifts: false,
  muteChat: false,
  graphics: "auto",
};

export function sanitizePreferences(input: Record<string, unknown>, base: PlayerPreferences = DEFAULT_PREFERENCES): PlayerPreferences {
  const out = { ...base };
  if (isAvatarId(input.avatarId)) out.avatarId = input.avatarId;
  if (isCardThemeId(input.cardTheme)) out.cardTheme = input.cardTheme;
  if (isTableTheme(input.tableTheme)) out.tableTheme = input.tableTheme;
  for (const k of ["soundEnabled", "musicEnabled", "announcerEnabled", "reduceEffects", "muteGifts", "muteChat"] as const) {
    if (typeof input[k] === "boolean") out[k] = input[k] as boolean;
  }
  if (typeof input.graphics === "string" && (GRAPHICS_MODES as readonly string[]).includes(input.graphics)) out.graphics = input.graphics as PlayerPreferences["graphics"];
  return out;
}

/** Server-side custom ruleset hardening: never trust the client's flags. */
export function sanitizeCustomRuleset(raw: unknown): ServiceResult<{ ruleset: WhotRuleset }> {
  let json: string;
  try {
    json = JSON.stringify(raw);
  } catch {
    return fail(400, "INVALID_RULESET", "Ruleset is not valid JSON");
  }
  const parsed = parseRulesetJson(json);
  if (!parsed.ruleset) return fail(400, "INVALID_RULESET", parsed.error ?? "Invalid ruleset");
  const stamp = new Date().toISOString();
  const id = `CUSTOM-${createHash("sha1").update(json).digest("hex").slice(0, 12).toUpperCase()}`;
  const ruleset: WhotRuleset = {
    ...parsed.ruleset,
    id,
    version: "custom-1",
    origin: "custom",
    approvedForPaidCompetitive: false,
    lockedForTournament: false,
    createdAtUtc: stamp,
    updatedAtUtc: stamp,
  };
  return ok({ ruleset });
}

export class WhotProfileService {
  constructor(
    private readonly store: WhotStore,
    private readonly nameOf: (userId: string) => Promise<string | null>
  ) {}

  lookup: ProfileLookup = async (userId) => {
    const [name, prefs] = await Promise.all([this.nameOf(userId), this.store.one("preferences", { userId })]);
    const avatar = prefs?.data?.avatarId;
    return { displayName: (name ?? "Player").slice(0, 40), avatarId: isAvatarId(avatar) ? avatar : DEFAULT_AVATAR };
  };

  async getPreferences(userId: string): Promise<{ preferences: PlayerPreferences; highestAiLevel: number; aiPracticeProgress: AIPracticeProgress }> {
    const row = await this.store.one("preferences", { userId });
    const data = (row?.data ?? {}) as Record<string, unknown>;
    const progressVersion = (data.aiPracticeProgress as Record<string, unknown> | undefined)?.version;
    const highestAiLevel = progressVersion === 1
      ? Math.max(1, Math.min(MAX_AI_LEVEL, row?.highestAiLevel ?? 1))
      : 1;
    return {
      preferences: sanitizePreferences(data),
      highestAiLevel,
      aiPracticeProgress: sanitizeAIPracticeProgress(data.aiPracticeProgress, highestAiLevel),
    };
  }

  async updatePreferences(userId: string, patch: Record<string, unknown>): Promise<ServiceResult<{ preferences: PlayerPreferences; highestAiLevel: number; aiPracticeProgress: AIPracticeProgress }>> {
    // Compare-and-set prevents a simultaneous preferences update from overwriting a just-recorded game result.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const existing = await this.store.one("preferences", { userId });
      const currentData = (existing?.data ?? {}) as Record<string, unknown>;
      const progressVersion = (currentData.aiPracticeProgress as Record<string, unknown> | undefined)?.version;
      const level = progressVersion === 1
        ? Math.max(1, Math.min(MAX_AI_LEVEL, existing?.highestAiLevel ?? 1))
        : 1;
      const next = sanitizePreferences(patch, sanitizePreferences(currentData));
      // Unlocks are awarded only by recordPracticeResult after a completed five-game challenge.
      // A preferences PATCH can never grant AI difficulty levels.
      const progress = sanitizeAIPracticeProgress(currentData.aiPracticeProgress, level);
      const updatedAt = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
      const row: Partial<PreferenceRow> = {
        userId,
        data: { ...next, aiPracticeProgress: progress } as unknown as Record<string, unknown>,
        highestAiLevel: level,
        updatedAt,
      };
      if (existing) {
        const changed = await this.store.update("preferences", { userId, updatedAt: existing.updatedAt }, row);
        if (changed.length === 0) continue;
      } else {
        try {
          await this.store.insert("preferences", row);
        } catch (error) {
          if (error instanceof StoreConflictError) continue;
          throw error;
        }
      }
      return ok({ preferences: next, highestAiLevel: level, aiPracticeProgress: progress });
    }
    return fail(409, "PROFILE_BUSY", "Your WHOT preferences changed at the same time. Please try again.");
  }

  /** Records one completed free practice match; each match id can count only once. */
  async recordPracticeResult(
    userId: string,
    input: { level: number; won: boolean; matchId: string },
  ): Promise<ServiceResult<{ highestAiLevel: number; aiPracticeProgress: AIPracticeProgress; promoted: boolean; challengeReset: boolean; replayed: boolean }>> {
    if (!Number.isInteger(input.level) || input.level < 1 || input.level > MAX_AI_LEVEL) {
      return fail(400, "INVALID_LEVEL", "Practice level must be between 1 and 5");
    }
    if (typeof input.won !== "boolean" || typeof input.matchId !== "string" || input.matchId.trim().length < 1 || input.matchId.length > 120) {
      return fail(400, "INVALID_RESULT", "A completed practice result is required");
    }
    // Compare-and-set makes match result recording idempotent even if the client retries or two results arrive together.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const existing = await this.store.one("preferences", { userId });
      const data = (existing?.data ?? {}) as Record<string, unknown>;
      const progressVersion = (data.aiPracticeProgress as Record<string, unknown> | undefined)?.version;
      const highestAiLevel = progressVersion === 1
        ? Math.max(1, Math.min(MAX_AI_LEVEL, existing?.highestAiLevel ?? 1))
        : 1;
      let progress = sanitizeAIPracticeProgress(data.aiPracticeProgress, highestAiLevel);
      if (progress.processedMatchIds.includes(input.matchId)) {
        return ok({ highestAiLevel, aiPracticeProgress: progress, promoted: false, challengeReset: false, replayed: true });
      }
      if (input.level !== highestAiLevel) {
        return fail(409, "LEVEL_NOT_CURRENT", "Only matches at your currently unlocked level count toward the next level");
      }
      // Master has no further qualification level; matches remain free and unrestricted.
      if (highestAiLevel === MAX_AI_LEVEL) {
        return ok({ highestAiLevel, aiPracticeProgress: progress, promoted: false, challengeReset: false, replayed: false });
      }

      const gamesPlayed = progress.gamesPlayed + 1;
      const wins = progress.wins + (input.won ? 1 : 0);
      const processedMatchIds = [...progress.processedMatchIds, input.matchId].slice(-128);
      let nextLevel = highestAiLevel;
      let promoted = false;
      let challengeReset = false;
      if (gamesPlayed >= 5) {
        if (wins >= 3) {
          nextLevel = Math.min(MAX_AI_LEVEL, highestAiLevel + 1);
          promoted = nextLevel > highestAiLevel;
        } else {
          challengeReset = true;
        }
        progress = { version: 1, level: nextLevel, gamesPlayed: 0, wins: 0, processedMatchIds };
      } else {
        progress = { version: 1, level: highestAiLevel, gamesPlayed, wins, processedMatchIds };
      }
      const preferences = sanitizePreferences(data);
      const updatedAt = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
      const row: Partial<PreferenceRow> = {
        userId,
        data: { ...preferences, aiPracticeProgress: progress },
        highestAiLevel: nextLevel,
        updatedAt,
      };
      if (existing) {
        const changed = await this.store.update("preferences", { userId, updatedAt: existing.updatedAt }, row);
        if (changed.length === 0) continue;
      } else {
        try {
          await this.store.insert("preferences", row);
        } catch (error) {
          if (error instanceof StoreConflictError) continue;
          throw error;
        }
      }
      return ok({ highestAiLevel: nextLevel, aiPracticeProgress: progress, promoted, challengeReset, replayed: false });
    }
    return fail(409, "PROFILE_BUSY", "Your WHOT progress changed at the same time. Please retry this match result.");
  }

  async stats(userId: string): Promise<PlayerStatsRow | null> {
    return this.store.one("playerStats", { userId });
  }

  async listRulesets(userId: string): Promise<SavedRulesetRow[]> {
    return this.store.select("savedRulesets", { userId }, { order: ["createdAt", "desc"], limit: MAX_SAVED_RULESETS });
  }

  async saveRuleset(userId: string, name: unknown, raw: unknown): Promise<ServiceResult<{ saved: SavedRulesetRow }>> {
    const nm = typeof name === "string" ? name.trim().slice(0, 60) : "";
    if (nm.length < 1) return fail(400, "INVALID_NAME", "Give the ruleset a name");
    const clean = sanitizeCustomRuleset(raw);
    if (!clean.ok) return clean;
    if ((await this.store.count("savedRulesets", { userId })) >= MAX_SAVED_RULESETS) {
      return fail(409, "LIMIT", `You can keep up to ${MAX_SAVED_RULESETS} saved rulesets`);
    }
    try {
      const saved = await this.store.insert("savedRulesets", { userId, name: nm, ruleset: clean.ruleset, createdAt: Date.now() });
      return ok({ saved });
    } catch (err) {
      if (err instanceof StoreConflictError) return fail(409, "DUPLICATE", "You already have a ruleset with that name");
      throw err;
    }
  }

  async deleteRuleset(userId: string, id: string): Promise<ServiceResult> {
    const n = await this.store.remove("savedRulesets", { id, userId });
    return n > 0 ? ok({}) : fail(404, "NOT_FOUND", "Ruleset not found");
  }
}
