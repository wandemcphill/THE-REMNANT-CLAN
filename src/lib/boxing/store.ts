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

export interface PurchaseResult {
  ok: true;
  idempotent: boolean;
  itemId: string;
  priceTrc: number;
  remainingTrc: number;
  walletTxId: string | null;
  grant: Record<string, unknown>;
}

export interface BoxingStore {
  getSettings(): Promise<BoxingSettings>;
  updateSettings(
    adminUserId: string,
    patch: Partial<Omit<BoxingSettings, "updatedAt">>,
  ): Promise<BoxingSettings>;
  getSettingsAudit(limit?: number): Promise<
    Array<{
      id: number;
      changedBy: string | null;
      changedAt: string;
      pricingVersion: number;
      beforeState: Record<string, unknown> | null;
      afterState: Record<string, unknown>;
    }>
  >;

  listCatalog(includeInactive?: boolean): Promise<BoxingCatalogItem[]>;
  updateCatalogItem(
    adminUserId: string,
    itemId: string,
    patch: Partial<Pick<BoxingCatalogItem, "priceTrc" | "active" | "name" | "description">>,
  ): Promise<BoxingCatalogItem>;

  listFighters(userId: string): Promise<FighterRecord[]>;
  getFighterOwned(userId: string, fighterId: string): Promise<FighterRecord | null>;
  getPublicFighterProfile(fighterId: string): Promise<PublicFighterProfile | null>;
  createFighter(userId: string, input: CreateFighterInput): Promise<FighterRecord>;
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
  ): Promise<FighterRecord>;
  deleteFighter(userId: string, fighterId: string): Promise<{ deleted: true; fighterId: string }>;

  equipTechniques(
    userId: string,
    fighterId: string,
    techniqueIds: string[],
  ): Promise<FighterRecord>;

  trainAttribute(
    userId: string,
    fighterId: string,
    subAttribute: SubAttributeKey,
    pointsToAdd?: number,
  ): Promise<FighterRecord>;

  convertTrainingCredits(
    userId: string,
    fighterId: string,
    creditsToSpend: number,
  ): Promise<FighterRecord>;

  unlockThirdSlotViaProgression(userId: string, fighterId: string): Promise<FighterRecord>;

  listUserInventory(userId: string): Promise<UserInventoryItem[]>;

  purchaseCatalogItem(params: {
    userId: string;
    itemId: string;
    idempotencyKey: string;
    fighterId?: string | null;
    targetTechniqueId?: string | null;
  }): Promise<PurchaseResult>;

  recordMatch(
    userId: string,
    input: RecordMatchInput,
  ): Promise<{ match: MatchSummary; fighter: FighterRecord }>;

  listFighterMatches(fighterId: string, limit?: number): Promise<MatchSummary[]>;

  listTournaments(): Promise<TournamentSummary[]>;
  createTournament(params: {
    title: string;
    format: CompetitionFormat;
    division: string;
    maxParticipants: 4 | 8 | 16 | 32;
    createdBy: string | null;
  }): Promise<TournamentSummary>;
  registerFighterForTournament(params: {
    userId: string;
    tournamentId: string;
    fighterId: string;
  }): Promise<{ snapshot: LockedFighterSnapshot; tournament: TournamentSummary }>;
}
