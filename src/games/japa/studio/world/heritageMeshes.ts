import type { InteriorType } from '../contracts/types';
import type { ModelFitSpec } from './assetModelLoader';
import { JAPA_GLB_ASSETS } from './assetModelLoader';

/** Textured Lagos models — vehicles & converted self-contained Surulere runtime GLBs (all git-tracked). */
export const LAGOS_HERITAGE = {
  danfo: '/assets/vehicles/lagos-danfo-bus.glb',
  keke: '/assets/vehicles/keke-napep.glb',
  korope: '/assets/vehicles/korope-bus.glb',
  faceMe: '/assets/world/surulere-runtime/ng-face-me-i-face-you-unfurnished.glb',
  bungalow: '/assets/world/surulere-runtime/ng-bungalow-3bed-unfurnished.glb',
  duplex: '/assets/world/surulere-runtime/ng-duplex-house-only.glb',
  flats: '/assets/world/surulere-runtime/ng-block-of-flats-3storey-unfurnished.glb',
  road2Lane: '/assets/world/surulere-runtime/ng-road-rk-2lane.glb',
  roadResidential: '/assets/world/surulere-runtime/ng-road-rk-2lane-residential.glb',
  roadFaded: '/assets/world/surulere-runtime/ng-road-rk-two-way-faded.glb',
  junction: '/assets/world/surulere-runtime/ng-road-rk-junction-pad-8m.glb',
  corner: '/assets/world/surulere-runtime/ng-road-rk-corner90-r8.glb',
  zebra: '/assets/world/surulere-runtime/ng-road-rk-zebra-worn-7m.glb',
  busBay: '/assets/world/surulere-runtime/ng-road-rk-bus-bay-10m.glb',
  busPull: '/assets/world/surulere-runtime/ng-road-rk-bus-stop-pulloff.glb',
  curb: '/assets/world/surulere-runtime/ng-road-rk-edge-curb-bw.glb',
  drain: '/assets/world/surulere-runtime/ng-road-rk-edge-open-drain.glb',
  kerb: '/assets/world/surulere-runtime/ng-road-rk-road-kerb-bw.glb',
  gutter: '/assets/world/surulere-runtime/ng-road-rk-road-gutter-covered.glb',
  bollard: '/assets/world/surulere-runtime/ng-road-rk-bollard-bw.glb',
  paintedDivider: '/assets/world/surulere-runtime/ng-road-rk-div-painted.glb',
  parkingBay: '/assets/world/surulere-runtime/ng-road-rk-parking-bay.glb',
  streetSign: '/assets/world/surulere-runtime/ng-road-rk-street-sign.glb',
  pothole: '/assets/world/surulere-runtime/ng-road-rk-pothole-decal.glb',
  sandPatch: '/assets/world/surulere-runtime/ng-road-rk-sand-patch-a.glb',
  shoulder: '/assets/world/surulere-runtime/ng-road-rk-shoulder-lane.glb',
  shrub: '/assets/world/surulere-runtime/ng-road-rk-shrub.glb',
} as const;

/**
 * Real Lagos body for danfo, keke and korope. These textured buses are a closer
 * match than the generated Ara stand-in. Other vehicles stay on Ara.
 */
export function transitBodyForAsset(assetId: string): ModelFitSpec | null {
  if (assetId === 'veh:lagos_danfo_v1') {
    return { url: LAGOS_HERITAGE.danfo, fitMode: 'contain', targetWidth: 2.2, targetHeight: 2.85, targetDepth: 6.6, yOffset: 0.02 };
  }
  if (assetId === 'veh:lagos_keke_v1') {
    return { url: LAGOS_HERITAGE.keke, fitMode: 'contain', targetWidth: 1.45, targetHeight: 1.9, targetDepth: 2.7, yOffset: 0.02 };
  }
  if (assetId === 'veh:lagos_korope_v1') {
    return { url: LAGOS_HERITAGE.korope, fitMode: 'footprint', targetWidth: 1.56, targetHeight: 1.9, targetDepth: 3.65, yOffset: 0.02 };
  }
  return null;
}

/**
 * Exterior mesh for a door you can walk into.
 * Lagos uses Surulere (the Nigerian pack). London and Atlanta use the lighter
 * Quaternius blocks, which match those skylines better than the kanal houses.
 */
export function exteriorForEnterable(
  cityId: string,
  interiorType: InteriorType,
  footprint: { x: number; width: number; depth: number; height: number },
): ModelFitSpec {
  const facing = footprint.x < 0 ? Math.PI / 2 : -Math.PI / 2;
  const fit = {
    fitMode: 'contain' as const,
    targetWidth: footprint.width,
    targetHeight: footprint.height,
    targetDepth: footprint.depth,
    rotationY: facing,
  };
  if (cityId === 'lagos') {
    const url =
      interiorType === 'cafe_shop'
        ? LAGOS_HERITAGE.bungalow
        : interiorType === 'office'
          ? LAGOS_HERITAGE.flats
          : LAGOS_HERITAGE.faceMe;
    return { url, ...fit };
  }
  const url =
    interiorType === 'office'
      ? JAPA_GLB_ASSETS.q4StoryWide
      : interiorType === 'cafe_shop'
        ? JAPA_GLB_ASSETS.q2StorySign
        : JAPA_GLB_ASSETS.q3StoryBalcony;
  return { url, ...fit };
}
