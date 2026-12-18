'use client';

import React from 'react';
import { Bot, Camera, Eye, Radio, Trophy, Volume2, VolumeX, Gauge, ArrowLeft } from 'lucide-react';
import type {
  BroadcastCameraShot,
  BroadcastCameraState,
  DropZoneSpectatorData,
  GameEvent,
} from '@/lib/games/coin-pusher/types';
import { BROADCAST_SHOTS } from './DropZoneCamera';
import { DropZoneLiveScoreboard } from './DropZoneLiveScoreboard';

export interface DropZoneBroadcastStudioProps {
  spectatorData: DropZoneSpectatorData;
  cameraState: BroadcastCameraState;
  muted: boolean;
  lowData: boolean;
  latestEvent: GameEvent | null;
  onSelectManualShot: (shot: BroadcastCameraShot) => void;
  onRestoreAutoDirector: () => void;
  onToggleMute: () => void;
  onToggleLowData: () => void;
  onSwitchMode?: () => void;
  /** Bottom clearance if host mounts the Dev Director Dock */
  dockExpanded?: boolean;
  /** Keep the broadcast graphics on the cabinet when the match page can scroll. */
  embedded?: boolean;
}

const SPECTATOR_CAMERA_BAR_SHOTS: BroadcastCameraShot[] = [
  'studio',
  'front',
  'active_podium',
  'buzzer_closeup',
  'upper_drop',
  'playfield',
  'pusher',
  'edge_approach',
  'collection',
  'score',
  'winner_reveal',
];

const SHORT_LABEL_MAP = new Map(BROADCAST_SHOTS.map((s) => [s.id, s.shortLabel]));

/**
 * Television-style broadcast presentation graphics layer for TRC Arena — Drop Zone.
 * Strictly read-only: contains zero coin drop, buzzer, targeting, or pusher controls.
 * Uses perimeter broadcast lower-thirds so >= 85% of the central 3D machine stays clear.
 */
export const DropZoneBroadcastStudio: React.FC<DropZoneBroadcastStudioProps> = ({
  spectatorData,
  cameraState,
  muted,
  lowData,
  latestEvent,
  onSelectManualShot,
  onRestoreAutoDirector,
  onToggleMute,
  onToggleLowData,
  onSwitchMode,
  dockExpanded = false,
  embedded = false,
}) => {
  const { activePlayer, turnState, players, spectator, winner, matchStatus } = spectatorData;
  const sortedWinners = [...players].sort((a, b) => b.score - a.score);
  const champion = winner ?? (matchStatus === 'completed' ? sortedWinners[0] : null);

  return (
    <div
      data-testid="broadcast-studio-overlay"
      data-spectator-readonly={String(spectator.isReadOnly)}
      className={`pointer-events-none z-20 flex flex-col justify-between ${embedded ? "absolute inset-0" : "fixed inset-0"}`}
    >
      {/* TOP PERIMETER: TRC TV BROADCAST BUG (LEFT) + LIVE SCOREBOARD (RIGHT) */}
      <div className="w-full px-3 pt-3 sm:px-5 sm:pt-4 flex items-start justify-between gap-3">
        {/* Left: TRC ARENA Broadcast Network Bug */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex items-center gap-3 rounded-lg border border-[#D4AF37]/40 bg-[#080C15]/94 px-3.5 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.75)]">
            <div className="flex items-center gap-1.5 rounded bg-[#B91C1C] px-2 py-0.5 text-[10px] font-display font-bold tracking-widest text-white">
              <Radio className="h-3 w-3" />
              <span>LIVE</span>
            </div>
            <div className="border-l border-[#D4AF37]/25 pl-3">
              <div className="font-display text-xs font-bold tracking-[0.16em] text-[#F5D061]">
                TRC ARENA · DROP ZONE
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[#CBD5E1]">
                <span>{spectatorData.matchTitle}</span>
                <span className="text-[#475569]">|</span>
                <span className="inline-flex items-center gap-1 text-[#38BDF8]">
                  <Eye className="h-3 w-3" />
                  Read-Only Spectator
                </span>
              </div>
            </div>
          </div>

          {/* Utility row: Switch Mode + Low-Data + Mute */}
          <div className="flex items-center gap-1.5">
            {onSwitchMode && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSwitchMode();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D4AF37]/40 bg-[#0A0F1A]/94 px-2.5 py-1.5 text-xs font-semibold text-[#F5D061] hover:bg-[#161F33] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Modes</span>
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleLowData();
              }}
              aria-label={lowData ? 'Disable Low-Data Mode' : 'Enable Low-Data Mode'}
              className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                lowData
                  ? 'border-[#10B981]/70 bg-[#064E3B]/75 text-[#34D399]'
                  : 'border-[#334155] bg-[#0A0F1A]/92 text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Gauge className="h-4 w-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute Broadcast Audio' : 'Mute Broadcast Audio'}
              className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                muted
                  ? 'border-red-500/60 bg-red-950/75 text-red-300'
                  : 'border-[#334155] bg-[#0A0F1A]/92 text-[#CBD5E1] hover:text-white'
              }`}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Right: Live Scoreboard (hidden on ultra-narrow screens if crowded, visible sm+) */}
        <div className="hidden sm:block">
          <DropZoneLiveScoreboard
            players={players}
            activePlayerId={activePlayer.playerId}
            turnState={turnState}
            variant="broadcast_card"
          />
        </div>
      </div>

      {/* WINNER PRESENTATION OVERLAY (WHEN MATCH COMPLETED) */}
      {champion && matchStatus === 'completed' && (
        <div
          data-testid="broadcast-winner-banner"
          className={`pointer-events-none z-30 flex justify-center px-4 ${embedded ? "absolute inset-x-0 top-16" : "fixed inset-x-0 top-24"}`}
        >
          <div className="rounded-xl border-2 border-[#D4AF37] bg-[#080C15]/95 px-7 py-4 text-center shadow-[0_20px_60px_rgba(0,0,0,0.85)]">
            <div className="mb-1 inline-flex items-center gap-1.5 text-[11px] font-display font-bold tracking-[0.22em] text-[#38BDF8]">
              <Trophy className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>OFFICIAL TRC ARENA WINNER</span>
            </div>
            <div className="font-display text-2xl sm:text-3xl font-bold text-[#F5D061]">
              {champion.displayName}
            </div>
            <div className="mt-1 font-mono-num text-sm text-[#E2E8F0]">
              FINAL SCORE: <strong className="text-[#34D399]">{Math.round(champion.score)} PTS</strong> ·{' '}
              {champion.totalCoinsCollected} COINS COLLECTED
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM TV BROADCAST LOWER-THIRD + CAMERA DIRECTOR BAR */}
      <div
        className={`pointer-events-none z-20 flex flex-col items-center gap-2 px-3 transition-all ${
          embedded
            ? "absolute inset-x-0 bottom-3"
            : `fixed inset-x-0 ${dockExpanded ? "bottom-[172px] sm:bottom-[148px]" : "bottom-12 sm:bottom-14"}`
        }`}
      >
        {/* TV Broadcast Lower-Third Strip */}
        <div
          data-testid="broadcast-lower-third"
          className="pointer-events-auto w-full max-w-[960px] rounded-xl border border-[#D4AF37]/40 bg-[#080C15]/94 px-4 py-2.5 shadow-[0_16px_42px_rgba(0,0,0,0.82)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Active Player Broadcast Graphic */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/70 bg-[#141E33] font-display text-sm font-bold text-[#F5D061]">
                {activePlayer.initials}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] font-semibold tracking-wider text-[#38BDF8]">
                  <span>ON STAGE NOW</span>
                  {activePlayer.isComputer && (
                    <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                      <Bot className="h-3 w-3" />
                      CPU
                    </span>
                  )}
                  <span className="text-[#64748B]">·</span>
                  <span className="text-[#94A3B8]">
                    TURN {turnState.turnNumber}/{turnState.maxTurns}
                  </span>
                </div>
                <div className="font-display text-base sm:text-lg font-bold text-white truncate">
                  {activePlayer.displayName}
                </div>
              </div>
            </div>

            {/* Live Match Numeric Telemetry */}
            <div className="flex items-center gap-4 sm:gap-6">
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">SCORE</div>
                <div className="font-mono-num text-xl font-bold text-[#F5D061]">
                  {Math.round(turnState.currentScore)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                  TURN TOTAL
                </div>
                <div
                  className={`font-mono-num text-xl font-bold ${
                    turnState.turnTotal > 0 ? 'text-[#34D399]' : 'text-[#CBD5E1]'
                  }`}
                >
                  +{Math.round(turnState.turnTotal)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">DROPS</div>
                <div className="font-mono-num text-base font-bold text-white">
                  {turnState.dropsRemaining}/{turnState.dropsPerTurn}
                </div>
              </div>
              <div className="hidden md:block">
                <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                  COLLECTION
                </div>
                <div className="font-mono-num text-base font-bold text-[#38BDF8]">
                  {turnState.collectedThisTurn.length} coins
                </div>
              </div>
            </div>

            {/* Director Camera Shot Indicator */}
            <div className="hidden lg:block text-right max-w-[230px]">
              <div className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                {cameraState.directorMode === 'auto' ? 'AUTO DIRECTOR CAM' : 'MANUAL SPECTATOR CAM'}
              </div>
              <div
                data-testid="broadcast-active-shot"
                className="text-xs font-semibold text-[#F8FAFC] truncate"
              >
                {cameraState.shotLabel}
              </div>
              {latestEvent?.message && (
                <div className="text-[10px] text-[#38BDF8] truncate">{latestEvent.message}</div>
              )}
            </div>
          </div>

          {/* Read-Only Spectator Camera Selector Bar */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#94A3B8]/15 pt-2">
            <button
              type="button"
              tabIndex={-1}
              data-testid="spectator-auto-director-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestoreAutoDirector();
              }}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                cameraState.directorMode === 'auto'
                  ? 'border-[#D4AF37] bg-[#D4AF37] text-[#07090E]'
                  : 'border-[#D4AF37]/45 bg-[#12192A] text-[#F5D061] hover:bg-[#1E293B]'
              }`}
            >
              <Camera className="h-3 w-3" />
              <span>Automatic Director</span>
            </button>

            {SPECTATOR_CAMERA_BAR_SHOTS.map((shot) => {
              const isManualSelected =
                cameraState.directorMode === 'manual' && cameraState.activeShot === shot;
              const isAutoHighlight =
                cameraState.directorMode === 'auto' && cameraState.activeShot === shot;
              return (
                <button
                  key={shot}
                  type="button"
                  tabIndex={-1}
                  data-testid={`spectator-cam-${shot}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectManualShot(shot);
                  }}
                  className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isManualSelected
                      ? 'border-[#38BDF8] bg-[#2563EB] text-white'
                      : isAutoHighlight
                        ? 'border-[#38BDF8]/60 bg-[#172554]/80 text-[#93C5FD]'
                        : 'border-[#334155] bg-[#0F1523] text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white'
                  }`}
                >
                  {SHORT_LABEL_MAP.get(shot) ?? shot}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
