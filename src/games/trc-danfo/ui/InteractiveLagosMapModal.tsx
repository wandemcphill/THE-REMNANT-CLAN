/**
 * TRC Danfo — Interactive Lagos Map & Route Planner Modal
 *
 * Fast SVG rendering over the real connected V9 road graph (zero extra WebGL context!).
 * Features:
 * - Destination search & origin/destination selection
 * - Fastest, Shortest, and Low-Traffic / Shortcut route comparison
 * - Toggleable overlays: Traffic, Potholes/Roadworks, Flooding/Closures
 * - Honest TRAFFIC SOURCE badge (SIMULATED / HISTORICAL / LIVE) with real vs game-clock timestamps
 * - Lagos Road Challenge race launcher with live player vs opponent ETAs
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  Flag,
  Navigation,
  Search,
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
}) => {
  const [search, setSearch] = useState('');
  const [fromId, setFromId] = useState(nearestNodeId || 'ojota_park');
  const [toId, setToId] = useState(activeRoute?.destinationNodeId || 'yaba_sabo');
  const [showTraffic, setShowTraffic] = useState(true);
  const [showDefects, setShowDefects] = useState(true);
  const [showFloods, setShowFloods] = useState(true);
  const [mapViewMode, setMapViewMode] = useState<'macro' | 'osm'>('macro');
  const [routePref, setRoutePref] = useState<RoutePreference>('fastest');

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

  return (
    <div
      role="dialog"
      aria-label="Interactive Lagos Map"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 15, 0.9)' }}
    >
      <div
        className="w-full max-w-5xl rounded-xl border border-amber-500/40 text-slate-100 shadow-2xl overflow-hidden"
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
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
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
                className={`rounded border px-2.5 py-1 font-semibold ${
                  mapViewMode === 'macro' ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Lagos Macro Graph
              </button>
              {mappedNetwork && (
                <button
                  type="button"
                  onClick={() => setMapViewMode('osm')}
                  className={`rounded border px-2.5 py-1 font-semibold ${
                    mapViewMode === 'osm' ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  Oshodi OSM ({mappedNetwork.segmentCount} roads · {mappedNetwork.provenance?.totalMeasuredRoadKm ?? 0} km)
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowTraffic((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold ${
                  showTraffic ? 'border-amber-500/60 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Traffic Overlay
              </button>
              <button
                type="button"
                onClick={() => setShowDefects((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold ${
                  showDefects ? 'border-orange-500/60 bg-orange-500/20 text-orange-200' : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Potholes &amp; Roadworks
              </button>
              <button
                type="button"
                onClick={() => setShowFloods((v) => !v)}
                className={`rounded border px-2.5 py-1 font-semibold ${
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
                {/* Lagos Lagoon band */}
                <rect x={0} y={248} width={MAP_W} height={74} fill="#10293d" opacity={0.85} />
                <text x={MAP_W - 12} y={290} textAnchor="end" fontSize="10" fill="#5da0c9" fontWeight="700">
                  LAGOS LAGOON
                </text>

                {/* Road edges */}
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

                {/* Pothole / roadwork markers */}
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

                {/* Road nodes */}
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

                {/* Live player position marker */}
                <circle cx={px} cy={pz} r={7} fill="#38bdf8" stroke="#ffffff" strokeWidth="2.5" />
              </svg>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
              Active traffic feed is honestly labeled <b>{trafficSource}</b>. Click any map node to set destination or replan mid-journey.
            </p>
          </div>

          {/* Search, Routes & Lagos Road Challenge */}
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
                  className={`rounded border px-2 py-1 font-bold uppercase tracking-wide ${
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

            <div className="flex flex-col gap-2">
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
                  className="flex flex-col gap-0.5 rounded-lg border border-slate-700 bg-slate-900/90 p-2.5 text-left transition hover:border-amber-400"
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

            {/* Lagos Road Challenge */}
            <div className="rounded-lg border border-slate-700 bg-slate-900/70 p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                  <Flag className="h-3.5 w-3.5" /> Lagos Road Challenge
                </span>
                {roadChallenge && (
                  <button
                    type="button"
                    onClick={onStopChallenge}
                    className="text-[10px] font-semibold text-red-400 hover:underline"
                  >
                    Exit Race
                  </button>
                )}
              </div>
              {roadChallenge ? (
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{roadChallenge.title}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        roadChallenge.opponentKind === 'live_player'
                          ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
                          : 'bg-amber-600/30 text-amber-300 border border-amber-500/50'
                      }`}
                    >
                      {roadChallenge.opponentKind === 'live_player' ? 'LIVE PLAYER' : 'SIMULATED AI'}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-300">
                    <span>You</span>
                    <span>
                      {roadChallenge.playerEtaMinutes} min ETA · {(roadChallenge.playerDistanceRemainingM / 1000).toFixed(1)} km
                    </span>
                  </div>
                  <div className="flex justify-between text-sky-300">
                    <span>{roadChallenge.opponentName}</span>
                    <span>
                      {roadChallenge.opponentEtaMinutes} min ETA · {(roadChallenge.opponentDistanceRemainingM / 1000).toFixed(1)} km
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1">
                  {LAGOS_ROAD_CHALLENGE_PRESETS.slice(0, 3).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onStartChallenge(p.id);
                        onClose();
                      }}
                      className="flex items-center justify-between rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-left text-[11px] text-slate-200 hover:border-amber-400"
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
