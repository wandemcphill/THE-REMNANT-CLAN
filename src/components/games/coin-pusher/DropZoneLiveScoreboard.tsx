'use client';

import React from 'react';
import { Bot, Crown, Medal, Trophy, X } from 'lucide-react';
import type { DailyTournamentState, Player, TurnState } from '@/lib/games/coin-pusher/types';

export interface DropZoneLiveScoreboardProps {
  players: Player[];
  activePlayerId: string;
  turnState?: TurnState;
  tournament?: DailyTournamentState | null;
  variant?: 'broadcast_card' | 'modal_drawer';
  onClose?: () => void;
  /** Stay inside the cabinet when the match page can scroll. */
  embedded?: boolean;
}

/**
 * Reusable Live Scoreboard & Daily Tournament Community Leaderboard component.
 * Displays live multi-player / Solo vs Computer standings with tabular-nums,
 * AI difficulty badges, turn progress, and ranked Daily Seeded Tournament entries.
 */
export const DropZoneLiveScoreboard: React.FC<DropZoneLiveScoreboardProps> = ({
  players,
  activePlayerId,
  turnState,
  tournament,
  variant = 'broadcast_card',
  onClose,
  embedded = false,
}) => {
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  if (variant === 'broadcast_card') {
    return (
      <div
        data-testid="live-broadcast-scoreboard"
        className="pointer-events-auto w-[256px] sm:w-[280px] rounded-xl border border-[#D4AF37]/35 bg-[#080C15]/92 p-3 shadow-[0_14px_38px_rgba(0,0,0,0.75)]"
      >
        <div className="mb-2 flex items-center justify-between border-b border-[#D4AF37]/20 pb-1.5">
          <div className="flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span className="font-display text-xs font-bold tracking-wider text-[#F5D061]">
              LIVE SCOREBOARD
            </span>
          </div>
          {turnState && (
            <span className="font-mono-num text-[11px] font-semibold text-[#38BDF8]">
              TURN {turnState.turnNumber}/{turnState.maxTurns}
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          {sortedPlayers.map((p, idx) => {
            const isActive = p.playerId === activePlayerId;
            return (
              <div
                key={p.playerId}
                className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 transition-colors ${
                  isActive
                    ? 'border-[#D4AF37]/70 bg-[#141E33]'
                    : 'border-[#1E293B] bg-[#0D1320]/90'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-num text-[11px] font-bold text-[#64748B] w-4 shrink-0">
                    {idx + 1}.
                  </span>
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-display font-bold ${
                      isActive
                        ? 'bg-[#D4AF37] text-[#07090E]'
                        : 'bg-[#1E293B] text-[#E2E8F0]'
                    }`}
                  >
                    {p.initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-white truncate">
                        {p.displayName}
                      </span>
                      {p.isComputer && (
                        <Bot
                          className="h-3 w-3 shrink-0 text-[#38BDF8]"
                          aria-label="Computer Opponent"
                        />
                      )}
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {p.totalCoinsCollected} coins
                      {isActive ? ' · ON STAGE' : ''}
                    </div>
                  </div>
                </div>

                <div className="font-mono-num text-base font-bold text-[#F5D061] pl-2">
                  {Math.round(p.score)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Modal / Drawer view supporting both Live Match Standings & Daily Seeded Community Leaderboard
  return (
    <div
      data-testid="leaderboard-drawer"
      className={`pointer-events-auto z-30 w-[320px] sm:w-[360px] overflow-y-auto trc-scroll rounded-xl border border-[#D4AF37]/40 bg-[#090D16]/96 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.85)] ${
        embedded ? "absolute right-3 top-16 max-h-[70%]" : "fixed right-3 top-16 sm:right-5 sm:top-20 max-h-[72vh]"
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#D4AF37]/20 pb-2.5">
        <div>
          <h3 className="font-display text-sm font-bold tracking-wider text-[#F5D061]">
            {tournament ? 'DAILY TOURNAMENT LEADERBOARD' : 'TRC ARENA STANDINGS'}
          </h3>
          {tournament && (
            <div className="text-[11px] text-[#38BDF8] font-mono-num">
              {tournament.tournamentCode} · Seed #{tournament.boardSeed}
            </div>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            aria-label="Close Leaderboard"
            className="rounded p-1 text-[#94A3B8] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {tournament ? (
        <div className="space-y-1.5">
          {tournament.leaderboard.length === 0 ? (
            <div className="rounded-lg border border-[#1E293B] bg-[#0F1523] px-3 py-3 text-xs text-[#94A3B8]">
              No completed runs yet today. Finish all {tournament.dropsTotal} drops to post the first Daily Open score.
            </div>
          ) : (
            tournament.leaderboard.slice(0, 10).map((entry, idx) => (
              <div
                key={entry.entryId}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                  entry.isCurrentUser
                    ? 'border-[#38BDF8]/70 bg-[#11223E]'
                    : idx === 0
                      ? 'border-[#D4AF37]/50 bg-[#1A160B]'
                      : 'border-[#1E293B] bg-[#0F1523]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center font-mono-num text-xs font-bold">
                    {idx === 0 ? (
                      <Crown className="h-4 w-4 text-[#F5D061]" />
                    ) : idx === 1 ? (
                      <Medal className="h-4 w-4 text-[#CBD5E1]" />
                    ) : idx === 2 ? (
                      <Medal className="h-4 w-4 text-[#D97706]" />
                    ) : (
                      <span className="text-[#64748B]">#{idx + 1}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {entry.playerName}
                      {entry.isCurrentUser ? ' (You)' : ''}
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {entry.coinsCollected} coins · {entry.dropsUsed}/{tournament.dropsTotal} drops
                    </div>
                  </div>
                </div>
                <div className="font-mono-num text-base font-bold text-[#F5D061] pl-2">
                  {Math.round(entry.score)}
                </div>
              </div>
            ))
          )}
          <div className="pt-2 text-[10px] text-[#64748B]">
            {tournament.leaderboard.some((entry) => entry.isDemoSeed)
              ? 'Demo seeded standings synced locally.'
              : `Live TRC Arena Daily Open standings for ${tournament.dateKey} (UTC).`}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {sortedPlayers.map((p, idx) => {
            const isActive = p.playerId === activePlayerId;
            return (
              <div
                key={p.playerId}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                  isActive
                    ? 'border-[#D4AF37]/60 bg-[#151E31]'
                    : 'border-[#1E293B] bg-[#0F1522]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-num text-xs font-bold text-[#94A3B8] w-4">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-white truncate">
                        {p.displayName}
                      </span>
                      {p.isComputer && (
                        <span className="rounded bg-[#1E3A8A]/60 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#38BDF8]">
                          CPU
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">
                      {p.totalCoinsCollected} coins collected · {p.turnsCompleted} turns
                    </div>
                  </div>
                </div>
                <div className="font-mono-num text-lg font-bold text-[#F5D061]">
                  {Math.round(p.score)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
