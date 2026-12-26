import { describe, expect, it } from 'vitest';
import {
  buildMultiDestinationItinerary,
  evaluatePartialGroupPickup,
} from '../game/boarding/fareCollectionService';
import { getConductorDialogue } from '../game/boarding/conductorDialogue';
import { computeDailyProfitLoss } from '../game/economy/economyService';
import type { ActivePassenger, EconomyState } from '../types';

function makePax(id: string, destId: string, destName: string, fare: number, paid: boolean): ActivePassenger {
  return {
    id,
    name: `Pax ${id}`,
    archetype: 'commuter',
    originNodeId: 'ojota_park',
    destinationNodeId: destId,
    destinationName: destName,
    fareNaira: fare,
    farePaid: paid,
    seatIndex: 0,
    state: 'seated',
    patience: 90,
    skinTone: '#523120',
    shirtColor: '#1d4ed8',
    trouserColor: '#1f2937',
    gender: 'male',
  };
}

describe('Phase 5 — Partial Group Acceptance, Multi-Stop Itinerary, Conductor Dialogue & P&L', () => {
  it('allows accepting ANY partial count between 1 and min(groupSize, freeSeats) while keeping charter bonus only for full group', () => {
    const partial = evaluatePartialGroupPickup({
      requestedSeats: 2,
      groupSize: 5,
      freeSeats: 3,
      offeredTotalFareNaira: 5000,
      standardFareNaira: 4000,
    });
    expect(partial.ok).toBe(true);
    expect(partial.acceptedCount).toBe(2);
    expect(partial.isFullCharter).toBe(false);
    expect(partial.totalFareNaira).toBe(1600); // pro-rated standard fare, bonus reserved for full charter

    const full = evaluatePartialGroupPickup({
      requestedSeats: 5,
      groupSize: 5,
      freeSeats: 5,
      offeredTotalFareNaira: 5000,
      standardFareNaira: 4000,
    });
    expect(full.ok).toBe(true);
    expect(full.isFullCharter).toBe(true);
    expect(full.totalFareNaira).toBe(5000);

    const overflow = evaluatePartialGroupPickup({
      requestedSeats: 4,
      groupSize: 5,
      freeSeats: 2,
      offeredTotalFareNaira: 5000,
      standardFareNaira: 4000,
    });
    expect(overflow.ok).toBe(false);
  });

  it('groups onboard passengers into a multi-destination itinerary with unpaid/paid totals', () => {
    const itinerary = buildMultiDestinationItinerary([
      makePax('1', 'yaba_sabo', 'Yaba / Sabo', 700, true),
      makePax('2', 'yaba_sabo', 'Yaba / Sabo', 700, false),
      makePax('3', 'oyingbo_hub', 'Oyingbo', 900, true),
    ]);
    expect(itinerary).toHaveLength(2);
    const yaba = itinerary.find((g) => g.destinationNodeId === 'yaba_sabo')!;
    expect(yaba.passengerCount).toBe(2);
    expect(yaba.totalFareNaira).toBe(1400);
    expect(yaba.unpaidCount).toBe(1);
  });

  it('computes honest daily operating profit & loss breakdown and contextual conductor advice', () => {
    const econ: EconomyState = {
      currentDay: 2,
      seasonNumber: 1,
      seasonDaysTotal: 30,
      currentDayGross: 18500,
      currentDayExpenses: 6200,
      currentDayCash: 12300,
      bankedSavings: 480000,
      historicalEarnings: 35000,
      historicalExpenses: 12000,
      careerNetProfit: 23000,
      completedTrips: 14,
      completedCargo: 1,
      totalFinesNaira: 0,
      totalLeviesNaira: 2000,
      ledger: [],
    };
    const pnl = computeDailyProfitLoss(econ);
    expect(pnl.netOperatingProfitNaira).toBe(12300);
    expect(pnl.marginPercent).toBeGreaterThan(60);
    expect(pnl.profitable).toBe(true);

    const line = getConductorDialogue({
      conductor: null,
      event: 'unusual_offer_behaviour',
      destinationName: 'Oyingbo',
    });
    expect(line.urgency).toBe('warn');
    expect(line.line.length).toBeGreaterThan(20);
  });
});
