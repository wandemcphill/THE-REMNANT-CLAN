import { AraVehicleSpec, CityId } from '../contracts/types';

export type TrafficVehicleSpecInput = {
  cityId: CityId;
  templateId: string;
  assetId: string;
  colorHex: number;
  accentHex: number;
};

/**
 * Formats a numeric RGB hex color (e.g. 0xf2c22e) into a lowercase CSS hex string (#f2c22e).
 */
export function hexNumberToCss(hex: number): string {
  return `#${((hex >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
}

/**
 * Resolves the canonical vehicle handling profile ID from a vehicle's asset ID
 * instead of hard-coding 'city_sedan'.
 */
export function resolveVehicleHandlingProfileId(assetId: string): string {
  switch (assetId) {
    case 'veh:lagos_danfo_v1':
    case 'veh:london_doubledecker_v1':
      return 'transit_bus';
    case 'veh:us_suv_v1':
      return 'urban_suv';
    case 'veh:lagos_keke_v1':
      return 'keke_tricycle';
    case 'veh:lagos_korope_v1':
      return 'korope_minibus';
    case 'veh:dispatch_moto_v1':
      return 'dispatch_motorcycle';
    case 'veh:sedan_city_v1':
    default:
      return 'city_sedan';
  }
}

/**
 * Maps an ambient traffic vehicle template/agent to the exact same Ara 3D vehicle spec
 * schema used by its parked & drivable equivalent across Lagos, London, and Atlanta
 * (danfo, bus, keke, saloon, suv, muscle, car, motorcycle), preserving its livery & colors.
 */
export function resolveTrafficAraVehicleSpec(input: TrafficVehicleSpecInput): AraVehicleSpec {
  const color = hexNumberToCss(input.colorHex);
  const accentColor = hexNumberToCss(input.accentHex);
  const tpl = input.templateId.toLowerCase();

  switch (input.assetId) {
    case 'veh:lagos_danfo_v1':
      return {
        vehicle: 'suv',
        body: 'danfo',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'drive_suv',
      };

    case 'veh:lagos_korope_v1':
      return {
        vehicle: 'suv',
        body: 'van',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'drive_suv',
      };

    case 'veh:london_doubledecker_v1':
      return {
        vehicle: 'suv',
        body: 'bus',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'drive_suv',
      };

    case 'veh:lagos_keke_v1':
      return {
        vehicle: 'motorcycle',
        body: 'keke',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'ride_motorcycle',
      };

    case 'veh:us_suv_v1':
      return {
        vehicle: 'suv',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'drive_suv',
      };

    case 'veh:dispatch_moto_v1':
      return {
        vehicle: 'motorcycle',
        color,
        accentColor,
        finish: input.cityId === 'atlanta' ? 'satin' : 'gloss',
        variant: 'sport',
        ...(input.cityId === 'london' ? { deliveryBox: true } : {}),
        driveClip: 'ride_motorcycle',
      };

    case 'veh:sedan_city_v1':
    default: {
      if (tpl.includes('black_cab') || tpl.includes('taxi') || tpl.includes('cab')) {
        return {
          vehicle: 'sports_car',
          body: 'saloon',
          color,
          accentColor,
          finish: 'gloss',
          variant: 'classic',
          livery: 'taxi',
          driveClip: 'drive_sports_car',
        };
      }

      if (tpl.includes('saloon') || input.cityId === 'london') {
        return {
          vehicle: 'sports_car',
          body: 'saloon',
          color,
          accentColor,
          finish: 'gloss',
          variant: 'classic',
          driveClip: 'drive_sports_car',
        };
      }

      if (tpl.includes('crimson') || tpl.includes('muscle') || tpl.includes('coupe')) {
        return {
          vehicle: 'sports_car',
          body: 'muscle',
          color,
          accentColor,
          finish: 'gloss',
          variant: 'sport',
          livery: 'stripes',
          driveClip: 'drive_sports_car',
        };
      }

      return {
        vehicle: 'car',
        color,
        accentColor,
        finish: 'gloss',
        variant: 'classic',
        driveClip: 'drive_car',
      };
    }
  }
}

/**
 * Computes a deterministic cache key for an Ara 3D vehicle spec covering body,
 * base vehicle class, colour, accent colour, finish, variant, livery, delivery box,
 * and drive clip so identical vehicles are built once and cloned across traffic & parked fleets.
 */
export function getAraVehicleCacheKey(spec: AraVehicleSpec): string {
  return [
    spec.vehicle,
    spec.body ?? 'base',
    spec.color.trim().toLowerCase(),
    spec.accentColor.trim().toLowerCase(),
    spec.finish ?? 'gloss',
    spec.variant ?? 'classic',
    spec.livery ?? 'none',
    spec.deliveryBox ? 'box' : 'nobox',
    spec.driveClip,
  ].join('|');
}

export interface ConcurrencyPrototypeCacheOptions<TProto, TInstance, TContext> {
  maxConcurrentBuilds: number;
  buildPrototype: (spec: AraVehicleSpec) => Promise<TProto>;
  clonePrototype: (prototype: TProto, spec: AraVehicleSpec, context: TContext) => TInstance;
}

/**
 * Concurrency-capped prototype cache that builds each unique Ara vehicle spec
 * at most once, deduplicates in-flight requests for the same key, bounds how many
 * builds run simultaneously to preserve frame rate, and clones the cached prototype
 * for each requesting vehicle instance.
 */
export class AraVehiclePrototypeCache<TProto, TInstance, TContext = undefined> {
  private readonly maxConcurrentBuilds: number;
  private readonly buildPrototype: (spec: AraVehicleSpec) => Promise<TProto>;
  private readonly clonePrototype: (
    prototype: TProto,
    spec: AraVehicleSpec,
    context: TContext,
  ) => TInstance;

  private readonly entries = new Map<string, Promise<TProto>>();
  private readonly queue: Array<() => void> = [];
  private activeBuilds = 0;

  constructor(options: ConcurrencyPrototypeCacheOptions<TProto, TInstance, TContext>) {
    this.maxConcurrentBuilds = Math.max(1, Math.floor(options.maxConcurrentBuilds));
    this.buildPrototype = options.buildPrototype;
    this.clonePrototype = options.clonePrototype;
  }

  public get size(): number {
    return this.entries.size;
  }

  public get inFlightBuilds(): number {
    return this.activeBuilds;
  }

  public get queuedBuilds(): number {
    return this.queue.length;
  }

  public has(spec: AraVehicleSpec): boolean {
    return this.entries.has(getAraVehicleCacheKey(spec));
  }

  public async acquireClone(spec: AraVehicleSpec, context: TContext): Promise<TInstance> {
    const key = getAraVehicleCacheKey(spec);
    let protoPromise = this.entries.get(key);
    if (!protoPromise) {
      protoPromise = this.scheduleBuild(key, spec);
      this.entries.set(key, protoPromise);
    }
    const proto = await protoPromise;
    return this.clonePrototype(proto, spec, context);
  }

  private scheduleBuild(key: string, spec: AraVehicleSpec): Promise<TProto> {
    return new Promise<TProto>((resolve, reject) => {
      const start = () => {
        this.activeBuilds++;
        Promise.resolve()
          .then(() => this.buildPrototype(spec))
          .then(
            (proto) => {
              this.finishSlot();
              resolve(proto);
            },
            (err) => {
              this.entries.delete(key);
              this.finishSlot();
              reject(err);
            },
          );
      };

      if (this.activeBuilds < this.maxConcurrentBuilds) {
        start();
      } else {
        this.queue.push(start);
      }
    });
  }

  private finishSlot(): void {
    this.activeBuilds = Math.max(0, this.activeBuilds - 1);
    const next = this.queue.shift();
    if (next) {
      next();
    }
  }
}
