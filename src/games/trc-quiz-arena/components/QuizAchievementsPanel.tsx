import React, { useState } from 'react';
import {
  Award,
  Brain,
  Calendar,
  CheckCircle2,
  Crown,
  Flame,
  Lock,
  Mic,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import type { AchievementDefinition, AchievementProgress } from '../types';
import { ACHIEVEMENTS, RARITY_LABEL } from '../engine/achievements';

export const BadgeIcon: React.FC<{
  iconKey: AchievementDefinition['iconKey'];
  className?: string;
  color?: string;
}> = ({ iconKey, className = 'w-5 h-5', color }) => {
  const style = color ? { color } : undefined;
  switch (iconKey) {
    case 'mic':
      return <Mic className={className} style={style} aria-hidden="true" />;
    case 'crown':
      return <Crown className={className} style={style} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} style={style} aria-hidden="true" />;
    case 'zap':
      return <Zap className={className} style={style} aria-hidden="true" />;
    case 'star':
      return <Star className={className} style={style} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} style={style} aria-hidden="true" />;
    case 'shield':
      return <Shield className={className} style={style} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={className} style={style} aria-hidden="true" />;
    case 'brain':
      return <Brain className={className} style={style} aria-hidden="true" />;
    case 'users':
      return <Users className={className} style={style} aria-hidden="true" />;
    case 'calendar':
      return <Calendar className={className} style={style} aria-hidden="true" />;
    case 'award':
    default:
      return <Award className={className} style={style} aria-hidden="true" />;
  }
};

function formatUnlockDate(iso?: string): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

const RARITY_COLOR: Record<AchievementDefinition['rarity'], string> = {
  bronze: '#F59E0B',
  silver: '#38BDF8',
  gold: '#F5B731',
  mythic: '#FDE047',
};

type BadgeFilter = 'all' | 'championship' | 'unlocked';

interface QuizAchievementsPanelProps {
  progress: AchievementProgress;
}

export const QuizAchievementsPanel: React.FC<QuizAchievementsPanelProps> = ({
  progress,
}) => {
  const [filter, setFilter] = useState<BadgeFilter>('all');
  const unlockedSet = new Set(progress.unlockedIds);
  const unlockedCount = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;
  const totalCount = ACHIEVEMENTS.length;
  const completionPct = Math.round((unlockedCount / totalCount) * 100);
  const championshipCount = ACHIEVEMENTS.filter(
    (a) => a.categoryGroup === 'championship' || a.rarity === 'mythic'
  ).length;

  const visibleBadges = ACHIEVEMENTS.filter((badge) => {
    if (filter === 'championship') {
      return badge.categoryGroup === 'championship' || badge.rarity === 'mythic';
    }
    if (filter === 'unlocked') {
      return unlockedSet.has(badge.id);
    }
    return true;
  });

  return (
    <section
      data-testid="achievements-panel"
      aria-label="Studio badges and achievements"
      className="trc-panel-strong rounded-2xl p-4 sm:p-5"
    >
      {/* Header & Progress Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#F5B731]" aria-hidden="true" />
            <h2 className="trc-display text-lg sm:text-xl font-extrabold text-white">
              Studio Trophy Case &amp; Championship Badges
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Unlock studio milestones and exclusive Daily Championship crowns, streaks &amp; global Top 3 crests.
          </p>
        </div>

        <div className="text-right shrink-0">
          <div
            data-testid="achievements-count"
            className="trc-mono text-lg font-extrabold text-[#F5B731] leading-none"
          >
            {unlockedCount} / {totalCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{completionPct}% unlocked</div>
        </div>
      </div>

      {/* Shimmering Completion Meter */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#070D22] border border-slate-700/60">
        <div
          className="h-full rounded-full trc-progress-shimmer transition-all duration-500"
          style={{ width: `${completionPct}%` }}
        />
      </div>

      {/* Clean Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter badges"
        className="mt-3.5 flex flex-wrap items-center gap-1.5"
      >
        {(
          [
            { id: 'all' as const, label: `All (${totalCount})` },
            { id: 'championship' as const, label: `Championship (${championshipCount})` },
            { id: 'unlocked' as const, label: `Unlocked (${unlockedCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            data-testid={`badge-filter-${tab.id}`}
            onClick={() => setFilter(tab.id)}
            className={`min-h-[36px] rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? tab.id === 'championship'
                  ? 'bg-[#F5B731] text-[#070B1E]'
                  : 'bg-[#17306B] text-white'
                : 'border border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-sky-400/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Responsive Badge Grid */}
      {visibleBadges.length === 0 ? (
        <div className="mt-4 rounded-xl border border-slate-800 bg-[#091026]/85 p-6 text-center text-sm text-slate-300">
          No badges unlocked yet — complete a studio show or today’s Daily Rotating Challenge to earn your first crest!
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visibleBadges.map((badge) => {
            const unlocked = unlockedSet.has(badge.id);
            const isExclusive = Boolean(badge.isChampionshipExclusive);
            const dateLabel = unlocked
              ? formatUnlockDate(progress.unlockedAtById[badge.id])
              : null;
            const rarityColor = RARITY_COLOR[badge.rarity];

            return (
              <div
                key={badge.id}
                data-testid={`badge-card-${badge.id}`}
                data-unlocked={unlocked ? 'true' : 'false'}
                style={
                  unlocked
                    ? {
                        borderColor: `${badge.accentHex}90`,
                        background: `linear-gradient(155deg, ${badge.accentHex}24 0%, rgba(12, 20, 48, 0.96) 72%)`,
                      }
                    : isExclusive
                      ? {
                          borderColor: 'rgba(245, 183, 49, 0.36)',
                        }
                      : undefined
                }
                className={`relative flex items-start gap-3 rounded-xl border p-3 ${
                  unlocked
                    ? 'text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                    : isExclusive
                      ? 'trc-championship-sheen text-slate-300'
                      : 'border-slate-800/80 bg-[#091026]/85 text-slate-400'
                }`}
              >
                {/* Icon Crest */}
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    unlocked
                      ? 'bg-[#080F28]'
                      : isExclusive
                        ? 'border-[#F5B731]/50 bg-[#1B1710] text-[#F5B731]'
                        : 'border-slate-700/60 bg-[#070B1D] text-slate-500'
                  }`}
                  style={
                    unlocked
                      ? {
                          borderColor: `${badge.accentHex}C0`,
                          boxShadow: `0 0 16px ${badge.accentHex}38`,
                        }
                      : undefined
                  }
                >
                  {unlocked ? (
                    <BadgeIcon
                      iconKey={badge.iconKey}
                      className="w-5 h-5"
                      color={badge.accentHex}
                    />
                  ) : isExclusive ? (
                    <Crown className="w-4 h-4 text-[#F5B731]/80" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`trc-display text-sm font-bold leading-tight truncate ${
                        unlocked
                          ? 'text-white'
                          : isExclusive
                            ? 'text-[#FDE68A]'
                            : 'text-slate-300'
                      }`}
                    >
                      {badge.title}
                    </span>
                    <span
                      className="trc-mono text-[10px] font-bold uppercase tracking-wider shrink-0"
                      style={{
                        color: unlocked
                          ? rarityColor
                          : isExclusive
                            ? '#F5B731'
                            : '#64748B',
                      }}
                    >
                      {isExclusive ? 'Exclusive' : RARITY_LABEL[badge.rarity]}
                    </span>
                  </div>

                  <p className="mt-0.5 text-xs leading-snug text-slate-400">
                    {badge.description}
                  </p>

                  <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold">
                    {unlocked ? (
                      <>
                        <CheckCircle2
                          className="w-3 h-3 text-emerald-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-300">
                          Unlocked{dateLabel ? ` · ${dateLabel}` : ''}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-500 uppercase tracking-wider">
                        {isExclusive ? 'Championship Locked' : 'Locked'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
