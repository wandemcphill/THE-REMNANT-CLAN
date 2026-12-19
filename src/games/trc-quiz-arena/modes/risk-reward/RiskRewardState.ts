import type { RiskRewardRivalPlan } from '../../engine/opponentSimulation';
import type {
  RelativeSpeedRankingEntry,
  SharedQuestionTimerState,
} from '../../engine/responseTimer';
import type { AnswerOutcome, ScoreBreakdown } from '../../types';

export type RiskRewardSubPhase = 'ACTIVE' | 'WAITING_FOR_OTHERS' | 'REVEALED';

export interface RiskRewardSubmission {
  contestantId: string;
  decision: 'answer' | 'skip' | 'timeout';
  selectedOptionIndex: number | null;
  elapsedMs: number;
  /** Filled only when all contestants have committed or deadline expires */
  outcome?: AnswerOutcome;
  pointsDelta?: number;
  feedbackLabel?: string;
  isPerfectSpeed?: boolean;
}

export interface RiskRewardState {
  questionId: string;
  subPhase: RiskRewardSubPhase;
  /** Shared count-up stopwatch in milliseconds starting from question reveal */
  elapsedMs: number;
  /** Configurable response deadline in milliseconds (default 30,000ms) */
  responseDeadlineMs: number;
  /** Shared timing guard state */
  timingState: SharedQuestionTimerState;
  /** Independent locked decisions keyed by contestantId */
  submissionsById: Record<string, RiskRewardSubmission>;
  /** Simulated rival plans (answer or skip) */
  rivalPlans: RiskRewardRivalPlan[];
  /** True only after ALL active contestants have committed or deadline expires */
  correctAnswerRevealed: boolean;
  /** Human player's breakdown after simultaneous reveal */
  humanBreakdown: ScoreBreakdown | null;
  humanOutcome: AnswerOutcome | null;
  /** Post-reveal relative speed rankings across all contestants */
  speedRankings: RelativeSpeedRankingEntry[];
  /** Prevents duplicate scoring/deductions */
  evaluated: boolean;
}
