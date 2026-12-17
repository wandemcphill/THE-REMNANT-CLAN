import type { InteriorType } from '../contracts/types';
import type { ModelFitSpec } from './assetModelLoader';
import { JAPA_GLB_ASSETS } from './assetModelLoader';

/** Textured Lagos models the owner released from quarantine. */
export const LAGOS_HERITAGE = {
  danfo: '/assets/vehicles/lagos-danfo-bus.glb',
  keke: '/assets/vehicles/keke-napep.glb',
  korope: '/assets/vehicles/korope-bus.glb',
  faceMe: '/assets/world/surulere/01_Houses/FaceMeIFaceYou/Compound_Unfurnished/NG_FaceMeIFaceYou_Compound_Unfurnished.fbx',
  bungalow: '/assets/world/surulere/01_Houses/Bungalow_3Bed/Compound_Unfurnished/NG_Bungalow_3Bed_Compound_Unfurnished.fbx',
  duplex: '/assets/world/surulere/01_Houses/Duplex/HouseOnly/NG_Duplex_HouseOnly.fbx',
  flats: '/assets/world/surulere/01_Houses/BlockOfFlats_3Storey/Compound_Unfurnished/NG_BlockOfFlats_3Storey_Compound_Unfurnished.fbx',
  road2Lane: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_2Lane.fbx',
  roadResidential: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_2Lane_Residential.fbx',
  roadFaded: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_TwoWay_Faded.fbx',
  junction: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Junction_Pad_8m.fbx',
  corner: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Corner90_R8.fbx',
  zebra: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Zebra_Worn_7m.fbx',
  busBay: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_BusBay_10m.fbx',
  busPull: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_BusStop_Pulloff.fbx',
  curb: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Edge_curb_bw.fbx',
  drain: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Edge_open_drain.fbx',
  kerb: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_KerbBW.fbx',
  gutter: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_Gutter_Covered.fbx',
  bollard: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Bollard_BW.fbx',
  paintedDivider: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Div_painted.fbx',
  parkingBay: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Parking_Bay.fbx',
  streetSign: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Street_Sign.fbx',
  pothole: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Pothole_Decal.fbx',
  sandPatch: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Sand_Patch_A.fbx',
  shoulder: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Shoulder_Lane.fbx',
  shrub: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Shrub.fbx',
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
    return { url: LAGOS_HERITAGE.korope, fitMode: 'contain', targetWidth: 1.9, targetHeight: 2.4, targetDepth: 4.8, yOffset: 0.02 };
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
