import React from 'react';
import { Flame, ShieldCheck, Shuffle, ArrowRight } from 'lucide-react';
import type { ChaseOutcomePayload } from '../game/types';

export interface ChaseOutcomePresentationProps {
  outcome: ChaseOutcomePayload;
}

const OUTCOME_STYLE: Record<
  ChaseOutcomePayload['type'],
  {
    container: string;
    accent: string;
    icon: React.ReactNode;
    kicker: string;
  }
> = {
  CAUGHT: {
    container:
      'border-[#FF4D2E] bg-gradient-to-br from-[#2B0C07] via-[#170907] to-[#0B0C10] shadow-[0_0_50px_rgba(255,77,46,0.28)]',
    accent: 'text-[#FF4D2E]',
    icon: <Flame className="h-7 w-7 text-[#FF4D2E]" aria-hidden="true" />,
    kicker: 'Chaser Spotlight · Official Outcome',
  },
  MISDIRECTED: {
    container:
      'border-[#F5C542] bg-gradient-to-br from-[#241B08] via-[#15120A] to-[#0B0C10] shadow-[0_0_45px_rgba(245,197,66,0.2)]',
    accent: 'text-[#F5C542]',
    icon: <Shuffle className="h-7 w-7 text-[#F5C542]" aria-hidden="true" />,
    kicker: 'Divergence Signal · Official Outcome',
  },
  SAFE_ESCAPED: {
    container:
      'border-[#2CEAA3] bg-gradient-to-br from-[#08271B] via-[#0B1712] to-[#0B0C10] shadow-[0_0_50px_rgba(44,234,163,0.24)]',
    accent: 'text-[#2CEAA3]',
    icon: <ShieldCheck className="h-7 w-7 text-[#2CEAA3]" aria-hidden="true" />,
    kicker: 'Top Safety Cleared · Official Outcome',
  },
  CONTINUES: {
    container:
      'border-[#F5C542]/80 bg-gradient-to-br from-[#19150C] via-[#111319] to-[#0B0C10] shadow-[0_0_38px_rgba(245,197,66,0.16)]',
    accent: 'text-[#F5C542]',
    icon: <ArrowRight className="h-7 w-7 text-[#F5C542]" aria-hidden="true" />,
    kicker: 'Next Turn Active · Official Outcome',
  },
};

export const ChaseOutcomePresentation: React.FC<ChaseOutcomePresentationProps> = ({
  outcome,
}) => {
  const style = OUTCOME_STYLE[outcome.type];

  return (
    <section
      aria-label={`Official outcome: ${outcome.headline}`}
      data-testid="chase-outcome-presentation"
      data-outcome={outcome.type}
      className={`animate-reveal-sweep rounded-xl border p-5 ${style.container}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/40">
            {style.icon}
          </div>
          <div>
            <div className={`font-mono text-[11px] font-semibold tracking-wider uppercase ${style.accent}`}>
              {style.kicker}
            </div>
            <h3 className={`mt-0.5 font-display text-4xl font-bold tracking-wider uppercase ${style.accent}`}>
              {outcome.headline}
            </h3>
            <p className="mt-1.5 max-w-xl text-sm text-[#F7F7FA]/88">
              {outcome.summary}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 border-t border-white/10 pt-3 font-mono text-xs tabular-nums sm:border-t-0 sm:pt-0">
          <div className="whitespace-nowrap">
            <div className="text-[10px] text-[#9CA3B8] uppercase">Player</div>
            <div className="text-base font-semibold text-[#F5C542]">
              Step {outcome.playerFinalStep}
            </div>
          </div>
          <div className="whitespace-nowrap">
            <div className="text-[10px] text-[#9CA3B8] uppercase">Chaser</div>
            <div className="text-base font-semibold text-[#FF4D2E]">
              Step {outcome.chaserFinalStep}
            </div>
          </div>
          <div className="whitespace-nowrap">
            <div className="text-[10px] text-[#9CA3B8] uppercase">Status</div>
            <div className="text-sm font-semibold text-[#F7F7FA]">
              {outcome.awardedLabel}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
