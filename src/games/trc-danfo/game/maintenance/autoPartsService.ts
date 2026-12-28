/**
 * TRC Danfo — Automobile Spare Parts, Upgrades & Dealership Trade-In Service
 *
 * Pure, deterministic commercial transport service (zero DOM/Three.js dependencies):
 * - 5 carryable boot spare parts usable anytime on the road (Oil, Spark Plugs, Spare Tyre, Brake Pads, 10L Jerrycan)
 * - 5 permanent commercial vehicle upgrades affecting tank size, fuel burn, cooling, braking & wear
 * - Dealership trade-in valuation factoring condition %, upgrades, and dealer rate
 */

import type {
  AutoDealershipData,
  AutoPartsShopData,
  DistrictId,
  MaintenanceRecord,
  OwnedVehicle,
  SparePartItemId,
  SparePartsInventory,
  VehicleClassId,
  VehicleUpgradeId,
} from '../../types';
import { VEHICLE_SPECS } from '../config/gameData';

export interface SparePartCatalogItem {
  id: SparePartItemId;
  name: string;
  basePriceNaira: number;
  effectSummary: string;
  description: string;
}

export interface VehicleUpgradeCatalogItem {
  id: VehicleUpgradeId;
  name: string;
  basePriceNaira: number;
  effectSummary: string;
  description: string;
}

export interface VehicleUpgradeModifiers {
  fuelTankMultiplier: number;
  fuelBurnMultiplier: number;
  engineWearMultiplier: number;
  tyreWearMultiplier: number;
  brakeWearMultiplier: number;
  brakingPowerMultiplier: number;
  tempReductionC: number;
}

export const SPARE_PARTS_CATALOG: readonly SparePartCatalogItem[] = [
  {
    id: 'engine_oil_4l',
    name: 'SAE-40 Commercial Engine Oil (4L)',
    basePriceNaira: 4_500,
    effectSummary: '+20% Engine Health',
    description: 'High-heat Lagos stop-and-go engine lubricant for immediate roadside top-up.',
  },
  {
    id: 'spark_plug_kit',
    name: 'Iridium Spark Plugs & Air Filter',
    basePriceNaira: 6_200,
    effectSummary: '+26% Engine Health',
    description: 'Clears misfiring and restores commercial pulling power on steep bridge climbs.',
  },
  {
    id: 'spare_tyre_kit',
    name: 'Reinforced Spare Tyre & Jack Kit',
    basePriceNaira: 9_800,
    effectSummary: '+45% Tyre Health',
    description: 'Heavy-ply Lagos pothole tyre swap carried in the boot for roadside emergencies.',
  },
  {
    id: 'brake_pad_set',
    name: 'Heavy-Duty Commercial Brake Pads',
    basePriceNaira: 8_400,
    effectSummary: '+45% Brake Health',
    description: 'Fresh friction linings for sudden Ikorodu Road and Carter Bridge stops.',
  },
  {
    id: 'fuel_jerrycan_10l',
    name: 'Sealed 10L Emergency Fuel Jerrycan',
    basePriceNaira: 11_500,
    effectSummary: '+10L Fuel Anywhere',
    description: 'Emergency reserve petrol carried safely in the boot to beat fuel scarcity.',
  },
];

export const VEHICLE_UPGRADES_CATALOG: readonly VehicleUpgradeCatalogItem[] = [
  {
    id: 'heavy_radiator',
    name: 'Tropical Aluminum Radiator & Fan',
    basePriceNaira: 28_000,
    effectSummary: '-25% Engine Wear · -10°C Temp',
    description: 'Prevents overheating in bumper-to-bumper Third Mainland & Ojota traffic.',
  },
  {
    id: 'eco_injector',
    name: 'Eco Fuel Injector & Carb Calibration',
    basePriceNaira: 35_000,
    effectSummary: '-20% Fuel Consumption',
    description: 'Precision fuel metering cuts petrol burn per kilometer on every shift.',
  },
  {
    id: 'reinforced_suspension',
    name: 'Reinforced Lagos Pothole Suspension',
    basePriceNaira: 32_000,
    effectSummary: '-35% Tyre Wear',
    description: 'Heavy-duty leaf springs and shocks protect tyres on rough Mainland roads.',
  },
  {
    id: 'air_assist_brakes',
    name: 'Air-Assist Commercial Brake Booster',
    basePriceNaira: 30_000,
    effectSummary: '+18% Braking · -30% Brake Wear',
    description: 'Shorter stopping distances under full passenger load and wet Lagos rain.',
  },
  {
    id: 'aux_fuel_tank',
    name: 'Auxiliary Long-Range Fuel Tank',
    basePriceNaira: 42_000,
    effectSummary: '+35% Fuel Tank Capacity',
    description: 'Under-chassis reserve tank ideal for all-day Mainland-to-Island commercial shifts.',
  },
];

export function createInitialSparePartsInventory(): SparePartsInventory {
  return {
    engine_oil_4l: 1,
    spark_plug_kit: 0,
    spare_tyre_kit: 0,
    brake_pad_set: 0,
    fuel_jerrycan_10l: 0,
  };
}

export function getVehicleUpgradeModifiers(upgrades?: VehicleUpgradeId[]): VehicleUpgradeModifiers {
  const set = new Set(upgrades || []);
  return {
    fuelTankMultiplier: set.has('aux_fuel_tank') ? 1.35 : 1.0,
    fuelBurnMultiplier: set.has('eco_injector') ? 0.8 : 1.0,
    engineWearMultiplier: set.has('heavy_radiator') ? 0.75 : 1.0,
    tyreWearMultiplier: set.has('reinforced_suspension') ? 0.65 : 1.0,
    brakeWearMultiplier: set.has('air_assist_brakes') ? 0.7 : 1.0,
    brakingPowerMultiplier: set.has('air_assist_brakes') ? 1.18 : 1.0,
    tempReductionC: set.has('heavy_radiator') ? 10 : 0,
  };
}

export function getEffectiveFuelTankLiters(
  vehicleClass: VehicleClassId,
  upgrades?: VehicleUpgradeId[],
): number {
  const base = VEHICLE_SPECS[vehicleClass].fuelTankLiters;
  const mods = getVehicleUpgradeModifiers(upgrades);
  return Math.round(base * mods.fuelTankMultiplier * 10) / 10;
}

export function getShopItemPrice(basePriceNaira: number, shopMultiplier: number): number {
  return Math.max(500, Math.round((basePriceNaira * shopMultiplier) / 100) * 100);
}

export function useSparePartOnVehicle(params: {
  vehicle: OwnedVehicle;
  inventory: SparePartsInventory;
  partId: SparePartItemId;
  currentDay: number;
}): {
  ok: boolean;
  reason?: string;
  updatedVehicle: OwnedVehicle;
  updatedInventory: SparePartsInventory;
  record?: MaintenanceRecord;
  summary?: string;
} {
  const { vehicle, inventory, partId, currentDay } = params;
  const qty = inventory[partId] || 0;
  if (qty <= 0) {
    return {
      ok: false,
      reason: 'Out of stock in your boot inventory. Visit an Auto Parts Shop to restock.',
      updatedVehicle: vehicle,
      updatedInventory: inventory,
    };
  }

  const maxTank = getEffectiveFuelTankLiters(vehicle.classId, vehicle.installedUpgrades);
  let nextEngine = vehicle.engineHealth;
  let nextTyre = vehicle.tyreHealth;
  let nextBrake = vehicle.brakeHealth;
  let nextFuel = vehicle.fuelLiters;
  let workDone = '';
  let summary = '';

  if (partId === 'engine_oil_4l') {
    if (vehicle.engineHealth >= 98) {
      return {
        ok: false,
        reason: 'Engine oil & health are already optimal.',
        updatedVehicle: vehicle,
        updatedInventory: inventory,
      };
    }
    nextEngine = Math.min(100, Math.round(vehicle.engineHealth + 20));
    workDone = 'DIY Boot Service — SAE-40 Engine Oil Top-Up';
    summary = `Engine health restored to ${nextEngine}%`;
  } else if (partId === 'spark_plug_kit') {
    if (vehicle.engineHealth >= 98) {
      return {
        ok: false,
        reason: 'Spark plugs & engine are already optimal.',
        updatedVehicle: vehicle,
        updatedInventory: inventory,
      };
    }
    nextEngine = Math.min(100, Math.round(vehicle.engineHealth + 26));
    workDone = 'DIY Boot Service — Spark Plugs & Filter Swap';
    summary = `Engine health restored to ${nextEngine}%`;
  } else if (partId === 'spare_tyre_kit') {
    if (vehicle.tyreHealth >= 98) {
      return {
        ok: false,
        reason: 'Tyres are already in top condition.',
        updatedVehicle: vehicle,
        updatedInventory: inventory,
      };
    }
    nextTyre = Math.min(100, Math.round(vehicle.tyreHealth + 45));
    workDone = 'DIY Roadside — Spare Tyre Installed';
    summary = `Tyre health restored to ${nextTyre}%`;
  } else if (partId === 'brake_pad_set') {
    if (vehicle.brakeHealth >= 98) {
      return {
        ok: false,
        reason: 'Brake pads are already fresh.',
        updatedVehicle: vehicle,
        updatedInventory: inventory,
      };
    }
    nextBrake = Math.min(100, Math.round(vehicle.brakeHealth + 45));
    workDone = 'DIY Roadside — Commercial Brake Pads Fitted';
    summary = `Brake health restored to ${nextBrake}%`;
  } else {
    if (vehicle.fuelLiters >= maxTank - 0.2) {
      return {
        ok: false,
        reason: 'Fuel tank is already full.',
        updatedVehicle: vehicle,
        updatedInventory: inventory,
      };
    }
    const added = Math.min(10, Math.max(0, maxTank - vehicle.fuelLiters));
    nextFuel = Number(Math.min(maxTank, vehicle.fuelLiters + added).toFixed(2));
    workDone = `DIY Roadside — Poured ${added.toFixed(1)}L Reserve Jerrycan`;
    summary = `Added +${added.toFixed(1)}L fuel (${nextFuel.toFixed(1)}L / ${maxTank}L)`;
  }

  const nextCondition = Math.round((nextEngine + nextTyre + nextBrake) / 3);
  const conditionRestored = Math.max(0, nextCondition - Math.round(vehicle.condition));
  const record: MaintenanceRecord = {
    id: `diy_${currentDay}_${Date.now().toString(36)}_${partId}`,
    day: currentDay,
    workshopName: 'Roadside DIY (Boot Parts)',
    workDone,
    costNaira: 0,
    conditionRestored,
  };

  return {
    ok: true,
    updatedVehicle: {
      ...vehicle,
      engineHealth: nextEngine,
      tyreHealth: nextTyre,
      brakeHealth: nextBrake,
      fuelLiters: nextFuel,
      condition: nextCondition,
      maintenanceHistory: [record, ...vehicle.maintenanceHistory].slice(0, 30),
    },
    updatedInventory: {
      ...inventory,
      [partId]: qty - 1,
    },
    record,
    summary,
  };
}

export function installVehicleUpgrade(params: {
  vehicle: OwnedVehicle;
  upgradeId: VehicleUpgradeId;
  shop: AutoPartsShopData;
  currentDay: number;
  costNaira: number;
}): {
  ok: boolean;
  reason?: string;
  updatedVehicle: OwnedVehicle;
  record?: MaintenanceRecord;
} {
  const { vehicle, upgradeId, shop, currentDay, costNaira } = params;
  const current = vehicle.installedUpgrades || [];
  if (current.includes(upgradeId)) {
    return {
      ok: false,
      reason: 'This upgrade is already installed on your active vehicle.',
      updatedVehicle: vehicle,
    };
  }
  const item = VEHICLE_UPGRADES_CATALOG.find((u) => u.id === upgradeId);
  const nextUpgrades = [...current, upgradeId];
  const record: MaintenanceRecord = {
    id: `upg_${currentDay}_${Date.now().toString(36)}_${upgradeId}`,
    day: currentDay,
    workshopName: shop.name,
    workDone: `Installed Upgrade: ${item?.name || upgradeId}`,
    costNaira,
    conditionRestored: 0,
  };

  return {
    ok: true,
    updatedVehicle: {
      ...vehicle,
      installedUpgrades: nextUpgrades,
      maintenanceHistory: [record, ...vehicle.maintenanceHistory].slice(0, 30),
    },
    record,
  };
}

export function computeVehicleTradeInValue(
  vehicle: OwnedVehicle,
  dealership?: Pick<AutoDealershipData, 'tradeInRate'>,
): number {
  const spec = VEHICLE_SPECS[vehicle.classId];
  const rate = dealership?.tradeInRate ?? 0.68;
  const conditionFactor = 0.65 + (Math.max(0, Math.min(100, vehicle.condition)) / 100) * 0.35;
  const upgradeBonus = (vehicle.installedUpgrades || []).reduce((acc, upgId) => {
    const item = VEHICLE_UPGRADES_CATALOG.find((u) => u.id === upgId);
    return acc + (item ? item.basePriceNaira * 0.45 : 0);
  }, 0);
  const raw = spec.priceNaira * rate * conditionFactor + upgradeBonus;
  return Math.max(50_000, Math.round(raw / 1_000) * 1_000);
}

const DISTRICT_NODE_MAP: Record<DistrictId, string> = {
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

export function getShopNearestRoadNodeId(district: DistrictId): string {
  return DISTRICT_NODE_MAP[district] || 'ojota_park';
}

export function sortDealershipsByDistance(
  x: number,
  z: number,
  dealerships: AutoDealershipData[],
) {
  return dealerships
    .map((dealership) => ({
      dealership,
      distanceM: Math.round(Math.hypot(x - dealership.x, z - dealership.z)),
      nearestRoadNodeId: getShopNearestRoadNodeId(dealership.district),
    }))
    .sort((a, b) => a.distanceM - b.distanceM);
}

export function sortPartsShopsByDistance(x: number, z: number, shops: AutoPartsShopData[]) {
  return shops
    .map((shop) => ({
      shop,
      distanceM: Math.round(Math.hypot(x - shop.x, z - shop.z)),
      nearestRoadNodeId: getShopNearestRoadNodeId(shop.district),
    }))
    .sort((a, b) => a.distanceM - b.distanceM);
}
