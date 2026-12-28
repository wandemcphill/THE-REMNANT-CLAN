/**
 * TRC Danfo — Fuel Gauge, Engine Wear Meter & Roadside Mechanic Servicing Service
 *
 * Pure, zero-DOM simulation module providing:
 * - Analog Fuel Gauge telemetry (liters, %, estimated km range, burn penalty, reserve alerts)
 * - Engine Wear Meter telemetry (0..100% wear, °C operating temp, sub-component wear, sputter risk)
 * - 5-station Lagos Mechanic Workshop bay quotes & immutable maintenanceHistory recording
 * - Mobile roadside dispatch (patch, jerrycan fuel delivery, tow-to-bay)
 */

import type {
  DistrictId,
  MaintenanceRecord,
  MechanicWorkshopData,
  OwnedVehicle,
  VehicleClassId,
  VehicleUpgradeId,
} from '../../types';
import { VEHICLE_SPECS } from '../config/gameData';
import { getEffectiveFuelTankLiters, getVehicleUpgradeModifiers } from './autoPartsService';

export const MECHANIC_BAY_INTERACT_RADIUS_M = 17;

export type FuelGaugeStatus = 'full' | 'normal' | 'low' | 'reserve' | 'empty';
export type EngineWearStatus = 'optimal' | 'fair' | 'worn' | 'critical' | 'stalled';

export interface FuelGaugeMetrics {
  fuelRatio: number;
  fuelPercent: number;
  litersRemaining: number;
  tankCapacityLiters: number;
  estimatedRangeKm: number;
  burnPenaltyMultiplier: number;
  status: FuelGaugeStatus;
  statusLabel: string;
  warningText: string | null;
}

export interface EngineWearMetrics {
  engineWearPercent: number;
  engineHealth: number;
  tyreWearPercent: number;
  brakeWearPercent: number;
  overallWearPercent: number;
  engineTempC: number;
  powerEfficiencyPercent: number;
  sputterRisk: boolean;
  status: EngineWearStatus;
  statusLabel: string;
  warningText: string | null;
}

export type MechanicServiceKind =
  | 'oil_tune'
  | 'engine_overhaul'
  | 'tyre_service'
  | 'brake_service'
  | 'full_service';

export interface MechanicServiceQuote {
  id: MechanicServiceKind;
  title: string;
  subtitle: string;
  costNaira: number;
  durationMs: number;
  targetHealthAfter: number;
  isSpecialtyDiscount: boolean;
  disabled: boolean;
  disabledReason?: string;
}

export interface RoadsideAssistQuote {
  nearestWorkshop: MechanicWorkshopData;
  distanceM: number;
  emergencyPatchCostNaira: number;
  emergencyPatchRestoresTo: number;
  canEmergencyPatch: boolean;
  jerrycanLiters: number;
  jerrycanCostNaira: number;
  canDeliverFuel: boolean;
  towToBayCostNaira: number;
  alreadyAtBay: boolean;
}

export interface WorkshopDistanceEntry {
  workshop: MechanicWorkshopData;
  distanceM: number;
  withinBayRange: boolean;
  nearestRoadNodeId: string;
}

const DISTRICT_TO_ROAD_NODE: Record<DistrictId, string> = {
  ojota: 'ojota_park',
  maryland: 'maryland_jct',
  anthony: 'anthony_jct',
  ikorodu_rd: 'ikorodu_central',
  yaba: 'yaba_sabo',
  oyingbo: 'oyingbo_hub',
  third_mainland: 'tmb_north_approach',
  carter_bridge: 'oyingbo_hub',
  marina_island: 'marina_cms',
  victoria_island: 'vi_adeola',
  oshodi_interchange: 'ojota_park',
  ikeja: 'ojota_park',
  agege_motor_road: 'maryland_jct',
  apapa_oshodi: 'oyingbo_hub',
  oshodi_surrounds: 'ojota_park',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundTo50(naira: number): number {
  return Math.max(500, Math.round(naira / 50) * 50);
}

/** Litres a roadside jerrycan can actually pour in, and the price for that amount. */
export function roadsideJerrycanSale(vehicle: OwnedVehicle): { liters: number; costNaira: number } {
  const maxTank = getEffectiveFuelTankLiters(vehicle.classId, vehicle.installedUpgrades);
  const missing = Math.max(0, maxTank - vehicle.fuelLiters);
  const liters = missing >= 1 ? Math.min(5, Math.round(missing * 10) / 10) : 0;
  const costNaira = liters > 0 ? roundTo50(1_200 + liters * 1_050) : 0;
  return { liters, costNaira };
}

export function computeFuelGaugeMetrics(
  fuelLiters: number,
  vehicleClass: VehicleClassId,
  engineWearPercent: number,
  installedUpgrades?: VehicleUpgradeId[],
): FuelGaugeMetrics {
  const spec = VEHICLE_SPECS[vehicleClass];
  const mods = getVehicleUpgradeModifiers(installedUpgrades);
  const tankCapacityLiters = getEffectiveFuelTankLiters(vehicleClass, installedUpgrades);
  const litersRemaining = clamp(Number(fuelLiters.toFixed(2)), 0, tankCapacityLiters);
  const fuelRatio = tankCapacityLiters > 0 ? clamp(litersRemaining / tankCapacityLiters, 0, 1) : 0;
  const fuelPercent = Math.round(fuelRatio * 100);

  const clampedWear = clamp(engineWearPercent, 0, 100);
  const burnPenaltyMultiplier = Number(
    ((1 + (clampedWear / 100) * 0.28) * mods.fuelBurnMultiplier).toFixed(3),
  );
  const effectiveBurnPerKm = Math.max(0.02, spec.fuelBurnPerKm * burnPenaltyMultiplier);
  const estimatedRangeKm = Math.max(0, Math.round(litersRemaining / effectiveBurnPerKm));

  let status: FuelGaugeStatus = 'normal';
  let statusLabel = 'Good';
  let warningText: string | null = null;

  if (litersRemaining <= 0.05) {
    status = 'empty';
    statusLabel = 'Empty';
    warningText = 'Fuel Tank Empty — Call Roadside Jerrycan Delivery [M]';
  } else if (fuelRatio < 0.16) {
    status = 'reserve';
    statusLabel = 'Reserve';
    warningText = 'Low Fuel Reserve — Visit Filling Station or Call Roadside Assist [M]';
  } else if (fuelRatio < 0.3) {
    status = 'low';
    statusLabel = 'Low';
  } else if (fuelRatio >= 0.85) {
    status = 'full';
    statusLabel = 'Full';
  }

  return {
    fuelRatio,
    fuelPercent,
    litersRemaining,
    tankCapacityLiters,
    estimatedRangeKm,
    burnPenaltyMultiplier,
    status,
    statusLabel,
    warningText,
  };
}

export function computeEngineWearMetrics(
  vehicle: Pick<
    OwnedVehicle,
    'engineHealth' | 'tyreHealth' | 'brakeHealth' | 'condition' | 'installedUpgrades'
  >,
  rpmRatio: number,
  speedKmh: number,
): EngineWearMetrics {
  const mods = getVehicleUpgradeModifiers(vehicle.installedUpgrades);
  const engineHealth = clamp(Math.round(vehicle.engineHealth), 0, 100);
  const engineWearPercent = 100 - engineHealth;
  const tyreWearPercent = 100 - clamp(Math.round(vehicle.tyreHealth), 0, 100);
  const brakeWearPercent = 100 - clamp(Math.round(vehicle.brakeHealth), 0, 100);
  const overallWearPercent = Math.round(
    (engineWearPercent * 0.5 + tyreWearPercent * 0.25 + brakeWearPercent * 0.25),
  );

  const loadHeat = clamp(rpmRatio, 0, 1) * 14 + clamp(speedKmh / 100, 0, 1) * 6;
  const wearHeat = (engineWearPercent / 100) * 28;
  const engineTempC = Math.round(clamp(82 + loadHeat + wearHeat - mods.tempReductionC, 74, 128));
  const powerEfficiencyPercent = Math.round(55 + (engineHealth / 100) * 45);
  const sputterRisk = engineHealth < 34 || engineTempC >= 112;

  let status: EngineWearStatus = 'optimal';
  let statusLabel = 'Healthy';
  let warningText: string | null = null;

  if (engineHealth <= 5) {
    status = 'stalled';
    statusLabel = 'Stalled';
    warningText = 'Engine stalled — it will not move until a mechanic repairs it [M]';
  } else if (engineWearPercent >= 68 || engineTempC >= 114) {
    status = 'critical';
    statusLabel = 'Overheating';
    warningText = 'Critical Engine Wear — Pull Into Nearest Mechanic Bay [M]';
  } else if (engineWearPercent >= 42) {
    status = 'worn';
    statusLabel = 'Service Due';
    warningText = 'Engine Wear Rising — Schedule Mechanic Bay Service [M]';
  } else if (engineWearPercent >= 18) {
    status = 'fair';
    statusLabel = 'Fair';
  }

  return {
    engineWearPercent,
    engineHealth,
    tyreWearPercent,
    brakeWearPercent,
    overallWearPercent,
    engineTempC,
    powerEfficiencyPercent,
    sputterRisk,
    status,
    statusLabel,
    warningText,
  };
}

export function computeMechanicServiceQuotes(
  vehicle: OwnedVehicle,
  workshop: MechanicWorkshopData,
): MechanicServiceQuote[] {
  const engMissing = Math.max(0, 100 - vehicle.engineHealth);
  const tyreMissing = Math.max(0, 100 - vehicle.tyreHealth);
  const brakeMissing = Math.max(0, 100 - vehicle.brakeHealth);
  const specLower = workshop.specialty.toLowerCase();

  const engineSpecialty =
    specLower.includes('engine') || specLower.includes('diagnostic') || specLower.includes('plug');
  const tyreSpecialty = specLower.includes('tyre') || specLower.includes('suspension');
  const brakeSpecialty = specLower.includes('brake') || specLower.includes('radiator');

  const oilTarget = Math.min(100, Math.round(vehicle.engineHealth + 25));
  const oilRaw =
    (1_450 + Math.min(25, engMissing) * 140) * workshop.priceMultiplier * (engineSpecialty ? 0.88 : 1);
  const oilCost = roundTo50(oilRaw);

  const engCap = Math.min(100, Math.round(94 + workshop.qualityRating * 6));
  const engRaw =
    (2_200 + engMissing * 390) * workshop.priceMultiplier * (engineSpecialty ? 0.88 : 1);
  const engCost = roundTo50(engRaw);

  const tyreRaw =
    (1_500 + tyreMissing * 265) * workshop.priceMultiplier * (tyreSpecialty ? 0.88 : 1);
  const tyreCost = roundTo50(tyreRaw);

  const brakeRaw =
    (1_400 + brakeMissing * 255) * workshop.priceMultiplier * (brakeSpecialty ? 0.88 : 1);
  const brakeCost = roundTo50(brakeRaw);

  const fullBundleRaw = (engCost + tyreCost + brakeCost) * 0.86;
  const fullCost = roundTo50(Math.max(2_800, fullBundleRaw));

  return [
    {
      id: 'oil_tune',
      title: 'Oil Change & Spark Plugs',
      subtitle: 'Fresh SAE-40 oil, plug cleaning & carb/injector quick tune (+25% engine life)',
      costNaira: oilCost,
      durationMs: 550,
      targetHealthAfter: oilTarget,
      isSpecialtyDiscount: engineSpecialty,
      disabled: vehicle.engineHealth >= 98,
      disabledReason: vehicle.engineHealth >= 98 ? 'Engine freshly tuned' : undefined,
    },
    {
      id: 'engine_overhaul',
      title: 'Engine Wear Overhaul & Radiator Flush',
      subtitle: `Valve clearance, cooling flush & full belt tension (restores to ${engCap}%)`,
      costNaira: engCost,
      durationMs: 750,
      targetHealthAfter: engCap,
      isSpecialtyDiscount: engineSpecialty,
      disabled: vehicle.engineHealth >= engCap,
      disabledReason: vehicle.engineHealth >= engCap ? 'No overhaul required' : undefined,
    },
    {
      id: 'tyre_service',
      title: 'Vulcanizer Tyres & Alignment',
      subtitle: 'Fresh commercial treads, balancing & Lagos pothole tracking reset (100%)',
      costNaira: tyreCost,
      durationMs: 600,
      targetHealthAfter: 100,
      isSpecialtyDiscount: tyreSpecialty,
      disabled: vehicle.tyreHealth >= 98,
      disabledReason: vehicle.tyreHealth >= 98 ? 'Tyres in top shape' : undefined,
    },
    {
      id: 'brake_service',
      title: 'Brake Pads & Hydraulic Bleed',
      subtitle: 'Heavy-duty commercial pads, drum skim & brake fluid top-up (100%)',
      costNaira: brakeCost,
      durationMs: 600,
      targetHealthAfter: 100,
      isSpecialtyDiscount: brakeSpecialty,
      disabled: vehicle.brakeHealth >= 98,
      disabledReason: vehicle.brakeHealth >= 98 ? 'Brakes responsive' : undefined,
    },
    {
      id: 'full_service',
      title: 'Full Commercial Bay Overhaul',
      subtitle: 'Complete engine, radiator, tyres & brake service with 14% workshop bundle savings',
      costNaira: fullCost,
      durationMs: 850,
      targetHealthAfter: 100,
      isSpecialtyDiscount: true,
      disabled: vehicle.engineHealth >= 98 && vehicle.tyreHealth >= 98 && vehicle.brakeHealth >= 98,
      disabledReason:
        vehicle.engineHealth >= 98 && vehicle.tyreHealth >= 98 && vehicle.brakeHealth >= 98
          ? 'Vehicle fully serviced'
          : undefined,
    },
  ];
}

export function applyMechanicServiceToVehicle(params: {
  vehicle: OwnedVehicle;
  serviceKind: MechanicServiceKind;
  workshop: MechanicWorkshopData;
  currentDay: number;
  costNaira: number;
}): {
  updatedVehicle: OwnedVehicle;
  record: MaintenanceRecord;
  conditionRestored: number;
} {
  const { vehicle, serviceKind, workshop, currentDay, costNaira } = params;
  const engCap = Math.min(100, Math.round(94 + workshop.qualityRating * 6));

  let nextEngine = vehicle.engineHealth;
  let nextTyre = vehicle.tyreHealth;
  let nextBrake = vehicle.brakeHealth;
  let workDone = 'Commercial Service';

  if (serviceKind === 'oil_tune') {
    nextEngine = Math.min(100, Math.round(vehicle.engineHealth + 25));
    workDone = 'Oil Change & Spark Plugs Tune-Up';
  } else if (serviceKind === 'engine_overhaul') {
    nextEngine = Math.max(vehicle.engineHealth, engCap);
    workDone = 'Engine Wear Overhaul & Radiator Flush';
  } else if (serviceKind === 'tyre_service') {
    nextTyre = 100;
    workDone = 'Vulcanizer Tyres & Wheel Alignment';
  } else if (serviceKind === 'brake_service') {
    nextBrake = 100;
    workDone = 'Brake Pads & Hydraulic Fluid Bleed';
  } else {
    nextEngine = 100;
    nextTyre = 100;
    nextBrake = 100;
    workDone = 'Full Commercial Bay Overhaul';
  }

  const nextCondition = Math.round((nextEngine + nextTyre + nextBrake) / 3);
  const conditionRestored = Math.max(0, nextCondition - Math.round(vehicle.condition));

  const record: MaintenanceRecord = {
    id: `mnt_${currentDay}_${Date.now().toString(36)}_${serviceKind}`,
    day: currentDay,
    workshopName: workshop.name,
    workDone,
    costNaira,
    conditionRestored,
  };

  return {
    updatedVehicle: {
      ...vehicle,
      engineHealth: nextEngine,
      tyreHealth: nextTyre,
      brakeHealth: nextBrake,
      condition: nextCondition,
      maintenanceHistory: [record, ...vehicle.maintenanceHistory].slice(0, 30),
    },
    record,
    conditionRestored,
  };
}

export function computeRoadsideAssistQuote(
  vehicle: OwnedVehicle,
  nearestWorkshop: MechanicWorkshopData,
  distanceToNearestWorkshopM: number,
): RoadsideAssistQuote {
  const distM = Math.max(0, Math.round(distanceToNearestWorkshopM));
  const alreadyAtBay = distM <= MECHANIC_BAY_INTERACT_RADIUS_M;

  const calloutDistanceFee = Math.min(3_500, Math.round(distM * 7));
  const emergencyPatchCostNaira = roundTo50(2_400 + calloutDistanceFee * 0.65);
  const emergencyPatchRestoresTo = Math.min(
    78,
    Math.max(Math.round(vehicle.engineHealth), Math.round(vehicle.engineHealth + 32)),
  );
  const canEmergencyPatch = vehicle.engineHealth < 74;

  const { liters: jerrycanLiters, costNaira: jerrycanCostNaira } = roadsideJerrycanSale(vehicle);
  const canDeliverFuel = jerrycanLiters > 0;

  const towToBayCostNaira = alreadyAtBay ? 0 : roundTo50(2_800 + calloutDistanceFee);

  return {
    nearestWorkshop,
    distanceM: distM,
    emergencyPatchCostNaira,
    emergencyPatchRestoresTo,
    canEmergencyPatch,
    jerrycanLiters,
    jerrycanCostNaira,
    canDeliverFuel,
    towToBayCostNaira,
    alreadyAtBay,
  };
}

export function applyRoadsideAssistToVehicle(params: {
  vehicle: OwnedVehicle;
  mode: 'emergency_patch' | 'jerrycan_fuel';
  nearestWorkshop: MechanicWorkshopData;
  currentDay: number;
  costNaira: number;
  litersDelivered?: number;
}): {
  updatedVehicle: OwnedVehicle;
  record: MaintenanceRecord;
} {
  const { vehicle, mode, nearestWorkshop, currentDay, costNaira, litersDelivered = 5 } = params;
  const maxTank = getEffectiveFuelTankLiters(vehicle.classId, vehicle.installedUpgrades);

  if (mode === 'jerrycan_fuel') {
    const added = Math.min(litersDelivered, Math.max(0, maxTank - vehicle.fuelLiters));
    const nextFuel = Math.min(maxTank, Number((vehicle.fuelLiters + added).toFixed(2)));
    const record: MaintenanceRecord = {
      id: `rsa_${currentDay}_${Date.now().toString(36)}_fuel`,
      day: currentDay,
      workshopName: `${nearestWorkshop.name} (Roadside)`,
      workDone: `Emergency ${added.toFixed(1)}L Jerrycan Fuel Delivery`,
      costNaira,
      conditionRestored: 0,
    };
    return {
      updatedVehicle: {
        ...vehicle,
        fuelLiters: nextFuel,
        maintenanceHistory: [record, ...vehicle.maintenanceHistory].slice(0, 30),
      },
      record,
    };
  }

  const nextEngine = Math.min(78, Math.max(vehicle.engineHealth, Math.round(vehicle.engineHealth + 32)));
  const nextTyre = Math.min(80, Math.max(vehicle.tyreHealth, Math.round(vehicle.tyreHealth + 12)));
  const nextCondition = Math.round((nextEngine + nextTyre + vehicle.brakeHealth) / 3);
  const conditionRestored = Math.max(0, nextCondition - Math.round(vehicle.condition));

  const record: MaintenanceRecord = {
    id: `rsa_${currentDay}_${Date.now().toString(36)}_patch`,
    day: currentDay,
    workshopName: `${nearestWorkshop.name} (Mobile Mechanic)`,
    workDone: 'Roadside Emergency Engine Patch & Cooling Top-Up',
    costNaira,
    conditionRestored,
  };

  return {
    updatedVehicle: {
      ...vehicle,
      engineHealth: nextEngine,
      tyreHealth: nextTyre,
      condition: nextCondition,
      maintenanceHistory: [record, ...vehicle.maintenanceHistory].slice(0, 30),
    },
    record,
  };
}

export function getWorkshopNearestRoadNodeId(workshop: MechanicWorkshopData): string {
  return DISTRICT_TO_ROAD_NODE[workshop.district] || 'ojota_park';
}

export function sortWorkshopsByDistance(
  playerX: number,
  playerZ: number,
  workshops: MechanicWorkshopData[],
): WorkshopDistanceEntry[] {
  return workshops
    .map((workshop) => {
      const distanceM = Math.round(Math.hypot(playerX - workshop.x, playerZ - workshop.z));
      return {
        workshop,
        distanceM,
        withinBayRange: distanceM <= MECHANIC_BAY_INTERACT_RADIUS_M,
        nearestRoadNodeId: getWorkshopNearestRoadNodeId(workshop),
      };
    })
    .sort((a, b) => a.distanceM - b.distanceM);
}

export function findNearestMechanicWorkshop(
  playerX: number,
  playerZ: number,
  workshops: MechanicWorkshopData[],
): WorkshopDistanceEntry {
  const sorted = sortWorkshopsByDistance(playerX, playerZ, workshops);
  return sorted[0];
}
