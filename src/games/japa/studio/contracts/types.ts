import type { Phase2HudVitalsSlice } from '@/lib/japa/phase2/types';
import type { IdentityState, Phase3HudIdentitySlice } from '@/lib/japa/phase3/types';
import type {
  Phase4HudRelationshipsSlice,
  RelationshipsState,
} from '@/lib/japa/phase4/types';
import type {
  PhoneSectionTab,
  Phase5HudSocialSlice,
  SocialPhoneState,
} from '@/lib/japa/phase5/types';
import type {
  Phase6HudSharedSlice,
  SharedSocialHubTab,
  SharedSocialState,
} from '@/lib/japa/phase6/types';

export type GameScreenState = 'title' | 'playing' | 'paused';

export type CityId = 'lagos' | 'london' | 'atlanta' | 'tokyo';

export type CityAvailability = 'available' | 'coming_soon';

export type WeatherMode = 'clear' | 'rain';

export type EnvironmentPresetId = 'dawn' | 'midday' | 'golden_hour' | 'midnight';

export type InteriorType = 'residence' | 'cafe_shop' | 'office';

export type VehicleCategory = 'sedan' | 'bus' | 'suv' | 'motorcycle' | 'keke';

export type CameraMode = 'third_person' | 'close_up' | 'overhead';

export type AraDriveClipId = 'drive_car' | 'drive_suv' | 'drive_sports_car' | 'ride_motorcycle';

export type AraCarryPropId =
  | 'default'
  | 'none'
  | 'phone'
  | 'briefcase'
  | 'handbag'
  | 'backpack'
  | 'parcel'
  | 'straw_tote'
  | 'head_load'
  | 'broom'
  | 'dumbbells';

export type AraExpressionId =
  | 'neutral'
  | 'happy'
  | 'laughing'
  | 'surprised'
  | 'determined'
  | 'angry'
  | 'sad';

export type AraEmoteId =
  | 'wave'
  | 'handshake'
  | 'phone_call'
  | 'texting'
  | 'take_picture'
  | 'talk_gestures'
  | 'thumbs_up'
  | 'dance_groove'
  | 'cheer';

export type CharacterPose =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sit'
  | 'sleep'
  | 'drive'
  | 'open_door'
  | 'use_press'
  | AraEmoteId;

export interface AraVehicleSpec {
  vehicle: 'car' | 'sports_car' | 'suv' | 'motorcycle' | 'pickup' | 'bicycle';
  body?: 'danfo' | 'van' | 'bus' | 'truck' | 'keke' | 'quad' | 'scooter' | 'kart' | 'saloon' | 'muscle';
  color: string;
  accentColor: string;
  finish?: 'matte' | 'satin' | 'gloss';
  variant?: 'classic' | 'sport';
  livery?: 'none' | 'stripes' | 'racing' | 'police' | 'taxi' | 'ambulance';
  deliveryBox?: boolean;
  driveClip: AraDriveClipId;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height?: number;
}

export interface VehicleHandlingProfile {
  profileId: string;
  category: VehicleCategory;
  displayName: string;
  maxSpeed: number; // m/s
  maxReverseSpeed: number; // m/s
  acceleration: number; // m/s^2
  braking: number; // m/s^2
  drag: number; // 1/s
  turnRate: number; // rad/s at optimal speed
  wheelbase: number; // m
  halfWidth: number; // m
  halfLength: number; // m
  suspensionPitch: number;
  suspensionRoll: number;
  engineBaseHz: number;
}

export interface VehicleSpawnConfig {
  vehicleId: string;
  assetId: string;
  profileId: string;
  displayName: string;
  colorHex: number;
  accentHex: number;
  position: Vec3;
  heading: number;
  ownershipStatus: 'available_shared' | 'owned_by_player' | 'city_transit';
  araVehicle?: AraVehicleSpec;
}

export interface BuildingDoorConfig {
  buildingId: string;
  assetId: string;
  name: string;
  interiorType: InteriorType;
  exteriorDoorPos: Vec3;
  exteriorExitPos: Vec3;
  exteriorExitHeading: number;
  footprint: {
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    floors: number;
  };
  facadeColor: number;
  trimColor: number;
  awningColor?: number;
}

export interface WorldCharacterConfig {
  characterId: string;
  name: string;
  occupation: string;
  araPreset: string;
  araCarry?: AraCarryPropId;
  idleBehavior?: 'look_around' | 'phone_call' | 'texting' | 'talk_gestures';
  skinTone: number;
  hairColor: number;
  hairStyle: 'short' | 'afro' | 'bob' | 'tied';
  topColor: number;
  bottomColor: number;
  greetingLine: string;
  waypoints: Vec3[];
  walkSpeed: number;
}

export interface CityLightingPalette {
  dawnSky: number;
  noonSky: number;
  sunsetSky: number;
  nightSky: number;
  sunWarmth: number;
  hemiSkyDay: number;
  hemiGroundDay: number;
  fogDensityDay: number;
  fogDensityNight: number;
  streetLampColor: number;
}

export interface CityConfig {
  cityId: CityId;
  countryCode: string;
  countryName: string;
  displayName: string;
  districtId: string;
  districtName: string;
  availability: CityAvailability;
  timezoneLabel: string;
  utcOffsetHours: number;
  defaultTimeOfDay: number; // 0..24
  defaultWeather: WeatherMode;
  architectureStyle: 'tropical_modern' | 'georgian_brick' | 'piedmont_midrise';
  treeStyle: 'royal_palm' | 'london_plane' | 'southern_oak';
  roadMarkingStyle: 'lagos_white_curb' | 'uk_dashed_zebra' | 'us_double_yellow';
  driveSide: 'right' | 'left';
  currencyLabel: string;
  summary: string;
  spawnPosition: Vec3;
  spawnHeading: number;
  lighting: CityLightingPalette;
  groundColor: number;
  sidewalkColor: number;
  roadColor: number;
  buildings: BuildingDoorConfig[];
  vehicles: VehicleSpawnConfig[];
  worldCharacters: WorldCharacterConfig[];
}

export type InteractionType =
  | 'enter_building'
  | 'exit_building'
  | 'enter_vehicle'
  | 'sit'
  | 'sleep'
  | 'use_appliance'
  | 'fridge_take'
  | 'hygiene_shower'
  | 'home_exercise'
  | 'gym_station'
  | 'park_circuit'
  | 'shop_counter'
  | 'office_desk'
  | 'studio_desk'
  | 'office_training'
  | 'cafe_shift'
  | 'street_dispatch'
  | 'school_board'
  | 'school_desk'
  | 'exam_hall'
  | 'social_venue'
  | 'plaza_board'
  | 'lobby_node'
  | 'greet_npc';

export type Phase3HubTab =
  | 'overview'
  | 'biography'
  | 'education'
  | 'career'
  | 'timeline';

export type Phase4HubTab =
  | 'emotions'
  | 'bonds'
  | 'venues'
  | 'boundaries'
  | 'memories';

export type { PhoneSectionTab, SharedSocialHubTab };

export type DailyLifeMenuVenue =
  | 'cafe_counter'
  | 'home_stove'
  | 'home_fridge'
  | 'home_mat'
  | 'gym_station'
  | 'park_circuit';

export interface DailyLifeMenuContext {
  venue: DailyLifeMenuVenue;
  title: string;
  subtitle: string;
  interactionId: string;
}

export interface InteractablePoint {
  interactionId: string;
  type: InteractionType;
  label: string;
  actionVerb: string;
  position: Vec3;
  radius: number;
  facingAngle?: number;
  targetId?: string;
  seatOffset?: Vec3;
  metadata?: Record<string, string>;
}

export interface JapaInteractionEvent {
  eventId: string;
  timestampIso: string;
  trcUserId: string;
  playerCharacterId: string;
  cityId: CityId;
  districtId: string;
  interactionId: string;
  interactionType: InteractionType;
  targetId?: string;
  note: string;
  authorityStatus: 'dev_local_pending_grok';
}

export interface PlayerSaveState {
  schemaVersion: number;
  trcUserId: string;
  playerCharacterId: string;
  playerName: string;
  cityId: CityId;
  districtId: string;
  activeInteriorBuildingId: string | null;
  position: Vec3;
  heading: number;
  timeOfDay: number;
  weather: WeatherMode;
  fogEnabled: boolean;
  playerCharacterPreset?: string;
  playerCarryProp?: AraCarryPropId;
  playerExpression?: AraExpressionId;
  savedAtIso: string;
}

export interface AssetManifestEntry {
  assetId: string;
  category: 'character' | 'vehicle' | 'building' | 'interior_prop' | 'street_prop' | 'vegetation';
  name: string;
  runtimeSource: 'procedural_composite_v1' | 'ara3d_runtime_glb' | 'quaternius_mint_glb' | 'gltf_pending_grok';
  scaleMeters: [number, number, number];
  lodTiers: number;
  hasCollisionProxy: boolean;
  licenseNote: string;
  status: 'active_runtime' | 'gap_reported_to_grok';
}

export interface JapaHostAdapter {
  readonly mode: 'dev_local_adapter' | 'trc_authoritative';
  getAuthenticatedIdentity(): {
    trcUserId: string;
    trcDisplayName: string;
    playerCharacterId: string;
    playerCharacterName: string;
  };
  loadPlayerState(): PlayerSaveState | null;
  savePlayerState(state: PlayerSaveState): void;
  recordInteraction(event: Omit<JapaInteractionEvent, 'eventId' | 'timestampIso' | 'authorityStatus'>): JapaInteractionEvent;
  getRecentEvents(): JapaInteractionEvent[];
  requestCityTravel(fromCity: CityId, toCity: CityId): { allowed: boolean; reason?: string };
}

export interface EngineHudSnapshot {
  screenState: GameScreenState;
  cityId: CityId;
  cityName: string;
  districtName: string;
  activeInteriorName: string | null;
  activeInteriorType: InteriorType | null;
  activeVehicleName: string | null;
  speedKmh: number;
  gearLabel: 'P' | 'D' | 'R' | 'FOOT';
  pose: CharacterPose;
  timeOfDay: number;
  weather: WeatherMode;
  fogEnabled: boolean;
  cameraMode: CameraMode;
  nearbyInteractable: {
    interactionId: string;
    label: string;
    actionVerb: string;
    type: InteractionType;
  } | null;
  playerPos: Vec3;
  playerAvatarName: string;
  playerAvatarPreset: string;
  playerAvatarSource: 'ara3d' | 'loading_ara3d' | 'fallback';
  playerCarryProp: AraCarryPropId;
  playerExpression: AraExpressionId;
  araLoadedCount: number;
  araTotalCount: number;
  araVehiclesLoaded: number;
  araVehiclesTotal: number;
  activePedestrianCount: number;
  worldModelsLoaded: number;
  worldModelsTotal: number;
  vitals: Phase2HudVitalsSlice;
  activeDailyLifeMenu: DailyLifeMenuContext | null;
  identity: Phase3HudIdentitySlice;
  identityState: IdentityState;
  relationships: Phase4HudRelationshipsSlice;
  relationshipsState: RelationshipsState;
  social: Phase5HudSocialSlice;
  socialState: SocialPhoneState;
  shared: Phase6HudSharedSlice;
  sharedState: SharedSocialState;
  toastMessage: string | null;
  isSoftwareGl: boolean;
  fpsEstimate: number;
}
