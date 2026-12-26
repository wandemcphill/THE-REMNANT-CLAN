/**
 * TRC Danfo — Read-Only Spectator Mode Overlay
 *
 * Allows non-playing users to watch active drivers & live Road Challenges.
 * Strictly read-only: spectators can switch watched drivers or exit, never control
 * a vehicle or mutate player earnings/state.
 */

import React from 'react';
import { Eye, Users, X } from 'lucide-react';
import type { MultiplayerRaceRoom } from '../game/challenge/multiplayerRaceService';

export interface SpectatorSessionCard {
  sessionId: string;
  driverName: string;
  vehicleClass: string;
  district: string;
  speedKmh: number;
  passengers: number;
  spectatorCount: number;
  isCompetition?: boolean;
}

interface SpectatorPanelProps {
  activeSession: SpectatorSessionCard | null;
  availableSessions: SpectatorSessionCard[];
  activeRaces?: MultiplayerRaceRoom[];
  onWatchSession: (sessionId: string) => void;
  onExitSpectator: () => void;
}

export const SpectatorPanel: React.FC<SpectatorPanelProps> = ({
  activeSession,
  availableSessions,
  activeRaces = [],
  onWatchSession,
  onExitSpectator,
}) => {
  return (
    <div
      className="fixed bottom-4 left-4 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-sky-500/40 p-3.5 text-slate-100 shadow-2xl"
      style={{ backgroundColor: 'rgba(10, 14, 22, 0.94)' }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
            Spectator Mode · Read-Only
          </span>
        </div>
        <button
          type="button"
          onClick={onExitSpectator}
          className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 cursor-pointer"
          aria-label="Exit Spectator Mode"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {activeSession ? (
        <div className="mt-2.5 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white">{activeSession.driverName}</span>
            <span className="font-mono-num text-amber-300">{Math.round(activeSession.speedKmh)} km/h</span>
          </div>
          <div className="text-[11px] text-slate-400">
            {activeSession.vehicleClass.replace(/_/g, ' ')} · {activeSession.district} · {activeSession.passengers} pax
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-sky-300">
            <Users className="h-3 w-3" /> {activeSession.spectatorCount} watching live
          </div>
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-slate-400">Select an active Lagos driver to watch live.</p>
      )}

      {availableSessions.length > 0 && (
        <div className="mt-3 max-h-28 space-y-1 overflow-y-auto">
          {availableSessions.slice(0, 5).map((s) => (
            <button
              key={s.sessionId}
              type="button"
              onClick={() => onWatchSession(s.sessionId)}
              className={`w-full rounded border px-2 py-1 text-left text-[11px] flex items-center justify-between cursor-pointer ${
                activeSession?.sessionId === s.sessionId
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{s.driverName}</span>
              <span className="text-[10px] text-slate-400">{Math.round(s.speedKmh)} km/h</span>
            </button>
          ))}
        </div>
      )}

      {activeRaces.length > 0 && (
        <div className="mt-3 border-t border-slate-800 pt-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Active Road Challenges ({activeRaces.length})
          </div>
          {activeRaces.slice(0, 2).map((r) => (
            <div key={r.roomId} className="mt-1 rounded bg-slate-900/90 px-2 py-1.5 text-[10px]">
              <div className="flex justify-between font-bold text-white">
                <span>{r.title}</span>
                <span className="text-amber-300">{r.roomCode}</span>
              </div>
              {r.participants.slice(0, 2).map((p) => (
                <div key={p.playerId} className="flex justify-between text-slate-300">
                  <span>
                    #{p.rank} {p.driverName}{' '}
                    <b className={p.isSimulatedAi ? 'text-amber-400' : 'text-emerald-400'}>
                      [{p.isSimulatedAi ? 'SIMULATED AI' : 'LIVE PLAYER'}]
                    </b>
                  </span>
                  <span className="font-mono-num">{p.distanceRemainingM}m</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
