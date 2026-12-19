import React from 'react';
import {
  Award,
  Flame,
  Gauge,
  Gift,
  Home,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  AchievementDefinition,
  Contestant,
  DailyBonusBreakdown,
  LocalStats,
  QuizSessionResult,
} from '../types';
import { AI_LEVEL_META, CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';
import { RARITY_LABEL } from '../engine/achievements';
import { formatScoreValue } from '../engine/scoring';
import { QuizArenaHost } from './QuizArenaHost';
import { ContestantAvatar } from './ContestantPodiums';
import { BadgeIcon } from './QuizAchievementsPanel';

interface QuizResultsProps {
  result: QuizSessionResult;
  contestants: Contestant[];
  localStats: LocalStats;
  dailyBonus?: DailyBonusBreakdown | null;
  dailyLeaderboardRank?: number | null;
  newlyUnlockedBadges?: AchievementDefinition[];
  onPlayAgain: () => void;
  onSwitchMode: () => void;
  onReturnToLobby: () => void;
  onViewLeaderboard?: () => void;
}

function getPerformanceSummary(result: QuizSessionResult): string {
  const isSC = result.competitiveMode === 'SPEED_CHALLENGE';
  if (result.finalRank === 1 && result.playerScore > 0) {
    return isSC
      ? 'Blistering response speed and razor-sharp accuracy carried you to the Speed Challenge championship crown!'
      : 'Masterful risk management — rapid answers and calculated skips took you straight to First Place!';
  }
  if (result.finalRank === 1) {
    return 'You outlasted every simulated rival on stage under high-stakes scoring pressure to take 1st Place!';
  }
  if (result.finalRank === 2) {
    return 'Close podium finish! Just a couple of faster correct answers or smarter decisions separated you from the crown.';
  }
  if (result.playerScore < 0) {
    return isSC
      ? 'Those −150 wrong-answer deductions added up! Aim for accurate answers inside the 5-second +200 window to climb straight back onto the podium.'
      : 'Those −150 wrong-answer deductions added up! Remember you can use Skip anytime for 0 penalty when uncertain.';
  }
  return 'Strong studio run — jump back in or switch competitive modes to test a new strategy!';
}

function placeLabel(rank: number): string {
  if (rank === 1) return '1st Place';
  if (rank === 2) return '2nd Place';
  if (rank === 3) return '3rd Place';
  return `${rank}th Place`;
}

export const QuizResults: React.FC<QuizResultsProps> = ({
  result,
  contestants,
  localStats,
  dailyBonus = null,
  dailyLeaderboardRank = null,
  newlyUnlockedBadges = [],
  onPlayAgain,
  onSwitchMode,
  onReturnToLobby,
  onViewLeaderboard,
}) => {
  const isChampion = result.finalRank === 1;
  const isDaily = result.mode === 'daily';
  const isSpeedChallenge = result.competitiveMode === 'SPEED_CHALLENGE';
  const sortedContestants = [...contestants].sort((a, b) => a.rank - b.rank);
  const winner = sortedContestants[0];
  const catMeta = CATEGORY_LABEL_MAP[result.config.category];
  const diffMeta = DIFFICULTY_META[result.config.difficulty];
  const grandTotalScore =
    result.playerScore + (dailyBonus ? dailyBonus.totalBonus : 0);
  const isGrandNegative = grandTotalScore < 0;

  const podiumOrder =
    sortedContestants.length >= 3
      ? [sortedContestants[1], sortedContestants[0], sortedContestants[2]].filter(Boolean)
      : sortedContestants;
  const remainingContestants = sortedContestants.slice(3);

  const fastestLabel =
    result.fastestCorrectMs !== null
      ? `${(result.fastestCorrectMs / 1000).toFixed(2)}s`
      : '—';
  const avgLabel =
    result.averageResponseMs !== null
      ? `${(result.averageResponseMs / 1000).toFixed(2)}s`
      : '—';

  return (
    <div
      data-testid="results-screen"
      className="mx-auto flex w-full max-w-5xl flex-col gap-3.5 sm:gap-4 trc-panel-enter pb-5"
    >
      {/* Championship Hero Banner */}
      <section
        className={`rounded-2xl border p-4 sm:p-6 ${
          isChampion
            ? 'border-[#F5B731]/85 bg-[#1C1A12]/95 shadow-[0_0_52px_rgba(245,183,49,0.22)]'
            : 'border-[#38BDF8]/70 bg-[#0D1A42]/95'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl border ${
                isChampion
                  ? 'border-[#F5B731] bg-[#F5B731]/15 text-[#F5B731]'
                  : 'border-sky-400 bg-sky-400/15 text-sky-300'
              }`}
            >
              {isChampion ? (
                <Trophy className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
              ) : (
                <Award className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
              )}
            </div>

            <div>
              <div
                data-testid="results-mode-label"
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#F5B731]"
              >
                {isSpeedChallenge ? (
                  <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                )}
                <span>
                  {isSpeedChallenge
                    ? 'SPEED CHALLENGE — SIMULTANEOUS RACE'
                    : 'RISK & REWARD — ANSWER OR SKIP'}
                  {isDaily && result.dailyTitle ? ` · ${result.dailyTitle}` : ''}
                </span>
              </div>
              <h2 className="trc-display mt-1 text-2xl sm:text-3xl font-extrabold text-white">
                {isChampion
                  ? 'First Place Victory!'
                  : `${winner?.name ?? 'Challenger'} Wins — You Finished ${placeLabel(result.finalRank)}`}
              </h2>
              <p className="mt-1 text-sm text-slate-300 max-w-2xl">
                {getPerformanceSummary(result)}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <div className="text-xs text-slate-400">
              {isDaily && dailyBonus && dailyBonus.totalBonus > 0
                ? 'Total With Bonus'
                : 'Your Final Score'}
            </div>
            <div
              data-testid="final-player-score"
              className={`trc-mono text-4xl font-extrabold ${
                isGrandNegative ? 'text-[#F97360]' : 'text-[#F5B731]'
              }`}
            >
              {formatScoreValue(grandTotalScore)}
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              {catMeta?.shortLabel ?? result.config.category} · {diffMeta.label} · vs.{' '}
              {AI_LEVEL_META[result.config.aiLevel ?? 'contender'].shortLabel} AI ·{' '}
              {result.totalQuestions}Q
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5 pt-3.5 border-t border-white/10">
          <button
            type="button"
            data-start="true"
            data-testid="play-again-btn"
            onClick={onPlayAgain}
            className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>{isDaily ? 'Practice Replay' : 'Play Again'}</span>
          </button>

          <button
            type="button"
            data-testid="switch-mode-btn"
            onClick={onSwitchMode}
            className="trc-btn-primary inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-bold text-white cursor-pointer whitespace-nowrap"
          >
            <Repeat className="w-4 h-4" aria-hidden="true" />
            <span>
              Switch to {isSpeedChallenge ? 'Risk & Reward' : 'Speed Challenge'}
            </span>
          </button>

          {onViewLeaderboard && (
            <button
              type="button"
              data-testid="results-view-leaderboard-btn"
              onClick={onViewLeaderboard}
              className="trc-btn-ghost inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Trophy className="w-4 h-4 text-[#FDE68A]" aria-hidden="true" />
              <span>Leaderboard</span>
            </button>
          )}

          <button
            type="button"
            data-testid="return-lobby-btn"
            onClick={onReturnToLobby}
            className="trc-btn-ghost inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span>Lobby</span>
          </button>
        </div>
      </section>

      {/* Newly Unlocked Studio Badges */}
      {newlyUnlockedBadges.length > 0 && (
        <section
          data-testid="new-badges-banner"
          aria-label="New studio badges unlocked"
          className="trc-panel-gold rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#F5B731]" aria-hidden="true" />
              <h3 className="trc-display text-base sm:text-lg font-extrabold text-white">
                {newlyUnlockedBadges.length === 1
                  ? 'New Studio Badge Unlocked!'
                  : `${newlyUnlockedBadges.length} New Studio Badges Unlocked!`}
              </h3>
            </div>
            <span className="trc-mono text-xs font-bold text-[#FDE68A]">
              Saved to Trophy Case
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {newlyUnlockedBadges.map((badge) => (
              <div
                key={badge.id}
                data-testid={`new-badge-${badge.id}`}
                className="flex items-start gap-3 rounded-xl border p-3 bg-[#09122B]/95"
                style={{ borderColor: `${badge.accentHex}85` }}
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-[#070D20]"
                  style={{
                    borderColor: `${badge.accentHex}B0`,
                    boxShadow: `0 0 14px ${badge.accentHex}2E`,
                  }}
                >
                  <BadgeIcon
                    iconKey={badge.iconKey}
                    className="w-5 h-5"
                    color={badge.accentHex}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="trc-display text-sm font-bold text-white truncate">
                      {badge.title}
                    </span>
                    <span
                      className="trc-mono text-[10px] font-bold uppercase shrink-0"
                      style={{ color: badge.accentHex }}
                    >
                      {RARITY_LABEL[badge.rarity]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-300">
                    {badge.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Daily Bonus Breakdown */}
      {isDaily && dailyBonus && (
        <section
          data-testid="daily-bonus-breakdown"
          aria-label="Daily challenge bonus rewards"
          className="rounded-2xl border border-emerald-500/55 bg-[#0A2524]/95 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-emerald-300" aria-hidden="true" />
              <h3 className="trc-display text-base sm:text-lg font-bold text-white">
                {dailyBonus.isPracticeReplay
                  ? 'Practice Replay Complete'
                  : 'Daily Bonus Point Rewards Unlocked'}
              </h3>
            </div>
            <div className="flex items-center gap-3">
              {dailyLeaderboardRank && (
                <span className="trc-mono text-xs font-bold text-sky-300">
                  Today’s Board: #{dailyLeaderboardRank}
                </span>
              )}
              <span className="trc-mono text-lg font-extrabold text-emerald-300">
                +{dailyBonus.totalBonus} Bonus Pts
              </span>
            </div>
          </div>

          {dailyBonus.isPracticeReplay ? (
            <p className="mt-3 text-sm text-slate-200">
              You already claimed today’s official bonus rewards. Your best score for today is
              preserved.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
              <div className="rounded-xl bg-[#07181B] border border-emerald-500/30 p-3">
                <div className="text-[11px] text-slate-300">Daily Finish</div>
                <div className="trc-mono mt-1 text-lg font-bold text-emerald-300">
                  +{dailyBonus.completionBonus}
                </div>
              </div>
              <div className="rounded-xl bg-[#07181B] border border-emerald-500/30 p-3">
                <div className="text-[11px] text-slate-300">Accuracy Bonus</div>
                <div className="trc-mono mt-1 text-lg font-bold text-sky-300">
                  +{dailyBonus.accuracyBonus}
                </div>
              </div>
              <div className="rounded-xl bg-[#07181B] border border-emerald-500/30 p-3">
                <div className="text-[11px] text-slate-300">1st Place Bonus</div>
                <div className="trc-mono mt-1 text-lg font-bold text-[#F5B731]">
                  +{dailyBonus.podiumBonus}
                </div>
              </div>
              <div className="rounded-xl bg-[#07181B] border border-emerald-500/30 p-3">
                <div className="inline-flex items-center justify-center gap-1 text-[11px] text-slate-300">
                  <Flame className="w-3 h-3 text-[#F5B731]" aria-hidden="true" />
                  <span>{dailyBonus.dailyStreakDays}d Streak</span>
                </div>
                <div className="trc-mono mt-1 text-lg font-bold text-[#FDE68A]">
                  +{dailyBonus.dailyStreakBonus}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Host Championship Congratulations */}
      <QuizArenaHost
        compact
        hostId={result.config.selectedHostId}
        mood="champion"
        context={{
          competitiveMode: result.competitiveMode,
          playerWon: isChampion,
          playerRank: result.finalRank,
          winnerName: winner?.name,
        }}
      />

      {/* Final Studio Podium */}
      <section
        aria-label="Final podium placement"
        className="trc-panel rounded-2xl p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-700/50">
          <h3 className="trc-display text-lg font-bold text-white">
            Final Studio Podium
          </h3>
          <span className="text-xs text-slate-400">
            Simulated Local Standings · Signed Universal Speed Scores
          </span>
        </div>

        <div
          className={`mt-5 grid grid-cols-1 ${
            podiumOrder.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
          } gap-3 items-end`}
        >
          {podiumOrder.map((c) => {
            const isFirst = c.rank === 1;
            const isSecond = c.rank === 2;
            const isNeg = c.score < 0;
            const heightClass = isFirst
              ? 'sm:min-h-[210px] border-[#F5B731]/80 bg-[#1B1915]/95'
              : isSecond
                ? 'sm:min-h-[175px] border-slate-400/60 bg-[#101A3E]/95'
                : 'sm:min-h-[155px] border-amber-700/65 bg-[#121633]/95';

            return (
              <div
                key={c.id}
                className={`trc-podium-rise flex flex-col justify-between rounded-2xl border p-4 text-center ${heightClass}`}
              >
                <div className="flex flex-col items-center">
                  <span
                    className={`trc-display text-xs font-extrabold uppercase tracking-wider ${
                      isFirst
                        ? 'text-[#F5B731]'
                        : isSecond
                          ? 'text-slate-200'
                          : 'text-amber-500'
                    }`}
                  >
                    {placeLabel(c.rank)}
                  </span>
                  <div className="mt-2.5">
                    <ContestantAvatar
                      avatarId={c.avatarId}
                      accentHex={isFirst ? '#F5B731' : c.accentHex}
                      size={isFirst ? 64 : 52}
                      label={c.name}
                    />
                  </div>
                  <div className="trc-display mt-2 text-base font-bold text-white">
                    {c.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {c.isHuman ? 'Human Contestant' : 'Simulated AI'}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-white/10">
                  <div
                    className={`trc-mono text-2xl font-extrabold ${
                      isNeg ? 'text-[#F97360]' : 'text-white'
                    }`}
                  >
                    {formatScoreValue(c.score)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {c.correctCount} correct · {c.incorrectCount} wrong
                    {isSpeedChallenge
                      ? ` · ${c.perfectSpeedCount}× +200`
                      : ` · ${c.skippedCount} skip`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {remainingContestants.map((entry) => (
          <div
            key={entry.id}
            className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0A112A]/90 px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <span className="trc-mono text-xs font-bold text-slate-400">
                {placeLabel(entry.rank)}
              </span>
              <ContestantAvatar
                avatarId={entry.avatarId}
                accentHex={entry.accentHex}
                size={36}
                label={entry.name}
              />
              <div>
                <span className="text-sm font-semibold text-white">
                  {entry.name}
                </span>
                <span className="ml-2 text-xs text-slate-400">
                  {entry.isHuman ? 'Human Contestant' : 'Simulated AI'}
                </span>
              </div>
            </div>
            <div
              className={`trc-mono text-base font-bold ${
                entry.score < 0 ? 'text-[#F97360]' : 'text-slate-200'
              }`}
            >
              {formatScoreValue(entry.score)} pts
            </div>
          </div>
        ))}
      </section>

      {/* Mode-Specific Performance Breakdown */}
      <section
        aria-label="Detailed performance breakdown"
        className="trc-panel rounded-2xl p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-700/50">
          <h3 className="trc-display text-base font-bold text-white">
            Your {isSpeedChallenge ? 'Speed Challenge' : 'Risk & Reward'} Breakdown
          </h3>
          <span className="text-xs text-slate-400">
            Personal Best — This Device: {localStats.bestScore} pts
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Final Score</div>
            <div
              className={`trc-mono mt-1 text-xl font-bold ${
                result.playerScore < 0 ? 'text-[#F97360]' : 'text-[#F5B731]'
              }`}
            >
              {formatScoreValue(result.playerScore)}
            </div>
          </div>
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Correct</div>
            <div
              data-testid="results-correct-count"
              className="trc-mono mt-1 text-xl font-bold text-emerald-300"
            >
              {result.correctCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Wrong (−150)</div>
            <div
              data-testid="results-incorrect-count"
              className="trc-mono mt-1 text-xl font-bold text-[#F97360]"
            >
              {result.incorrectCount}
            </div>
          </div>
          {isSpeedChallenge ? (
            <>
              <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Perfect Speed (+200)</div>
                <div
                  data-testid="results-perfect-speed"
                  className="trc-mono mt-1 text-xl font-bold text-[#FDE68A]"
                >
                  {result.perfectSpeedCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Avg Speed</div>
                <div
                  data-testid="results-avg-speed"
                  className="trc-mono mt-1 text-xl font-bold text-purple-300"
                >
                  {avgLabel}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Skipped (0)</div>
                <div
                  data-testid="results-skipped-count"
                  className="trc-mono mt-1 text-xl font-bold text-sky-300"
                >
                  {result.skippedCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
                <div className="text-[11px] text-slate-400">Perfect Speed (+200)</div>
                <div
                  data-testid="results-perfect-speed"
                  className="trc-mono mt-1 text-xl font-bold text-[#FDE68A]"
                >
                  {result.perfectSpeedCount}
                </div>
              </div>
            </>
          )}
          <div className="rounded-xl bg-[#0A112A]/90 border border-slate-800 p-3">
            <div className="text-[11px] text-slate-400">Fastest Correct</div>
            <div className="trc-mono mt-1 text-xl font-bold text-sky-300">
              {fastestLabel}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
