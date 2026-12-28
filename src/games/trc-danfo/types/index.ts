/**
 * TRC Danfo — Core TypeScript Domain Contracts
 * Self-contained types for the mountable TRC Danfo game module.
 */

export type GamePhase = 'title' | 'character_setup' | 'playing' | 'paused' | 'spectating';

export type CameraMode = 'chase' | 'cockpit' | 'passenger' | 'cinematic' | 'inspect';

export type VehicleClassId = 'keke_napep' | 'white_korope' | 'yellow_danfo' | 'lagos_transit';

export type WeatherType = 'clear' | 'overcast' | 'light_rain' | 'heavy_rain';

export type TimePhase = 'dawn' | 'day' | 'twilight' | 'night';

export type DistrictId =
  | 'ojota'
  | 'maryland'
  | 'anthony'
  | 'ikorodu_rd'
  | 'yaba'
  | 'oyingbo'
  | 'third_mainland'
  | 'carter_bridge'
  | 'marina_island'
  | 'victoria_island'
  | 'oshodi_interchange'
  | 'ikeja'
  | 'agege_motor_road'
  | 'apapa_oshodi'
  | 'oshodi_surrounds';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface VehicleSpec {
  id: VehicleClassId;
  name: string;
  localName: string;
  priceNaira: number;
  capacity: number;
  requiresConductor: boolean;
  prohibitedOnIslandRestricted: boolean;
  topSpeedKmh: number;
  acceleration: number;
  braking: number;
  handling: number;
  massKg: number;
  fuelTankLiters: number;
  fuelBurnPerKm: number;
  wheelCount: 3 | 4;
  dimensions: { width: number; height: number; length: number };
  description: string;
  allowedRoadTypes: ('arterial' | 'street' | 'bridge' | 'island_restricted')[];
}

export type VehicleUpgradeId =
  | 'heavy_radiator'
  | 'reinforced_suspension'
  | 'eco_injector'
  | 'air_assist_brakes'
  | 'aux_fuel_tank';

export type SparePartItemId =
  | 'engine_oil_4l'
  | 'spark_plug_kit'
  | 'spare_tyre_kit'
  | 'brake_pad_set'
  | 'fuel_jerrycan_10l';

export type SparePartsInventory = Record<SparePartItemId, number>;

export interface OwnedVehicle {
  instanceId: string;
  classId: VehicleClassId;
  plateNumber: string;
  customName: string;
  fuelLiters: number;
  condition: number; // 0 - 100
  engineHealth: number; // 0 - 100
  tyreHealth: number; // 0 - 100
  brakeHealth: number; // 0 - 100
  odometerKm: number;
  purchasedAtDay: number;
  maintenanceHistory: MaintenanceRecord[];
  installedUpgrades?: VehicleUpgradeId[];
}

export interface MaintenanceRecord {
  id: string;
  day: number;
  workshopName: string;
  workDone: string;
  costNaira: number;
  conditionRestored: number;
}

export interface DriverCustomization {
  name: string;
  gender: 'male' | 'female';
  skinTone: string;
  build: 'slim' | 'average' | 'broad';
  hairstyle: 'low_cut' | 'afro' | 'braids' | 'locs' | 'cap' | 'headwrap';
  facialHair: 'none' | 'stubble' | 'goatee' | 'full_beard';
  shirtStyle: 'polo' | 'tshirt' | 'ankara' | 'casual_shirt' | 'jersey';
  shirtColor: string;
  trouserColor: string;
  footwear: 'trainers' | 'sandals' | 'loafers';
  accessory: 'none' | 'sunglasses' | 'wristwatch' | 'cap_badge';
}

export interface ConductorProfile {
  id: string;
  name: string;
  nickname: string;
  personality: 'hustler' | 'diplomatic' | 'streetwise' | 'energetic';
  dailyWageNaira: number;
  negotiationSkill: number; // 0.1 - 1.0 (Agbero negotiation)
  crowdPullBonus: number; // 0.1 - 0.5 (Faster boarding & demand)
  riskSense: number; // 0.1 - 1.0 (Spotting suspicious groups)
  shirtColor: string;
  trouserColor: string;
  skinTone: string;
  hasCap: boolean;
  catchphrases: string[];
}

export interface RoadNode {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  z: number;
  isBusStop?: boolean;
  isPark?: boolean;
  isIslandRestricted?: boolean;
  hasTrafficLight?: boolean;
  hasAgbero?: boolean;
  hasEnforcementCheckpoint?: boolean;
  baseDemand: number; // 0.2 - 1.0
}

export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  streetName: string;
  roadType: 'arterial' | 'street' | 'bridge' | 'island_restricted';
  bridgeKind?: 'third_mainland' | 'carter';
  lanes: number;
  width: number;
  speedLimitKmh: number;
  hasBrtLane?: boolean;
  floodProne?: boolean;
  potholeDensity: number; // 0 - 1
  baseTraffic: number; // 0 - 1
  bidirectional: boolean;
  /** Calibrated real-world Lagos road length in km (separate from compressed 3D world units) */
  realDistanceKm?: number;
}

export interface RouteStep {
  edgeId: string;
  fromNodeId: string;
  toNodeId: string;
  streetName: string;
  distanceM: number;
  estimatedSec: number;
  isRestrictedForVehicle: boolean;
  isFlooded: boolean;
  congestionLevel: number; // 0 - 1
}

export interface RoutePlan {
  id: string;
  label: string;
  destinationNodeId: string;
  destinationName: string;
  nodeIds: string[];
  steps: RouteStep[];
  totalDistanceM: number;
  estimatedMinutes: number;
  hasRestrictionWarning: boolean;
  hasFloodWarning: boolean;
  hasCongestionWarning: boolean;
  conductorNote: string;
}

export type PassengerState =
  | 'waiting'
  | 'hailing'
  | 'approaching'
  | 'boarding'
  | 'seated'
  | 'alighting'
  | 'departed';

export interface ActivePassenger {
  id: string;
  name: string;
  archetype: 'office_worker' | 'trader' | 'student' | 'artisan' | 'commuter';
  originNodeId: string;
  destinationNodeId: string;
  destinationName: string;
  fareNaira: number;
  farePaid: boolean;
  tenderedNaira?: number;
  ticketNumber?: string;
  mood?: 'happy' | 'calm' | 'impatient' | 'annoyed';
  seatIndex: number;
  state: PassengerState;
  patience: number; // 0 - 100
  groupId?: string;
  skinTone: string;
  shirtColor: string;
  trouserColor: string;
  gender: 'male' | 'female';
}

export interface PassengerGroupOffer {
  id: string;
  groupSize: number;
  originNodeId: string;
  destinationNodeId: string;
  destinationName: string;
  offeredTotalFareNaira: number;
  standardFareNaira: number;
  description: string;
  riskScore: number; // 0 - 1 internal contextual risk
  willAttemptRobbery: boolean;
  conductorWarning: string | null;
  expiresAtSimSec: number;
}

export interface FuelStationData {
  id: string;
  brand:
    | 'Nigerian Oil'
    | 'TRC Filling Station'
    | 'MetroFuel'
    | 'PrimePetro'
    | 'Crest Energy'
    | 'BlueFlame Fuels'
    | 'Summit Petroleum';
  priceRank: number; // 1 = cheapest
  basePricePerLiter: number;
  accentColor: string;
  secondaryColor: string;
  district: DistrictId;
  x: number;
  z: number;
  rotationY: number;
  stockLiters: number;
  isOpen: boolean;
}

export interface MechanicWorkshopData {
  id: string;
  name: string;
  mechanicName: string;
  district: DistrictId;
  x: number;
  z: number;
  rotationY: number;
  priceMultiplier: number; // 0.85 - 1.35
  qualityRating: number; // 0.75 - 1.0
  repairTimeSec: number;
  specialty: string;
}

export interface AutoDealershipData {
  id: string;
  name: string;
  dealerName: string;
  district: DistrictId;
  x: number;
  z: number;
  rotationY: number;
  accentColor: string;
  tradeInRate: number; // e.g. 0.65 - 0.72 of condition-adjusted value
  featuredClasses: VehicleClassId[];
  tagline: string;
}

export interface AutoPartsShopData {
  id: string;
  name: string;
  ownerName: string;
  district: DistrictId;
  x: number;
  z: number;
  rotationY: number;
  accentColor: string;
  priceMultiplier: number; // e.g. 0.90 at Ladipo Market, 1.0 Ojota, 1.12 Marina
  specialty: string;
}

export interface CargoContract {
  id: string;
  title: string;
  cargoDescription: string;
  clientName: string;
  originNodeId: string;
  originName: string;
  destinationNodeId: string;
  destinationName: string;
  minVehicleClass: VehicleClassId;
  guidePriceNaira: number;
  negotiatedPriceNaira: number;
  timeLimitMin: number;
  fragility: number; // 0 - 1
  status: 'available' | 'accepted' | 'picked_up' | 'delivered' | 'failed';
  acceptedAtSimSec?: number;
  pickedUpAtIso?: string;
  cargoIntegrity: number; // 0 - 100
}

export interface BillboardSlot {
  id: string;
  name: string;
  district: DistrictId;
  format: 'bridge_gantry' | 'digital_led' | 'roadside_large' | 'street_panel';
  dimensionsM: { width: number; height: number };
  x: number;
  y: number;
  z: number;
  rotationY: number;
  dailyRateNaira: number;
  trafficExposureFactor: number;
  supportsVideo: boolean;
  nightIlluminated: boolean;
}

export interface AdCampaign {
  id: string;
  billboardId: string;
  targetScope?: 'platform_wide' | 'district' | 'slot';
  targetDistrict?: DistrictId;
  advertiserName: string;
  headline: string;
  tagline: string;
  accentColor: string;
  bgColor: string;
  mediaType: 'static' | 'video_loop' | 'scrolling_ticker';
  mediaUrl?: string; // Optional external/data URL for image or video
  tier: 'standard' | 'frequent' | 'premium' | 'exclusive';
  startDay: number;
  endDay: number;
  frequencyWeight: number;
  estimatedImpressions: number;
  completedVideoPlays: number;
  isDevelopmentData: boolean;
}

export interface LedgerEntry {
  id: string;
  day: number;
  timeLabel: string;
  category:
    | 'fare'
    | 'cargo'
    | 'fuel'
    | 'repair'
    | 'parts'
    | 'agbero'
    | 'fine'
    | 'conductor_wage'
    | 'vehicle_purchase'
    | 'vehicle_sale'
    | 'robbery_loss'
    | 'bank_deposit'
    | 'bank_withdrawal'
    | 'duel_reward';
  description: string;
  amountNaira: number; // positive = inflow, negative = outflow
  balanceBucket: 'current_day_cash' | 'banked_savings';
}

export interface EconomyState {
  currentDay: number;
  seasonNumber: number;
  seasonDaysTotal: number;
  /** Gross revenue earned today before expenses */
  currentDayGross: number;
  /** Operating expenses incurred today */
  currentDayExpenses: number;
  /** Cash physically carried in the vehicle today — ONLY bucket vulnerable to robbery */
  currentDayCash: number;
  /** Protected banked savings — NEVER touched by robbery */
  bankedSavings: number;
  /** Cumulative lifetime gross transport earnings */
  historicalEarnings: number;
  /** Cumulative lifetime operating expenses */
  historicalExpenses: number;
  /** Cumulative net profit (historicalEarnings - historicalExpenses) */
  careerNetProfit: number;
  /** Completed passenger trips */
  completedTrips: number;
  /** Completed cargo contracts */
  completedCargo: number;
  /** Total fines paid */
  totalFinesNaira: number;
  /** Total Agbero levies paid */
  totalLeviesNaira: number;
  /** Financial ledger entries */
  ledger: LedgerEntry[];
}

export type ActiveEncounter =
  | {
      kind: 'agbero';
      id: string;
      locationName: string;
      agberoName: string;
      demandedNaira: number;
      negotiatedNaira: number;
      canNegotiate: boolean;
      negotiated: boolean;
      message: string;
    }
  | {
      kind: 'robbery';
      id: string;
      groupSize: number;
      threatMessage: string;
      conductorAdvice: string;
      cashAtRisk: number;
      resolved: boolean;
    }
  | {
      kind: 'enforcement';
      id: string;
      agency: 'LASTMA' | 'Nigeria Police Traffic Unit';
      offense: string;
      fineNaira: number;
      impoundRisk: boolean;
      message: string;
    }
  | {
      kind: 'group_offer';
      offer: PassengerGroupOffer;
    }
  | {
      kind: 'fuel_station';
      stationId: string;
    }
  | {
      kind: 'mechanic';
      workshopId: string;
    }
  | {
      kind: 'auto_shop';
      dealershipId: string;
    }
  | {
      kind: 'parts_shop';
      shopId: string;
    };

export interface DanfoDuelSession {
  id: string;
  opponentName: string;
  opponentVehicle: VehicleClassId;
  routeOriginId: string;
  routeDestId: string;
  routeLabel: string;
  targetEarningsNaira: number;
  durationSec: number;
  elapsedSec: number;
  playerEarningsNaira: number;
  opponentEarningsNaira: number;
  status: 'idle' | 'active' | 'won' | 'lost';
  isLocalSimulation: boolean;
}

export type GraphicsQuality = 'ultra_low' | 'low' | 'medium' | 'high';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  trafficDensity: number; // 0.3 - 1.0
  pedestrianDensity: number; // 0.3 - 1.0
  masterVolume: number; // 0 - 1
  engineVolume: number; // 0 - 1
  ambientVolume: number; // 0 - 1
  dialogueVolume: number; // 0 - 1
  uiVolume: number; // 0 - 1
  muted: boolean;
  showMinimap: boolean;
  showConductorSubtitles: boolean;
  useTouchControls: boolean;
  timeScale: number; // 1 = normal accelerated Lagos clock
}

export interface CareerSaveData {
  schemaVersion: number;
  savedAtIso: string;
  playerId: string;
  driver: DriverCustomization;
  economy: EconomyState;
  ownedVehicles: OwnedVehicle[];
  activeVehicleInstanceId: string | null;
  hiredConductorId: string | null;
  worldTimeMinutes: number; // 0 - 1440
  weather: WeatherType;
  fuelScarcityActive: boolean;
  adCampaigns: AdCampaign[];
  settings: GameSettings;
  sparePartsInventory?: SparePartsInventory;
  /** Passengers still seated when the career was saved. Empty on a fresh career. */
  passengersOnBoard?: ActivePassenger[];
  worldX?: number;
  worldZ?: number;
  worldHeading?: number;
  cargoContracts?: CargoContract[];
  activeRoute?: RoutePlan | null;
}

export type DrivingMode = 'auto' | 'self';
export type TrafficSourceKind = 'LIVE' | 'HISTORICAL' | 'SIMULATED';
export type LagosSeason = 'dry' | 'rainy' | 'august_break';
export type RoutePreference = 'fastest' | 'shortest' | 'low_traffic';
export type RoadDefectKind =
  | 'pothole'
  | 'damaged_surface'
  | 'uneven_road'
  | 'roadworks'
  | 'flooded_road'
  | 'temp_closure';

export interface RoadConditionDefect {
  id: string;
  edgeId: string;
  kind: RoadDefectKind;
  severity: number; // 0..1
  x: number;
  z: number;
  label: string;
  source: 'community_report' | 'official' | 'simulated_seasonal';
  lastUpdatedIso: string;
  speedMultiplier: number; // 0..1 (0 = closed)
  tyreWearMultiplier: number;
  suspensionBounceMultiplier: number;
  fuelMultiplier: number;
}

export interface TrafficSegmentStatus {
  edgeId: string;
  congestion: number; // 0..1
  avgSpeedKmh: number;
  source: TrafficSourceKind;
  fetchedAtIso: string;
  incidentNote?: string;
}

export interface LagosCalendarState {
  dayNumber: number;
  dayOfCycle: number; // 1..30 virtual Lagos seasonal year
  season: LagosSeason;
  seasonLabel: string;
  rainfallIntensity: number; // 0..1
  drainageOverflowLevel: number; // 0..1
  floodClosureThreshold: number;
  suggestedWeather: WeatherType;
}

export interface AutoDriveState {
  mode: DrivingMode;
  active: boolean; // DRIVE vs STOP
  targetSpeedKmh: number;
  stoppedReason: string | null;
}

export interface TurnInstruction {
  direction: 'straight' | 'left' | 'right' | 'arrive';
  streetName: string;
  distanceToTurnM: number;
  etaMinutes: number;
}

export interface RoadChallengePreset {
  id: string;
  title: string;
  fromNodeId: string;
  toNodeId: string;
  description: string;
  allowIslandRestricted: boolean;
}

export interface RoadChallengeSession {
  id: string;
  presetId: string;
  title: string;
  fromNodeId: string;
  toNodeId: string;
  status: 'active' | 'won' | 'lost';
  seed: number;
  startedAtSec: number;
  playerRouteId: string | null;
  playerDistanceRemainingM: number;
  playerEtaMinutes: number;
  opponentName: string;
  opponentKind: 'simulated_ai' | 'live_player';
  opponentLastSyncIso?: string;
  opponentRouteLabel: string;
  opponentDistanceRemainingM: number;
  opponentEtaMinutes: number;
  trafficSource: TrafficSourceKind;
  seasonLabel: string;
  winner: 'player' | 'opponent' | null;
}

export interface HUDTelemetrySnapshot {
  speedKmh: number;
  gear: string;
  rpmRatio: number;
  fuelLiters: number;
  fuelTankLiters: number;
  condition: number;
  engineHealth: number;
  tyreHealth: number;
  brakeHealth: number;
  engineRunning: boolean;
  headlightsOn: boolean;
  wipersOn: boolean;
  leftIndicator: boolean;
  rightIndicator: boolean;
  doorOpen: boolean;
  onFoot: boolean;
  currentDistrictName: string;
  currentStreetName: string;
  inRestrictedZone: boolean;
  inFloodZone: boolean;
  worldTimeLabel: string;
  timePhase: TimePhase;
  weather: WeatherType;
  floodLevel: number;
  fuelScarcityActive: boolean;
  cameraMode: CameraMode;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  nearbyInteractable: {
    kind:
      | 'bus_stop'
      | 'fuel_station'
      | 'mechanic'
      | 'auto_shop'
      | 'parts_shop'
      | 'vehicle'
      | 'cargo_pickup'
      | 'cargo_dropoff'
      | 'bank_terminal';
    id: string;
    label: string;
    prompt: string;
  } | null;
  passengersOnBoard: number;
  vehicleCapacity: number;
  waitingAtNearbyStop: number;
  walkingToDoorCount: number;
  nearestStopId: string;
  nearestStopName: string;
  distanceToNearestStopM: number;
  nearestMechanicId: string;
  nearestMechanicName: string;
  distanceToNearestMechanicM: number;
  engineTempC: number;
  engineWearPercent: number;
  waitingCommuters: {
    id: string;
    nodeId: string;
    name: string;
    archetype: ActivePassenger['archetype'];
    gender: 'male' | 'female';
    destinationNodeId: string;
    destinationName: string;
    fareNaira: number;
    tenderedNaira: number;
    patience: number;
    state: 'waiting' | 'hailing' | 'walking_to_door';
    skinTone: string;
    shirtColor: string;
    trouserColor: string;
  }[];
  conductorSpeech: string | null;
  activeRoute: RoutePlan | null;
  nextWaypointDistanceM: number;
  nextStreetName: string | null;
  duelState: DanfoDuelSession | null;
  streamingStats?: {
    baseLoaded: boolean;
    activeTiles: number;
    lod0Count: number;
    lod1Count: number;
    totalTriangles: number;
    drawCalls: number;
    qualityLevel: GraphicsQuality;
    v5District: DistrictId;
  };
  // Dual driving modes, turn-by-turn navigation, traffic source & seasonal calendar
  drivingMode?: DrivingMode;
  autoDriveActive?: boolean;
  autoDriveTargetSpeedKmh?: number;
  autoDriveStoppedReason?: string | null;
  trafficSource?: TrafficSourceKind;
  trafficFetchedAtIso?: string;
  lagosSeason?: LagosSeason;
  lagosSeasonLabel?: string;
  drainageOverflowLevel?: number;
  activeRoadDefectLabel?: string | null;
  turnInstruction?: TurnInstruction | null;
  roadChallenge?: RoadChallengeSession | null;
}
