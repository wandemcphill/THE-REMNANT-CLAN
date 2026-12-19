import type { SpeedChallengeRivalPlan } from '../../engine/opponentSimulation';
import type {
  RelativeSpeedRankingEntry,
  SharedQuestionTimerState,
} from '../../engine/responseTimer';
import type { AnswerOutcome, ScoreBreakdown } from '../../types';

export type SpeedChallengeSubPhase = 'ACTIVE' | 'WAITING_FOR_OTHERS' | 'REVEALED';

export interface SpeedChallengeSubmission {
  contestantId: string;
  selectedOptionIndex: number | null;
  /** Elapsed response time in milliseconds relative to shared question reveal */
  elapsedMs: number;
  /** Filled only when all contestants lock or deadline expires */
  outcome?: AnswerOutcome;
  pointsDelta?: number;
  feedbackLabel?: string;
  isPerfectSpeed?: boolean;
}

export interface SpeedChallengeState {
  questionId: string;
  subPhase: SpeedChallengeSubPhase;
  /** Shared count-up stopwatch in milliseconds starting from simultaneous reveal */
  elapsedMs: number;
  /** Configured response deadline in milliseconds (default 30,000ms) */
  responseDeadlineMs: number;
  /** Shared timing guard state */
  timingState: SharedQuestionTimerState;
  /** Independent locked submissions keyed by contestantId */
  submissionsById: Record<string, SpeedChallengeSubmission>;
  /** Simulated rival simultaneous answer plans */
  rivalPlans: SpeedChallengeRivalPlan[];
  /** Concealed until ALL contestants lock or response deadline expires */
  correctAnswerRevealed: boolean;
  /** Human player's score breakdown after round resolution */
  humanBreakdown: ScoreBreakdown | null;
  humanOutcome: AnswerOutcome | null;
  /** Post-reveal relative speed rankings across all contestants */
  speedRankings: RelativeSpeedRankingEntry[];
  /** Prevents duplicate scoring/deductions */
  evaluated: boolean;
}
