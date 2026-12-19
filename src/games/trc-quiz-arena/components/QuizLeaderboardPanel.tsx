import React, { useState } from 'react';
import { Award, Check, Crown, Flame, Globe, RotateCcw, Trophy, UserCheck } from 'lucide-react';
import type { DailyChallengeSpec, DailyProgress, LeaderboardEntry } from '../types';
import {
  buildAllTimeLeaderboard,
  buildDailyLeaderboard,
} from '../engine/leaderboard';
import { getUpcomingDailyChallenges } from '../engine/dailyChallenge';
import { CATEGORY_LABEL_MAP } from '../data/categories';

export type LeaderboardTab = 'daily' | 'alltime';

interface QuizLeaderboardPanelProps {
  dailyChallenge: DailyChallengeSpec;
  dailyProgress: DailyProgress;
  playerName: string;
  localBestScore: number;
  localTotalCorrect: number;
  localTotalAnswered: number;
  initialTab?: LeaderboardTab;
  onOpenProfileStudio?: () => void;
  onClearStats: () => void;
  onPlayDaily?: () => void;
}

export const QuizLeaderboardPanel: React.FC<QuizLeaderboardPanelProps> = ({
  dailyChallenge,
  dailyProgress,
  playerName,
  localBestScore,
  localTotalCorrect,
  localTotalAnswered,
  initialTab = 'daily',
  onOpenProfileStudio,
  onClearStats,
  onPlayDaily,
}) => {
  const [tab, setTab] = useState<LeaderboardTab>(initialTab);

  const dailyEntries: LeaderboardEntry[] = buildDailyLeaderboard({
    dateKey: dailyChallenge.dateKey,
    playerName,
    dailyProgress,
  });

  const allTimeEntries: LeaderboardEntry[] = buildAllTimeLeaderboard({
    playerName,
    dailyProgress,
    localBestScore,
    localTotalAnswered,
    localTotalCorrect,
  });

  const activeEntries = tab === 'daily' ? dailyEntries : allTimeEntries;
  const playerRow = activeEntries.find((e) => e.isHuman) ?? null;
  const completedToday = dailyProgress.completedDateKeys.includes(
    dailyChallenge.dateKey
  );
  const rotationSchedule = getUpcomingDailyChallenges(dailyChallenge.dateKey, 7);

  return (
    <section
      data-testid="leaderboard-panel"
      aria-label="Global and daily leaderboard"
      className="trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-700/50">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <h2 className="trc-display text-lg sm:text-xl font-bold text-white">
              Global Leaderboard
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Local browser standings & simulated global challengers · TRC Account bound
          </p>
        </div>

        {/* TRC Account Bound Display Identity */}
        <button
          type="button"
          data-testid="leaderboard-trc-account-btn"
          onClick={onOpenProfileStudio}
          className="inline-flex items-center gap-1.5 min-h-[38px] rounded-xl border border-emerald-400/55 bg-[#0A2520]/90 hover:border-sky-400 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
        >
          <UserCheck className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
          <span>TRC Account: {playerName}</span>
        </button>
      </div>

      {/* Segmented Board Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Leaderboard timeframe"
          className="inline-flex items-center gap-1 rounded-xl bg-[#0A112A] p-1 border border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'daily'}
            data-testid="leaderboard-tab-daily"
            onClick={() => setTab('daily')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'daily'
                ? 'bg-[#17306B] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Today · {dailyChallenge.title}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'alltime'}
            data-testid="leaderboard-tab-alltime"
            onClick={() => setTab('alltime')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'alltime'
                ? 'bg-[#17306B] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All-Time Leaders
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1 trc-mono">
            <Flame className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
            {dailyProgress.currentStreak}d Daily Streak
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="trc-mono text-emerald-300">
            +{dailyProgress.totalBonusEarned} Bonus
          </span>
        </div>
      </div>

      {/* Player Standing Summary Strip */}
      {playerRow ? (
        <div className="rounded-xl border border-[#38BDF8]/60 bg-[#102454]/95 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="trc-mono text-sm font-extrabold text-[#F5B731]">
              #{playerRow.rank}
            </span>
            <div>
              <div className="text-sm font-bold text-white">
                {playerRow.playerName}{' '}
                <span className="text-xs font-medium text-sky-300">(You)</span>
              </div>
              <div className="text-[11px] text-slate-300">
                {playerRow.accuracyPercent}% accuracy · +{playerRow.bonusEarned} bonus
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-300">Total Points</div>
            <div className="trc-mono text-lg font-extrabold text-[#F5B731]">
              {playerRow.totalScore}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-700/70 bg-[#0B122E] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-300">
            {tab === 'daily'
              ? 'Complete today’s featured challenge to place your score on today’s board and claim bonus points.'
              : 'Play a studio round or Daily Challenge to claim a spot on the All-Time leaderboard.'}
          </div>
          {tab === 'daily' && onPlayDaily && !completedToday && (
            <button
              type="button"
              onClick={onPlayDaily}
              className="min-h-[38px] rounded-xl bg-[#F5B731] hover:bg-[#FCD34D] px-4 text-xs font-extrabold text-[#070B1E] cursor-pointer whitespace-nowrap"
            >
              Play Daily
            </button>
          )}
        </div>
      )}

      {/* Ranked Leaderboard Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-700/60 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2 pr-2 font-semibold w-12">Rank</th>
              <th className="py-2 px-2 font-semibold">Challenger</th>
              <th className="py-2 px-2 font-semibold text-right hidden sm:table-cell">
                Acc.
              </th>
              <th className="py-2 px-2 font-semibold text-right hidden sm:table-cell">
                Bonus
              </th>
              <th className="py-2 pl-2 font-semibold text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-sm">
            {activeEntries.map((entry) => {
              const isTop1 = entry.rank === 1;
              const isTop2 = entry.rank === 2;
              const isTop3 = entry.rank === 3;
              return (
                <tr
                  key={entry.id}
                  data-testid={entry.isHuman ? 'leaderboard-player-row' : undefined}
                  className={
                    entry.isHuman
                      ? 'bg-[#122658]/90 text-white'
                      : 'text-slate-200 hover:bg-white/[0.02]'
                  }
                >
                  <td className="py-2.5 pr-2">
                    <span
                      className={`trc-mono inline-flex items-center gap-1 font-bold ${
                        isTop1
                          ? 'text-[#F5B731]'
                          : isTop2
                            ? 'text-slate-200'
                            : isTop3
                              ? 'text-amber-500'
                              : 'text-slate-400'
                      }`}
                    >
                      {isTop1 ? (
                        <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : isTop2 || isTop3 ? (
                        <Award className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Trophy className="w-3 h-3 opacity-35" aria-hidden="true" />
                      )}
                      {entry.rank}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate max-w-[140px] sm:max-w-[180px]">
                        {entry.playerName}
                      </span>
                      {entry.isHuman && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 shrink-0">
                          You
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {entry.regionLabel}
                      {entry.isSimulated ? ' · Simulated' : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right trc-mono text-xs text-slate-300 hidden sm:table-cell">
                    {entry.accuracyPercent}%
                  </td>
                  <td className="py-2.5 px-2 text-right trc-mono text-xs text-emerald-300 hidden sm:table-cell">
                    +{entry.bonusEarned}
                  </td>
                  <td className="py-2.5 pl-2 text-right trc-mono font-bold text-[#FDE68A]">
                    {entry.totalScore}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 7-Day Daily Rotating Spotlight Schedule */}
      {tab === 'daily' && (
        <div
          data-testid="leaderboard-rotation-strip"
          className="pt-3 border-t border-slate-800/80"
        >
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-bold uppercase tracking-wider text-[#F5B731]">
              7-Day Rotating Challenge Schedule
            </span>
            <span className="text-slate-400">
              Same 8 questions worldwide per UTC day
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
            {rotationSchedule.map((item, idx) => {
              const isToday = idx === 0;
              const isDone = dailyProgress.completedDateKeys.includes(item.dateKey);
              const cat = CATEGORY_LABEL_MAP[item.category];
              return (
                <div
                  key={item.dateKey}
                  className={`rounded-xl border px-2 py-1.5 min-w-0 ${
                    isToday
                      ? 'border-[#F5B731]/75 bg-[#1D1B12]/90'
                      : 'border-slate-800/90 bg-[#0A112A]/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-slate-400">
                    <span>{isToday ? 'Today' : idx === 1 ? 'Tmrw' : `+${idx}d`}</span>
                    {isDone && (
                      <Check
                        className="w-3 h-3 text-emerald-400 shrink-0"
                        aria-label="Completed"
                      />
                    )}
                  </div>
                  <div
                    className="mt-0.5 text-[11px] font-bold truncate"
                    style={{ color: isToday ? '#FDE68A' : cat?.accentHex ?? '#38BDF8' }}
                  >
                    {item.title}
                  </div>
                  <div className="text-[10px] text-slate-500 trc-mono">
                    #{item.editionNumber}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Clear Action */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
        <span>
          Daily board rotates at 00:00 UTC · Local scores stored on this device
        </span>
        {(dailyProgress.completedDateKeys.length > 0 || localBestScore > 0) && (
          <button
            type="button"
            onClick={onClearStats}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-[#F97360] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset Local Records</span>
          </button>
        )}
      </div>
    </section>
  );
};
