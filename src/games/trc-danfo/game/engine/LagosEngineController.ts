/**
 * TRC Danfo — Real-Time 3D Lagos Engine Controller
 *
 * Manages the isolated WebGLRenderer lifecycle inside a mount container:
 * - Software WebGL detection + `afterDraw(tick)` fenceSync pacing (never starves headless Chromium)
 * - `RoomEnvironment` PBR reflections + warm directional sun + cool HemisphereLight + horizon Fog
 * - Continuous Day -> Twilight (17:30-19:00) -> Night sky & headlights/streetlights
 * - Vehicle physics, suspension, wheel spin, sliding doors, wipers, driver IK, seated passengers, conductor AI
 * - 4 Cameras (Chase, Cockpit, Passenger, Inspect Orbit) + Title Flyover + Spectator Follow
 * - On-foot player character walking + Enter/Exit vehicle
 * - Complete cleanup & disposal on unmount for safe TRC host embedding
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActivePassenger,
  AdCampaign,
  CameraMode,
  ConductorProfile,
  DanfoDuelSession,
  DistrictId,
  DriverCustomization,
  DrivingMode,
  GamePhase,
  GameSettings,
  GraphicsQuality,
  HUDTelemetrySnapshot,
  LagosCalendarState,
  OwnedVehicle,
  RoadChallengeSession,
  RoadConditionDefect,
  RoutePlan,
  VehicleClassId,
  WeatherType,
} from '../../types';
import { createBillboardSystem, type BillboardSystem } from '../advertising/billboardSystem';
import { createMaterialLibrary, type MaterialLibrary } from '../assets/proceduralMaterials';
import { LagosAudioEngine } from '../audio/audioEngine';
import type { CrowdSoundKind } from '../boarding/fareCollectionService';
import { evaluateLagosCalendar } from '../clock/lagosCalendar';
import { createRoadChallenge, stepRoadChallenge } from '../challenge/roadChallengeService';
import { evaluateRoadConditions, getEdgeConditionImpact } from '../roads/roadConditions';
import { buildSimulatedTrafficFeed, type TrafficFeedSnapshot } from '../traffic/trafficProvider';
import {
  createArticulatedHuman,
  updateHumanAnimation,
  type ArticulatedHumanRig,
} from '../characters/characterBuilder';
import type { AnimationActionKey } from '../characters/mixamoManifest';
import {
  applyModularAppearanceToMixamoRig,
  instantiateMixamoCharacter,
  loadBundledMixamoLibrary,
  MIXAMO_SEATED_Y_OFFSET,
  retargetClipToPrefix,
  stepMixamoCharacter,
  type BundledMixamoLibrary,
  type LoadedMixamoCharacter,
  type MixamoInspectionReport,
} from '../characters/mixamoPipeline';
import {
  createUalCharacter,
  loadUniversalAnimationLibrary,
  ualFitScale,
  type UalCharacter,
  type UalRole,
  type UniversalAnimationLibrary,
} from '../characters/universalAnimationLibrary';
import {
  CHARACTER_LOD_CONFIGS,
  InstancedCrowdProxyPool,
  resolveCharacterLodTier,
  type CharacterLodTier,
  type CrowdProxyEntry,
} from '../characters/characterLodCrowd';
import { evaluateWorldLighting, formatWorldClock, shouldAcceptWorldClock } from '../clock/worldClock';
import {
  AUTO_DEALERSHIPS,
  AUTO_PARTS_SHOPS,
  BILLBOARD_SLOTS,
  DISTRICT_LABELS,
  FUEL_STATIONS,
  MECHANIC_WORKSHOPS,
  VEHICLE_SPECS,
} from '../config/gameData';
import { getEffectiveFuelTankLiters } from '../maintenance/autoPartsService';
import {
  computeEngineWearMetrics,
  findNearestMechanicWorkshop,
} from '../maintenance/maintenanceService';
import {
  findNearestLocation,
  getRoadElevationAt,
  isInIslandRestrictedZone,
  kekeBridgeEscapePoint,
  resolveIslandBarrier,
  LAGOS_ROAD_NODES,
  nextRouteInstruction,
  NODE_MAP,
  turnInstructionForStep,
} from '../roads/roadGraph';
import {
  clampVehicleToRoadBoundary,
  enforceMappedLaneRulesAtPosition,
  EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M,
  getRightHandLaneOffset,
  isWithinLaneEnforcementBoundary,
  OSHODI_LANE_ENFORCEMENT_BOUNDARY_M,
  projectOntoLaneNetwork,
  type RealLaneNetworkData,
  type RealRoadLaneSegment,
} from '../roads/laneNetwork';
import {
  createLagosRoadMaterialSet,
  type LagosRoadMaterialSet,
} from '../roads/lagosRoadMaterials';
import {
  buildLagosRoadNetworkMeshes,
  type LagosRoadNetworkRuntime,
} from '../roads/lagosRoadNetworkMeshBuilder';
import {
  buildLagosUrbanEnvironment,
  type LagosUrbanEnvRuntime,
} from '../world/lagosUrbanEnvironmentBuilder';
import {
  applyPresetMaterialTier,
  disposeCachedLambertMaterials,
  syncCachedLambertMaterials,
} from '../world/presetMaterials';
import {
  computeDrivingSafetyControls,
  evaluatePedestrianHazard,
  resolveSweptVehicleCollision,
  type DynamicCircleObstacle,
  type HumanHazardActor,
} from '../vehicles/collisionSystem';
import {
  createTrafficAndPedestrianSystem,
  PLAYER_SPAWN_POSITION,
  type CharterWalkerSpec,
  type TrafficAndPedestrianSystem,
  type WorldPassengerActor,
} from '../traffic/trafficAndPedestrians';
import { createCommercialVehicleRig, type VehicleRig } from '../vehicles/vehicleFactory';
import { upgradePlayerVehicleRigWithGlb } from '../vehicles/vehicleModelLibrary';
import {
  createInitialVehiclePhysics,
  stepVehiclePhysics,
  type VehiclePhysicsState,
} from '../vehicles/vehiclePhysics';
import { passengersReadyToAlight, remainingSeats } from '../boarding/fareCollectionService';
import { buildLagosWorld, type LagosWorldRuntime } from '../world/worldBuilder';
import {
  createOshodiTileStreamer,
  getV5DistrictAt,
  V5_DISTRICT_LABELS,
  type OshodiTileStreamer,
} from '../world/oshodiTileStreamer';

// Module-scope scratch math objects (zero GC inside tick loop)
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _doorWorldPos = new THREE.Vector3();
const _sunPos = new THREE.Vector3();

export interface EngineCallbacks {
  onTelemetry: (snap: HUDTelemetrySnapshot) => void;
  onPassengerBoarded: (pax: ActivePassenger) => void;
  onCharterGroupBoarded: (passengers: ActivePassenger[]) => void;
  onCharterGroupAborted: (groupId: string) => void;
  onPassengerAlighted: (pax: ActivePassenger) => void;
  onVehicleDelta: (delta: {
    fuelBurned: number;
    odometerDeltaKm: number;
    wearDelta: number;
    collided: boolean;
    collisionImpact: number;
  }) => void;
  onInteractPressed: (interactable: NonNullable<HUDTelemetrySnapshot['nearbyInteractable']>) => void;
  onTogglePause: () => void;
  onToggleHub: () => void;
  onToggleBoardingDesk?: () => void;
  onToggleServiceDesk?: () => void;
  onToggleAutoShop?: () => void;
  onTogglePartsShop?: () => void;
  onIslandRestrictionEntered: () => void;
  onAgberoTriggered: (locationName: string) => void;
  onWorldTimeMinuteTick: (newMinutes: number, wrappedDay: boolean) => void;
  onAdImpressionEstimate: (
    campaignId: string,
    billboardId: string,
    impressions: number,
    videoPlays: number,
  ) => void;
}

export interface EngineExternalState {
  phase: GamePhase;
  driver: DriverCustomization;
  activeVehicle: OwnedVehicle | null;
  hiredConductor: ConductorProfile | null;
  passengers: ActivePassenger[];
  activeRoute: RoutePlan | null;
  weather: WeatherType;
  worldTimeMinutes: number;
  fuelScarcityActive: boolean;
  adCampaigns: AdCampaign[];
  settings: GameSettings;
  spectatorSessionIndex: number;
  activeCargoOriginId: string | null;
  activeCargoDestId: string | null;
  duelState: DanfoDuelSession | null;
}

export interface CollisionDiagnosticEvent {
  tick: number;
  elapsedSec: number;
  source: 'physics' | 'swept' | 'both';
  kind: string;
  obstacleId: string | null;
  speedMps: number;
  x: number;
  z: number;
  vehicleClass: VehicleClassId | null;
  v5BaseActivated: boolean;
}

export interface ClearanceTimelineEvent {
  stage: 'lane_attach' | 'place_vehicle' | 'teleport_node';
  tick: number;
  elapsedSec: number;
  rawPlayerX: number;
  rawPlayerZ: number;
  playerX: number;
  playerZ: number;
  clampedToRoadOnRestore: boolean;
  minAiDistanceBeforeM: number | null;
  minAiDistanceAfterM: number | null;
  nearestAiIdAfter: string | null;
  nearestAiKindAfter: string | null;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class LagosEngineController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private mats: MaterialLibrary;
  private roadMats: LagosRoadMaterialSet;
  private roadNetworkRuntime: LagosRoadNetworkRuntime | null = null;
  private urbanEnvRuntime: LagosUrbanEnvRuntime | null = null;
  private weatherOverride: WeatherType | null = null;
  private world: LagosWorldRuntime;
  private oshodiStreamer: OshodiTileStreamer;
  private v5BaseActivated = false;
  private overrideCam: { pos: [number, number, number]; look: [number, number, number] } | null = null;
  private lastV5District: DistrictId = 'oshodi_interchange';
  private trafficSys: TrafficAndPedestrianSystem;
  private billboards: BillboardSystem;
  private audio: LagosAudioEngine;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  // Lights
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private headlightSpot: THREE.SpotLight;
  private headlightTarget: THREE.Object3D;
  private envMapTexture: THREE.Texture | null = null;

  // Active player vehicle & characters
  private vehicleRig: VehicleRig | null = null;
  private currentVehicleClass: VehicleClassId | null = null;
  private driverRig: ArticulatedHumanRig | null = null;
  private mixamoLib: BundledMixamoLibrary | null = null;
  private mixamoDriver: LoadedMixamoCharacter | null = null;
  private ualLibrary: UniversalAnimationLibrary | null = null;
  private ualDriver: UalCharacter | null = null;
  private ualConductor: UalCharacter | null = null;
  private ualMechanics: {
    ual: UalCharacter;
    x: number;
    z: number;
    rotY: number;
    shirt: string;
    skin: string;
    role: UalRole;
    lodTier: CharacterLodTier;
  }[] = [];
  private worldNpcCrowdPool: InstancedCrowdProxyPool;
  private lastWorldNpcProxyRefreshSec = -99;
  private qualityOverride: GraphicsQuality | null = null;
  private conductorRig: ArticulatedHumanRig | null = null;
  private mixamoConductor: LoadedMixamoCharacter | null = null;
  private seatedPassengerRigs: {
    id: string;
    rig: ArticulatedHumanRig;
    mixamoRig?: LoadedMixamoCharacter;
    ual?: UalCharacter;
  }[] = [];
  private mixamoWorldNpcs: { rig: LoadedMixamoCharacter; action: AnimationActionKey; x: number; z: number }[] = [];
  private lastGearLabel = 'N';
  private gearShiftPulse = 0;
  private demoDanfoRig: VehicleRig | null = null;
  private routeGuide: THREE.Line | null = null;
  private remoteSpectatorTarget: {
    sessionId: string;
    driverName: string;
    vehicleClass: VehicleClassId;
    x: number;
    y: number;
    z: number;
    heading: number;
    speedKmh: number;
    updatedAtMs: number;
  } | null = null;
  private remoteSpectatorRig: VehicleRig | null = null;
  private remoteSpectatorClass: VehicleClassId | null = null;
  private routeGuideId: string | null = null;

  // Physics & Simulation state
  private physics: VehiclePhysicsState;
  private onFoot = false;
  // Dual driving mode & real Lagos conditions state
  private drivingMode: DrivingMode = 'self';
  private autoDriveActive = false;
  private autoDriveTargetSpeedKmh = 42;
  private autoDriveStoppedReason: string | null = null;
  private lagosDayNumber = 1;
  private calendarState: LagosCalendarState = evaluateLagosCalendar(1, 8 * 60 + 15);
  private trafficFeed: TrafficFeedSnapshot = buildSimulatedTrafficFeed({
    rushHourMultiplier: 1.0,
    weather: 'clear',
    seed: 1,
  });
  private roadDefects: RoadConditionDefect[] = evaluateRoadConditions(this.calendarState);
  private roadChallenge: RoadChallengeSession | null = null;
  private lastConditionRefreshSec = -99;
  private footPos = new THREE.Vector3(6, 0, -172);
  private footHeading = 0;
  private footWalkPhase = 0;
  private engineRunning = true;
  private headlightsOn = false;
  private wipersOn = false;
  private leftIndicator = false;
  private rightIndicator = false;
  private doorOpen = false;
  private doorOpenTimer = 0;
  private lastUnpaidDropoffNagSec = -100;
  private autoAlightedIds = new Set<string>();
  private cameraMode: CameraMode = 'chase';
  private inspectYaw = 0.65;
  private snapCameraNextFrame = true;
  private cameraShakeTrauma = 0;
  private hitstopTimer = 0;
  private conductorSpeech: string | null = null;
  private conductorSpeechTimer = 0;
  private worldTimeMinutes = 8 * 60 + 15;
  private lastRestrictionAlertSec = -99;
  private lastKekeBridgeSec = -99;
  private lastAgberoAlertSec = -99;
  private lastLowFuelBeepSec = -99;
  private laneSegments: RealRoadLaneSegment[] = [];
  private laneNetworkData: RealLaneNetworkData | null = null;
  private laneBoundaryM = OSHODI_LANE_ENFORCEMENT_BOUNDARY_M;
  private lastBoundaryAlertSec = -99;
  private lastPedHazardAlertSec = -99;
  private pedestrianHazardActive = false;
  private onDrivableRoad = true;
  private sessionCollisionCount = 0;
  private simTickCounter = 0;
  private sessionCollisionEvents: CollisionDiagnosticEvent[] = [];
  private clearanceTimeline: ClearanceTimelineEvent[] = [];
  private spawnClearanceAtAttachM: number | null = null;

  // Input state
  private heldKeys = new Set<string>();
  private touchControls = { throttle: 0, brake: 0, steer: 0 };
  private isDraggingInspect = false;
  private lastPointerX = 0;

  // Loop & lifecycle
  private extState: EngineExternalState;
  private frameId = 0;
  private disposed = false;
  private lastTimestamp = 0;
  private elapsedSec = 0;
  private lastHudEmitSec = 0;
  private frameCount = 0;
  private adaptiveScale = 1.0;
  private appliedPixelRatio = 1.0;
  private renderMsEma = 16.7;
  private frameMsEma = 16.7;
  private simMsLast = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialState: EngineExternalState,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.extState = initialState;
    this.callbacks = callbacks;
    this.worldTimeMinutes = initialState.worldTimeMinutes;
    this.isSoftwareGl = detectSoftwareWebGL();

    // Start positioned cleanly on the wide-open Oshodi Terminal 1 approach carriageway facing South (+Z)
    // (clear of both the pedestrian market stalls and Terminal 2 overhang)
    this.physics = createInitialVehiclePhysics(PLAYER_SPAWN_POSITION.x, PLAYER_SPAWN_POSITION.z, 0);

    // 1. Renderer setup with modern tone mapping & software-WebGL guard
    const initQuality: GraphicsQuality = this.isSoftwareGl
      ? 'ultra_low'
      : initialState.settings.graphicsQuality;
    const initMaxPr =
      initQuality === 'ultra_low' ? 0.85 : initQuality === 'low' ? 1.0 : initQuality === 'medium' ? 1.25 : 1.75;
    const isLowCoreHost =
      typeof navigator !== 'undefined' &&
      typeof navigator.hardwareConcurrency === 'number' &&
      navigator.hardwareConcurrency <= 4;
    this.renderer = new THREE.WebGLRenderer({
      antialias:
        !this.isSoftwareGl &&
        !isLowCoreHost &&
        initQuality !== 'low' &&
        initQuality !== 'ultra_low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    const initPr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initMaxPr);
    this.appliedPixelRatio = initPr;
    this.renderer.setPixelRatio(initPr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initQuality === 'high';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'trc-danfo-webgl-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera, RoomEnvironment PBR map & Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc2dced);
    this.scene.fog = new THREE.FogExp2(0xb8d4e8, 0.0011);

    const initFar =
      initQuality === 'ultra_low' ? 260 : initQuality === 'low' ? 320 : initQuality === 'medium' ? 460 : 620;
    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, initFar);
    this.camera.position.set(16, 9, -188);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.envMapTexture = envTex;
    this.scene.environment = initQuality === 'ultra_low' || initQuality === 'low' ? null : envTex;
    pmrem.dispose();
    this.worldNpcCrowdPool = new InstancedCrowdProxyPool(32);
    this.scene.add(this.worldNpcCrowdPool.group);

    // 3. Balanced Warm/Cool Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x8ec5ea, 0x6f5a44, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.2);
    this.sunLight.position.set(80, 120, -60);
    this.sunLight.castShadow = !this.isSoftwareGl && initQuality === 'high';
    const initShadowSize = initQuality === 'high' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 140;
    const d = initQuality === 'high' ? 60 : 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Player Vehicle Headlight Spotlight (illuminates dark Lagos night roads)
    this.headlightSpot = new THREE.SpotLight(0xfff1c9, 0, 75, Math.PI * 0.26, 0.45, 1.4);
    this.headlightTarget = new THREE.Object3D();
    this.scene.add(this.headlightSpot);
    this.scene.add(this.headlightTarget);
    this.headlightSpot.target = this.headlightTarget;

    // 4. Build Shared Materials, Living Lagos World, Traffic/Pedestrians & 3D Billboards
    this.mats = createMaterialLibrary(this.renderer);
    this.roadMats = createLagosRoadMaterialSet(
      Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.world = buildLagosWorld(this.scene, this.mats, this.isSoftwareGl);
    this.oshodiStreamer = createOshodiTileStreamer(this.scene, this.mats);
    void this.oshodiStreamer.init();
    void this.initRealLaneNetwork();
    this.trafficSys = createTrafficAndPedestrianSystem(this.scene, this.mats, this.isSoftwareGl);
    this.billboards = createBillboardSystem(
      this.scene,
      BILLBOARD_SLOTS,
      initialState.adCampaigns,
      this.mats,
      this.renderer,
    );
    this.audio = new LagosAudioEngine(initialState.settings);

    // Parked showcase Yellow Danfo at Oshodi Interchange for Title Screen vista (upgraded with real GLB!)
    this.demoDanfoRig = createCommercialVehicleRig('yellow_danfo', this.mats);
    this.demoDanfoRig.root.position.set(6.6, 0, 108);
    this.demoDanfoRig.root.rotation.y = 0.25;
    this.scene.add(this.demoDanfoRig.root);
    void upgradePlayerVehicleRigWithGlb(this.demoDanfoRig, 'yellow_danfo', () => this.disposed);

    // Sync initial player driver & vehicle
    this.rebuildDriverRig(initialState.driver);
    this.syncVehicleClass(initialState.activeVehicle?.classId || null);
    this.syncConductorRig(initialState.hiredConductor);

    // Load ONLY the Universal Animation Library (avoid duplicating 50+ redundant Mixamo FBX skeletal rigs & textures)
    void this.initUniversalAnimations();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 5. Event listeners & Parent ResizeObserver
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // 6. Start main render/simulation loop
    this.lastTimestamp = performance.now();
    this.tick();
  }

  public updateExternalState(next: EngineExternalState) {
    const prevPhase = this.extState.phase;
    const prevDriver = this.extState.driver;
    const prevVehClass = this.extState.activeVehicle?.classId || null;
    const nextVehClass = next.activeVehicle?.classId || null;
    const prevCondId = this.extState.hiredConductor?.id || null;
    const nextCondId = next.hiredConductor?.id || null;

    this.extState = next;
    if (prevPhase !== next.phase) {
      this.snapCameraNextFrame = true;
    }
    // The engine owns the running clock. React state lags by less than a minute while
    // driving; copying it back every update froze day, twilight, and night.
    if (shouldAcceptWorldClock(this.worldTimeMinutes, next.worldTimeMinutes)) {
      this.worldTimeMinutes = next.worldTimeMinutes;
    }
    this.audio.updateSettings(next.settings);

    if (
      prevDriver.gender !== next.driver.gender ||
      prevDriver.skinTone !== next.driver.skinTone ||
      prevDriver.shirtColor !== next.driver.shirtColor ||
      prevDriver.trouserColor !== next.driver.trouserColor ||
      prevDriver.hairstyle !== next.driver.hairstyle ||
      prevDriver.facialHair !== next.driver.facialHair ||
      prevDriver.build !== next.driver.build ||
      prevDriver.accessory !== next.driver.accessory
    ) {
      this.rebuildDriverRig(next.driver);
    }

    if (prevVehClass !== nextVehClass) {
      this.syncVehicleClass(nextVehClass);
    }

    if (prevCondId !== nextCondId) {
      this.syncConductorRig(next.hiredConductor);
    }

    this.syncSeatedPassengers(next.passengers);
    this.billboards.updateCampaigns(next.adCampaigns, this.lastV5District);
    this.applyGraphicsQualityProfile(this.getEffectiveQuality());

    // Auto-enable wipers during rain
    if (next.weather === 'light_rain' || next.weather === 'heavy_rain') {
      this.wipersOn = true;
    } else if (next.weather === 'clear') {
      this.wipersOn = false;
    }
  }

  private getEffectiveQuality(): GraphicsQuality {
    return this.qualityOverride ?? (this.isSoftwareGl ? 'ultra_low' : this.extState.settings.graphicsQuality);
  }

  private applyGraphicsQualityProfile(q: GraphicsQuality) {
    const maxPr = q === 'ultra_low' ? 0.85 : q === 'low' ? 1.0 : q === 'medium' ? 1.25 : 1.75;
    const minPr = q === 'ultra_low' ? 0.50 : 0.55;
    const nextPr = Math.max(minPr, Math.min(window.devicePixelRatio || 1, maxPr) * this.adaptiveScale);
    if (Math.abs(nextPr - this.appliedPixelRatio) >= 0.04) {
      this.appliedPixelRatio = nextPr;
      this.renderer.setPixelRatio(nextPr);
    }
    this.renderer.shadowMap.enabled = q === 'high';
    this.sunLight.castShadow = q === 'high';
    this.scene.environment = q === 'ultra_low' || q === 'low' ? null : this.envMapTexture;
    const nextFar = q === 'ultra_low' ? 260 : q === 'low' ? 320 : q === 'medium' ? 460 : 620;
    if (this.camera.far !== nextFar) {
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
    this.urbanEnvRuntime?.setQuality(q);
    this.worldNpcCrowdPool.setUseLambert(q === 'ultra_low' || q === 'low');
    applyPresetMaterialTier(this.scene, q);
    const allowCabinSkinned = CHARACTER_LOD_CONFIGS[q].allowCabinSkinned;
    if (this.ualDriver) {
      this.ualDriver.root.visible = allowCabinSkinned;
      if (this.driverRig) this.driverRig.root.visible = !allowCabinSkinned;
    }
    if (this.ualConductor) {
      const hasConductor = Boolean(
        this.extState.hiredConductor &&
          this.currentVehicleClass &&
          VEHICLE_SPECS[this.currentVehicleClass].requiresConductor,
      );
      this.ualConductor.root.visible = allowCabinSkinned && hasConductor;
      if (this.conductorRig) this.conductorRig.root.visible = !allowCabinSkinned && hasConductor;
    }
    for (const entry of this.seatedPassengerRigs) {
      if (entry.ual) {
        entry.ual.root.visible = allowCabinSkinned;
        entry.rig.root.visible = !allowCabinSkinned;
      }
    }
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  public setRemoteSpectatorTarget(
    target: {
      sessionId: string;
      driverName: string;
      vehicleClass: VehicleClassId;
      x: number;
      y: number;
      z: number;
      heading: number;
      speedKmh: number;
    } | null,
  ) {
    if (!target) {
      this.remoteSpectatorTarget = null;
      if (this.remoteSpectatorRig) {
        this.scene.remove(this.remoteSpectatorRig.root);
        this.remoteSpectatorRig.root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry?.dispose();
        });
        this.remoteSpectatorRig = null;
        this.remoteSpectatorClass = null;
      }
      return;
    }

    const isNewRig = !this.remoteSpectatorRig || this.remoteSpectatorClass !== target.vehicleClass;
    this.remoteSpectatorTarget = { ...target, updatedAtMs: performance.now() };
    if (isNewRig) {
      if (this.remoteSpectatorRig) {
        this.scene.remove(this.remoteSpectatorRig.root);
        this.remoteSpectatorRig.root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry?.dispose();
        });
      }
      const rig = createCommercialVehicleRig(target.vehicleClass, this.mats);
      rig.root.position.set(target.x, target.y, target.z);
      rig.root.rotation.y = target.heading;
      this.scene.add(rig.root);
      this.remoteSpectatorRig = rig;
      this.remoteSpectatorClass = target.vehicleClass;
      this.snapCameraNextFrame = true;
      void upgradePlayerVehicleRigWithGlb(rig, target.vehicleClass, () => this.disposed).catch(() => {});
    }
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'cockpit', 'passenger', 'cinematic', 'inspect'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    return next;
  }

  public triggerHorn() {
    this.audio.unlock();
    this.audio.playHorn(this.currentVehicleClass || 'yellow_danfo');
    if (this.extState.hiredConductor) {
      const phrases = this.extState.hiredConductor.catchphrases;
      this.sayConductor(phrases[Math.floor(Math.random() * phrases.length)]);
    }
  }

  public toggleEngine() {
    this.engineRunning = !this.engineRunning;
  }

  public toggleHeadlights() {
    this.headlightsOn = !this.headlightsOn;
  }

  public toggleWipers() {
    this.wipersOn = !this.wipersOn;
  }

  public toggleOnFoot() {
    if (!this.vehicleRig) return;
    if (!this.onFoot) {
      if (Math.abs(this.physics.speedMps) > 2.2) return; // Must slow down to exit
      this.onFoot = true;
      this.doorOpen = true;
      this.doorOpenTimer = 2.5;
      const offsetX = Math.cos(this.physics.heading) * -2.2;
      const offsetZ = -Math.sin(this.physics.heading) * -2.2;
      this.footPos.set(this.physics.x + offsetX, this.physics.y, this.physics.z + offsetZ);
      this.footHeading = this.physics.heading;
      this.attachDriverToVehicleOrScene();
    } else {
      const dist = Math.hypot(this.footPos.x - this.physics.x, this.footPos.z - this.physics.z);
      if (dist < 6.5) {
        this.onFoot = false;
        this.doorOpen = true;
        this.doorOpenTimer = 2.0;
        this.attachDriverToVehicleOrScene();
      }
    }
  }

  public setTouchInput(input: Partial<{ throttle: number; brake: number; steer: number }>) {
    this.touchControls = { ...this.touchControls, ...input };
  }

  private measureMinAiDistance(px: number, pz: number): {
    minDistM: number | null;
    nearestId: string | null;
    nearestKind: string | null;
  } {
    if (this.trafficSys.traffic.length === 0) {
      return { minDistM: null, nearestId: null, nearestKind: null };
    }
    let minD = Infinity;
    let nearestId: string | null = null;
    let nearestKind: string | null = null;
    for (const a of this.trafficSys.traffic) {
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < minD) {
        minD = d;
        nearestId = a.id;
        nearestKind = a.kind;
      }
    }
    return {
      minDistM: Number(minD.toFixed(2)),
      nearestId,
      nearestKind,
    };
  }

  private resolveRestoreRoadPosition(x: number, z: number): {
    x: number;
    z: number;
    clamped: boolean;
  } {
    if (this.laneSegments.length === 0 || !isWithinLaneEnforcementBoundary(x, z, this.laneBoundaryM)) {
      return { x, z, clamped: false };
    }
    const cls = this.currentVehicleClass ?? this.extState.activeVehicle?.classId ?? 'yellow_danfo';
    const halfWidth = VEHICLE_SPECS[cls].dimensions.width * 0.5;
    const clamped = clampVehicleToRoadBoundary(x, z, halfWidth, this.laneSegments);
    return { x: clamped.x, z: clamped.z, clamped: clamped.clamped };
  }

  public placeVehicle(x: number, z: number, heading: number) {
    // Resolve final mapped-carriageway position BEFORE enforcing >= 24m AI clearance so
    // off-road saved coordinates never pass clearance at a stale coordinate and snap into AI traffic.
    const resolved = this.resolveRestoreRoadPosition(x, z);
    const before = this.measureMinAiDistance(resolved.x, resolved.z);
    this.physics = createInitialVehiclePhysics(resolved.x, resolved.z, heading);
    this.footPos.set(resolved.x + 2.2, this.physics.y, resolved.z);
    this.footHeading = heading;
    this.snapCameraNextFrame = true;
    this.trafficSys.ensureSpawnClearance(resolved.x, resolved.z);
    const after = this.measureMinAiDistance(resolved.x, resolved.z);
    if (after.minDistM !== null) {
      this.spawnClearanceAtAttachM = after.minDistM;
    }
    this.clearanceTimeline.push({
      stage: 'place_vehicle',
      tick: this.simTickCounter,
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      rawPlayerX: Number(x.toFixed(2)),
      rawPlayerZ: Number(z.toFixed(2)),
      playerX: Number(resolved.x.toFixed(2)),
      playerZ: Number(resolved.z.toFixed(2)),
      clampedToRoadOnRestore: resolved.clamped,
      minAiDistanceBeforeM: before.minDistM,
      minAiDistanceAfterM: after.minDistM,
      nearestAiIdAfter: after.nearestId,
      nearestAiKindAfter: after.nearestKind,
    });
    if (this.vehicleRig) {
      this.vehicleRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
      this.vehicleRig.root.rotation.y = heading;
    }
  }

  public teleportToNode(nodeId: string) {
    const node = NODE_MAP[nodeId];
    if (!node) return;
    const rawX = node.x + 3.2;
    const rawZ = node.z + 6;
    const resolved = this.resolveRestoreRoadPosition(rawX, rawZ);
    const before = this.measureMinAiDistance(resolved.x, resolved.z);
    this.physics = createInitialVehiclePhysics(resolved.x, resolved.z, 0);
    this.footPos.set(resolved.x + 2.3, node.y, resolved.z);
    this.snapCameraNextFrame = true;
    this.trafficSys.ensureSpawnClearance(this.physics.x, this.physics.z);
    const after = this.measureMinAiDistance(this.physics.x, this.physics.z);
    this.clearanceTimeline.push({
      stage: 'teleport_node',
      tick: this.simTickCounter,
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      rawPlayerX: Number(rawX.toFixed(2)),
      rawPlayerZ: Number(rawZ.toFixed(2)),
      playerX: Number(this.physics.x.toFixed(2)),
      playerZ: Number(this.physics.z.toFixed(2)),
      clampedToRoadOnRestore: resolved.clamped,
      minAiDistanceBeforeM: before.minDistM,
      minAiDistanceAfterM: after.minDistM,
      nearestAiIdAfter: after.nearestId,
      nearestAiKindAfter: after.nearestKind,
    });
  }

  public teleportToMechanicBay(workshopId: string) {
    const mech = MECHANIC_WORKSHOPS.find((m) => m.id === workshopId);
    if (!mech) return;
    const sin = Math.sin(mech.rotationY);
    const cos = Math.cos(mech.rotationY);
    const bayX = mech.x + sin * 2.4;
    const bayZ = mech.z + cos * 2.4;
    this.physics = createInitialVehiclePhysics(bayX, bayZ, mech.rotationY);
    this.footPos.set(bayX + 2.4, 0, bayZ + 1.5);
    this.onFoot = false;
    this.snapCameraNextFrame = true;
  }

  public teleportToAutoShop(dealershipId: string) {
    const dealer = AUTO_DEALERSHIPS.find((d) => d.id === dealershipId);
    if (!dealer) return;
    const sin = Math.sin(dealer.rotationY);
    const cos = Math.cos(dealer.rotationY);
    const spotX = dealer.x + sin * 6.5;
    const spotZ = dealer.z + cos * 6.5;
    this.physics = createInitialVehiclePhysics(spotX, spotZ, dealer.rotationY);
    this.footPos.set(spotX + 2.5, 0, spotZ);
    this.snapCameraNextFrame = true;
  }

  public teleportToPartsShop(shopId: string) {
    const shop = AUTO_PARTS_SHOPS.find((p) => p.id === shopId);
    if (!shop) return;
    const sin = Math.sin(shop.rotationY);
    const cos = Math.cos(shop.rotationY);
    const spotX = shop.x + sin * 4.8;
    const spotZ = shop.z + cos * 4.8;
    this.physics = createInitialVehiclePhysics(spotX, spotZ, shop.rotationY);
    this.footPos.set(spotX + 2.2, 0, spotZ);
    this.snapCameraNextFrame = true;
  }

  public beginBoardingAtCurrentStop(): number {
    if (!this.vehicleRig || !this.extState.activeVehicle) return 0;
    const loc = findNearestLocation(this.physics.x, this.physics.z);
    const spec = VEHICLE_SPECS[this.extState.activeVehicle.classId];
    const freeSeats = remainingSeats(
      spec.capacity,
      this.extState.passengers.length,
      this.trafficSys.countWalkingToDoor(),
    );
    if (freeSeats <= 0) return 0;

    this.doorOpen = true;
    this.doorOpenTimer = 5.0;
    this.computeDoorWorldPosition();

    const boarding = this.trafficSys.beginBoardingAtNode(
      loc.nearestNode.id,
      _doorWorldPos.x,
      _doorWorldPos.z,
      freeSeats,
      !spec.prohibitedOnIslandRestricted,
    );

    if (boarding.length > 0) {
      this.audio.playDoorSlide(true);
      this.audio.playCrowdReaction('boarding_chatter');
      if (this.extState.hiredConductor) {
        this.sayConductor(
          `${this.extState.hiredConductor.nickname}: "Oya enter sharp! ${boarding[0].destinationName} straight!"`,
        );
      }
    }
    return boarding.length;
  }

  public boardSpecificPassenger(worldPassengerId: string): boolean {
    if (!this.vehicleRig || !this.extState.activeVehicle) return false;
    const spec = VEHICLE_SPECS[this.extState.activeVehicle.classId];
    if (
      remainingSeats(spec.capacity, this.extState.passengers.length, this.trafficSys.countWalkingToDoor()) <= 0
    ) {
      return false;
    }

    this.computeDoorWorldPosition();
    const actor = this.trafficSys.boardSpecificPassenger(
      worldPassengerId,
      _doorWorldPos.x,
      _doorWorldPos.z,
      !spec.prohibitedOnIslandRestricted,
    );
    if (!actor) return false;

    this.doorOpen = true;
    this.doorOpenTimer = 5.0;
    this.audio.playDoorSlide(true);
    this.audio.playCrowdReaction('boarding_chatter');
    return true;
  }

  public countWalkingToDoor(): number {
    return this.trafficSys.countWalkingToDoor();
  }

  public beginCharterBoarding(groupId: string, members: CharterWalkerSpec[]): number {
    if (!this.vehicleRig || !this.extState.activeVehicle || members.length === 0) return 0;
    const spec = VEHICLE_SPECS[this.extState.activeVehicle.classId];
    if (spec.requiresConductor && !this.extState.hiredConductor) return 0;
    if (
      members.length >
      remainingSeats(spec.capacity, this.extState.passengers.length, this.trafficSys.countWalkingToDoor())
    ) {
      return 0;
    }
    const stop = this.findNearestBusStopNode(this.physics.x, this.physics.z);
    if (!stop) return 0;
    this.doorOpen = true;
    this.doorOpenTimer = 8;
    this.computeDoorWorldPosition();
    const spawned = this.trafficSys.spawnCharterGroup(stop.id, groupId, members);
    if (spawned.length > 0) {
      this.audio.playDoorSlide(true);
      this.audio.playCrowdReaction('boarding_chatter');
      if (this.extState.hiredConductor) {
        this.sayConductor(
          `${this.extState.hiredConductor.nickname}: "Oya, una enter together! Nobody remain for outside!"`,
        );
      }
    }
    return spawned.length;
  }

  public summonCommutersAtNearestStop(): number {
    const px = this.onFoot ? this.footPos.x : this.physics.x;
    const pz = this.onFoot ? this.footPos.z : this.physics.z;
    const nearestBusStop = this.findNearestBusStopNode(px, pz);
    if (!nearestBusStop) return 0;
    this.audio.playConductorShout();
    const added = this.trafficSys.summonCommutersToNode(nearestBusStop.id, 2);
    if (added > 0) {
      this.audio.playCrowdReaction('boarding_chatter');
    }
    return added;
  }

  /** Drop paid passengers when the vehicle is stopped beside their destination. */
  public dropPaidPassengersIfAtDestination(): ActivePassenger[] {
    if (this.onFoot || !this.vehicleRig) return [];
    if (Math.abs(this.physics.speedMps) > 1.8) return [];
    const liveIds = new Set(this.extState.passengers.map((p) => p.id));
    for (const id of this.autoAlightedIds) {
      if (!liveIds.has(id)) this.autoAlightedIds.delete(id);
    }
    const stop = this.findNearestBusStopNode(this.physics.x, this.physics.z);
    if (Math.hypot(this.physics.x - stop.x, this.physics.z - stop.z) > 16) return [];
    const unpaid = this.extState.passengers.filter(
      (p) => p.destinationNodeId === stop.id && !p.farePaid,
    );
    if (unpaid.length > 0 && this.elapsedSec - this.lastUnpaidDropoffNagSec > 8) {
      this.lastUnpaidDropoffNagSec = this.elapsedSec;
      const speaker = this.extState.hiredConductor?.nickname;
      this.sayConductor(
        speaker
          ? `${speaker}: "Oga, collect fare before dem drop for ${stop.name}!"`
          : `Collect the fare before passengers drop at ${stop.name}.`,
      );
    }
    const ready = passengersReadyToAlight(this.extState.passengers, stop.id).filter(
      (p) => !this.autoAlightedIds.has(p.id),
    );
    if (ready.length === 0) return [];
    this.doorOpen = true;
    this.doorOpenTimer = 4.5;
    this.computeDoorWorldPosition();
    this.audio.playDoorSlide(true);
    for (const pax of ready) {
      this.autoAlightedIds.add(pax.id);
      this.trafficSys.spawnAlightingPassenger(_doorWorldPos.x, _doorWorldPos.z, {
        skinTone: pax.skinTone,
        shirtColor: pax.shirtColor,
        trouserColor: pax.trouserColor,
        gender: pax.gender,
      });
      this.callbacks.onPassengerAlighted(pax);
    }
    return ready;
  }

  public alightPassengersForStop(nodeId: string): ActivePassenger[] {
    const alighting = passengersReadyToAlight(this.extState.passengers, nodeId);
    if (alighting.length === 0) return [];
    this.doorOpen = true;
    this.doorOpenTimer = 4.0;
    this.computeDoorWorldPosition();
    this.audio.playDoorSlide(true);
    for (const pax of alighting) {
      this.trafficSys.spawnAlightingPassenger(_doorWorldPos.x, _doorWorldPos.z, {
        skinTone: pax.skinTone,
        shirtColor: pax.shirtColor,
        trouserColor: pax.trouserColor,
        gender: pax.gender,
      });
      this.callbacks.onPassengerAlighted(pax);
    }
    this.audio.playFareChime();
    return alighting;
  }

  public alightSpecificPassenger(passengerId: string): ActivePassenger | null {
    const pax = this.extState.passengers.find((p) => p.id === passengerId);
    if (!pax || !pax.farePaid) return null;
    this.doorOpen = true;
    this.doorOpenTimer = 3.5;
    this.computeDoorWorldPosition();
    this.audio.playDoorSlide(true);
    this.trafficSys.spawnAlightingPassenger(_doorWorldPos.x, _doorWorldPos.z, {
      skinTone: pax.skinTone,
      shirtColor: pax.shirtColor,
      trouserColor: pax.trouserColor,
      gender: pax.gender,
    });
    this.callbacks.onPassengerAlighted(pax);
    return pax;
  }

  public playTicketIssueSfx() {
    this.audio.playTicketIssue();
  }

  public playChangeCoinsSfx() {
    this.audio.playChangeCoins();
  }

  public playDoorSlideSfx(opening = true) {
    this.audio.playDoorSlide(opening);
  }

  public playConductorShoutSfx() {
    this.audio.playConductorShout();
  }

  public playCrowdReactionSfx(kind: CrowdSoundKind) {
    this.audio.playCrowdReaction(kind);
  }

  public playMechanicWrenchSfx() {
    this.audio.playMechanicWrench();
  }

  public playEngineRevTuneSfx() {
    this.audio.playEngineRevTune();
  }

  public playFuelPumpGlugSfx() {
    this.audio.playFuelPumpGlug();
  }

  public playLowFuelWarningBeepSfx() {
    this.audio.playLowFuelWarningBeep();
  }

  private findNearestBusStopNode(px: number, pz: number) {
    let best = LAGOS_ROAD_NODES[0];
    let bestDist = Infinity;
    for (const node of LAGOS_ROAD_NODES) {
      if (!node.isBusStop) continue;
      const d = Math.hypot(px - node.x, pz - node.z);
      if (d < bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  public sayConductor(line: string) {
    this.conductorSpeech = line;
    this.conductorSpeechTimer = 5.5;
  }

  public unlockAudio() {
    this.audio.unlock();
  }

  public clearInputs() {
    this.heldKeys.clear();
    this.touchControls = { throttle: 0, brake: 0, steer: 0 };
  }

  /**
   * Loads the verified bundled Mixamo FBX character & 16 animations once and upgrades
   * Player Driver, Conductor, Seated Passengers, Bus-Stop Commuters, Mechanics & Traders live.
   */
  /**
   * Loads the exported real V9 Oshodi road-and-lane network (EPSG:32631 local coords).
   * Non-fatal if missing during isolated unit tests.
   */
  private async initRealLaneNetwork() {
    try {
      let resp = await fetch('/assets/world/oshodi_v10_expanded/oshodi_ikeja_lanes_v2.json');
      if (!resp.ok) {
        resp = await fetch('/assets/world/oshodi_v9/oshodi_v9_lanes.json');
      }
      if (!resp.ok) return;
      const data = (await resp.json()) as RealLaneNetworkData;
      if (this.disposed || !Array.isArray(data?.segments)) return;
      this.laneNetworkData = data;
      this.laneSegments = data.segments;
      this.laneBoundaryM = data.cropRadiusM
        ? Math.min(data.cropRadiusM - 20, EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M)
        : OSHODI_LANE_ENFORCEMENT_BOUNDARY_M;
      // Mount full-width geometry-matched Lagos tarmac, kerbs, drainage, sidewalks, junctions & flyovers
      if (this.roadNetworkRuntime) {
        this.scene.remove(this.roadNetworkRuntime.group);
        this.roadNetworkRuntime.dispose();
        this.roadNetworkRuntime = null;
      }
      this.roadNetworkRuntime = buildLagosRoadNetworkMeshes(data, this.roadMats);
      this.scene.add(this.roadNetworkRuntime.group);
      this.oshodiStreamer.setSuppressBaseRoadRibbons(true);
      this.world.applyMappedRoadClearance(data.segments);
      if (this.urbanEnvRuntime) {
        this.scene.remove(this.urbanEnvRuntime.group);
        this.urbanEnvRuntime.dispose();
        this.urbanEnvRuntime = null;
      }
      this.urbanEnvRuntime = buildLagosUrbanEnvironment(data, { maxRadiusM: 580 });
      this.urbanEnvRuntime.setQuality(this.getEffectiveQuality());
      this.scene.add(this.urbanEnvRuntime.group);
      applyPresetMaterialTier(this.scene, this.getEffectiveQuality());
      // Merge solid roadside urban obstacles (kiosks, stalls, walls, checkpoint booths) without duplicates
      for (let i = this.world.obstacles.length - 1; i >= 0; i--) {
        if (this.world.obstacles[i].source === 'v9_structure') {
          this.world.obstacles.splice(i, 1);
        }
      }
      this.world.obstacles.push(...this.urbanEnvRuntime.obstacleBoxes);
      const rawX = this.physics.x;
      const rawZ = this.physics.z;
      const resolved =
        Math.abs(this.physics.speedMps) < 0.25
          ? this.resolveRestoreRoadPosition(rawX, rawZ)
          : { x: rawX, z: rawZ, clamped: false };
      if (resolved.clamped) {
        this.physics.x = resolved.x;
        this.physics.z = resolved.z;
        this.physics.y = getRoadElevationAt(resolved.x, resolved.z);
        if (this.vehicleRig) {
          this.vehicleRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
        }
      }
      const beforeAttach = this.measureMinAiDistance(this.physics.x, this.physics.z);
      this.trafficSys.attachLaneNetwork(data.segments, data.crossings ?? [], {
        x: this.physics.x,
        z: this.physics.z,
      });
      const afterAttach = this.measureMinAiDistance(this.physics.x, this.physics.z);
      if (afterAttach.minDistM !== null) {
        this.spawnClearanceAtAttachM = afterAttach.minDistM;
      }
      this.clearanceTimeline.push({
        stage: 'lane_attach',
        tick: this.simTickCounter,
        elapsedSec: Number(this.elapsedSec.toFixed(2)),
        rawPlayerX: Number(rawX.toFixed(2)),
        rawPlayerZ: Number(rawZ.toFixed(2)),
        playerX: Number(this.physics.x.toFixed(2)),
        playerZ: Number(this.physics.z.toFixed(2)),
        clampedToRoadOnRestore: resolved.clamped,
        minAiDistanceBeforeM: beforeAttach.minDistM,
        minAiDistanceAfterM: afterAttach.minDistM,
        nearestAiIdAfter: afterAttach.nearestId,
        nearestAiKindAfter: afterAttach.nearestKind,
      });
    } catch {
      // Non-fatal fallback to existing roadGraph
    }
  }

  private async initBundledMixamoAssets() {
    const lib = await loadBundledMixamoLibrary();
    if (!lib || this.disposed) return;
    this.mixamoLib = lib;

    // 1. Upgrade Player Driver to Mixamo skinned rig styled from DriverCustomization
    if (!this.mixamoDriver) {
      const d = this.extState.driver;
      this.mixamoDriver = instantiateMixamoCharacter(lib.sourceObject, lib.sourceReport, lib.clips, {
        primaryColor: d.shirtColor,
        accentColor: d.skinTone,
        gender: d.gender,
        build: d.build,
        hasCap: d.hairstyle === 'cap',
        hasHeadwrap: d.hairstyle === 'headwrap',
        hasSunglasses: d.accessory === 'sunglasses',
      });
      if (this.driverRig) this.driverRig.root.visible = false;
      this.attachDriverToVehicleOrScene();
      stepMixamoCharacter(this.mixamoDriver, this.onFoot || !this.vehicleRig ? 'idle' : 'sitting', 0.016, {
        inVehicle: !this.onFoot && Boolean(this.vehicleRig),
      });
    }

    // 2. Upgrade Conductor & Seated Passengers
    this.syncConductorRig(this.extState.hiredConductor);
    this.upgradeSeatedPassengersToMixamo();

    // 3. Upgrade all bus-stop waiting/hailing commuters & Agbero/LASTMA officials
    this.trafficSys.attachMixamoLibrary(lib);

    // 4. Spawn live Mixamo Workshop Mechanics & Ojota Market Trader NPCs
    this.spawnMixamoWorldNpcs(lib);
  }

  private spawnMixamoWorldNpcs(lib: BundledMixamoLibrary) {
    if (this.mixamoWorldNpcs.length > 0) return;

    // Roadside Trader & Agbero Caller right beside Ojota Motor Park (visible near start!)
    const traderSpecs: {
      x: number;
      z: number;
      rotY: number;
      action: AnimationActionKey;
      primaryColor: string;
      accentColor: string;
      gender: 'male' | 'female';
      hasHeadwrap?: boolean;
      hasCap?: boolean;
    }[] = [
      {
        x: 9.8,
        z: -169.5,
        rotY: -Math.PI * 0.6,
        action: 'gesturing',
        primaryColor: '#c2410c',
        accentColor: '#6f4328',
        gender: 'female',
        hasHeadwrap: true,
      },
      {
        x: 10.6,
        z: -175.5,
        rotY: -Math.PI * 0.5,
        action: 'waving',
        primaryColor: '#15803d',
        accentColor: '#4c2c1a',
        gender: 'male',
        hasCap: true,
      },
    ];

    for (const ts of traderSpecs) {
      const rig = instantiateMixamoCharacter(lib.sourceObject, lib.sourceReport, lib.clips, {
        primaryColor: ts.primaryColor,
        accentColor: ts.accentColor,
        gender: ts.gender,
        hasHeadwrap: ts.hasHeadwrap,
        hasCap: ts.hasCap,
      });
      rig.root.position.set(ts.x, 0, ts.z);
      rig.root.rotation.y = ts.rotY;
      this.scene.add(rig.root);
      stepMixamoCharacter(rig, ts.action, 0.016);
      this.mixamoWorldNpcs.push({ rig, action: ts.action, x: ts.x, z: ts.z });
    }
  }

  private upgradeSeatedPassengersToMixamo() {
    if (!this.mixamoLib || !this.vehicleRig) return;
    for (let i = 0; i < this.seatedPassengerRigs.length; i++) {
      const entry = this.seatedPassengerRigs[i];
      if (entry.mixamoRig) continue;
      const paxData = this.extState.passengers.find((p) => p.id === entry.id);
      if (!paxData) continue;
      const anchor =
        this.vehicleRig.passengerSeatAnchors[
          i % Math.max(1, this.vehicleRig.passengerSeatAnchors.length)
        ];
      if (!anchor) continue;
      const mRig = instantiateMixamoCharacter(
        this.mixamoLib.sourceObject,
        this.mixamoLib.sourceReport,
        this.mixamoLib.clips,
        {
          primaryColor: paxData.shirtColor,
          accentColor: paxData.skinTone,
          gender: paxData.gender,
          hasHeadwrap: paxData.gender === 'female' && i % 2 === 0,
        },
      );
      mRig.root.position.set(anchor.x, anchor.y + MIXAMO_SEATED_Y_OFFSET, anchor.z);
      mRig.root.rotation.set(0, 0, 0);
      this.vehicleRig.bodyGroup.add(mRig.root);
      entry.rig.root.visible = false;
      entry.mixamoRig = mRig;
      stepMixamoCharacter(mRig, i % 2 === 0 ? 'sitting' : 'sitting_talking', 0.016);
    }
  }

  /**
   * Attaches an uploaded Mixamo skinned character (.fbx / .glb) live as the player driver rig,
   * replacing the procedural fallback rig while preserving vehicle seats, on-foot movement, and steering IK.
   */
  public applyMixamoDriver(
    sourceObject: THREE.Object3D,
    report: MixamoInspectionReport,
    clips: Partial<Record<AnimationActionKey, THREE.AnimationClip>>,
  ) {
    if (this.mixamoDriver) {
      this.mixamoDriver.root.parent?.remove(this.mixamoDriver.root);
      this.mixamoDriver.dispose();
      this.mixamoDriver = null;
    }
    if (this.driverRig) {
      this.driverRig.root.visible = false;
    }
    const mergedClips = { ...(this.mixamoLib?.clips || {}), ...clips };
    this.mixamoDriver = instantiateMixamoCharacter(sourceObject, report, mergedClips);
    this.attachDriverToVehicleOrScene();
    stepMixamoCharacter(this.mixamoDriver, this.onFoot || !this.vehicleRig ? 'idle' : 'sitting', 0.016, {
      inVehicle: !this.onFoot && Boolean(this.vehicleRig),
    });
  }

  /**
   * Binds an animation-only Mixamo clip onto the currently active Mixamo driver rig via prefix retargeting.
   */
  public bindMixamoClipToDriver(action: AnimationActionKey, clip: THREE.AnimationClip): boolean {
    if (!this.mixamoDriver) return false;
    const retargeted = retargetClipToPrefix(clip, this.mixamoDriver.report.detectedPrefix, true);
    this.mixamoDriver.actions[action] = this.mixamoDriver.mixer.clipAction(retargeted);
    return true;
  }

  private attachDriverToVehicleOrScene() {
    const allowCabinSkinned = CHARACTER_LOD_CONFIGS[this.getEffectiveQuality()].allowCabinSkinned;
    if (this.ualDriver && allowCabinSkinned) {
      if (this.mixamoDriver) this.mixamoDriver.root.visible = false;
      if (this.driverRig) this.driverRig.root.visible = false;
      this.ualDriver.root.visible = true;
      const inCabin = !this.onFoot && Boolean(this.vehicleRig);
      this.ualDriver.root.scale.setScalar(ualFitScale(this.extState.driver.gender, inCabin ? 'cabin' : 'street'));
      if (!inCabin) {
        this.scene.add(this.ualDriver.root);
        this.ualDriver.root.position.copy(this.footPos);
        this.ualDriver.root.rotation.set(0, this.footHeading, 0);
      } else if (this.vehicleRig) {
        const anchor = this.vehicleRig.driverSeatAnchor;
        this.vehicleRig.bodyGroup.add(this.ualDriver.root);
        this.ualDriver.root.position.set(anchor.x, anchor.y, anchor.z);
        this.ualDriver.root.rotation.set(0, 0, 0);
      }
      return;
    }
    if (this.ualDriver) this.ualDriver.root.visible = false;
    if (this.mixamoDriver) {
      if (this.driverRig) this.driverRig.root.visible = false;
      if (this.onFoot || !this.vehicleRig) {
        this.scene.add(this.mixamoDriver.root);
        this.mixamoDriver.root.position.copy(this.footPos);
        this.mixamoDriver.root.rotation.set(0, this.footHeading, 0);
      } else {
        const anchor = this.vehicleRig.driverSeatAnchor;
        this.vehicleRig.bodyGroup.add(this.mixamoDriver.root);
        this.mixamoDriver.root.position.set(anchor.x, anchor.y + MIXAMO_SEATED_Y_OFFSET, anchor.z);
        this.mixamoDriver.root.rotation.set(0, 0, 0);
      }
      return;
    }
    if (!this.driverRig) return;
    this.driverRig.root.visible = true;
    if (this.onFoot || !this.vehicleRig) {
      this.scene.add(this.driverRig.root);
      this.driverRig.root.position.copy(this.footPos);
      this.driverRig.root.rotation.set(0, this.footHeading, 0);
    } else {
      this.vehicleRig.bodyGroup.add(this.driverRig.root);
      this.driverRig.root.position.copy(this.vehicleRig.driverSeatAnchor);
      this.driverRig.root.rotation.set(0, 0, 0);
    }
  }

  private mountUalDriver() {
    if (!this.ualLibrary) return;
    const driver = this.extState.driver;
    this.ualDriver?.root.parent?.remove(this.ualDriver.root);
    this.ualDriver?.dispose();
    this.ualDriver = createUalCharacter(this.ualLibrary, {
      shirt: driver.shirtColor,
      skin: driver.skinTone,
      gender: driver.gender,
      fit: this.onFoot || !this.vehicleRig ? 'street' : 'cabin',
      characterRole: 'player_driver',
      seed: driver.name || 'player_driver',
    });
    this.attachDriverToVehicleOrScene();
    this.ualDriver.play(this.onFoot || !this.vehicleRig ? 'idle' : 'driving');
  }

  private async initUniversalAnimations() {
    const lib = await loadUniversalAnimationLibrary();
    if (this.disposed) return;
    if (!lib) return;
    this.ualLibrary = lib;
    this.mountUalDriver();
    this.syncConductorRig(this.extState.hiredConductor);
    this.upgradeSeatedPassengersToUal();
    this.spawnUalMechanics();
    this.trafficSys.attachUniversalLibrary(lib);
  }

  private spawnUalMechanics() {
    if (!this.ualLibrary || this.ualMechanics.length > 0) return;
    for (const [idx, mech] of MECHANIC_WORKSHOPS.entries()) {
      const mx = mech.x - 1.8;
      const mz = mech.z + 2.4;
      const mechanic = createUalCharacter(this.ualLibrary, {
        shirt: '#1e3a8a',
        skin: '#5a3520',
        gender: 'male',
        characterRole: 'mechanic',
        seed: `mechanic_${idx}`,
      });
      mechanic.root.position.set(mx, 0, mz);
      mechanic.root.rotation.y = Math.PI * 0.4;
      mechanic.play('fixing');
      mechanic.root.visible = false;
      this.scene.add(mechanic.root);
      this.ualMechanics.push({
        ual: mechanic,
        x: mx,
        z: mz,
        rotY: Math.PI * 0.4,
        shirt: '#1e3a8a',
        skin: '#5a3520',
        role: 'fixing',
        lodTier: 'culled',
      });
    }
    // Spawn rigged Nigerian Ojota Market Traders immediately alongside Ojota Motor Park
    const ojotaTraders = [
      { x: 9.8, z: -169.5, rotY: -Math.PI * 0.6, shirt: '#c2410c', skin: '#6f4328', gender: 'female' as const, role: 'talking' as const },
      { x: 10.6, z: -175.5, rotY: -Math.PI * 0.5, shirt: '#15803d', skin: '#4c2c1a', gender: 'male' as const, role: 'hailing' as const },
    ];
    for (const [idx, tr] of ojotaTraders.entries()) {
      const trader = createUalCharacter(this.ualLibrary, {
        shirt: tr.shirt,
        skin: tr.skin,
        gender: tr.gender,
        characterRole: 'trader',
        seed: `ojota_trader_${idx}`,
      });
      trader.root.position.set(tr.x, 0, tr.z);
      trader.root.rotation.y = tr.rotY;
      trader.play(tr.role);
      trader.root.visible = false;
      this.scene.add(trader.root);
      this.ualMechanics.push({
        ual: trader,
        x: tr.x,
        z: tr.z,
        rotY: tr.rotY,
        shirt: tr.shirt,
        skin: tr.skin,
        role: tr.role,
        lodTier: 'culled',
      });
    }
    // Hide any duplicate Mixamo mannequin world NPCs once PBR Nigerian traders are live
    for (const npc of this.mixamoWorldNpcs) {
      npc.rig.root.visible = false;
    }
  }

  private upgradeSeatedPassengersToUal() {
    if (!this.ualLibrary || !this.vehicleRig) return;
    for (let i = 0; i < this.seatedPassengerRigs.length; i++) {
      const entry = this.seatedPassengerRigs[i];
      if (entry.ual) continue;
      const pax = this.extState.passengers.find((person) => person.id === entry.id);
      if (!pax) continue;
      const anchor =
        this.vehicleRig.passengerSeatAnchors[
          i % Math.max(1, this.vehicleRig.passengerSeatAnchors.length)
        ];
      if (!anchor) continue;
      const seated = createUalCharacter(this.ualLibrary, {
        shirt: pax.shirtColor,
        skin: pax.skinTone,
        gender: pax.gender,
        fit: 'cabin',
      });
      seated.root.position.set(anchor.x, anchor.y, anchor.z);
      seated.play(i % 2 === 0 ? 'sitting' : 'sitting_talking');
      this.vehicleRig.bodyGroup.add(seated.root);
      entry.rig.root.visible = false;
      if (entry.mixamoRig) entry.mixamoRig.root.visible = false;
      entry.ual = seated;
    }
  }

  private rebuildDriverRig(driver: DriverCustomization) {
    if (this.ualLibrary) {
      this.mountUalDriver();
      return;
    }
    if (this.mixamoDriver) {
      applyModularAppearanceToMixamoRig(this.mixamoDriver, {
        primaryColor: driver.shirtColor,
        accentColor: driver.skinTone,
        gender: driver.gender,
        build: driver.build,
        hasCap: driver.hairstyle === 'cap',
        hasHeadwrap: driver.hairstyle === 'headwrap',
        hasSunglasses: driver.accessory === 'sunglasses',
      });
    }
    if (this.driverRig) {
      this.driverRig.root.parent?.remove(this.driverRig.root);
      this.driverRig.dispose();
    }
    this.driverRig = createArticulatedHuman({
      gender: driver.gender,
      skinTone: driver.skinTone,
      build: driver.build,
      hairstyle: driver.hairstyle,
      facialHair: driver.facialHair,
      shirtColor: driver.shirtColor,
      trouserColor: driver.trouserColor,
      hasSunglasses: driver.accessory === 'sunglasses',
    });
    this.driverRig.root.visible = !this.mixamoDriver;
    if (this.onFoot || !this.vehicleRig) {
      this.scene.add(this.driverRig.root);
      this.driverRig.root.position.copy(this.footPos);
    } else {
      this.attachDriverToVehicle();
    }
  }

  private attachDriverToVehicle() {
    if (this.mixamoDriver && this.vehicleRig) {
      const anchor = this.vehicleRig.driverSeatAnchor;
      this.vehicleRig.bodyGroup.add(this.mixamoDriver.root);
      this.mixamoDriver.root.position.set(anchor.x, anchor.y + MIXAMO_SEATED_Y_OFFSET, anchor.z);
      this.mixamoDriver.root.rotation.set(0, 0, 0);
    }
    if (!this.driverRig || !this.vehicleRig) return;
    this.driverRig.root.visible = !this.mixamoDriver;
    this.vehicleRig.bodyGroup.add(this.driverRig.root);
    this.driverRig.root.position.copy(this.vehicleRig.driverSeatAnchor);
    this.driverRig.root.rotation.set(0, 0, 0);
  }

  private syncVehicleClass(classId: VehicleClassId | null) {
    if (this.vehicleRig) {
      if (this.ualDriver && this.ualDriver.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.add(this.ualDriver.root);
      }
      if (this.ualConductor && this.ualConductor.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.remove(this.ualConductor.root);
      }
      if (this.mixamoDriver && this.mixamoDriver.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.add(this.mixamoDriver.root);
      }
      if (this.driverRig && this.driverRig.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.add(this.driverRig.root);
      }
      if (this.mixamoConductor && this.mixamoConductor.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.remove(this.mixamoConductor.root);
      }
      if (this.conductorRig && this.conductorRig.root.parent === this.vehicleRig.bodyGroup) {
        this.scene.remove(this.conductorRig.root);
      }
      this.scene.remove(this.vehicleRig.root);
      this.vehicleRig = null;
    }

    this.currentVehicleClass = classId;
    if (!classId) {
      this.onFoot = true;
      this.attachDriverToVehicleOrScene();
      return;
    }

    const rig = createCommercialVehicleRig(classId, this.mats);
    this.vehicleRig = rig;
    this.vehicleRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
    this.vehicleRig.root.rotation.y = this.physics.heading;
    this.scene.add(this.vehicleRig.root);
    this.onFoot = false;
    this.attachDriverToVehicleOrScene();
    this.attachConductorToVehicle();
    this.syncSeatedPassengers(this.extState.passengers);

    // Upgrade player commercial vehicle chassis to its real supplied GLB model (Keke, Korope, Danfo, Transit Bus)
    void upgradePlayerVehicleRigWithGlb(rig, classId, () => this.disposed || this.vehicleRig !== rig);

    // Hide demo showcase Danfo once player owns & spawns a vehicle
    if (this.demoDanfoRig) {
      this.demoDanfoRig.root.visible = false;
    }
  }

  private syncConductorRig(conductor: ConductorProfile | null) {
    if (this.ualConductor) {
      this.ualConductor.root.parent?.remove(this.ualConductor.root);
      this.ualConductor.dispose();
      this.ualConductor = null;
    }
    if (this.mixamoConductor) {
      this.mixamoConductor.root.parent?.remove(this.mixamoConductor.root);
      this.mixamoConductor.dispose();
      this.mixamoConductor = null;
    }
    if (this.conductorRig) {
      this.conductorRig.root.parent?.remove(this.conductorRig.root);
      this.conductorRig.dispose();
      this.conductorRig = null;
    }
    if (!conductor) return;

    this.conductorRig = createArticulatedHuman({
      gender: 'male',
      skinTone: conductor.skinTone,
      shirtColor: conductor.shirtColor,
      trouserColor: conductor.trouserColor,
      hasCap: conductor.hasCap,
    });

    if (this.mixamoLib) {
      this.mixamoConductor = instantiateMixamoCharacter(
        this.mixamoLib.sourceObject,
        this.mixamoLib.sourceReport,
        this.mixamoLib.clips,
        {
          primaryColor: conductor.shirtColor,
          accentColor: conductor.skinTone,
          gender: 'male',
          hasCap: conductor.hasCap,
        },
      );
      this.conductorRig.root.visible = false;
      stepMixamoCharacter(this.mixamoConductor, 'yelling', 0.016);
    }
    if (this.ualLibrary) {
      this.ualConductor = createUalCharacter(this.ualLibrary, {
        shirt: conductor.shirtColor,
        skin: conductor.skinTone,
        gender: 'male',
        fit: 'cabin',
        characterRole: 'conductor',
        seed: conductor.name || 'conductor',
      });
      this.conductorRig.root.visible = false;
      if (this.mixamoConductor) this.mixamoConductor.root.visible = false;
      this.ualConductor.play('sitting_talking');
    }

    this.attachConductorToVehicle();
  }

  private attachConductorToVehicle() {
    if (!this.vehicleRig || !this.currentVehicleClass) return;
    const spec = VEHICLE_SPECS[this.currentVehicleClass];
    if (this.ualConductor) {
      if (!spec.requiresConductor) {
        this.ualConductor.root.visible = false;
      } else {
        this.ualConductor.root.visible = true;
        this.vehicleRig.bodyGroup.add(this.ualConductor.root);
        this.ualConductor.root.position.copy(this.vehicleRig.conductorAnchor);
        this.ualConductor.root.rotation.set(0, Math.PI * 0.45, 0);
      }
    }
    if (this.mixamoConductor) {
      if (!spec.requiresConductor || this.ualConductor) {
        this.mixamoConductor.root.visible = false;
      } else {
        this.mixamoConductor.root.visible = true;
        this.vehicleRig.bodyGroup.add(this.mixamoConductor.root);
        this.mixamoConductor.root.position.copy(this.vehicleRig.conductorAnchor);
        this.mixamoConductor.root.rotation.set(0, Math.PI * 0.45, 0);
      }
    }
    if (!this.conductorRig) return;
    if (!spec.requiresConductor || this.mixamoConductor || this.ualConductor) {
      this.conductorRig.root.visible = false;
      return;
    }
    this.conductorRig.root.visible = true;
    this.vehicleRig.bodyGroup.add(this.conductorRig.root);
    this.conductorRig.root.position.copy(this.vehicleRig.conductorAnchor);
    this.conductorRig.root.rotation.set(0, Math.PI * 0.45, 0);
  }

  private syncSeatedPassengers(passengers: ActivePassenger[]) {
    if (!this.vehicleRig) return;
    const wantedIds = new Set(passengers.map((p) => p.id));

    // Remove departed passengers
    for (let i = this.seatedPassengerRigs.length - 1; i >= 0; i--) {
      if (!wantedIds.has(this.seatedPassengerRigs[i].id)) {
        const removed = this.seatedPassengerRigs[i];
        removed.rig.root.parent?.remove(removed.rig.root);
        removed.rig.dispose();
        if (removed.mixamoRig) {
          removed.mixamoRig.root.parent?.remove(removed.mixamoRig.root);
          removed.mixamoRig.dispose();
        }
        if (removed.ual) {
          removed.ual.root.parent?.remove(removed.ual.root);
          removed.ual.dispose();
        }
        this.seatedPassengerRigs.splice(i, 1);
      }
    }

    // Add newly seated passengers visibly inside seats
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      if (this.seatedPassengerRigs.some((r) => r.id === p.id)) continue;
      const anchor =
        this.vehicleRig.passengerSeatAnchors[
          i % Math.max(1, this.vehicleRig.passengerSeatAnchors.length)
        ];
      if (!anchor) continue;
      const rig = createArticulatedHuman({
        gender: p.gender,
        skinTone: p.skinTone,
        shirtColor: p.shirtColor,
        trouserColor: p.trouserColor,
        hairstyle: p.gender === 'female' ? 'braids' : 'low_cut',
      });
      rig.root.position.copy(anchor);
      this.vehicleRig.bodyGroup.add(rig.root);

      let mixamoRig: LoadedMixamoCharacter | undefined;
      let ual: UalCharacter | undefined;
      if (this.ualLibrary) {
        ual = createUalCharacter(this.ualLibrary, {
          shirt: p.shirtColor,
          skin: p.skinTone,
          gender: p.gender,
          fit: 'cabin',
        });
        ual.root.position.set(anchor.x, anchor.y, anchor.z);
        ual.play(i % 2 === 0 ? 'sitting' : 'sitting_talking');
        this.vehicleRig.bodyGroup.add(ual.root);
        rig.root.visible = false;
      } else if (this.mixamoLib) {
        mixamoRig = instantiateMixamoCharacter(
          this.mixamoLib.sourceObject,
          this.mixamoLib.sourceReport,
          this.mixamoLib.clips,
          {
            primaryColor: p.shirtColor,
            accentColor: p.skinTone,
            gender: p.gender,
            hasHeadwrap: p.gender === 'female' && i % 2 === 0,
          },
        );
        mixamoRig.root.position.set(anchor.x, anchor.y + MIXAMO_SEATED_Y_OFFSET, anchor.z);
        mixamoRig.root.rotation.set(0, 0, 0);
        this.vehicleRig.bodyGroup.add(mixamoRig.root);
        rig.root.visible = false;
        stepMixamoCharacter(mixamoRig, i % 2 === 0 ? 'sitting' : 'sitting_talking', 0.016);
      }

      this.seatedPassengerRigs.push({ id: p.id, rig, mixamoRig, ual });
    }
  }

  private computeDoorWorldPosition() {
    if (!this.vehicleRig) {
      _doorWorldPos.copy(this.footPos);
      return;
    }
    const off = this.vehicleRig.doorEntryOffset;
    const c = Math.cos(this.physics.heading);
    const s = Math.sin(this.physics.heading);
    _doorWorldPos.set(
      this.physics.x + off.x * c + off.z * s,
      this.physics.y,
      this.physics.z - off.x * s + off.z * c,
    );
  }

  private findNearbyInteractable(): HUDTelemetrySnapshot['nearbyInteractable'] {
    const px = this.onFoot ? this.footPos.x : this.physics.x;
    const pz = this.onFoot ? this.footPos.z : this.physics.z;

    if (this.onFoot && this.vehicleRig) {
      const dVeh = Math.hypot(px - this.physics.x, pz - this.physics.z);
      if (dVeh < 6.5) {
        return {
          kind: 'vehicle',
          id: 'enter_vehicle',
          label: VEHICLE_SPECS[this.currentVehicleClass || 'keke_napep'].name,
          prompt: 'Press [F] or [E] to Enter Vehicle',
        };
      }
    }

    // Active cargo pickup/dropoff points
    if (this.extState.activeCargoOriginId) {
      const orig = NODE_MAP[this.extState.activeCargoOriginId];
      if (orig && Math.hypot(px - orig.x, pz - orig.z) < 22) {
        return {
          kind: 'cargo_pickup',
          id: orig.id,
          label: `Cargo Depot — ${orig.name}`,
          prompt: 'Press [E] to Load Commercial Cargo',
        };
      }
    }
    if (this.extState.activeCargoDestId) {
      const dest = NODE_MAP[this.extState.activeCargoDestId];
      if (dest && Math.hypot(px - dest.x, pz - dest.z) < 22) {
        return {
          kind: 'cargo_dropoff',
          id: dest.id,
          label: `Cargo Dropoff — ${dest.name}`,
          prompt: 'Press [E] to Deliver Cargo & Collect Payment',
        };
      }
    }

    // Fuel Stations
    for (const st of FUEL_STATIONS) {
      if (Math.hypot(px - st.x, pz - st.z) < 16) {
        return {
          kind: 'fuel_station',
          id: st.id,
          label: st.brand,
          prompt: `Press [E] to Refuel at ${st.brand}`,
        };
      }
    }

    // Mechanic Workshops (5 Roadside Servicing Stations)
    for (const mech of MECHANIC_WORKSHOPS) {
      if (Math.hypot(px - mech.x, pz - mech.z) < 18) {
        return {
          kind: 'mechanic',
          id: mech.id,
          label: mech.name,
          prompt: `Press [E] for Mechanic Bay at ${mech.name}`,
        };
      }
    }

    // Automobile Dealership Shops
    for (const dealer of AUTO_DEALERSHIPS) {
      if (Math.hypot(px - dealer.x, pz - dealer.z) < 18) {
        return {
          kind: 'auto_shop',
          id: dealer.id,
          label: dealer.name,
          prompt: `Press [E] to Enter ${dealer.name}`,
        };
      }
    }

    // Automobile Spare Parts Shops
    for (const pShop of AUTO_PARTS_SHOPS) {
      if (Math.hypot(px - pShop.x, pz - pShop.z) < 17) {
        return {
          kind: 'parts_shop',
          id: pShop.id,
          label: pShop.name,
          prompt: `Press [E] to Browse Parts at ${pShop.name}`,
        };
      }
    }

    // Bus Stops & Transport Parks
    for (const node of LAGOS_ROAD_NODES) {
      if (node.isBusStop && Math.hypot(px - node.x, pz - node.z) < 20) {
        return {
          kind: 'bus_stop',
          id: node.id,
          label: node.name,
          prompt: 'Press [E] to Board / Alight Passengers',
        };
      }
    }

    return null;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    // Do not hijack keyboard when typing inside an input/textarea/select
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;
    if (this.extState.phase !== 'playing' && this.extState.phase !== 'spectating') {
      return;
    }

    this.audio.unlock();

    if (!this.heldKeys.has(code)) {
      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        this.callbacks.onTogglePause();
        return;
      }
      if (code === 'Tab') {
        e.preventDefault();
        this.callbacks.onToggleHub();
        return;
      }
      if (code === 'KeyC') {
        this.cycleCameraMode();
      } else if (code === 'KeyH') {
        this.triggerHorn();
      } else if (code === 'KeyL') {
        this.toggleHeadlights();
      } else if (code === 'KeyV') {
        this.toggleWipers();
      } else if (code === 'KeyI') {
        this.toggleEngine();
      } else if (code === 'KeyQ') {
        this.leftIndicator = !this.leftIndicator;
        if (this.leftIndicator) this.rightIndicator = false;
      } else if (code === 'KeyR') {
        this.rightIndicator = !this.rightIndicator;
        if (this.rightIndicator) this.leftIndicator = false;
      } else if (code === 'KeyF') {
        this.toggleOnFoot();
      } else if (code === 'KeyB') {
        this.callbacks.onToggleBoardingDesk?.();
      } else if (code === 'KeyM') {
        this.callbacks.onToggleServiceDesk?.();
      } else if (code === 'KeyU') {
        this.callbacks.onTogglePartsShop?.();
      } else if (code === 'KeyG') {
        this.callbacks.onToggleAutoShop?.();
      } else if (code === 'KeyE') {
        const nearby = this.findNearbyInteractable();
        if (nearby) {
          if (nearby.kind === 'vehicle') this.toggleOnFoot();
          else this.callbacks.onInteractPressed(nearby);
        }
      }
    }

    this.heldKeys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private tabHidden = false;

  private onBlur = () => {
    this.heldKeys.clear();
    this.touchControls = { throttle: 0, brake: 0, steer: 0 };
    this.tabHidden = document.hidden;
    this.lastTimestamp = performance.now();
  };

  private onPointerDown = (e: PointerEvent) => {
    this.audio.unlock();
    if (this.cameraMode === 'inspect') {
      this.isDraggingInspect = true;
      this.lastPointerX = e.clientX;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingInspect) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.inspectYaw -= dx * 0.008;
  };

  private onPointerUp = () => {
    this.isDraggingInspect = false;
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedSec += dt;
    this.simTickCounter += 1;
    if (!this.tabHidden && rawDt > 0.001 && rawDt < 0.4) {
      this.frameMsEma = this.frameMsEma * 0.88 + Math.min(250, rawDt * 1000) * 0.12;
    }

    const isPaused = this.extState.phase === 'paused';
    const isPlaying = this.extState.phase === 'playing';
    const isSpectating = this.extState.phase === 'spectating';

    // Hitstop ticks down in real dt while sim physics pause briefly on heavy impact
    let simDt = isPaused || this.tabHidden ? 0 : dt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      simDt = 0;
    }

    // 1. Advance continuous world clock (1 real sec = ~1.5 Lagos minutes * timeScale)
    if (!isPaused && (isPlaying || isSpectating)) {
      const prevMin = Math.floor(this.worldTimeMinutes);
      this.worldTimeMinutes += simDt * 1.35 * this.extState.settings.timeScale;
      let wrappedDay = false;
      if (this.worldTimeMinutes >= 1440) {
        this.worldTimeMinutes -= 1440;
        wrappedDay = true;
      }
      if (Math.floor(this.worldTimeMinutes) !== prevMin || wrappedDay) {
        this.callbacks.onWorldTimeMinuteTick(this.worldTimeMinutes, wrappedDay);
      }
    }

    // 2. Apply continuous Day -> Twilight -> Night & Weather lighting
    const activeWeather = this.weatherOverride ?? this.extState.weather;
    const lightParams = evaluateWorldLighting(this.worldTimeMinutes, activeWeather);
    this.scene.background = new THREE.Color(lightParams.skyHorizonHex);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(lightParams.fogColorHex);
      this.scene.fog.density = lightParams.fogDensity;
    }
    const effQuality = this.getEffectiveQuality();
    const useNonPbrLightBoost = effQuality === 'ultra_low' || effQuality === 'low';
    this.hemiLight.color.setHex(lightParams.hemiSkyHex);
    this.hemiLight.groundColor.setHex(lightParams.hemiGroundHex);
    // Restore bright sunny Lagos sky-fill on ultra_low/low where RoomEnvironment IBL is disabled
    this.hemiLight.intensity = lightParams.hemiIntensity * (useNonPbrLightBoost ? 1.85 : 1.0);
    this.sunLight.color.setHex(lightParams.sunColorHex);
    this.sunLight.intensity = lightParams.sunIntensity * (useNonPbrLightBoost ? 1.3 : 1.0);

    const elRad = THREE.MathUtils.degToRad(lightParams.sunElevationDeg);
    const azRad = THREE.MathUtils.degToRad(lightParams.sunAzimuthDeg);
    const px = this.onFoot ? this.footPos.x : this.physics.x;
    const pz = this.onFoot ? this.footPos.z : this.physics.z;
    _sunPos.set(
      px + Math.cos(elRad) * Math.sin(azRad) * 140,
      Math.sin(elRad) * 140,
      pz + Math.cos(elRad) * Math.cos(azRad) * 140,
    );
    this.sunLight.position.copy(_sunPos);
    this.sunLight.target.position.set(px, 0, pz);
    this.sunLight.target.updateMatrixWorld();

    // Auto-recommend headlights at twilight/night
    const effectiveHeadlights = this.headlightsOn || lightParams.headlightsRecommended;

    // 3. Step Player Vehicle or On-Foot Walking
    const loc = findNearestLocation(px, pz);
    const isHeavyRain = activeWeather === 'heavy_rain';
    const isRaining = isHeavyRain || activeWeather === 'light_rain';
    const inFlood = Boolean(loc.nearestEdge.floodProne && isHeavyRain && loc.distanceToEdge < 11);
    this.roadNetworkRuntime?.updateWeather(isRaining, isHeavyRain);
    if ((effQuality !== 'ultra_low' && effQuality !== 'low') || this.frameCount % 4 === 0) {
      this.urbanEnvRuntime?.updateLighting({
        elapsedSec: this.elapsedSec,
        streetlightsIntensity: lightParams.streetlightsIntensity,
        isRaining,
      });
    }

    if (isPlaying && simDt > 0) {
      const throttleKey =
        this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : this.touchControls.throttle;
      const brakeKey =
        this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : this.touchControls.brake;
      const steerLeft = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0;
      const steerRight = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0;
      const steerVal = steerLeft - steerRight + this.touchControls.steer;
      const handbrake = this.heldKeys.has('Space');

      if (!this.onFoot && this.vehicleRig && this.extState.activeVehicle) {
        const veh = this.extState.activeVehicle;
        // Refresh seasonal calendar, honest traffic feed & road conditions every ~4 seconds
        if (this.elapsedSec - this.lastConditionRefreshSec >= 4) {
          this.lastConditionRefreshSec = this.elapsedSec;
          this.calendarState = evaluateLagosCalendar(this.lagosDayNumber, this.worldTimeMinutes);
          this.trafficFeed = buildSimulatedTrafficFeed({
            rushHourMultiplier: lightParams.rushHourMultiplier,
            weather: this.extState.weather,
            seed: this.lagosDayNumber + Math.floor(this.worldTimeMinutes / 60),
          });
          this.roadDefects = evaluateRoadConditions(this.calendarState);
        }

        const edgeDefect = getEdgeConditionImpact(loc.nearestEdge.id, this.roadDefects);
        const classDims = VEHICLE_SPECS[veh.classId].dimensions;
        // Gather ALL nearby human actors (passengers, moving alighting walkers, roadside NPCs,
        // workshop mechanics, and Ojota market traders) for forward safety corridor scan
        const nearbyPeds: HumanHazardActor[] = this.trafficSys.getActiveHumanActors(
          this.physics.x,
          this.physics.z,
          28,
        );
        for (let mIdx = 0; mIdx < this.ualMechanics.length; mIdx++) {
          const mech = this.ualMechanics[mIdx];
          if (mech.lodTier === 'culled') continue;
          const mx = mech.x;
          const mz = mech.z;
          if (Math.abs(mx - this.physics.x) <= 28 && Math.abs(mz - this.physics.z) <= 28) {
            nearbyPeds.push({
              id: `world_npc_ual_${mIdx}`,
              x: mx,
              z: mz,
              vx: 0,
              vz: 0,
              kind: 'mechanic',
            });
          }
        }
        for (let nIdx = 0; nIdx < this.mixamoWorldNpcs.length; nIdx++) {
          const npc = this.mixamoWorldNpcs[nIdx];
          if (!npc.rig.root.visible) continue;
          if (Math.abs(npc.x - this.physics.x) <= 28 && Math.abs(npc.z - this.physics.z) <= 28) {
            nearbyPeds.push({
              id: `world_npc_mix_${nIdx}`,
              x: npc.x,
              z: npc.z,
              vx: 0,
              vz: 0,
              kind: 'trader',
            });
          }
        }

        const pedHazard = evaluatePedestrianHazard({
          x: this.physics.x,
          z: this.physics.z,
          heading: this.physics.heading,
          speedMps: this.physics.speedMps,
          vehicleWidthM: classDims.width,
          vehicleLengthM: classDims.length,
          pedestrians: nearbyPeds,
        });
        this.pedestrianHazardActive = pedHazard.mustSlow || pedHazard.mustStop;

        // Compute traffic-light, lead-vehicle, and waypoint steering inputs for Auto-Drive
        const nearNode = loc.nearestNode;
        const distToLight = Math.hypot(nearNode.x - this.physics.x, nearNode.z - this.physics.z);
        const redLight =
          Boolean(nearNode.hasTrafficLight) &&
          distToLight < 22 &&
          !this.world.getTrafficSignalGreen(nearNode.id, this.elapsedSec);
        let vehicleAhead = false;
        if (this.drivingMode === 'auto' && this.autoDriveActive) {
          const pFwdX = Math.sin(this.physics.heading);
          const pFwdZ = Math.cos(this.physics.heading);
          const pRightX = -pFwdZ;
          const pRightZ = pFwdX;
          const corridorHalfW = classDims.width * 0.5 + 1.05;
          for (const ai of this.trafficSys.traffic) {
            const dx = ai.x - this.physics.x;
            const dz = ai.z - this.physics.z;
            const fwd = pFwdX * dx + pFwdZ * dz;
            if (fwd > 0 && fwd < 14) {
              const lateral = Math.abs(pRightX * dx + pRightZ * dz);
              if (lateral < corridorHalfW) {
                vehicleAhead = true;
                break;
              }
            }
          }
        }
        let autoSteer = 0;
        if (this.drivingMode === 'auto' && this.autoDriveActive) {
          let tgtX = this.physics.x + Math.sin(this.physics.heading) * 20;
          let tgtZ = this.physics.z + Math.cos(this.physics.heading) * 20;
          const rt = this.extState.activeRoute;
          if (rt && rt.nodeIds.length >= 2) {
            const nextNodeId = rt.nodeIds.find((nid) => {
              const n = NODE_MAP[nid];
              return n && Math.hypot(n.x - this.physics.x, n.z - this.physics.z) > 22;
            });
            const nObj = nextNodeId ? NODE_MAP[nextNodeId] : NODE_MAP[rt.destinationNodeId];
            if (nObj) {
              tgtX = nObj.x;
              tgtZ = nObj.z;
            }
          } else if (
            this.laneSegments.length > 0 &&
            isWithinLaneEnforcementBoundary(this.physics.x, this.physics.z, this.laneBoundaryM)
          ) {
            // Follow the mapped right-hand lane centerline smoothly when free-cruising in Auto-Drive
            const proj = projectOntoLaneNetwork(
              this.physics.x,
              this.physics.z,
              this.laneSegments,
              classDims.width * 0.5,
            );
            if (proj) {
              const fwdDot =
                Math.sin(this.physics.heading) * proj.tangentX +
                Math.cos(this.physics.heading) * proj.tangentZ;
              const laneDir: 1 | -1 = proj.segment.oneWay ? 1 : fwdDot >= 0 ? 1 : -1;
              const laneOffset = getRightHandLaneOffset(proj.segment, laneDir, 0);
              const lookAheadM = 16;
              tgtX =
                proj.closestX +
                proj.tangentX * laneDir * lookAheadM +
                proj.rightX * laneOffset;
              tgtZ =
                proj.closestZ +
                proj.tangentZ * laneDir * lookAheadM +
                proj.rightZ * laneOffset;
            }
          }
          const desiredHeading = Math.atan2(tgtX - this.physics.x, tgtZ - this.physics.z);
          let diff = desiredHeading - this.physics.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          autoSteer = Math.max(-1, Math.min(1, diff * 1.8));
        }

        const safetyControls = computeDrivingSafetyControls({
          drivingMode: this.drivingMode,
          autoDriveActive: this.autoDriveActive,
          autoDriveTargetSpeedKmh: this.autoDriveTargetSpeedKmh,
          speedMps: this.physics.speedMps,
          playerThrottle: throttleKey,
          playerBrake: brakeKey,
          playerSteer: steerVal,
          playerHandbrake: handbrake,
          pedHazard,
          edgeClosed: edgeDefect.isClosed,
          redLight,
          redLightNodeName: nearNode.name,
          vehicleAhead,
          autoSteer,
          edgeSpeedMultiplier: edgeDefect.speedMultiplier,
        });
        const effThrottle = safetyControls.throttle;
        const effBrake = safetyControls.brake;
        const effSteer = safetyControls.steer;
        const effHandbrake = safetyControls.handbrake;
        this.autoDriveStoppedReason = this.drivingMode === 'auto' ? safetyControls.stoppedReason : null;
        if (this.drivingMode === 'self' && safetyControls.mustStopApplied) {
          if (this.elapsedSec - this.lastPedHazardAlertSec > 5) {
            this.lastPedHazardAlertSec = this.elapsedSec;
            this.sayConductor(`EMERGENCY STOP! Pedestrian ${pedHazard.nearestDistanceM}m ahead!`);
          }
        }

        // Advance Lagos Road Challenge if active
        if (this.roadChallenge && this.roadChallenge.status === 'active') {
          this.roadChallenge = stepRoadChallenge({
            session: this.roadChallenge,
            playerX: this.physics.x,
            playerZ: this.physics.z,
            playerSpeedMps: this.physics.speedMps,
            dt: simDt,
          });
        }

        const prevX = this.physics.x;
        const prevZ = this.physics.z;
        this.physics = stepVehiclePhysics({
          state: this.physics,
          input: { throttle: effThrottle, brake: effBrake, steer: effSteer, handbrake: effHandbrake },
          vehicleClass: veh.classId,
          engineRunning: this.engineRunning,
          fuelLiters: veh.fuelLiters,
          engineHealth: veh.engineHealth,
          tyreHealth: veh.tyreHealth,
          brakeHealth: veh.brakeHealth,
          weather: activeWeather,
          inFloodZone: inFlood,
          potholeDensity: loc.nearestEdge.potholeDensity * edgeDefect.suspensionBounceMultiplier,
          obstacles: this.world.obstacles,
          dt: simDt,
          installedUpgrades: veh.installedUpgrades,
          worldBounds: this.laneBoundaryM > OSHODI_LANE_ENFORCEMENT_BOUNDARY_M
            ? {
                minX: -this.laneBoundaryM,
                maxX: this.laneBoundaryM,
                minZ: -this.laneBoundaryM,
                maxZ: Math.max(485, this.laneBoundaryM),
              }
            : undefined,
        });

        // Continuous swept collision check against static boxes + dynamic traffic + pedestrians
        const dynamicObs: DynamicCircleObstacle[] = [];
        for (const ai of this.trafficSys.traffic) {
          if (Math.abs(ai.x - this.physics.x) < 22 && Math.abs(ai.z - this.physics.z) < 22) {
            dynamicObs.push({
              id: ai.id,
              x: ai.x,
              z: ai.z,
              radius: ai.kind === 'bus' ? 2.15 : ai.kind === 'keke' ? 1.15 : 1.55,
              kind: 'vehicle',
            });
          }
        }
        for (const p of nearbyPeds) {
          dynamicObs.push({
            id: p.id,
            x: p.x,
            z: p.z,
            radius: 0.42,
            kind: 'pedestrian',
          });
        }
        const swept = resolveSweptVehicleCollision({
          fromX: prevX,
          fromZ: prevZ,
          toX: this.physics.x,
          toZ: this.physics.z,
          heading: this.physics.heading,
          speedMps: this.physics.speedMps,
          halfWidth: classDims.width * 0.5,
          halfLength: classDims.length * 0.5,
          staticBoxes: this.world.obstacles,
          dynamicObs,
        });
        const physCollided = this.physics.collidedThisStep;
        if (swept.collided) {
          this.physics.x = swept.x;
          this.physics.z = swept.z;
          this.physics.speedMps *= -0.18;
          this.physics.collidedThisStep = true;
          this.physics.collisionImpact = Math.max(this.physics.collisionImpact, swept.impactSpeedMps);
          this.physics.wearDelta += swept.hitKind === 'pedestrian' ? 0.5 : Math.min(3.5, swept.impactSpeedMps * 0.25);
        }
        if (this.physics.collidedThisStep) {
          this.sessionCollisionCount += 1;
          if (this.sessionCollisionEvents.length < 100) {
            this.sessionCollisionEvents.push({
              tick: this.simTickCounter,
              elapsedSec: Number(this.elapsedSec.toFixed(3)),
              source: physCollided && swept.collided ? 'both' : swept.collided ? 'swept' : 'physics',
              kind: swept.collided ? swept.hitKind : (this.physics.collisionKind ?? 'unknown'),
              obstacleId: swept.collided ? swept.hitId : (this.physics.collisionObstacleId ?? null),
              speedMps: Number(this.physics.speedMps.toFixed(3)),
              x: Number(this.physics.x.toFixed(3)),
              z: Number(this.physics.z.toFixed(3)),
              vehicleClass: this.currentVehicleClass,
              v5BaseActivated: this.v5BaseActivated,
            });
          }
        }

        // Enforce real V9 drivable carriageway bounds + divided-highway median + right-hand rules
        // strictly inside the 360-metre Oshodi enforcement boundary (OSHODI_LANE_ENFORCEMENT_BOUNDARY_M).
        const laneEnforcement = enforceMappedLaneRulesAtPosition({
          prevX,
          prevZ,
          x: this.physics.x,
          z: this.physics.z,
          heading: this.physics.heading,
          vehicleHalfWidthM: classDims.width * 0.5,
          segments: this.laneSegments,
          boundaryM: this.laneBoundaryM,
        });
        this.onDrivableRoad = laneEnforcement.onRoad;
        if (laneEnforcement.enforcementActive) {
          this.physics.x = laneEnforcement.x;
          this.physics.z = laneEnforcement.z;
          this.physics.speedMps *= laneEnforcement.speedFactor;
          if (laneEnforcement.clamped && this.elapsedSec - this.lastBoundaryAlertSec > 7) {
            this.lastBoundaryAlertSec = this.elapsedSec;
            this.sayConductor('Keep inside the carriageway — no driving on pavement or market aisles!');
          } else if (
            (laneEnforcement.wrongWay || laneEnforcement.oncomingDrift) &&
            this.elapsedSec - this.lastBoundaryAlertSec > 7
          ) {
            this.lastBoundaryAlertSec = this.elapsedSec;
            this.sayConductor(
              laneEnforcement.wrongWay
                ? 'Wrong way on one-way road! Turn around safely.'
                : 'Keep right — moving back out of oncoming lane!',
            );
          }
        }

        const kekeEscape =
          veh.classId === 'keke_napep'
            ? kekeBridgeEscapePoint(this.physics.x, this.physics.z)
            : null;
        if (kekeEscape) {
          this.physics.x = kekeEscape.x;
          this.physics.z = kekeEscape.z;
          this.physics.y = getRoadElevationAt(kekeEscape.x, kekeEscape.z);
          this.physics.speedMps = 0;
          if (this.elapsedSec - this.lastKekeBridgeSec > 8) {
            this.lastKekeBridgeSec = this.elapsedSec;
            this.sayConductor('Keke no fit enter Third Mainland or Carter. Stay on the mainland streets.');
          }
        }

        const classSpec = VEHICLE_SPECS[veh.classId];
        const barrier = resolveIslandBarrier({
          x: this.physics.x,
          z: this.physics.z,
          prohibited: classSpec.prohibitedOnIslandRestricted,
        });
        if (barrier.blocked) {
          this.physics.z = barrier.z;
          this.physics.y = getRoadElevationAt(this.physics.x, barrier.z);
          this.physics.speedMps = 0;
          if (this.elapsedSec - this.lastRestrictionAlertSec > 20) {
            this.lastRestrictionAlertSec = this.elapsedSec;
            this.callbacks.onIslandRestrictionEntered();
          }
        }

        // Apply transforms, suspension pitch/roll, wheel spin, steering wheel & wipers
        this.vehicleRig.root.position.set(this.physics.x, this.physics.y, this.physics.z);
        this.vehicleRig.root.rotation.y = this.physics.heading;
        this.vehicleRig.bodyGroup.position.y = this.physics.suspensionBounceY;
        this.vehicleRig.bodyGroup.rotation.x = this.physics.pitchRad;
        this.vehicleRig.bodyGroup.rotation.z = this.physics.rollRad;

        for (const w of this.vehicleRig.wheels) {
          w.rotation.x = this.physics.wheelSpinRad;
        }
        for (const p of this.vehicleRig.frontWheelPivots) {
          p.rotation.y = this.physics.steerAngle;
        }
        this.vehicleRig.steeringWheel.rotation.z = -this.physics.steerAngle * 2.4;

        // Sliding door smooth motion
        if (this.vehicleRig.slidingDoor && this.vehicleRig.slidingDoorClosedZ !== undefined) {
          const targetZ = this.doorOpen
            ? this.vehicleRig.slidingDoorClosedZ - 0.85
            : this.vehicleRig.slidingDoorClosedZ;
          this.vehicleRig.slidingDoor.position.z +=
            (targetZ - this.vehicleRig.slidingDoor.position.z) * Math.min(1, 6 * simDt);
        }

        // Animated wipers
        for (const wiper of this.vehicleRig.wipers) {
          wiper.rotation.z = this.wipersOn ? Math.sin(this.elapsedSec * 7.5) * 0.65 : 0;
        }

        // Lights state
        for (const m of this.vehicleRig.headlightMeshes) {
          m.material = effectiveHeadlights ? this.mats.headlightOn : this.mats.headlightOff;
        }
        for (const m of this.vehicleRig.brakeLightMeshes) {
          m.material =
            brakeKey > 0.1 || handbrake ? this.mats.taillightBrake : this.mats.taillightNormal;
        }

        // Real spotlight headlight illumination cone at night/twilight
        if (effectiveHeadlights && (lightParams.timePhase === 'night' || lightParams.timePhase === 'twilight')) {
          _forwardVec.set(Math.sin(this.physics.heading), 0, Math.cos(this.physics.heading));
          this.headlightSpot.position.set(
            this.physics.x + _forwardVec.x * 2.2,
            this.physics.y + 1.35,
            this.physics.z + _forwardVec.z * 2.2,
          );
          this.headlightTarget.position.set(
            this.physics.x + _forwardVec.x * 28,
            this.physics.y,
            this.physics.z + _forwardVec.z * 28,
          );
          this.headlightSpot.intensity = lightParams.timePhase === 'night' ? 18 : 7;
        } else {
          this.headlightSpot.intensity = 0;
        }

        // Trigger procedural gear-shift pulse whenever transmission gear changes
        if (this.physics.gear !== this.lastGearLabel) {
          this.lastGearLabel = this.physics.gear;
          this.gearShiftPulse = 1.0;
        } else if (this.gearShiftPulse > 0) {
          this.gearShiftPulse = Math.max(0, this.gearShiftPulse - simDt * 3.5);
        }

        // Animate driver hands on steering wheel + seated passengers + conductor calling
        if (this.ualDriver) {
          this.ualDriver.play('driving');
          this.ualDriver.update(simDt);
        } else if (this.mixamoDriver) {
          stepMixamoCharacter(this.mixamoDriver, 'sitting', simDt, {
            steerInput: this.physics.steerAngle * 2,
            inVehicle: true,
            gearShiftPulse: this.gearShiftPulse,
          });
        } else if (this.driverRig) {
          updateHumanAnimation(this.driverRig, 'seated_driving', this.elapsedSec, this.physics.steerAngle * 2);
        }
        if (this.ualConductor && this.ualConductor.root.visible) {
          this.ualConductor.play(this.doorOpen || Math.abs(this.physics.speedMps) < 4 ? 'sitting_talking' : 'sitting');
          this.ualConductor.update(simDt);
        } else if (this.mixamoConductor && this.mixamoConductor.root.visible) {
          const condAction: AnimationActionKey =
            this.doorOpen ? 'beckoning' : Math.abs(this.physics.speedMps) < 4 ? 'yelling' : 'standing';
          stepMixamoCharacter(this.mixamoConductor, condAction, simDt);
        } else if (this.conductorRig && this.conductorRig.root.visible) {
          const condState =
            Math.abs(this.physics.speedMps) < 4 || this.doorOpen ? 'conductor_calling' : 'standing_idle';
          updateHumanAnimation(this.conductorRig, condState, this.elapsedSec);
        }
        for (let i = 0; i < this.seatedPassengerRigs.length; i++) {
          const entry = this.seatedPassengerRigs[i];
          if (entry.ual) {
            entry.ual.play(i % 2 === 0 ? 'sitting' : 'sitting_talking');
            entry.ual.update(simDt);
          } else if (entry.mixamoRig) {
            stepMixamoCharacter(entry.mixamoRig, i % 2 === 0 ? 'sitting' : 'sitting_talking', simDt);
          } else {
            updateHumanAnimation(entry.rig, 'seated_passenger', this.elapsedSec + i);
          }
        }

        // Impact hitstop & camera shake on collision
        if (this.physics.collidedThisStep && this.physics.collisionImpact > 2.8) {
          this.cameraShakeTrauma = Math.min(1, this.cameraShakeTrauma + this.physics.collisionImpact * 0.08);
          this.hitstopTimer = 0.04;
          this.audio.playCollisionThud(this.physics.collisionImpact * 0.12);
        }

        // Report fuel/wear/distance to authoritative React state
        if (
          this.physics.fuelBurnedLiters > 0 ||
          this.physics.distanceDeltaKm > 0 ||
          this.physics.collidedThisStep
        ) {
          this.callbacks.onVehicleDelta({
            fuelBurned: this.physics.fuelBurnedLiters,
            odometerDeltaKm: this.physics.distanceDeltaKm,
            wearDelta: this.physics.wearDelta,
            collided: this.physics.collidedThisStep,
            collisionImpact: this.physics.collisionImpact,
          });
        }

        // Contextual Agbero interaction when slowing down at major mainland parks
        if (
          loc.nearestNode.hasAgbero &&
          Math.hypot(this.physics.x - loc.nearestNode.x, this.physics.z - loc.nearestNode.z) < 16 &&
          Math.abs(this.physics.speedMps) < 2.5 &&
          this.elapsedSec - this.lastAgberoAlertSec > 55
        ) {
          this.lastAgberoAlertSec = this.elapsedSec;
          this.callbacks.onAgberoTriggered(loc.nearestNode.name);
        }
      } else if (this.onFoot && (this.driverRig || this.mixamoDriver || this.ualDriver)) {
        // Walking outside the vehicle!
        const moveFwd = throttleKey - brakeKey;
        const turn = steerVal;
        this.footHeading += turn * 2.4 * simDt;
        const walkSpeed = this.heldKeys.has('ShiftLeft') ? 6.2 : 3.2;
        if (Math.abs(moveFwd) > 0.05) {
          this.footPos.x += Math.sin(this.footHeading) * moveFwd * walkSpeed * simDt;
          this.footPos.z += Math.cos(this.footHeading) * moveFwd * walkSpeed * simDt;
          this.footPos.y = getRoadElevationAt(this.footPos.x, this.footPos.z);
          this.footWalkPhase += simDt * (walkSpeed > 4 ? 11 : 7);
          if (this.ualDriver) {
            this.ualDriver.play(walkSpeed > 4 ? 'running' : 'walking');
            this.ualDriver.update(simDt);
          } else if (this.mixamoDriver) {
            stepMixamoCharacter(this.mixamoDriver, walkSpeed > 4 ? 'running' : 'walking', simDt);
          } else if (this.driverRig) {
            updateHumanAnimation(
              this.driverRig,
              walkSpeed > 4 ? 'running' : 'walking',
              this.footWalkPhase,
            );
          }
        } else if (this.ualDriver) {
          this.ualDriver.play('idle');
          this.ualDriver.update(simDt);
        } else if (this.mixamoDriver) {
          stepMixamoCharacter(this.mixamoDriver, 'idle', simDt);
        } else if (this.driverRig) {
          updateHumanAnimation(this.driverRig, 'standing_idle', this.elapsedSec);
        }
        const activeRoot = this.ualDriver
          ? this.ualDriver.root
          : this.mixamoDriver
            ? this.mixamoDriver.root
            : this.driverRig!.root;
        activeRoot.position.copy(this.footPos);
        activeRoot.rotation.y = this.footHeading;
      }

      if (this.doorOpenTimer > 0) {
        this.doorOpenTimer -= simDt;
        if (this.doorOpenTimer <= 0) this.doorOpen = false;
      }
      if (this.conductorSpeechTimer > 0) {
        this.conductorSpeechTimer -= simDt;
        if (this.conductorSpeechTimer <= 0) this.conductorSpeech = null;
      }
    }

    this.syncRouteGuide();
    if (isPlaying) this.dropPaidPassengersIfAtDestination();

    // 4. Update Lagos World (Lagoon canoes, traffic lights, wet asphalt, flood puddles, rain)
    const activeQuality: GraphicsQuality = this.getEffectiveQuality();
    this.world.update({
      elapsedSec: this.elapsedSec,
      dt: simDt,
      playerX: px,
      playerZ: pz,
      streetlightsIntensity: lightParams.streetlightsIntensity,
      isRaining,
      isHeavyRain,
      roadRoughness: isHeavyRain ? 0.16 : isRaining ? 0.3 : 0.85,
      quality: activeQuality,
    });

    // 5. Update Traffic AI & Walking Bus-Stop Passengers (with distance-based Character LOD)
    this.computeDoorWorldPosition();
    this.trafficSys.tick({
      dt: simDt,
      elapsedSec: this.elapsedSec,
      playerX: px,
      playerZ: pz,
      playerSpeedMps: this.physics.speedMps,
      doorWorldX: _doorWorldPos.x,
      doorWorldZ: _doorWorldPos.z,
      trafficDensity: this.extState.settings.trafficDensity,
      rushHourMultiplier: lightParams.rushHourMultiplier,
      quality: activeQuality,
      isGreenAtNode: (nodeId, t) => this.world.getTrafficSignalGreen(nodeId, t),
      onPassengerReachedDoor: (actor: WorldPassengerActor) => {
        this.audio.playCrowdReaction('boarding_chatter');
        const boarded: ActivePassenger = {
          id: `${actor.id}_${Date.now().toString(36)}`,
          name: actor.name,
          archetype: actor.archetype,
          originNodeId: actor.nodeId,
          destinationNodeId: actor.destinationNodeId,
          destinationName: actor.destinationName,
          fareNaira: actor.fareNaira,
          farePaid: false,
          tenderedNaira: actor.tenderedNaira,
          mood: 'calm',
          seatIndex: this.extState.passengers.length,
          state: 'seated',
          patience: actor.patience,
          skinTone: actor.skinTone,
          shirtColor: actor.shirtColor,
          trouserColor: actor.trouserColor,
          gender: actor.gender,
        };
        this.callbacks.onPassengerBoarded(boarded);
      },
      onCharterGroupBoarded: (members) => {
        const boarded = members.map((actor, index) => ({
          id: actor.id,
          name: actor.name,
          archetype: actor.archetype,
          originNodeId: actor.nodeId,
          destinationNodeId: actor.destinationNodeId,
          destinationName: actor.destinationName,
          fareNaira: actor.fareNaira,
          farePaid: true,
          tenderedNaira: actor.fareNaira,
          mood: 'calm' as const,
          seatIndex: this.extState.passengers.length + index,
          state: 'seated' as const,
          patience: actor.patience,
          groupId: actor.groupId,
          skinTone: actor.skinTone,
          shirtColor: actor.shirtColor,
          trouserColor: actor.trouserColor,
          gender: actor.gender,
        }));
        this.callbacks.onCharterGroupBoarded(boarded);
      },
      onCharterGroupAborted: (groupId) => {
        this.callbacks.onCharterGroupAborted(groupId);
      },
    });

    // 5b. Step Workshop Mechanics & Ojota Traders with distance-based Character LOD & GPU instanced proxies
    const lodCfg = CHARACTER_LOD_CONFIGS[activeQuality];
    let mechSkinnedSlots = Math.min(2, lodCfg.maxActiveSkinnedActors);
    const mechProxies: CrowdProxyEntry[] = [];
    for (const m of this.ualMechanics) {
      const dist = Math.hypot(px - m.x, pz - m.z);
      const tier = resolveCharacterLodTier({
        distanceM: dist,
        prevTier: m.lodTier,
        quality: activeQuality,
        hasSkinnedRig: true,
        skinnedSlotsRemaining: mechSkinnedSlots,
      });
      m.lodTier = tier;
      if (tier === 'near_skinned') {
        mechSkinnedSlots = Math.max(0, mechSkinnedSlots - 1);
        m.ual.root.visible = true;
        m.ual.play(m.role);
        m.ual.update(simDt);
      } else if (tier === 'medium_rig' || tier === 'far_proxy') {
        m.ual.root.visible = false;
        mechProxies.push({ x: m.x, z: m.z, heading: m.rotY, shirtHex: m.shirt, skinHex: m.skin });
      } else {
        m.ual.root.visible = false;
      }
    }
    const npcAnimRadius = activeQuality === 'ultra_low' ? 0 : activeQuality === 'low' ? 32 : activeQuality === 'medium' ? 56 : 85;
    for (const npc of this.mixamoWorldNpcs) {
      const dist = Math.hypot(px - npc.x, pz - npc.z);
      if (activeQuality === 'ultra_low') {
        // Keep 0 SkinnedMeshes on ultra_low while preserving Ojota traders as instanced silhouettes
        npc.rig.root.visible = false;
        if (dist <= CHARACTER_LOD_CONFIGS.ultra_low.farProxyM) {
          mechProxies.push({ x: npc.x, z: npc.z, heading: npc.rig.root.rotation.y, shirtHex: '#c2410c', skinHex: '#5a3520' });
        }
      } else {
        npc.rig.root.visible = dist <= CHARACTER_LOD_CONFIGS[activeQuality].mediumRigM + 10;
        if (npc.rig.root.visible && dist < npcAnimRadius) {
          stepMixamoCharacter(npc.rig, npc.action, simDt);
        }
      }
    }
    if (
      this.elapsedSec - this.lastWorldNpcProxyRefreshSec >= lodCfg.proxyRefreshSec ||
      mechProxies.length !== this.worldNpcCrowdPool.getActiveCount()
    ) {
      this.worldNpcCrowdPool.updateEntries(mechProxies);
      this.lastWorldNpcProxyRefreshSec = this.elapsedSec;
    }
    // Keep newly streamed V9 tiles / vehicles on Lambert shading when ultra_low or low is active
    if (
      (activeQuality === 'ultra_low' || activeQuality === 'low') &&
      this.frameCount % 60 === 0
    ) {
      applyPresetMaterialTier(this.scene, activeQuality);
      syncCachedLambertMaterials();
    }

    // 6. Stream Oshodi V5 spatial tiles & update district-targeted 3D Billboards
    this.oshodiStreamer.tick({
      playerX: px,
      playerZ: pz,
      camera: this.camera,
      quality: activeQuality,
    });
    const streamerStats = this.oshodiStreamer.getStats();
    if (streamerStats.baseLoaded && !this.v5BaseActivated) {
      this.v5BaseActivated = true;
      this.world.setV5BaseActive(true);
    }
    const currentV5District = getV5DistrictAt(px, pz);
    if (currentV5District !== this.lastV5District) {
      this.lastV5District = currentV5District;
      this.billboards.updateCampaigns(this.extState.adCampaigns, currentV5District);
    }

    if ((activeQuality !== 'ultra_low' && activeQuality !== 'low') || this.frameCount % (activeQuality === 'ultra_low' ? 6 : 3) === 0) {
      this.billboards.tick({
        elapsedSec: this.elapsedSec,
        dt: simDt,
        playerX: px,
        playerZ: pz,
        playerSpeedKmh: Math.abs(this.physics.speedMps) * 3.6,
        billboardEmissive: lightParams.billboardEmissive,
        timePhase: lightParams.timePhase,
        trafficDensity: this.extState.settings.trafficDensity,
        onImpressionEstimate: (campaignId, billboardId, impressions, videoPlays) => {
          this.callbacks.onAdImpressionEstimate(campaignId, billboardId, impressions, videoPlays);
        },
      });
    }

    // 7. Update Procedural Audio
    this.audio.updateContinuous({
      engineRunning: this.engineRunning && !this.onFoot && Boolean(this.extState.activeVehicle),
      rpmRatio: this.physics.rpmRatio,
      vehicleClass: this.currentVehicleClass || 'keke_napep',
      weather: this.extState.weather,
      paused: !isPlaying,
    });

    // 8. Smooth Exponentially-Damped Camera Rig (and remote multiplayer spectator interpolation)
    if (isSpectating && this.remoteSpectatorTarget && this.remoteSpectatorRig) {
      const t = this.remoteSpectatorTarget;
      const ageSec = Math.min(0.6, Math.max(0, (performance.now() - t.updatedAtMs) / 1000));
      const speedMps = t.speedKmh / 3.6;
      const predX = t.x + Math.sin(t.heading) * speedMps * ageSec;
      const predZ = t.z + Math.cos(t.heading) * speedMps * ageSec;
      const alpha = 1 - Math.exp(-10 * dt);
      this.remoteSpectatorRig.root.position.x = THREE.MathUtils.lerp(
        this.remoteSpectatorRig.root.position.x,
        predX,
        alpha,
      );
      this.remoteSpectatorRig.root.position.y = THREE.MathUtils.lerp(
        this.remoteSpectatorRig.root.position.y,
        t.y,
        alpha,
      );
      this.remoteSpectatorRig.root.position.z = THREE.MathUtils.lerp(
        this.remoteSpectatorRig.root.position.z,
        predZ,
        alpha,
      );
      let diff = t.heading - this.remoteSpectatorRig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.remoteSpectatorRig.root.rotation.y += diff * alpha;
    }

    this.updateCamera(dt);

    // 8b. Update 200m spatial road-cell & urban-environment LOD visibility against active camera frustum
    const visFocusX =
      isSpectating && this.remoteSpectatorTarget ? this.remoteSpectatorTarget.x : px;
    const visFocusZ =
      isSpectating && this.remoteSpectatorTarget ? this.remoteSpectatorTarget.z : pz;
    this.roadNetworkRuntime?.updateVisibility({
      playerX: visFocusX,
      playerZ: visFocusZ,
      camera: this.camera,
      quality: activeQuality,
    });
    this.urbanEnvRuntime?.updateVisibility({
      playerX: visFocusX,
      playerZ: visFocusZ,
      camera: this.camera,
      quality: activeQuality,
    });

    // 9. Render Scene & Adaptive Dynamic Resolution Scaling
    this.frameCount += 1;
    const tRenderStart = performance.now();
    this.simMsLast = tRenderStart - now;
    this.renderer.render(this.scene, this.camera);
    const renderMs = performance.now() - tRenderStart;
    this.renderMsEma = this.renderMsEma * 0.88 + renderMs * 0.12;

    if (!this.isSoftwareGl && this.frameCount > 18 && this.frameCount % 12 === 0) {
      const floorScale =
        activeQuality === 'ultra_low' ? 0.50 : activeQuality === 'low' ? 0.58 : activeQuality === 'medium' ? 0.72 : 0.85;
      let nextScale = this.adaptiveScale;
      if (this.frameMsEma > 38 && nextScale > floorScale) {
        nextScale = Math.max(floorScale, Number((nextScale - 0.10).toFixed(2)));
      } else if (this.frameMsEma < 20 && nextScale < 1.0) {
        nextScale = Math.min(1.0, Number((nextScale + 0.05).toFixed(2)));
      }
      if (Math.abs(nextScale - this.adaptiveScale) >= 0.04) {
        this.adaptiveScale = nextScale;
        const maxPr =
          activeQuality === 'ultra_low' ? 0.85 : activeQuality === 'low' ? 1.0 : activeQuality === 'medium' ? 1.25 : 1.75;
        const minPr = activeQuality === 'ultra_low' ? 0.50 : 0.55;
        const targetPr = Math.max(minPr, Math.min(window.devicePixelRatio || 1, maxPr) * nextScale);
        this.appliedPixelRatio = targetPr;
        this.renderer.setPixelRatio(targetPr);
      }
    }

    if (typeof window !== 'undefined' && this.elapsedSec - this.lastHudEmitSec >= 0.12) {
      const stats = this.oshodiStreamer.getStats();
      const win = window as unknown as Record<string, unknown>;
      win.__danfoPerf = {
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        simMs: Number(this.simMsLast.toFixed(1)),
        renderMs: Number(renderMs.toFixed(1)),
        renderMsEma: Number(this.renderMsEma.toFixed(1)),
        frameMsEma: Number(this.frameMsEma.toFixed(1)),
        tickMs: Number((performance.now() - now).toFixed(1)),
        quality: activeQuality,
        pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
        adaptiveScale: this.adaptiveScale,
        canvasWidth: this.renderer.domElement.width,
        canvasHeight: this.renderer.domElement.height,
        shadowEnabled: this.renderer.shadowMap.enabled,
        ...stats,
      };
      if (!win.__danfoInspect) {
        win.__danfoInspect = () => {
          let visibleMeshCount = 0;
          let visibleBuildingCount = 0;
          let skinnedMeshCount = 0;
          const groupMeshCounts: Record<string, number> = {
            road: 0,
            urban: 0,
            tile: 0,
            billboard: 0,
            traffic: 0,
            crowdProxy: 0,
            suppliedProp: 0,
            other: 0,
          };
          const bucketTriangles: Record<string, number> = {
            road: 0,
            urban: 0,
            tileBase: 0,
            tileLod0: 0,
            tileLod1: 0,
            billboard: 0,
            traffic: 0,
            crowdProxy: 0,
            playerVehicle: 0,
            other: 0,
          };
          this.scene.traverseVisible((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              visibleMeshCount += 1;
              if ((obj as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount += 1;
              if (obj.name.includes('Bldg') || obj.name.includes('Terminal')) {
                visibleBuildingCount += 1;
              }
              const geo = m.geometry;
              const perTris = geo?.index
                ? geo.index.count / 3
                : (geo?.getAttribute('position')?.count ?? 0) / 3;
              const instCount = (m as THREE.InstancedMesh).isInstancedMesh
                ? (m as THREE.InstancedMesh).count
                : 1;
              const tris = Math.round(perTris * instCount);
              let cur: THREE.Object3D | null = obj;
              let bucket = 'other';
              let triBucket = 'other';
              while (cur) {
                const nm = cur.name || '';
                if (nm.includes('LagosRealTarmacRoadNetwork') || nm.includes('LagosRoadNetwork')) { bucket = 'road'; triBucket = 'road'; break; }
                if (nm.includes('LagosUrbanEnvironment')) { bucket = 'urban'; triBucket = 'urban'; break; }
                if (nm.includes('LOD1Proxy')) { bucket = 'tile'; triBucket = 'tileLod1'; break; }
                if (nm.includes('Tile_')) { bucket = 'tile'; triBucket = 'tileLod0'; break; }
                if (nm.includes('OshodiBaseBatched') || nm.includes('OshodiBaseLod1Batched') || nm.includes('OshodiV5')) { bucket = 'tile'; triBucket = 'tileBase'; break; }
                if (nm.includes('InstancedCrowdProxies') || nm.includes('MediumArticulatedCrowd')) { bucket = 'crowdProxy'; triBucket = 'crowdProxy'; break; }
                if (nm.includes('Billboard')) { bucket = 'billboard'; triBucket = 'billboard'; break; }
                if (cur === this.vehicleRig?.root) { bucket = 'other'; triBucket = 'playerVehicle'; break; }
                if (nm.includes('Traffic') || nm.includes('Pedestrian')) { bucket = 'traffic'; triBucket = 'traffic'; break; }
                if (cur.userData?.__trcGlbVehicle) { bucket = 'traffic'; triBucket = 'traffic'; break; }
                if (nm.includes('Supplied') || nm.includes('surulere') || nm.includes('garage')) { bucket = 'suppliedProp'; triBucket = 'other'; break; }
                cur = cur.parent;
              }
              groupMeshCounts[bucket] += 1;
              bucketTriangles[triBucket] += tris;
            }
          });
          const s = this.oshodiStreamer.getStats();
          const pPos = this.onFoot
            ? [this.footPos.x, this.footPos.y, this.footPos.z]
            : [this.physics.x, this.physics.y, this.physics.z];
          let distToV5 = 0;
          if (s.v5Bbox) {
            const dx = Math.max(s.v5Bbox[0] - pPos[0], 0, pPos[0] - s.v5Bbox[3]);
            const dy = Math.max(s.v5Bbox[1] - pPos[1], 0, pPos[1] - s.v5Bbox[4]);
            const dz = Math.max(s.v5Bbox[2] - pPos[2], 0, pPos[2] - s.v5Bbox[5]);
            distToV5 = Number(Math.hypot(dx, dy, dz).toFixed(2));
          }
          return {
            loadedGlbCount: (s.baseLoaded ? 1 : 0) + s.activeTiles,
            loadedBuildingTileCount: s.activeTiles,
            visibleMeshCount,
            visibleBuildingCount,
            skinnedMeshCount,
            graphicsQuality: this.getEffectiveQuality(),
            characterLodStats: {
              ...this.trafficSys.getCharacterLodStats(),
              worldNpcCrowdProxies: this.worldNpcCrowdPool.getActiveCount(),
            },
            groupMeshCounts,
            bucketTriangles,
            adaptiveScale: this.adaptiveScale,
            pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
            canvasSize: [this.renderer.domElement.width, this.renderer.domElement.height],
            simMs: Number(this.simMsLast.toFixed(1)),
            renderMsEma: Number(this.renderMsEma.toFixed(1)),
            frameMsEma: Number(this.frameMsEma.toFixed(1)),
            totalRenderedTriangles: this.renderer.info.render.triangles,
            activeCameraPosition: [
              Number(this.camera.position.x.toFixed(2)),
              Number(this.camera.position.y.toFixed(2)),
              Number(this.camera.position.z.toFixed(2)),
            ],
            playerWorldPosition: pPos.map((v) => Number(v.toFixed(2))),
            v5WorldBoundingBox: s.v5Bbox,
            distanceBetweenPlayerAndV5World: distToV5,
            webglDrawCalls: this.renderer.info.render.calls,
            cameraFar: this.camera.far,
            baseLoaded: s.baseLoaded,
            baseLod1Loaded: s.baseLod1Loaded,
            activeBaseLod: s.activeBaseLod,
            baseMeshCount: s.baseMeshCount,
            lod0Count: s.lod0Count,
            lod1Count: s.lod1Count,
            batchedFromMeshes: s.batchedFromMeshes,
            batchedDrawCalls: s.batchedDrawCalls,
            speedKmh: Number((Math.abs(this.physics.speedMps) * 3.6).toFixed(1)),
            vehicleClass: this.currentVehicleClass,
            drivingMode: this.drivingMode,
            autoDriveActive: this.autoDriveActive,
            autoDriveStoppedReason: this.autoDriveStoppedReason,
            laneSegmentCount: this.laneSegments.length,
            laneNetworkVersion: this.laneNetworkData?.version ?? null,
            laneEnforcementBoundaryM: this.laneBoundaryM,
            measuredRoadKm: this.laneNetworkData?.provenance?.totalMeasuredRoadKm ?? null,
            mappedBusStopCount: this.laneNetworkData?.busStopCount ?? 0,
            sessionCollisionCount: this.sessionCollisionCount,
            sessionCollisionEvents: this.sessionCollisionEvents.slice(0, 32),
            clearanceTimeline: this.clearanceTimeline.slice(),
            spawnClearanceAtAttachM: this.spawnClearanceAtAttachM,
            roadNetworkAudit: this.roadNetworkRuntime?.audit ?? null,
            urbanEnvAudit: this.urbanEnvRuntime?.audit ?? null,
            activeWeather: this.weatherOverride ?? this.extState.weather,
            engineWearPercent: this.extState.activeVehicle
              ? Math.round(Math.max(0, 100 - this.extState.activeVehicle.engineHealth))
              : 0,
            engineHealth: this.extState.activeVehicle
              ? Number(this.extState.activeVehicle.engineHealth.toFixed(2))
              : 100,
            minAiDistanceToPlayerM:
              this.trafficSys.traffic.length > 0
                ? Number(
                    Math.min(
                      ...this.trafficSys.traffic.map((a) =>
                        Math.hypot(a.x - this.physics.x, a.z - this.physics.z),
                      ),
                    ).toFixed(2),
                  )
                : null,
            aiTrafficSample: this.trafficSys.traffic.slice(0, 6).map((a) => ({
              id: a.id,
              kind: a.kind,
              x: Number(a.x.toFixed(1)),
              z: Number(a.z.toFixed(1)),
              laneSegId: a.laneSegId ?? null,
              lanePointIdx: a.lanePointIdx ?? null,
              laneT: a.laneT !== undefined ? Number(a.laneT.toFixed(3)) : null,
              laneDirection: a.laneDirection ?? null,
            })),
          };
        };
        win.__danfoSetCamera = (
          cx: number,
          cy: number,
          cz: number,
          lx: number,
          ly: number,
          lz: number,
        ) => {
          this.overrideCam = { pos: [cx, cy, cz], look: [lx, ly, lz] };
          this.camera.position.set(cx, cy, cz);
          this.camera.lookAt(lx, ly, lz);
          this.renderer.render(this.scene, this.camera);
        };
        win.__danfoClearCamera = () => {
          this.overrideCam = null;
        };
        win.__danfoSetVehicleClass = (cls: VehicleClassId) => {
          this.syncVehicleClass(cls);
        };
        win.__danfoPlaceVehicle = (x: number, z: number, heading = 0) => {
          this.placeVehicle(x, z, heading);
        };
        win.__danfoSetWeather = (w: WeatherType | null) => {
          this.weatherOverride = w;
          if (w === 'light_rain' || w === 'heavy_rain') this.wipersOn = true;
          else if (w === 'clear') this.wipersOn = false;
        };
        win.__danfoSetMode = (mode: DrivingMode) => {
          this.setDrivingMode(mode);
        };
        win.__danfoSetAutoDrive = (active: boolean, speedKmh?: number) => {
          this.setAutoDriveActive(active);
          if (typeof speedKmh === 'number') this.autoDriveTargetSpeedKmh = Math.max(15, Math.min(75, speedKmh));
        };
        win.__danfoStartChallenge = (presetId: string) => {
          this.startRoadChallenge(presetId);
        };
        win.__danfoSetGraphicsQuality = (q: GraphicsQuality | null) => {
          this.qualityOverride = q;
          this.adaptiveScale = 1.0;
          this.applyGraphicsQualityProfile(this.getEffectiveQuality());
        };
      }
    }

    // 10. Throttled HUD Telemetry Push (~8Hz)
    if (this.elapsedSec - this.lastHudEmitSec >= 0.12) {
      this.lastHudEmitSec = this.elapsedSec;
      const veh = this.extState.activeVehicle;
      const spec = veh ? VEHICLE_SPECS[veh.classId] : null;
      const effectiveTankLiters = veh ? getEffectiveFuelTankLiters(veh.classId, veh.installedUpgrades) : 12;
      const speedKmhNow = Math.round(Math.abs(this.physics.speedMps) * 3.6);
      const wearMetrics = veh
        ? computeEngineWearMetrics(veh, this.physics.rpmRatio, speedKmhNow)
        : null;
      const nearestMechanicEntry = findNearestMechanicWorkshop(px, pz, MECHANIC_WORKSHOPS);

      // Rate-limited low-fuel reserve chime when actively driving below 15% fuel
      if (
        isPlaying &&
        veh &&
        effectiveTankLiters > 0 &&
        veh.fuelLiters / effectiveTankLiters < 0.15 &&
        this.engineRunning &&
        this.elapsedSec - this.lastLowFuelBeepSec > 28
      ) {
        this.lastLowFuelBeepSec = this.elapsedSec;
        this.audio.playLowFuelWarningBeep();
      }

      const nearestBusStop = this.findNearestBusStopNode(px, pz);
      const distanceToNearestStopM = nearestBusStop
        ? Math.round(Math.hypot(px - nearestBusStop.x, pz - nearestBusStop.z))
        : 999;
      const allowIsland = spec ? !spec.prohibitedOnIslandRestricted : false;
      const waitingCommuters = nearestBusStop
        ? this.trafficSys.getWaitingAtNode(nearestBusStop.id, allowIsland)
        : [];
      const waitingNearby = waitingCommuters.filter(
        (p) => p.state === 'waiting' || p.state === 'hailing',
      ).length;

      let nextWaypointDistanceM = 0;
      let nextStreetName: string | null = null;
      if (this.extState.activeRoute) {
        const instruction = nextRouteInstruction(this.extState.activeRoute, px, pz);
        if (instruction) {
          nextWaypointDistanceM = instruction.distanceToTurnM;
          nextStreetName = instruction.streetName;
        }
      }

      this.callbacks.onTelemetry({
        speedKmh: speedKmhNow,
        gear: this.physics.gear,
        rpmRatio: this.physics.rpmRatio,
        fuelLiters: veh ? veh.fuelLiters : 0,
        fuelTankLiters: effectiveTankLiters,
        condition: veh ? Math.round(veh.condition) : 100,
        engineHealth: veh ? Math.round(veh.engineHealth) : 100,
        tyreHealth: veh ? Math.round(veh.tyreHealth) : 100,
        brakeHealth: veh ? Math.round(veh.brakeHealth) : 100,
        engineRunning: this.engineRunning,
        headlightsOn: effectiveHeadlights,
        wipersOn: this.wipersOn,
        leftIndicator: this.leftIndicator,
        rightIndicator: this.rightIndicator,
        doorOpen: this.doorOpen,
        onFoot: this.onFoot,
        currentDistrictName: this.v5BaseActivated
          ? V5_DISTRICT_LABELS[this.lastV5District] || DISTRICT_LABELS[loc.district] || 'Oshodi Interchange'
          : DISTRICT_LABELS[loc.district] || 'Lagos Mainland',
        currentStreetName: loc.nearestEdge.streetName,
        inRestrictedZone: isInIslandRestrictedZone(px, pz),
        inFloodZone: inFlood,
        worldTimeLabel: formatWorldClock(this.worldTimeMinutes),
        timePhase: lightParams.timePhase,
        weather: activeWeather,
        floodLevel: inFlood ? 0.85 : isHeavyRain ? 0.4 : 0,
        fuelScarcityActive: this.extState.fuelScarcityActive,
        cameraMode: this.cameraMode,
        playerX: px,
        playerZ: pz,
        playerHeading: this.onFoot ? this.footHeading : this.physics.heading,
        nearbyInteractable: this.findNearbyInteractable(),
        passengersOnBoard: this.extState.passengers.length,
        vehicleCapacity: spec ? spec.capacity : 0,
        waitingAtNearbyStop: waitingNearby,
        walkingToDoorCount: this.trafficSys.countWalkingToDoor(),
        nearestStopId: nearestBusStop?.id || 'ojota_park',
        nearestStopName: nearestBusStop?.name || 'Ojota Motor Park',
        distanceToNearestStopM,
        nearestMechanicId: nearestMechanicEntry.workshop.id,
        nearestMechanicName: nearestMechanicEntry.workshop.name,
        distanceToNearestMechanicM: nearestMechanicEntry.distanceM,
        engineTempC: wearMetrics ? wearMetrics.engineTempC : 82,
        engineWearPercent: wearMetrics ? wearMetrics.engineWearPercent : 0,
        waitingCommuters,
        conductorSpeech: this.conductorSpeech,
        activeRoute: this.extState.activeRoute,
        nextWaypointDistanceM,
        nextStreetName,
        duelState: this.extState.duelState,
        streamingStats: {
          ...this.oshodiStreamer.getStats(),
          drawCalls: this.renderer.info.render.calls,
          qualityLevel: activeQuality,
          v5District: this.lastV5District,
        },
        drivingMode: this.drivingMode,
        autoDriveActive: this.autoDriveActive,
        autoDriveTargetSpeedKmh: this.autoDriveTargetSpeedKmh,
        autoDriveStoppedReason: this.autoDriveStoppedReason,
        trafficSource: this.trafficFeed.source,
        trafficFetchedAtIso: this.trafficFeed.fetchedAtIso,
        lagosSeason: this.calendarState.season,
        lagosSeasonLabel: this.calendarState.seasonLabel,
        drainageOverflowLevel: this.calendarState.drainageOverflowLevel,
        activeRoadDefectLabel: getEdgeConditionImpact(loc.nearestEdge.id, this.roadDefects).label,
        turnInstruction: turnInstructionForStep(this.extState.activeRoute, px, pz),
        roadChallenge: this.roadChallenge,
      });
    }

    // Pace next frame safely on software WebGL
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateCamera(dt: number) {
    if (this.overrideCam) {
      this.camera.position.set(...this.overrideCam.pos);
      this.camera.lookAt(...this.overrideCam.look);
      return;
    }
    const snap = this.snapCameraNextFrame;
    this.snapCameraNextFrame = false;
    const dampAlpha = snap ? 1 : 1 - Math.exp(-7.5 * dt);

    // Title Screen: Live Cinematic Lagos Flyover above Oshodi Interchange & Terminals 1/2/3
    if (this.extState.phase === 'title' || this.extState.phase === 'character_setup') {
      const orbitAngle = this.elapsedSec * 0.14;
      _camTargetPos.set(
        18 + Math.sin(orbitAngle) * 24,
        14 + Math.sin(orbitAngle * 0.7) * 3,
        92 + Math.cos(orbitAngle) * 20,
      );
      _camLookAt.set(-10, 4, 155);
      this.camera.position.lerp(_camTargetPos, snap ? 1 : 1 - Math.exp(-3.0 * dt));
      this.camera.lookAt(_camLookAt);
      return;
    }

    // Spectator Mode: Follow live remote multiplayer driver if connected, otherwise AI commercial vehicle
    if (this.extState.phase === 'spectating') {
      if (this.remoteSpectatorTarget && this.remoteSpectatorRig) {
        const pos = this.remoteSpectatorRig.root.position;
        const heading = this.remoteSpectatorRig.root.rotation.y;
        const s = Math.sin(heading);
        const c = Math.cos(heading);
        _camTargetPos.set(pos.x - s * 10.5, pos.y + 4.8, pos.z - c * 10.5);
        _camLookAt.set(pos.x + s * 4, pos.y + 1.5, pos.z + c * 4);
        this.camera.position.lerp(_camTargetPos, dampAlpha);
        this.camera.lookAt(_camLookAt);
        return;
      }
      const target = this.trafficSys.getSpectatorTarget(this.extState.spectatorSessionIndex);
      if (target) {
        const s = Math.sin(target.heading);
        const c = Math.cos(target.heading);
        _camTargetPos.set(target.x - s * 10.5, target.y + 4.8, target.z - c * 10.5);
        _camLookAt.set(target.x + s * 4, target.y + 1.5, target.z + c * 4);
        this.camera.position.lerp(_camTargetPos, dampAlpha);
        this.camera.lookAt(_camLookAt);
      }
      return;
    }

    // On-foot camera
    if (this.onFoot || !this.vehicleRig) {
      const s = Math.sin(this.footHeading);
      const c = Math.cos(this.footHeading);
      _camTargetPos.set(this.footPos.x - s * 5.2, this.footPos.y + 2.8, this.footPos.z - c * 5.2);
      _camLookAt.set(this.footPos.x + s * 3, this.footPos.y + 1.4, this.footPos.z + c * 3);
      this.camera.position.lerp(_camTargetPos, dampAlpha);
      this.camera.lookAt(_camLookAt);
      return;
    }

    const s = Math.sin(this.physics.heading);
    const c = Math.cos(this.physics.heading);

    if (this.cameraMode === 'cockpit') {
      const off = this.vehicleRig.cockpitCameraOffset;
      _camTargetPos.set(
        this.physics.x + off.x * c + off.z * s,
        this.physics.y + off.y + this.physics.suspensionBounceY,
        this.physics.z - off.x * s + off.z * c,
      );
      _camLookAt.set(
        _camTargetPos.x + s * 18,
        _camTargetPos.y - 0.5,
        _camTargetPos.z + c * 18,
      );
      this.camera.position.copy(_camTargetPos);
      this.camera.lookAt(_camLookAt);
    } else if (this.cameraMode === 'passenger') {
      const off = this.vehicleRig.passengerCameraOffset;
      _camTargetPos.set(
        this.physics.x + off.x * c + off.z * s,
        this.physics.y + off.y + this.physics.suspensionBounceY,
        this.physics.z - off.x * s + off.z * c,
      );
      _camLookAt.set(
        _camTargetPos.x + s * 14,
        _camTargetPos.y - 0.25,
        _camTargetPos.z + c * 14,
      );
      this.camera.position.copy(_camTargetPos);
      this.camera.lookAt(_camLookAt);
    } else if (this.cameraMode === 'cinematic') {
      // Sweeping low-angle tracking camera highlighting Lagos road environment & moving vehicle
      const orbit = this.physics.heading + Math.sin(this.elapsedSec * 0.25) * 0.48 + 0.35;
      const r = this.vehicleRig.chaseCameraDistance * 1.45 + 3.2;
      _camTargetPos.set(
        this.physics.x - Math.sin(orbit) * r,
        this.physics.y + 4.4 + Math.sin(this.elapsedSec * 0.4) * 0.8,
        this.physics.z - Math.cos(orbit) * r,
      );
      _camLookAt.set(this.physics.x + s * 4.5, this.physics.y + 1.4, this.physics.z + c * 4.5);
      this.camera.position.lerp(_camTargetPos, Math.min(1, dampAlpha * 0.7));
      this.camera.lookAt(_camLookAt);
    } else if (this.cameraMode === 'inspect') {
      const r = this.vehicleRig.chaseCameraDistance * 0.95;
      _camTargetPos.set(
        this.physics.x + Math.sin(this.inspectYaw) * r,
        this.physics.y + 2.4,
        this.physics.z + Math.cos(this.inspectYaw) * r,
      );
      _camLookAt.set(this.physics.x, this.physics.y + 1.15, this.physics.z);
      this.camera.position.lerp(_camTargetPos, dampAlpha);
      this.camera.lookAt(_camLookAt);
    } else {
      // Third-person chase camera with dynamic speed pull-back & impact shake
      const speedExtra = Math.min(2.2, Math.abs(this.physics.speedMps) * 0.08);
      const dist = this.vehicleRig.chaseCameraDistance + speedExtra;
      const height = this.vehicleRig.chaseCameraHeight;
      _camTargetPos.set(this.physics.x - s * dist, this.physics.y + height, this.physics.z - c * dist);
      _camLookAt.set(this.physics.x + s * 6, this.physics.y + 1.4, this.physics.z + c * 6);
      this.camera.position.lerp(_camTargetPos, dampAlpha);
      this.camera.lookAt(_camLookAt);
    }

    // Decaying trauma^2 camera shake on heavy impacts
    if (this.cameraShakeTrauma > 0.005) {
      const shake = this.cameraShakeTrauma * this.cameraShakeTrauma * 0.35;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.cameraShakeTrauma = Math.max(0, this.cameraShakeTrauma - dt * 2.2);
    }
  }

  private syncRouteGuide() {
    const route = this.extState.activeRoute;
    const nextId = route?.id ?? null;
    if (this.routeGuide) {
      const mat = this.routeGuide.material as THREE.LineBasicMaterial;
      mat.opacity = 0.55 + Math.sin(this.elapsedSec * 3) * 0.2;
    }
    if (nextId === this.routeGuideId) return;
    this.routeGuideId = nextId;
    if (this.routeGuide) {
      this.scene.remove(this.routeGuide);
      this.routeGuide.geometry.dispose();
      (this.routeGuide.material as THREE.Material).dispose();
      this.routeGuide = null;
    }
    if (!route || route.nodeIds.length < 2) return;
    const points: THREE.Vector3[] = [];
    for (const nodeId of route.nodeIds) {
      const node = NODE_MAP[nodeId];
      if (!node) continue;
      points.push(new THREE.Vector3(node.x, getRoadElevationAt(node.x, node.z) + 0.4, node.z));
    }
    if (points.length < 2) return;
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: 0xf4b806,
      transparent: true,
      opacity: 0.85,
    });
    this.routeGuide = new THREE.Line(geometry, material);
    this.routeGuide.frustumCulled = false;
    this.scene.add(this.routeGuide);
  }

  public getLaneNetworkData(): RealLaneNetworkData | null {
    return this.laneNetworkData;
  }

  public setDrivingMode(mode: DrivingMode) {
    this.drivingMode = mode;
    if (mode === 'self') {
      this.autoDriveActive = false;
      this.autoDriveStoppedReason = null;
    }
  }

  public setAutoDriveActive(active: boolean) {
    this.autoDriveActive = active;
    if (!active) this.autoDriveStoppedReason = 'STOPPED — Click DRIVE to resume';
  }

  public adjustAutoDriveSpeed(deltaKmh: number) {
    this.autoDriveTargetSpeedKmh = Math.max(15, Math.min(75, this.autoDriveTargetSpeedKmh + deltaKmh));
  }

  public startRoadChallenge(presetId: string) {
    const cls = this.extState.activeVehicle?.classId ?? 'yellow_danfo';
    this.roadChallenge = createRoadChallenge({
      presetId,
      vehicleClass: cls,
      weather: this.extState.weather,
      rushHourMultiplier: 1.0,
      trafficSource: this.trafficFeed.source,
      seasonLabel: this.calendarState.seasonLabel,
      nowSec: this.elapsedSec,
    });
  }

  public stopRoadChallenge() {
    this.roadChallenge = null;
  }

  public dispose() {
    this.disposed = true;
    if (this.routeGuide) {
      this.scene.remove(this.routeGuide);
      this.routeGuide.geometry.dispose();
      (this.routeGuide.material as THREE.Material).dispose();
      this.routeGuide = null;
    }
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    this.audio.dispose();
    this.billboards.dispose();
    this.trafficSys.dispose();
    if (this.roadNetworkRuntime) {
      this.scene.remove(this.roadNetworkRuntime.group);
      this.roadNetworkRuntime.dispose();
      this.roadNetworkRuntime = null;
    }
    if (this.urbanEnvRuntime) {
      this.scene.remove(this.urbanEnvRuntime.group);
      this.urbanEnvRuntime.dispose();
      this.urbanEnvRuntime = null;
    }
    this.roadMats.dispose();
    disposeCachedLambertMaterials();
    this.oshodiStreamer.dispose();
    this.world.dispose();
    this.driverRig?.dispose();
    this.mixamoDriver?.dispose();
    this.ualDriver?.dispose();
    this.ualConductor?.dispose();
    this.ualMechanics.forEach((m) => m.ual.dispose());
    this.scene.remove(this.worldNpcCrowdPool.group);
    this.worldNpcCrowdPool.dispose();
    this.conductorRig?.dispose();
    this.mixamoConductor?.dispose();
    this.seatedPassengerRigs.forEach((p) => {
      p.rig.dispose();
      p.mixamoRig?.dispose();
      p.ual?.dispose();
    });
    this.mixamoWorldNpcs.forEach((n) => n.rig.dispose());
    if (this.remoteSpectatorRig) {
      this.scene.remove(this.remoteSpectatorRig.root);
      this.remoteSpectatorRig.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry?.dispose();
      });
      this.remoteSpectatorRig = null;
    }
    this.mats.dispose();
    this.envMapTexture?.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
