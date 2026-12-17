'use client';

import React, { useState } from 'react';
import { Bot, Calendar, Eye, Trophy, Users, X } from 'lucide-react';
import type { ComputerDifficulty, DailyTournamentState, GameMode } from '@/lib/games/coin-pusher/types';

export interface ModeLaunchConfig {
  mode: GameMode;
  difficulty?: ComputerDifficulty;
  dropsPerTurn?: number;
  maxTurns?: number;
  spectatorMidGame?: boolean;
}

export interface DropZoneGameModeSelectorProps {
  currentMode: GameMode;
  currentDifficulty: ComputerDifficulty;
  currentDropsPerTurn: number;
  tournament: DailyTournamentState;
  isModal?: boolean;
  onSelectMode: (config: ModeLaunchConfig) => void;
  onClose?: () => void;
}

const DIFFICULTIES: Array<{ id: ComputerDifficulty; label: string; desc: string }> = [
  { id: 'easy', label: 'Easy', desc: 'Loose timing & casual lanes' },
  { id: 'normal', label: 'Normal', desc: 'Reads edge clusters & values' },
  { id: 'hard', label: 'Hard', desc: 'Cascade lookahead tactician' },
];

/**
 * Reusable TRC Arena — Drop Zone Game Mode Selector.
 * Launches all experiences on the exact same 3D coin-pusher machine:
 * 1. Human Multiplayer
 * 2. Solo vs Computer (Easy / Normal / Hard + configurable drops per turn)
 * 3. Live Spectator TV Broadcast (Watch Live)
 * 4. Daily Seeded Tournament & Community Leaderboard
 */
export const DropZoneGameModeSelector: React.FC<DropZoneGameModeSelectorProps> = ({
  currentMode,
  currentDifficulty,
  currentDropsPerTurn,
  tournament,
  isModal = false,
  onSelectMode,
  onClose,
}) => {
  const [difficulty, setDifficulty] = useState<ComputerDifficulty>(currentDifficulty);
  const [dropsPerTurn, setDropsPerTurn] = useState<number>(currentDropsPerTurn);

  const content = (
    <div
      data-testid="game-mode-selector"
      className={`w-full ${
        isModal
          ? 'max-w-[780px] rounded-2xl border border-[#D4AF37]/40 bg-[#080C15]/96 p-5 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.9)]'
          : 'max-w-[540px]'
      }`}
    >
      {isModal && (
        <div className="mb-4 flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
          <div>
            <div className="font-display text-xs font-bold tracking-[0.2em] text-[#38BDF8]">
              TRC ARENA · DROP ZONE
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5D061]">
              SELECT STUDIO EXPERIENCE
            </h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Mode Selector"
              className="rounded-lg border border-[#334155] bg-[#111827] p-2 text-[#CBD5E1] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* 1. HUMAN MULTIPLAYER */}
        <button
          type="button"
          data-testid="mode-multiplayer-btn"
          onClick={() => onSelectMode({ mode: 'multiplayer', dropsPerTurn })}
          className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
            currentMode === 'multiplayer'
              ? 'border-[#D4AF37] bg-[#151D2F]'
              : 'border-[#D4AF37]/30 bg-[#0B111E]/92 hover:border-[#D4AF37]/75 hover:bg-[#121A2C]'
          }`}
        >
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#F5D061]">
                <Users className="h-4 w-4" />
                Human Multiplayer
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#94A3B8]">
                2–6 PLAYERS
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              Shared persistent coin bed with alternating human turns and studio podiums.
            </p>
          </div>
          <div className="mt-2.5 text-[11px] font-display font-bold tracking-wider text-[#38BDF8] group-hover:text-[#7DD3FC]">
            ENTER MULTIPLAYER →
          </div>
        </button>

        {/* 2. SOLO VS COMPUTER */}
        <div
          className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
            currentMode === 'solo'
              ? 'border-[#38BDF8] bg-[#101C32]'
              : 'border-[#38BDF8]/35 bg-[#0B111E]/92 hover:border-[#38BDF8]/75'
          }`}
        >
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#38BDF8]">
                <Bot className="h-4 w-4" />
                Solo vs Computer
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#94A3B8]">
                1P VS AI
              </span>
            </div>

            {/* Difficulty selector */}
            <div className="mt-2 flex items-center gap-1">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  data-testid={`solo-difficulty-${d.id}`}
                  onClick={() => setDifficulty(d.id)}
                  title={d.desc}
                  className={`flex-1 rounded border py-1 text-[11px] font-semibold transition-colors ${
                    difficulty === d.id
                      ? 'border-[#38BDF8] bg-[#2563EB] text-white'
                      : 'border-[#334155] bg-[#0F172A] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {/* Configurable drops per turn */}
            <div className="mt-2 flex items-center justify-between text-[11px] text-[#94A3B8]">
              <span>Drops / Turn</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDropsPerTurn(n)}
                    className={`h-6 w-6 rounded border font-mono-num text-[11px] font-bold ${
                      dropsPerTurn === n
                        ? 'border-[#D4AF37] bg-[#D4AF37] text-[#07090E]'
                        : 'border-[#334155] bg-[#0F172A] text-[#CBD5E1]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="mode-solo-btn"
            onClick={() =>
              onSelectMode({
                mode: 'solo',
                difficulty,
                dropsPerTurn,
                maxTurns: 4,
              })
            }
            className="mt-2.5 w-full rounded-lg bg-[#D4AF37] py-1.5 font-display text-xs font-bold tracking-wider text-[#07090E] hover:bg-[#E7C65B] transition-colors"
          >
            PLAY SOLO ({difficulty.toUpperCase()}) →
          </button>
        </div>

        {/* 3. LIVE SPECTATOR (WATCH LIVE TV MODE) */}
        <button
          type="button"
          data-testid="mode-spectator-btn"
          onClick={() => onSelectMode({ mode: 'spectator', spectatorMidGame: true })}
          className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
            currentMode === 'spectator'
              ? 'border-[#EF4444] bg-[#1C1119]'
              : 'border-[#94A3B8]/30 bg-[#0B111E]/92 hover:border-[#EF4444]/70 hover:bg-[#141422]'
          }`}
        >
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#F8FAFC]">
                <Eye className="h-4 w-4 text-[#EF4444]" />
                Watch Live (Spectator)
              </span>
              <span className="rounded bg-[#B91C1C] px-1.5 py-0.5 text-[9px] font-display font-bold tracking-widest text-white">
                TV LIVE
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              Read-only televised broadcast with Automatic Camera Director, manual angles, and live scoreboard.
            </p>
          </div>
          <div className="mt-2.5 text-[11px] font-display font-bold tracking-wider text-[#F87171] group-hover:text-[#FCA5A5]">
            TUNE IN LIVE →
          </div>
        </button>

        {/* 4. DAILY SEEDED TOURNAMENT & LEADERBOARD */}
        <button
          type="button"
          data-testid="mode-tournament-btn"
          onClick={() => onSelectMode({ mode: 'daily_tournament', dropsPerTurn: 6 })}
          className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
            currentMode === 'daily_tournament'
              ? 'border-[#10B981] bg-[#0B1F1B]'
              : 'border-[#10B981]/35 bg-[#0B111E]/92 hover:border-[#10B981]/80 hover:bg-[#0C1C19]'
          }`}
        >
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#34D399]">
                <Trophy className="h-4 w-4" />
                Daily Tournament
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num text-[10px] font-semibold text-[#94A3B8]">
                <Calendar className="h-3 w-3" />
                {tournament.dateKey}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#CBD5E1]">
              6-drop run on today&apos;s seeded community board (Seed #{tournament.boardSeed}). Top score:{' '}
              <strong className="font-mono-num text-[#F5D061]">
                {tournament.leaderboard[0]?.score ?? 0} pts
              </strong>
              .
            </p>
          </div>
          <div className="mt-2.5 text-[11px] font-display font-bold tracking-wider text-[#34D399] group-hover:text-[#6EE7B7]">
            ENTER DAILY BOARD →
          </div>
        </button>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Game Mode Selector"
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#05080F]/84 p-4"
      >
        {content}
      </div>
    );
  }

  return content;
};
