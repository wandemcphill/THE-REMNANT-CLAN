import type {
  BoxingSettings,
  CompetitionFormat,
  FighterRecord,
  FightingStyle,
  MatchMethod,
  MatchOutcome,
  MatchRoundStats,
} from "@/lib/boxing/types";

/**
 * Handshake & Integration Contract for an external Google AI Studio Boxing Bundle
 * or the built-in TRC 3D Boxing Championship Combat Engine.
 *
 * Keeps gameplay state decoupled from TRC platform auth, Supabase persistence,
 * server-authoritative shop transactions, and permanent match history.
 */
export type BoxingRingId = "trc_championship" | "fight_night";

export interface BoxingBoutSetup {
  fighter: FighterRecord;
  opponent: {
    id: string;
    name: string;
    nickname: string;
    gender: "male" | "female";
    heightCm: number;
    bodyType: FighterRecord["bodyType"];
    fightingStyle: FightingStyle;
    stance: FighterRecord["stance"];
    rating: number;
    shortsColor: string;
    glovesColor: string;
    skinHex: string;
    hairId: FighterRecord["appearance"]["hairId"];
    entranceOutfit: FighterRecord["appearance"]["entranceOutfit"];
  };
  mode: "cpu_bout" | "career_bout" | "sparring_drill";
  competitionFormat: CompetitionFormat;
  roundsScheduled: number;
  roundDurationSec: number;
  qualityTier: "low" | "medium" | "high";
  /** Selected 3D ring asset; optional for older saved bout setups. */
  ringId?: BoxingRingId;
}

export interface BoxingMatchResultSubmission {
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

export interface TrcBoxingPlatformBridge {
  settings: BoxingSettings;
  submitMatchResult: (submission: BoxingMatchResultSubmission) => Promise<FighterRecord | null>;
  onQualityChange?: (tier: "low" | "medium" | "high") => void;
  onWebglStateChange?: (state: { contextLost: boolean; fps: number; tier: string }) => void;
  onExitBout: () => void;
}

export interface TrcBoxingGameModuleProps {
  setup: BoxingBoutSetup;
  bridge: TrcBoxingPlatformBridge;
}
