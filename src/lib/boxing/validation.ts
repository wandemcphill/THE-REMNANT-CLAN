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
  if ((outcome === "draw") !== (method === "DRAW")) {
    return { ok: false, error: "Draw outcome and DRAW method must be used together." };
  }

  const readInt = (value: unknown, min: number, max: number): number | null => {
    const parsed = typeof value === "number" || typeof value === "string" ? Number(value) : Number.NaN;
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
  };

  const roundsScheduled = readInt(body.roundsScheduled, 1, 12);
  if (roundsScheduled === null) {
    return { ok: false, error: "roundsScheduled must be an integer between 1 and 12." };
  }
  const endedRound = readInt(body.endedRound, 1, roundsScheduled);
  if (endedRound === null) {
    return { ok: false, error: "endedRound must be within the scheduled rounds." };
  }
  const endedTimeSec = readInt(body.endedTimeSec, 1, 180);
  if (endedTimeSec === null) {
    return { ok: false, error: "endedTimeSec must be between 1 and 180 seconds." };
  }
  const knockdownsScored = readInt(body.knockdownsScored, 0, 15);
  const knockdownsSuffered = readInt(body.knockdownsSuffered, 0, 15);
  if (knockdownsScored === null || knockdownsSuffered === null) {
    return { ok: false, error: "Knockdown totals must be integers between 0 and 15." };
  }

  if (
    (method === "KO" || method === "TKO") &&
    (outcome === "draw" ||
      (outcome === "win" && knockdownsScored < 1) ||
      (outcome === "loss" && knockdownsSuffered < 1))
  ) {
    return { ok: false, error: "A KO/TKO result must include the corresponding knockdown scored or suffered." };
  }

  if (!Array.isArray(body.rounds) || body.rounds.length !== endedRound) {
    return { ok: false, error: "A completed match must include exactly one valid round record for every round played." };
  }

  const rounds: MatchRoundStats[] = [];
  for (let idx = 0; idx < body.rounds.length; idx += 1) {
    const raw = body.rounds[idx];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: `Round ${idx + 1} must be an object.` };
    }
    const rec = raw as Record<string, unknown>;
    const roundNumber = readInt(rec.roundNumber, idx + 1, idx + 1);
    const fighterPoints = readInt(rec.fighterPoints, 7, 10);
    const opponentPoints = readInt(rec.opponentPoints, 7, 10);
    const fighterThrown = readInt(rec.fighterThrown, 0, 250);
    const fighterLanded = readInt(rec.fighterLanded, 0, 250);
    const opponentThrown = readInt(rec.opponentThrown, 0, 250);
    const opponentLanded = readInt(rec.opponentLanded, 0, 250);
    const fighterKnockdowns = readInt(rec.fighterKnockdowns, 0, 5);
    const opponentKnockdowns = readInt(rec.opponentKnockdowns, 0, 5);

    if (
      roundNumber === null ||
      fighterPoints === null ||
      opponentPoints === null ||
      fighterThrown === null ||
      fighterLanded === null ||
      opponentThrown === null ||
      opponentLanded === null ||
      fighterKnockdowns === null ||
      opponentKnockdowns === null ||
      fighterLanded > fighterThrown ||
      opponentLanded > opponentThrown
    ) {
      return { ok: false, error: `Round ${idx + 1} contains invalid or contradictory statistics.` };
    }

    rounds.push({
      roundNumber,
      fighterPoints,
      opponentPoints,
      fighterThrown,
      fighterLanded,
      opponentThrown,
      opponentLanded,
      fighterKnockdowns,
      opponentKnockdowns,
    });
  }

  const roundKnockdownsScored = rounds.reduce((sum, round) => sum + round.fighterKnockdowns, 0);
  const roundKnockdownsSuffered = rounds.reduce((sum, round) => sum + round.opponentKnockdowns, 0);
  if (roundKnockdownsScored !== knockdownsScored || roundKnockdownsSuffered !== knockdownsSuffered) {
    return { ok: false, error: "Match knockdown totals must equal the sum of the round records." };
  }

  if (!Array.isArray(body.judgeScores) || body.judgeScores.length !== 3) {
    return { ok: false, error: "All three judge scorecards are required." };
  }
  const scorecards = body.judgeScores.map((score) => {
    const clean = sanitizeText(score, 16);
    const match = /^(\d{1,3})-(\d{1,3})$/.exec(clean);
    return match ? { clean, fighter: Number(match[1]), opponent: Number(match[2]) } : null;
  });
  if (scorecards.some((score) => score === null)) {
    return { ok: false, error: "Each judge scorecard must use the fighter-opponent format, such as 30-27." };
  }

  if (method === "UD" || method === "SD" || method === "MD") {
    const fighterCards = scorecards.filter((score) => score!.fighter > score!.opponent).length;
    const opponentCards = scorecards.filter((score) => score!.fighter < score!.opponent).length;
    if (
      (outcome === "win" && fighterCards < 2) ||
      (outcome === "loss" && opponentCards < 2) ||
      (outcome === "draw" && (fighterCards >= 2 || opponentCards >= 2))
    ) {
      return { ok: false, error: "Decision outcome must agree with the majority of the three judge scorecards." };
    }
  }

  const judgeScores = scorecards.map((score) => score!.clean) as [string, string, string];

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
