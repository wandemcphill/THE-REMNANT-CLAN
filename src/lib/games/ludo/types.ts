/**
 * TRC Ludo 3D — shared types for the server-authoritative rules engines.
 *
 * Progress model (identical to the Godot client):
 *   -1        token is in its base
 *   0..50     outer track, 0 = the colour's own start square (51 squares travelled)
 *   51..55    coloured home lane
 *   56        finished (home)
 */

export const LUDO_COLORS = [0, 1, 2, 3] as const;
export type LudoColor = (typeof LUDO_COLORS)[number];
export const COLOR_NAMES = ["Red", "Green", "Yellow", "Blue"] as const;

export type RulesetId = "classic" | "naija";
export const RULESET_IDS: readonly RulesetId[] = ["classic", "naija"] as const;

export type Difficulty = "easy" | "normal" | "hard";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "normal", "hard"] as const;

export type TurnPhase = "waiting_roll" | "select_move" | "game_over";

export const TOKENS_PER_PLAYER = 4;
export const OUTER_TRACK_LENGTH = 52;
export const HOME_LANE_START_PROGRESS = 51;
export const HOME_FINISH_PROGRESS = 56;
export const BASE_PROGRESS = -1;

export interface RulesetConfig {
  rulesetId: RulesetId;
  /** Recorded on every match, e.g. `classic-1.0`. */
  version: string;
  displayName: string;
  diceCount: 1 | 2;
  /** Die values that release a token from base. */
  releaseValues: number[];
  extraRollOnSix: boolean;
  extraRollOnDoubleSix: boolean;
  /** When true, the third consecutive six cancels the roll and ends the turn. */
  threeSixesPenalty: boolean;
  /** Outer-track indices on which tokens cannot be captured. Empty in Naija. */
  safeSquares: number[];
  /** Two or more same-colour tokens on one outer square block opponents (Classic). */
  enableBlocks: boolean;
  /** Naija: the capturing token goes straight to its own home. */
  captureSendsCapturerHome: boolean;
  extraRollOnCapture: boolean;
  exactHomeFinish: boolean;
  /** Naija: releasing onto an occupied start square captures the occupant(s). */
  captureOnStartEntry: boolean;
  /** Naija: both dice must be used whenever a legal sequence uses them. */
  mustUseAllDice: boolean;
}

export interface PlayerConfig {
  color: LudoColor;
  name: string;
  /** TRC profile id for human seats; null for computer seats. */
  userId: string | null;
  isAi: boolean;
  aiDifficulty: Difficulty;
}

export interface LudoState {
  matchId: string;
  ruleset: RulesetConfig;
  players: PlayerConfig[];
  /** tokens[color] -> progress of each of the four tokens. Absent colours are not playing. */
  tokens: Record<number, number[]>;
  currentPlayerIdx: number;
  phase: TurnPhase;
  rolledDice: number[];
  remainingDice: number[];
  consecutiveSixes: number;
  pendingExtraRoll: boolean;
  winnerColor: LudoColor | null;
  /** Tournament matches continue after the first finisher to produce verified placements. */
  tournamentPlacementMode?: boolean;
  /** Colours in the order they completed all four tokens (winner first). */
  finishOrder: LudoColor[];
  /** Colours that left the match (no-show / disconnect timeout / resignation). They are skipped in turn order. */
  forfeited: LudoColor[];
  turnNumber: number;
  /** Monotonic counter: incremented by every accepted roll or move. */
  actionSeq: number;
}

export interface CapturedToken {
  color: LudoColor;
  tokenIndex: number;
  fromProgress: number;
}

export interface LegalMove {
  color: LudoColor;
  tokenIndex: number;
  dieIndex: number;
  dieValue: number;
  fromProgress: number;
  toProgress: number;
  isRelease: boolean;
  isFinish: boolean;
  wouldCapture: boolean;
  capturedTargets: { color: LudoColor; tokenIndex: number }[];
}

export type LudoEvent =
  | { type: "DICE_ROLLED"; color: LudoColor; dice: number[] }
  | { type: "THREE_SIXES_PENALTY"; color: LudoColor }
  | { type: "DOUBLE_SIX_BONUS"; color: LudoColor }
  | { type: "NO_LEGAL_MOVES"; color: LudoColor; forfeitedDice: number[] }
  | { type: "DICE_FORFEITED"; color: LudoColor; forfeitedDice: number[] }
  | { type: "EXTRA_ROLL_GRANTED"; color: LudoColor }
  | {
      type: "TOKEN_MOVED";
      color: LudoColor;
      tokenIndex: number;
      dieValue: number;
      fromProgress: number;
      toProgress: number;
      isRelease: boolean;
    }
  | {
      type: "TOKEN_CAPTURED";
      capturerColor: LudoColor;
      capturerToken: number;
      captured: CapturedToken[];
      capturerGoesHome: boolean;
    }
  | { type: "TOKEN_FINISHED"; color: LudoColor; tokenIndex: number; fromProgress: number; viaCapture: boolean }
  | { type: "TURN_CHANGED"; color: LudoColor; turnNumber: number }
  | { type: "PLAYER_FORFEITED"; color: LudoColor; reason: string }
  | { type: "GAME_OVER"; winnerColor: LudoColor; winnerName: string; reason?: "completed" | "forfeit" };

export type EngineError =
  | "NOT_WAITING_ROLL"
  | "NOT_SELECT_MOVE"
  | "ILLEGAL_MOVE"
  | "GAME_OVER"
  | "INVALID_DICE";

export type RollResult =
  | { ok: true; state: LudoState; events: LudoEvent[]; legalMoves: LegalMove[] }
  | { ok: false; error: EngineError };

export type MoveResult = RollResult;

/** One independent rules module per ruleset (they deliberately do not share turn logic). */
export interface RulesEngine {
  readonly rulesetId: RulesetId;
  roll(state: LudoState, dice: number[]): RollResult;
  legalMoves(state: LudoState): LegalMove[];
  applyMove(state: LudoState, tokenIndex: number, dieIndex: number): MoveResult;
}
