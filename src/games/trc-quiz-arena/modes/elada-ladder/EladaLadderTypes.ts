import type { RelativeSpeedRankingEntry } from '../../engine/responseTimer';
import type {
  AnswerOutcome,
  AvatarId,
  ContestantCount,
  Difficulty,
  HostId,
  QuizCategoryId,
  QuizQuestion,
  SpecificCategoryId,
  StudioNameplateId,
  StudioOutfitId,
} from '../../types';

export type EladaMatchStateName =
  | 'LOBBY'
  | 'CATEGORY_SELECTION'
  | 'CONTESTANT_READY'
  | 'STAGE_1_NUMBER_SELECTION'
  | 'STAGE_1_QUESTION_ACTIVE'
  | 'STAGE_1_ANSWER_EVALUATION'
  | 'STAGE_1_COMPLETE'
  | 'STAGE_2_NUMBER_SELECTION'
  | 'STAGE_2_TARGET_SELECTION'
  | 'STAGE_2_TARGET_ANSWER'
  | 'STAGE_2_ANSWER_EVALUATION'
  | 'STAGE_2_COMPLETE'
  | 'STAGE_3_QUESTION_REVEAL'
  | 'STAGE_3_QUESTION_ACTIVE'
  | 'STAGE_3_TIEBREAK_ACTIVE'
  | 'STAGE_3_ANSWER_EVALUATION'
  | 'BRIEFCASE_CLAIMED'
  | 'RESULTS';

export type EladaStageNumber = 1 | 2 | 3;

export type EladaMoveDirection = 'climbed' | 'fell' | 'stayed' | 'none';

export interface EladaContestantInput {
  id: string;
  userId?: string;
  displayName: string;
  avatarId: AvatarId;
  accentHex: string;
  studioOutfitId: StudioOutfitId;
  studioNameplateId: StudioNameplateId;
  isPrimaryHuman?: boolean;
  isSimulatedParticipant?: boolean;
}

export interface EladaContestantState extends EladaContestantInput {
  /** Universal speed-based match points (can go negative — never clamped at 0) */
  score: number;
  lastPointsDelta: number;
  lastResponseMs: number | null;
  lastFeedbackLabel: string | null;
  streak: number;
  bestStreak: number;
  perfectSpeedCount: number;
  fastestCorrectMs: number | null;
  totalResponseMs: number;
  answeredCount: number;

  /** Ladder progression (0..12) */
  rung: number;
  previousRung: number;
  lastMoveDirection: EladaMoveDirection;
  lastMoveLabel: string;

  /** Stage-by-stage breakdown */
  stage1TurnsTaken: number;
  stage2SelectorTurnsTaken: number;
  timesNominated: number;
  stage1Correct: number;
  stage1Wrong: number;
  stage1Skipped: number;
  stage1Timeout: number;
  stage2AnsweredCorrect: number;
  stage2AnsweredWrong: number;
  stage2Timeout: number;
  stage2NominationsWon: number; // selector gained +1 when target missed/timed out
  stage3Correct: number;
  stage3Wrong: number;
  stage3Timeout: number;
  stage3TiebreaksPlayed: number;
  totalClimbs: number;
  totalFalls: number;
  finalRank: number;
}

export interface EladaNumberTile {
  tileNumber: number; // 1..N*7 (Stage 1) or 1..N*5 (Stage 2)
  questionId: string;
  used: boolean;
  selectedByContestantId: string | null;
  stage: 1 | 2;
}

export interface EladaMovementRecord {
  contestantId: string;
  contestantName: string;
  fromRung: number;
  toRung: number;
  delta: number;
  pointsDelta: number;
  elapsedMs: number | null;
  feedbackLabel: string;
  label: string;
}

export interface EladaActionOutcome {
  stage: EladaStageNumber;
  questionId: string;
  prompt: string;
  correctIndex: number;
  correctOptionText: string;
  explanation: string;
  selectedOptionIndex: number | null;
  actorId: string;
  actorName: string;
  selectorId?: string;
  selectorName?: string;
  outcomeType:
    | 'correct'
    | 'wrong'
    | 'skipped'
    | 'timeout'
    | 'failed-challenge'
    | 'simultaneous-resolved'
    | 'tiebreak-required';
  movements: EladaMovementRecord[];
  speedRankings?: RelativeSpeedRankingEntry[];
  tiedTopContestantIds?: string[];
  claimedBriefcase: boolean;
  winnerReason?: string;
}

export interface EladaStage3Submission {
  contestantId: string;
  selectedOptionIndex: number | null;
  elapsedMs: number;
  outcome?: AnswerOutcome;
  pointsDelta?: number;
  feedbackLabel?: string;
  isPerfectSpeed?: boolean;
}

export interface EladaStage3State {
  questionIndex: number;
  /** Shared count-up stopwatch in ms from simultaneous question reveal */
  elapsedMs: number;
  /** Configured response deadline in ms (default 30,000ms) */
  responseDeadlineMs: number;
  /** Contestants eligible to submit on this Stage 3 question (all, or tied Rung-12 contenders) */
  eligibleContestantIds: string[];
  /** True when resolving an exact-timestamp tie at Rung 12 */
  isTiebreaker: boolean;
  /** Tie-break round counter (0 during regular Stage 3 questions) */
  tiebreakRound: number;
  /** Pending tied top-of-ladder candidates for the next tiebreak question */
  pendingTiebreakContestantIds: string[];
  /** Independent locked answers keyed by contestantId */
  submissionsById: Record<string, EladaStage3Submission>;
  /** Post-reveal relative speed rankings */
  speedRankings: RelativeSpeedRankingEntry[];
  /** Concealed until all eligible contestants submit or deadline expires */
  answerRevealed: boolean;
  evaluated: boolean;
}

export interface EladaMatchConfig {
  matchId: string;
  contestantCount: ContestantCount;
  selectedCategories: SpecificCategoryId[];
  categoryDisplayLabel: string;
  difficulty: Difficulty;
  officialHostId: HostId;
  maxRungs: number; // 12
  stage1TurnsPerPlayer: number; // 7
  stage2TurnsPerPlayer: number; // 5
  /** Unified response deadline in seconds across Stage 1, Stage 2, and Stage 3 (default 30s) */
  responseDeadlineSeconds: number;
  /** Tie threshold in ms when multiple contestants hit Rung 12 simultaneously (default 1ms) */
  tiePrecisionMs: number;
  isDevelopmentSimulation: boolean;
  isTournamentMatch?: boolean;
  tournamentTitle?: string;
  seed: number;
}

export interface EladaMatchState {
  stateName: EladaMatchStateName;
  config: EladaMatchConfig;
  currentStage: EladaStageNumber;
  contestants: EladaContestantState[];

  // Shared validated pool with zero repeats
  questionLookup: Record<string, QuizQuestion>;
  stage1Tiles: EladaNumberTile[];
  stage2Tiles: EladaNumberTile[];
  stage3QuestionQueue: string[];
  exposedQuestionIds: string[];

  // Turn tracking
  stage1TurnSequence: string[];
  stage1TurnIndex: number;
  stage2TurnSequence: string[];
  stage2TurnIndex: number;

  // Active turn state & shared count-up response timers
  activeTileNumber: number | null;
  activeQuestion: QuizQuestion | null;
  activeSelectorId: string | null;
  activeTargetId: string | null;
  stage1ElapsedMs: number;
  stage1DeadlineMs: number;
  stage2ElapsedMs: number;
  stage2DeadlineMs: number;
  stage3: EladaStage3State;

  // Resolution / Victory state
  lastOutcome: EladaActionOutcome | null;
  winnerId: string | null;
  winningStage: 2 | 3 | null;
  briefcaseClaimedAtTurn: number | null;
  totalActionsProcessed: number;
  eventLog: string[];
  insufficientInventoryError: string | null;
}

export interface EladaStandingRow {
  contestantId: string;
  displayName: string;
  avatarId: AvatarId;
  accentHex: string;
  studioOutfitId: StudioOutfitId;
  studioNameplateId: StudioNameplateId;
  score: number;
  rung: number;
  rungsRemaining: number;
  rank: number;
  isWinner: boolean;
  perfectSpeedCount: number;
  fastestCorrectMs: number | null;
  totalClimbs: number;
  totalFalls: number;
  timesNominated: number;
  stage2NominationsWon: number;
  stage3Correct: number;
}

export interface EladaMatchResult {
  matchId: string;
  winnerId: string;
  winnerName: string;
  winningStage: 2 | 3;
  officialHostId: HostId;
  standings: EladaStandingRow[];
  exposedQuestionIds: string[];
  isDevelopmentSimulation: boolean;
}

export interface EladaCategorySelectionConfig {
  mode: 'single' | 'multi' | 'mixed';
  categories: SpecificCategoryId[];
  legacyCategoryId?: QuizCategoryId;
}
