import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Timer,
  XCircle,
} from 'lucide-react';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';
import { QUIZ_ARENA_SCORING } from '../config/scoringConfig';
import {
  calculateSpeedCorrectPoints,
  formatSignedPoints,
} from '../engine/scoring';
import { formatStopwatchSeconds } from '../engine/timer';
import type {
  AudiencePollResult,
  Contestant,
  GamePhase,
  PowerUpId,
  PowerUpState,
  QuizQuestion,
} from '../types';
import type { RiskRewardState } from '../modes/risk-reward/RiskRewardState';
import { QuizAnswerGrid } from './QuizAnswerGrid';
import { QuizPowerUpBar } from './QuizPowerUpBar';

interface RiskRewardStageProps {
  question: QuizQuestion;
  questionNumber: number;
  totalQuestions: number;
  phase: GamePhase;
  rrState: RiskRewardState;
  contestants: Contestant[];
  powerUps: PowerUpState;
  eliminatedIndices: number[];
  audiencePoll: AudiencePollResult | null;
  isPaused: boolean;
  isLastQuestion: boolean;
  isSpectator?: boolean;
  humanContestantId?: string;
  onSelectAnswer: (optionIndex: number) => void;
  onSkipQuestion: () => void;
  onUsePowerUp: (id: PowerUpId) => void;
  onContinue: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const RiskRewardStage: React.FC<RiskRewardStageProps> = ({
  question,
  questionNumber,
  totalQuestions,
  phase,
  rrState,
  contestants,
  powerUps,
  eliminatedIndices,
  audiencePoll,
  isPaused,
  isLastQuestion,
  isSpectator = false,
  humanContestantId = 'player',
  onSelectAnswer,
  onSkipQuestion,
  onUsePowerUp,
  onContinue,
}) => {
  const catMeta = CATEGORY_LABEL_MAP[question.category];
  const diffMeta = DIFFICULTY_META[question.difficulty];

  const humanSubmission = isSpectator
    ? null
    : rrState.submissionsById[humanContestantId] ?? null;
  const isRevealed =
    phase === 'ANSWER_REVEAL' || rrState.subPhase === 'REVEALED';
  const isWaitingForOthers =
    !isSpectator &&
    !isRevealed &&
    Boolean(humanSubmission) &&
    rrState.subPhase === 'WAITING_FOR_OTHERS';
  const canHumanDecide =
    !isSpectator &&
    phase === 'QUESTION_ACTIVE' &&
    rrState.subPhase === 'ACTIVE' &&
    !humanSubmission &&
    !isPaused;

  const displayElapsedMs = humanSubmission
    ? humanSubmission.elapsedMs
    : rrState.elapsedMs;
  const deadlineSeconds = Math.round(rrState.responseDeadlineMs / 1000);
  const livePotentialPoints = calculateSpeedCorrectPoints(
    displayElapsedMs,
    QUIZ_ARENA_SCORING
  );
  const inPerfectWindow =
    displayElapsedMs <= QUIZ_ARENA_SCORING.fullPointsWindowSeconds * 1000;
  const progressRatio = Math.min(
    1,
    rrState.responseDeadlineMs > 0
      ? rrState.elapsedMs / rrState.responseDeadlineMs
      : 0
  );

  const gridPhase: GamePhase = isRevealed
    ? 'ANSWER_REVEAL'
    : isSpectator || humanSubmission
      ? 'ANSWER_LOCKED'
      : 'QUESTION_ACTIVE';

  const humanOutcome = isSpectator ? null : rrState.humanOutcome;
  const humanFeedbackLabel = isSpectator
    ? null
    : rrState.humanBreakdown?.feedbackLabel ?? null;

  return (
    <div
      data-testid="risk-reward-stage"
      className="flex flex-col gap-3 sm:gap-3.5"
    >
      {/* Question Card + Shared Count-Up Stopwatch + Live Speed Value */}
      <section
        aria-label={`Question ${questionNumber} of ${totalQuestions}`}
        className="trc-panel-strong relative overflow-hidden rounded-2xl p-4 sm:p-6 trc-panel-enter"
      >
        {/* Risk Stakes Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: catMeta?.accentHex ?? '#38BDF8' }}
              aria-hidden="true"
            />
            <span style={{ color: catMeta?.accentHex ?? '#38BDF8' }}>
              {catMeta?.shortLabel ?? question.category}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-300">{diffMeta.label}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-xs text-slate-300">
              Wrong{' '}
              <strong className="trc-mono text-[#F97360]">
                −{QUIZ_ARENA_SCORING.wrongAnswerPenalty}
              </strong>{' '}
              · Skip <strong className="trc-mono text-emerald-300">0</strong>
            </span>
          </div>

          {/* Count-Up Stopwatch + Live Speed Value */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              data-testid="rr-live-points"
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 trc-mono text-xs sm:text-sm font-extrabold ${
                inPerfectWindow
                  ? 'border-[#F5B731]/75 bg-[#2A1F0B] text-[#FDE68A]'
                  : livePotentialPoints > 0
                    ? 'border-emerald-400/50 bg-[#0B2B27] text-emerald-300'
                    : 'border-slate-600/60 bg-[#0F172A] text-slate-300'
              }`}
            >
              {inPerfectWindow && (
                <Sparkles className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              )}
              <span>+{livePotentialPoints} pts</span>
            </div>
            <div
              data-testid="rr-stopwatch"
              aria-label="Elapsed response time"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-[#0D1E4B] px-3 py-1.5 trc-mono text-sm sm:text-base font-extrabold text-sky-200"
            >
              <Timer className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>{formatStopwatchSeconds(displayElapsedMs)}</span>
              <span className="text-[11px] font-semibold text-slate-400">
                / {deadlineSeconds}s
              </span>
            </div>
          </div>
        </div>

        {/* Shared Response Elapsed Bar */}
        <div
          aria-hidden="true"
          className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90"
        >
          <div
            className="h-full rounded-full transition-[width] duration-100"
            style={{
              width: `${Math.round(progressRatio * 100)}%`,
              backgroundColor: inPerfectWindow
                ? '#F5B731'
                : progressRatio > 0.8
                  ? '#F97360'
                  : '#38BDF8',
            }}
          />
        </div>

        {/* Question Prompt */}
        <h2
          data-testid="question-prompt"
          className="trc-display mt-3.5 text-lg sm:text-2xl font-bold leading-snug text-white"
        >
          {question.prompt}
        </h2>

        {/* Local Vector SVG Flag Visual Clue */}
        {question.flagAssetPath && (
          <div
            data-testid="question-flag-card"
            className="mt-4 flex justify-center"
          >
            <div className="rounded-xl border-2 border-white/20 bg-[#060B20] p-2 shadow-lg">
              <img
                src={question.flagAssetPath}
                alt="National flag visual clue"
                className="h-24 w-36 sm:h-28 sm:w-44 rounded-lg object-cover"
              />
            </div>
          </div>
        )}
      </section>

      {/* Neutral ANSWER LOCKED Waiting Banner (never reveals choices early) */}
      {isWaitingForOthers && (
        <div
          data-testid="rr-locked-banner"
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-sky-400/70 bg-[#0E1E4A]/95 px-4 py-3 text-white"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-sky-300 shrink-0" aria-hidden="true" />
            <div className="text-sm font-bold">
              {humanSubmission?.decision === 'skip'
                ? 'QUESTION SKIPPED (0 PTS) — DECISION LOCKED'
                : `ANSWER LOCKED (${formatStopwatchSeconds(displayElapsedMs)}) — WAITING FOR OTHER CONTESTANTS`}
            </div>
          </div>
          <span className="trc-mono text-xs text-sky-200">
            {Object.keys(rrState.submissionsById).length}/{contestants.length}{' '}
            locked in
          </span>
        </div>
      )}

      {/* Spectator Broadcast Lock-In Progress Banner */}
      {isSpectator && !isRevealed && (
        <div
          data-testid="spectator-rr-status"
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-sky-400/60 bg-[#0B173D]/95 px-4 py-3 text-white"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-sky-300 shrink-0" aria-hidden="true" />
            <div className="text-xs sm:text-sm font-bold">
              SPECTATOR BROADCAST · Contestants are locking in independently (answers hidden until reveal)
            </div>
          </div>
          <span className="trc-mono text-xs text-sky-200 shrink-0">
            {Object.keys(rrState.submissionsById).length}/{contestants.length} submitted
          </span>
        </div>
      )}

      {/* Lifelines (hidden in Spectator View) */}
      {!isSpectator && (
        <QuizPowerUpBar
          powerUps={powerUps}
          audiencePoll={audiencePoll}
          options={question.options}
          eliminatedIndices={eliminatedIndices}
          disabled={!canHumanDecide}
          hideExtraTime
          onUsePowerUp={onUsePowerUp}
        />
      )}

      {/* Multiple-Choice Grid */}
      <QuizAnswerGrid
        options={question.options}
        correctIndex={question.correctIndex}
        selectedOptionIndex={humanSubmission?.selectedOptionIndex ?? null}
        eliminatedIndices={eliminatedIndices}
        phase={gridPhase}
        isPaused={isSpectator || isPaused || !canHumanDecide}
        onSelect={onSelectAnswer}
      />

      {/* Prominent SKIP THIS QUESTION Button (Hidden in Spectator View) */}
      {!isRevealed && !isSpectator && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 rounded-2xl border border-emerald-500/45 bg-[#092128]/92 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-200">
            <ShieldCheck
              className="w-5 h-5 text-emerald-300 shrink-0"
              aria-hidden="true"
            />
            <span>
              Unsure? Protect your score from a{' '}
              <strong className="text-[#F97360]">
                −{QUIZ_ARENA_SCORING.wrongAnswerPenalty}
              </strong>{' '}
              penalty. Skipping awards <strong className="text-emerald-300">0</strong>{' '}
              and deducts <strong className="text-emerald-300">0</strong>.
            </span>
          </div>

          <button
            type="button"
            data-testid="rr-skip-btn"
            disabled={!canHumanDecide}
            onClick={(e) => {
              e.currentTarget.blur();
              onSkipQuestion();
            }}
            className={`inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl border-2 px-5 py-2.5 text-sm font-extrabold tracking-wide whitespace-nowrap shrink-0 transition-all ${
              canHumanDecide
                ? 'border-emerald-400 bg-[#0F3A36] hover:bg-[#144D47] text-emerald-200 cursor-pointer'
                : 'border-slate-700 bg-[#0A1128] text-slate-500 cursor-not-allowed opacity-65'
            }`}
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
            <span>SKIP THIS QUESTION (0 PTS)</span>
          </button>
        </div>
      )}

      {/* Simultaneous Reveal Panel (Only shown once ALL active contestants commit or deadline expires) */}
      {isRevealed && (
        <section
          data-testid="rr-reveal-panel"
          aria-live="polite"
          className={`trc-panel-enter rounded-2xl border-2 p-4 sm:p-5 ${
            isSpectator
              ? 'border-sky-400/75 bg-[#0E1E48]/95'
              : humanOutcome === 'correct'
                ? 'border-[#10B981]/80 bg-[#0B2D28]/95'
                : humanOutcome === 'skipped'
                  ? 'border-sky-400/75 bg-[#0E1E48]/95'
                  : humanOutcome === 'timeout'
                    ? 'border-slate-500/75 bg-[#121A32]/95'
                    : 'border-[#F97360]/80 bg-[#32121B]/95'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              {isSpectator ? (
                <CheckCircle2
                  className="w-6 h-6 text-sky-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : humanOutcome === 'correct' ? (
                <CheckCircle2
                  className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : humanOutcome === 'skipped' ? (
                <ShieldCheck
                  className="w-6 h-6 text-sky-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : humanOutcome === 'timeout' ? (
                <Clock
                  className="w-6 h-6 text-slate-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="w-6 h-6 text-[#F97360] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}

              <div>
                <h3
                  data-testid="rr-feedback-label"
                  className="trc-display text-lg font-extrabold text-white"
                >
                  {isSpectator
                    ? 'Official Simultaneous Reveal'
                    : humanFeedbackLabel ?? 'Round Complete'}
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-200">
                  Correct Answer:{' '}
                  <strong className="text-emerald-300">
                    {OPTION_LETTERS[question.correctIndex]} ·{' '}
                    {question.options[question.correctIndex]}
                  </strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="next-question-btn"
              onClick={onContinue}
              className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{isLastQuestion ? 'See Final Results' : 'Next Question'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* All Contestants Simultaneous Breakdown + Relative Speed Rankings */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-white/10 pt-3">
            {contestants.map((c) => {
              const sub = rrState.submissionsById[c.id];
              const ranking = rrState.speedRankings.find(
                (r) => r.contestantId === c.id
              );
              const delta = sub?.pointsDelta ?? 0;
              const isSkip = sub?.decision === 'skip';
              const isTimeout = sub?.outcome === 'timeout' || !sub;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#080F26]/90 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {ranking?.speedRank !== null && ranking?.speedRank !== undefined && (
                        <span className="trc-mono rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300">
                          #{ranking.speedRank}
                        </span>
                      )}
                      <span className="font-bold text-white truncate">
                        {c.name}
                      </span>
                    </div>
                    <div className="mt-0.5 text-slate-400">
                      {isSkip
                        ? 'Skipped safely'
                        : isTimeout
                          ? 'No response before deadline'
                          : sub.selectedOptionIndex !== null
                            ? `Picked ${OPTION_LETTERS[sub.selectedOptionIndex]} · ${(
                                sub.elapsedMs / 1000
                              ).toFixed(1)}s`
                            : '—'}
                    </div>
                  </div>
                  <span
                    className={`trc-mono font-extrabold shrink-0 text-right ${
                      delta > 0
                        ? sub?.isPerfectSpeed
                          ? 'text-[#FDE68A]'
                          : 'text-emerald-300'
                        : delta < 0
                          ? 'text-[#F97360]'
                          : 'text-slate-300'
                    }`}
                  >
                    {sub?.feedbackLabel ?? formatSignedPoints(delta)}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-200 border-t border-white/10 pt-3">
            {question.explanation}
          </p>
          {question.attribution && (
            <p className="mt-1.5 text-[11px] text-slate-400">
              Verified Source: {question.attribution}
            </p>
          )}
        </section>
      )}
    </div>
  );
};
