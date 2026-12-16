/**
 * TRC Danfo — Roadside Mechanic Servicing Station & Diagnostics Overlay
 *
 * Serves two seamless commercial transport roles:
 * 1. Full Workshop Bay Servicing when parked inside any of the 5 3D Lagos Mechanic Bays
 * 2. Roadside Diagnostics, Mobile Mechanic Dispatch, DIY Boot Parts & 5-Station Locator anytime via [M]
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Wrench,
  X,
  Fuel,
  Thermometer,
  Navigation,
  Truck,
  CheckCircle2,
  AlertTriangle,
  Cog,
  History,
} from 'lucide-react';
import type {
  EconomyState,
  MechanicWorkshopData,
  OwnedVehicle,
  SparePartItemId,
  SparePartsInventory,
} from '../types';
import { DISTRICT_LABELS, MECHANIC_WORKSHOPS, VEHICLE_SPECS } from '../game/config/gameData';
import {
  SPARE_PARTS_CATALOG,
  VEHICLE_UPGRADES_CATALOG,
} from '../game/maintenance/autoPartsService';
import {
  computeEngineWearMetrics,
  computeFuelGaugeMetrics,
  computeMechanicServiceQuotes,
  computeRoadsideAssistQuote,
  sortWorkshopsByDistance,
  type MechanicServiceKind,
} from '../game/maintenance/maintenanceService';

export type MechanicModalTab = 'bay' | 'boot_parts' | 'stations_log';

interface RoadsideMechanicModalProps {
  activeVehicle: OwnedVehicle | null;
  economy: EconomyState;
  sparePartsInventory: SparePartsInventory;
  playerX: number;
  playerZ: number;
  rpmRatio: number;
  speedKmh: number;
  /** Non-null when triggered inside a 3D Mechanic Bay via [E] or towed directly into a bay */
  forcedWorkshopId: string | null;
  onClose: () => void;
  onCompleteWorkshopService: (
    serviceKind: MechanicServiceKind,
    workshop: MechanicWorkshopData,
    costNaira: number,
  ) => void;
  onRoadsidePatch: (workshop: MechanicWorkshopData, costNaira: number) => void;
  onRoadsideFuelDelivery: (
    workshop: MechanicWorkshopData,
    liters: number,
    costNaira: number,
  ) => void;
  onTowToBay: (workshop: MechanicWorkshopData, costNaira: number) => void;
  onSetGpsToWorkshop: (workshop: MechanicWorkshopData) => void;
  onUseBootPart: (partId: SparePartItemId) => void;
  onOpenPartsShop: () => void;
  onPlayWrenchSfx: () => void;
}

export const RoadsideMechanicModal: React.FC<RoadsideMechanicModalProps> = ({
  activeVehicle,
  economy,
  sparePartsInventory,
  playerX,
  playerZ,
  rpmRatio,
  speedKmh,
  forcedWorkshopId,
  onClose,
  onCompleteWorkshopService,
  onRoadsidePatch,
  onRoadsideFuelDelivery,
  onTowToBay,
  onSetGpsToWorkshop,
  onUseBootPart,
  onOpenPartsShop,
  onPlayWrenchSfx,
}) => {
  const [tab, setTab] = useState<MechanicModalTab>('bay');
  const [activeJob, setActiveJob] = useState<{
    id: string;
    label: string;
    progress: number;
  } | null>(null);
  const jobTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      window.clearInterval(jobTimerRef.current);
    };
  }, []);

  const sortedBays = sortWorkshopsByDistance(playerX, playerZ, MECHANIC_WORKSHOPS);
  const nearestEntry = sortedBays[0];
  const forcedWorkshop = forcedWorkshopId
    ? MECHANIC_WORKSHOPS.find((m) => m.id === forcedWorkshopId) || null
    : null;
  const activeBayWorkshop =
    forcedWorkshop || (nearestEntry.withinBayRange ? nearestEntry.workshop : null);

  const totalFunds = economy.currentDayCash + economy.bankedSavings;

  const wearMetrics = activeVehicle
    ? computeEngineWearMetrics(activeVehicle, rpmRatio, speedKmh)
    : null;
  const fuelMetrics =
    activeVehicle && wearMetrics
      ? computeFuelGaugeMetrics(
          activeVehicle.fuelLiters,
          activeVehicle.classId,
          wearMetrics.engineWearPercent,
          activeVehicle.installedUpgrades,
        )
      : null;

  const bayQuotes =
    activeVehicle && activeBayWorkshop
      ? computeMechanicServiceQuotes(activeVehicle, activeBayWorkshop)
      : [];

  const roadsideQuote = activeVehicle
    ? computeRoadsideAssistQuote(activeVehicle, nearestEntry.workshop, nearestEntry.distanceM)
    : null;

  const startTimedBayService = (
    serviceKind: MechanicServiceKind,
    label: string,
    durationMs: number,
    workshop: MechanicWorkshopData,
    costNaira: number,
  ) => {
    if (activeJob) return;
    if (totalFunds < costNaira) {
      onCompleteWorkshopService(serviceKind, workshop, costNaira);
      return;
    }
    onPlayWrenchSfx();
    const startAt = performance.now();
    setActiveJob({ id: serviceKind, label, progress: 12 });
    window.clearInterval(jobTimerRef.current);
    jobTimerRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startAt;
      const pct = Math.min(100, Math.round((elapsed / Math.max(300, durationMs)) * 100));
      if (pct >= 100) {
        window.clearInterval(jobTimerRef.current);
        setActiveJob(null);
        onCompleteWorkshopService(serviceKind, workshop, costNaira);
      } else {
        setActiveJob({ id: serviceKind, label, progress: pct });
      }
    }, 65);
  };

  const totalBootParts = Object.values(sparePartsInventory).reduce((s, n) => s + n, 0);

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.80)' }}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded border border-white/15 shadow-2xl overflow-hidden text-neutral-100 flex flex-col"
        style={{ backgroundColor: '#13171f' }}
      >
        {/* HEADER */}
        <div className="px-5 py-3.5 bg-neutral-900 border-b border-white/10 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-[#f4b806]" />
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-[#f4b806] leading-none">
                {activeBayWorkshop ? activeBayWorkshop.name : 'Roadside Mechanic & Diagnostics'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-neutral-400">
              {activeBayWorkshop
                ? `${activeBayWorkshop.mechanicName} · ${DISTRICT_LABELS[activeBayWorkshop.district]} · ${activeBayWorkshop.specialty} · Quality ${Math.round(activeBayWorkshop.qualityRating * 100)}%`
                : `Nearest Servicing Bay: ${nearestEntry.workshop.name} (${nearestEntry.distanceM}m away) · 5 Lagos Stations Active`}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right font-mono-num text-xs">
              <div className="text-neutral-400 text-[10px] uppercase">Available Funds</div>
              <div className="text-emerald-400 font-bold text-sm">
                ₦{totalFunds.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close Mechanic Servicing Station"
              onClick={onClose}
              className="w-8 h-8 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* LIVE DIAGNOSTIC TELEMETRY STRIP */}
        {activeVehicle && wearMetrics && fuelMetrics ? (
          <div className="px-5 py-3 bg-[#10141b] border-b border-white/10 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono-num">
            <div>
              <div className="text-[10px] uppercase text-neutral-400 flex items-center gap-1">
                <Fuel className="w-3 h-3 text-[#f4b806]" /> Fuel Tank
              </div>
              <div className="mt-0.5 font-bold text-neutral-100">
                {fuelMetrics.litersRemaining.toFixed(1)}L / {fuelMetrics.tankCapacityLiters}L
              </div>
              <div className="text-[10px] text-neutral-400">
                ~{fuelMetrics.estimatedRangeKm}km · {fuelMetrics.statusLabel}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-neutral-400">Engine Wear</div>
              <div
                className={`mt-0.5 font-bold ${
                  wearMetrics.status === 'critical'
                    ? 'text-red-400'
                    : wearMetrics.status === 'worn'
                      ? 'text-amber-300'
                      : 'text-emerald-400'
                }`}
              >
                {wearMetrics.engineWearPercent}% Worn
              </div>
              <div className="text-[10px] text-neutral-400">
                {wearMetrics.statusLabel} · {wearMetrics.powerEfficiencyPercent}% Power
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-neutral-400 flex items-center gap-1">
                <Thermometer className="w-3 h-3 text-amber-400" /> Temp & Burn
              </div>
              <div className="mt-0.5 font-bold text-neutral-100">{wearMetrics.engineTempC}°C</div>
              <div className="text-[10px] text-neutral-400">
                Burn x{fuelMetrics.burnPenaltyMultiplier.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-neutral-400">Tyres / Brakes</div>
              <div className="mt-0.5 font-bold text-neutral-100">
                {Math.round(activeVehicle.tyreHealth)}% · {Math.round(activeVehicle.brakeHealth)}%
              </div>
              <div className="text-[10px] text-neutral-400">
                Overall {Math.round(activeVehicle.condition)}%
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-neutral-400">Vehicle & Odo</div>
              <div className="mt-0.5 font-bold text-[#f4b806] truncate">
                {VEHICLE_SPECS[activeVehicle.classId].name}
              </div>
              <div className="text-[10px] text-neutral-400">
                {activeVehicle.odometerKm.toFixed(1)} km · {(activeVehicle.installedUpgrades || []).length} Mods
              </div>
            </div>
          </div>
        ) : (
          <div className="px-5 py-3 bg-[#10141b] border-b border-white/10 text-xs text-amber-300">
            No active vehicle owned. Visit an Automobile Shop [G] to buy your first Keke Napep.
          </div>
        )}

        {/* TAB BAR */}
        <div className="px-5 pt-2.5 bg-neutral-900/70 border-b border-white/10 flex items-center gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('bay')}
            className={`px-3.5 py-2 border-b-2 transition-colors cursor-pointer ${
              tab === 'bay'
                ? 'border-[#f4b806] text-[#f4b806]'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            {activeBayWorkshop ? 'Workshop Bay Services' : 'Roadside Assist & Dispatch'}
          </button>
          <button
            type="button"
            onClick={() => setTab('boot_parts')}
            className={`px-3.5 py-2 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              tab === 'boot_parts'
                ? 'border-[#f4b806] text-[#f4b806]'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Cog className="w-3.5 h-3.5" />
            <span>Boot Spare Parts ({totalBootParts})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('stations_log')}
            className={`px-3.5 py-2 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
              tab === 'stations_log'
                ? 'border-[#f4b806] text-[#f4b806]'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              5 Lagos Bays & Log ({activeVehicle?.maintenanceHistory.length || 0})
            </span>
          </button>
        </div>

        {/* ACTIVE SERVICING PROGRESS BAR */}
        {activeJob && (
          <div className="px-5 py-3 bg-amber-950/60 border-b border-amber-500/40">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-200 mb-1.5">
              <span>Servicing on Hydraulic Bay: {activeJob.label}</span>
              <span className="font-mono-num">{activeJob.progress}%</span>
            </div>
            <div className="h-2 bg-neutral-900 rounded overflow-hidden">
              <div
                className="h-full bg-[#f4b806] transition-all duration-75"
                style={{ width: `${activeJob.progress}%` }}
              />
            </div>
          </div>
        )}

        {/* TAB BODY */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* TAB 1: BAY SERVICING OR ROADSIDE DISPATCH */}
          {tab === 'bay' && activeVehicle && (
            <>
              {activeBayWorkshop ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span>
                      Parked inside <strong className="text-neutral-100">{activeBayWorkshop.name}</strong> —
                      select any maintenance service below
                    </span>
                    <span className="font-mono-num text-amber-300">
                      Rate x{activeBayWorkshop.priceMultiplier.toFixed(2)}
                    </span>
                  </div>

                  {bayQuotes.map((q) => {
                    const affordable = totalFunds >= q.costNaira;
                    return (
                      <div
                        key={q.id}
                        className="p-3.5 rounded bg-neutral-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-neutral-100">{q.title}</span>
                            {q.isSpecialtyDiscount && (
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                                · Bay Discount
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-400 mt-0.5">{q.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right font-mono-num">
                            <div className="text-sm font-bold text-[#f4b806]">
                              ₦{q.costNaira.toLocaleString()}
                            </div>
                            <div className="text-[10px] text-neutral-400">
                              {q.disabled ? q.disabledReason : `Restores to ${q.targetHealthAfter}%`}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={q.disabled || Boolean(activeJob) || !affordable}
                            onClick={() =>
                              startTimedBayService(
                                q.id,
                                q.title,
                                q.durationMs,
                                activeBayWorkshop,
                                q.costNaira,
                              )
                            }
                            className={`px-4 py-2 rounded text-xs font-bold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                              q.id === 'full_service'
                                ? 'bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950'
                                : 'bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 text-neutral-100'
                            }`}
                          >
                            {q.disabled ? 'Optimal' : !affordable ? 'Low Funds' : 'Service Now'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                roadsideQuote && (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded bg-neutral-900 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs space-y-1">
                        <div className="font-semibold text-amber-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-[#f4b806]" />
                          You are currently {roadsideQuote.distanceM}m from {roadsideQuote.nearestWorkshop.name}
                        </div>
                        <p className="text-neutral-400">
                          Drive into any of the 5 Lagos Mechanic Servicing Bays for full overhauls, or dispatch
                          Lagos Roadside Assist right to your location below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSetGpsToWorkshop(roadsideQuote.nearestWorkshop)}
                        className="px-3.5 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        GPS to Nearest Bay
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Card 1: Mobile Mechanic Patch */}
                      <div className="p-4 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-neutral-100">
                            Mobile Roadside Patch
                          </div>
                          <p className="text-xs text-neutral-400 mt-1">
                            Roadside mechanic arrives on okada with plugs, coolant & fan belt to lift engine
                            health up to {roadsideQuote.emergencyPatchRestoresTo}%.
                          </p>
                        </div>
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="flex justify-between text-xs font-mono-num">
                            <span className="text-neutral-400">Callout Fee</span>
                            <span className="font-bold text-[#f4b806]">
                              ₦{roadsideQuote.emergencyPatchCostNaira.toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={
                              !roadsideQuote.canEmergencyPatch ||
                              totalFunds < roadsideQuote.emergencyPatchCostNaira
                            }
                            onClick={() =>
                              onRoadsidePatch(
                                roadsideQuote.nearestWorkshop,
                                roadsideQuote.emergencyPatchCostNaira,
                              )
                            }
                            className="w-full py-2 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 disabled:opacity-40 text-xs font-bold cursor-pointer transition-colors"
                          >
                            {roadsideQuote.canEmergencyPatch ? 'Dispatch Mechanic' : 'Engine Healthy (>74%)'}
                          </button>
                        </div>
                      </div>

                      {/* Card 2: Emergency 5L Jerrycan Fuel Delivery */}
                      <div className="p-4 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-neutral-100">
                            Emergency Fuel Jerrycan
                          </div>
                          <p className="text-xs text-neutral-400 mt-1">
                            {roadsideQuote.canDeliverFuel
                              ? `Runner delivers ${roadsideQuote.jerrycanLiters}L, only the space left in the tank.`
                              : 'The tank has no room for a jerrycan.'}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="flex justify-between text-xs font-mono-num">
                            <span className="text-neutral-400">
                              {roadsideQuote.jerrycanLiters}L + Runner
                            </span>
                            <span className="font-bold text-[#f4b806]">
                              ₦{roadsideQuote.jerrycanCostNaira.toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={
                              !roadsideQuote.canDeliverFuel ||
                              totalFunds < roadsideQuote.jerrycanCostNaira
                            }
                            onClick={() =>
                              onRoadsideFuelDelivery(
                                roadsideQuote.nearestWorkshop,
                                roadsideQuote.jerrycanLiters,
                                roadsideQuote.jerrycanCostNaira,
                              )
                            }
                            className="w-full py-2 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 disabled:opacity-40 text-xs font-bold cursor-pointer transition-colors"
                          >
                            {roadsideQuote.canDeliverFuel
                              ? `Deliver +${roadsideQuote.jerrycanLiters}L Fuel`
                              : 'Tank Already Full'}
                          </button>
                        </div>
                      </div>

                      {/* Card 3: Recovery Tow to Nearest Servicing Bay */}
                      <div className="p-4 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-neutral-100 flex items-center gap-1.5">
                            <Truck className="w-4 h-4 text-[#f4b806]" />
                            Tow to Mechanic Bay
                          </div>
                          <p className="text-xs text-neutral-400 mt-1">
                            Flatbed recovery directly onto the ramps at{' '}
                            <strong className="text-neutral-200">{roadsideQuote.nearestWorkshop.name}</strong>{' '}
                            for complete workshop servicing.
                          </p>
                        </div>
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="flex justify-between text-xs font-mono-num">
                            <span className="text-neutral-400">Recovery Tow</span>
                            <span className="font-bold text-[#f4b806]">
                              ₦{roadsideQuote.towToBayCostNaira.toLocaleString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={totalFunds < roadsideQuote.towToBayCostNaira}
                            onClick={() =>
                              onTowToBay(
                                roadsideQuote.nearestWorkshop,
                                roadsideQuote.towToBayCostNaira,
                              )
                            }
                            className="w-full py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:opacity-40 text-neutral-950 text-xs font-bold cursor-pointer transition-colors"
                          >
                            Tow Into Bay Now
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              )}

              {/* Installed Permanent Upgrades Summary */}
              {(activeVehicle.installedUpgrades || []).length > 0 && (
                <div className="pt-2 border-t border-white/10 text-xs">
                  <div className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold mb-1.5">
                    Installed Performance & Durability Hardware
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-emerald-300">
                    {(activeVehicle.installedUpgrades || []).map((uid) => {
                      const spec = VEHICLE_UPGRADES_CATALOG.find((u) => u.id === uid);
                      return (
                        <span key={uid} className="flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {spec?.name || uid}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: DIY BOOT SPARE PARTS INVENTORY */}
          {tab === 'boot_parts' && activeVehicle && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-neutral-400">
                  Carryable spare parts stored in your vehicle boot can be applied anywhere on the road with
                  zero mechanic labor charge.
                </p>
                <button
                  type="button"
                  onClick={onOpenPartsShop}
                  className="px-3.5 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Open Auto Parts Shop [U]
                </button>
              </div>

              <div className="space-y-2">
                {SPARE_PARTS_CATALOG.map((item) => {
                  const qty = sparePartsInventory[item.id] || 0;
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded bg-neutral-900 border border-white/10 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-neutral-100">
                          <span>{item.name}</span>
                          <span className="text-xs font-mono-num text-emerald-400">
                            · {item.effectSummary}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400 mt-0.5">{item.description}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 font-mono-num">
                        <span className="text-xs text-neutral-300">In Boot: {qty}</span>
                        <button
                          type="button"
                          disabled={qty <= 0}
                          onClick={() => onUseBootPart(item.id)}
                          className="px-3.5 py-2 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 disabled:opacity-35 text-xs font-bold cursor-pointer"
                        >
                          Use Now
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: ALL 5 LAGOS SERVICING STATIONS & MAINTENANCE LOG */}
          {tab === 'stations_log' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs uppercase tracking-wider font-bold text-neutral-300 mb-2">
                  Lagos Roadside Mechanic Servicing Stations (Sorted by Distance)
                </h3>
                <div className="space-y-2">
                  {sortedBays.map((entry) => {
                    const towFee = entry.withinBayRange
                      ? 0
                      : Math.round((2_800 + Math.min(3_500, entry.distanceM * 7)) / 50) * 50;
                    return (
                      <div
                        key={entry.workshop.id}
                        className="p-3 rounded bg-neutral-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-sm text-neutral-100 flex items-center gap-2">
                            <span>{entry.workshop.name}</span>
                            <span className="font-mono-num text-xs text-amber-300">
                              · {entry.distanceM}m
                            </span>
                          </div>
                          <div className="text-neutral-400 mt-0.5">
                            {entry.workshop.mechanicName} · {DISTRICT_LABELS[entry.workshop.district]} ·{' '}
                            {entry.workshop.specialty} · Rate x{entry.workshop.priceMultiplier.toFixed(2)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSetGpsToWorkshop(entry.workshop)}
                            className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold cursor-pointer"
                          >
                            GPS Route
                          </button>
                          <button
                            type="button"
                            disabled={totalFunds < towFee}
                            onClick={() => onTowToBay(entry.workshop, towFee)}
                            className="px-3 py-1.5 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:opacity-40 text-neutral-950 font-bold cursor-pointer font-mono-num"
                          >
                            {entry.withinBayRange ? 'Enter Bay' : `Tow (₦${towFee.toLocaleString()})`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider font-bold text-neutral-300 mb-2">
                  Vehicle Maintenance & Service History
                </h3>
                {activeVehicle && activeVehicle.maintenanceHistory.length > 0 ? (
                  <div className="divide-y divide-white/10 rounded border border-white/10 bg-neutral-900">
                    {activeVehicle.maintenanceHistory.map((rec) => (
                      <div
                        key={rec.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-neutral-100">{rec.workDone}</div>
                          <div className="text-neutral-400">
                            Day {rec.day} · {rec.workshopName}
                            {rec.conditionRestored > 0 ? ` · +${rec.conditionRestored}% overall condition` : ''}
                          </div>
                        </div>
                        <span className="font-mono-num font-bold text-amber-300 shrink-0">
                          {rec.costNaira > 0 ? `₦${rec.costNaira.toLocaleString()}` : 'Boot Part'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-400 p-3 rounded bg-neutral-900 border border-white/10">
                    No servicing records logged yet for this vehicle. Complete a bay tune-up, overhaul, or
                    roadside assist to start your service book.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
