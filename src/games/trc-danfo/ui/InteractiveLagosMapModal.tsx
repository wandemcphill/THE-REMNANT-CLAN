/**
 * TRC Danfo — Interactive Lagos Map & Route Planner Modal
 *
 * Fast SVG rendering over the real connected V9 & expanded OSM road graphs (zero extra WebGL context!).
 * Features:
 * - Destination search & origin/destination selection
 * - Fastest, Shortest, and Low-Traffic / Shortcut route comparison
 * - Toggleable overlays: Traffic, Potholes/Roadworks, Flooding/Closures
 * - Honest TRAFFIC SOURCE badge (SIMULATED / HISTORICAL / LIVE) with real vs game-clock timestamps
 * - Real server-authoritative Multiplayer Road Challenge rooms (`/api/danfo/races`)
 *   plus clearly labelled Solo vs SIMULATED AI quick-race launcher.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Flag,
  Navigation,
  RefreshCw,
  Search,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  LagosCalendarState,
  RoadChallengeSession,
  RoadConditionDefect,
  RoutePlan,
  RoutePreference,
  TrafficSegmentStatus,
  TrafficSourceKind,
  VehicleClassId,
  WeatherType,
} from '../types';
import type { RealLaneNetworkData } from '../game/roads/laneNetwork';
import type { MultiplayerRaceRoom } from '../game/challenge/multiplayerRaceService';
import type { RaceNetworkStatus } from '../game/challenge/raceSyncClient';
import { LAGOS_ROAD_CHALLENGE_PRESETS } from '../game/challenge/roadChallengeService';
import {
  computeAlternativeRoutes,
  LAGOS_ROAD_EDGES,
  LAGOS_ROAD_NODES,
  NODE_MAP,
} from '../game/roads/roadGraph';

interface InteractiveLagosMapModalProps {
  open: boolean;
  onClose: () => void;
  playerX: number;
  playerZ: number;
  nearestNodeId: string;
  vehicleClass: VehicleClassId;
  weather: WeatherType;
  rushHourMultiplier: number;
  trafficSource: TrafficSourceKind;
  trafficFetchedAtIso: string;
  trafficSegments: Record<string, TrafficSegmentStatus>;
  roadDefects: RoadConditionDefect[];
  calendar: LagosCalendarState;
  activeRoute: RoutePlan | null;
  onSelectRoute: (route: RoutePlan) => void;
  roadChallenge: RoadChallengeSession | null;
  onStartChallenge: (presetId: string) => void;
  onStopChallenge: () => void;
  gameTimeLabel: string;
  mappedNetwork?: RealLaneNetworkData | null;
  // Real server-authoritative multiplayer room props
  currentPlayerId?: string;
  isAuthenticated?: boolean;
  activeRaceRoom?: MultiplayerRaceRoom | null;
  availableRaceRooms?: MultiplayerRaceRoom[];
  raceBusy?: boolean;
  raceError?: string | null;
  raceNetworkStatus?: RaceNetworkStatus;
  onCreateRaceRoom?: (presetId: string, includeSimulatedAi: boolean) => void;
  onJoinRaceRoom?: (roomCode: string) => void;
  onStartRaceRoom?: () => void;
  onReconnectRaceRoom?: () => void;
  onLeaveRaceRoom?: () => void;
  onRefreshRaceRoom?: () => void;
  onDeleteRaceRoom?: () => void;
}

const MAP_W = 460;
const MAP_H = 380;
function toSvg(x: number, z: number): [number, number] {
  const nx = (x + 150) / 340;
  const nz = (z + 225) / 700;
  return [22 + nx * (MAP_W - 44), 20 + nz * (MAP_H - 40)];
}

export const InteractiveLagosMapModal: React.FC<InteractiveLagosMapModalProps> = ({
  open,
  onClose,
  playerX,
  playerZ,
  nearestNodeId,
  vehicleClass,
  weather,
  rushHourMultiplier,
  trafficSource,
  trafficFetchedAtIso,
  trafficSegments,
  roadDefects,
  calendar,
  activeRoute,
  onSelectRoute,
  roadChallenge,
  onStartChallenge,
  onStopChallenge,
  gameTimeLabel,
  mappedNetwork,
  currentPlayerId,
  isAuthenticated = false,
  activeRaceRoom = null,
  availableRaceRooms = [],
  raceBusy = false,
  raceError = null,
  raceNetworkStatus = 'online',
  onCreateRaceRoom,
  onJoinRaceRoom,
  onStartRaceRoom,
  onReconnectRaceRoom,
  onLeaveRaceRoom,
  onRefreshRaceRoom,
  onDeleteRaceRoom,
}) => {
  const [search, setSearch] = useState('');
  const [fromId, setFromId] = useState(nearestNodeId || 'ojota_park');
  const [toId, setToId] = useState(activeRoute?.destinationNodeId || 'yaba_sabo');
  const [showTraffic, setShowTraffic] = useState(true);
  const [showDefects, setShowDefects] = useState(true);
  const [showFloods, setShowFloods] = useState(true);
  const [mapViewMode, setMapViewMode] = useState<'macro' | 'osm'>('macro');
  const [routePref, setRoutePref] = useState<RoutePreference>('fastest');
  const [selectedPresetId, setSelectedPresetId] = useState(LAGOS_ROAD_CHALLENGE_PRESETS[0].id);
  const [includeAiInRoom, setIncludeAiInRoom] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const filteredNodes = useMemo(
    () =>
      LAGOS_ROAD_NODES.filter(
        (n) =>
          !search.trim() ||
          n.name.toLowerCase().includes(search.toLowerCase()) ||
          n.district.toLowerCase().includes(search.toLowerCase()),
      ),
    [search],
  );

  const altRoutes = useMemo(
    () =>
      computeAlternativeRoutes({
        fromNodeId: fromId,
        toNodeId: toId,
        vehicleClass,
        weather,
        rushHourMultiplier,
        trafficSegments,
        roadConditions: roadDefects,
      }),
    [fromId, toId, vehicleClass, weather, rushHourMultiplier, trafficSegments, roadDefects],
  );

  if (!open) return null;

  const [px, pz] = toSvg(playerX, playerZ);
  const badgeColor =
    trafficSource === 'LIVE'
      ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/40'
      : trafficSource === 'HISTORICAL'
        ? 'bg-sky-600/25 text-sky-300 border-sky-500/40'
        : 'bg-amber-600/25 text-amber-300 border-amber-500/40';

  const isHost = Boolean(activeRaceRoom && currentPlayerId && activeRaceRoom.hostPlayerId === currentPlayerId);
  const myParticipant = activeRaceRoom?.participants.find((p) => p.playerId === currentPlayerId);
  const joinableRooms = availableRaceRooms.filter(
    (r) => r.status === 'lobby' && r.roomId !== activeRaceRoom?.roomId,
  );

  return (
    <div
      role="dialog"
      aria-label="Interactive Lagos Map"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      style={{ backgroundColor: 'rgba(6, 9, 15, 0.92)' }}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-xl border border-amber-500/40 text-slate-100 shadow-2xl"
        style={{ backgroundColor: '#10151f' }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3">
          <div className="flex items-center gap-3">
            <Navigation className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-extrabold tracking-wide text-amber-400">
                INTERACTIVE LAGOS MAP &amp; ROUTE PLANNER
              </h2>
              <p className="text-[11px] text-slate-400">
                Game Clock: {gameTimeLabel} ({calendar.seasonLabel}, Day {calendar.dayNumber}) ·
                Traffic Updated: {new Date(trafficFetchedAtIso).toLocaleTimeString()}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded border px-2 py-0.5 text-[10px] font-bold tracking-wider ${badgeColor}`}>
              {trafficSource} TRAFFIC
            </span>
            <button
              type="button"
              aria-label="Close Map"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-5">
          {/* Interactive SVG Map */}
          <div className="lg:col-span-3 flex flex-col gap-2">
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => setMapViewMode('macro')}
                className={`rounded border px-2.5 py-1 font-semibold cursor-pointer ${
                  mapViewMode === 'macro' ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Lagos Macro Graph
              </button>
              {mappedNetwork && (
                <button
                  type="button"
                  onClick={() => setMapViewMode('osm')}
                  className={`rounded border px-2.5 py-1 font-semibold cursor-pointer ${
                    mapViewMode === 'osm' ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  Oshodi OSM ({mappedNetwork.segmentCount} roads · {mappedNetwork.provenance?.totalMeasuredRoadKm ?? 0} km)
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowTraffic((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold cursor-pointer ${
                  showTraffic ? 'border-amber-500/60 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Traffic Overlay
              </button>
              <button
                type="button"
                onClick={() => setShowDefects((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold cursor-pointer ${
                  showDefects ? 'border-orange-500/60 bg-orange-500/20 text-orange-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Potholes &amp; Roadworks
              </button>
              <button
                type="button"
                onClick={() => setShowFloods((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold cursor-pointer ${
                  showFloods ? 'border-sky-500/60 bg-sky-500/20 text-sky-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                <CloudRain className="mr-1 inline h-3.5 w-3.5" />
                Flooding ({Math.round(calendar.drainageOverflowLevel * 100)}%)
              </button>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0b1019] p-2">
              {mapViewMode === 'osm' && mappedNetwork ? (
                <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="h-[340px] w-full">
                  {(() => {
                    const r = mappedNetwork.cropRadiusM || 1000;
                    const osmToSvg = (ox: number, oz: number): [number, number] => [
                      20 + ((ox + r) / (r * 2)) * (MAP_W - 40),
                      20 + ((oz + r) / (r * 2)) * (MAP_H - 40),
                    ];
                    const [opx, opz] = osmToSvg(playerX, playerZ);
                    return (
                      <>
                        {mappedNetwork.segments.map((seg) => {
                          const d = seg.points
                            .map((pt, i) => {
                              const [sx, sy] = osmToSvg(pt[0], pt[1]);
                              return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
                            })
                            .join(' ');
                          const isExp = ['motorway', 'trunk', 'motorway_link', 'trunk_link'].includes(seg.roadClass);
                          const isArt = ['primary', 'secondary', 'tertiary'].includes(seg.roadClass);
                          return (
                            <path
                              key={seg.id}
                              d={d}
                              fill="none"
                              stroke={seg.isFlyover ? '#facc15' : isExp ? '#f97316' : isArt ? '#94a3b8' : '#334155'}
                              strokeWidth={isExp ? 2.6 : isArt ? 1.5 : 0.85}
                              strokeOpacity={isExp ? 0.95 : 0.72}
                            />
                          );
                        })}
                        {(mappedNetwork.busStops ?? []).map((stop) => {
                          const [bx, by] = osmToSvg(stop.x, stop.z);
                          return <circle key={stop.id} cx={bx} cy={by} r={3.2} fill="#38bdf8" stroke="#0f172a" strokeWidth="1" />;
                        })}
                        <circle cx={opx} cy={opz} r={6} fill="#22c55e" stroke="#ffffff" strokeWidth="2" />
                        <text x={14} y={MAP_H - 10} fontSize="9.5" fill="#94a3b8" fontWeight="600">
                          MEASURED EPSG:32631 · {mappedNetwork.segmentCount} real OSM segments · {mappedNetwork.busStopCount ?? 0} stops
                        </text>
                      </>
                    );
                  })()}
                </svg>
              ) : (
                <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="h-[340px] w-full">
                  <rect x={0} y={248} width={MAP_W} height={74} fill="#10293d" opacity={0.85} />
                  <text x={MAP_W - 12} y={290} textAnchor="end" fontSize="10" fill="#5da0c9" fontWeight="700">
                    LAGOS LAGOON
                  </text>

                  {LAGOS_ROAD_EDGES.map((edge) => {
                    const a = NODE_MAP[edge.from];
                    const b = NODE_MAP[edge.to];
                    if (!a || !b) return null;
                    const [x1, y1] = toSvg(a.x, a.z);
                    const [x2, y2] = toSvg(b.x, b.z);
                    const isActive = activeRoute?.steps.some((s) => s.edgeId === edge.id);
                    const cong = trafficSegments[edge.id]?.congestion ?? edge.baseTraffic;
                    const flooded = roadDefects.some(
                      (d) => d.edgeId === edge.id && (d.kind === 'flooded_road' || d.kind === 'temp_closure'),
                    );
                    let stroke = '#475569';
                    if (showFloods && flooded) stroke = '#38bdf8';
                    else if (isActive) stroke = '#f4b806';
                    else if (showTraffic) stroke = cong >= 0.72 ? '#ef4444' : cong >= 0.5 ? '#f59e0b' : '#22c55e';
                    return (
                      <line
                        key={edge.id}
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={stroke}
                        strokeWidth={isActive ? 5.5 : 3}
                        strokeLinecap="round"
                        opacity={isActive ? 1 : 0.78}
                      />
                    );
                  })}

                  {showDefects &&
                    roadDefects
                      .filter((d) => d.kind === 'pothole' || d.kind === 'damaged_surface' || d.kind === 'roadworks')
                      .map((d) => {
                        const [dx, dy] = toSvg(d.x, d.z);
                        return (
                          <g key={d.id}>
                            <circle cx={dx} cy={dy} r={6} fill={d.kind === 'roadworks' ? '#f97316' : '#f59e0b'} stroke="#0f172a" strokeWidth="1.5" />
                          </g>
                        );
                      })}

                  {LAGOS_ROAD_NODES.map((n) => {
                    const [nx, ny] = toSvg(n.x, n.z);
                    const isSel = n.id === toId;
                    return (
                      <g key={n.id} className="cursor-pointer" onClick={() => setToId(n.id)}>
                        <circle
                          cx={nx}
                          cy={ny}
                          r={isSel ? 7 : 5}
                          fill={isSel ? '#f4b806' : n.id === fromId ? '#22c55e' : '#e2e8f0'}
                          stroke="#0f172a"
                          strokeWidth="2"
                        />
                        <text x={nx + 8} y={ny + 3} fontSize="9.5" fill={isSel ? '#f4b806' : '#cbd5e1'} fontWeight="700">
                          {n.name.split('(')[0].trim()}
                        </text>
                      </g>
                    );
                  })}

                  <circle cx={px} cy={pz} r={7} fill="#38bdf8" stroke="#ffffff" strokeWidth="2.5" />
                </svg>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
              Active traffic feed is honestly labeled <b>{trafficSource}</b>. Click any map node to set destination or replan mid-journey.
            </p>
          </div>

          {/* Search, Routes & Online Multiplayer Road Challenge */}
          <div className="lg:col-span-2 flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Lagos destination..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-400 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(['fastest', 'shortest', 'low_traffic'] as RoutePreference[]).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => setRoutePref(pref)}
                  className={`rounded border px-2 py-1 font-bold uppercase tracking-wide cursor-pointer ${
                    routePref === pref
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {pref.replace('_', ' ')}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Origin</span>
                <select
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                >
                  {LAGOS_ROAD_NODES.map((n) => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase text-slate-400">Destination</span>
                <select
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                >
                  {filteredNodes.map((n) => (
                    <option key={n.id} value={n.id}>{n.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Route Options (Replan Safely Anytime)
              </div>
              {altRoutes.map(({ preference, label, route }) => (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => {
                    onSelectRoute(route);
                    onClose();
                  }}
                  className="flex flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900/90 p-2 text-left transition hover:border-amber-400 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300">{label}</span>
                    <span className="font-mono text-xs font-bold text-emerald-300">
                      {route.estimatedMinutes} min · {(route.totalDistanceM / 1000).toFixed(1)} km
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {preference === 'low_traffic' ? 'Shortcut · ' : ''}
                    {route.conductorNote}
                  </span>
                </button>
              ))}
            </div>

            {/* Online Server-Authoritative Multiplayer Road Challenge */}
            <div className="rounded-lg border border-emerald-500/40 bg-slate-900/80 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Users className="h-3.5 w-3.5" /> Online Multiplayer Race
                </span>
                <div className="flex items-center gap-1">
                  {activeRaceRoom && (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase ${
                        raceNetworkStatus === 'online'
                          ? 'border-emerald-500/40 bg-emerald-600/20 text-emerald-200'
                          : raceNetworkStatus === 'offline'
                            ? 'border-red-500/40 bg-red-600/25 text-red-200'
                            : 'border-amber-500/40 bg-amber-600/25 text-amber-200'
                      }`}
                    >
                      NET: {raceNetworkStatus}
                    </span>
                  )}
                  <span className="rounded border border-emerald-500/40 bg-emerald-600/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-200">
                    LIVE SERVER
                  </span>
                </div>
              </div>

              {raceError && (
                <div className="rounded border border-red-500/40 bg-red-950/60 px-2 py-1 text-[10px] text-red-200">
                  {raceError}
                </div>
              )}

              {activeRaceRoom ? (
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between gap-2 rounded bg-slate-950/80 px-2 py-1.5">
                    <div>
                      <div className="font-bold text-white">{activeRaceRoom.title}</div>
                      <div className="text-[10px] text-slate-400">
                        Room: <span className="font-mono font-bold text-amber-300" data-testid="race-room-code">{activeRaceRoom.roomCode}</span> ·{' '}
                        <span className="uppercase font-semibold text-sky-300" data-testid="race-room-status">{activeRaceRoom.status}</span> ·{' '}
                        {activeRaceRoom.totalDistanceM}m
                      </div>
                    </div>
                    {onRefreshRaceRoom && (
                      <button
                        type="button"
                        onClick={onRefreshRaceRoom}
                        disabled={raceBusy}
                        aria-label="Refresh race room"
                        className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 max-h-28 overflow-y-auto" data-testid="race-participants">
                    {activeRaceRoom.participants.map((p) => (
                      <div key={p.playerId} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-[10px]">
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-amber-300 mr-1">#{p.rank ?? '-'}</span>
                          <span className="text-white font-semibold">{p.driverName}</span>
                          <span
                            className={`ml-1 rounded px-1 py-0.2 text-[8px] font-bold uppercase ${
                              p.isSimulatedAi
                                ? 'bg-amber-600/30 text-amber-300'
                                : 'bg-emerald-600/30 text-emerald-300'
                            }`}
                          >
                            {p.isSimulatedAi ? 'SIMULATED AI' : 'LIVE PLAYER'}
                          </span>
                          {!p.connected && (
                            <span className="ml-1 rounded bg-red-600/30 px-1 text-[8px] font-bold uppercase text-red-300">
                              OFFLINE
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-slate-300 shrink-0 ml-1">
                          {p.distanceRemainingM}m · {Math.round(p.speedKmh)}km/h
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {isHost && activeRaceRoom.status === 'lobby' && onStartRaceRoom && (
                      <button
                        type="button"
                        onClick={onStartRaceRoom}
                        disabled={raceBusy}
                        className="rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-extrabold uppercase text-slate-950 hover:bg-emerald-400 cursor-pointer"
                      >
                        Start Race (Host)
                      </button>
                    )}
                    {myParticipant && !myParticipant.connected && onReconnectRaceRoom && (
                      <button
                        type="button"
                        onClick={onReconnectRaceRoom}
                        disabled={raceBusy}
                        className="rounded bg-sky-500 px-2.5 py-1 text-[10px] font-extrabold uppercase text-slate-950 hover:bg-sky-400 cursor-pointer"
                      >
                        Reconnect
                      </button>
                    )}
                    {myParticipant && myParticipant.connected && activeRaceRoom.status !== 'completed' && onLeaveRaceRoom && (
                      <button
                        type="button"
                        onClick={onLeaveRaceRoom}
                        disabled={raceBusy}
                        className="rounded border border-amber-500/40 bg-amber-950/60 px-2 py-1 text-[10px] font-bold uppercase text-amber-200 hover:bg-amber-900/60 cursor-pointer"
                      >
                        Disconnect
                      </button>
                    )}
                    {isHost && activeRaceRoom.status !== 'racing' && onDeleteRaceRoom && (
                      <button
                        type="button"
                        onClick={onDeleteRaceRoom}
                        disabled={raceBusy}
                        className="rounded border border-red-500/40 bg-red-950/60 px-2 py-1 text-[10px] font-bold uppercase text-red-200 hover:bg-red-900/60 cursor-pointer"
                      >
                        Close Room
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-[11px]">
                  {!isAuthenticated && (
                    <p className="text-[10px] text-amber-300">
                      Sign in with your TRC account to host or join live server-authoritative races.
                    </p>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <select
                      aria-label="Race Route Preset"
                      value={selectedPresetId}
                      onChange={(e) => setSelectedPresetId(e.target.value)}
                      className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                    >
                      {LAGOS_ROAD_CHALLENGE_PRESETS.slice(0, 4).map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAiInRoom}
                        onChange={(e) => setIncludeAiInRoom(e.target.checked)}
                      />
                      Include 1 SIMULATED AI pace car
                    </label>
                    {onCreateRaceRoom && (
                      <button
                        type="button"
                        disabled={raceBusy || !isAuthenticated}
                        onClick={() => onCreateRaceRoom(selectedPresetId, includeAiInRoom)}
                        className="rounded bg-emerald-500 px-2.5 py-1.5 text-[11px] font-extrabold uppercase text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                      >
                        {raceBusy ? 'Working...' : 'Create Online Race Room'}
                      </button>
                    )}
                  </div>

                  {onJoinRaceRoom && (
                    <div className="flex gap-1.5 pt-1 border-t border-slate-800">
                      <input
                        type="text"
                        maxLength={6}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        placeholder="ROOM CODE"
                        aria-label="Join Race Room Code"
                        className="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] uppercase text-white placeholder-slate-500"
                      />
                      <button
                        type="button"
                        disabled={raceBusy || !isAuthenticated || joinCodeInput.length !== 6}
                        onClick={() => onJoinRaceRoom(joinCodeInput)}
                        className="rounded border border-sky-500/60 bg-sky-600/30 px-2.5 py-1 text-[10px] font-extrabold uppercase text-sky-200 hover:bg-sky-600/50 disabled:opacity-40 cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  )}

                  {joinableRooms.length > 0 && onJoinRaceRoom && (
                    <div className="pt-1 border-t border-slate-800 space-y-1">
                      <div className="text-[9px] font-bold uppercase text-slate-400">Open Lobbies</div>
                      {joinableRooms.slice(0, 2).map((r) => (
                        <button
                          key={r.roomId}
                          type="button"
                          onClick={() => onJoinRaceRoom(r.roomCode)}
                          className="w-full flex items-center justify-between rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] hover:border-sky-400 cursor-pointer"
                        >
                          <span className="truncate">{r.title}</span>
                          <span className="font-mono text-amber-300 ml-1">{r.roomCode}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Solo vs SIMULATED AI Challenge (Explicitly labelled) */}
            <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
                  <Flag className="h-3 w-3" /> Solo Quick Race
                  <span className="rounded bg-amber-600/25 border border-amber-500/40 px-1 text-[8px] uppercase text-amber-300">
                    SIMULATED AI
                  </span>
                </span>
                {roadChallenge && (
                  <button
                    type="button"
                    onClick={onStopChallenge}
                    className="text-[10px] font-semibold text-red-400 hover:underline cursor-pointer"
                  >
                    Exit Solo
                  </button>
                )}
              </div>
              {roadChallenge ? (
                <div className="space-y-1 text-[10px]">
                  <div className="flex justify-between text-emerald-300">
                    <span>You</span>
                    <span>{roadChallenge.playerEtaMinutes}m · {(roadChallenge.playerDistanceRemainingM / 1000).toFixed(1)}km</span>
                  </div>
                  <div className="flex justify-between text-sky-300">
                    <span>{roadChallenge.opponentName}</span>
                    <span>{roadChallenge.opponentEtaMinutes}m · {(roadChallenge.opponentDistanceRemainingM / 1000).toFixed(1)}km</span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1">
                  {LAGOS_ROAD_CHALLENGE_PRESETS.slice(0, 2).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onStartChallenge(p.id);
                        onClose();
                      }}
                      className="flex items-center justify-between rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-left text-[10px] text-slate-200 hover:border-amber-400 cursor-pointer"
                    >
                      <span>{p.title}</span>
                      <Zap className="h-3 w-3 text-amber-400" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
