/**
 * JAPA Global Asset Library — core provenance, catalogue, and city types.
 * Visual meshes are distinct from gameplay object definitions.
 */

export type JapaAssetCategory =
  | 'automobile'
  | 'architecture'
  | 'road_infrastructure'
  | 'interior'
  | 'furniture_appliance'
  | 'environment'
  | 'street_object'
  | 'character';

export type JapaApprovalStatus =
  | 'approved'
  | 'rejected'
  | 'awaiting_review'
  | 'inherited_awaiting_review'
  | 'quarantined';

export type JapaValidationStatus =
  | 'pending'
  | 'validated'
  | 'failed'
  | 'optimised'
  | 'skipped';

export type JapaLicencePermission = 'yes' | 'no' | 'unknown' | 'conditional';

export interface JapaLicenceRecord {
  name: string;
  version: string | null;
  evidencePath: string;
  evidenceUrl: string | null;
  commercialUse: JapaLicencePermission;
  modification: JapaLicencePermission;
  attributionRequired: JapaLicencePermission;
  redistributionStandalone: JapaLicencePermission;
  notes: string | null;
}

export interface JapaTextureInfo {
  count: number | null;
  maxResolutionPx: number | null;
}

export interface JapaDimensions {
  widthM: number | null;
  heightM: number | null;
  depthM: number | null;
  units: 'meters' | 'centimeters' | 'unknown';
}

export interface JapaRigInfo {
  hasSkeleton: boolean;
  hasAnimations: boolean;
  animationNames: string[];
  notes: string | null;
}

export interface JapaLodInfo {
  available: boolean;
  levels: string[];
}

export interface JapaCollisionInfo {
  available: boolean;
  path: string | null;
}

export interface JapaAssetRecord {
  id: string;
  name: string;
  category: JapaAssetCategory;
  publisher: string;
  originalCreator: string;
  sourcePageUrl: string;
  downloadSourceUrl: string | null;
  licence: JapaLicenceRecord;
  dateAcquired: string;
  localSourcePath: string | null;
  localRuntimePath: string | null;
  publicRuntimeUrl: string | null;
  checksumSha256: string | null;
  fileFormat: string;
  fileSizeBytes: number | null;
  triangleCount: number | null;
  textures: JapaTextureInfo;
  dimensions: JapaDimensions;
  materials: string[];
  rig: JapaRigInfo;
  lod: JapaLodInfo;
  collision: JapaCollisionInfo;
  cityTags: string[];
  environmentTags: string[];
  validationStatus: JapaValidationStatus;
  optimisationStatus: JapaValidationStatus;
  approvalStatus: JapaApprovalStatus;
  concerns: string[];
  /** Gameplay hints for Gemini / Danfo consumers */
  flags: {
    drivable: boolean;
    hasInterior: boolean;
    animated: boolean;
  };
}

export interface JapaCatalogFile {
  version: 1;
  updatedAt: string;
  assets: JapaAssetRecord[];
}

export interface JapaCityDistrict {
  id: string;
  displayName: string;
  neighbourhoods: string[];
}

export interface JapaCityRecord {
  id: string;
  displayName: string;
  countryCode: string;
  region: string;
  jurisdiction: string;
  coordinates: { lat: number; lng: number };
  mapReference: string | null;
  timeZone: string;
  worldOrigin: { x: number; y: number; z: number };
  coordinateNotes: string;
  /** Selectable as a starting city when true */
  available: boolean;
  playableDistrictReady: boolean;
  contentVersion: string;
  travelLinks: string[];
  districts: JapaCityDistrict[];
  roadNetworkRef: string | null;
  buildingFootprintsRef: string | null;
  amenitiesRef: string | null;
  mobilityRef: string | null;
  assetCollectionIds: string[];
  loadingRules: {
    preferCityAssetsOverGlobal: boolean;
    streamByDistrict: boolean;
  };
  notes: string | null;
}

export interface JapaCityRegistryFile {
  version: 1;
  updatedAt: string;
  cities: Array<{
    id: string;
    displayName: string;
    configPath: string;
    available: boolean;
  }>;
}

export interface JapaResolvedAsset {
  id: string;
  record: JapaAssetRecord;
  runtimeUrl: string;
  lodUrls: string[];
  collisionUrl: string | null;
}

export class AssetNotFoundError extends Error {
  readonly code = 'JAPA_ASSET_NOT_FOUND' as const;
  constructor(public readonly assetId: string) {
    super(`JAPA asset not found: ${assetId}`);
    this.name = 'AssetNotFoundError';
  }
}

export class AssetQuarantinedError extends Error {
  readonly code = 'JAPA_ASSET_QUARANTINED' as const;
  constructor(
    public readonly assetId: string,
    public readonly approvalStatus: JapaApprovalStatus,
  ) {
    super(`JAPA asset not approved for runtime: ${assetId} (${approvalStatus})`);
    this.name = 'AssetQuarantinedError';
  }
}

export class CityNotFoundError extends Error {
  readonly code = 'JAPA_CITY_NOT_FOUND' as const;
  constructor(public readonly cityId: string) {
    super(`JAPA city not found: ${cityId}`);
    this.name = 'CityNotFoundError';
  }
}
