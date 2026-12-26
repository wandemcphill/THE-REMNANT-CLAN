/**
 * TRC Danfo — World-Matched, Low-Occlusion Driving HUD
 *
 * Design rules enforced:
 * - >= 85% unobstructed 3D driving viewport
 * - pointer-events: none on full-screen wrapper; auto only on interactive controls
 * - ZERO CSS backdrop-filter / backdrop-blur over live WebGL canvas (solid rgba fills)
 * - Custom SVG Analog Fuel Gauge & Engine Wear Meter with tabular numerals
 * - Live Lagos road-graph minimap marking Mechanic Bays, Automobile Shops & Parts Shops
 */

import React from 'react';
import {
  Camera,
  CloudRain,
  Compass,
  Menu,
  Pause,
  Sun,
  Sunset,
  Moon,
  Volume2,
  VolumeX,
  Wrench,
  Users,
  AlertTriangle,
  Ticket,
  Car,
  Cog,
} from 'lucide-react';
import type { EconomyState, HUDTelemetrySnapshot, OwnedVehicle } from '../types';
import {
  AUTO_DEALERSHIPS,
  AUTO_PARTS_SHOPS,
  MECHANIC_WORKSHOPS,
} from '../game/config/gameData';
import {
  computeEngineWearMetrics,
  computeFuelGaugeMetrics,
} from '../game/maintenance/maintenanceService';
import { LAGOS_ROAD_EDGES, LAGOS_ROAD_NODES, NODE_MAP } from '../game/roads/roadGraph';
import { evaluateLiveNavigation } from '../game/roads/navigationEngine';

interface DrivingHUDProps {
  telemetry: HUDTelemetrySnapshot;
  economy: EconomyState;
  activeVehicle: OwnedVehicle | null;
  muted: boolean;
  showMinimap: boolean;
  showSubtitles: boolean;
  useTouchControls: boolean;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onOpenHub: (tab?: string) => void;
  onPause: () => void;
  onInteract: () => void;
  onHorn: () => void;
  onToggleOnFoot: () => void;
  onTouchInput: (input: Partial<{ throttle: number; brake: number; steer: number }>) => void;
  onCycleWeather: () => void;
  onAdvanceTimePreset: () => void;
  allowWorldOverrides?: boolean;
  boardingDeskOpen: boolean;
  serviceDeskOpen: boolean;
  autoShopOpen: boolean;
  partsShopOpen: boolean;
  unpaidFareCount: number;
  passengersCount: number;
  onToggleBoardingDesk: () => void;
  onToggleServiceDesk: () => void;
  onToggleAutoShop: () => void;
  onTogglePartsShop: () => void;
  onSetDrivingMode?: (mode: 'auto' | 'self') => void;
  onSetAutoDriveActive?: (active: boolean) => void;
  onAdjustAutoDriveSpeed?: (deltaKmh: number) => void;
  onOpenInteractiveMap?: () => void;
  onReroute?: () => void;
}

const MINIMAP_W = 156;
const MINIMAP_H = 156;
function mapToMini(x: number, z: number): [number, number] {
  const nx = (x + 170) / 380;
  const nz = (z + 230) / 700;
  return [
    Math.max(6, Math.min(MINIMAP_W - 6, nx * MINIMAP_W)),
    Math.max(6, Math.min(MINIMAP_H - 6, nz * MINIMAP_H)),
  ];
}

/**
 * Compact 180-degree analog semicircular instrument arc (zero external chart libs).
 * valueRatio: 0 (left) .. 1 (right)
 */
const AnalogArcGauge: React.FC<{
  valueRatio: number;
  arcColor: string;
  dangerZone: 'left' | 'right';
  leftLabel: string;
  rightLabel: string;
  centerText: string;
  ariaLabel: string;
}> = ({ valueRatio, arcColor, dangerZone, leftLabel, rightLabel, centerText, ariaLabel }) => {
  const clamped = Math.max(0, Math.min(1, valueRatio));
  const r = 34;
  const cx = 44;
  const cy = 42;
  const semiCircumference = Math.PI * r;
  const fillLen = semiCircumference * clamped;
  // Needle angle: -90deg (left, ratio=0) to +90deg (right, ratio=1)
  const angleDeg = -90 + clamped * 180;
  const angleRad = ((angleDeg - 90) * Math.PI) / 180;
  const nx = cx + Math.cos(angleRad) * (r - 6);
  const ny = cy + Math.sin(angleRad) * (r - 6);

  return (
    <svg
      width="88"
      height="52"
      viewBox="0 0 88 52"
      aria-label={ariaLabel}
      className="block overflow-visible"
    >
      {/* Background track */}
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#272c36"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* Danger zone hint (red reserve on left for Fuel, red critical on right for Engine Wear) */}
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="#7f1d1d"
        strokeWidth="6"
        strokeDasharray={`${semiCircumference * 0.22} ${semiCircumference}`}
        strokeDashoffset={dangerZone === 'left' ? 0 : -(semiCircumference * 0.78)}
      />
      {/* Active value arc */}
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={arcColor}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${fillLen} ${semiCircumference}`}
      />
      {/* Live needle */}
      <line
        x1={cx}
        y1={cy}
        x2={nx}
        y2={ny}
        stroke="#f8fafc"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy} r="3" fill="#f4b806" />
      {/* Scale end labels */}
      <text x={cx - r - 2} y={cy + 9} fontSize="8" fill="#9ca3af" textAnchor="start" fontWeight="700">
        {leftLabel}
      </text>
      <text x={cx + r + 2} y={cy + 9} fontSize="8" fill="#9ca3af" textAnchor="end" fontWeight="700">
        {rightLabel}
      </text>
      {/* Center numeric value */}
      <text
        x={cx}
        y={cy - 10}
        fontSize="11"
        fill="#ffffff"
        textAnchor="middle"
        fontWeight="700"
        className="font-mono-num"
      >
        {centerText}
      </text>
    </svg>
  );
};

export const DrivingHUD: React.FC<DrivingHUDProps> = ({
  telemetry,
  economy,
  activeVehicle,
  muted,
  showMinimap,
  showSubtitles,
  useTouchControls,
  onToggleMute,
  onCycleCamera,
  onOpenHub,
  onPause,
  onInteract,
  onHorn,
  onToggleOnFoot,
  onTouchInput,
  onCycleWeather,
  onAdvanceTimePreset,
  allowWorldOverrides = true,
  boardingDeskOpen,
  serviceDeskOpen,
  autoShopOpen,
  partsShopOpen,
  unpaidFareCount,
  passengersCount,
  onToggleBoardingDesk,
  onToggleServiceDesk,
  onToggleAutoShop,
  onTogglePartsShop,
  onSetDrivingMode,
  onSetAutoDriveActive,
  onAdjustAutoDriveSpeed,
  onOpenInteractiveMap,
  onReroute,
}) => {
  const wearMetrics = activeVehicle
    ? computeEngineWearMetrics(activeVehicle, telemetry.rpmRatio, telemetry.speedKmh)
    : computeEngineWearMetrics(
        {
          engineHealth: telemetry.engineHealth,
          tyreHealth: telemetry.tyreHealth,
          brakeHealth: telemetry.brakeHealth,
          condition: telemetry.condition,
        },
        telemetry.rpmRatio,
        telemetry.speedKmh,
      );

  const fuelMetrics = computeFuelGaugeMetrics(
    telemetry.fuelLiters,
    activeVehicle?.classId || 'keke_napep',
    wearMetrics.engineWearPercent,
    activeVehicle?.installedUpgrades,
  );

  const [pxMini, pzMini] = mapToMini(telemetry.playerX, telemetry.playerZ);

  const TimeIcon =
    telemetry.timePhase === 'night'
      ? Moon
      : telemetry.timePhase === 'twilight'
        ? Sunset
        : Sun;

  const fuelArcColor =
    fuelMetrics.status === 'empty' || fuelMetrics.status === 'reserve'
      ? '#ef4444'
      : fuelMetrics.status === 'low'
        ? '#f59e0b'
        : '#f4b806';

  const wearArcColor =
    wearMetrics.status === 'critical' || wearMetrics.status === 'stalled'
      ? '#ef4444'
      : wearMetrics.status === 'worn'
        ? '#f59e0b'
        : wearMetrics.status === 'fair'
          ? '#eab308'
          : '#10b981';

  const needsServiceAttention =
    fuelMetrics.status === 'reserve' ||
    fuelMetrics.status === 'empty' ||
    wearMetrics.status === 'worn' ||
    wearMetrics.status === 'critical' ||
    wearMetrics.status === 'stalled';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4">
      {/* TOP PERIMETER BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Location, World Clock, Weather & Balances */}
        <div
          className="px-3.5 py-2.5 rounded border border-white/12 pointer-events-auto"
          style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
        >
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-display text-base font-bold tracking-wide text-[#f4b806] uppercase leading-none">
              {telemetry.currentDistrictName}
            </span>
            <span className="text-neutral-500">·</span>
            <span className="text-neutral-200 truncate max-w-[180px]">
              {telemetry.currentStreetName}
            </span>
          </div>

          <div className="mt-1.5 flex items-center gap-3 text-[11px] text-neutral-300 font-mono-num">
            {allowWorldOverrides ? (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onAdvanceTimePreset();
                }}
                title="Cycle Time (Day / Twilight / Night)"
                className="flex items-center gap-1 hover:text-[#f4b806] transition-colors cursor-pointer"
              >
                <TimeIcon className="w-3.5 h-3.5 text-[#f4b806]" />
                <span>Day {economy.currentDay}</span>
                <span>{telemetry.worldTimeLabel}</span>
              </button>
            ) : (
              <span className="flex items-center gap-1">
                <TimeIcon className="w-3.5 h-3.5 text-[#f4b806]" />
                <span>Day {economy.currentDay}</span>
                <span>{telemetry.worldTimeLabel}</span>
              </span>
            )}
            <span className="text-neutral-600">|</span>
            {allowWorldOverrides ? (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleWeather();
                }}
                title="Cycle Weather (Clear / Overcast / Light Rain / Heavy Rain)"
                className="flex items-center gap-1 hover:text-sky-300 transition-colors cursor-pointer capitalize"
              >
                <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                <span>{telemetry.weather.replace('_', ' ')}</span>
              </button>
            ) : (
              <span className="flex items-center gap-1 capitalize">
                <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                <span>{telemetry.weather.replace('_', ' ')}</span>
              </span>
            )}
          </div>

          {/* Authoritative Separated Balances */}
          <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center gap-4 text-xs font-mono-num">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-neutral-400 block">
                Today Cash
              </span>
              <span className="text-emerald-400 font-bold text-sm">
                ₦{economy.currentDayCash.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-neutral-400 block">
                Banked
              </span>
              <span className="text-neutral-100 font-semibold text-sm">
                ₦{economy.bankedSavings.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-neutral-400 block">
                Passengers
              </span>
              <span className="text-[#f4b806] font-bold text-sm flex items-center gap-1">
                <Users className="w-3.5 h-3.5" />
                {passengersCount}/{telemetry.vehicleCapacity}
              </span>
            </div>
          </div>
        </div>

        {/* Top-Center: Active GPS Route / Mechanical Alerts / Restriction / Flood */}
        <div className="flex flex-col items-center gap-1.5 max-w-md">
          {!activeVehicle && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAutoShop();
              }}
              className="pointer-events-auto px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs tracking-wide shadow cursor-pointer"
            >
              No Vehicle Owned — Open Automobile Shop to Buy Keke Napep (₦450,000)
            </button>
          )}

          {/* Dual Driving Mode Bar (SELF-DRIVE vs AUTO-DRIVE) + Season & Interactive Map */}
          {activeVehicle && (
            <div
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded border border-white/15 px-2 py-1 text-[11px]"
              style={{ backgroundColor: 'rgba(14, 16, 20, 0.9)' }}
            >
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetDrivingMode?.('self');
                }}
                className={`rounded px-2 py-0.5 font-bold transition cursor-pointer ${
                  (telemetry.drivingMode || 'self') === 'self'
                    ? 'bg-[#f4b806] text-neutral-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                SELF
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetDrivingMode?.('auto');
                }}
                className={`rounded px-2 py-0.5 font-bold transition cursor-pointer ${
                  telemetry.drivingMode === 'auto'
                    ? 'bg-emerald-500 text-neutral-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                AUTO
              </button>
              {telemetry.drivingMode === 'auto' && (
                <>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSetAutoDriveActive?.(!telemetry.autoDriveActive);
                    }}
                    className={`rounded px-2 py-0.5 font-extrabold cursor-pointer ${
                      telemetry.autoDriveActive
                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                        : 'bg-emerald-500 text-neutral-950 hover:bg-emerald-400'
                    }`}
                  >
                    {telemetry.autoDriveActive ? 'STOP' : 'DRIVE'}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onAdjustAutoDriveSpeed?.(-5);
                    }}
                    className="rounded bg-slate-800 px-1.5 py-0.5 font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    −
                  </button>
                  <span className="font-mono-num text-[10px] font-bold text-emerald-300">
                    {telemetry.autoDriveTargetSpeedKmh ?? 42} km/h
                  </span>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onAdjustAutoDriveSpeed?.(5);
                    }}
                    className="rounded bg-slate-800 px-1.5 py-0.5 font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
                  >
                    +
                  </button>
                </>
              )}
              {onOpenInteractiveMap && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenInteractiveMap();
                  }}
                  className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  Map
                </button>
              )}
              <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                {telemetry.lagosSeasonLabel || 'Dry Season'} · {telemetry.trafficSource || 'SIMULATED'}
              </span>
            </div>
          )}

          {telemetry.roadChallenge && telemetry.roadChallenge.status === 'active' && (
            <div
              className="px-3 py-1 rounded border border-emerald-500/50 flex items-center gap-2.5 text-[11px] font-mono-num"
              style={{ backgroundColor: 'rgba(10, 28, 20, 0.94)' }}
            >
              <span className="font-bold text-emerald-300">RACE</span>
              <span className="text-white">You: {telemetry.roadChallenge.playerEtaMinutes}m</span>
              <span className="text-slate-400">vs</span>
              <span className="text-sky-300">
                {telemetry.roadChallenge.opponentName}: {telemetry.roadChallenge.opponentEtaMinutes}m
              </span>
            </div>
          )}

          {telemetry.activeRoute && (() => {
            const liveNav = evaluateLiveNavigation({
              playerX: telemetry.playerX,
              playerZ: telemetry.playerZ,
              speedMps: telemetry.speedKmh / 3.6,
              route: telemetry.activeRoute,
            });
            return (
              <div
                className={`px-3.5 py-1.5 rounded border flex flex-wrap items-center gap-2.5 text-xs ${
                  liveNav.offRoute ? 'border-amber-400/70' : 'border-white/15'
                }`}
                style={{ backgroundColor: liveNav.offRoute ? 'rgba(54, 28, 6, 0.94)' : 'rgba(14, 16, 20, 0.92)' }}
              >
                <Compass className={`w-4 h-4 shrink-0 ${liveNav.offRoute ? 'text-amber-300' : 'text-[#f4b806]'}`} />
                <span className="font-semibold text-neutral-100">
                  {liveNav.upcomingInstruction}
                </span>
                <span className="text-neutral-300 font-mono-num">
                  {liveNav.arrived
                    ? 'ARRIVED'
                    : `${liveNav.distanceToTurnM}m · ${Math.round(liveNav.remainingDistanceM / 100) / 10}km · ~${liveNav.etaMinutes}m`}
                </span>
                {liveNav.aheadWarnings.slice(0, 2).map((w) => (
                  <span key={w} className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {w}
                  </span>
                ))}
                {liveNav.shouldSuggestReroute && onReroute && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onReroute();
                    }}
                    className="rounded bg-[#f4b806] px-2 py-0.5 text-[10px] font-extrabold text-neutral-950 hover:bg-[#ffca28] cursor-pointer"
                  >
                    Reroute
                  </button>
                )}
              </div>
            );
          })()}

          {telemetry.duelState && telemetry.duelState.status === 'active' && (
            <div
              className="px-3.5 py-1.5 rounded border border-amber-500/50 flex items-center gap-3 text-xs font-mono-num"
              style={{ backgroundColor: 'rgba(28, 22, 10, 0.94)' }}
            >
              <span className="text-[#f4b806] font-bold">DANFO DUEL (LOCAL)</span>
              <span>You: ₦{telemetry.duelState.playerEarningsNaira.toLocaleString()}</span>
              <span className="text-neutral-400">vs</span>
              <span className="text-rose-300">
                {telemetry.duelState.opponentName}: ₦
                {telemetry.duelState.opponentEarningsNaira.toLocaleString()}
              </span>
              <span className="text-amber-300">
                {Math.max(0, Math.ceil(telemetry.duelState.durationSec - telemetry.duelState.elapsedSec))}s
              </span>
            </div>
          )}

          {activeVehicle && (wearMetrics.status === 'stalled' ? wearMetrics.warningText : fuelMetrics.warningText || wearMetrics.warningText) && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleServiceDesk();
              }}
              className="pointer-events-auto px-3 py-1.5 rounded border border-red-500/60 text-red-100 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'rgba(84, 16, 16, 0.94)' }}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                {wearMetrics.status === 'stalled'
                  ? wearMetrics.warningText
                  : fuelMetrics.warningText || wearMetrics.warningText}
              </span>
            </button>
          )}

          {(telemetry.inRestrictedZone || telemetry.inFloodZone || telemetry.fuelScarcityActive) && (
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              {telemetry.inRestrictedZone && (
                <span
                  className="px-2.5 py-1 rounded text-red-200 border border-red-500/50 flex items-center gap-1"
                  style={{ backgroundColor: 'rgba(90, 16, 16, 0.92)' }}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Island Restricted Corridor (No Yellow Danfo)
                </span>
              )}
              {telemetry.inFloodZone && (
                <span
                  className="px-2.5 py-1 rounded text-sky-100 border border-sky-400/50"
                  style={{ backgroundColor: 'rgba(12, 54, 78, 0.92)' }}
                >
                  Flooded Road — Slow Down
                </span>
              )}
              {telemetry.fuelScarcityActive && (
                <span
                  className="px-2.5 py-1 rounded text-amber-200 border border-amber-500/50"
                  style={{ backgroundColor: 'rgba(66, 38, 10, 0.92)' }}
                >
                  Lagos Fuel Scarcity Active
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Compact Utility & Shop Shortcuts (tabIndex=-1, blur on click) */}
        <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap justify-end">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle Boarding and Fare Desk"
            aria-expanded={boardingDeskOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleBoardingDesk();
            }}
            className={`h-9 px-2.5 rounded border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              boardingDeskOpen
                ? 'border-[#f4b806] text-[#f4b806]'
                : unpaidFareCount > 0
                  ? 'border-[#f4b806]/70 text-amber-200 hover:border-[#f4b806]'
                  : 'border-white/15 text-neutral-100 hover:border-[#f4b806] hover:text-[#f4b806]'
            }`}
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Ticket className="w-3.5 h-3.5 text-[#f4b806]" />
            <span>
              Fares [B]{unpaidFareCount > 0 ? ` · ${unpaidFareCount}` : ''}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Roadside Mechanic and Diagnostics"
            aria-expanded={serviceDeskOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleServiceDesk();
            }}
            className={`h-9 px-2.5 rounded border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              serviceDeskOpen
                ? 'border-[#f4b806] text-[#f4b806]'
                : needsServiceAttention
                  ? 'border-red-400/80 text-red-200 hover:border-red-400'
                  : 'border-white/15 text-neutral-100 hover:border-[#f4b806] hover:text-[#f4b806]'
            }`}
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Wrench className={`w-3.5 h-3.5 ${needsServiceAttention ? 'text-red-400' : 'text-amber-400'}`} />
            <span>Mechanic [M]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Automobile Parts Shop"
            aria-expanded={partsShopOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePartsShop();
            }}
            className={`h-9 px-2.5 rounded border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              partsShopOpen
                ? 'border-emerald-400 text-emerald-300'
                : 'border-white/15 text-neutral-100 hover:border-emerald-400 hover:text-emerald-300'
            }`}
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Cog className="w-3.5 h-3.5 text-emerald-400" />
            <span>Parts [U]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Automobile Shop Dealership"
            aria-expanded={autoShopOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAutoShop();
            }}
            className={`h-9 px-2.5 rounded border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              autoShopOpen
                ? 'border-sky-400 text-sky-300'
                : 'border-white/15 text-neutral-100 hover:border-sky-400 hover:text-sky-300'
            }`}
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Car className="w-3.5 h-3.5 text-sky-400" />
            <span>Auto Shop [G]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Operations Hub"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenHub('garage');
            }}
            className="h-9 px-2.5 rounded border border-white/15 text-neutral-100 hover:border-[#f4b806] hover:text-[#f4b806] flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Menu className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Ops [Tab]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={`Switch Camera (${telemetry.cameraMode})`}
            title={`Camera: ${telemetry.cameraMode} [C]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="w-9 h-9 rounded border border-white/15 text-neutral-200 hover:border-[#f4b806] hover:text-[#f4b806] flex items-center justify-center transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 rounded border border-white/15 text-neutral-200 hover:border-[#f4b806] hover:text-[#f4b806] flex items-center justify-center transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 rounded border border-white/15 text-neutral-200 hover:border-[#f4b806] hover:text-[#f4b806] flex items-center justify-center transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM PERIMETER: Minimap (Left), Context Prompt & Conductor Speech (Center), Instrument Cluster (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Real Connected Lagos Road-Graph Minimap with Commercial Service Markers */}
        <div className="flex flex-col gap-2">
          {showMinimap && (
            <div
              className="rounded border border-white/15 p-1.5 pointer-events-auto"
              style={{ backgroundColor: 'rgba(12, 15, 20, 0.93)' }}
            >
              <svg
                width={MINIMAP_W}
                height={MINIMAP_H}
                viewBox={`0 0 ${MINIMAP_W} ${MINIMAP_H}`}
                aria-label="Lagos Road Network Minimap"
              >
                {/* Lagos Lagoon Band */}
                <rect x="0" y="96" width={MINIMAP_W} height="30" fill="#133345" opacity="0.85" />
                {/* Road Graph Edges */}
                {LAGOS_ROAD_EDGES.map((edge) => {
                  const a = NODE_MAP[edge.from];
                  const b = NODE_MAP[edge.to];
                  const [x1, y1] = mapToMini(a.x, a.z);
                  const [x2, y2] = mapToMini(b.x, b.z);
                  const isRouteEdge = telemetry.activeRoute?.steps.some((s) => s.edgeId === edge.id);
                  return (
                    <line
                      key={edge.id}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={
                        isRouteEdge
                          ? '#f4b806'
                          : edge.roadType === 'island_restricted'
                            ? '#ef4444'
                            : edge.roadType === 'bridge'
                              ? '#38bdf8'
                              : '#6b7280'
                      }
                      strokeWidth={isRouteEdge ? 3.2 : edge.roadType === 'bridge' ? 2.4 : 1.7}
                      strokeLinecap="round"
                    />
                  );
                })}
                {/* Bus Stops & Landmarks */}
                {LAGOS_ROAD_NODES.filter((n) => n.isBusStop).map((n) => {
                  const [nx, ny] = mapToMini(n.x, n.z);
                  return (
                    <circle
                      key={n.id}
                      cx={nx}
                      cy={ny}
                      r="2.2"
                      fill={n.isIslandRestricted ? '#fca5a5' : '#fde047'}
                    />
                  );
                })}
                {/* 5 Mechanic Repair Shops (Amber Diamonds) */}
                {MECHANIC_WORKSHOPS.map((m) => {
                  const [mx, my] = mapToMini(m.x, m.z);
                  return (
                    <polygon
                      key={m.id}
                      points={`${mx},${my - 3.6} ${mx + 3.6},${my} ${mx},${my + 3.6} ${mx - 3.6},${my}`}
                      fill="#f59e0b"
                      stroke="#111827"
                      strokeWidth="0.9"
                    />
                  );
                })}
                {/* 2 Automobile Dealership Shops (Sky Squares) */}
                {AUTO_DEALERSHIPS.map((d) => {
                  const [dx, dy] = mapToMini(d.x, d.z);
                  return (
                    <rect
                      key={d.id}
                      x={dx - 2.8}
                      y={dy - 2.8}
                      width="5.6"
                      height="5.6"
                      fill="#38bdf8"
                      stroke="#0f172a"
                      strokeWidth="0.9"
                    />
                  );
                })}
                {/* 3 Automobile Parts Shops (Emerald Triangles) */}
                {AUTO_PARTS_SHOPS.map((p) => {
                  const [sx, sy] = mapToMini(p.x, p.z);
                  return (
                    <polygon
                      key={p.id}
                      points={`${sx},${sy - 3.4} ${sx + 3.4},${sy + 2.8} ${sx - 3.4},${sy + 2.8}`}
                      fill="#22c55e"
                      stroke="#052e16"
                      strokeWidth="0.8"
                    />
                  );
                })}
                {/* Player Marker */}
                <g transform={`translate(${pxMini}, ${pzMini})`}>
                  <circle r="4.5" fill="#16a34a" stroke="#ffffff" strokeWidth="1.5" />
                </g>
              </svg>
              <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-neutral-400 px-0.5">
                <span className="flex items-center gap-1.5">
                  <span className="text-amber-400">◆ Bay</span>
                  <span className="text-sky-400">■ Auto</span>
                  <span className="text-emerald-400">▲ Parts</span>
                </span>
                <span className="text-[#f4b806] font-semibold">{telemetry.cameraMode.toUpperCase()}</span>
              </div>
            </div>
          )}

          {/* Optional Mobile Touch Steering Pad */}
          {useTouchControls && (
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={() => onTouchInput({ steer: 1 })}
                onPointerUp={() => onTouchInput({ steer: 0 })}
                onPointerLeave={() => onTouchInput({ steer: 0 })}
                className="w-12 h-12 rounded bg-neutral-900/90 border border-white/20 text-white font-bold"
              >
                L
              </button>
              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={() => onTouchInput({ steer: -1 })}
                onPointerUp={() => onTouchInput({ steer: 0 })}
                onPointerLeave={() => onTouchInput({ steer: 0 })}
                className="w-12 h-12 rounded bg-neutral-900/90 border border-white/20 text-white font-bold"
              >
                R
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Center: Conductor Pidgin Dialogue & Context-Sensitive Interaction Prompt */}
        <div className="flex flex-col items-center gap-2 max-w-lg mb-1">
          {showSubtitles && telemetry.conductorSpeech && (
            <div
              className="px-4 py-2 rounded border border-[#f4b806]/50 text-xs text-amber-100 text-center"
              style={{ backgroundColor: 'rgba(18, 16, 12, 0.94)' }}
            >
              {telemetry.conductorSpeech}
            </div>
          )}

          {telemetry.nearbyInteractable && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onInteract();
              }}
              className="pointer-events-auto px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs tracking-wide shadow-lg cursor-pointer transition-colors"
            >
              {telemetry.nearbyInteractable.prompt}
            </button>
          )}
        </div>

        {/* Bottom-Right: Lagos Commercial Dash Cluster (Speed, Gear, Analog Fuel Gauge & Engine Wear Meter) */}
        <div className="flex flex-col items-end gap-2">
          {useTouchControls && (
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                aria-label="Brake or Reverse"
                onPointerDown={() => onTouchInput({ brake: 1 })}
                onPointerUp={() => onTouchInput({ brake: 0 })}
                onPointerLeave={() => onTouchInput({ brake: 0 })}
                className="px-4 h-12 rounded bg-red-900/90 border border-red-500/40 text-white text-xs font-bold"
              >
                BRAKE
              </button>
              <button
                type="button"
                aria-label="Accelerate"
                onPointerDown={() => onTouchInput({ throttle: 1 })}
                onPointerUp={() => onTouchInput({ throttle: 0 })}
                onPointerLeave={() => onTouchInput({ throttle: 0 })}
                className="px-4 h-12 rounded bg-emerald-800/90 border border-emerald-400/40 text-white text-xs font-bold"
              >
                GAS
              </button>
            </div>
          )}

          <div
            className="px-3.5 py-2.5 rounded border border-white/15 pointer-events-auto w-[274px]"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.94)' }}
          >
            {/* Row 1: Speed, Gear & Engine Operating Temp */}
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-white/10">
              <div>
                <span className="font-mono-num text-3xl font-bold text-white hud-num-stroke leading-none">
                  {telemetry.speedKmh}
                </span>
                <span className="ml-1 text-[10px] uppercase tracking-wider text-neutral-400">
                  km/h
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono-num">
                <span
                  className={`text-xs font-semibold ${
                    wearMetrics.engineTempC >= 104
                      ? 'text-red-400'
                      : wearMetrics.engineTempC >= 95
                        ? 'text-amber-300'
                        : 'text-neutral-300'
                  }`}
                  title="Engine Operating Temperature"
                >
                  {wearMetrics.engineTempC}°C
                </span>
                <span className="text-neutral-600">|</span>
                <div className="flex items-baseline gap-1">
                  <span className="text-[10px] uppercase text-neutral-400">Gear</span>
                  <span className="text-lg font-bold text-[#f4b806] w-5 text-center">
                    {telemetry.onFoot ? 'FT' : telemetry.gear}
                  </span>
                </div>
              </div>
            </div>

            {/* Row 2: Dual Analog Instrument Dials — Fuel Gauge & Engine Wear Meter */}
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {/* Fuel Gauge */}
              <div className="flex flex-col items-center">
                <div className="text-[9px] uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">
                  Fuel Gauge ·{' '}
                  <span
                    className={
                      fuelMetrics.status === 'empty' || fuelMetrics.status === 'reserve'
                        ? 'text-red-400'
                        : fuelMetrics.status === 'low'
                          ? 'text-amber-300'
                          : 'text-[#f4b806]'
                    }
                  >
                    {fuelMetrics.statusLabel}
                  </span>
                </div>
                <AnalogArcGauge
                  valueRatio={fuelMetrics.fuelRatio}
                  arcColor={fuelArcColor}
                  dangerZone="left"
                  leftLabel="E"
                  rightLabel="F"
                  centerText={`${fuelMetrics.fuelPercent}%`}
                  ariaLabel={`Fuel Gauge ${fuelMetrics.fuelPercent} percent`}
                />
                <div className="mt-0.5 text-[10px] font-mono-num text-neutral-300 text-center leading-tight">
                  {fuelMetrics.litersRemaining.toFixed(1)}/{fuelMetrics.tankCapacityLiters}L · ~
                  {fuelMetrics.estimatedRangeKm}km
                </div>
              </div>

              {/* Engine Wear Meter */}
              <div className="flex flex-col items-center border-l border-white/10 pl-2">
                <div className="text-[9px] uppercase tracking-wider text-neutral-400 font-semibold mb-0.5">
                  Engine Wear ·{' '}
                  <span
                    className={
                      wearMetrics.status === 'critical' || wearMetrics.status === 'stalled'
                        ? 'text-red-400'
                        : wearMetrics.status === 'worn'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }
                  >
                    {wearMetrics.statusLabel}
                  </span>
                </div>
                <AnalogArcGauge
                  valueRatio={wearMetrics.engineWearPercent / 100}
                  arcColor={wearArcColor}
                  dangerZone="right"
                  leftLabel="0%"
                  rightLabel="MAX"
                  centerText={`${wearMetrics.engineWearPercent}%`}
                  ariaLabel={`Engine Wear Meter ${wearMetrics.engineWearPercent} percent`}
                />
                <div className="mt-0.5 text-[10px] font-mono-num text-neutral-300 text-center leading-tight">
                  Tyre {telemetry.tyreHealth}% · Brk {telemetry.brakeHealth}%
                </div>
              </div>
            </div>

            {/* Row 3: Nearest Mechanic Bay Locator + Compact Action Strip */}
            <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-1.5 text-[10px] text-neutral-300">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onHorn();
                }}
                className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 cursor-pointer"
              >
                Horn [H]
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleOnFoot();
                }}
                className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 cursor-pointer"
              >
                {telemetry.onFoot ? 'Board [F]' : 'Exit [F]'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleServiceDesk();
                }}
                title={`Nearest Mechanic Bay: ${telemetry.nearestMechanicName}`}
                className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 font-mono-num cursor-pointer truncate max-w-[110px]"
              >
                Bay · {telemetry.distanceToNearestMechanicM}m
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
