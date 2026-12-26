/**
 * TRC Danfo — Authoritative Transport Economy Service
 *
 * Non-negotiable financial invariants:
 * 1. Every new career begins with equal capital (₦480,000) and NO free vehicle.
 * 2. Strict robbery accounting: robbery can ONLY affect `currentDayCash`.
 *    It NEVER erases `bankedSavings`, `historicalEarnings`, or `careerNetProfit` prior to the day's cash loss.
 * 3. Completely separate from TRC Platform Wallet (TRC Coins). No automatic conversion.
 */

import type {
  EconomyState,
  FuelStationData,
  LedgerEntry,
  OwnedVehicle,
  VehicleClassId,
} from '../../types';
import { CAREER_STARTING_CAPITAL_NAIRA, VEHICLE_SPECS } from '../config/gameData';

let ledgerSeq = 1;
function makeLedgerId(): string {
  ledgerSeq += 1;
  return `ldg_${Date.now().toString(36)}_${ledgerSeq}`;
}

export function createInitialEconomyState(): EconomyState {
  return {
    currentDay: 1,
    seasonNumber: 1,
    seasonDaysTotal: 30,
    currentDayGross: 0,
    currentDayExpenses: 0,
    currentDayCash: 0,
    bankedSavings: CAREER_STARTING_CAPITAL_NAIRA,
    historicalEarnings: 0,
    historicalExpenses: 0,
    careerNetProfit: 0,
    completedTrips: 0,
    completedCargo: 0,
    totalFinesNaira: 0,
    totalLeviesNaira: 0,
    ledger: [
      {
        id: makeLedgerId(),
        day: 1,
        timeLabel: '07:00',
        category: 'bank_deposit',
        description: 'Career starting capital deposited (purchase Keke Napep to begin)',
        amountNaira: CAREER_STARTING_CAPITAL_NAIRA,
        balanceBucket: 'banked_savings',
      },
    ],
  };
}

export function getTotalAvailableFunds(economy: EconomyState): number {
  return economy.bankedSavings + economy.currentDayCash;
}

export function appendLedger(
  economy: EconomyState,
  entry: Omit<LedgerEntry, 'id'>,
): LedgerEntry[] {
  const next: LedgerEntry = { ...entry, id: makeLedgerId() };
  return [next, ...economy.ledger].slice(0, 120);
}

/**
 * Authoritative passenger fare payment.
 * Adds to current-day gross, current-day cash (vulnerable until banked), and historical earnings.
 */
export function recordFareCollection(
  economy: EconomyState,
  amountNaira: number,
  description: string,
  timeLabel: string,
  tripsDelta = 1,
): EconomyState {
  const safeAmount = Math.max(0, Math.round(amountNaira));
  const historicalEarnings = economy.historicalEarnings + safeAmount;
  return {
    ...economy,
    currentDayGross: economy.currentDayGross + safeAmount,
    currentDayCash: economy.currentDayCash + safeAmount,
    historicalEarnings,
    careerNetProfit: historicalEarnings - economy.historicalExpenses,
    completedTrips: economy.completedTrips + tripsDelta,
    ledger: appendLedger(economy, {
      day: economy.currentDay,
      timeLabel,
      category: 'fare',
      description,
      amountNaira: safeAmount,
      balanceBucket: 'current_day_cash',
    }),
  };
}

/**
 * Authoritative cargo contract payout.
 */
export function recordCargoPayout(
  economy: EconomyState,
  amountNaira: number,
  description: string,
  timeLabel: string,
): EconomyState {
  const safeAmount = Math.max(0, Math.round(amountNaira));
  const historicalEarnings = economy.historicalEarnings + safeAmount;
  return {
    ...economy,
    currentDayGross: economy.currentDayGross + safeAmount,
    currentDayCash: economy.currentDayCash + safeAmount,
    historicalEarnings,
    careerNetProfit: historicalEarnings - economy.historicalExpenses,
    completedCargo: economy.completedCargo + 1,
    ledger: appendLedger(economy, {
      day: economy.currentDay,
      timeLabel,
      category: 'cargo',
      description,
      amountNaira: safeAmount,
      balanceBucket: 'current_day_cash',
    }),
  };
}

/**
 * Deducts an operating expense from currentDayCash first, then spills over into bankedSavings if permitted.
 */
export function recordOperatingExpense(
  economy: EconomyState,
  amountNaira: number,
  category: 'fuel' | 'repair' | 'parts' | 'agbero' | 'fine' | 'conductor_wage',
  description: string,
  timeLabel: string,
  allowBankFallback = true,
): { ok: boolean; economy: EconomyState; reason?: string } {
  const cost = Math.max(0, Math.round(amountNaira));
  const available = allowBankFallback
    ? economy.currentDayCash + economy.bankedSavings
    : economy.currentDayCash;

  if (available < cost) {
    return {
      ok: false,
      economy,
      reason: `Insufficient funds (need ₦${cost.toLocaleString()}, have ₦${available.toLocaleString()}).`,
    };
  }

  let nextDayCash = economy.currentDayCash;
  let nextBank = economy.bankedSavings;
  let bucket: 'current_day_cash' | 'banked_savings' = 'current_day_cash';

  if (nextDayCash >= cost) {
    nextDayCash -= cost;
  } else {
    const remainder = cost - nextDayCash;
    nextDayCash = 0;
    nextBank -= remainder;
    bucket = 'banked_savings';
  }

  const historicalExpenses = economy.historicalExpenses + cost;
  return {
    ok: true,
    economy: {
      ...economy,
      currentDayExpenses: economy.currentDayExpenses + cost,
      currentDayCash: nextDayCash,
      bankedSavings: nextBank,
      historicalExpenses,
      careerNetProfit: economy.historicalEarnings - historicalExpenses,
      totalFinesNaira:
        category === 'fine' ? economy.totalFinesNaira + cost : economy.totalFinesNaira,
      totalLeviesNaira:
        category === 'agbero' ? economy.totalLeviesNaira + cost : economy.totalLeviesNaira,
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category,
        description,
        amountNaira: -cost,
        balanceBucket: bucket,
      }),
    },
  };
}

/**
 * STRICT ROBBERY ACCOUNTING RULE:
 * Robbery can ONLY deduct from `currentDayCash`.
 * `bankedSavings` and `historicalEarnings` are strictly protected and NEVER reduced.
 */
export function applyRobberyLoss(
  economy: EconomyState,
  lossFraction: number,
  timeLabel: string,
  description: string,
): { economy: EconomyState; stolenNaira: number } {
  const clampedFraction = Math.max(0, Math.min(1, lossFraction));
  const stolenNaira = Math.round(economy.currentDayCash * clampedFraction);
  const nextDayCash = Math.max(0, economy.currentDayCash - stolenNaira);

  return {
    stolenNaira,
    economy: {
      ...economy,
      // bankedSavings is UNTOUCHED
      // historicalEarnings is UNTOUCHED
      currentDayCash: nextDayCash,
      currentDayExpenses: economy.currentDayExpenses + stolenNaira,
      historicalExpenses: economy.historicalExpenses + stolenNaira,
      careerNetProfit: economy.historicalEarnings - (economy.historicalExpenses + stolenNaira),
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category: 'robbery_loss',
        description: `${description} (Banked savings protected)`,
        amountNaira: -stolenNaira,
        balanceBucket: 'current_day_cash',
      }),
    },
  };
}

/**
 * Deposit current-day cash into protected banked savings.
 */
export function bankCurrentDayCash(
  economy: EconomyState,
  timeLabel: string,
  amount?: number,
): { economy: EconomyState; depositedNaira: number } {
  const toBank =
    amount !== undefined
      ? Math.max(0, Math.min(economy.currentDayCash, Math.round(amount)))
      : economy.currentDayCash;

  if (toBank <= 0) {
    return { economy, depositedNaira: 0 };
  }

  return {
    depositedNaira: toBank,
    economy: {
      ...economy,
      currentDayCash: economy.currentDayCash - toBank,
      bankedSavings: economy.bankedSavings + toBank,
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category: 'bank_deposit',
        description: `Banked daily transport takings`,
        amountNaira: toBank,
        balanceBucket: 'banked_savings',
      }),
    },
  };
}

/**
 * Move protected savings into today's cash so the purse can make change.
 * Once drawn, that amount can be stolen. The rest of the bank stays protected.
 */
export function withdrawChangeFloat(
  economy: EconomyState,
  amountNaira: number,
  timeLabel: string,
): { economy: EconomyState; withdrawnNaira: number } {
  const withdrawn = Math.max(0, Math.min(economy.bankedSavings, Math.round(amountNaira)));
  if (withdrawn <= 0) return { economy, withdrawnNaira: 0 };
  return {
    withdrawnNaira: withdrawn,
    economy: {
      ...economy,
      bankedSavings: economy.bankedSavings - withdrawn,
      currentDayCash: economy.currentDayCash + withdrawn,
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category: 'bank_withdrawal',
        description: 'Drew change float from bank into today’s cash',
        amountNaira: withdrawn,
        balanceBucket: 'current_day_cash',
      }),
    },
  };
}

/**
 * Purchase a commercial vehicle from the dealership using bankedSavings + currentDayCash.
 * Note: Players start with ₦480,000 and must buy their first Keke Napep (₦450,000).
 */
export function purchaseVehicleTransaction(
  economy: EconomyState,
  ownedVehicles: OwnedVehicle[],
  classId: VehicleClassId,
  timeLabel: string,
): {
  ok: boolean;
  economy: EconomyState;
  ownedVehicles: OwnedVehicle[];
  purchasedVehicle?: OwnedVehicle;
  reason?: string;
} {
  const spec = VEHICLE_SPECS[classId];
  const totalFunds = economy.bankedSavings + economy.currentDayCash;
  if (totalFunds < spec.priceNaira) {
    return {
      ok: false,
      economy,
      ownedVehicles,
      reason: `Need ₦${spec.priceNaira.toLocaleString()} to purchase ${spec.name}. Current funds: ₦${totalFunds.toLocaleString()}.`,
    };
  }

  let nextBank = economy.bankedSavings;
  let nextDayCash = economy.currentDayCash;
  if (nextBank >= spec.priceNaira) {
    nextBank -= spec.priceNaira;
  } else {
    const rem = spec.priceNaira - nextBank;
    nextBank = 0;
    nextDayCash -= rem;
  }

  const plateSuffix = Math.floor(100 + Math.random() * 899);
  const letters = ['KJA', 'LSR', 'EKY', 'APP', 'MUS', 'FKJ'];
  const lga = letters[ownedVehicles.length % letters.length];
  const purchasedVehicle: OwnedVehicle = {
    instanceId: `veh_${classId}_${Date.now().toString(36)}`,
    classId,
    plateNumber: `${lga}-${plateSuffix}XY`,
    customName: `${spec.name} #${ownedVehicles.length + 1}`,
    fuelLiters: spec.fuelTankLiters * 0.85,
    condition: 100,
    engineHealth: 100,
    tyreHealth: 100,
    brakeHealth: 100,
    odometerKm: 0,
    purchasedAtDay: economy.currentDay,
    maintenanceHistory: [],
  };

  return {
    ok: true,
    purchasedVehicle,
    ownedVehicles: [...ownedVehicles, purchasedVehicle],
    economy: {
      ...economy,
      bankedSavings: nextBank,
      currentDayCash: nextDayCash,
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category: 'vehicle_purchase',
        description: `Purchased ${spec.name} (${purchasedVehicle.plateNumber})`,
        amountNaira: -spec.priceNaira,
        balanceBucket: 'banked_savings',
      }),
    },
  };
}

/**
 * Sells or trades in an owned commercial vehicle at a Lagos Automobile Shop,
 * crediting the resale proceeds directly into protected bankedSavings.
 */
export function sellVehicleTransaction(
  economy: EconomyState,
  ownedVehicles: OwnedVehicle[],
  vehicleInstanceId: string,
  salePriceNaira: number,
  dealershipName: string,
  timeLabel: string,
): {
  ok: boolean;
  economy: EconomyState;
  ownedVehicles: OwnedVehicle[];
  soldVehicle?: OwnedVehicle;
  reason?: string;
} {
  const target = ownedVehicles.find((v) => v.instanceId === vehicleInstanceId);
  if (!target) {
    return {
      ok: false,
      economy,
      ownedVehicles,
      reason: 'Selected vehicle not found in your fleet.',
    };
  }
  const payout = Math.max(0, Math.round(salePriceNaira));
  const spec = VEHICLE_SPECS[target.classId];
  const remaining = ownedVehicles.filter((v) => v.instanceId !== vehicleInstanceId);

  return {
    ok: true,
    soldVehicle: target,
    ownedVehicles: remaining,
    economy: {
      ...economy,
      bankedSavings: economy.bankedSavings + payout,
      ledger: appendLedger(economy, {
        day: economy.currentDay,
        timeLabel,
        category: 'vehicle_sale',
        description: `Sold ${spec.name} (${target.plateNumber}) at ${dealershipName}`,
        amountNaira: payout,
        balanceBucket: 'banked_savings',
      }),
    },
  };
}

/**
 * Computes effective fuel price per liter accounting for fuel scarcity & NPC black market (up to 3x normal).
 */
export function getEffectiveFuelPricePerLiter(
  station: FuelStationData,
  scarcityActive: boolean,
  isBlackMarket = false,
): number {
  if (isBlackMarket) {
    return Math.round(station.basePricePerLiter * (scarcityActive ? 2.85 : 2.1));
  }
  if (!scarcityActive) return station.basePricePerLiter;
  // During scarcity, normal station pumps rise 35%-55%
  return Math.round(station.basePricePerLiter * 1.42);
}

/** Deterministic scarcity: every third career day the cheap pumps run dry. */
export function fuelScarcityForCareerDay(day: number): boolean {
  return day > 0 && day % 3 === 0;
}

/** Litres a pump can pour: never more than the empty space in the tank. */
export function fuelLitersThatFit(
  requestedLiters: number,
  currentLiters: number,
  tankCapacity: number,
): number {
  const space = Math.round(Math.max(0, tankCapacity - currentLiters) * 10) / 10;
  const asked = Math.round(Math.max(0, requestedLiters) * 10) / 10;
  return Math.min(asked, space);
}

/** Cheap pumps (rank 1–2) sell nothing during scarcity. Black-market stock still sells. */
export function fuelPumpSaleAllowed(params: {
  priceRank: number;
  scarcityActive: boolean;
  blackMarket: boolean;
}): boolean {
  const pumpDry = params.scarcityActive && params.priceRank <= 2;
  return !pumpDry || params.blackMarket;
}

/**
 * Roll over to a new career day: auto-banks remaining cash safely if player ends shift,
 * pays conductor daily wage if hired, and resets daily counters.
 */
export function advanceCareerDay(
  economy: EconomyState,
  conductorDailyWage: number,
  timeLabel: string,
): { economy: EconomyState; wagePaid: boolean; wageShortfall: number } {
  let next = bankCurrentDayCash(economy, timeLabel).economy;
  let wagePaid = conductorDailyWage <= 0;
  let wageShortfall = 0;
  if (conductorDailyWage > 0) {
    const wageRes = recordOperatingExpense(
      next,
      conductorDailyWage,
      'conductor_wage',
      'Conductor daily shift wage',
      timeLabel,
      true,
    );
    if (wageRes.ok) {
      next = wageRes.economy;
      wagePaid = true;
    } else {
      wageShortfall = Math.max(0, Math.round(conductorDailyWage));
    }
  }

  const nextDay = next.currentDay + 1;
  const rolloverSeason = nextDay > next.seasonDaysTotal;
  return {
    economy: {
      ...next,
      currentDay: rolloverSeason ? 1 : nextDay,
      seasonNumber: rolloverSeason ? next.seasonNumber + 1 : next.seasonNumber,
      currentDayGross: 0,
      currentDayExpenses: 0,
      currentDayCash: 0,
    },
    wagePaid,
    wageShortfall,
  };
}

export interface DailyProfitLossSummary {
  day: number;
  grossRevenueNaira: number;
  operatingExpensesNaira: number;
  netOperatingProfitNaira: number;
  marginPercent: number;
  profitable: boolean;
  cashOnHandAtRiskNaira: number;
  protectedBankSavingsNaira: number;
  completedTrips: number;
}

/** Computes transparent daily operating P&L separate from TRC Platform Wallet. */
export function computeDailyProfitLoss(economy: EconomyState): DailyProfitLossSummary {
  const gross = economy.currentDayGross;
  const expenses = economy.currentDayExpenses;
  const net = gross - expenses;
  const marginPercent = gross > 0 ? Math.round((net / gross) * 100) : 0;
  return {
    day: economy.currentDay,
    grossRevenueNaira: gross,
    operatingExpensesNaira: expenses,
    netOperatingProfitNaira: net,
    marginPercent,
    profitable: net >= 0,
    cashOnHandAtRiskNaira: economy.currentDayCash,
    protectedBankSavingsNaira: economy.bankedSavings,
    completedTrips: economy.completedTrips,
  };
}
