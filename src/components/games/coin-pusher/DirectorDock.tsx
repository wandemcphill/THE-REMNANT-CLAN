'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type {
  BroadcastCameraShot,
  DropControlMode,
  ExtendedFixtureId,
  GameMode,
} from '@/lib/games/coin-pusher/types';
import { CAMERA_PRESETS } from './DropZoneCamera';
import {
  DEMO_SCENARIOS,
  EXTENDED_FIXTURES,
  EXTENDED_FIXTURE_ORDER,
  type ScenarioId,
} from '@/lib/games/coin-pusher/engine';

export interface DirectorDockProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  gameMode?: GameMode;
  isSpectatorReadOnly?: boolean;
  isBusy: boolean;
  canReplay: boolean;
  pusherRunning: boolean;
  muted: boolean;
  lowData: boolean;
  showPodiums: boolean;
  dropControlMode: DropControlMode;
  cameraPreset: BroadcastCameraShot;
  activeScenario: ScenarioId | null;
  activeExtendedFixture?: ExtendedFixtureId | null;
  scenarioStatusText: string;
  playerCount: number;
  maxPlayers: number;
  shelfCoinCount: number;
  onStartGame: () => void;
  onAddPlayer: () => void;
  onTriggerDrop: () => void;
  onReplayDrop: () => void;
  onResetBoard: () => void;
  onResetGame: () => void;
  onTogglePusher: () => void;
  onToggleMute: () => void;
  onToggleLowData: () => void;
  onTogglePodiums: () => void;
  onToggleControlMode: () => void;
  onSelectCamera: (preset: BroadcastCameraShot) => void;
  onRunScenario: (id: ScenarioId) => void;
  onRunExtendedFixture?: (id: ExtendedFixtureId) => void;
  onOpenModeSelector?: () => void;
}

type DockTab = 'controls' | 'scenarios' | 'fixtures' | 'camera';

const SCENARIO_ORDER: ScenarioId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/**
 * Single unified, collapsible bottom Director & Demonstration Dock.
 * Keeps the central 3D machine 100% unobstructed and slides cleanly down on collapse.
 * In Spectator Read-Only mode, player gameplay controls (Drop Coin, Pusher, Reset Board)
 * are strictly omitted so spectators can never trigger gameplay actions.
 */
export const DirectorDock: React.FC<DirectorDockProps> = ({
  expanded,
  onToggleExpanded,
  gameMode = 'multiplayer',
  isSpectatorReadOnly = false,
  isBusy,
  canReplay,
  pusherRunning,
  muted,
  lowData,
  showPodiums,
  dropControlMode,
  cameraPreset,
  activeScenario,
  activeExtendedFixture = null,
  scenarioStatusText,
  playerCount,
  maxPlayers,
  shelfCoinCount,
  onStartGame,
  onAddPlayer,
  onTriggerDrop,
  onReplayDrop,
  onResetBoard,
  onResetGame,
  onTogglePusher,
  onToggleMute,
  onToggleLowData,
  onTogglePodiums,
  onToggleControlMode,
  onSelectCamera,
  onRunScenario,
  onRunExtendedFixture,
  onOpenModeSelector,
}) => {
  const [tab, setTab] = useState<DockTab>(isSpectatorReadOnly ? 'fixtures' : 'controls');

  useEffect(() => {
    if (isSpectatorReadOnly && tab === 'controls') {
      setTab('fixtures');
    }
  }, [isSpectatorReadOnly, tab]);

  const availableTabs: Array<{ id: DockTab; label: string }> = isSpectatorReadOnly
    ? [
        { id: 'fixtures', label: 'Solo / TV Fixtures A–I' },
        { id: 'camera', label: 'Camera Angles' },
      ]
    : [
        { id: 'controls', label: 'Demo Controls' },
        { id: 'fixtures', label: 'Solo / TV Fixtures A–I' },
        { id: 'scenarios', label: 'Scenarios A–G' },
        { id: 'camera', label: 'Camera Angles' },
      ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-2 sm:bottom-3 z-30 flex flex-col items-center px-2">
      {/* Collapse / Expand Handle */}
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleExpanded();
        }}
        aria-expanded={expanded}
        aria-label={expanded ? 'Hide Director Controls' : 'Show Director Controls'}
        className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-md border border-b-0 border-[#D4AF37]/30 bg-[#0A0E17]/94 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#CBD5E1] hover:text-[#F5D061] transition-colors whitespace-nowrap"
      >
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        <span>
          {expanded
            ? 'Hide Director Dock'
            : isSpectatorReadOnly
              ? 'Broadcast Fixtures & Cameras'
              : 'Demo, Fixtures & Camera Controls'}
        </span>
        <span className="hidden sm:inline text-[#64748B]">·</span>
        <span className="hidden sm:inline font-mono-num text-[#94A3B8]">
          {shelfCoinCount} Coins
        </span>
      </button>

      {/* Collapsible Unified Horizontal Dock */}
      {expanded && (
        <div
          data-testid="director-dock"
          className="pointer-events-auto w-full max-w-[1080px] rounded-xl border border-[#D4AF37]/30 bg-[#090D16]/96 px-3 py-2.5 shadow-[0_16px_42px_rgba(0,0,0,0.85)]"
        >
          {/* Tab Strip + Live Scenario Readout */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#94A3B8]/15 pb-2">
            <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#111827] p-0.5">
              {availableTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setTab(t.id);
                  }}
                  className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === t.id
                      ? 'bg-[#D4AF37] text-[#07090E]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
              {onOpenModeSelector && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenModeSelector();
                  }}
                  className="rounded border border-[#38BDF8]/40 bg-[#10203A] px-2.5 py-1 text-xs font-semibold text-[#7DD3FC] hover:bg-[#1A3359] whitespace-nowrap"
                >
                  Mode: {gameMode === 'daily_tournament' ? 'Daily' : gameMode.toUpperCase()}
                </button>
              )}
            </div>

            <div className="text-[11px] text-[#94A3B8] truncate max-w-[380px]">
              {scenarioStatusText ||
                `Shared Board · ${playerCount} ${playerCount === 1 ? 'Player' : 'Players'} · ${shelfCoinCount} Coins on Shelf`}
            </div>
          </div>

          {/* TAB 1: DEMONSTRATION CONTROLS (Hidden strictly in Read-Only Spectator Mode) */}
          {tab === 'controls' && !isSpectatorReadOnly && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStartGame();
                }}
                className="rounded border border-[#D4AF37]/45 bg-[#151D2E] px-2.5 py-1.5 text-xs font-semibold text-[#F5D061] hover:bg-[#1E293B] whitespace-nowrap shrink-0"
              >
                Start Game
              </button>

              {gameMode === 'multiplayer' && (
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={playerCount >= maxPlayers}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onAddPlayer();
                  }}
                  className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-[#38BDF8]/60 disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  Add Player ({playerCount}/{maxPlayers})
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                disabled={isBusy}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerDrop();
                }}
                className="rounded border border-[#38BDF8]/50 bg-[#1E3A8A]/45 px-2.5 py-1.5 text-xs font-semibold text-[#E0F2FE] hover:bg-[#2563EB]/60 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                Drop Coin
              </button>

              <button
                type="button"
                tabIndex={-1}
                disabled={!canReplay || isBusy}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReplayDrop();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-[#D4AF37]/60 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Replay Drop
              </button>

              <button
                type="button"
                tabIndex={-1}
                disabled={isBusy}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetBoard();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#D4AF37]/50 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Reset Board
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetGame();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-red-400/50 whitespace-nowrap shrink-0"
              >
                Reset Game
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePusher();
                }}
                className={`rounded border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  pusherRunning
                    ? 'border-[#10B981]/50 bg-[#064E3B]/50 text-[#6EE7B7]'
                    : 'border-[#334155] bg-[#111827] text-[#94A3B8]'
                }`}
              >
                Pusher: {pusherRunning ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleControlMode();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-[#38BDF8]/60 whitespace-nowrap shrink-0"
              >
                Aim: {dropControlMode === 'moving_indicator' ? 'Moving Rail' : 'Fixed Slots'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePodiums();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#D4AF37]/50 whitespace-nowrap shrink-0"
              >
                Podiums: {showPodiums ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleLowData();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#10B981]/50 whitespace-nowrap shrink-0"
              >
                Low-Data: {lowData ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className="rounded border border-[#334155] bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#D4AF37]/50 whitespace-nowrap shrink-0"
              >
                Audio: {muted ? 'Muted' : 'On'}
              </button>
            </div>
          )}

          {/* TAB 2: SOLO VS COMPUTER & LIVE SPECTATOR FIXTURES A–I */}
          {tab === 'fixtures' && onRunExtendedFixture && (
            <div className="flex flex-wrap items-center gap-1.5">
              {EXTENDED_FIXTURE_ORDER.map((id) => {
                const fx = EXTENDED_FIXTURES[id];
                const isSelected = activeExtendedFixture === id;
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`fixture-btn-${fx.letter}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRunExtendedFixture(id);
                    }}
                    title={fx.summary}
                    className={`rounded border px-2.5 py-1.5 text-left transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'border-[#38BDF8] bg-[#1D3557] text-white'
                        : 'border-[#334155] bg-[#111827] text-[#E2E8F0] hover:border-[#38BDF8]/60'
                    }`}
                  >
                    <span className="font-mono-num text-[11px] font-bold mr-1 text-[#F5D061]">
                      {fx.letter}
                    </span>
                    <span className="text-xs font-medium">{fx.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 3: ORIGINAL DETERMINISTIC SCENARIOS A–G */}
          {tab === 'scenarios' && !isSpectatorReadOnly && (
            <div className="flex flex-wrap items-center gap-1.5">
              {SCENARIO_ORDER.map((id) => {
                const sc = DEMO_SCENARIOS[id];
                const isSelected = activeScenario === id;
                return (
                  <button
                    key={id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRunScenario(id);
                    }}
                    title={sc.summary}
                    className={`rounded border px-3 py-1.5 text-left transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
                      isSelected
                        ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#F5D061]'
                        : 'border-[#334155] bg-[#111827] text-[#E2E8F0] hover:border-[#D4AF37]/55'
                    }`}
                  >
                    <span className="font-mono-num text-[11px] font-bold mr-1.5 text-[#38BDF8]">
                      {id}
                    </span>
                    <span className="text-xs font-medium">{sc.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 4: CINEMATIC CAMERA PRESETS */}
          {tab === 'camera' && (
            <div className="flex flex-wrap items-center gap-1.5">
              {CAMERA_PRESETS.map((preset) => {
                const active = cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectCamera(preset.id);
                    }}
                    title={preset.label}
                    className={`rounded border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-[#38BDF8] bg-[#2563EB] text-white'
                        : 'border-[#334155] bg-[#111827] text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
