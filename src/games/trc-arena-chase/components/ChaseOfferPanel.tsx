import React from 'react';
import type { ChaseOfferOption } from '../game/types';

export interface ChaseOfferPanelProps {
  offers: ChaseOfferOption[];
  selectedOfferId: string | null;
  interactive?: boolean;
  onSelectOffer?: (offerId: string) => void;
  title?: string;
  columns?: 1 | 2;
}

const TONE_STYLES: Record<
  ChaseOfferOption['tone'],
  { border: string; active: string; label: string; dot: string }
> = {
  gold: {
    border: 'border-[#F5C542]/40 hover:border-[#F5C542]/80',
    active: 'border-[#F5C542] bg-[#F5C542]/12 shadow-[0_0_24px_rgba(245,197,66,0.18)]',
    label: 'text-[#F5C542]',
    dot: 'text-[#F5C542]',
  },
  emerald: {
    border: 'border-[#2CEAA3]/35 hover:border-[#2CEAA3]/75',
    active: 'border-[#2CEAA3] bg-[#2CEAA3]/12 shadow-[0_0_24px_rgba(44,234,163,0.16)]',
    label: 'text-[#2CEAA3]',
    dot: 'text-[#2CEAA3]',
  },
  coral: {
    border: 'border-[#FF4D2E]/40 hover:border-[#FF4D2E]/80',
    active: 'border-[#FF4D2E] bg-[#FF4D2E]/12 shadow-[0_0_24px_rgba(255,77,46,0.16)]',
    label: 'text-[#FF4D2E]',
    dot: 'text-[#FF4D2E]',
  },
};

export const ChaseOfferPanel: React.FC<ChaseOfferPanelProps> = ({
  offers,
  selectedOfferId,
  interactive = false,
  onSelectOffer,
  title = 'Supplied Chase Offers',
  columns = 2,
}) => {
  return (
    <section
      aria-label={title}
      className="rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-4"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold tracking-wider text-[#F7F7FA] uppercase">
          {title}
        </h3>
        <span className="font-mono text-[10px] tracking-wider text-[#9CA3B8]">
          Supplied Data Only
        </span>
      </div>

      <div
        className={`grid grid-cols-1 gap-2.5 ${
          columns === 2 ? 'sm:grid-cols-2' : ''
        }`}
      >
        {offers.map((offer) => {
          const isSelected = offer.id === selectedOfferId;
          const styles = TONE_STYLES[offer.tone];

          const content =
            columns === 1 ? (
              <div className="flex w-full flex-col gap-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`font-display text-base font-bold tracking-wide uppercase whitespace-nowrap ${styles.label}`}>
                      {offer.label}
                    </span>
                    {isSelected && (
                      <span className={`font-mono text-[10px] font-semibold uppercase whitespace-nowrap ${styles.dot}`}>
                        · Active
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-medium text-[#9CA3B8] tabular-nums whitespace-nowrap">
                    Step {offer.boardStep}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-xl font-bold tracking-tight text-[#F7F7FA] tabular-nums">
                    {offer.displayValue}
                  </span>
                </div>
                <div className="text-[11px] leading-snug text-[#9CA3B8]">
                  {offer.note}
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col justify-between gap-2 text-left">
                <div className="flex items-start justify-between gap-2">
                  <span className={`font-display text-base font-bold tracking-wide uppercase ${styles.label}`}>
                    {offer.label}
                  </span>
                  <span className="font-mono text-[11px] font-medium text-[#9CA3B8] tabular-nums">
                    Step {offer.boardStep}
                  </span>
                </div>
                <div className="font-display text-2xl font-bold tracking-tight text-[#F7F7FA] tabular-nums">
                  {offer.displayValue}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#9CA3B8]">
                  <span className="truncate">{offer.note}</span>
                  {isSelected && (
                    <span className={`shrink-0 font-mono text-[10px] font-semibold uppercase ${styles.dot}`}>
                      Active
                    </span>
                  )}
                </div>
              </div>
            );

          if (interactive && onSelectOffer && offer.tier !== 'SAFETY') {
            return (
              <button
                key={offer.id}
                type="button"
                onClick={() => onSelectOffer(offer.id)}
                aria-pressed={isSelected}
                className={`rounded-lg border px-3.5 py-2.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] ${
                  isSelected ? styles.active : `bg-[#14171F] ${styles.border}`
                }`}
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={offer.id}
              className={`rounded-lg border px-3.5 py-2.5 ${
                isSelected ? styles.active : `bg-[#14171F]/80 ${styles.border.split(' ')[0]}`
              }`}
            >
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
};
