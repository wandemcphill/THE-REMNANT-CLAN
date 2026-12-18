'use client';

import React from 'react';
import {
  Volume2,
  VolumeX,
  Pause,
  Tv,
  Trophy,
  Gauge,
  LayoutGrid,
  Bot,
} from 'lucide-react';
import type {
  CoinVisualTier,
  DailyTournamentState,
  DropZoneVisualData,
  GameMode,
} from '@/lib/games/coin-pusher/types';
import { DropZoneLiveScoreboard } from './DropZoneLiveScoreboard';

export interface FloatingScorePopup {
  id: string;
  pointValue: number;
  visualTier: CoinVisualTier;
  offsetXPercent: number;
  offsetYPx?: number;
}

export interface CoinScoringDisplayProps {
  data: DropZoneVisualData;
  popups: FloatingScorePopup[];
  lastTurnSummary: {
    points: number;
    coinsCount: number;
    playerName: string;
    visible: boolean;
  } | null;
  broadcastMode: boolean;
  showLeaderboard: boolean;
  muted: boolean;
  lowData: boolean;
  gameMode?: GameMode;
  tournament?: DailyTournamentState | null;
  onToggleBroadcast: () => void;
  onToggleLeaderboard: () => void;
  onToggleMute: () => void;
  onToggleLowData: () => void;
  onPause: () => void;
  onSwitchMode?: () => void;
  embedded?: boolean;
}

const TIER_TEXT_COLOR: Record<CoinVisualTier, string> = {
  bronze: 'text-[#E5A86B]',
  silver: 'text-[#E2E8F0]',
  gold: 'text-[#F5D061]',
  emerald: 'text-[#34D399]',
  royal: 'text-[#38BDF8]',
};

/**
 * Custom inline SVG coin-drop socket pip matching the in-world gold coin silhouette.
 */
function DropSocketPip({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        fill={filled ? '#1E1A0F' : '#0A0E16'}
        stroke={filled ? '#D4AF37' : '#334155'}
        strokeWidth="2"
      />
      {filled ? (
        <>
          <circle cx="12" cy="12" r="6.8" fill="#D4AF37" />
          <circle cx="10.2" cy="10.2" r="2.2" fill="#FDE68A" opacity="0.7" />
        </>
      ) : (
        <circle cx="12" cy="12" r="4" fill="none" stroke="#1E293B" strokeWidth="1.5" />
      )}
    </svg>
  );
}

/**
 * World-matched broadcast scoreboard & pit score callout HUD.
 * Keeps >= 85% of the 3D machine unobstructed with pointer-events: none wrapper
 * and solid/rgba gunmetal surfaces (zero backdrop-filter over WebGL).
 */
export const CoinScoringDisplay: React.FC<CoinScoringDisplayProps> = ({
  data,
  popups,
  lastTurnSummary,
  broadcastMode,
  showLeaderboard,
  muted,
  lowData,
  gameMode = 'multiplayer',
  tournament = null,
  onToggleBroadcast,
  onToggleLeaderboard,
  onToggleMute,
  onToggleLowData,
  onPause,
  onSwitchMode,
  embedded = false,
}) => {

  return (
    <div className={`pointer-events-none z-20 flex flex-col justify-between ${embedded ? "absolute inset-0" : "fixed inset-0"}`}>
      {/* TOP PERIMETER BROADCAST HEADER STRIP */}
      <div className="w-full px-2 pt-2 sm:px-5 sm:pt-4 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-3">
        {/* Left: Active Player + Score + Remaining Drops */}
        <div
          className={`pointer-events-auto flex flex-wrap items-center gap-y-1.5 rounded-lg border border-[#D4AF37]/30 bg-[#0A0E17]/92 px-2.5 py-2 shadow-[0_10px_30px_rgba(0,0,0,0.65)] max-w-full ${
            data.dropsPerTurn > 4
              ? 'gap-x-2.5 sm:gap-x-3.5 sm:px-3 sm:py-2'
              : 'gap-x-3 sm:gap-x-5 sm:px-3.5 sm:py-2.5'
          } ${broadcastMode ? 'sm:px-5 sm:py-3.5' : ''}`}
        >
          {/* Active Player Identity */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div
              className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/60 bg-[#141C2E] font-display text-xs sm:text-sm font-bold text-[#F5D061]"
              aria-hidden="true"
            >
              {data.activePlayer.initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium tracking-wider text-[#94A3B8] whitespace-nowrap">
                <span>
                  {gameMode === 'daily_tournament'
                    ? 'DAILY OPEN'
                    : data.activePlayer.isComputer
                      ? 'CPU TURN'
                      : 'ACTIVE'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[#38BDF8]">
                  {gameMode === 'daily_tournament' && tournament
                    ? `#${tournament.boardSeed % 10000}`
                    : `#${data.activePlayer.orderIndex + 1}/${data.players.length}`}
                </span>
              </div>
              <div
                className={`flex items-center gap-1.5 font-display font-bold text-[#F8FAFC] truncate max-w-[140px] sm:max-w-[220px] ${
                  broadcastMode ? 'text-base sm:text-xl' : 'text-sm sm:text-base'
                }`}
              >
                <span className="truncate">{data.activePlayer.displayName}</span>
                {data.activePlayer.isComputer && (
                  <Bot className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" aria-label="Computer Opponent" />
                )}
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#D4AF37]/20" aria-hidden="true" />

          {/* Score Readouts (tabular-nums integers) */}
          <div className="flex items-center gap-3 sm:gap-5">
            <div>
              <div className="text-[9px] sm:text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                SCORE
              </div>
              <div
                data-testid="active-player-score"
                className={`font-mono-num font-bold leading-none text-[#F5D061] hud-text-shadow ${
                  broadcastMode ? 'text-xl sm:text-3xl' : 'text-lg sm:text-2xl'
                }`}
              >
                {Math.round(data.currentScore)}
              </div>
            </div>

            <div>
              <div className="text-[9px] sm:text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                TURN
              </div>
              <div
                data-testid="turn-total-score"
                className={`font-mono-num font-bold leading-none hud-text-shadow ${
                  data.turnTotal > 0 ? 'text-[#34D399]' : 'text-[#CBD5E1]'
                } ${broadcastMode ? 'text-xl sm:text-3xl' : 'text-lg sm:text-2xl'}`}
              >
                +{Math.round(data.turnTotal)}
              </div>
            </div>

            <div className="hidden md:block">
              <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                PREV
              </div>
              <div className="font-mono-num text-sm font-semibold text-[#94A3B8]">
                {Math.round(data.previousScore)}
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#D4AF37]/20" aria-hidden="true" />

          {/* Drops Remaining Socket Pips */}
          <div className="flex flex-col gap-0.5 sm:gap-1">
            <div className="text-[9px] sm:text-[10px] font-semibold tracking-wider text-[#94A3B8] whitespace-nowrap">
              DROPS{' '}
              <span data-testid="drops-remaining" className="font-mono-num text-[#F8FAFC]">
                {Math.round(data.dropsRemaining)}/{Math.round(data.dropsPerTurn)}
              </span>
            </div>
            <div className={`flex items-center ${data.dropsPerTurn > 4 ? 'gap-0.5' : 'gap-1 sm:gap-1.5'}`}>
              {Array.from({ length: Math.min(8, Math.max(1, data.dropsPerTurn)) }).map((_, i) => (
                <DropSocketPip key={i} filled={i < data.dropsRemaining} />
              ))}
            </div>
          </div>
        </div>

        {/* Right: Compact Utility Action Icons (tabIndex=-1, blur on click so Space never re-clicks them) */}
        <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 rounded-lg border border-[#94A3B8]/20 bg-[#0A0E17]/92 p-1 sm:p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.6)] shrink-0 ml-auto">
          {onSwitchMode && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onSwitchMode();
              }}
              aria-label="Switch Game Mode"
              title="Game Modes (Multiplayer, Solo vs AI, Watch Live, Daily Tournament)"
              className="flex h-8 sm:h-9 items-center gap-1 rounded-md border border-[#D4AF37]/35 bg-[#131926] px-2 text-xs font-semibold text-[#F5D061] hover:border-[#D4AF37]/75 hover:text-white transition-colors"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Modes</span>
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleLeaderboard();
            }}
            aria-label="Toggle Leaderboard"
            title={tournament ? 'Daily Tournament Leaderboard' : 'Leaderboard'}
            className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border transition-colors ${
              showLeaderboard
                ? 'border-[#D4AF37]/70 bg-[#D4AF37]/20 text-[#F5D061]'
                : 'border-transparent bg-[#131926] text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4" />
          </button>

          {embedded ? null : (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleBroadcast();
              }}
              aria-label="Toggle Broadcast Presentation"
              title="Broadcast Mode"
              className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border transition-colors ${
                broadcastMode
                  ? 'border-[#38BDF8]/70 bg-[#2563EB]/25 text-[#38BDF8]'
                  : 'border-transparent bg-[#131926] text-[#CBD5E1] hover:border-[#38BDF8]/40 hover:text-white'
              }`}
            >
              <Tv className="w-4 h-4" />
            </button>
          )}

          {embedded ? null : (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleLowData();
              }}
              aria-label={lowData ? 'Disable Low-Data Mode' : 'Enable Low-Data Mode'}
              title={lowData ? 'Low-Data: On' : 'Low-Data: Off'}
              className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border transition-colors ${
                lowData
                  ? 'border-[#10B981]/70 bg-[#10B981]/20 text-[#34D399]'
                  : 'border-transparent bg-[#131926] text-[#CBD5E1] hover:border-[#10B981]/40 hover:text-white'
              }`}
            >
              <Gauge className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title="Mute (M)"
            className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border transition-colors ${
              muted
                ? 'border-red-500/60 bg-red-950/60 text-red-300'
                : 'border-transparent bg-[#131926] text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-white'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {embedded ? null : (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause Game"
            title="Pause (Esc)"
            className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border border-transparent bg-[#131926] text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-white transition-colors"
          >
            <Pause className="w-4 h-4" />
          </button>
          )}
        </div>
      </div>

      {/* FLOATING PIT SCORE CALLOUTS (+1, +5, +10, +25) */}
      <div className={`pointer-events-none inset-x-0 bottom-[26%] z-30 h-44 sm:bottom-[30%] ${embedded ? "absolute" : "fixed"}`}>
        {popups.map((p) => (
          <div
            key={p.id}
            style={{
              left: `${p.offsetXPercent}%`,
              bottom: `${p.offsetYPx ?? 0}px`,
            }}
            className={`animate-score-float absolute -translate-x-1/2 font-mono-num font-bold tracking-tight hud-text-shadow ${
              broadcastMode ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
            } ${TIER_TEXT_COLOR[p.visualTier]}`}
          >
            +{Math.round(p.pointValue)}
          </div>
        ))}
      </div>

      {/* BRIEF TURN COLLECTION RESOLUTION BANNER */}
      {lastTurnSummary && lastTurnSummary.visible && (
        <div className={`pointer-events-none left-1/2 z-30 -translate-x-1/2 ${embedded ? "absolute top-16" : "fixed top-20 sm:top-24"}`}>
          <div
            data-testid="turn-resolution-banner"
            className={`rounded-lg border px-5 py-2.5 text-center shadow-[0_14px_34px_rgba(0,0,0,0.75)] ${
              lastTurnSummary.points > 0
                ? 'border-[#10B981]/60 bg-[#081A16]/95'
                : 'border-[#94A3B8]/35 bg-[#0C111C]/95'
            }`}
          >
            <div className="text-[11px] font-semibold tracking-wider text-[#94A3B8]">
              {lastTurnSummary.playerName} ·{' '}
              {lastTurnSummary.points > 0
                ? `${lastTurnSummary.coinsCount} ${
                    lastTurnSummary.coinsCount === 1 ? 'COIN' : 'COINS'
                  } COLLECTED`
                : 'NO COINS FELL — SHELF PRESERVED'}
            </div>
            <div
              className={`font-display font-bold tracking-wide ${
                broadcastMode ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
              } ${lastTurnSummary.points > 0 ? 'text-[#34D399]' : 'text-[#CBD5E1]'}`}
            >
              {lastTurnSummary.points > 0
                ? `TURN COLLECTION +${Math.round(lastTurnSummary.points)} PTS`
                : '0 POINTS'}
            </div>
          </div>
        </div>
      )}

      {/* OPTIONAL LEADERBOARD PANEL (Match Standings or Daily Seeded Tournament Leaderboard) */}
      {(showLeaderboard || broadcastMode) && (
        <DropZoneLiveScoreboard
          players={data.players}
          activePlayerId={data.activePlayer.playerId}
          tournament={gameMode === 'daily_tournament' ? tournament : null}
          variant="modal_drawer"
          embedded={embedded}
          onClose={!broadcastMode ? onToggleLeaderboard : undefined}
        />
      )}

      {/* Spacer for bottom interactive buzzer & director dock */}
      <div />
    </div>
  );
};
