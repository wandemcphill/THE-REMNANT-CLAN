/**
 * TRC Danfo — Contextual In-World Encounter Modals
 * Handles Agbero Levies, All-or-Nothing Passenger Groups, Contextual Robbery (Protected Banked Accounting),
 * LASTMA Enforcement Violations, and 7 Branded Fuel Stations (with Scarcity & Black-Market).
 * Mechanic bay work uses RoadsideMechanicModal, not this overlay.
 */

import React, { useState } from 'react';
import type {
  ActiveEncounter,
  ConductorProfile,
  EconomyState,
  FuelStationData,
  OwnedVehicle,
} from '../types';
import { VEHICLE_SPECS } from '../game/config/gameData';
import { fuelLitersThatFit, getEffectiveFuelPricePerLiter } from '../game/economy/economyService';
import { getEffectiveFuelTankLiters } from '../game/maintenance/autoPartsService';

interface EncounterModalProps {
  encounter: ActiveEncounter;
  economy: EconomyState;
  activeVehicle: OwnedVehicle | null;
  hiredConductor: ConductorProfile | null;
  fuelStation?: FuelStationData;
  fuelScarcityActive: boolean;
  passengersCount: number;
  onClose: () => void;
  onAgberoPay: (amount: number) => void;
  onAgberoNegotiate: () => void;
  onAgberoRefuse: () => void;
  onGroupAccept: (selectedCount?: number) => void;
  onGroupDecline: () => void;
  onRobberyResolve: (choice: 'cooperate' | 'distract' | 'checkpoint') => void;
  onEnforcementPay: (fineNaira: number) => void;
  onRefuel: (liters: number, isBlackMarket: boolean, useConductorErrand: boolean) => void;
}

export const EncounterModal: React.FC<EncounterModalProps> = ({
  encounter,
  economy,
  activeVehicle,
  hiredConductor,
  fuelStation,
  fuelScarcityActive,
  passengersCount,
  onClose,
  onAgberoPay,
  onAgberoNegotiate,
  onAgberoRefuse,
  onGroupAccept,
  onGroupDecline,
  onRobberyResolve,
  onEnforcementPay,
  onRefuel,
}) => {
  const [litersToBuy, setLitersToBuy] = useState(10);
  const [selectedSeats, setSelectedSeats] = useState<number | null>(null);

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.78)' }}
    >
      <div
        className="w-full max-w-lg rounded border border-white/15 text-neutral-100 overflow-hidden shadow-2xl"
        style={{ backgroundColor: '#14171e' }}
      >
        {/* 1. AGBERO LEVY INTERACTION */}
        {encounter.kind === 'agbero' && (
          <>
            <div className="px-5 py-3.5 bg-amber-600 text-neutral-950 font-display text-xl font-extrabold uppercase tracking-wide">
              Park Levy — {encounter.locationName}
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-neutral-200 leading-relaxed">{encounter.message}</p>
              <div className="p-3 rounded bg-neutral-900 border border-white/10 flex items-center justify-between text-xs font-mono-num">
                <span className="text-neutral-400">
                  {encounter.negotiated ? 'Negotiated Levy' : 'Demanded Levy'}
                </span>
                <span className="text-lg font-bold text-[#f4b806]">
                  ₦{(encounter.negotiated ? encounter.negotiatedNaira : encounter.demandedNaira).toLocaleString()}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onAgberoPay(
                      encounter.negotiated ? encounter.negotiatedNaira : encounter.demandedNaira,
                    )
                  }
                  className="py-2.5 px-3 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs cursor-pointer"
                >
                  Pay Ticket
                </button>
                <button
                  type="button"
                  disabled={encounter.negotiated}
                  onClick={onAgberoNegotiate}
                  className="py-2.5 px-3 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-45 text-neutral-100 font-semibold text-xs border border-white/10 cursor-pointer"
                >
                  {hiredConductor ? `${hiredConductor.nickname} Negotiates` : 'Negotiate Yourself'}
                </button>
                <button
                  type="button"
                  onClick={onAgberoRefuse}
                  className="py-2.5 px-3 rounded bg-red-900/80 hover:bg-red-800 text-red-100 font-semibold text-xs border border-red-500/30 cursor-pointer"
                >
                  Refuse & Pull Off
                </button>
              </div>
            </div>
          </>
        )}

        {/* 2. ALL-OR-NOTHING GROUP PASSENGER OFFER */}
        {encounter.kind === 'group_offer' && (
          <>
            <div className="px-5 py-3.5 bg-[#f4b806] text-neutral-950 font-display text-xl font-extrabold uppercase tracking-wide">
              Passenger Group Charter ({encounter.offer.groupSize} People)
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-neutral-200">{encounter.offer.description}</p>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono-num">
                <div className="p-3 rounded bg-neutral-900 border border-white/10">
                  <div className="text-neutral-400">Offered Charter Fare</div>
                  <div className="text-lg font-bold text-emerald-400">
                    ₦{encounter.offer.offeredTotalFareNaira.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded bg-neutral-900 border border-white/10">
                  <div className="text-neutral-400">Typical Route Fare</div>
                  <div className="text-lg font-bold text-neutral-200">
                    ₦{encounter.offer.standardFareNaira.toLocaleString()}
                  </div>
                </div>
              </div>
              {encounter.offer.conductorWarning && (
                <div className="p-3 rounded bg-amber-950/70 border border-amber-500/40 text-xs text-amber-200">
                  {encounter.offer.conductorWarning}
                </div>
              )}
              {(() => {
                const freeSeats = activeVehicle
                  ? Math.max(0, VEHICLE_SPECS[activeVehicle.classId].capacity - passengersCount)
                  : 0;
                const maxAccept = Math.min(encounter.offer.groupSize, freeSeats);
                const chosen = Math.max(1, Math.min(maxAccept || 1, selectedSeats ?? maxAccept));
                const perHeadStd = Math.round(encounter.offer.standardFareNaira / Math.max(1, encounter.offer.groupSize));
                const isFull = chosen === encounter.offer.groupSize;
                const estFare = isFull ? encounter.offer.offeredTotalFareNaira : perHeadStd * chosen;
                return (
                  <>
                    <div className="text-[11px] text-neutral-400">
                      Accept any seats that fit ({freeSeats} available, group of {encounter.offer.groupSize}).
                      {!isFull && maxAccept >= 1 && (
                        <span className="text-amber-300"> Partial boards at standard ₦{perHeadStd.toLocaleString()}/head.</span>
                      )}
                    </div>
                    {maxAccept >= 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {Array.from({ length: maxAccept }, (_, i) => i + 1).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => setSelectedSeats(cnt)}
                            className={`rounded border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                              chosen === cnt
                                ? 'border-[#f4b806] bg-[#f4b806]/25 text-[#f4b806]'
                                : 'border-white/15 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={onGroupDecline}
                        className="px-4 py-2.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold cursor-pointer"
                      >
                        Decline Group
                      </button>
                      <button
                        type="button"
                        disabled={maxAccept < 1}
                        onClick={() => onGroupAccept(chosen)}
                        className="px-5 py-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:opacity-45 text-neutral-950 text-xs font-bold cursor-pointer"
                      >
                        {isFull
                          ? `Accept All ${chosen} (₦${estFare.toLocaleString()})`
                          : `Accept ${chosen} Seat${chosen === 1 ? '' : 's'} (₦${estFare.toLocaleString()})`}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </>
        )}

        {/* 3. CONTEXTUAL ROBBERY ENCOUNTER (PROTECTED ACCOUNTING) */}
        {encounter.kind === 'robbery' && (
          <>
            <div className="px-5 py-3.5 bg-red-800 text-white font-display text-xl font-extrabold uppercase tracking-wide">
              Roadside Threat — High Risk Encounter
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-neutral-200 leading-relaxed">{encounter.threatMessage}</p>
              <div className="p-3 rounded bg-neutral-900 border border-white/10 text-xs text-amber-200">
                {encounter.conductorAdvice}
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono-num">
                <div className="p-3 rounded bg-red-950/60 border border-red-500/30">
                  <div className="text-red-300">Today&apos;s Cash At Risk</div>
                  <div className="text-base font-bold text-white">
                    ₦{encounter.cashAtRisk.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded bg-emerald-950/60 border border-emerald-500/30">
                  <div className="text-emerald-300">Banked Savings (Protected)</div>
                  <div className="text-base font-bold text-emerald-200">
                    ₦{economy.bankedSavings.toLocaleString()}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onRobberyResolve('cooperate')}
                  className="py-2.5 px-3 rounded bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-white border border-white/15 cursor-pointer"
                >
                  Hand Over Today&apos;s Cash
                </button>
                <button
                  type="button"
                  onClick={() => onRobberyResolve('distract')}
                  className="py-2.5 px-3 rounded bg-amber-700 hover:bg-amber-600 text-xs font-bold text-white cursor-pointer"
                >
                  Conductor Distraction
                </button>
                <button
                  type="button"
                  onClick={() => onRobberyResolve('checkpoint')}
                  className="py-2.5 px-3 rounded bg-red-700 hover:bg-red-600 text-xs font-bold text-white cursor-pointer"
                >
                  Drive to Police Post
                </button>
              </div>
            </div>
          </>
        )}

        {/* 4. LASTMA / POLICE YELLOW DANFO ISLAND RESTRICTION ENFORCEMENT */}
        {encounter.kind === 'enforcement' && (
          <>
            <div className="px-5 py-3.5 bg-red-900 text-amber-300 font-display text-xl font-extrabold uppercase tracking-wide">
              {encounter.agency} Traffic Enforcement
            </div>
            <div className="p-5 space-y-4">
              <div className="text-xs font-bold text-red-300 uppercase">{encounter.offense}</div>
              <p className="text-sm text-neutral-200 leading-relaxed">{encounter.message}</p>
              <div className="p-3 rounded bg-neutral-900 border border-white/10 flex items-center justify-between text-xs font-mono-num">
                <span className="text-neutral-400">Statutory Fine</span>
                <span className="text-lg font-bold text-red-400">
                  ₦{encounter.fineNaira.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onEnforcementPay(encounter.fineNaira)}
                  className="px-5 py-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs cursor-pointer"
                >
                  Pay Fine & Return to Mainland Corridor
                </button>
              </div>
            </div>
          </>
        )}

        {/* 5. FUEL STATION PUMP + SCARCITY / BLACK MARKET / CONDUCTOR ERRAND */}
        {encounter.kind === 'fuel_station' && fuelStation && activeVehicle && (() => {
          const tankCapacity = getEffectiveFuelTankLiters(
            activeVehicle.classId,
            activeVehicle.installedUpgrades,
          );
          const spaceLiters = Math.round(Math.max(0, tankCapacity - activeVehicle.fuelLiters) * 10) / 10;
          const sliderMax = Math.max(1, Math.ceil(spaceLiters));
          const pumpPrice = getEffectiveFuelPricePerLiter(fuelStation, fuelScarcityActive, false);
          const blackMarketPrice = getEffectiveFuelPricePerLiter(fuelStation, fuelScarcityActive, true);
          const dryDuringScarcity = fuelScarcityActive && fuelStation.priceRank <= 2;
          const selectedLiters = Math.min(Math.max(1, litersToBuy), sliderMax);
          const litersToFill = fuelLitersThatFit(selectedLiters, activeVehicle.fuelLiters, tankCapacity);
          const litersLabel = Number.isInteger(litersToFill) ? String(litersToFill) : litersToFill.toFixed(1);

          return (
            <>
              <div
                className="px-5 py-3.5 text-white font-display text-xl font-extrabold uppercase tracking-wide flex items-center justify-between"
                style={{ backgroundColor: fuelStation.accentColor }}
              >
                <span>{fuelStation.brand}</span>
                <span className="text-xs font-mono-num bg-black/30 px-2 py-0.5 rounded">
                  Rank #{fuelStation.priceRank} of 7
                </span>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs font-mono-num">
                  <div className="p-3 rounded bg-neutral-900 border border-white/10">
                    <div className="text-neutral-400">Current Tank</div>
                    <div className="text-base font-bold">
                      {activeVehicle.fuelLiters.toFixed(1)}L / {tankCapacity}L
                    </div>
                  </div>
                  <div className="p-3 rounded bg-neutral-900 border border-white/10">
                    <div className="text-neutral-400">
                      {dryDuringScarcity ? 'Pump Status' : 'Pump Price'}
                    </div>
                    <div className="text-base font-bold text-[#f4b806]">
                      {dryDuringScarcity ? 'OUT OF STOCK' : `₦${pumpPrice.toLocaleString()}/L`}
                    </div>
                  </div>
                </div>

                {spaceLiters > 0 ? (
                  <>
                    <div>
                      <label htmlFor="fuel-liters" className="flex justify-between text-xs text-neutral-300 mb-1">
                        <span>Select Fuel Quantity</span>
                        <span className="font-mono-num font-bold">{litersLabel} Liters</span>
                      </label>
                      <input
                        id="fuel-liters"
                        type="range"
                        min={1}
                        max={sliderMax}
                        value={selectedLiters}
                        onChange={(e) => setLitersToBuy(Number(e.target.value))}
                        className="w-full accent-[#f4b806]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!dryDuringScarcity && (
                        <button
                          type="button"
                          onClick={() => onRefuel(litersToFill, false, false)}
                          className="flex-1 py-2.5 px-3 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs cursor-pointer"
                        >
                          Buy {litersLabel}L (₦{(litersToFill * pumpPrice).toLocaleString()})
                        </button>
                      )}
                      {fuelScarcityActive && (
                        <button
                          type="button"
                          onClick={() => onRefuel(litersToFill, true, false)}
                          className="flex-1 py-2.5 px-3 rounded bg-amber-800 hover:bg-amber-700 text-amber-100 font-bold text-xs cursor-pointer"
                        >
                          NPC Black Market (₦{(litersToFill * blackMarketPrice).toLocaleString()})
                        </button>
                      )}
                      {hiredConductor && (
                        <button
                          type="button"
                          onClick={() => onRefuel(litersToFill, dryDuringScarcity, true)}
                          className="w-full py-2 px-3 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold border border-white/10 cursor-pointer"
                        >
                          Send {hiredConductor.nickname} on Jerrycan Fuel Errand (+₦1,200 tip)
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-emerald-400">Your fuel tank is already full.</p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs text-neutral-400 hover:text-white cursor-pointer"
                  >
                    Leave Station
                  </button>
                </div>
              </div>
            </>
          );
        })()}

      </div>
    </div>
  );
};
