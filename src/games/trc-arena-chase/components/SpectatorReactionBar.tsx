import React from 'react';
import {
  Sparkles,
  Zap,
  Eye,
  Hand,
  Heart,
} from 'lucide-react';
import type { SpectatorReactionType } from '../game/types';

export interface SpectatorReactionBarProps {
  reactionTotals: Record<SpectatorReactionType, number>;
  onReaction?: (reaction: SpectatorReactionType) => void;
}

const REACTION_ITEMS: Array<{
  type: SpectatorReactionType;
  label: string;
  accent: string;
  icon: React.ReactNode;
}> = [
  {
    type: 'celebration',
    label: 'Celebrate',
    accent: 'hover:border-[#F5C542]/80 hover:text-[#F5C542]',
    icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    type: 'surprise',
    label: 'Surprise',
    accent: 'hover:border-[#FF4D2E]/80 hover:text-[#FF4D2E]',
    icon: <Zap className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    type: 'suspense',
    label: 'Suspense',
    accent: 'hover:border-[#F5C542]/80 hover:text-[#F5C542]',
    icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    type: 'applause',
    label: 'Applause',
    accent: 'hover:border-[#2CEAA3]/80 hover:text-[#2CEAA3]',
    icon: <Hand className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    type: 'encouragement',
    label: 'Encourage',
    accent: 'hover:border-[#2CEAA3]/80 hover:text-[#2CEAA3]',
    icon: <Heart className="h-3.5 w-3.5" aria-hidden="true" />,
  },
];

export const SpectatorReactionBar: React.FC<SpectatorReactionBarProps> = ({
  reactionTotals,
  onReaction,
}) => {
  return (
    <section
      aria-label="Spectator Quick Reactions"
      className="rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-3.5"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold tracking-wider text-[#F7F7FA] uppercase">
          Audience Reactions
        </h3>
        <span className="font-mono text-[10px] text-[#9CA3B8]">
          Public only · Never sent to contestant
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {REACTION_ITEMS.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => onReaction?.(item.type)}
            className={`flex min-h-[42px] items-center justify-between gap-1.5 rounded-lg border border-[#2B3140] bg-[#14171F] px-2.5 py-2 text-xs font-medium text-[#F7F7FA] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542] ${item.accent}`}
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {item.icon}
              <span>{item.label}</span>
            </span>
            <span className="font-mono text-[11px] text-[#9CA3B8] tabular-nums">
              {reactionTotals[item.type]}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
};
