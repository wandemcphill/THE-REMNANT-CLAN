/**
 * TRC Danfo — Interactive Passenger Boarding & Conductor Fare Collection HUD Overlay
 *
 * World-matched Lagos commercial transport fare desk & boarding clipboard:
 * - Zero CSS backdrop-filter / backdrop-blur over WebGL (uses solid high-opacity rgba surfaces)
 * - Zero static pill enclosures; metadata rendered as clean inline text with `·` separators
 * - Live 3D bus-stop commuter queue, individual/batch boarding, Naira change-making,
 *   perforated Lagos transit ticket issuance stub, cabin mood readout & crowd reaction feed.
 */

import React, { useMemo } from 'react';
import {
  Check,
  Coins,
  DoorOpen,
  Megaphone,
  Smile,
  Frown,
  MessageSquare,
  Ticket,
  UserPlus,
  X,
} from 'lucide-react';
import {
  computeCabinMoodSummary,
  type CrowdReactionEvent,
  type IssuedTicketRecord,
  type WaitingCommuterInfo,
} from '../game/boarding/fareCollectionService';
import type { ActivePassenger, ConductorProfile, OwnedVehicle } from '../types';
import { VEHICLE_SPECS } from '../game/config/gameData';

export type BoardingDeskTab = 'boarding' | 'fares';

interface BoardingFareOverlayProps {
  activeTab: BoardingDeskTab;
  onTabChange: (tab: BoardingDeskTab) => void;
  onClose: () => void;
  activeVehicle: OwnedVehicle | null;
  hiredConductor: ConductorProfile | null;
  nearestStopId: string;
  nearestStopName: string;
  distanceToNearestStopM: number;
  speedKmh: number;
  waitingCommuters: WaitingCommuterInfo[];
  walkingToDoorCount: number;
  passengers: ActivePassenger[];
  cabinMoodScore: number;
  lastIssuedTicket: IssuedTicketRecord | null;
  totalTicketsIssued: number;
  crowdReactions: CrowdReactionEvent[];
  onBoardPassenger: (worldPassengerId: string) => void;
  onBoardAll: () => void;
  onConductorCallout: () => void;
  onCollectFare: (
    passengerId: string,
    mode: 'issue_exact' | 'ask_small_money' | 'short_change',
  ) => void;
  onCollectAllFares: () => void;
  onAlightPassenger: (passengerId: string) => void;
  onAlightAtStop: () => void;
}

const ARCHETYPE_LABELS: Record<ActivePassenger['archetype'], string> = {
  trader: 'Market Trader',
  office_worker: 'Office Worker',
  student: 'Student',
  artisan: 'Artisan',
  commuter: 'Commuter',
};

const SENTIMENT_META: Record<
  CrowdReactionEvent['sentiment'],
  { label: string; colorClass: string }
> = {
  cheer: { label: 'Cheer', colorClass: 'text-emerald-400' },
  grateful: { label: 'Grateful', colorClass: 'text-emerald-300' },
  boarding_chatter: { label: 'Boarding', colorClass: 'text-[#f4b806]' },
  banter: { label: 'Banter', colorClass: 'text-sky-300' },
  grumble: { label: 'Grumble', colorClass: 'text-amber-400' },
  protest: { label: 'Protest', colorClass: 'text-red-400' },
};

export const BoardingFareOverlay: React.FC<BoardingFareOverlayProps> = ({
  activeTab,
  onTabChange,
  onClose,
  activeVehicle,
  hiredConductor,
  nearestStopId,
  nearestStopName,
  distanceToNearestStopM,
  speedKmh,
  waitingCommuters,
  walkingToDoorCount,
  passengers,
  cabinMoodScore,
  lastIssuedTicket,
  totalTicketsIssued,
  crowdReactions,
  onBoardPassenger,
  onBoardAll,
  onConductorCallout,
  onCollectFare,
  onCollectAllFares,
  onAlightPassenger,
  onAlightAtStop,
}) => {
  const spec = activeVehicle ? VEHICLE_SPECS[activeVehicle.classId] : null;
  const capacity = spec ? spec.capacity : 0;
  const freeSeats = Math.max(0, capacity - passengers.length - walkingToDoorCount);
  const withinStopRange = distanceToNearestStopM <= 26;
  const canBoardNow = Boolean(activeVehicle) && withinStopRange && speedKmh <= 18 && freeSeats > 0;

  const moodSummary = useMemo(
    () => computeCabinMoodSummary(passengers, cabinMoodScore),
    [passengers, cabinMoodScore],
  );

  const readyToBoardCount = waitingCommuters.filter(
    (c) => c.state === 'waiting' || c.state === 'hailing',
  ).length;
  const walkingToDoorCommuters = waitingCommuters.filter((c) => c.state === 'walking_to_door');
  const alightingHereCount = passengers.filter(
    (p) => p.destinationNodeId === nearestStopId && p.farePaid,
  ).length;

  // Compact visual seat sockets (up to 16 pips; 32-seater groups by pairs)
  const seatSocketCount = capacity <= 16 ? capacity : Math.ceil(capacity / 2);
  const seatsPerSocket = capacity <= 16 ? 1 : 2;

  const moodColorClass =
    moodSummary.score >= 70
      ? 'text-emerald-400'
      : moodSummary.score >= 45
        ? 'text-[#f4b806]'
        : 'text-red-400';

  const moodBarClass =
    moodSummary.score >= 70
      ? 'bg-emerald-500'
      : moodSummary.score >= 45
        ? 'bg-[#f4b806]'
        : 'bg-red-500';

  return (
    <aside
      aria-label="Passenger Boarding and Conductor Fare Desk"
      data-testid="boarding-fare-overlay"
      className="pointer-events-auto fixed top-[62px] right-3 sm:right-4 z-20 w-[calc(100vw-1.5rem)] sm:w-[392px] max-h-[calc(100vh-268px)] flex flex-col rounded border border-white/15 text-neutral-100 shadow-2xl overflow-hidden"
      style={{ backgroundColor: 'rgba(13, 15, 19, 0.96)' }}
    >
      {/* Top Header Strip */}
      <div className="px-4 py-3 border-b border-white/12 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-[#f4b806] shrink-0" />
            <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-[#f4b806] leading-none truncate">
              Conductor &amp; Boarding Desk
            </h2>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-neutral-300 truncate">
            <span className="font-semibold text-neutral-100 truncate">{nearestStopName}</span>
            <span aria-hidden="true" className="text-neutral-500">
              ·
            </span>
            <span className="font-mono-num text-neutral-400 whitespace-nowrap">
              {withinStopRange ? 'At Stop' : `${distanceToNearestStopM}m away`}
            </span>
            {hiredConductor && (
              <>
                <span aria-hidden="true" className="text-neutral-500">
                  ·
                </span>
                <span className="text-amber-300 truncate">{hiredConductor.nickname}</span>
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close Boarding and Fare Desk"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="w-8 h-8 rounded border border-white/15 text-neutral-300 hover:text-white hover:border-[#f4b806] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Seat Occupancy Pips + Cabin Mood Strip */}
      <div
        className="px-4 py-2.5 border-b border-white/10 space-y-2"
        style={{ backgroundColor: 'rgba(20, 23, 29, 0.96)' }}
      >
        <div className="flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider text-neutral-400">Seats</span>
            <span className="font-mono-num font-bold text-neutral-100">
              {passengers.length}/{capacity}
            </span>
            <span aria-hidden="true" className="text-neutral-600">
              ·
            </span>
            <span className="text-[11px] text-neutral-300">
              {moodSummary.paidCount} ticketed · {moodSummary.unpaidCount} due
            </span>
          </div>
          <div className="flex items-center gap-1" aria-label="Cabin Seat Map">
            {Array.from({ length: seatSocketCount }).map((_, idx) => {
              const seatStart = idx * seatsPerSocket;
              const pax = passengers[seatStart];
              const isPaid = pax?.farePaid;
              const isOccupied = Boolean(pax);
              return (
                <span
                  key={idx}
                  title={
                    isOccupied
                      ? `${pax.name} (${isPaid ? 'Ticket Issued' : 'Fare Due'})`
                      : 'Open Seat'
                  }
                  className={`w-2.5 h-3.5 rounded-[2px] border transition-colors ${
                    isOccupied
                      ? isPaid
                        ? 'bg-emerald-500 border-emerald-300'
                        : 'bg-[#f4b806] border-amber-200'
                      : 'bg-neutral-900 border-neutral-600'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Cabin Mood Bar */}
        <div className="flex items-center gap-2.5 text-xs">
          {moodSummary.score >= 52 ? (
            <Smile className={`w-3.5 h-3.5 shrink-0 ${moodColorClass}`} />
          ) : (
            <Frown className={`w-3.5 h-3.5 shrink-0 ${moodColorClass}`} />
          )}
          <span className="text-[11px] text-neutral-400 whitespace-nowrap">Cabin Mood</span>
          <div className="flex-1 h-1.5 rounded bg-neutral-800 overflow-hidden">
            <div
              className={`h-full transition-transform duration-150 origin-left ${moodBarClass}`}
              style={{ transform: `scaleX(${Math.max(0.04, moodSummary.score / 100)})` }}
            />
          </div>
          <span className={`font-mono-num text-[11px] font-semibold whitespace-nowrap ${moodColorClass}`}>
            {moodSummary.score}% · {moodSummary.label}
          </span>
        </div>
      </div>

      {/* Segmented Interactive Tab Bar */}
      <div className="px-4 pt-2.5 pb-2 border-b border-white/10 flex items-center gap-1.5">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTabChange('boarding');
          }}
          className={`flex-1 py-1.5 px-3 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'boarding'
              ? 'bg-[#f4b806] text-neutral-950'
              : 'bg-neutral-800/80 text-neutral-300 hover:text-white'
          }`}
        >
          Boarding Queue ({readyToBoardCount})
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTabChange('fares');
          }}
          className={`flex-1 py-1.5 px-3 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'fares'
              ? 'bg-[#f4b806] text-neutral-950'
              : 'bg-neutral-800/80 text-neutral-300 hover:text-white'
          }`}
        >
          Fare &amp; Tickets ({moodSummary.unpaidCount} Due)
        </button>
      </div>

      {/* Main Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[150px]">
        {!activeVehicle ? (
          <div className="py-6 text-center text-xs text-neutral-400">
            Purchase a Keke Napep, Korope, Danfo, or Transit Bus in Operations to board passengers.
          </div>
        ) : activeTab === 'boarding' ? (
          <>
            {/* Quick Stop Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                disabled={!canBoardNow || readyToBoardCount === 0}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onBoardAll();
                }}
                className="flex-1 py-2 px-3 rounded bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Board All ({Math.min(freeSeats, readyToBoardCount)})
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onConductorCallout();
                }}
                className="py-2 px-3 rounded border border-[#f4b806]/50 text-[#f4b806] hover:bg-[#f4b806]/10 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" />
                Call Out Route
              </button>
            </div>

            {alightingHereCount > 0 && withinStopRange && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onAlightAtStop();
                }}
                className="w-full py-2 px-3 rounded border border-sky-400/50 bg-sky-950/60 hover:bg-sky-900/70 text-sky-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <DoorOpen className="w-3.5 h-3.5" />
                Alight {alightingHereCount} Passenger{alightingHereCount === 1 ? '' : 's'} for{' '}
                {nearestStopName}
              </button>
            )}

            {!withinStopRange && (
              <div className="text-xs text-amber-300 py-1.5">
                Pull within 26m of {nearestStopName} (currently {distanceToNearestStopM}m) and slow
                down to open doors for boarding.
              </div>
            )}

            {withinStopRange && speedKmh > 18 && (
              <div className="text-xs text-amber-300 py-1.5">
                Slow down below 18 km/h to board waiting commuters safely.
              </div>
            )}

            {freeSeats === 0 && (
              <div className="text-xs text-emerald-300 py-1.5">
                Cabin full ({passengers.length}/{capacity}). Switch to Fare &amp; Tickets to issue
                tickets!
              </div>
            )}

            {/* Waiting Commuters List */}
            {waitingCommuters.length === 0 ? (
              <div className="py-5 text-center space-y-1.5 border border-white/10 rounded px-3">
                <p className="text-xs font-semibold text-neutral-200">
                  No commuters waiting at {nearestStopName}
                </p>
                <p className="text-[11px] text-neutral-400">
                  Use Call Out Route to attract roadside commuters or drive to the next bus stop.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 border-t border-b border-white/10">
                {waitingCommuters.map((commuter) => {
                  const isWalking = commuter.state === 'walking_to_door';
                  const needsChange = commuter.tenderedNaira > commuter.fareNaira;
                  return (
                    <div
                      key={commuter.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-neutral-100 truncate">
                            {commuter.name}
                          </span>
                          <span className="text-[11px] text-neutral-400 truncate">
                            {ARCHETYPE_LABELS[commuter.archetype]}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-300 flex items-center gap-1.5 truncate">
                          <span>To {commuter.destinationName}</span>
                          <span aria-hidden="true" className="text-neutral-600">
                            ·
                          </span>
                          <span className="font-mono-num text-[#f4b806] font-semibold">
                            ₦{commuter.fareNaira.toLocaleString()}
                          </span>
                          <span aria-hidden="true" className="text-neutral-600">
                            ·
                          </span>
                          <span className="font-mono-num text-neutral-400">
                            {needsChange
                              ? `Has ₦${commuter.tenderedNaira.toLocaleString()}`
                              : 'Exact'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={!canBoardNow || isWalking}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onBoardPassenger(commuter.id);
                        }}
                        className="py-1.5 px-3 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:bg-neutral-800 disabled:text-neutral-400 text-neutral-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isWalking ? 'Boarding...' : 'Board'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Fare Collection Summary & Batch Action */}
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-neutral-300 font-mono-num">
                <span className="text-neutral-400">Uncollected:</span>{' '}
                <span className="text-[#f4b806] font-bold">
                  ₦{moodSummary.unpaidTotalNaira.toLocaleString()}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-neutral-600">
                  ·
                </span>
                <span className="text-neutral-400">Issued:</span>{' '}
                <span className="text-emerald-400 font-semibold">{totalTicketsIssued}</span>
              </div>
              {moodSummary.unpaidCount > 0 && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCollectAllFares();
                  }}
                  className="py-1.5 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5" />
                  Collect All ({moodSummary.unpaidCount})
                </button>
              )}
            </div>

            {walkingToDoorCommuters.length > 0 && (
              <div className="py-2 px-3 rounded border border-[#f4b806]/40 text-xs text-amber-200">
                {walkingToDoorCommuters.length} commuter
                {walkingToDoorCommuters.length === 1 ? '' : 's'} stepping through the door now (
                {walkingToDoorCommuters.map((c) => c.name).join(', ')})...
              </div>
            )}

            {passengers.length === 0 && walkingToDoorCommuters.length === 0 ? (
              <div className="py-5 text-center space-y-1.5 border border-white/10 rounded px-3">
                <p className="text-xs font-semibold text-neutral-200">No passengers on board</p>
                <p className="text-[11px] text-neutral-400">
                  Switch to Boarding Queue at a bus stop to pick up Lagos commuters and issue
                  tickets.
                </p>
              </div>
            ) : passengers.length > 0 ? (
              <div className="divide-y divide-white/10 border-t border-b border-white/10">
                {passengers.map((pax) => {
                  const tendered = pax.tenderedNaira ?? pax.fareNaira;
                  const changeDue = Math.max(0, tendered - pax.fareNaira);
                  const atDestination = pax.destinationNodeId === nearestStopId && withinStopRange;

                  return (
                    <div key={pax.id} className="py-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-neutral-100 truncate">
                              {pax.name}
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">
                              ·
                            </span>
                            <span className="text-[11px] text-neutral-400 truncate">
                              To {pax.destinationName}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] font-mono-num text-neutral-300 flex items-center gap-1.5">
                            <span>Fare ₦{pax.fareNaira.toLocaleString()}</span>
                            <span aria-hidden="true" className="text-neutral-600">
                              ·
                            </span>
                            {pax.farePaid ? (
                              <span className="text-emerald-400 font-semibold">
                                Ticket #{pax.ticketNumber || 'ISSUED'}
                              </span>
                            ) : (
                              <span className="text-[#f4b806]">
                                {changeDue > 0
                                  ? `Handed ₦${tendered.toLocaleString()} (Change ₦${changeDue.toLocaleString()})`
                                  : `Exact ₦${pax.fareNaira.toLocaleString()}`}
                              </span>
                            )}
                          </div>
                        </div>

                        {pax.farePaid && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onAlightPassenger(pax.id);
                            }}
                            className={`py-1 px-2.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              atDestination
                                ? 'bg-sky-500 hover:bg-sky-400 text-neutral-950 font-bold'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                            }`}
                          >
                            {atDestination ? 'Drop Off Here' : 'Alight'}
                          </button>
                        )}
                      </div>

                      {!pax.farePaid && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onCollectFare(pax.id, 'issue_exact');
                            }}
                            className="flex-1 py-1.5 px-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            {changeDue > 0
                              ? `Issue Ticket · Give ₦${changeDue.toLocaleString()}`
                              : `Issue Ticket · ₦${pax.fareNaira.toLocaleString()}`}
                          </button>

                          {changeDue > 0 && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onCollectFare(pax.id, 'ask_small_money');
                              }}
                              className="py-1.5 px-2.5 rounded border border-white/15 hover:border-amber-400 text-neutral-200 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Ask Change
                            </button>
                          )}

                          {changeDue >= 100 && (
                            <button
                              type="button"
                              tabIndex={-1}
                              title="Hold back ₦100 from change (triggers cabin protest!)"
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onCollectFare(pax.id, 'short_change');
                              }}
                              className="py-1.5 px-2 rounded border border-red-500/40 text-red-300 hover:bg-red-950/60 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Short ₦100
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Bottom Perforated Ticket Stub Preview + Crowd Reactions Feed */}
      <div
        className="px-4 py-2.5 border-t border-white/12 space-y-2.5"
        style={{ backgroundColor: 'rgba(18, 20, 26, 0.98)' }}
      >
        {/* Tactile Lagos Perforated Paper Ticket Stub */}
        {lastIssuedTicket && (
          <div
            data-testid="issued-ticket-stub"
            className="rounded px-3 py-2 text-neutral-900 border border-amber-800/30"
            style={{ backgroundColor: '#f6efe0' }}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num uppercase tracking-wider text-neutral-600 border-b border-dashed border-neutral-400 pb-1">
              <span className="font-bold text-neutral-900">TRC Lagos Transit Ticket</span>
              <span>#{lastIssuedTicket.ticketNumber}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="font-bold text-neutral-950 truncate">
                {lastIssuedTicket.passengerName} → {lastIssuedTicket.destinationName}
              </span>
              <span className="font-mono-num font-extrabold text-emerald-800 whitespace-nowrap">
                ₦{lastIssuedTicket.fareNaira.toLocaleString()}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono-num text-neutral-600">
              <span>
                Paid ₦{lastIssuedTicket.tenderedNaira.toLocaleString()} · Change ₦
                {lastIssuedTicket.changeGivenNaira.toLocaleString()}
              </span>
              <span>{lastIssuedTicket.issuedAtTime}</span>
            </div>
          </div>
        )}

        {/* Live Passenger Crowd Reactions Ticker */}
        <div className="space-y-1.5" aria-live="polite" data-testid="crowd-reactions-feed">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-neutral-400">
            <span className="flex items-center gap-1.5">
              <MessageSquare className="w-3 h-3 text-[#f4b806]" />
              Cabin &amp; Crowd Reactions
            </span>
            <span className="font-mono-num">
              {crowdReactions.length} {crowdReactions.length === 1 ? 'event' : 'events'}
            </span>
          </div>
          {crowdReactions.length === 0 ? (
            <p className="text-[11px] text-neutral-400">
              Board commuters or shout your route to hear live Lagos passenger reactions.
            </p>
          ) : (
            <div className="space-y-1">
              {crowdReactions.slice(0, 2).map((rx) => {
                const meta = SENTIMENT_META[rx.sentiment];
                return (
                  <div key={rx.id} className="text-[11px] leading-snug text-neutral-200">
                    <span className="font-semibold text-neutral-100">{rx.speakerName}</span>
                    <span aria-hidden="true" className="mx-1 text-neutral-600">
                      ·
                    </span>
                    <span className={`font-semibold ${meta.colorClass}`}>{meta.label}</span>
                    {rx.moodDelta !== 0 && (
                      <span className="ml-1 font-mono-num text-[10px] text-neutral-400">
                        ({rx.moodDelta > 0 ? `+${rx.moodDelta}` : rx.moodDelta} mood)
                      </span>
                    )}
                    <span className="block text-neutral-300">{rx.text}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
