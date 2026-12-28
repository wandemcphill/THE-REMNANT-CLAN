/**
 * TRC Danfo — Read-Only Live Spectator & Telemetry Panel
 *
 * Allows non-playing users to watch active drivers & live Road Challenges.
 * Strictly read-only: spectators can switch watched drivers or exit, never control
 * a vehicle or mutate player earnings, progress, or career state.
 *
 * Honestly distinguishes:
 * - `READ-ONLY SPECTATOR CAMERA`: local 3D rendering of server-polled vehicle pose (NOT remote video streaming)
 * - `LIVE TELEMETRY VIEWER`: live server-polled metrics without 3D coordinates yet
 */

import React from 'react';
import { AlertTriangle, Camera, Eye, Radio, RefreshCw, ShieldCheck, Users, X } from 'lucide-react';
import type { MultiplayerRaceRoom, RaceParticipant } from '../game/challenge/multiplayerRaceService';

export type SpectatorConnectionState = 'connected' | 'reconnecting' | 'lost';

export interface SpectatorSessionCard {
  sessionId: string;
  driverName: string;
  vehicleClass: string;
  district: string;
  speedKmh: number;
  passengers: number;
  spectatorCount: number;
  isCompetition?: boolean;
  posX?: number | null;
  posY?: number | null;
  posZ?: number | null;
  heading?: number | null;
  lastUpdatedIso?: string | null;
}

export interface WatchedRaceParticipant {
  roomId: string;
  roomCode: string;
  roomStatus: string;
  participant: RaceParticipant;
}

interface SpectatorPanelProps {
  activeSession: SpectatorSessionCard | null;
  watchedRaceParticipant?: WatchedRaceParticipant | null;
  availableSessions: SpectatorSessionCard[];
  activeRaces?: MultiplayerRaceRoom[];
  lastPollIso?: string | null;
  connectionState?: SpectatorConnectionState;
  onReconnect?: () => void;
  onWatchSession: (sessionId: string) => void;
  onWatchRaceParticipant?: (room: MultiplayerRaceRoom, participant: RaceParticipant) => void;
  onExitSpectator: () => void;
}

export function evaluateSpectatorFreshness(
  iso?: string | null,
  connected = true,
  nowMs = Date.now(),
): {
  state: 'live' | 'lagging' | 'stale' | 'disconnected' | 'waiting';
  ageSec: number | null;
  label: string;
  className: string;
} {
  if (!connected) {
    return {
      state: 'disconnected',
      ageSec: null,
      label: 'DISCONNECTED',
      className: 'bg-red-600/25 text-red-300 border-red-500/40',
    };
  }
  if (!iso) {
    return {
      state: 'waiting',
      ageSec: null,
      label: 'WAITING',
      className: 'bg-slate-700/60 text-slate-300 border-slate-600',
    };
  }
  const ageSec = Math.max(0, (nowMs - Date.parse(iso)) / 1000);
  if (!Number.isFinite(ageSec) || ageSec > 15) {
    return {
      state: 'stale',
      ageSec: Number.isFinite(ageSec) ? Math.round(ageSec) : null,
      label: `STALE (${Number.isFinite(ageSec) ? Math.round(ageSec) : '?'}s)`,
      className: 'bg-red-600/25 text-red-200 border-red-500/45',
    };
  }
  if (ageSec > 6) {
    return {
      state: 'lagging',
      ageSec: Math.round(ageSec),
      label: `LAGGING (${Math.round(ageSec)}s)`,
      className: 'bg-amber-600/25 text-amber-300 border-amber-500/40',
    };
  }
  return {
    state: 'live',
    ageSec: Math.round(ageSec),
    label: `LIVE (${Math.round(ageSec)}s)`,
    className: 'bg-emerald-600/25 text-emerald-300 border-emerald-500/40',
  };
}

export const SpectatorPanel: React.FC<SpectatorPanelProps> = ({
  activeSession,
  watchedRaceParticipant = null,
  availableSessions,
  activeRaces = [],
  lastPollIso = null,
  connectionState = 'connected',
  onReconnect,
  onWatchSession,
  onWatchRaceParticipant,
  onExitSpectator,
}) => {
  const activeHas3dCoords = watchedRaceParticipant
    ? Number.isFinite(watchedRaceParticipant.participant.posX) &&
      Number.isFinite(watchedRaceParticipant.participant.posZ)
    : activeSession
      ? Number.isFinite(activeSession.posX) && Number.isFinite(activeSession.posZ)
      : false;

  const modeLabel = activeHas3dCoords ? 'READ-ONLY SPECTATOR CAMERA' : 'LIVE TELEMETRY VIEWER';
  const renderKindNote = activeHas3dCoords
    ? 'Local 3D pose rendering (server-synced · not video stream)'
    : 'Server telemetry feed (no 3D stream)';

  return (
    <div
      data-testid="spectator-panel"
      className="fixed bottom-4 left-4 z-50 w-[370px] max-w-[calc(100vw-2rem)] rounded-xl border border-sky-500/45 p-3.5 text-slate-100 shadow-2xl space-y-2.5"
      style={{ backgroundColor: 'rgba(10, 14, 22, 0.96)' }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          {activeHas3dCoords ? (
            <Camera className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <Radio className="h-4 w-4 text-sky-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300 truncate">
              {modeLabel}
            </div>
            <div className="flex items-center gap-1 text-[9px] text-emerald-300/90">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              Controls locked · cannot steer or mutate earnings
            </div>
            <div className="text-[9px] text-slate-400 truncate">{renderKindNote}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onExitSpectator}
          className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 cursor-pointer shrink-0"
          aria-label="Exit Spectator Mode"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Feed Connection / Recovery Banner */}
      {connectionState !== 'connected' && (
        <div className="flex items-center justify-between gap-2 rounded border border-amber-500/45 bg-amber-950/60 px-2.5 py-1.5 text-[10px] text-amber-200">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {connectionState === 'reconnecting'
              ? 'Feed reconnecting — retrying live sync...'
              : 'Spectator feed connection lost.'}
          </span>
          {onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="flex items-center gap-1 rounded bg-amber-500 px-2 py-0.5 text-[9px] font-extrabold uppercase text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <RefreshCw className="h-2.5 w-2.5" /> Retry
            </button>
          )}
        </div>
      )}

      {/* Active Watched Target */}
      {watchedRaceParticipant ? (() => {
        const p = watchedRaceParticipant.participant;
        const badge = evaluateSpectatorFreshness(p.lastSyncAtIso, p.connected);
        return (
          <div className="rounded-lg border border-sky-500/30 bg-slate-900/90 p-2.5 space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white truncate">
                #{p.rank ?? '-'} {p.driverName}
              </span>
              <span
                data-testid="spectator-freshness-badge"
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{p.vehicleClass.replace(/_/g, ' ')} · Room {watchedRaceParticipant.roomCode}</span>
              <span className="font-mono text-amber-300">{Math.round(p.speedKmh)} km/h</span>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>Remaining: <b className="text-white">{p.distanceRemainingM}m</b> · ETA {p.etaMinutes}m</span>
              <span className={p.isSimulatedAi ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>
                {p.isSimulatedAi ? 'SIMULATED AI' : 'LIVE PLAYER'}
              </span>
            </div>
            {(badge.state === 'stale' || badge.state === 'disconnected') && (
              <div className="rounded border border-amber-500/40 bg-amber-950/50 px-2 py-1 text-[10px] text-amber-200">
                {badge.state === 'disconnected'
                  ? 'Driver disconnected — camera holding last known road pose.'
                  : `Stale camera feed (${badge.ageSec ?? '?'}s since last driver update).`}
              </div>
            )}
            {activeHas3dCoords ? (
              <div className="text-[10px] text-emerald-300" data-testid="spectator-3d-coords">
                Tracking 3D world coords ({Number(p.posX).toFixed(1)}, {Number(p.posZ).toFixed(1)})
              </div>
            ) : (
              <div className="text-[10px] text-amber-300/90">
                Awaiting live 3D coordinates — showing server telemetry
              </div>
            )}
          </div>
        );
      })() : activeSession ? (() => {
        const badge = evaluateSpectatorFreshness(activeSession.lastUpdatedIso, true);
        return (
          <div className="rounded-lg border border-sky-500/30 bg-slate-900/90 p-2.5 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">{activeSession.driverName}</span>
              <span
                data-testid="spectator-freshness-badge"
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${badge.className}`}
              >
                {badge.label}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{activeSession.vehicleClass.replace(/_/g, ' ')} · {activeSession.district} · {activeSession.passengers} pax</span>
              <span className="font-mono text-amber-300">{Math.round(activeSession.speedKmh)} km/h</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-sky-300">
              <Users className="h-3 w-3" /> {activeSession.spectatorCount} watching live
            </div>
          </div>
        );
      })() : (
        <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <Eye className="h-3.5 w-3.5 text-sky-400" />
          Select an active race participant or driver below to watch read-only.
        </p>
      )}

      {/* Active Multiplayer Races */}
      <div className="border-t border-slate-800 pt-2">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
          <span>Active Road Challenges ({activeRaces.length})</span>
          {lastPollIso && (
            <span className="font-normal text-[9px] text-slate-400">
              {connectionState === 'connected' ? '● ' : '○ '}
              Synced {new Date(lastPollIso).toLocaleTimeString()}
            </span>
          )}
        </div>
        {activeRaces.length === 0 ? (
          <p className="text-[10px] text-slate-500">No active server race rooms right now.</p>
        ) : (
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {activeRaces.slice(0, 4).map((r) => (
              <div key={r.roomId} className="rounded border border-slate-800 bg-slate-900/90 px-2 py-1.5 text-[10px] space-y-1">
                <div className="flex items-center justify-between font-bold text-white">
                  <span className="truncate">{r.title}</span>
                  <span className="ml-1 shrink-0 text-amber-300 font-mono">
                    {r.roomCode} · <span className="uppercase text-sky-300">{r.status}</span>
                  </span>
                </div>
                {r.participants.map((p) => {
                  const isWatching =
                    watchedRaceParticipant?.roomId === r.roomId &&
                    watchedRaceParticipant.participant.playerId === p.playerId;
                  const freshness = evaluateSpectatorFreshness(p.lastSyncAtIso, p.connected);
                  return (
                    <button
                      key={p.playerId}
                      type="button"
                      onClick={() => onWatchRaceParticipant?.(r, p)}
                      className={`w-full flex items-center justify-between rounded border px-1.5 py-1 text-left cursor-pointer ${
                        isWatching
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="truncate">
                        #{p.rank ?? '-'} {p.driverName}{' '}
                        <b className={p.isSimulatedAi ? 'text-amber-400' : 'text-emerald-400'}>
                          [{p.isSimulatedAi ? 'SIMULATED AI' : 'LIVE PLAYER'}]
                        </b>
                      </span>
                      <span className="font-mono shrink-0 ml-1 flex items-center gap-1">
                        <span className={`rounded border px-1 text-[8px] ${freshness.className}`}>
                          {freshness.state === 'live' ? 'LIVE' : freshness.state.toUpperCase().slice(0, 4)}
                        </span>
                        {p.distanceRemainingM}m
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Driving Sessions */}
      {availableSessions.length > 0 && (
        <div className="border-t border-slate-800 pt-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Open Lagos Drivers ({availableSessions.length})
          </div>
          <div className="max-h-24 space-y-1 overflow-y-auto">
            {availableSessions.slice(0, 5).map((s) => (
              <button
                key={s.sessionId}
                type="button"
                onClick={() => onWatchSession(s.sessionId)}
                className={`w-full rounded border px-2 py-1 text-left text-[11px] flex items-center justify-between cursor-pointer ${
                  activeSession?.sessionId === s.sessionId && !watchedRaceParticipant
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{s.driverName}</span>
                <span className="text-[10px] text-slate-400">{Math.round(s.speedKmh)} km/h</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
