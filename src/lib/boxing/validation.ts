import { BODY_TYPE_MODIFIERS } from "./rules";
import type {
  BoxerBodyType,
  BoxerGender,
  BoxerStance,
  CompetitionFormat,
  FighterAppearance,
  FighterCosmetics,
  FightingStyle,
  MatchMethod,
  MatchOutcome,
  MatchRoundStats,
  SubAttributeKey,
} from "./types";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const ALLOWED_GENDERS: readonly BoxerGender[] = ["male", "female"];
export const ALLOWED_BODY_TYPES: readonly BoxerBodyType[] = [
  "lean_flyweight",
  "welter_athletic",
  "middleweight_balanced",
  "heavyweight_power",
];
export const ALLOWED_STYLES: readonly FightingStyle[] = [
  "out_boxer",
  "slugger",
  "swarmer",
  "counter_puncher",
  "boxer_puncher",
];
export const ALLOWED_STANCES: readonly BoxerStance[] = ["orthodox", "southpaw"];

export const SKIN_TONES = [
  { id: "deep_espresso", label: "Deep Espresso", hex: "#5a3423" },
  { id: "rich_ebony", label: "Rich Mahogany", hex: "#74452e" },
  { id: "bronze_warm", label: "Warm Bronze", hex: "#9b6444" },
  { id: "amber_tan", label: "Golden Tan", hex: "#bf8860" },
  { id: "olive_sand", label: "Olive Sand", hex: "#d4a684" },
  { id: "light_ivory", label: "Light Ivory", hex: "#e9c4ae" },
] as const;

export const ALLOWED_SUB_ATTRIBUTES: readonly SubAttributeKey[] = [
  "power",
  "handSpeed",
  "combinationFlow",
  "footwork",
  "balance",
  "ringCraft",
  "bodyDurability",
  "rotationTorque",
  "evasionSlip",
  "chinResistance",
  "reflexVision",
  "composure",
  "staminaCapacity",
  "recoveryRate",
  "lateRoundOutput",
];

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, maxLen);
}

export function sanitizeHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

export function sanitizeAppearance(
  raw: Partial<FighterAppearance> | undefined,
  gender: BoxerGender,
): FighterAppearance {
  const skinMatch = SKIN_TONES.find((t) => t.id === raw?.skinToneId) ?? SKIN_TONES[1];
  const validHairs = ["none", "short", "ponytail", "afro", "bob", "mohawk", "cornrows", "box_braids"] as const;
  const hairId = validHairs.includes(raw?.hairId as (typeof validHairs)[number])
    ? (raw!.hairId as FighterAppearance["hairId"])
    : gender === "female"
      ? "ponytail"
      : "short";

  const validFace = ["classic", "sculpted", "veteran", "sharp"] as const;
  const facePreset = validFace.includes(raw?.facePreset as (typeof validFace)[number])
    ? (raw!.facePreset as FighterAppearance["facePreset"])
    : "classic";

  const validFacialHair = ["none", "stubble", "short_beard", "goatee"] as const;
  const facialHair =
    gender === "female"
      ? "none"
      : validFacialHair.includes(raw?.facialHair as (typeof validFacialHair)[number])
        ? (raw!.facialHair as FighterAppearance["facialHair"])
        : "none";

  const validTattoos = ["none", "armband", "sleeve_ink", "chest_crest", "back_emblem"] as const;
  const tattooId = validTattoos.includes(raw?.tattooId as (typeof validTattoos)[number])
    ? (raw!.tattooId as FighterAppearance["tattooId"])
    : "none";

  return {
    skinToneId: skinMatch.id,
    skinHex: skinMatch.hex,
    facePreset,
    hairId,
    hairColor: sanitizeHex(raw?.hairColor, "#1d1917"),
    facialHair,
    shortsColor: sanitizeHex(raw?.shortsColor, "#1d4ed8"),
    shortsAccent: sanitizeHex(raw?.shortsAccent, "#facc15"),
    glovesColor: sanitizeHex(raw?.glovesColor, "#b91c1c"),
    glovesTrim: sanitizeHex(raw?.glovesTrim, "#f8fafc"),
    bootsColor: sanitizeHex(raw?.bootsColor, "#18181b"),
    tattooId,
    entranceOutfit: raw?.entranceOutfit === "royal_robe" ? "royal_robe" : "none",
  };
}

export function defaultCosmetics(appearance: FighterAppearance): FighterCosmetics {
  return {
    glovesStyleId: "starter_pro",
    shortsStyleId: "starter_trunks",
    bootsStyleId: "starter_boots",
    hairStyleId: appearance.hairId,
    tattooStyleId: appearance.tattooId,
    entranceOutfitId: appearance.entranceOutfit,
    ringWalkAnimId: "walk_standard",
    victoryAnimId: "cheer_standard",
  };
}

export interface CreateFighterInput {
  slot?: number;
  name: string;
  nickname?: string;
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  appearance?: Partial<FighterAppearance>;
}

export function validateCreateFighterInput(body: Record<string, unknown>):
  | { ok: true; data: CreateFighterInput }
  | { ok: false; error: string } {
  const name = sanitizeText(body.name, 32);
  if (name.length < 2) {
    return { ok: false, error: "Fighter name must be at least 2 characters." };
  }
  const nickname = sanitizeText(body.nickname, 28);
  const gender = body.gender as BoxerGender;
  if (!ALLOWED_GENDERS.includes(gender)) {
    return { ok: false, error: "Gender must be male or female." };
  }
  const bodyType = body.bodyType as BoxerBodyType;
  if (!ALLOWED_BODY_TYPES.includes(bodyType)) {
    return { ok: false, error: "Invalid fighter body type." };
  }
  const fightingStyle = body.fightingStyle as FightingStyle;
  if (!ALLOWED_STYLES.includes(fightingStyle)) {
    return { ok: false, error: "Invalid fighting style." };
  }
  const stance = (body.stance as BoxerStance) || "orthodox";
  if (!ALLOWED_STANCES.includes(stance)) {
    return { ok: false, error: "Stance must be orthodox or southpaw." };
  }
  const [minH, maxH] = BODY_TYPE_MODIFIERS[bodyType].heightRangeCm;
  const rawH = Number(body.heightCm);
  const heightCm = Number.isFinite(rawH)
    ? Math.max(minH, Math.min(maxH, Math.round(rawH)))
    : Math.round((minH + maxH) / 2);

  const slotNum = body.slot !== undefined ? Number(body.slot) : undefined;
  if (slotNum !== undefined && (!Number.isInteger(slotNum) || slotNum < 1 || slotNum > 3)) {
    return { ok: false, error: "Fighter slot must be 1, 2, or 3." };
  }

  return {
    ok: true,
    data: {
      slot: slotNum as 1 | 2 | 3 | undefined,
      name,
      nickname,
      gender,
      heightCm,
      bodyType,
      fightingStyle,
      stance,
      appearance:
        body.appearance && typeof body.appearance === "object"
          ? (body.appearance as Partial<FighterAppearance>)
          : undefined,
    },
  };
}

export interface RecordMatchInput {
  fighterId: string;
  opponentName: string;
  opponentStyle: FightingStyle;
  opponentRating: number;
  mode: "cpu_bout" | "career_bout" | "sparring_drill";
  competitionFormat: CompetitionFormat;
  outcome: MatchOutcome;
  method: MatchMethod;
  endedRound: number;
  endedTimeSec: number;
  roundsScheduled: number;
  knockdownsScored: number;
  knockdownsSuffered: number;
  judgeScores: [string, string, string];
  rounds: MatchRoundStats[];
}

const VALID_METHODS: readonly MatchMethod[] = ["KO", "TKO", "UD", "SD", "MD", "DRAW", "DQ"];
const VALID_OUTCOMES: readonly MatchOutcome[] = ["win", "loss", "draw"];
const VALID_FORMATS: readonly CompetitionFormat[] = [
  "amateur",
  "professional",
  "open_championship",
  "equalised_championship",
];

export function validateRecordMatchInput(body: Record<string, unknown>):
  | { ok: true; data: RecordMatchInput }
  | { ok: false; error: string } {
  const fighterId = sanitizeText(body.fighterId, 64);
  if (!fighterId) return { ok: false, error: "fighterId is required." };

  const opponentName = sanitizeText(body.opponentName, 40) || "TRC Sparring Bot";
  const opponentStyle = ALLOWED_STYLES.includes(body.opponentStyle as FightingStyle)
    ? (body.opponentStyle as FightingStyle)
    : "boxer_puncher";

  const opponentRating = Math.max(40, Math.min(100, Math.round(Number(body.opponentRating) || 70)));
  const modeRaw = body.mode;
  const mode =
    modeRaw === "career_bout" || modeRaw === "sparring_drill" ? modeRaw : "cpu_bout";
  const competitionFormat = VALID_FORMATS.includes(body.competitionFormat as CompetitionFormat)
    ? (body.competitionFormat as CompetitionFormat)
    : "amateur";

  const outcome = body.outcome as MatchOutcome;
  const method = body.method as MatchMethod;
  if (!VALID_OUTCOMES.includes(outcome) || !VALID_METHODS.includes(method)) {
    return { ok: false, error: "Invalid match outcome or method." };
  }
  if (outcome === "draw" && method !== "DRAW") {
    return { ok: false, error: "Draw matches must record DRAW method." };
  }

  const roundsScheduled = Math.max(1, Math.min(12, Math.round(Number(body.roundsScheduled) || 3)));
  const endedRound = Math.max(1, Math.min(roundsScheduled, Math.round(Number(body.endedRound) || 1)));
  const endedTimeSec = Math.max(1, Math.min(180, Math.round(Number(body.endedTimeSec) || 60)));
  const knockdownsScored = Math.max(0, Math.min(15, Math.round(Number(body.knockdownsScored) || 0)));
  const knockdownsSuffered = Math.max(0, Math.min(15, Math.round(Number(body.knockdownsSuffered) || 0)));

  const rawRounds = Array.isArray(body.rounds) ? body.rounds.slice(0, roundsScheduled) : [];
  const rounds: MatchRoundStats[] = rawRounds.map((r: unknown, idx: number) => {
    const rec = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const fThrown = Math.max(0, Math.min(250, Math.round(Number(rec.fighterThrown) || 0)));
    const fLanded = Math.max(0, Math.min(fThrown, Math.round(Number(rec.fighterLanded) || 0)));
    const oThrown = Math.max(0, Math.min(250, Math.round(Number(rec.opponentThrown) || 0)));
    const oLanded = Math.max(0, Math.min(oThrown, Math.round(Number(rec.opponentLanded) || 0)));
    return {
      roundNumber: idx + 1,
      fighterPoints: Math.max(7, Math.min(10, Math.round(Number(rec.fighterPoints) || 10))),
      opponentPoints: Math.max(7, Math.min(10, Math.round(Number(rec.opponentPoints) || 9))),
      fighterThrown: fThrown,
      fighterLanded: fLanded,
      opponentThrown: oThrown,
      opponentLanded: oLanded,
      fighterKnockdowns: Math.max(0, Math.min(5, Math.round(Number(rec.fighterKnockdowns) || 0))),
      opponentKnockdowns: Math.max(0, Math.min(5, Math.round(Number(rec.opponentKnockdowns) || 0))),
    };
  });

  if (rounds.length === 0) {
    rounds.push({
      roundNumber: 1,
      fighterPoints: outcome === "loss" ? 9 : 10,
      opponentPoints: outcome === "win" ? 9 : 10,
      fighterThrown: 12,
      fighterLanded: 5,
      opponentThrown: 10,
      opponentLanded: 4,
      fighterKnockdowns: knockdownsScored,
      opponentKnockdowns: knockdownsSuffered,
    });
  }

  const rawScores = Array.isArray(body.judgeScores) ? body.judgeScores : [];
  const judgeScores: [string, string, string] = [
    sanitizeText(rawScores[0], 16) || "30-27",
    sanitizeText(rawScores[1], 16) || "29-28",
    sanitizeText(rawScores[2], 16) || "30-27",
  ];

  return {
    ok: true,
    data: {
      fighterId,
      opponentName,
      opponentStyle,
      opponentRating,
      mode,
      competitionFormat,
      outcome,
      method,
      endedRound,
      endedTimeSec,
      roundsScheduled,
      knockdownsScored,
      knockdownsSuffered,
      judgeScores,
      rounds,
    },
  };
}

/**
 * Server-authoritative match XP and Training Points rewards — clients never pick reward amounts.
 */
export function computeServerMatchRewards(input: RecordMatchInput): { xp: number; tp: number } {
  const difficultyFactor = Math.max(0.8, input.opponentRating / 70);
  if (input.mode === "sparring_drill") {
    return {
      xp: input.outcome === "win" ? 65 : 35,
      tp: input.outcome === "win" ? 2 : 1,
    };
  }
  const baseXp = input.outcome === "win" ? 160 : input.outcome === "draw" ? 95 : 55;
  const koBonus = input.outcome === "win" && (input.method === "KO" || input.method === "TKO") ? 55 : 0;
  const xp = Math.round((baseXp + koBonus) * difficultyFactor);
  const tp = input.outcome === "win" ? (koBonus > 0 ? 4 : 3) : input.outcome === "draw" ? 2 : 1;
  return { xp, tp };
}
