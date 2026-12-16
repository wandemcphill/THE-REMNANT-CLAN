import React from 'react';
import { ChevronUp, Compass, Crosshair, Map as MapIcon, Maximize2 } from 'lucide-react';
import { EngineHudSnapshot, InteriorType, VehicleCategory } from '../contracts/types';
import {
  computeHeadingSvgDegrees,
  computeMinimapViewport,
  formatCardinalBearing,
  getBoundaryProximity,
  MinimapMode,
  projectWorldToMinimap,
} from '../sim/minimapProjection';

interface HudMinimapProps {
  hud: EngineHudSnapshot;
  expanded: boolean;
  mode: MinimapMode;
  hiddenByHub: boolean;
  onToggleExpanded: () => void;
  onToggleMode: () => void;
}

const MAP_SIZE = 218;
const MAP_PAD = 15;

function getBuildingColors(type: InteriorType, isActive: boolean): { fill: string; stroke: string } {
  if (isActive) {
    return { fill: '#4c3a1f', stroke: '#f2b857' };
  }
  if (type === 'residence') return { fill: '#2c3d52', stroke: '#6c8eb5' };
  if (type === 'cafe_shop') return { fill: '#46392b', stroke: '#b88f56' };
  return { fill: '#2c3d3b', stroke: '#6a968e' };
}

function getVehicleDimensionsPx(category: VehicleCategory): { w: number; h: number } {
  if (category === 'bus') return { w: 5.4, h: 10.6 };
  if (category === 'suv') return { w: 5.0, h: 8.6 };
  if (category === 'motorcycle' || category === 'keke') return { w: 3.4, h: 6.0 };
  return { w: 4.6, h: 8.0 };
}

export const HudMinimap: React.FC<HudMinimapProps> = ({
  hud,
  expanded,
  mode,
  hiddenByHub,
  onToggleExpanded,
  onToggleMode,
}) => {
  const { minimap } = hud;
  const activeBuilding = minimap.buildings.find((b) => b.isActiveInterior) ?? null;

  // When indoors, playerPos is in room-local coordinates; anchor map marker to the active building
  const mapPlayerX = activeBuilding ? activeBuilding.x : hud.playerPos.x;
  const mapPlayerZ = activeBuilding ? activeBuilding.z : hud.playerPos.z;
  const headingDeg = computeHeadingSvgDegrees(minimap.playerHeading);
  const cardinal = formatCardinalBearing(minimap.playerHeading);
  const boundaryProx = getBoundaryProximity({ x: mapPlayerX, z: mapPlayerZ }, minimap.bounds, 5);

  const viewport = computeMinimapViewport(
    minimap.bounds,
    { x: mapPlayerX, z: mapPlayerZ },
    mode,
    MAP_SIZE,
    MAP_PAD,
  );
  const ppm = viewport.pixelsPerMeter;

  const totalTrackedVehicles = minimap.drivableVehicles.length + minimap.trafficVehicles.length;

  // Compact collapsed chip when user folds the minimap
  if (!expanded) {
    return (
      <div
        data-testid="japa-hud-minimap"
        data-city={hud.cityId}
        data-mode={mode}
        data-expanded="false"
        data-player-x={Math.round(mapPlayerX)}
        data-player-z={Math.round(mapPlayerZ)}
        data-tracked-vehicles={totalTrackedVehicles}
        data-active-vehicle={hud.activeVehicleName ?? 'none'}
        data-near-boundary={boundaryProx.nearBoundary ? 'true' : 'false'}
        className={`${hiddenByHub ? 'hidden md:flex' : 'flex'} pointer-events-auto`}
      >
        <button
          type="button"
          tabIndex={-1}
          data-testid="minimap-toggle-btn"
          aria-expanded={false}
          aria-label="Show district minimap"
          title="Show Minimap (Z)"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleExpanded();
          }}
          className="h-9 px-3 rounded-md border border-white/14 text-xs font-medium text-[#ebe7de] hover:border-[#d99b43] hover:text-white flex items-center gap-2 cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: 'rgba(13, 16, 22, 0.88)' }}
        >
          <MapIcon className="w-3.5 h-3.5 text-[#d99b43]" />
          <span>Map</span>
          <span className="font-mono-num text-[11px] text-[#b5afa2]">{cardinal}</span>
        </button>
      </div>
    );
  }

  // Project district perimeter rectangle
  const nw = projectWorldToMinimap(minimap.bounds.minX, minimap.bounds.minZ, viewport);
  const se = projectWorldToMinimap(minimap.bounds.maxX, minimap.bounds.maxZ, viewport);
  const boundW = se.x - nw.x;
  const boundH = se.y - nw.y;

  // Project road geometry (Main N-S boulevard x=-6.75..6.75, E-W crossroad z=-36.25..-23.75)
  const mainRoadNW = projectWorldToMinimap(-6.75, minimap.bounds.minZ, viewport);
  const mainRoadW = 13.5 * ppm;
  const mainRoadH = (minimap.bounds.maxZ - minimap.bounds.minZ) * ppm;

  const crossRoadNW = projectWorldToMinimap(minimap.bounds.minX, -36.25, viewport);
  const crossRoadW = (minimap.bounds.maxX - minimap.bounds.minX) * ppm;
  const crossRoadH = 12.5 * ppm;

  // Sidewalks flanking the boulevard south of crossroad (z = -23.5..bounds.maxZ)
  const westSwNW = projectWorldToMinimap(-12.75, -23.5, viewport);
  const eastSwNW = projectWorldToMinimap(6.75, -23.5, viewport);
  const swW = 6.0 * ppm;
  const swH = (minimap.bounds.maxZ - -23.5) * ppm;

  // Road centerline X
  const centerLineX = projectWorldToMinimap(0, 0, viewport).x;
  const crossCenterY = projectWorldToMinimap(0, -30, viewport).y;

  // Zebra crosswalk Y coordinates
  const northCrossY = projectWorldToMinimap(0, -22, viewport).y;
  const southCrossY = projectWorldToMinimap(0, 22, viewport).y;

  // Live intersection traffic signal indicator
  const signalPt = projectWorldToMinimap(0, -23.75, viewport);
  const nsSignalColor =
    hud.trafficSignalPhase === 'ns_green'
      ? '#34d375'
      : hud.trafficSignalPhase === 'ns_yellow'
        ? '#f0b844'
        : '#e05a47';

  // Player marker projection
  const playerPt = projectWorldToMinimap(mapPlayerX, mapPlayerZ, viewport);

  // Subtle 10m grid coordinates clipped to district bounds
  const gridXs: number[] = [];
  for (let gx = Math.ceil(minimap.bounds.minX / 10) * 10; gx <= minimap.bounds.maxX; gx += 10) {
    gridXs.push(projectWorldToMinimap(gx, 0, viewport).x);
  }
  const gridZs: number[] = [];
  for (let gz = Math.ceil(minimap.bounds.minZ / 10) * 10; gz <= minimap.bounds.maxZ; gz += 10) {
    gridZs.push(projectWorldToMinimap(0, gz, viewport).y);
  }

  const clipId = `japa-minimap-clip-${hud.cityId}`;
  const perimeterStroke = boundaryProx.nearBoundary ? '#e8ae54' : 'rgba(138, 160, 189, 0.58)';

  return (
    <aside
      aria-label="District minimap"
      data-testid="japa-hud-minimap"
      data-city={hud.cityId}
      data-mode={mode}
      data-expanded="true"
      data-player-x={Math.round(mapPlayerX)}
      data-player-z={Math.round(mapPlayerZ)}
      data-tracked-vehicles={totalTrackedVehicles}
      data-active-vehicle={hud.activeVehicleName ?? 'none'}
      data-near-boundary={boundaryProx.nearBoundary ? 'true' : 'false'}
      className={`${hiddenByHub ? 'hidden md:flex' : 'flex'} pointer-events-auto flex-col w-[238px] rounded-md border border-white/14 text-[#f3f0e8] overflow-hidden`}
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.88)' }}
    >
      {/* Minimap Header Strip */}
      <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Compass className="w-3.5 h-3.5 text-[#d99b43] shrink-0" />
          <span className="text-[11px] font-medium text-[#ede8dd] truncate">
            {hud.districtName || hud.cityName}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="minimap-mode-btn"
            aria-label={mode === 'district' ? 'Switch minimap to follow radar' : 'Switch minimap to full district view'}
            title={mode === 'district' ? 'Switch to Follow Zoom' : 'Switch to Full District'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMode();
            }}
            className="h-6 px-1.5 rounded border border-white/12 text-[10px] font-medium text-[#cfc9bc] hover:border-[#d99b43] hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(22, 27, 36, 0.9)' }}
          >
            {mode === 'district' ? (
              <Maximize2 className="w-2.5 h-2.5 text-[#d99b43]" />
            ) : (
              <Crosshair className="w-2.5 h-2.5 text-[#d99b43]" />
            )}
            <span>{mode === 'district' ? 'District' : 'Follow'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="minimap-toggle-btn"
            aria-expanded={true}
            aria-label="Hide district minimap"
            title="Hide Minimap (Z)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleExpanded();
            }}
            className="w-6 h-6 rounded border border-white/12 text-[#b8b2a5] hover:border-white/30 hover:text-white flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: 'rgba(22, 27, 36, 0.9)' }}
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Cartographic SVG Canvas */}
      <div className="p-2 flex items-center justify-center bg-[#0a0e14]">
        <svg
          data-testid="japa-minimap-svg"
          width={MAP_SIZE}
          height={MAP_SIZE}
          viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
          className="block rounded-[3px] border border-white/8"
          role="img"
          aria-label={`Live ${hud.cityName} ${hud.districtName} minimap showing player position, vehicles, and district boundaries`}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x="0" y="0" width={MAP_SIZE} height={MAP_SIZE} rx="3" />
            </clipPath>
          </defs>

          <g clipPath={`url(#${clipId})`}>
            {/* Out-of-bounds surrounding terrain */}
            <rect x="0" y="0" width={MAP_SIZE} height={MAP_SIZE} fill="#0b0f16" />

            {/* Playable District Interior Ground */}
            <rect
              x={nw.x}
              y={nw.y}
              width={boundW}
              height={boundH}
              fill="#121822"
            />

            {/* Subtle 10m Spatial Scale Grid */}
            {gridXs.map((gx, i) => (
              <line
                key={`gx-${i}`}
                x1={gx}
                y1={nw.y}
                x2={gx}
                y2={se.y}
                stroke="rgba(255,255,255,0.04)"
                strokeWidth="0.75"
              />
            ))}
            {gridZs.map((gz, i) => (
              <line
                key={`gz-${i}`}
                x1={nw.x}
                y1={gz}
                x2={se.x}
                y2={gz}
                stroke="rgba(255,255,255,0.04)"
                strokeWidth="0.75"
              />
            ))}

            {/* Sidewalks flanking Main Boulevard */}
            <rect x={westSwNW.x} y={westSwNW.y} width={swW} height={swH} fill="#212936" />
            <rect x={eastSwNW.x} y={eastSwNW.y} width={swW} height={swH} fill="#212936" />

            {/* Connected Road Network (Main N-S Boulevard + E-W Cross Street) */}
            <rect x={mainRoadNW.x} y={mainRoadNW.y} width={mainRoadW} height={mainRoadH} fill="#28313f" />
            <rect x={crossRoadNW.x} y={crossRoadNW.y} width={crossRoadW} height={crossRoadH} fill="#28313f" />

            {/* City-specific road centerline markings */}
            {minimap.roadMarkingStyle === 'us_double_yellow' ? (
              <>
                <line
                  x1={centerLineX - 0.9}
                  y1={northCrossY}
                  x2={centerLineX - 0.9}
                  y2={se.y}
                  stroke="#d9ad3b"
                  strokeWidth="0.8"
                  opacity="0.82"
                />
                <line
                  x1={centerLineX + 0.9}
                  y1={northCrossY}
                  x2={centerLineX + 0.9}
                  y2={se.y}
                  stroke="#d9ad3b"
                  strokeWidth="0.8"
                  opacity="0.82"
                />
              </>
            ) : (
              <line
                x1={centerLineX}
                y1={northCrossY}
                x2={centerLineX}
                y2={se.y}
                stroke="#c7cdd6"
                strokeWidth="0.9"
                strokeDasharray="3.5 3"
                opacity="0.62"
              />
            )}
            <line
              x1={nw.x}
              y1={crossCenterY}
              x2={se.x}
              y2={crossCenterY}
              stroke="#c7cdd6"
              strokeWidth="0.8"
              strokeDasharray="3.5 3.5"
              opacity="0.45"
            />

            {/* Pedestrian Crosswalk Markers */}
            <line
              x1={mainRoadNW.x + 2}
              y1={northCrossY}
              x2={mainRoadNW.x + mainRoadW - 2}
              y2={northCrossY}
              stroke="#dbe1ea"
              strokeWidth="1.6"
              strokeDasharray="1.8 1.6"
              opacity="0.55"
            />
            <line
              x1={mainRoadNW.x + 2}
              y1={southCrossY}
              x2={mainRoadNW.x + mainRoadW - 2}
              y2={southCrossY}
              stroke="#dbe1ea"
              strokeWidth="1.6"
              strokeDasharray="1.8 1.6"
              opacity="0.55"
            />

            {/* Enterable District Buildings */}
            {minimap.buildings.map((b) => {
              const bNW = projectWorldToMinimap(b.x - b.width * 0.5, b.z - b.depth * 0.5, viewport);
              const bw = Math.max(4, b.width * ppm);
              const bh = Math.max(4, b.depth * ppm);
              const colors = getBuildingColors(b.type, b.isActiveInterior);
              const shortTag = b.type === 'residence' ? 'R' : b.type === 'cafe_shop' ? 'C' : 'O';
              return (
                <g key={b.id} data-testid={`minimap-building-${b.type}`}>
                  <rect
                    x={bNW.x}
                    y={bNW.y}
                    width={bw}
                    height={bh}
                    rx="1.5"
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={b.isActiveInterior ? '1.4' : '0.9'}
                  />
                  {bw >= 12 && bh >= 12 && (
                    <text
                      x={bNW.x + bw * 0.5}
                      y={bNW.y + bh * 0.5 + 3}
                      textAnchor="middle"
                      fontSize="7.5"
                      fontWeight="600"
                      fill={b.isActiveInterior ? '#f8d281' : '#cbd5e1'}
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      {shortTag}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Live Intersection Traffic Signal Beacon */}
            <circle
              cx={signalPt.x}
              cy={signalPt.y}
              r="2.4"
              fill={nsSignalColor}
              stroke="#0c1017"
              strokeWidth="0.9"
            />

            {/* District Boundary Perimeter + Corner Ticks */}
            <rect
              data-testid="minimap-district-boundary"
              x={nw.x}
              y={nw.y}
              width={boundW}
              height={boundH}
              fill="none"
              stroke={perimeterStroke}
              strokeWidth={boundaryProx.nearBoundary ? '1.5' : '1.15'}
              strokeDasharray="4 3"
            />
            {/* Highlight specific approached boundary edge when near limit */}
            {boundaryProx.nearBoundary && (
              <line
                x1={boundaryProx.nearestEdge === 'east' ? se.x : nw.x}
                y1={boundaryProx.nearestEdge === 'south' ? se.y : nw.y}
                x2={boundaryProx.nearestEdge === 'west' ? nw.x : se.x}
                y2={boundaryProx.nearestEdge === 'north' ? nw.y : se.y}
                stroke="#f5be5b"
                strokeWidth="2.4"
              />
            )}

            {/* Corner Boundary Brackets */}
            <path
              d={`M ${nw.x} ${nw.y + 6} L ${nw.x} ${nw.y} L ${nw.x + 6} ${nw.y}
                  M ${se.x - 6} ${nw.y} L ${se.x} ${nw.y} L ${se.x} ${nw.y + 6}
                  M ${nw.x} ${se.y - 6} L ${nw.x} ${se.y} L ${nw.x + 6} ${se.y}
                  M ${se.x - 6} ${se.y} L ${se.x} ${se.y} L ${se.x} ${se.y - 6}`}
              fill="none"
              stroke="#d99b43"
              strokeWidth="1.25"
              opacity="0.85"
            />

            {/* Circulating Ambient Traffic Vehicles */}
            {minimap.trafficVehicles.map((tv) => {
              const pt = projectWorldToMinimap(tv.x, tv.z, viewport);
              const rot = computeHeadingSvgDegrees(tv.heading);
              return (
                <g
                  key={tv.id}
                  data-testid="minimap-traffic-vehicle"
                  transform={`translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                >
                  <rect
                    x="-1.9"
                    y="-3.3"
                    width="3.8"
                    height="6.6"
                    rx="1"
                    fill="#95a7bc"
                    stroke="#0d1118"
                    strokeWidth="0.7"
                  />
                  {tv.isBraking && (
                    <rect x="-1.4" y="2.3" width="2.8" height="1.1" rx="0.4" fill="#ef5343" />
                  )}
                </g>
              );
            })}

            {/* Drivable City Vehicles (with active-driver highlight ring) */}
            {minimap.drivableVehicles.map((dv) => {
              const pt = projectWorldToMinimap(dv.x, dv.z, viewport);
              const rot = computeHeadingSvgDegrees(dv.heading);
              const dim = getVehicleDimensionsPx(dv.category);
              return (
                <g
                  key={dv.id}
                  data-testid={`minimap-drivable-vehicle-${dv.id}`}
                  data-driving={dv.isPlayerDriving ? 'true' : 'false'}
                  transform={`translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)}) rotate(${rot.toFixed(1)})`}
                >
                  {dv.isPlayerDriving && (
                    <circle
                      cx="0"
                      cy="0"
                      r={Math.max(dim.h * 0.72, 7.5)}
                      fill="rgba(217, 155, 67, 0.16)"
                      stroke="#f5be5b"
                      strokeWidth="1.1"
                    />
                  )}
                  <rect
                    x={-dim.w * 0.5}
                    y={-dim.h * 0.5}
                    width={dim.w}
                    height={dim.h}
                    rx="1.2"
                    fill={dv.isPlayerDriving ? '#f5be5b' : '#6cb4ee'}
                    stroke="#0d1118"
                    strokeWidth="0.9"
                  />
                  {/* Windshield direction indicator toward front (-Y) */}
                  <rect
                    x={-dim.w * 0.34}
                    y={-dim.h * 0.32}
                    width={dim.w * 0.68}
                    height={dim.h * 0.22}
                    rx="0.5"
                    fill="#0d1118"
                    opacity="0.72"
                  />
                </g>
              );
            })}

            {/* Active TRC Storyline Quest Waypoint Pin + Guide Line */}
            {minimap.questWaypoint && (() => {
              const qPt = projectWorldToMinimap(
                minimap.questWaypoint.x,
                minimap.questWaypoint.z,
                viewport,
              );
              return (
                <g data-testid="minimap-quest-waypoint">
                  <line
                    x1={playerPt.x}
                    y1={playerPt.y}
                    x2={qPt.x}
                    y2={qPt.y}
                    stroke="#f0b455"
                    strokeWidth="0.9"
                    strokeDasharray="2.5 2.5"
                    opacity="0.55"
                  />
                  <g transform={`translate(${qPt.x.toFixed(1)}, ${qPt.y.toFixed(1)})`}>
                    <circle
                      cx="0"
                      cy="0"
                      r="6.2"
                      fill="rgba(242, 184, 87, 0.18)"
                      stroke="#f2b857"
                      strokeWidth="0.95"
                    />
                    <polygon
                      points="0,-4.4 4.2,0 0,4.4 -4.2,0"
                      fill="#f5be5b"
                      stroke="#0c0f15"
                      strokeWidth="1.05"
                    />
                  </g>
                </g>
              );
            })()}

            {/* Player Position + Directional Heading Cone */}
            <g
              data-testid="minimap-player-marker"
              transform={`translate(${playerPt.x.toFixed(1)}, ${playerPt.y.toFixed(1)}) rotate(${headingDeg.toFixed(1)})`}
            >
              {!activeBuilding && (
                <path
                  d="M 0 0 L -8 -18 A 19 19 0 0 1 8 -18 Z"
                  fill="rgba(217, 155, 67, 0.22)"
                />
              )}
              <polygon
                points="0,-6.2 4.4,4.6 0,2.2 -4.4,4.6"
                fill="#f8cc6e"
                stroke="#0c0f15"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </g>

            {/* Crisp Cardinal North Marker inside top frame */}
            <g>
              <rect
                x={MAP_SIZE * 0.5 - 7}
                y="2.5"
                width="14"
                height="11.5"
                rx="2"
                fill="#0b0f16"
                fillOpacity="0.88"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="0.6"
              />
              <text
                x={MAP_SIZE * 0.5}
                y="11"
                textAnchor="middle"
                fontSize="8"
                fontWeight="700"
                fill="#e2a952"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                N
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Quiet Unboxed Footer Metadata */}
      <div className="px-2.5 py-1.5 border-t border-white/10 flex items-center justify-between gap-2 text-[10.5px] font-mono-num text-[#bdb7aa]">
        <span className="whitespace-nowrap">
          {Math.round(mapPlayerX)}m, {Math.round(mapPlayerZ)}m{' '}
          <span className="text-[#e2a952] font-semibold">{cardinal}</span>
        </span>
        {boundaryProx.nearBoundary ? (
          <span className="text-[#f0b455] font-medium whitespace-nowrap">
            Edge {boundaryProx.distanceMeters}m {boundaryProx.nearestEdge[0].toUpperCase()}
          </span>
        ) : hud.activeVehicleName ? (
          <span className="text-[#e8ae54] font-medium truncate">
            {hud.speedKmh} km/h · {minimap.drivableVehicles.length + minimap.trafficVehicles.length} veh
          </span>
        ) : (
          <span className="whitespace-nowrap text-[#9fb2c7]">
            {totalTrackedVehicles} vehicles
          </span>
        )}
      </div>
    </aside>
  );
};
