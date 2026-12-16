/**
 * Gameplay vehicle definitions reference a JAPA visual model ID separately
 * from handling / seating / interaction parameters.
 */

export interface JapaVehicleGameplayDef {
  id: string;
  displayName: string;
  /** Stable JAPA asset ID for the exterior mesh */
  modelAssetId: string;
  seatingCapacity: number;
  drivable: boolean;
  handling: {
    topSpeedKmh: number;
    acceleration: number;
    braking: number;
    massKg: number;
  };
  interactionPoints: Array<{
    id: string;
    role: 'driver_seat' | 'passenger_seat' | 'door' | 'fuel' | 'cargo';
    offset: { x: number; y: number; z: number };
  }>;
  supportedAnimationKeys: string[];
}

/** Pilot defs bound to approved Quaternius CC0 automobiles. */
export const JAPA_VEHICLE_GAMEPLAY_DEFS: readonly JapaVehicleGameplayDef[] = [
  {
    id: 'veh_normal_car_1',
    displayName: 'Generic Sedan',
    modelAssetId: 'japa.automobile.quaternius_normal_car_1',
    seatingCapacity: 4,
    drivable: true,
    handling: { topSpeedKmh: 140, acceleration: 0.55, braking: 0.7, massKg: 1300 },
    interactionPoints: [
      { id: 'driver', role: 'driver_seat', offset: { x: 0.4, y: 0.9, z: 0.2 } },
      { id: 'door_fl', role: 'door', offset: { x: 1.0, y: 0.8, z: 0.3 } },
    ],
    supportedAnimationKeys: [],
  },
  {
    id: 'veh_suv',
    displayName: 'Generic SUV',
    modelAssetId: 'japa.automobile.quaternius_suv',
    seatingCapacity: 5,
    drivable: true,
    handling: { topSpeedKmh: 150, acceleration: 0.5, braking: 0.65, massKg: 1800 },
    interactionPoints: [
      { id: 'driver', role: 'driver_seat', offset: { x: 0.45, y: 1.0, z: 0.15 } },
    ],
    supportedAnimationKeys: [],
  },
  {
    id: 'veh_taxi',
    displayName: 'Generic Taxi',
    modelAssetId: 'japa.automobile.quaternius_taxi',
    seatingCapacity: 4,
    drivable: true,
    handling: { topSpeedKmh: 135, acceleration: 0.52, braking: 0.7, massKg: 1400 },
    interactionPoints: [
      { id: 'driver', role: 'driver_seat', offset: { x: 0.4, y: 0.9, z: 0.2 } },
    ],
    supportedAnimationKeys: [],
  },
];
