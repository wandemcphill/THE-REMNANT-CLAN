import React from 'react';
import { Users, Award } from 'lucide-react';
import type {
  BroadcastActivityItem,
  SpectatorMember,
} from '../game/types';

export interface LiveSpectatorPanelProps {
  spectatorCount: number;
  spectators: SpectatorMember[];
  activityStream: BroadcastActivityItem[];
}

export const LiveSpectatorPanel: React.FC<LiveSpectatorPanelProps> = ({
  spectatorCount,
  spectators,
  activityStream,
}) => {
  const topSupporters = [...spectators]
    .sort((a, b) => b.supportCount - a.supportCount)
    .slice(0, 4);

  return (
    <section
      aria-label="Live Spectator Community"
      className="flex flex-col gap-3.5 rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-3.5"
    >
      {/* Count header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#202531] pb-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#2CEAA3]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold tracking-wider text-[#F7F7FA] uppercase">
            Live Audience
          </h3>
        </div>
        <span
          data-testid="live-spectator-count"
          className="font-mono text-sm font-semibold text-[#F7F7FA] tabular-nums"
        >
          {spectatorCount.toLocaleString()} watching
        </span>
      </div>

      {/* Avatar presence strip */}
      <div>
        <div className="mb-2 flex items-center justify-between text-[10px] font-mono text-[#9CA3B8] uppercase">
          <span>Active Viewers</span>
          <span>Present in Studio</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {spectators.map((spec) => (
            <div
              key={spec.id}
              title={`${spec.name} · ${spec.tierLabel}`}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono text-[11px] font-semibold ${
                spec.accent === 'gold'
                  ? 'border-[#F5C542]/60 bg-[#1B1609] text-[#F5C542]'
                  : spec.accent === 'emerald'
                    ? 'border-[#2CEAA3]/55 bg-[#091D16] text-[#2CEAA3]'
                    : spec.accent === 'coral'
                      ? 'border-[#FF4D2E]/55 bg-[#200C08] text-[#FF4D2E]'
                      : 'border-[#3A4154] bg-[#161922] text-[#F7F7FA]'
              }`}
            >
              {spec.initials}
            </div>
          ))}
        </div>
      </div>

      {/* Top supporters */}
      <div className="border-t border-[#202531] pt-3">
        <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] text-[#F5C542] uppercase">
          <Award className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Top Supporters</span>
        </div>
        <ul className="space-y-1.5">
          {topSupporters.map((supporter, index) => (
            <li
              key={supporter.id}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-2 text-[#F7F7FA]/90">
                <span className="w-4 font-mono text-[10px] text-[#6E758A] tabular-nums">
                  {index + 1}.
                </span>
                <span className="font-medium">{supporter.name}</span>
                <span className="text-[10px] text-[#6E758A]">
                  {supporter.tierLabel}
                </span>
              </span>
              <span className="font-mono text-[11px] text-[#F5C542] tabular-nums">
                {supporter.supportCount} pts
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Public activity stream */}
      <div className="border-t border-[#202531] pt-3">
        <div className="mb-2 font-mono text-[10px] text-[#9CA3B8] uppercase">
          Public Activity Stream
        </div>
        <ul className="max-h-[140px] space-y-1.5 overflow-y-auto pr-1">
          {activityStream.slice(0, 6).map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-2 text-[11px] text-[#C7CCD9]"
            >
              <span className="min-w-0 leading-snug">{item.text}</span>
              <span className="shrink-0 font-mono text-[10px] text-[#6E758A] tabular-nums">
                {item.timestampLabel}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
