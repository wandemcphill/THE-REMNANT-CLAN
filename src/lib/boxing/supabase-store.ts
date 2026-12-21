import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_BOXING_SETTINGS,
  PREMIUM_HAIR_TO_SHOP_ITEM,
  PREMIUM_ROBE_TO_SHOP_ITEM,
  PREMIUM_TATTOO_TO_SHOP_ITEM,
  PREMIUM_VICTORY_ANIMATION_TO_SHOP_ITEM,
} from "./catalog";
import { BoxingDomainError } from "./errors";
import {
  BODY_TYPE_MODIFIERS,
  FIGHTING_STYLE_INFO,
  MAX_ATTRIBUTE_VALUE,
  MAX_SAVED_FIGHTERS,
  TECHNIQUE_CATALOG,
  buildLockedTournamentSnapshot,
  buildStartingAttributes,
  calculateUpgradeCost,
  canUnlockThirdSlotViaProgression,
  computeAttributeGroups,
  computeCareerStage,
  computeLevelFromXp,
  computeOverallRating,
  getFighterStarterTechniqueIds,
} from "./rules";
import type { BoxingStore, PurchaseResult } from "./store";
import type {
  BoxingCatalogItem,
  BoxingSettings,
  BoxerStance,
  CompetitionFormat,
  FighterAppearance,
  FighterCosmetics,
  FighterRecord,
  FighterTechniqueRecord,
  FightingStyle,
  MatchRoundStats,
  MatchSummary,
  PublicFighterProfile,
  SubAttributeKey,
  TournamentSummary,
  UserInventoryItem,
} from "./types";
import {
  ALLOWED_SUB_ATTRIBUTES,
  computeServerMatchRewards,
  defaultCosmetics,
  sanitizeAppearance,
  sanitizeText,
  type CreateFighterInput,
  type RecordMatchInput,
} from "./validation";

function mapSettingsRow(row: Record<string, unknown> | null): BoxingSettings {
  if (!row) return { ...DEFAULT_BOXING_SETTINGS };
  return {
    enabled: Boolean(row.enabled ?? true),
    shopLivePurchasingEnabled: Boolean(row.shop_live_purchasing_enabled ?? false),
    pricesEnabled: Boolean(row.prices_enabled ?? false),
    tournamentsEnabled: Boolean(row.tournaments_enabled ?? true),
    paidTournamentsEnabled: Boolean(row.paid_tournaments_enabled ?? false),
    onlinePvpEnabled: Boolean(row.online_pvp_enabled ?? false),
    trainingCreditPriceTrc: Number(row.training_credit_price_trc ?? 5),
    thirdSlotUnlockPriceTrc: Number(row.third_slot_unlock_price_trc ?? 40),
    rulesVersion: String(row.rules_version ?? "trc-boxing-v1.0"),
    pricingVersion: Number(row.pricing_version ?? 1),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapCatalogRow(row: Record<string, unknown>): BoxingCatalogItem {
  return {
    id: String(row.id),
    category: row.category as BoxingCatalogItem["category"],
    subType: String(row.sub_type),
    name: String(row.name),
    description: String(row.description),
    priceTrc: Number(row.price_trc),
    isConsumable: Boolean(row.is_consumable),
    grantAmount: Number(row.grant_amount ?? 1),
    payload: (row.payload as Record<string, unknown>) ?? {},
    active: Boolean(row.active),
    sortOrder: Number(row.sort_order ?? 100),
  };
}

function mapMatchRow(
  row: Record<string, unknown>,
  rounds: MatchRoundStats[],
): MatchSummary {
  const judges = Array.isArray(row.judge_scores) ? row.judge_scores : ["30-27", "29-28", "30-27"];
  return {
    id: String(row.id),
    fighterId: String(row.fighter_id),
    opponentName: String(row.opponent_name),
    opponentStyle: row.opponent_style as FightingStyle,
    opponentRating: Number(row.opponent_rating),
    mode: row.mode as MatchSummary["mode"],
    competitionFormat: row.competition_format as CompetitionFormat,
    outcome: row.outcome as MatchSummary["outcome"],
    method: row.method as MatchSummary["method"],
    endedRound: Number(row.ended_round),
    endedTimeSec: Number(row.ended_time_sec),
    roundsScheduled: Number(row.rounds_scheduled),
    landedTotal: Number(row.landed_total ?? 0),
    thrownTotal: Number(row.thrown_total ?? 0),
    knockdownsScored: Number(row.knockdowns_scored ?? 0),
    knockdownsSuffered: Number(row.knockdowns_suffered ?? 0),
    judgeScores: [String(judges[0] ?? ""), String(judges[1] ?? ""), String(judges[2] ?? "")],
    xpAwarded: Number(row.xp_awarded ?? 0),
    tpAwarded: Number(row.tp_awarded ?? 0),
    rounds,
    completedAt: String(row.completed_at),
  };
}

export class SupabaseBoxingStore implements BoxingStore {
  constructor(private readonly db: SupabaseClient) {}

  private throwDbError(error: { code?: string; message?: string }, fallback: string): never {
    const msg = error.message ?? fallback;
    if (msg.includes("TRC_BX_MAX_FIGHTERS")) {
      throw new BoxingDomainError("MAX_FIGHTERS_REACHED", msg, 409);
    }
    if (msg.includes("TRC_BX_PURCHASING_GATED")) {
      throw new BoxingDomainError("PURCHASING_GATED", msg, 403);
    }
    if (msg.includes("TRC_BX_INSUFFICIENT_BALANCE")) {
      throw new BoxingDomainError("INSUFFICIENT_BALANCE", msg, 402);
    }
    if (msg.includes("TRC_BX_ALREADY_OWNED")) {
      throw new BoxingDomainError("ALREADY_OWNED", msg, 409);
    }
    if (msg.includes("TRC_BX_IDEMPOTENCY_CONFLICT")) {
      throw new BoxingDomainError("IDEMPOTENCY_CONFLICT", msg, 409);
    }
    if (msg.includes("TRC_BX_FIGHTER_FORBIDDEN")) {
      throw new BoxingDomainError("FORBIDDEN", msg, 403);
    }
    if (error.code === "23505") {
      throw new BoxingDomainError("CONFLICT", msg, 409);
    }
    throw new BoxingDomainError("DB_ERROR", msg, 400);
  }

  private async hydrateFighters(rows: Record<string, unknown>[]): Promise<FighterRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => String(r.id));
    const { data: techRows } = await this.db
      .from("trc_bx_fighter_techniques")
      .select("fighter_id, technique_id, mastery_level, mastery_xp, source, unlocked_at")
      .in("fighter_id", ids);

    const techByFighter = new Map<string, FighterTechniqueRecord[]>();
    for (const tr of techRows ?? []) {
      const fid = String(tr.fighter_id);
      if (!techByFighter.has(fid)) techByFighter.set(fid, []);
      techByFighter.get(fid)!.push({
        techniqueId: String(tr.technique_id),
        masteryLevel: Number(tr.mastery_level),
        masteryXp: Number(tr.mastery_xp),
        source: tr.source as FighterTechniqueRecord["source"],
        unlockedAt: String(tr.unlocked_at),
      });
    }

    return rows.map((r) => {
      const id = String(r.id);
      const gender = r.gender as FighterRecord["gender"];
      const appearance = sanitizeAppearance(r.appearance as Partial<FighterAppearance>, gender);
      return {
        id,
        userId: String(r.user_id),
        slot: Number(r.slot) as 1 | 2 | 3,
        name: String(r.name),
        nickname: String(r.nickname ?? ""),
        gender,
        heightCm: Number(r.height_cm),
        bodyType: r.body_type as FighterRecord["bodyType"],
        fightingStyle: r.fighting_style as FightingStyle,
        stance: (r.stance as BoxerStance) ?? "orthodox",
        appearance,
        attributes: r.attributes as FighterRecord["attributes"],
        equippedTechniques: Array.isArray(r.equipped_techniques)
          ? (r.equipped_techniques as string[])
          : [],
        ownedTechniques: techByFighter.get(id) ?? [],
        equippedCosmetics:
          (r.equipped_cosmetics as FighterCosmetics) ?? defaultCosmetics(appearance),
        cosmeticInventoryRefs: [],
        maxTechniqueSlots: (Number(r.max_technique_slots ?? 2) === 3 ? 3 : 2) as 2 | 3,
        trainingPoints: Number(r.training_points ?? 0),
        trainingCredits: Number(r.training_credits ?? 0),
        xp: Number(r.xp ?? 0),
        level: Number(r.level ?? 1),
        careerStage: r.career_stage as FighterRecord["careerStage"],
        division: String(r.division ?? "Welterweight"),
        fightsTotal: Number(r.fights_total ?? 0),
        wins: Number(r.wins ?? 0),
        losses: Number(r.losses ?? 0),
        draws: Number(r.draws ?? 0),
        knockouts: Number(r.knockouts ?? 0),
        tournamentsEntered: Number(r.tournaments_entered ?? 0),
        championshipsWon: Number(r.championships_won ?? 0),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });
  }

  async getSettings(): Promise<BoxingSettings> {
    const { data, error } = await this.db
      .from("trc_bx_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    if (error) this.throwDbError(error, "Failed loading boxing settings.");
    return mapSettingsRow(data as Record<string, unknown> | null);
  }

  async updateSettings(
    adminUserId: string,
    patch: Partial<Omit<BoxingSettings, "updatedAt">>,
  ): Promise<BoxingSettings> {
    const current = await this.getSettings();
    const { data, error } = await this.db
      .from("trc_bx_settings")
      .update({
        enabled: patch.enabled ?? current.enabled,
        shop_live_purchasing_enabled:
          patch.shopLivePurchasingEnabled ?? current.shopLivePurchasingEnabled,
        prices_enabled: patch.pricesEnabled ?? current.pricesEnabled,
        tournaments_enabled: patch.tournamentsEnabled ?? current.tournamentsEnabled,
        paid_tournaments_enabled:
          patch.paidTournamentsEnabled ?? current.paidTournamentsEnabled,
        online_pvp_enabled: patch.onlinePvpEnabled ?? current.onlinePvpEnabled,
        training_credit_price_trc:
          patch.trainingCreditPriceTrc ?? current.trainingCreditPriceTrc,
        third_slot_unlock_price_trc:
          patch.thirdSlotUnlockPriceTrc ?? current.thirdSlotUnlockPriceTrc,
        pricing_version: current.pricingVersion + 1,
        updated_by: adminUserId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();
    if (error) this.throwDbError(error, "Failed updating boxing settings.");
    return mapSettingsRow(data as Record<string, unknown>);
  }

  async getSettingsAudit(limit = 20) {
    const { data, error } = await this.db
      .from("trc_bx_settings_audit")
      .select("id, changed_by, changed_at, pricing_version, before_state, after_state")
      .order("id", { ascending: false })
      .limit(limit);
    if (error) this.throwDbError(error, "Failed reading settings audit.");
    return (data ?? []).map((r) => ({
      id: Number(r.id),
      changedBy: r.changed_by ? String(r.changed_by) : null,
      changedAt: String(r.changed_at),
      pricingVersion: Number(r.pricing_version),
      beforeState: (r.before_state as Record<string, unknown>) ?? null,
      afterState: (r.after_state as Record<string, unknown>) ?? {},
    }));
  }

  async listCatalog(includeInactive = false): Promise<BoxingCatalogItem[]> {
    let query = this.db
      .from("trc_bx_catalog_items")
      .select("*")
      .order("sort_order", { ascending: true });
    if (!includeInactive) query = query.eq("active", true);
    const { data, error } = await query;
    if (error) this.throwDbError(error, "Failed loading boxing shop catalog.");
    return (data ?? []).map((row) => mapCatalogRow(row as Record<string, unknown>));
  }

  async updateCatalogItem(
    adminUserId: string,
    itemId: string,
    patch: Partial<Pick<BoxingCatalogItem, "priceTrc" | "active" | "name" | "description">>,
  ): Promise<BoxingCatalogItem> {
    if (patch.priceTrc !== undefined && (!Number.isFinite(patch.priceTrc) || patch.priceTrc <= 0)) {
      throw new BoxingDomainError("INVALID_PRICE", "Price must be positive.", 400);
    }
    const updateData: Record<string, unknown> = {
      updated_by: adminUserId,
      updated_at: new Date().toISOString(),
    };
    if (patch.priceTrc !== undefined) updateData.price_trc = patch.priceTrc;
    if (patch.active !== undefined) updateData.active = patch.active;
    if (patch.name !== undefined) updateData.name = sanitizeText(patch.name, 64);
    if (patch.description !== undefined) updateData.description = sanitizeText(patch.description, 240);

    const { data, error } = await this.db
      .from("trc_bx_catalog_items")
      .update(updateData)
      .eq("id", itemId)
      .select("*")
      .maybeSingle();
    if (error) this.throwDbError(error, "Failed updating catalog item.");
    if (!data) throw new BoxingDomainError("NOT_FOUND", "Catalog item not found.", 404);
    return mapCatalogRow(data as Record<string, unknown>);
  }

  async listFighters(userId: string): Promise<FighterRecord[]> {
    const { data, error } = await this.db
      .from("trc_bx_fighters")
      .select("*")
      .eq("user_id", userId)
      .eq("is_archived", false)
      .order("slot", { ascending: true });
    if (error) this.throwDbError(error, "Failed loading fighters.");
    return this.hydrateFighters((data ?? []) as Record<string, unknown>[]);
  }

  async getFighterOwned(userId: string, fighterId: string): Promise<FighterRecord | null> {
    const { data, error } = await this.db
      .from("trc_bx_fighters")
      .select("*")
      .eq("id", fighterId)
      .eq("is_archived", false)
      .maybeSingle();
    if (error) this.throwDbError(error, "Failed loading fighter.");
    if (!data) return null;
    if (String(data.user_id) !== userId) {
      throw new BoxingDomainError("FORBIDDEN", "You do not own this fighter.", 403);
    }
    const hydrated = await this.hydrateFighters([data as Record<string, unknown>]);
    return hydrated[0] ?? null;
  }

  async getPublicFighterProfile(fighterId: string): Promise<PublicFighterProfile | null> {
    const { data, error } = await this.db
      .from("trc_bx_fighters")
      .select(
        "id, name, nickname, gender, height_cm, body_type, fighting_style, stance, appearance, attributes, equipped_techniques, equipped_cosmetics, level, career_stage, division, fights_total, wins, losses, draws, knockouts, tournaments_entered, championships_won",
      )
      .eq("id", fighterId)
      .eq("is_archived", false)
      .maybeSingle();
    if (error) this.throwDbError(error, "Failed loading public fighter profile.");
    if (!data) return null;

    const recentMatches = await this.listFighterMatches(fighterId, 12);
    const attrs = data.attributes as FighterRecord["attributes"];
    const wins = Number(data.wins ?? 0);
    const knockouts = Number(data.knockouts ?? 0);

    return {
      id: String(data.id),
      name: String(data.name),
      nickname: String(data.nickname ?? ""),
      gender: data.gender as FighterRecord["gender"],
      heightCm: Number(data.height_cm),
      bodyType: data.body_type as FighterRecord["bodyType"],
      fightingStyle: data.fighting_style as FightingStyle,
      stance: data.stance as BoxerStance,
      appearance: sanitizeAppearance(
        data.appearance as Partial<FighterAppearance>,
        data.gender as FighterRecord["gender"],
      ),
      equippedCosmetics:
        (data.equipped_cosmetics as FighterCosmetics) ??
        defaultCosmetics(
          sanitizeAppearance(
            data.appearance as Partial<FighterAppearance>,
            data.gender as FighterRecord["gender"],
          ),
        ),
      equippedTechniques: Array.isArray(data.equipped_techniques)
        ? (data.equipped_techniques as string[])
        : [],
      attributeGroups: computeAttributeGroups(attrs),
      overallRating: computeOverallRating(attrs),
      level: Number(data.level ?? 1),
      careerStage: data.career_stage as FighterRecord["careerStage"],
      division: String(data.division ?? "Welterweight"),
      fightsTotal: Number(data.fights_total ?? 0),
      wins,
      losses: Number(data.losses ?? 0),
      draws: Number(data.draws ?? 0),
      knockouts,
      knockoutPercentage: wins > 0 ? Math.round((knockouts / wins) * 1000) / 10 : 0,
      tournamentsEntered: Number(data.tournaments_entered ?? 0),
      championshipsWon: Number(data.championships_won ?? 0),
      recentMatches,
    };
  }

  private async assertVictoryAnimationOwnership(userId: string, victoryAnimId: string): Promise<void> {
    if (victoryAnimId === "cheer_standard") return;
    const itemId = PREMIUM_VICTORY_ANIMATION_TO_SHOP_ITEM[victoryAnimId];
    if (!itemId) {
      throw new BoxingDomainError("INVALID_VICTORY_ANIMATION", "Unknown victory celebration.", 400);
    }
    const { data, error } = await this.db
      .from("trc_bx_user_inventory")
      .select("item_id, quantity")
      .eq("user_id", userId)
      .eq("item_id", itemId)
      .maybeSingle();
    if (error) this.throwDbError(error, "Failed verifying celebration inventory.");
    if (!data || Number(data.quantity) <= 0) {
      throw new BoxingDomainError(
        "ANIMATION_NOT_OWNED",
        "Purchase this victory celebration before equipping it.",
        403,
      );
    }
  }

  private async assertCosmeticOwnership(
    userId: string,
    appearance: FighterAppearance,
  ): Promise<void> {
    const neededItems = [
      PREMIUM_HAIR_TO_SHOP_ITEM[appearance.hairId],
      PREMIUM_TATTOO_TO_SHOP_ITEM[appearance.tattooId],
      PREMIUM_ROBE_TO_SHOP_ITEM[appearance.entranceOutfit],
    ].filter(Boolean) as string[];
    if (neededItems.length === 0) return;

    const { data, error } = await this.db
      .from("trc_bx_user_inventory")
      .select("item_id, quantity")
      .eq("user_id", userId)
      .in("item_id", neededItems);
    if (error) this.throwDbError(error, "Failed verifying cosmetic inventory.");
    const owned = new Set(
      (data ?? []).filter((r) => Number(r.quantity) > 0).map((r) => String(r.item_id)),
    );
    for (const itemId of neededItems) {
      if (!owned.has(itemId)) {
        throw new BoxingDomainError(
          "COSMETIC_NOT_OWNED",
          `Cosmetic item ${itemId} must be purchased before equipping.`,
          403,
        );
      }
    }
  }

  async createFighter(userId: string, input: CreateFighterInput): Promise<FighterRecord> {
    const existing = await this.listFighters(userId);
    if (existing.length >= MAX_SAVED_FIGHTERS) {
      throw new BoxingDomainError(
        "MAX_FIGHTERS_REACHED",
        "Each TRC member may own at most 3 saved fighters.",
        409,
      );
    }

    const usedSlots = new Set(existing.map((f) => f.slot));
    const slot = input.slot
      ? (usedSlots.has(input.slot as 1 | 2 | 3)
          ? (() => {
              throw new BoxingDomainError("SLOT_OCCUPIED", `Slot ${input.slot} already occupied.`, 409);
            })()
          : (input.slot as 1 | 2 | 3))
      : ([1, 2, 3] as const).find((s) => !usedSlots.has(s));

    if (!slot) {
      throw new BoxingDomainError("MAX_FIGHTERS_REACHED", "No available fighter slot.", 409);
    }

    const appearance = sanitizeAppearance(input.appearance, input.gender);
    await this.assertCosmeticOwnership(userId, appearance);

    const styleStarters = FIGHTING_STYLE_INFO[input.fightingStyle].starterTechniqueIds;
    const starters = getFighterStarterTechniqueIds(input.fightingStyle);
    const attributes = buildStartingAttributes(input.fightingStyle, input.bodyType);
    const cosmetics = defaultCosmetics(appearance);

    const { data: inserted, error } = await this.db
      .from("trc_bx_fighters")
      .insert({
        user_id: userId,
        slot,
        name: input.name,
        nickname: input.nickname ?? "",
        gender: input.gender,
        height_cm: input.heightCm,
        body_type: input.bodyType,
        fighting_style: input.fightingStyle,
        stance: input.stance,
        appearance,
        attributes,
        equipped_techniques: [styleStarters[0], styleStarters[1]],
        equipped_cosmetics: cosmetics,
        max_technique_slots: 2,
        training_points: 6,
        division: BODY_TYPE_MODIFIERS[input.bodyType].division,
      })
      .select("*")
      .single();
    if (error) this.throwDbError(error, "Failed creating fighter.");

    const fighterId = String(inserted.id);
    const { error: techErr } = await this.db.from("trc_bx_fighter_techniques").insert(
      starters.map((techniqueId) => ({
        fighter_id: fighterId,
        user_id: userId,
        technique_id: techniqueId,
        mastery_level: 1,
        source: "starter",
      })),
    );
    if (techErr) this.throwDbError(techErr, "Failed granting starter techniques.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async updateFighterProfile(
    userId: string,
    fighterId: string,
    patch: {
      name?: string;
      nickname?: string;
      fightingStyle?: FightingStyle;
      stance?: BoxerStance;
      appearance?: Partial<FighterAppearance>;
      equippedCosmetics?: Partial<FighterCosmetics>;
    },
  ): Promise<FighterRecord> {
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) {
      const clean = sanitizeText(patch.name, 32);
      if (clean.length < 2) throw new BoxingDomainError("INVALID_NAME", "Name too short.", 400);
      updates.name = clean;
    }
    if (patch.nickname !== undefined) updates.nickname = sanitizeText(patch.nickname, 28);
    if (patch.fightingStyle) updates.fighting_style = patch.fightingStyle;
    if (patch.stance) updates.stance = patch.stance;

    if (patch.appearance) {
      const merged = sanitizeAppearance({ ...f.appearance, ...patch.appearance }, f.gender);
      await this.assertCosmeticOwnership(userId, merged);
      updates.appearance = merged;
    }
    if (patch.equippedCosmetics) {
      if (patch.equippedCosmetics.victoryAnimId !== undefined) {
        await this.assertVictoryAnimationOwnership(userId, patch.equippedCosmetics.victoryAnimId);
      }
      updates.equipped_cosmetics = { ...f.equippedCosmetics, ...patch.equippedCosmetics };
    }

    const { error } = await this.db
      .from("trc_bx_fighters")
      .update(updates)
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed updating fighter.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async deleteFighter(userId: string, fighterId: string) {
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const { error } = await this.db
      .from("trc_bx_fighters")
      .delete()
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed deleting fighter.");
    return { deleted: true as const, fighterId };
  }

  async equipTechniques(
    userId: string,
    fighterId: string,
    techniqueIds: string[],
  ): Promise<FighterRecord> {
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const unique = [...new Set(techniqueIds.map((t) => sanitizeText(t, 64)).filter(Boolean))];
    if (unique.length > f.maxTechniqueSlots) {
      throw new BoxingDomainError(
        "SLOT_LIMIT_EXCEEDED",
        `Max ${f.maxTechniqueSlots} techniques may be equipped.`,
        400,
      );
    }
    const ownedSet = new Set(f.ownedTechniques.map((t) => t.techniqueId));
    for (const id of unique) {
      if (!TECHNIQUE_CATALOG[id]) {
        throw new BoxingDomainError("UNKNOWN_TECHNIQUE", `Unknown technique: ${id}`, 400);
      }
      if (!ownedSet.has(id)) {
        throw new BoxingDomainError("TECHNIQUE_NOT_OWNED", `Fighter does not own ${id}.`, 403);
      }
    }

    const { error } = await this.db
      .from("trc_bx_fighters")
      .update({ equipped_techniques: unique, updated_at: new Date().toISOString() })
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed equipping techniques.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async trainAttribute(
    userId: string,
    fighterId: string,
    subAttribute: SubAttributeKey,
    pointsToAdd = 1,
  ): Promise<FighterRecord> {
    if (!ALLOWED_SUB_ATTRIBUTES.includes(subAttribute)) {
      throw new BoxingDomainError("INVALID_ATTRIBUTE", "Unknown attribute key.", 400);
    }
    const delta = Math.max(1, Math.min(10, Math.round(pointsToAdd)));
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const current = f.attributes[subAttribute];
    if (current + delta > MAX_ATTRIBUTE_VALUE) {
      throw new BoxingDomainError("ATTRIBUTE_CAPPED", `${subAttribute} capped at 100.`, 400);
    }
    const cost = calculateUpgradeCost(current, delta);
    if (!Number.isFinite(cost) || f.trainingPoints < cost) {
      throw new BoxingDomainError(
        "INSUFFICIENT_TP",
        `Need ${cost} Training Points, available ${f.trainingPoints}.`,
        400,
      );
    }

    const nextAttrs = { ...f.attributes, [subAttribute]: current + delta };
    const nextXp = f.xp + cost * 25;
    const nextLevel = computeLevelFromXp(nextXp);
    const nextStage = computeCareerStage(nextLevel, f.wins, f.championshipsWon);

    const { error } = await this.db
      .from("trc_bx_fighters")
      .update({
        attributes: nextAttrs,
        training_points: f.trainingPoints - cost,
        xp: nextXp,
        level: nextLevel,
        career_stage: nextStage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed saving attribute training.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async convertTrainingCredits(
    userId: string,
    fighterId: string,
    creditsToSpend: number,
  ): Promise<FighterRecord> {
    const qty = Math.max(1, Math.min(50, Math.round(creditsToSpend)));
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.trainingCredits < qty) {
      throw new BoxingDomainError("INSUFFICIENT_CREDITS", "Not enough training credits.", 400);
    }

    const nextXp = f.xp + qty * 35;
    const nextLevel = computeLevelFromXp(nextXp);
    const nextStage = computeCareerStage(nextLevel, f.wins, f.championshipsWon);

    const { error } = await this.db
      .from("trc_bx_fighters")
      .update({
        training_credits: f.trainingCredits - qty,
        training_points: f.trainingPoints + qty * 5,
        xp: nextXp,
        level: nextLevel,
        career_stage: nextStage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed converting training credits.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async unlockThirdSlotViaProgression(userId: string, fighterId: string): Promise<FighterRecord> {
    const f = await this.getFighterOwned(userId, fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.maxTechniqueSlots >= 3) {
      throw new BoxingDomainError("ALREADY_UNLOCKED", "Third technique slot already unlocked.", 400);
    }
    if (!canUnlockThirdSlotViaProgression(f)) {
      throw new BoxingDomainError(
        "PROGRESSION_LOCKED",
        "Reach Level 10 or 8 Wins to unlock the 3rd slot via progression.",
        403,
      );
    }
    const { error } = await this.db
      .from("trc_bx_fighters")
      .update({ max_technique_slots: 3, updated_at: new Date().toISOString() })
      .eq("id", fighterId)
      .eq("user_id", userId);
    if (error) this.throwDbError(error, "Failed unlocking third technique slot.");

    return (await this.getFighterOwned(userId, fighterId))!;
  }

  async listUserInventory(userId: string): Promise<UserInventoryItem[]> {
    const { data, error } = await this.db
      .from("trc_bx_user_inventory")
      .select("item_id, category, quantity, metadata, acquired_at")
      .eq("user_id", userId)
      .gt("quantity", 0);
    if (error) this.throwDbError(error, "Failed loading user inventory.");
    return (data ?? []).map((r) => ({
      itemId: String(r.item_id),
      category: r.category as UserInventoryItem["category"],
      quantity: Number(r.quantity),
      metadata: (r.metadata as Record<string, unknown>) ?? {},
      acquiredAt: String(r.acquired_at),
    }));
  }

  async purchaseCatalogItem(params: {
    userId: string;
    itemId: string;
    idempotencyKey: string;
    fighterId?: string | null;
    targetTechniqueId?: string | null;
  }): Promise<PurchaseResult> {
    const { data, error } = await this.db.rpc("trc_bx_purchase_item", {
      p_user_id: params.userId,
      p_item_id: params.itemId,
      p_idempotency_key: params.idempotencyKey,
      p_fighter_id: params.fighterId ?? null,
      p_target_technique_id: params.targetTechniqueId ?? null,
    });
    if (error) this.throwDbError(error, "Shop purchase failed.");
    const res = data as Record<string, unknown>;
    return {
      ok: true,
      idempotent: Boolean(res.idempotent),
      itemId: String(res.item_id ?? params.itemId),
      priceTrc: Number(res.price_trc ?? 0),
      remainingTrc: Number(res.remaining_trc ?? 0),
      walletTxId: res.wallet_tx_id ? String(res.wallet_tx_id) : null,
      grant: (res.grant as Record<string, unknown>) ?? {},
    };
  }

  async recordMatch(
    userId: string,
    input: RecordMatchInput,
  ): Promise<{ match: MatchSummary; fighter: FighterRecord }> {
    const f = await this.getFighterOwned(userId, input.fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const { xp, tp } = computeServerMatchRewards(input);
    const landedTotal = input.rounds.reduce((s, r) => s + r.fighterLanded, 0);
    const thrownTotal = input.rounds.reduce((s, r) => s + r.fighterThrown, 0);

    const { data: insertedMatch, error: mErr } = await this.db
      .from("trc_bx_matches")
      .insert({
        fighter_id: f.id,
        user_id: userId,
        opponent_name: input.opponentName,
        opponent_style: input.opponentStyle,
        opponent_rating: input.opponentRating,
        mode: input.mode,
        competition_format: input.competitionFormat,
        fighter_snapshot: {
          fightingStyle: f.fightingStyle,
          stance: f.stance,
          attributes: f.attributes,
          equippedTechniques: f.equippedTechniques,
        },
        outcome: input.outcome,
        method: input.method,
        ended_round: input.endedRound,
        ended_time_sec: input.endedTimeSec,
        rounds_scheduled: input.roundsScheduled,
        landed_total: landedTotal,
        thrown_total: thrownTotal,
        knockdowns_scored: input.knockdownsScored,
        knockdowns_suffered: input.knockdownsSuffered,
        judge_scores: input.judgeScores,
        xp_awarded: xp,
        tp_awarded: tp,
      })
      .select("*")
      .single();
    if (mErr) this.throwDbError(mErr, "Failed recording match result.");

    const matchId = String(insertedMatch.id);
    const { error: rErr } = await this.db.from("trc_bx_match_rounds").insert(
      input.rounds.map((r) => ({
        match_id: matchId,
        round_number: r.roundNumber,
        fighter_points: r.fighterPoints,
        opponent_points: r.opponentPoints,
        fighter_thrown: r.fighterThrown,
        fighter_landed: r.fighterLanded,
        opponent_thrown: r.opponentThrown,
        opponent_landed: r.opponentLanded,
        fighter_knockdowns: r.fighterKnockdowns,
        opponent_knockdowns: r.opponentKnockdowns,
      })),
    );
    if (rErr) this.throwDbError(rErr, "Failed recording round stats.");

    const nextWins = f.wins + (input.outcome === "win" ? 1 : 0);
    const nextLosses = f.losses + (input.outcome === "loss" ? 1 : 0);
    const nextDraws = f.draws + (input.outcome === "draw" ? 1 : 0);
    const nextKo =
      f.knockouts + (input.outcome === "win" && (input.method === "KO" || input.method === "TKO") ? 1 : 0);
    const nextXp = f.xp + xp;
    const nextLevel = computeLevelFromXp(nextXp);
    const nextStage = computeCareerStage(nextLevel, nextWins, f.championshipsWon);

    const { error: uErr } = await this.db
      .from("trc_bx_fighters")
      .update({
        fights_total: f.fightsTotal + 1,
        wins: nextWins,
        losses: nextLosses,
        draws: nextDraws,
        knockouts: nextKo,
        xp: nextXp,
        training_points: f.trainingPoints + tp,
        level: nextLevel,
        career_stage: nextStage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", f.id)
      .eq("user_id", userId);
    if (uErr) this.throwDbError(uErr, "Failed updating fighter record.");

    const match = mapMatchRow(insertedMatch as Record<string, unknown>, input.rounds);
    const fighter = (await this.getFighterOwned(userId, f.id))!;
    return { match, fighter };
  }

  async listFighterMatches(fighterId: string, limit = 20): Promise<MatchSummary[]> {
    const { data: matchRows, error } = await this.db
      .from("trc_bx_matches")
      .select("*")
      .eq("fighter_id", fighterId)
      .order("completed_at", { ascending: false })
      .limit(limit);
    if (error) this.throwDbError(error, "Failed loading fighter matches.");
    if (!matchRows || matchRows.length === 0) return [];

    const matchIds = matchRows.map((m) => String(m.id));
    const { data: roundRows } = await this.db
      .from("trc_bx_match_rounds")
      .select("*")
      .in("match_id", matchIds)
      .order("round_number", { ascending: true });

    const byMatch = new Map<string, MatchRoundStats[]>();
    for (const r of roundRows ?? []) {
      const mid = String(r.match_id);
      if (!byMatch.has(mid)) byMatch.set(mid, []);
      byMatch.get(mid)!.push({
        roundNumber: Number(r.round_number),
        fighterPoints: Number(r.fighter_points),
        opponentPoints: Number(r.opponent_points),
        fighterThrown: Number(r.fighter_thrown),
        fighterLanded: Number(r.fighter_landed),
        opponentThrown: Number(r.opponent_thrown),
        opponentLanded: Number(r.opponent_landed),
        fighterKnockdowns: Number(r.fighter_knockdowns),
        opponentKnockdowns: Number(r.opponent_knockdowns),
      });
    }

    return matchRows.map((row) =>
      mapMatchRow(row as Record<string, unknown>, byMatch.get(String(row.id)) ?? []),
    );
  }

  async listTournaments(): Promise<TournamentSummary[]> {
    const { data: tRows, error } = await this.db
      .from("trc_bx_tournaments")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) this.throwDbError(error, "Failed listing tournaments.");
    const rows = tRows ?? [];
    if (rows.length === 0) return [];

    const ids = rows.map((r) => String(r.id));
    const { data: entryRows } = await this.db
      .from("trc_bx_tournament_entries")
      .select("tournament_id")
      .in("tournament_id", ids);

    const counts = new Map<string, number>();
    for (const e of entryRows ?? []) {
      const tid = String(e.tournament_id);
      counts.set(tid, (counts.get(tid) ?? 0) + 1);
    }

    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      format: r.format as CompetitionFormat,
      division: String(r.division),
      maxParticipants: Number(r.max_participants),
      entryFeeTrc: Number(r.entry_fee_trc ?? 0),
      status: r.status as TournamentSummary["status"],
      entryCount: counts.get(String(r.id)) ?? 0,
      startsAt: r.starts_at ? String(r.starts_at) : null,
    }));
  }

  async createTournament(params: {
    title: string;
    format: CompetitionFormat;
    division: string;
    maxParticipants: 4 | 8 | 16 | 32;
    createdBy: string | null;
  }): Promise<TournamentSummary> {
    const { data, error } = await this.db
      .from("trc_bx_tournaments")
      .insert({
        title: sanitizeText(params.title, 80),
        format: params.format,
        division: sanitizeText(params.division, 32) || "open",
        max_participants: params.maxParticipants,
        entry_fee_trc: 0,
        status: "open",
        created_by: params.createdBy,
      })
      .select("*")
      .single();
    if (error) this.throwDbError(error, "Failed creating tournament.");
    return {
      id: String(data.id),
      title: String(data.title),
      format: data.format as CompetitionFormat,
      division: String(data.division),
      maxParticipants: Number(data.max_participants),
      entryFeeTrc: 0,
      status: data.status as TournamentSummary["status"],
      entryCount: 0,
      startsAt: null,
    };
  }

  async registerFighterForTournament(params: {
    userId: string;
    tournamentId: string;
    fighterId: string;
  }) {
    const { data: tRow, error: tErr } = await this.db
      .from("trc_bx_tournaments")
      .select("*")
      .eq("id", params.tournamentId)
      .maybeSingle();
    if (tErr) this.throwDbError(tErr, "Failed loading tournament.");
    if (!tRow) throw new BoxingDomainError("NOT_FOUND", "Tournament not found.", 404);
    if (tRow.status !== "open") {
      throw new BoxingDomainError("TOURNAMENT_CLOSED", "Tournament registration is closed.", 409);
    }

    const fighter = await this.getFighterOwned(params.userId, params.fighterId);
    if (!fighter) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);

    const snapshot = buildLockedTournamentSnapshot(fighter, tRow.format as CompetitionFormat);
    const { error: eErr } = await this.db.from("trc_bx_tournament_entries").insert({
      tournament_id: params.tournamentId,
      fighter_id: params.fighterId,
      user_id: params.userId,
      locked_fighter_snapshot: snapshot,
    });
    if (eErr) this.throwDbError(eErr, "Failed registering fighter for tournament.");

    await this.db
      .from("trc_bx_fighters")
      .update({ tournaments_entered: fighter.tournamentsEntered + 1 })
      .eq("id", fighter.id)
      .eq("user_id", params.userId);

    const list = await this.listTournaments();
    const updatedTournament = list.find((x) => x.id === params.tournamentId)!;
    return { snapshot, tournament: updatedTournament };
  }
}
