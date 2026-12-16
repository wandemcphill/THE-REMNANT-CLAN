/**
 * TRC Danfo — Physical 3D Lagos Automobile Shop (Commercial Dealership & Trade-In Desk)
 *
 * Accessible by driving/walking up to either Lagos Automobile Showroom ([E])
 * or anytime via the Auto Shop [G] shortcut.
 */

import React, { useState } from 'react';
import { Car, CheckCircle2, Navigation, X, ArrowRightLeft, MapPin } from 'lucide-react';
import type {
  AutoDealershipData,
  EconomyState,
  OwnedVehicle,
  VehicleClassId,
} from '../types';
import {
  AUTO_DEALERSHIPS,
  DISTRICT_LABELS,
  VEHICLE_SPECS,
} from '../game/config/gameData';
import {
  computeVehicleTradeInValue,
  sortDealershipsByDistance,
} from '../game/maintenance/autoPartsService';

interface AutoShopModalProps {
  dealershipId: string | null;
  economy: EconomyState;
  ownedVehicles: OwnedVehicle[];
  activeVehicle: OwnedVehicle | null;
  playerX: number;
  playerZ: number;
  onClose: () => void;
  onBuyVehicle: (classId: VehicleClassId) => { ok: boolean; message: string };
  onSellVehicle: (
    vehicleInstanceId: string,
    salePriceNaira: number,
    dealership: AutoDealershipData,
  ) => void;
  onSelectActiveVehicle: (instanceId: string) => void;
  onSetGpsToDealership: (dealership: AutoDealershipData) => void;
  onVisitDealership: (dealership: AutoDealershipData) => void;
  allowInstantVisit?: boolean;
}

const ALL_CLASSES: VehicleClassId[] = [
  'keke_napep',
  'white_korope',
  'yellow_danfo',
  'lagos_transit',
];

export const AutoShopModal: React.FC<AutoShopModalProps> = ({
  dealershipId,
  economy,
  ownedVehicles,
  activeVehicle,
  playerX,
  playerZ,
  onClose,
  onBuyVehicle,
  onSellVehicle,
  onSelectActiveVehicle,
  onSetGpsToDealership,
  onVisitDealership,
  allowInstantVisit = true,
}) => {
  const [tab, setTab] = useState<'showroom' | 'fleet'>('showroom');
  const [feedback, setFeedback] = useState<string | null>(null);

  const sortedDealers = sortDealershipsByDistance(playerX, playerZ, AUTO_DEALERSHIPS);
  const currentDealership =
    (dealershipId ? AUTO_DEALERSHIPS.find((d) => d.id === dealershipId) : null) ||
    sortedDealers[0].dealership;

  const totalFunds = economy.bankedSavings + economy.currentDayCash;

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.80)' }}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] rounded border border-white/15 shadow-2xl overflow-hidden text-neutral-100 flex flex-col"
        style={{ backgroundColor: '#12161e' }}
      >
        {/* HEADER */}
        <div
          className="px-5 py-3.5 border-b border-white/10 flex items-start justify-between gap-4"
          style={{ backgroundColor: '#0e1726' }}
        >
          <div>
            <div className="flex items-center gap-2">
              <Car className="w-5 h-5 text-sky-400" />
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white leading-none">
                {currentDealership.name}
              </h2>
            </div>
            <p className="mt-1 text-xs text-sky-200/80">
              {currentDealership.dealerName} · {DISTRICT_LABELS[currentDealership.district]} ·{' '}
              {currentDealership.tagline} · Trade-In Value {Math.round(currentDealership.tradeInRate * 100)}%
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right font-mono-num text-xs">
              <div className="text-neutral-400 text-[10px] uppercase">Total Purchasing Funds</div>
              <div className="text-emerald-400 font-bold text-sm">
                ₦{totalFunds.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close Automobile Shop"
              onClick={onClose}
              className="w-8 h-8 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TABS */}
        <div className="px-5 pt-2 bg-neutral-900/80 border-b border-white/10 flex items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('showroom')}
              className={`px-3.5 py-2 border-b-2 cursor-pointer transition-colors ${
                tab === 'showroom'
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Commercial Showroom ({ALL_CLASSES.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('fleet')}
              className={`px-3.5 py-2 border-b-2 cursor-pointer transition-colors flex items-center gap-1.5 ${
                tab === 'fleet'
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>My Fleet & Trade-In ({ownedVehicles.length})</span>
            </button>
          </div>

          <span className="text-[11px] font-mono-num text-neutral-400 hidden sm:inline">
            Banked: ₦{economy.bankedSavings.toLocaleString()} · Cash: ₦{economy.currentDayCash.toLocaleString()}
          </span>
        </div>

        {feedback && (
          <div className="px-5 py-2 bg-sky-950/70 border-b border-sky-500/30 text-xs text-sky-100">
            {feedback}
          </div>
        )}

        {/* BODY */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {tab === 'showroom' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ALL_CLASSES.map((cid) => {
                const spec = VEHICLE_SPECS[cid];
                const affordable = totalFunds >= spec.priceNaira;
                const ownedCount = ownedVehicles.filter((v) => v.classId === cid).length;
                const isFeatured = currentDealership.featuredClasses.includes(cid);

                return (
                  <div
                    key={cid}
                    className="p-4 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-white flex items-center gap-2">
                            <span>{spec.name}</span>
                            {isFeatured && (
                              <span className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
                                · In Showroom
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-neutral-400">{spec.localName}</div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-base font-bold text-[#f4b806]">
                            ₦{spec.priceNaira.toLocaleString()}
                          </div>
                          {ownedCount > 0 && (
                            <div className="text-[10px] text-emerald-400">Owned: {ownedCount}</div>
                          )}
                        </div>
                      </div>

                      <p className="mt-2 text-xs text-neutral-300 leading-relaxed">
                        {spec.description}
                      </p>

                      <div className="mt-3 pt-2.5 border-t border-white/10 grid grid-cols-3 gap-2 text-[11px] font-mono-num text-neutral-300">
                        <div>
                          <span className="text-neutral-500 block text-[10px]">Capacity</span>
                          <strong>{spec.capacity} pax</strong>
                        </div>
                        <div>
                          <span className="text-neutral-500 block text-[10px]">Top Speed</span>
                          <strong>{spec.topSpeedKmh} km/h</strong>
                        </div>
                        <div>
                          <span className="text-neutral-500 block text-[10px]">Fuel Tank</span>
                          <strong>
                            {spec.fuelTankLiters}L ({spec.fuelBurnPerKm.toFixed(2)}L/km)
                          </strong>
                        </div>
                      </div>

                      <div className="mt-2 text-[11px] text-neutral-400 flex items-center justify-between">
                        <span>
                          {spec.requiresConductor ? 'Conductor Recommended' : 'Solo Driver Ready'}
                        </span>
                        <span
                          className={
                            spec.prohibitedOnIslandRestricted ? 'text-amber-300' : 'text-emerald-400'
                          }
                        >
                          {spec.prohibitedOnIslandRestricted
                            ? 'Mainland Corridors Only'
                            : 'Island & VI Approved'}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!affordable}
                      onClick={() => {
                        const res = onBuyVehicle(cid);
                        setFeedback(res.message);
                      }}
                      className="w-full py-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:bg-neutral-800 disabled:text-neutral-500 text-neutral-950 font-bold text-xs cursor-pointer transition-colors"
                    >
                      {affordable
                        ? `Buy ${spec.name} · ₦${spec.priceNaira.toLocaleString()}`
                        : `Need ₦${(spec.priceNaira - totalFunds).toLocaleString()} More`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'fleet' && (
            <div className="space-y-3">
              {ownedVehicles.length === 0 ? (
                <div className="p-4 rounded bg-neutral-900 border border-white/10 text-xs text-neutral-400">
                  You do not own any commercial vehicles yet. Switch to the Commercial Showroom tab to
                  purchase your first Keke Napep.
                </div>
              ) : (
                ownedVehicles.map((v) => {
                  const spec = VEHICLE_SPECS[v.classId];
                  const isActive = activeVehicle?.instanceId === v.instanceId;
                  const tradeInVal = computeVehicleTradeInValue(v, currentDealership);
                  return (
                    <div
                      key={v.instanceId}
                      className="p-3.5 rounded bg-neutral-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <span>{spec.name}</span>
                          <span className="font-mono-num text-amber-300">({v.plateNumber})</span>
                          {isActive && (
                            <span className="text-emerald-400 text-[11px] flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Active
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-neutral-400 font-mono-num">
                          Condition {Math.round(v.condition)}% · Engine {Math.round(v.engineHealth)}% ·
                          Fuel {v.fuelLiters.toFixed(1)}L · Odo {v.odometerKm.toFixed(1)}km ·{' '}
                          {(v.installedUpgrades || []).length} Upgrades
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectActiveVehicle(v.instanceId);
                              setFeedback(`Switched active fleet vehicle to ${spec.name} (${v.plateNumber}).`);
                            }}
                            className="px-3.5 py-2 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Drive Vehicle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onSellVehicle(v.instanceId, tradeInVal, currentDealership);
                            setFeedback(
                              `Sold ${spec.name} (${v.plateNumber}) for ₦${tradeInVal.toLocaleString()} credited to Banked Savings.`,
                            );
                          }}
                          className="px-3.5 py-2 rounded bg-neutral-800 hover:bg-red-700 text-neutral-200 hover:text-white text-xs font-bold font-mono-num cursor-pointer transition-colors"
                        >
                          Sell · ₦{tradeInVal.toLocaleString()}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* SHOWROOM LOCATIONS FOOTER */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-[11px] uppercase tracking-wider font-bold text-neutral-400 mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sky-400" />
              Lagos Automobile Dealership Locations
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {sortedDealers.map((entry) => (
                <div
                  key={entry.dealership.id}
                  className="p-3 rounded bg-neutral-900 border border-white/10 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-neutral-100">{entry.dealership.name}</div>
                    <div className="text-neutral-400 font-mono-num">
                      {DISTRICT_LABELS[entry.dealership.district]} · {entry.distanceM}m away
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSetGpsToDealership(entry.dealership)}
                      className="px-2.5 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" /> GPS
                    </button>
                    {allowInstantVisit && (
                    <button
                      type="button"
                      onClick={() => onVisitDealership(entry.dealership)}
                      className="px-2.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                    >
                      Visit Lot
                    </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
