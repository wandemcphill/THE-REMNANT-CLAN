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

  async getPreferences(userId: string): Promise<{ preferences: PlayerPreferences; highestAiLevel: number }> {
    const row = await this.store.one("preferences", { userId });
    return { preferences: sanitizePreferences((row?.data ?? {}) as Record<string, unknown>), highestAiLevel: row?.highestAiLevel ?? 1 };
  }

  async updatePreferences(userId: string, patch: Record<string, unknown>): Promise<ServiceResult<{ preferences: PlayerPreferences; highestAiLevel: number }>> {
    const cur = await this.getPreferences(userId);
    const next = sanitizePreferences(patch, cur.preferences);
    let level = cur.highestAiLevel;
    if (typeof patch.highestAiLevel === "number" && Number.isInteger(patch.highestAiLevel)) {
      // Offline AI progress is cosmetic: it can only advance one level at a time, up to 20.
      level = Math.max(level, Math.min(20, Math.min(patch.highestAiLevel, level + 1)));
    }
    const row: Partial<PreferenceRow> = { userId, data: next as unknown as Record<string, unknown>, highestAiLevel: level, updatedAt: Date.now() };
    await this.store.upsert("preferences", row, ["userId"]);
    return ok({ preferences: next, highestAiLevel: level });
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
