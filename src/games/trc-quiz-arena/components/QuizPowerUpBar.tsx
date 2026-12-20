import React from 'react';
import { Scissors, TimerReset, Users } from 'lucide-react';
import type { AudiencePollResult, PowerUpId, PowerUpState } from '../types';

interface QuizPowerUpBarProps {
  powerUps: PowerUpState;
  audiencePoll: AudiencePollResult | null;
  options: [string, string, string, string];
  eliminatedIndices: number[];
  disabled: boolean;
  hideExtraTime?: boolean;
  onUsePowerUp: (id: PowerUpId) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;
const OPTION_ACCENTS = ['#38BDF8', '#F5B731', '#A855F7', '#F97360'] as const;

const POWER_UP_META: Array<{
  id: PowerUpId;
  label: string;
  shortLabel: string;
  hotkey: string;
  description: string;
  accentHex: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'fiftyFifty',
    label: '50/50 Eliminate',
    shortLabel: '50/50',
    hotkey: 'F',
    description: 'Remove 2 wrong answers',
    accentHex: '#F5B731',
    Icon: Scissors,
  },
  {
    id: 'audiencePoll',
    label: 'Studio Audience',
    shortLabel: 'Audience',
    hotkey: 'H',
    description: 'Poll the live crowd',
    accentHex: '#38BDF8',
    Icon: Users,
  },
  {
    id: 'extraTime',
    label: '+10s Extra Time',
    shortLabel: '+10s Time',
    hotkey: 'T',
    description: 'Add 10 seconds to clock',
    accentHex: '#34D399',
    Icon: TimerReset,
  },
];

export const QuizPowerUpBar: React.FC<QuizPowerUpBarProps> = ({
  powerUps,
  audiencePoll,
  options,
  eliminatedIndices,
  disabled,
  hideExtraTime = false,
  onUsePowerUp,
}) => {
  const visiblePowerUps = hideExtraTime
    ? POWER_UP_META.filter((p) => p.id !== 'extraTime')
    : POWER_UP_META;
  const remainingCount = visiblePowerUps.filter((p) => powerUps[p.id]).length;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Broadcast Lifeline Bar */}
      <div
        role="group"
        aria-label="Game show power-up lifelines"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-700/75 bg-[#0A1330]/98 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-[0_6px_22px_rgba(3,7,22,0.55)]"
      >
        <div className="hidden sm:flex items-center gap-2 shrink-0 pr-1">
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FDE68A]">
            Lifelines
          </span>
          <span className="trc-mono rounded-md border border-slate-700/80 bg-[#070D22] px-1.5 py-0.5 text-[11px] font-bold text-slate-300">
            {remainingCount}/{visiblePowerUps.length}
          </span>
        </div>

        <div
          className={`grid ${
            visiblePowerUps.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
          } gap-2 w-full sm:w-auto sm:flex sm:flex-1 sm:justify-end`}
        >
          {visiblePowerUps.map(
            ({ id, label, shortLabel, hotkey, description, accentHex, Icon }) => {
              const available = powerUps[id];
              const isDisabled = disabled || !available;

              return (
                <button
                  key={id}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`powerup-${id}`}
                  title={`${label} — ${description} (${hotkey})`}
                  aria-label={`${label}: ${available ? description : 'already used'}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUsePowerUp(id);
                  }}
                  style={
                    available && !disabled
                      ? {
                          borderColor: `${accentHex}85`,
                          background: `linear-gradient(160deg, ${accentHex}22 0%, rgba(12, 20, 48, 0.96) 75%)`,
                        }
                      : undefined
                  }
                  className={`group relative flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 min-h-[40px] sm:min-h-[42px] rounded-xl border px-2 sm:px-3 py-1.5 text-left transition-all ${
                    available && !disabled
                      ? 'text-white hover:brightness-110 cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : available && disabled
                        ? 'border-slate-700/60 bg-[#0A112A]/80 text-slate-400 cursor-default opacity-70'
                        : 'border-slate-800/80 bg-[#070C1F]/80 text-slate-500 cursor-default opacity-55'
                  }`}
                >
                  <Icon
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="trc-display text-[11px] sm:text-xs font-bold leading-none whitespace-nowrap">
                    <span className="sm:hidden">{available ? shortLabel : 'Used'}</span>
                    <span className="hidden sm:inline">
                      {available ? label : `${shortLabel} · Used`}
                    </span>
                  </span>
                  {available && (
                    <kbd className="hidden md:inline-flex items-center justify-center rounded border border-white/15 bg-[#060B1E] px-1.5 py-0.5 text-[10px] font-bold text-slate-300 leading-none">
                      {hotkey}
                    </kbd>
                  )}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Animated Studio Audience Poll Chart */}
      {audiencePoll && (
        <section
          data-testid="audience-poll-panel"
          aria-label="Studio audience poll results"
          className="trc-panel-enter rounded-2xl border border-[#38BDF8]/65 bg-[#0B193E]/96 px-3.5 py-3 sm:px-4 sm:py-3.5 shadow-[0_8px_28px_rgba(14,165,233,0.16)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              <h3 className="trc-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                Studio Audience Poll
              </h3>
            </div>
            <span className="trc-mono text-[11px] font-semibold text-sky-300">
              Crowd favorite: {LETTERS[audiencePoll.topOptionIndex]} (
              {audiencePoll.percentages[audiencePoll.topOptionIndex]}%)
            </span>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3 items-end">
            {audiencePoll.percentages.map((pct, idx) => {
              const isTop = idx === audiencePoll.topOptionIndex;
              const isEliminated = eliminatedIndices.includes(idx);
              const accent = OPTION_ACCENTS[idx];
              const barHeightPx = isEliminated
                ? 2
                : Math.max(4, Math.round((pct / 100) * 68));

              return (
                <div
                  key={LETTERS[idx]}
                  className={`flex flex-col items-center gap-1.5 ${
                    isEliminated ? 'opacity-40' : ''
                  }`}
                >
                  <span
                    data-testid={`audience-poll-pct-${LETTERS[idx]}`}
                    className={`trc-mono text-xs sm:text-sm font-extrabold leading-none ${
                      isTop ? 'text-[#FDE68A]' : 'text-slate-200'
                    }`}
                  >
                    {pct}%
                  </span>
                  <div className="flex h-[72px] w-full max-w-[68px] items-end justify-center rounded-lg border border-slate-700/60 bg-[#060C21]/90 p-1">
                    <div
                      className="w-full rounded-md transition-all duration-700 ease-out"
                      style={{
                        height: `${barHeightPx}px`,
                        background: isTop
                          ? 'linear-gradient(180deg, #FDE68A 0%, #F5B731 100%)'
                          : `linear-gradient(180deg, ${accent} 0%, ${accent}AA 100%)`,
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-1 text-center">
                    <span
                      className="trc-display text-xs font-extrabold"
                      style={{ color: isTop ? '#FDE68A' : accent }}
                    >
                      {LETTERS[idx]}
                    </span>
                    <span className="hidden sm:inline max-w-[90px] truncate text-[10px] text-slate-400">
                      {options[idx]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
