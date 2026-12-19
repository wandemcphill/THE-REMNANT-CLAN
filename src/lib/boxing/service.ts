import { MemoryBoxingStore } from "./memory-store";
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
import type { CreateFighterInput, RecordMatchInput } from "./validation";

export class BoxingService {
  constructor(readonly store: BoxingStore) {}

  getSettings(): Promise<BoxingSettings> {
    return this.store.getSettings();
  }

  updateSettings(
    adminUserId: string,
    patch: Partial<Omit<BoxingSettings, "updatedAt">>,
  ): Promise<BoxingSettings> {
    return this.store.updateSettings(adminUserId, patch);
  }

  getSettingsAudit(limit?: number) {
    return this.store.getSettingsAudit(limit);
  }

  listCatalog(includeInactive?: boolean): Promise<BoxingCatalogItem[]> {
    return this.store.listCatalog(includeInactive);
  }

  updateCatalogItem(
    adminUserId: string,
    itemId: string,
    patch: Partial<Pick<BoxingCatalogItem, "priceTrc" | "active" | "name" | "description">>,
  ): Promise<BoxingCatalogItem> {
    return this.store.updateCatalogItem(adminUserId, itemId, patch);
  }

  listFighters(userId: string): Promise<FighterRecord[]> {
    return this.store.listFighters(userId);
  }

  getFighterOwned(userId: string, fighterId: string): Promise<FighterRecord | null> {
    return this.store.getFighterOwned(userId, fighterId);
  }

  getPublicFighterProfile(fighterId: string): Promise<PublicFighterProfile | null> {
    return this.store.getPublicFighterProfile(fighterId);
  }

  createFighter(userId: string, input: CreateFighterInput): Promise<FighterRecord> {
    return this.store.createFighter(userId, input);
  }

  updateFighterProfile(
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
    return this.store.updateFighterProfile(userId, fighterId, patch);
  }

  deleteFighter(userId: string, fighterId: string) {
    return this.store.deleteFighter(userId, fighterId);
  }

  equipTechniques(
    userId: string,
    fighterId: string,
    techniqueIds: string[],
  ): Promise<FighterRecord> {
    return this.store.equipTechniques(userId, fighterId, techniqueIds);
  }

  trainAttribute(
    userId: string,
    fighterId: string,
    subAttribute: SubAttributeKey,
    pointsToAdd?: number,
  ): Promise<FighterRecord> {
    return this.store.trainAttribute(userId, fighterId, subAttribute, pointsToAdd);
  }

  convertTrainingCredits(
    userId: string,
    fighterId: string,
    creditsToSpend: number,
  ): Promise<FighterRecord> {
    return this.store.convertTrainingCredits(userId, fighterId, creditsToSpend);
  }

  unlockThirdSlotViaProgression(userId: string, fighterId: string): Promise<FighterRecord> {
    return this.store.unlockThirdSlotViaProgression(userId, fighterId);
  }

  listUserInventory(userId: string): Promise<UserInventoryItem[]> {
    return this.store.listUserInventory(userId);
  }

  purchaseCatalogItem(params: {
    userId: string;
    itemId: string;
    idempotencyKey: string;
    fighterId?: string | null;
    targetTechniqueId?: string | null;
  }): Promise<PurchaseResult> {
    return this.store.purchaseCatalogItem(params);
  }

  recordMatch(
    userId: string,
    input: RecordMatchInput,
  ): Promise<{ match: MatchSummary; fighter: FighterRecord }> {
    return this.store.recordMatch(userId, input);
  }

  listFighterMatches(fighterId: string, limit?: number): Promise<MatchSummary[]> {
    return this.store.listFighterMatches(fighterId, limit);
  }

  listTournaments(): Promise<TournamentSummary[]> {
    return this.store.listTournaments();
  }

  createTournament(params: {
    title: string;
    format: CompetitionFormat;
    division: string;
    maxParticipants: 4 | 8 | 16 | 32;
    createdBy: string | null;
  }): Promise<TournamentSummary> {
    return this.store.createTournament(params);
  }

  registerFighterForTournament(params: {
    userId: string;
    tournamentId: string;
    fighterId: string;
  }): Promise<{ snapshot: LockedFighterSnapshot; tournament: TournamentSummary }> {
    return this.store.registerFighterForTournament(params);
  }
}

export function createMemoryBoxingService(): {
  service: BoxingService;
  store: MemoryBoxingStore;
} {
  const store = new MemoryBoxingStore();
  return { service: new BoxingService(store), store };
}
