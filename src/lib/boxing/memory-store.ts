import crypto from "node:crypto";
import {
  DEFAULT_BOXING_CATALOG,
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
  FightingStyle,
  LockedFighterSnapshot,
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

function cloneFighter(f: FighterRecord): FighterRecord {
  return structuredClone(f);
}

export class MemoryBoxingStore implements BoxingStore {
  private settings: BoxingSettings = { ...DEFAULT_BOXING_SETTINGS };
  private settingsAudit: Array<{
    id: number;
    changedBy: string | null;
    changedAt: string;
    pricingVersion: number;
    beforeState: Record<string, unknown> | null;
    afterState: Record<string, unknown>;
  }> = [];
  private catalog = new Map<string, BoxingCatalogItem>(
    DEFAULT_BOXING_CATALOG.map((item) => [item.id, structuredClone(item)]),
  );
  private fighters = new Map<string, FighterRecord>();
  private userWallets = new Map<string, number>();
  private userInventory = new Map<string, Map<string, UserInventoryItem>>();
  private paidOperations = new Map<
    string,
    { userId: string; result: PurchaseResult }
  >();
  private matches: Array<MatchSummary & { userId: string }> = [];
  private tournaments = new Map<
    string,
    {
      summary: TournamentSummary;
      entries: Map<string, { userId: string; snapshot: LockedFighterSnapshot }>;
    }
  >();

  constructor() {
    this.seedDefaultOpenTournament();
  }

  private seedDefaultOpenTournament(): void {
    const t1: TournamentSummary = {
      id: "trc-bx-open-novice",
      title: "TRC Lagos Open — Amateur Brackets",
      format: "amateur",
      division: "open",
      maxParticipants: 8,
      entryFeeTrc: 0,
      status: "open",
      entryCount: 0,
      startsAt: null,
    };
    const t2: TournamentSummary = {
      id: "trc-bx-equalised-championship",
      title: "TRC Equalised Championship Series",
      format: "equalised_championship",
      division: "open",
      maxParticipants: 16,
      entryFeeTrc: 0,
      status: "open",
      entryCount: 0,
      startsAt: null,
    };
    this.tournaments.set(t1.id, { summary: t1, entries: new Map() });
    this.tournaments.set(t2.id, { summary: t2, entries: new Map() });
  }

  /** Helper for unit tests to seed an account's ordinary spendable TRC Coin wallet. */
  seedTestWalletBalance(userId: string, balanceTrc: number): void {
    this.userWallets.set(userId, Math.max(0, balanceTrc));
  }

  getTestWalletBalance(userId: string): number {
    return this.userWallets.get(userId) ?? 0;
  }

  async getSettings(): Promise<BoxingSettings> {
    return { ...this.settings };
  }

  async updateSettings(
    adminUserId: string,
    patch: Partial<Omit<BoxingSettings, "updatedAt">>,
  ): Promise<BoxingSettings> {
    const before = { ...this.settings };
    this.settings = {
      ...this.settings,
      ...patch,
      pricingVersion: this.settings.pricingVersion + 1,
      updatedAt: new Date().toISOString(),
    };
    this.settingsAudit.unshift({
      id: this.settingsAudit.length + 1,
      changedBy: adminUserId,
      changedAt: this.settings.updatedAt,
      pricingVersion: this.settings.pricingVersion,
      beforeState: before,
      afterState: { ...this.settings },
    });
    return { ...this.settings };
  }

  async getSettingsAudit(limit = 20) {
    return this.settingsAudit.slice(0, limit);
  }

  async listCatalog(includeInactive = false): Promise<BoxingCatalogItem[]> {
    return [...this.catalog.values()]
      .filter((c) => includeInactive || c.active)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => structuredClone(c));
  }

  async updateCatalogItem(
    _adminUserId: string,
    itemId: string,
    patch: Partial<Pick<BoxingCatalogItem, "priceTrc" | "active" | "name" | "description">>,
  ): Promise<BoxingCatalogItem> {
    const existing = this.catalog.get(itemId);
    if (!existing) throw new BoxingDomainError("NOT_FOUND", "Catalog item not found.", 404);
    if (patch.priceTrc !== undefined && (!Number.isFinite(patch.priceTrc) || patch.priceTrc <= 0)) {
      throw new BoxingDomainError("INVALID_PRICE", "Price must be positive.", 400);
    }
    const updated: BoxingCatalogItem = {
      ...existing,
      ...patch,
    };
    this.catalog.set(itemId, updated);
    this.settings.pricingVersion += 1;
    return structuredClone(updated);
  }

  async listFighters(userId: string): Promise<FighterRecord[]> {
    return [...this.fighters.values()]
      .filter((f) => f.userId === userId)
      .sort((a, b) => a.slot - b.slot)
      .map(cloneFighter);
  }

  async getFighterOwned(userId: string, fighterId: string): Promise<FighterRecord | null> {
    const f = this.fighters.get(fighterId);
    if (!f) return null;
    if (f.userId !== userId) {
      throw new BoxingDomainError("FORBIDDEN", "You do not own this fighter.", 403);
    }
    return cloneFighter(f);
  }

  async getPublicFighterProfile(fighterId: string): Promise<PublicFighterProfile | null> {
    const f = this.fighters.get(fighterId);
    if (!f) return null;
    const recentMatches = this.matches
      .filter((m) => m.fighterId === fighterId)
      .slice(0, 15)
      .map(({ userId: _omit, ...summary }) => structuredClone(summary));

    return {
      id: f.id,
      name: f.name,
      nickname: f.nickname,
      gender: f.gender,
      heightCm: f.heightCm,
      bodyType: f.bodyType,
      fightingStyle: f.fightingStyle,
      stance: f.stance,
      appearance: structuredClone(f.appearance),
      equippedCosmetics: structuredClone(f.equippedCosmetics),
      equippedTechniques: [...f.equippedTechniques],
      attributeGroups: computeAttributeGroups(f.attributes),
      overallRating: computeOverallRating(f.attributes),
      level: f.level,
      careerStage: f.careerStage,
      division: f.division,
      fightsTotal: f.fightsTotal,
      wins: f.wins,
      losses: f.losses,
      draws: f.draws,
      knockouts: f.knockouts,
      knockoutPercentage:
        f.wins > 0 ? Math.round((f.knockouts / f.wins) * 1000) / 10 : 0,
      tournamentsEntered: f.tournamentsEntered,
      championshipsWon: f.championshipsWon,
      recentMatches,
    };
  }

  private assertVictoryAnimationOwnership(userId: string, victoryAnimId: string): void {
    if (victoryAnimId === "cheer_standard") return;
    const itemId = PREMIUM_VICTORY_ANIMATION_TO_SHOP_ITEM[victoryAnimId];
    if (!itemId) {
      throw new BoxingDomainError("INVALID_VICTORY_ANIMATION", "Unknown victory celebration.", 400);
    }
    const owned = this.userInventory.get(userId)?.get(itemId);
    if (!owned || owned.quantity <= 0) {
      throw new BoxingDomainError(
        "ANIMATION_NOT_OWNED",
        "Purchase this victory celebration before equipping it.",
        403,
      );
    }
  }

  private assertCosmeticOwnership(userId: string, appearance: FighterAppearance): void {
    const inv = this.userInventory.get(userId);
    const neededItems = [
      PREMIUM_HAIR_TO_SHOP_ITEM[appearance.hairId],
      PREMIUM_TATTOO_TO_SHOP_ITEM[appearance.tattooId],
      PREMIUM_ROBE_TO_SHOP_ITEM[appearance.entranceOutfit],
    ].filter(Boolean) as string[];
    for (const itemId of neededItems) {
      const owned = inv?.get(itemId);
      if (!owned || owned.quantity <= 0) {
        throw new BoxingDomainError(
          "COSMETIC_NOT_OWNED",
          `Cosmetic item ${itemId} must be unlocked in the TRC Boxing Shop before equipping.`,
          403,
        );
      }
    }
  }

  async createFighter(userId: string, input: CreateFighterInput): Promise<FighterRecord> {
    const owned = [...this.fighters.values()].filter((f) => f.userId === userId);
    if (owned.length >= MAX_SAVED_FIGHTERS) {
      throw new BoxingDomainError(
        "MAX_FIGHTERS_REACHED",
        "Maximum of 3 active saved fighters per TRC member.",
        409,
      );
    }

    const usedSlots = new Set(owned.map((f) => f.slot));
    let slot = input.slot as 1 | 2 | 3 | undefined;
    if (slot) {
      if (usedSlots.has(slot)) {
        throw new BoxingDomainError("SLOT_OCCUPIED", `Slot ${slot} is already occupied.`, 409);
      }
    } else {
      slot = ([1, 2, 3] as const).find((s) => !usedSlots.has(s));
    }
    if (!slot) {
      throw new BoxingDomainError("MAX_FIGHTERS_REACHED", "No empty fighter slot available.", 409);
    }

    const appearance = sanitizeAppearance(input.appearance, input.gender);
    this.assertCosmeticOwnership(userId, appearance);

    const now = new Date().toISOString();
    const styleStarters = FIGHTING_STYLE_INFO[input.fightingStyle].starterTechniqueIds;
    const starters = getFighterStarterTechniqueIds(input.fightingStyle);
    const attributes = buildStartingAttributes(input.fightingStyle, input.bodyType);
    const id = crypto.randomUUID();

    const record: FighterRecord = {
      id,
      userId,
      slot,
      name: input.name,
      nickname: input.nickname ?? "",
      gender: input.gender,
      heightCm: input.heightCm,
      bodyType: input.bodyType,
      fightingStyle: input.fightingStyle,
      stance: input.stance,
      appearance,
      attributes,
      equippedTechniques: [styleStarters[0], styleStarters[1]],
      ownedTechniques: starters.map((techniqueId) => ({
        techniqueId,
        masteryLevel: 1,
        masteryXp: 0,
        source: "starter",
        unlockedAt: now,
      })),
      equippedCosmetics: defaultCosmetics(appearance),
      cosmeticInventoryRefs: [],
      maxTechniqueSlots: 2,
      trainingPoints: 6,
      trainingCredits: 0,
      xp: 0,
      level: 1,
      careerStage: "Amateur",
      division: BODY_TYPE_MODIFIERS[input.bodyType].division,
      fightsTotal: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      knockouts: 0,
      tournamentsEntered: 0,
      championshipsWon: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.fighters.set(id, record);
    return cloneFighter(record);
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
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);

    if (patch.name !== undefined) {
      const n = sanitizeText(patch.name, 32);
      if (n.length < 2) throw new BoxingDomainError("INVALID_NAME", "Name too short.", 400);
      f.name = n;
    }
    if (patch.nickname !== undefined) f.nickname = sanitizeText(patch.nickname, 28);
    if (patch.stance) f.stance = patch.stance;

    // Changing fighting style preserves all previously purchased / earned technique ownership!
    if (patch.fightingStyle) f.fightingStyle = patch.fightingStyle;

    if (patch.appearance) {
      const merged = sanitizeAppearance({ ...f.appearance, ...patch.appearance }, f.gender);
      this.assertCosmeticOwnership(userId, merged);
      f.appearance = merged;
    }
    if (patch.equippedCosmetics) {
      if (patch.equippedCosmetics.victoryAnimId !== undefined) {
        this.assertVictoryAnimationOwnership(userId, patch.equippedCosmetics.victoryAnimId);
      }
      f.equippedCosmetics = { ...f.equippedCosmetics, ...patch.equippedCosmetics };
    }
    f.updatedAt = new Date().toISOString();
    return cloneFighter(f);
  }

  async deleteFighter(userId: string, fighterId: string) {
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);
    this.fighters.delete(fighterId);
    return { deleted: true as const, fighterId };
  }

  async equipTechniques(
    userId: string,
    fighterId: string,
    techniqueIds: string[],
  ): Promise<FighterRecord> {
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);

    const unique = [...new Set(techniqueIds.map((t) => sanitizeText(t, 64)).filter(Boolean))];
    if (unique.length > f.maxTechniqueSlots) {
      throw new BoxingDomainError(
        "SLOT_LIMIT_EXCEEDED",
        `This fighter only has ${f.maxTechniqueSlots} unlocked technique slots.`,
        400,
      );
    }

    const ownedSet = new Set(f.ownedTechniques.map((t) => t.techniqueId));
    for (const id of unique) {
      if (!TECHNIQUE_CATALOG[id]) {
        throw new BoxingDomainError("UNKNOWN_TECHNIQUE", `Unknown technique: ${id}`, 400);
      }
      if (!ownedSet.has(id)) {
        throw new BoxingDomainError(
          "TECHNIQUE_NOT_OWNED",
          `Cannot equip ${id}: fighter does not own this technique.`,
          403,
        );
      }
    }

    f.equippedTechniques = unique;
    f.updatedAt = new Date().toISOString();
    return cloneFighter(f);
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
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);

    const current = f.attributes[subAttribute];
    if (current + delta > MAX_ATTRIBUTE_VALUE) {
      throw new BoxingDomainError("ATTRIBUTE_CAPPED", `${subAttribute} cannot exceed ${MAX_ATTRIBUTE_VALUE}.`, 400);
    }
    const cost = calculateUpgradeCost(current, delta);
    if (!Number.isFinite(cost) || f.trainingPoints < cost) {
      throw new BoxingDomainError(
        "INSUFFICIENT_TP",
        `Need ${cost} Training Points (diminishing returns), available ${f.trainingPoints}.`,
        400,
      );
    }

    f.trainingPoints -= cost;
    f.attributes[subAttribute] = current + delta;
    f.xp += cost * 25;
    f.level = computeLevelFromXp(f.xp);
    f.careerStage = computeCareerStage(f.level, f.wins, f.championshipsWon);
    f.updatedAt = new Date().toISOString();
    return cloneFighter(f);
  }

  async convertTrainingCredits(
    userId: string,
    fighterId: string,
    creditsToSpend: number,
  ): Promise<FighterRecord> {
    const qty = Math.max(1, Math.min(50, Math.round(creditsToSpend)));
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);
    if (f.trainingCredits < qty) {
      throw new BoxingDomainError("INSUFFICIENT_CREDITS", "Not enough training credits.", 400);
    }

    f.trainingCredits -= qty;
    f.trainingPoints += qty * 5;
    f.xp += qty * 35;
    f.level = computeLevelFromXp(f.xp);
    f.careerStage = computeCareerStage(f.level, f.wins, f.championshipsWon);
    f.updatedAt = new Date().toISOString();
    return cloneFighter(f);
  }

  async unlockThirdSlotViaProgression(userId: string, fighterId: string): Promise<FighterRecord> {
    const f = this.fighters.get(fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);
    if (f.maxTechniqueSlots >= 3) {
      throw new BoxingDomainError("ALREADY_UNLOCKED", "Third technique slot already unlocked.", 400);
    }
    if (!canUnlockThirdSlotViaProgression(f)) {
      throw new BoxingDomainError(
        "PROGRESSION_LOCKED",
        "Reach Fighter Level 10 or 8 Career Wins to unlock the 3rd technique slot via progression.",
        403,
      );
    }
    f.maxTechniqueSlots = 3;
    f.updatedAt = new Date().toISOString();
    return cloneFighter(f);
  }

  async listUserInventory(userId: string): Promise<UserInventoryItem[]> {
    const inv = this.userInventory.get(userId);
    if (!inv) return [];
    return [...inv.values()].map((i) => structuredClone(i));
  }

  async purchaseCatalogItem(params: {
    userId: string;
    itemId: string;
    idempotencyKey: string;
    fighterId?: string | null;
    targetTechniqueId?: string | null;
  }): Promise<PurchaseResult> {
    const key = sanitizeText(params.idempotencyKey, 120);
    if (key.length < 8) {
      throw new BoxingDomainError("INVALID_IDEMPOTENCY_KEY", "Idempotency key required.", 400);
    }

    const existingOp = this.paidOperations.get(key);
    if (existingOp) {
      if (existingOp.userId !== params.userId) {
        throw new BoxingDomainError("IDEMPOTENCY_CONFLICT", "Idempotency key owned by another account.", 409);
      }
      return { ...existingOp.result, idempotent: true };
    }

    if (!this.settings.enabled || !this.settings.shopLivePurchasingEnabled || !this.settings.pricesEnabled) {
      throw new BoxingDomainError(
        "PURCHASING_GATED",
        "Live TRC Coin purchasing is feature-gated until transaction verification completes.",
        403,
      );
    }

    const item = this.catalog.get(params.itemId);
    if (!item || !item.active) {
      throw new BoxingDomainError("ITEM_NOT_FOUND", "Active catalog item not found.", 404);
    }

    let fighter: FighterRecord | undefined;
    if (item.category === "technique" || item.category === "development") {
      if (!params.fighterId) {
        throw new BoxingDomainError("FIGHTER_REQUIRED", "Select a fighter before purchasing.", 400);
      }
      fighter = this.fighters.get(params.fighterId);
      if (!fighter || fighter.userId !== params.userId) {
        throw new BoxingDomainError("FORBIDDEN", "Fighter not owned by your account.", 403);
      }
    }

    // Duplicate non-consumable check BEFORE debiting ordinary wallet
    if (item.category === "technique" && fighter) {
      const techId = String(item.payload.techniqueId ?? "");
      if (fighter.ownedTechniques.some((t) => t.techniqueId === techId)) {
        throw new BoxingDomainError("ALREADY_OWNED", "Fighter already owns this technique.", 409);
      }
    } else if (item.category === "cosmetic" || item.category === "animation") {
      const existingInv = this.userInventory.get(params.userId)?.get(item.id);
      if (existingInv && existingInv.quantity > 0) {
        throw new BoxingDomainError("ALREADY_OWNED", "Item already owned on this TRC account.", 409);
      }
    } else if (item.category === "development" && fighter) {
      const kind = String(item.payload.kind ?? "");
      if (kind === "unlock_third_slot" && fighter.maxTechniqueSlots >= 3) {
        throw new BoxingDomainError("ALREADY_OWNED", "Third slot already unlocked.", 409);
      }
      if (kind === "mastery_boost") {
        const t = fighter.ownedTechniques.find((x) => x.techniqueId === params.targetTechniqueId);
        if (!t || t.masteryLevel >= 5) {
          throw new BoxingDomainError("MASTERY_UNAVAILABLE", "Technique missing or already max Lv 5.", 400);
        }
      }
    }

    const available = this.userWallets.get(params.userId) ?? 0;
    if (available < item.priceTrc) {
      throw new BoxingDomainError(
        "INSUFFICIENT_BALANCE",
        `Insufficient ordinary TRC Coin balance: need ${item.priceTrc}, available ${available}.`,
        402,
      );
    }

    // Atomic debit + entitlement grant
    const remaining = Math.round((available - item.priceTrc) * 10000) / 10000;
    this.userWallets.set(params.userId, remaining);

    const now = new Date().toISOString();
    let grant: Record<string, unknown> = {};

    if (item.category === "technique" && fighter) {
      const techId = String(item.payload.techniqueId ?? "");
      fighter.ownedTechniques.push({
        techniqueId: techId,
        masteryLevel: 1,
        masteryXp: 0,
        source: "shop_purchase",
        unlockedAt: now,
      });
      grant = { granted: "technique", techniqueId: techId };
    } else if (item.category === "cosmetic" || item.category === "animation") {
      if (!this.userInventory.has(params.userId)) this.userInventory.set(params.userId, new Map());
      this.userInventory.get(params.userId)!.set(item.id, {
        itemId: item.id,
        category: item.category,
        quantity: 1,
        metadata: item.payload,
        acquiredAt: now,
      });
      grant = { granted: item.category, itemId: item.id };
    } else if (item.category === "development" && fighter) {
      const kind = String(item.payload.kind ?? "");
      if (kind === "training_credits") {
        fighter.trainingCredits += item.grantAmount;
        grant = { granted: "training_credits", amount: item.grantAmount };
      } else if (kind === "unlock_third_slot") {
        fighter.maxTechniqueSlots = 3;
        grant = { granted: "third_slot", maxTechniqueSlots: 3 };
      } else if (kind === "mastery_boost") {
        const t = fighter.ownedTechniques.find((x) => x.techniqueId === params.targetTechniqueId)!;
        t.masteryLevel = Math.min(5, t.masteryLevel + 1);
        grant = { granted: "mastery_boost", techniqueId: t.techniqueId, masteryLevel: t.masteryLevel };
      }
      fighter.updatedAt = now;
    }

    const res: PurchaseResult = {
      ok: true,
      idempotent: false,
      itemId: item.id,
      priceTrc: item.priceTrc,
      remainingTrc: remaining,
      walletTxId: crypto.randomUUID(),
      grant,
    };
    this.paidOperations.set(key, { userId: params.userId, result: res });
    return structuredClone(res);
  }

  async recordMatch(
    userId: string,
    input: RecordMatchInput,
  ): Promise<{ match: MatchSummary; fighter: FighterRecord }> {
    const f = this.fighters.get(input.fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);

    const { xp, tp } = computeServerMatchRewards(input);
    const landedTotal = input.rounds.reduce((s, r) => s + r.fighterLanded, 0);
    const thrownTotal = input.rounds.reduce((s, r) => s + r.fighterThrown, 0);
    const completedAt = new Date().toISOString();

    const match: MatchSummary = {
      id: crypto.randomUUID(),
      fighterId: f.id,
      opponentName: input.opponentName,
      opponentStyle: input.opponentStyle,
      opponentRating: input.opponentRating,
      mode: input.mode,
      competitionFormat: input.competitionFormat,
      outcome: input.outcome,
      method: input.method,
      endedRound: input.endedRound,
      endedTimeSec: input.endedTimeSec,
      roundsScheduled: input.roundsScheduled,
      landedTotal,
      thrownTotal,
      knockdownsScored: input.knockdownsScored,
      knockdownsSuffered: input.knockdownsSuffered,
      judgeScores: input.judgeScores,
      xpAwarded: xp,
      tpAwarded: tp,
      rounds: structuredClone(input.rounds),
      completedAt,
    };

    this.matches.unshift({ ...match, userId });

    f.fightsTotal += 1;
    if (input.outcome === "win") {
      f.wins += 1;
      if (input.method === "KO" || input.method === "TKO") f.knockouts += 1;
    } else if (input.outcome === "loss") {
      f.losses += 1;
    } else {
      f.draws += 1;
    }
    f.xp += xp;
    f.trainingPoints += tp;
    f.level = computeLevelFromXp(f.xp);
    f.careerStage = computeCareerStage(f.level, f.wins, f.championshipsWon);
    f.updatedAt = completedAt;

    return { match: structuredClone(match), fighter: cloneFighter(f) };
  }

  async listFighterMatches(fighterId: string, limit = 20): Promise<MatchSummary[]> {
    return this.matches
      .filter((m) => m.fighterId === fighterId)
      .slice(0, limit)
      .map(({ userId: _omit, ...summary }) => structuredClone(summary));
  }

  async listTournaments(): Promise<TournamentSummary[]> {
    return [...this.tournaments.values()].map((t) => ({ ...t.summary }));
  }

  async createTournament(params: {
    title: string;
    format: CompetitionFormat;
    division: string;
    maxParticipants: 4 | 8 | 16 | 32;
    createdBy: string | null;
  }): Promise<TournamentSummary> {
    const t: TournamentSummary = {
      id: crypto.randomUUID(),
      title: sanitizeText(params.title, 80) || "TRC Boxing Open",
      format: params.format,
      division: sanitizeText(params.division, 32) || "open",
      maxParticipants: params.maxParticipants,
      entryFeeTrc: 0,
      status: "open",
      entryCount: 0,
      startsAt: null,
    };
    this.tournaments.set(t.id, { summary: t, entries: new Map() });
    return { ...t };
  }

  async registerFighterForTournament(params: {
    userId: string;
    tournamentId: string;
    fighterId: string;
  }) {
    const entry = this.tournaments.get(params.tournamentId);
    if (!entry) throw new BoxingDomainError("NOT_FOUND", "Tournament not found.", 404);
    if (entry.summary.status !== "open") {
      throw new BoxingDomainError("TOURNAMENT_CLOSED", "Tournament registration is locked.", 409);
    }
    if (entry.summary.entryCount >= entry.summary.maxParticipants) {
      throw new BoxingDomainError("TOURNAMENT_FULL", "Tournament bracket is full.", 409);
    }
    const f = this.fighters.get(params.fighterId);
    if (!f) throw new BoxingDomainError("NOT_FOUND", "Fighter not found.", 404);
    if (f.userId !== params.userId) throw new BoxingDomainError("FORBIDDEN", "Not your fighter.", 403);
    for (const existing of entry.entries.values()) {
      if (existing.userId === params.userId) {
        throw new BoxingDomainError("ALREADY_REGISTERED", "Member already entered in this tournament.", 409);
      }
    }

    const snapshot = buildLockedTournamentSnapshot(f, entry.summary.format);
    entry.entries.set(f.id, { userId: params.userId, snapshot });
    entry.summary.entryCount = entry.entries.size;
    f.tournamentsEntered += 1;

    return {
      snapshot: structuredClone(snapshot),
      tournament: { ...entry.summary },
    };
  }
}
