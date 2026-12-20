export type BoxerGender = "male" | "female";

export type BoxerBodyType =
  | "lean_flyweight"
  | "welter_athletic"
  | "middleweight_balanced"
  | "heavyweight_power";

export type FightingStyle =
  | "out_boxer"
  | "slugger"
  | "swarmer"
  | "counter_puncher"
  | "boxer_puncher";

export type BoxerStance = "orthodox" | "southpaw";

export type CareerStage =
  | "Amateur"
  | "Contender"
  | "National Champion"
  | "TRC World Champion";

export type AttributeGroupKey =
  | "arms"
  | "legsFeet"
  | "torsoCore"
  | "chinHead"
  | "cardio";

export type SubAttributeKey =
  | "power"
  | "handSpeed"
  | "combinationFlow"
  | "footwork"
  | "balance"
  | "ringCraft"
  | "bodyDurability"
  | "rotationTorque"
  | "evasionSlip"
  | "chinResistance"
  | "reflexVision"
  | "composure"
  | "staminaCapacity"
  | "recoveryRate"
  | "lateRoundOutput";

export type FighterSubAttributes = Record<SubAttributeKey, number>;

export interface FighterAppearance {
  skinToneId: string;
  skinHex: string;
  facePreset: "classic" | "sculpted" | "veteran" | "sharp";
  hairId: "none" | "short" | "ponytail" | "afro" | "bob" | "mohawk" | "cornrows" | "box_braids";
  hairColor: string;
  facialHair: "none" | "stubble" | "short_beard" | "goatee";
  shortsColor: string;
  shortsAccent: string;
  glovesColor: string;
  glovesTrim: string;
  bootsColor: string;
  tattooId: "none" | "armband" | "sleeve_ink" | "chest_crest" | "back_emblem";
  entranceOutfit: "none" | "royal_robe";
}

export interface FighterCosmetics {
  glovesStyleId: string;
  shortsStyleId: string;
  bootsStyleId: string;
  hairStyleId: string;
  tattooStyleId: string;
  entranceOutfitId: string;
  ringWalkAnimId: string;
  victoryAnimId: string;
}

export interface FighterTechniqueRecord {
  techniqueId: string;
  masteryLevel: number;
  masteryXp: number;
  source: "starter" | "progression" | "shop_purchase" | "training_drill";
  unlockedAt: string;
}

export interface FighterRecord {
  id: string;
  userId: string;
  slot: 1 | 2 | 3;
  name: string;
  nickname: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  appearance: FighterAppearance;
  attributes: FighterSubAttributes;
  equippedTechniques: string[];
  ownedTechniques: FighterTechniqueRecord[];
  equippedCosmetics: FighterCosmetics;
  cosmeticInventoryRefs: string[];
  maxTechniqueSlots: 2 | 3;
  trainingPoints: number;
  trainingCredits: number;
  xp: number;
  level: number;
  careerStage: CareerStage;
  division: string;
  fightsTotal: number;
  wins: number;
  losses: number;
  draws: number;
  knockouts: number;
  tournamentsEntered: number;
  championshipsWon: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicFighterProfile {
  id: string;
  name: string;
  nickname: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  appearance: FighterAppearance;
  equippedCosmetics: FighterCosmetics;
  equippedTechniques: string[];
  attributeGroups: Record<AttributeGroupKey, number>;
  overallRating: number;
  level: number;
  careerStage: CareerStage;
  division: string;
  fightsTotal: number;
  wins: number;
  losses: number;
  draws: number;
  knockouts: number;
  knockoutPercentage: number;
  tournamentsEntered: number;
  championshipsWon: number;
  recentMatches: MatchSummary[];
}

export type CompetitionFormat =
  | "amateur"
  | "professional"
  | "open_championship"
  | "equalised_championship";

export type MatchOutcome = "win" | "loss" | "draw";
export type MatchMethod = "KO" | "TKO" | "UD" | "SD" | "MD" | "DRAW" | "DQ";

export interface MatchRoundStats {
  roundNumber: number;
  fighterPoints: number;
  opponentPoints: number;
  fighterThrown: number;
  fighterLanded: number;
  opponentThrown: number;
  opponentLanded: number;
  fighterKnockdowns: number;
  opponentKnockdowns: number;
}

export interface MatchSummary {
  id: string;
  fighterId: string;
  opponentName: string;
  opponentStyle: FightingStyle;
  opponentRating: number;
  mode: "cpu_bout" | "career_bout" | "sparring_drill" | "tournament_bout" | "online_pvp";
  competitionFormat: CompetitionFormat;
  outcome: MatchOutcome;
  method: MatchMethod;
  endedRound: number;
  endedTimeSec: number;
  roundsScheduled: number;
  landedTotal: number;
  thrownTotal: number;
  knockdownsScored: number;
  knockdownsSuffered: number;
  judgeScores: [string, string, string];
  xpAwarded: number;
  tpAwarded: number;
  rounds: MatchRoundStats[];
  completedAt: string;
}

export interface BoxingSettings {
  enabled: boolean;
  shopLivePurchasingEnabled: boolean;
  pricesEnabled: boolean;
  tournamentsEnabled: boolean;
  paidTournamentsEnabled: boolean;
  onlinePvpEnabled: boolean;
  trainingCreditPriceTrc: number;
  thirdSlotUnlockPriceTrc: number;
  rulesVersion: string;
  pricingVersion: number;
  updatedAt: string;
}

export type ShopCategory = "technique" | "development" | "cosmetic" | "animation";

export interface BoxingCatalogItem {
  id: string;
  category: ShopCategory;
  subType: string;
  name: string;
  description: string;
  priceTrc: number;
  isConsumable: boolean;
  grantAmount: number;
  payload: Record<string, unknown>;
  active: boolean;
  sortOrder: number;
}

export interface LockedFighterSnapshot {
  fighterId: string;
  name: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  format: CompetitionFormat;
  equalised: boolean;
  attributes: FighterSubAttributes;
  equippedTechniques: string[];
  lockedAt: string;
}

export interface TournamentSummary {
  id: string;
  title: string;
  format: CompetitionFormat;
  division: string;
  maxParticipants: number;
  entryFeeTrc: number;
  status: "open" | "locked" | "in_progress" | "completed" | "cancelled";
  entryCount: number;
  startsAt: string | null;
}

export interface UserInventoryItem {
  itemId: string;
  category: ShopCategory;
  quantity: number;
  metadata: Record<string, unknown>;
  acquiredAt: string;
}
