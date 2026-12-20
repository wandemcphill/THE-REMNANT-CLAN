import type { JapaQuestHostPort, QuestClaimRequest } from '@/lib/japa/quests';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_PLAYER_ARA_PRESET,
  getAvailableCities,
  getCityById,
  VEHICLE_HANDLING_PROFILES,
} from '../contracts/cityCatalogue';
import {
  acceptAndTrackQuest,
  evaluateWorldEventForQuests,
  getActiveQuestHudSummary,
  getQuestDefinition,
  loadQuestDispatchState,
  QuestDispatchState,
  resolveQuestDecision,
  saveQuestDispatchState,
  syncTrackedQuestForCity,
  WorldQuestEvent,
} from '../sim/questDispatch';
import { QuestWaypointBeacon } from './questBeacon';
import {
  AABB2D,
  AraCarryPropId,
  AraEmoteId,
  AraExpressionId,
  CameraMode,
  CharacterPose,
  CityId,
  DailyLifeMenuContext,
  DayNightCycleMode,
  EngineHudSnapshot,
  EnvironmentPresetId,
  GameScreenState,
  InteractablePoint,
  InteractionType,
  JapaHostAdapter,
  Phase3HubTab,
  Phase4HubTab,
  Phase7HubTab,
  Phase8HubTab,
  Phase9HubTab,
  PhoneSectionTab,
  PlayerSaveState,
  SharedSocialHubTab,
  WeatherMode,
} from '../contracts/types';
import {
  createInitialVitalState,
  DailyLifeActionRequest,
  deriveLocomotionModifiers,
  getFoodItem,
  getGymActivity,
  JapaPhase2HostPort,
  LocalPredictivePhase2HostPort,
  VitalState,
} from '@/lib/japa/phase2';
import {
  BiographyPatch,
  createInitialIdentityState,
  IdentityState,
  JapaPhase3HostPort,
  LocalPredictivePhase3HostPort,
  PHASE3_IDENTITY_SCHEMA,
  Phase3ActionRequest,
  Phase3ActionResult,
  toPhase3HudSlice,
} from '@/lib/japa/phase3';
import {
  ConsentBoundaryPatch,
  createInitialRelationshipsState,
  JapaPhase4HostPort,
  LocalPredictivePhase4HostPort,
  PHASE4_RELATIONSHIPS_SCHEMA,
  Phase4ActionRequest,
  Phase4ActionResult,
  RelationshipStage,
  RelationshipsState,
  SocialInteractionKind,
  toPhase4HudSlice,
} from '@/lib/japa/phase4';
import {
  createInitialSocialPhoneState,
  JapaPhase5HostPort,
  LocalPredictivePhase5HostPort,
  LocationShareScope,
  PHASE5_SOCIAL_SCHEMA,
  Phase5ActionRequest,
  Phase5ActionResult,
  PresenceStatus,
  SocialPhoneState,
  toPhase5HudSlice,
} from '@/lib/japa/phase5';
import {
  createInitialSharedSocialState,
  JapaPhase6HostPort,
  LocalPredictivePhase6HostPort,
  PHASE6_SHARED_SCHEMA,
  Phase6ActionRequest,
  Phase6ActionResult,
  SharedEventCategory,
  SharedSocialState,
  toPhase6HudSlice,
} from '@/lib/japa/phase6';
import {
  createInitialVenturesState,
  JapaPhase7HostPort,
  LocalPredictivePhase7HostPort,
  PHASE7_VENTURES_SCHEMA,
  Phase7ActionRequest,
  Phase7ActionResult,
  Phase7CrossPhaseContext,
  toPhase7HudSlice,
  VenturesState,
} from '@/lib/japa/phase7';
import {
  ConsequencesState,
  createInitialConsequencesState,
  JapaPhase8HostPort,
  LocalPredictivePhase8HostPort,
  PHASE8_CONSEQUENCES_SCHEMA,
  Phase8ActionRequest,
  Phase8ActionResult,
  toPhase8HudSlice,
} from '@/lib/japa/phase8';
import {
  createInitialProductionState,
  FeedbackCategory,
  JapaPhase9HostPort,
  LocalPredictivePhase9HostPort,
  PHASE9_PRODUCTION_SCHEMA,
  Phase9ActionRequest,
  Phase9ActionResult,
  ProductionSettings,
  ProductionState,
  toPhase9HudSlice,
} from '@/lib/japa/phase9';
import { clampToBounds, makeBuildingAABB, resolveCircleVsAABBs } from '../sim/collision';
import {
  computeEnvironmentAtmosphere,
  computeTimeOfDayState,
  ENVIRONMENT_PRESETS,
  findNearestInteractable,
} from '../sim/interactionSystem';
import {
  getVehicleGear,
  getVehicleSpeedKmh,
  stepVehiclePhysics,
} from '../sim/vehiclePhysics';
import {
  applyWeatherCondition,
  computeSkyGradientPalette,
  createInitialWeatherCycleState,
  deriveWeatherCondition,
  DynamicWeatherCycleState,
  getDayPhaseLabel,
  getWeatherConditionLabel,
  stepWeatherAndDayNightCycle,
  WeatherCondition,
} from '../sim/weatherCycle';
import { loadAraCharacter, resolveAraCharacterInput } from './araCharacterBridge';
import { loadAraVehicleProp } from './araVehicleBridge';
import { createNormalizedModelInstance } from './assetModelLoader';
import { transitBodyForAsset } from './heritageMeshes';
import { hydrateUpgradeableSlots } from './assetModelLoader';
import { AtmosphereSkyDome } from './atmosphereDome';
import { JapaAudioEngine } from './audio';
import {
  ActiveVehicleInstance,
  buildCityDistrict,
  BuiltCityDistrict,
} from './cityBuilder';
import {
  animateHumanRig,
  ArticulatedHumanRig,
  attachAraController,
  createArticulatedHuman,
  disposeHumanRig,
} from './humanCharacter';
import { buildFurnishedInterior, BuiltInteriorScene } from './interiors';
import { PedestrianCrowdManager } from './pedestrianManager';
import { TrafficCirculationManager } from './trafficManager';
import { createProceduralTexturePack, ProceduralTexturePack } from './textures';
import { attachAraVehicleToRig, attachStaticBodyMesh } from './vehicles';
import { WeatherEffectsSystem } from './weatherEffects';

// Module-scope scratch math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: EngineHudSnapshot) => void;
  onOpenIdentityHub?: (tab: Phase3HubTab) => void;
  onOpenRelationshipsHub?: (tab: Phase4HubTab) => void;
  onOpenPhone?: (tab: PhoneSectionTab) => void;
  onOpenSharedHub?: (tab: SharedSocialHubTab) => void;
  onOpenVenturesHub?: (tab: Phase7HubTab) => void;
  onOpenConsequencesHub?: (tab: Phase8HubTab) => void;
  onOpenProductionHub?: (tab: Phase9HubTab) => void;
  onWebglError?: (message: string) => void;
}

export class JapaEngine {
  private container: HTMLElement;
  private hostAdapter: JapaHostAdapter;
  private phase2HostPort: JapaPhase2HostPort;
  private phase3HostPort: JapaPhase3HostPort;
  private phase4HostPort: JapaPhase4HostPort;
  private phase5HostPort: JapaPhase5HostPort;
  private phase6HostPort: JapaPhase6HostPort;
  private phase7HostPort: JapaPhase7HostPort;
  private phase8HostPort: JapaPhase8HostPort;
  private phase9HostPort: JapaPhase9HostPort;
  /** TRC patch: server-claimed quest rewards (see japa/reports/studio-quest-reward-claim-request.md). */
  private questHostPort?: JapaQuestHostPort;
  private callbacks: EngineCallbacks;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private textures!: ProceduralTexturePack;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private audio = new JapaAudioEngine();

  // Lighting rig & procedural 3D sky dome
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private skyDome!: AtmosphereSkyDome;

  // Regional 3D weather particle & shader system (tropical rainstorm, London fog, Atlanta heat haze)
  private weatherEffects!: WeatherEffectsSystem;

  // Active world modules
  private district: BuiltCityDistrict | null = null;
  private pedestrianManager: PedestrianCrowdManager | null = null;
  private trafficManager: TrafficCirculationManager | null = null;
  private activeInterior: BuiltInteriorScene | null = null;
  private playerRig!: ArticulatedHumanRig;
  private questBeacon: QuestWaypointBeacon | null = null;

  // Runtime state
  private screenState: GameScreenState = 'title';
  private activeCityId: CityId = 'lagos';
  private timeOfDay = 16.2;
  private weather: WeatherMode = 'clear';
  private fogEnabled = false;
  private heatHazeEnabled = false;
  private weatherCycleState: DynamicWeatherCycleState = createInitialWeatherCycleState(
    'lagos',
    16.2,
    'clear',
    false,
    'live_cycle',
    true,
    false,
  );
  private cameraMode: CameraMode = 'third_person';

  private playerX = -7.5;
  private playerY = 0.14;
  private playerZ = 16;
  private playerHeading = Math.PI;
  private playerSpeed = 0;
  private playerPose: CharacterPose = 'idle';
  private actionPoseTimer = 0;

  private activeVehicle: ActiveVehicleInstance | null = null;
  private nearbyInteractable: InteractablePoint | null = null;
  private toastMessage: string | null = null;
  private toastTimer = 0;

  // Phase 2 Daily Life, Health & Physical Development state
  private vitalState: VitalState;
  private activeDailyLifeMenu: DailyLifeMenuContext | null = null;
  private vitalTickAccum = 0;
  private phase2ActionSeq = 0;
  private lastLocomotionKey = '';

  // Phase 3 Identity, Education, Career & Timeline state
  private identityState: IdentityState;
  private phase3ActionSeq = 0;

  // Phase 4 Relationships, Emotions & Boundaries state
  private relationshipsState: RelationshipsState;
  private phase4ActionSeq = 0;

  // Phase 5 In-World Phone, Social Discovery & Presence state
  private socialState: SocialPhoneState;
  private phase5ActionSeq = 0;

  // Phase 6 Shared Events, Soft Gifts & Favor Ledger state
  private sharedState: SharedSocialState;
  private phase6ActionSeq = 0;

  // Phase 7 Property, Ventures, Migration & Remittances state
  private venturesState: VenturesState;
  private phase7ActionSeq = 0;

  // Phase 8 Civic Standing, Safety, Life-Stage & Canonical Legacy state
  private consequencesState: ConsequencesState;
  private phase8ActionSeq = 0;

  // Phase 9 Settings, Opt-In Telemetry, Notices, World Directory & Readiness state
  private productionState: ProductionState;
  private phase9ActionSeq = 0;

  // TRC Quest & Storyline Dispatch state across Lagos, London, and Atlanta
  private questDispatchState: QuestDispatchState;

  // Ara 3D Gen character, carried prop, expression & async generation tokens
  private playerCharacterPreset: string = DEFAULT_PLAYER_ARA_PRESET;
  private playerAvatarName: string = DEFAULT_PLAYER_ARA_PRESET;
  private playerAvatarSource: 'ara3d' | 'loading_ara3d' | 'fallback' = 'loading_ara3d';
  private playerCarryProp: AraCarryPropId = 'default';
  private playerExpression: AraExpressionId = 'neutral';
  private playerLoadGen = 0;
  private npcLoadGen = 0;
  private interiorLoadGen = 0;
  private worldModelsLoaded = 0;
  private worldModelsTotal = 0;
  private playerLoadPromise: Promise<void> = Promise.resolve();

  // Camera tracking
  private camYawOffset = 0;
  private camPitchOffset = 0.34;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private camCurrentPos = new THREE.Vector3(-7.5, 4.5, 24);
  private camCurrentLook = new THREE.Vector3(-7.5, 1.4, 14);
  private titleOrbitAngle = 0.55;

  // Input hub (held vs edge-triggered)
  private keysHeld = new Set<string>();
  private keysJustPressed = new Set<string>();

  // Loop management
  private frameId = 0;
  private destroyed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private fpsEstimate = 60;

  constructor(
    container: HTMLElement,
    hostAdapter: JapaHostAdapter,
    callbacks: EngineCallbacks,
    initialCityId?: CityId,
    phase2HostPort?: JapaPhase2HostPort,
    phase3HostPort?: JapaPhase3HostPort,
    phase4HostPort?: JapaPhase4HostPort,
    phase5HostPort?: JapaPhase5HostPort,
    phase6HostPort?: JapaPhase6HostPort,
    phase7HostPort?: JapaPhase7HostPort,
    phase8HostPort?: JapaPhase8HostPort,
    phase9HostPort?: JapaPhase9HostPort,
    questHostPort?: JapaQuestHostPort,
  ) {
    this.questHostPort = questHostPort;
    this.container = container;
    this.hostAdapter = hostAdapter;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    // Check saved state from TRC host adapter
    const saved = hostAdapter.loadPlayerState();
    const fallbackCity = getAvailableCities()[0].cityId;
    this.activeCityId = initialCityId ?? saved?.cityId ?? fallbackCity;
    this.playerCharacterPreset = saved?.playerCharacterPreset ?? DEFAULT_PLAYER_ARA_PRESET;
    this.playerCarryProp = saved?.playerCarryProp ?? 'default';
    this.playerExpression = saved?.playerExpression ?? 'neutral';
    this.playerAvatarName = resolveAraCharacterInput(this.playerCharacterPreset).displayName;

    // Initialize Phase 2–6 host ports (drop-in replaceable by TRC authoritative ports)
    const identity = hostAdapter.getAuthenticatedIdentity();
    this.phase2HostPort =
      phase2HostPort ??
      new LocalPredictivePhase2HostPort(identity.playerCharacterId, this.activeCityId, this.timeOfDay);
    this.vitalState = createInitialVitalState(
      identity.playerCharacterId,
      this.activeCityId,
      this.timeOfDay,
    );
    const initialMods = deriveLocomotionModifiers(this.vitalState.vitals);
    this.lastLocomotionKey = `${initialMods.walkMul.toFixed(2)}:${initialMods.sprintAllowed}:${initialMods.postureState}`;

    this.phase3HostPort =
      phase3HostPort ??
      new LocalPredictivePhase3HostPort(
        identity.playerCharacterId,
        identity.playerCharacterName,
        this.activeCityId,
        this.playerCharacterPreset,
      );
    this.identityState = createInitialIdentityState(
      identity.playerCharacterId,
      identity.playerCharacterName,
      this.activeCityId,
      this.playerCharacterPreset,
    );

    this.phase4HostPort =
      phase4HostPort ??
      new LocalPredictivePhase4HostPort(
        identity.playerCharacterId,
        this.activeCityId,
        this.identityState.biography.ageYears,
      );
    this.relationshipsState = createInitialRelationshipsState(
      identity.playerCharacterId,
      this.activeCityId,
      this.identityState.biography.ageYears,
    );

    this.phase5HostPort =
      phase5HostPort ??
      new LocalPredictivePhase5HostPort(
        identity.playerCharacterId,
        identity.playerCharacterName,
        this.activeCityId,
        this.identityState.biography.ageYears,
      );
    this.socialState = createInitialSocialPhoneState(
      identity.playerCharacterId,
      identity.playerCharacterName,
      this.activeCityId,
      this.identityState.biography.ageYears,
    );

    this.phase6HostPort =
      phase6HostPort ??
      new LocalPredictivePhase6HostPort(
        identity.playerCharacterId,
        this.activeCityId,
      );
    this.sharedState = createInitialSharedSocialState(
      identity.playerCharacterId,
      this.activeCityId,
    );

    this.phase7HostPort =
      phase7HostPort ??
      new LocalPredictivePhase7HostPort(
        identity.playerCharacterId,
        this.activeCityId,
      );
    this.venturesState = createInitialVenturesState(
      identity.playerCharacterId,
      this.activeCityId,
    );

    this.phase8HostPort =
      phase8HostPort ??
      new LocalPredictivePhase8HostPort(
        identity.playerCharacterId,
        this.activeCityId,
      );
    this.consequencesState = createInitialConsequencesState(
      identity.playerCharacterId,
      this.activeCityId,
    );

    this.phase9HostPort =
      phase9HostPort ??
      new LocalPredictivePhase9HostPort(
        identity.playerCharacterId,
        this.activeCityId,
      );
    this.productionState = createInitialProductionState(
      identity.playerCharacterId,
      this.activeCityId,
    );
    this.questDispatchState = loadQuestDispatchState(
      identity.playerCharacterId,
      this.activeCityId,
    );

    this.initRendererAndScene();
    this.initPlayerRig();
    this.weatherEffects = new WeatherEffectsSystem();
    this.scene.add(this.weatherEffects.group);
    this.questBeacon = new QuestWaypointBeacon();
    this.scene.add(this.questBeacon.root);
    // Kick off priority Ara 3D player build before NPC & vehicle hydration
    this.playerLoadPromise = this.setPlayerCharacter(this.playerCharacterPreset, false);
    this.loadCity(this.activeCityId, saved && saved.cityId === this.activeCityId ? saved : null);
    this.attachEvents();
    this.emitHudSnapshot(true);
    void this.initPhase2Vitals();
    void this.initPhase3Identity();
    void this.initPhase4Relationships();
    void this.initPhase5Social();
    void this.initPhase6Shared();
    void this.initPhase7Ventures();
    void this.initPhase8Consequences();
    void this.initPhase9Production();

    this.lastTimestamp = performance.now();
    this.tick();
  }

  private async initPhase2Vitals(): Promise<void> {
    try {
      const loaded = await this.phase2HostPort.loadVitalState();
      if (this.destroyed) return;
      this.vitalState = loaded;
      const mods = deriveLocomotionModifiers(loaded.vitals);
      this.lastLocomotionKey = `${mods.walkMul.toFixed(2)}:${mods.sprintAllowed}:${mods.postureState}`;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive state if host port fails to hydrate
    }
  }

  private async initPhase3Identity(): Promise<void> {
    try {
      const loaded = await this.phase3HostPort.loadIdentityState();
      if (this.destroyed) return;
      this.identityState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive identity state if host port fails to hydrate
    }
  }

  private async initPhase4Relationships(): Promise<void> {
    try {
      const loaded = await this.phase4HostPort.loadRelationshipsState();
      if (this.destroyed) return;
      this.relationshipsState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive relationships state
    }
  }

  private async initPhase5Social(): Promise<void> {
    try {
      const loaded = await this.phase5HostPort.loadSocialState();
      if (this.destroyed) return;
      this.socialState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive social phone state
    }
  }

  private async initPhase6Shared(): Promise<void> {
    try {
      const loaded = await this.phase6HostPort.loadSharedState();
      if (this.destroyed) return;
      this.sharedState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive shared social state
    }
  }

  private async initPhase7Ventures(): Promise<void> {
    try {
      const loaded = await this.phase7HostPort.loadVenturesState();
      if (this.destroyed) return;
      this.venturesState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive ventures state
    }
  }

  private async initPhase8Consequences(): Promise<void> {
    try {
      const loaded = await this.phase8HostPort.loadConsequencesState();
      if (this.destroyed) return;
      this.consequencesState = loaded;
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive consequences state
    }
  }

  private async initPhase9Production(): Promise<void> {
    try {
      const loaded = await this.phase9HostPort.loadProductionState();
      if (this.destroyed) return;
      this.productionState = loaded;
      this.applyRuntimeProductionSettings(loaded.settings);
      this.emitHudSnapshot(true);
    } catch {
      // Keep initial predictive production state
    }
  }

  private applyRuntimeProductionSettings(settings: ProductionSettings): void {
    this.audio.setMasterVolume(settings.audioVolume / 100);
    this.audio.setMuted(settings.audioMuted);

    if (this.renderer) {
      const dprCap =
        this.isSoftwareGl || settings.graphicsQuality === 'low'
          ? 1
          : settings.graphicsQuality === 'medium'
            ? 1.5
            : 2;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      const shouldShadow = !this.isSoftwareGl && settings.graphicsQuality !== 'low';
      if (this.renderer.shadowMap.enabled !== shouldShadow) {
        this.renderer.shadowMap.enabled = shouldShadow;
      }
    }

    if (settings.contentComfort.lowStimulationWeather) {
      this.weather = 'clear';
      this.fogEnabled = false;
      this.heatHazeEnabled = false;
      applyWeatherCondition(this.weatherCycleState, 'clear', true);
      this.applyAtmosphere();
    }
  }

  private initRendererAndScene(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.container.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6ea9dc);
    this.scene.fog = new THREE.FogExp2(0x6ea9dc, 0.0062);

    // Mandatory Studio Environment Map via RoomEnvironment + PMREMGenerator on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.15, 280);

    // 3-point outdoor lighting rig (1 shadow caster with tight frustum)
    this.sunLight = new THREE.DirectionalLight(0xffe2b0, 2.2);
    this.sunLight.position.set(28, 42, 24);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 130;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.shadow.radius = 2.5;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x9ac8f2, 0x7a5c3e, 0.9);
    this.scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0x9cbbe0, 0.45);
    this.fillLight.position.set(-24, 18, -26);
    this.scene.add(this.fillLight);

    this.skyDome = new AtmosphereSkyDome();
    this.scene.add(this.skyDome.group);

    this.textures = createProceduralTexturePack(this.renderer.capabilities.getMaxAnisotropy());
  }

  private initPlayerRig(): void {
    this.playerRig = createArticulatedHuman(
      {
        skinTone: 0x6d422c,
        hairColor: 0x161414,
        hairStyle: 'afro',
        topColor: 0x20546b,
        bottomColor: 0x22262e,
        shoeColor: 0xe6e2d8,
      },
      this.textures.contactShadowMap,
    );
    this.scene.add(this.playerRig.root);
  }

  public loadCity(cityId: CityId, restoreSave: PlayerSaveState | null = null): void {
    const city = getCityById(cityId);
    if (!city || city.availability !== 'available') {
      this.showToast('That city is not yet available in the live roster.');
      return;
    }

    // Exit any active vehicle or interior cleanly
    this.activeVehicle = null;
    this.nearbyInteractable = null;
    this.activeDailyLifeMenu = null;
    this.unloadInterior();

    if (this.pedestrianManager) {
      this.pedestrianManager.dispose();
      this.pedestrianManager = null;
    }
    if (this.trafficManager) {
      this.trafficManager.dispose();
      this.trafficManager = null;
    }

    if (this.district) {
      this.scene.remove(this.district.group);
      this.district.dispose();
      this.district = null;
    }

    this.activeCityId = cityId;
    this.district = buildCityDistrict(city, this.textures);
    this.scene.add(this.district.group);

    const prevCycleMode = restoreSave?.dayNightCycleMode ?? this.weatherCycleState.cycleMode;
    const prevDynamicWeather =
      restoreSave?.dynamicWeatherEnabled ?? this.weatherCycleState.dynamicWeatherEnabled;

    this.timeOfDay = restoreSave ? restoreSave.timeOfDay : city.defaultTimeOfDay;
    this.weather = restoreSave ? restoreSave.weather : city.defaultWeather;
    this.fogEnabled = restoreSave ? restoreSave.fogEnabled : false;
    this.heatHazeEnabled = restoreSave?.heatHazeEnabled ?? false;
    if (this.productionState.settings.contentComfort.lowStimulationWeather) {
      this.weather = 'clear';
      this.fogEnabled = false;
      this.heatHazeEnabled = false;
    }

    this.weatherCycleState = createInitialWeatherCycleState(
      cityId,
      this.timeOfDay,
      this.weather,
      this.fogEnabled,
      prevCycleMode,
      prevDynamicWeather,
      this.heatHazeEnabled,
    );
    if (prevCycleMode === 'real_world_clock') {
      stepWeatherAndDayNightCycle(this.weatherCycleState, {
        utcOffsetHours: city.utcOffsetHours,
        dt: 0.016,
        forceCalmClearWeather: this.productionState.settings.contentComfort.lowStimulationWeather,
      });
      this.timeOfDay = this.weatherCycleState.timeOfDay;
    }

    this.playerX = restoreSave ? restoreSave.position.x : city.spawnPosition.x;
    this.playerZ = restoreSave ? restoreSave.position.z : city.spawnPosition.z;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = restoreSave ? restoreSave.heading : city.spawnHeading;
    this.playerPose = 'idle';
    this.playerSpeed = 0;
    this.camYawOffset = 0;

    // Seed dynamic sidewalk pedestrian crowd inside district group (auto-hides indoors)
    this.pedestrianManager = new PedestrianCrowdManager(
      cityId,
      this.timeOfDay,
      this.weather,
      this.district.colliders,
      this.playerX,
      this.playerZ,
      this.textures.contactShadowMap,
    );
    this.district.group.add(this.pedestrianManager.group);

    // Seed circulating ambient city traffic + live intersection signal heads inside district group
    this.trafficManager = new TrafficCirculationManager(
      cityId,
      this.timeOfDay,
      this.weather,
      this.textures.contactShadowMap,
      this.isSoftwareGl,
    );
    this.district.group.add(this.trafficManager.group);

    this.syncPlayerTransform();
    this.applyAtmosphere();

    // Restore interior if saved indoors
    if (restoreSave?.activeInteriorBuildingId) {
      this.enterBuildingById(restoreSave.activeInteriorBuildingId, true);
    }

    // Sync active TRC storyline dispatch for the newly loaded city
    this.questDispatchState = syncTrackedQuestForCity(this.questDispatchState, cityId);
    saveQuestDispatchState(this.questDispatchState);
    this.syncQuestBeacon();

    // Snap camera immediately to clean framing on city switch
    this.worldModelsLoaded = 0;
    this.worldModelsTotal = this.district.upgradeSlots.length;
    this.snapCameraImmediate();
    this.renderImmediate();
    this.emitHudSnapshot(true);

    // Upgrade city vehicles & NPCs (Ara 3D) AND world architecture/props (Quaternius + Mint 3D GLBs)
    const loadToken = ++this.npcLoadGen;
    void this.hydrateDistrictAraAssets(loadToken);
    void hydrateUpgradeableSlots(
      this.district.upgradeSlots,
      this.isSoftwareGl,
      () => this.destroyed || loadToken !== this.npcLoadGen,
      (loaded, total) => {
        this.worldModelsLoaded = loaded;
        this.worldModelsTotal = total;
        this.emitHudSnapshot(true);
      },
    );
  }

  public async setPlayerCharacter(presetOrUrl: string, persistAndToast = true): Promise<void> {
    const trimmed = presetOrUrl.trim() || DEFAULT_PLAYER_ARA_PRESET;
    const resolved = resolveAraCharacterInput(trimmed);
    const loadToken = ++this.playerLoadGen;

    this.playerCharacterPreset = trimmed;
    this.playerAvatarName = resolved.displayName;
    this.playerAvatarSource = 'loading_ara3d';
    if (persistAndToast) {
      this.showToast(`Building Ara 3D character: ${resolved.displayName}...`);
    }
    this.emitHudSnapshot(true);

    try {
      const controller = await loadAraCharacter(trimmed, {
        role: 'player',
        isSoftwareGl: this.isSoftwareGl,
        carryProp: this.playerCarryProp,
        expression: this.playerExpression,
      });

      if (this.destroyed || loadToken !== this.playerLoadGen) {
        controller.dispose();
        return;
      }

      attachAraController(this.playerRig, controller);
      this.playerAvatarName = controller.displayName;
      this.playerAvatarSource = 'ara3d';

      if (persistAndToast) {
        this.saveCurrentState(false);
        this.showToast(`Character ready: ${controller.displayName}`);
      }
      this.emitHudSnapshot(true);
    } catch {
      if (this.destroyed || loadToken !== this.playerLoadGen) return;
      this.playerAvatarSource = 'fallback';
      if (persistAndToast) {
        this.showToast('Unable to load that Ara 3D character — keeping current rig.');
      }
      this.emitHudSnapshot(true);
    }
  }

  public setPlayerCarryProp(carryProp: AraCarryPropId): void {
    if (this.playerCarryProp === carryProp) return;
    this.playerCarryProp = carryProp;
    void this.setPlayerCharacter(this.playerCharacterPreset, true);
  }

  public setPlayerExpression(expression: AraExpressionId): void {
    this.playerExpression = expression;
    this.playerRig.araController?.setBaseExpression(expression);
    this.saveCurrentState(false);
    this.showToast(`Expression: ${expression.charAt(0).toUpperCase() + expression.slice(1)}`);
    this.emitHudSnapshot(true);
  }

  public triggerPlayerEmote(emote: AraEmoteId): void {
    if (this.screenState !== 'playing') return;
    if (this.activeVehicle) {
      this.showToast('Exit your vehicle to perform street actions.');
      return;
    }
    this.playerPose = emote;
    const isLongLoop =
      emote === 'phone_call' ||
      emote === 'texting' ||
      emote === 'talk_gestures' ||
      emote === 'dance_groove';
    this.actionPoseTimer = isLongLoop ? 5.5 : 2.6;
    this.audio.playInteractCue('furniture');
    this.emitHudSnapshot(true);
  }

  private async hydrateDistrictAraAssets(loadToken: number): Promise<void> {
    // Immediately hydrate all sidewalk pedestrians from zero-CDN local rigged Nigerian GLBs
    // in parallel so zero primitive pedestrians sit waiting behind serial network queues.
    if (!this.destroyed && loadToken === this.npcLoadGen && this.pedestrianManager) {
      this.pedestrianManager.requestAraCrowd(
        this.isSoftwareGl,
        Math.max(12, this.pedestrianManager.activeCount),
        () => this.destroyed || loadToken !== this.npcLoadGen,
      );
    }

    // Let the player character finish building while pedestrians are already upgrading
    try {
      await this.playerLoadPromise;
    } catch {
      // Proceed even if player load fell back
    }

    if (this.destroyed || loadToken !== this.npcLoadGen || !this.district) return;

    // Interleave vehicles & named NPCs so the street upgrades progressively without blocking
    const vehicles = [...this.district.vehicles];
    const npcs = [...this.district.npcs];
    const maxLen = Math.max(vehicles.length, npcs.length);

    for (let i = 0; i < maxLen; i++) {
      if (this.destroyed || loadToken !== this.npcLoadGen) return;

      const veh = vehicles[i];
      const transitBody = veh ? transitBodyForAsset(veh.rig.assetId) : null;
      if (veh && transitBody) {
        try {
          const mesh = await createNormalizedModelInstance(transitBody, this.isSoftwareGl);
          if (this.destroyed || loadToken !== this.npcLoadGen) return;
          attachStaticBodyMesh(veh.rig, mesh);
          this.emitHudSnapshot(true);
        } catch (err) {
          console.warn(`[JAPA] Lagos vehicle GLB failed for ${veh.rig.assetId}; attempting Ara fallback`, err);
          if (veh.araVehicle) {
            try {
              const fallbackVeh = await loadAraVehicleProp(veh.araVehicle, this.isSoftwareGl);
              if (this.destroyed || loadToken !== this.npcLoadGen) {
                fallbackVeh.dispose();
                return;
              }
              attachAraVehicleToRig(veh.rig, fallbackVeh);
              this.emitHudSnapshot(true);
            } catch {
              // Error already logged via runtimeAssetHealth
            }
          }
        }
      } else if (veh && veh.araVehicle) {
        try {
          const loadedVeh = await loadAraVehicleProp(veh.araVehicle, this.isSoftwareGl);
          if (this.destroyed || loadToken !== this.npcLoadGen) {
            loadedVeh.dispose();
            return;
          }
          attachAraVehicleToRig(veh.rig, loadedVeh);
          this.emitHudSnapshot(true);
        } catch {
          // Keep instant fallback vehicle rig if CDN/worker fails
        }
      }

      if (this.destroyed || loadToken !== this.npcLoadGen) return;

      const npc = npcs[i];
      if (npc) {
        try {
          const controller = await loadAraCharacter(npc.config.araPreset, {
            role: 'npc',
            isSoftwareGl: this.isSoftwareGl,
            carryProp: npc.config.araCarry ?? 'default',
            seed: npc.config.characterId,
          });
          if (this.destroyed || loadToken !== this.npcLoadGen) {
            controller.dispose();
            return;
          }
          attachAraController(npc.rig, controller);
          this.emitHudSnapshot(true);
        } catch {
          // Local fallback inside loadAraCharacter already attempted & logged
        }
      }
    }
  }

  public startGame(): void {
    this.screenState = 'playing';
    document.body.dataset.state = 'playing';
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.snapCameraImmediate();
    this.audio.playInteractCue('city');
    this.emitHudSnapshot(true);
  }

  public setScreenState(state: GameScreenState): void {
    this.screenState = state;
    document.body.dataset.state = state;
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    if (state !== 'playing') {
      this.audio.stopEngine();
    }
    this.emitHudSnapshot(true);
  }

  public travelToCity(targetCityId: CityId): boolean {
    const check = this.hostAdapter.requestCityTravel(this.activeCityId, targetCityId);
    if (!check.allowed) {
      this.showToast(check.reason ?? 'City travel blocked.');
      return false;
    }
    const prevCity = this.activeCityId;
    this.loadCity(targetCityId, null);
    this.saveCurrentState();
    const id = this.hostAdapter.getAuthenticatedIdentity();
    const dest = getCityById(targetCityId)!;
    this.hostAdapter.recordInteraction({
      trcUserId: id.trcUserId,
      playerCharacterId: id.playerCharacterId,
      cityId: targetCityId,
      districtId: dest.districtId,
      interactionId: `japa:travel:${prevCity}_to_${targetCityId}`,
      interactionType: 'enter_building',
      note: `Arrived in ${dest.displayName} — ${dest.districtName}`,
    });
    this.audio.playInteractCue('city');
    this.showToast(`Arrived in ${dest.displayName} · ${dest.districtName}`);
    return true;
  }

  public setTimeOfDay(hours: number): void {
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.weatherCycleState.timeOfDay = this.timeOfDay;
    if (this.weatherCycleState.cycleMode === 'real_world_clock') {
      this.weatherCycleState.cycleMode = 'live_cycle';
    }
    this.applyAtmosphere();
    this.renderImmediate();
    this.emitHudSnapshot(true);
  }

  public setDayNightCycleMode(mode: DayNightCycleMode): void {
    this.weatherCycleState.cycleMode = mode;
    if (mode === 'real_world_clock' && this.district) {
      stepWeatherAndDayNightCycle(this.weatherCycleState, {
        utcOffsetHours: this.district.city.utcOffsetHours,
        dt: 0.016,
        forceCalmClearWeather: this.productionState.settings.contentComfort.lowStimulationWeather,
      });
      this.timeOfDay = this.weatherCycleState.timeOfDay;
    }
    this.applyAtmosphere();
    this.renderImmediate();
    const labels: Record<DayNightCycleMode, string> = {
      live_cycle: 'Live Day/Night Cycle',
      fast_cycle: 'Fast Timelapse Cycle',
      real_world_clock: 'Real-World City Clock',
      paused: 'Time Paused',
    };
    this.showToast(`Clock mode: ${labels[mode]}`);
    this.emitHudSnapshot(true);
  }

  public setDynamicWeatherEnabled(enabled: boolean): void {
    this.weatherCycleState.dynamicWeatherEnabled = enabled;
    this.showToast(enabled ? 'Dynamic city weather enabled' : 'Weather locked to manual control');
    this.emitHudSnapshot(true);
  }

  public setWeather(weather: WeatherMode): void {
    this.weather = weather;
    this.weatherCycleState.weather = weather;
    this.weatherCycleState.rainIntensity = weather === 'rain' ? 1 : 0;
    this.weatherCycleState.stormIntensity = weather === 'rain' ? 1 : 0;
    if (weather === 'rain') {
      this.heatHazeEnabled = false;
      this.weatherCycleState.heatHazeEnabled = false;
      this.weatherCycleState.heatHazeIntensity = 0;
      this.weatherCycleState.nextLightningSec = 3.4;
    } else {
      this.weatherCycleState.lightningFlash = 0;
    }
    this.weatherCycleState.condition = deriveWeatherCondition(
      this.weather,
      this.fogEnabled,
      this.heatHazeEnabled,
    );
    this.applyAtmosphere();
    this.renderImmediate();
    this.emitHudSnapshot(true);
  }

  public setFogEnabled(enabled: boolean): void {
    this.fogEnabled = enabled;
    this.weatherCycleState.fogEnabled = enabled;
    this.weatherCycleState.fogIntensity = enabled ? 1 : 0;
    if (enabled) {
      this.heatHazeEnabled = false;
      this.weatherCycleState.heatHazeEnabled = false;
      this.weatherCycleState.heatHazeIntensity = 0;
    }
    this.weatherCycleState.condition = deriveWeatherCondition(
      this.weather,
      this.fogEnabled,
      this.heatHazeEnabled,
    );
    this.applyAtmosphere();
    this.renderImmediate();
    this.emitHudSnapshot(true);
  }

  public setHeatHazeEnabled(enabled: boolean): void {
    this.heatHazeEnabled = enabled;
    this.weatherCycleState.heatHazeEnabled = enabled;
    this.weatherCycleState.heatHazeIntensity = enabled ? 1 : 0;
    if (enabled) {
      this.weather = 'clear';
      this.fogEnabled = false;
      this.weatherCycleState.weather = 'clear';
      this.weatherCycleState.fogEnabled = false;
      this.weatherCycleState.rainIntensity = 0;
      this.weatherCycleState.stormIntensity = 0;
      this.weatherCycleState.fogIntensity = 0;
      this.weatherCycleState.lightningFlash = 0;
    }
    this.weatherCycleState.condition = deriveWeatherCondition(
      this.weather,
      this.fogEnabled,
      this.heatHazeEnabled,
    );
    this.applyAtmosphere();
    this.renderImmediate();
    this.emitHudSnapshot(true);
  }

  public setWeatherCondition(condition: WeatherCondition, silent = false): void {
    applyWeatherCondition(this.weatherCycleState, condition, true);
    this.weather = this.weatherCycleState.weather;
    this.fogEnabled = this.weatherCycleState.fogEnabled;
    this.heatHazeEnabled = this.weatherCycleState.heatHazeEnabled;
    this.applyAtmosphere();
    this.renderImmediate();
    if (!silent) {
      this.showToast(`Weather: ${getWeatherConditionLabel(condition)}`);
    }
    this.emitHudSnapshot(true);
  }

  public applyEnvironmentPreset(presetId: EnvironmentPresetId): void {
    const preset = ENVIRONMENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.timeOfDay = preset.timeOfDay;
    this.weatherCycleState.timeOfDay = preset.timeOfDay;
    if (this.weatherCycleState.cycleMode === 'real_world_clock') {
      this.weatherCycleState.cycleMode = 'live_cycle';
    }
    this.applyAtmosphere();
    this.renderImmediate();
    this.showToast(`Lighting preset: ${preset.label}`);
    this.emitHudSnapshot(true);
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['third_person', 'close_up', 'overhead'];
    const nextIdx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[nextIdx];
    this.emitHudSnapshot(true);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public saveCurrentState(showToastMsg = true): void {
    if (!this.district) return;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const save: PlayerSaveState = {
      schemaVersion: 1,
      trcUserId: identity.trcUserId,
      playerCharacterId: identity.playerCharacterId,
      playerName: identity.playerCharacterName,
      cityId: this.district.city.cityId,
      districtId: this.district.city.districtId,
      activeInteriorBuildingId: this.activeInterior?.buildingId ?? null,
      position: { x: Number(this.playerX.toFixed(2)), y: 0, z: Number(this.playerZ.toFixed(2)) },
      heading: Number(this.playerHeading.toFixed(3)),
      timeOfDay: Number(this.timeOfDay.toFixed(2)),
      weather: this.weather,
      fogEnabled: this.fogEnabled,
      heatHazeEnabled: this.heatHazeEnabled,
      weatherCondition: this.weatherCycleState.condition,
      dayNightCycleMode: this.weatherCycleState.cycleMode,
      dynamicWeatherEnabled: this.weatherCycleState.dynamicWeatherEnabled,
      playerCharacterPreset: this.playerCharacterPreset,
      playerCarryProp: this.playerCarryProp,
      playerExpression: this.playerExpression,
      savedAtIso: new Date().toISOString(),
    };
    this.hostAdapter.savePlayerState(save);
    if (showToastMsg) {
      this.showToast('Progress saved (Dev Local Adapter)');
    }
  }

  public resetPosition(): void {
    if (!this.district) return;
    this.activeVehicle = null;
    this.unloadInterior();
    this.playerX = this.district.city.spawnPosition.x;
    this.playerZ = this.district.city.spawnPosition.z;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = this.district.city.spawnHeading;
    this.playerPose = 'idle';
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    this.showToast('Returned to district starting plaza');
    this.emitHudSnapshot(true);
  }

  public triggerPrimaryInteraction(): void {
    if (this.screenState !== 'playing') return;

    // 1. If currently driving -> exit vehicle safely
    if (this.activeVehicle) {
      this.exitCurrentVehicle();
      return;
    }

    // 2. If currently sitting or sleeping -> stand up
    if (this.playerPose === 'sit' || this.playerPose === 'sleep') {
      this.playerPose = 'idle';
      this.playerY = this.activeInterior ? 0 : this.getOutdoorGroundY(this.playerX);
      this.showToast('Stood up');
      this.audio.playInteractCue('furniture');
      this.emitHudSnapshot(true);
      return;
    }

    // 3. Execute nearest interactable
    const target = this.nearbyInteractable;
    if (!target || !this.district) return;

    const identity = this.hostAdapter.getAuthenticatedIdentity();

    if (target.type === 'enter_building' && target.targetId) {
      this.enterBuildingById(target.targetId);
      this.hostAdapter.recordInteraction({
        trcUserId: identity.trcUserId,
        playerCharacterId: identity.playerCharacterId,
        cityId: this.district.city.cityId,
        districtId: this.district.city.districtId,
        interactionId: target.interactionId,
        interactionType: target.type,
        targetId: target.targetId,
        note: `Entered ${target.label}`,
      });
    } else if (target.type === 'exit_building') {
      this.exitActiveBuilding();
      this.hostAdapter.recordInteraction({
        trcUserId: identity.trcUserId,
        playerCharacterId: identity.playerCharacterId,
        cityId: this.district.city.cityId,
        districtId: this.district.city.districtId,
        interactionId: target.interactionId,
        interactionType: target.type,
        targetId: target.targetId,
        note: `Exited to ${this.district.city.districtName}`,
      });
    } else if (target.type === 'enter_vehicle' && target.targetId) {
      const veh = this.district.vehicles.find((v) => v.vehicleId === target.targetId);
      if (veh) {
        this.activeVehicle = veh;
        this.playerPose = 'drive';
        this.audio.playInteractCue('vehicle');
        this.showToast(`Driving ${veh.displayName} · WASD to steer & drive, E to exit`);
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: this.district.city.cityId,
          districtId: this.district.city.districtId,
          interactionId: target.interactionId,
          interactionType: target.type,
          targetId: veh.vehicleId,
          note: `Entered ${veh.displayName}`,
        });
        this.processQuestWorldEvent({
          type: 'board_vehicle',
          cityId: this.district.city.cityId,
          vehicleId: veh.vehicleId,
          displayName: veh.displayName,
        });
      }
    } else if (target.type === 'sit') {
      if (target.seatOffset) {
        this.playerX = target.seatOffset.x;
        this.playerY = target.seatOffset.y;
        this.playerZ = target.seatOffset.z;
      }
      if (typeof target.facingAngle === 'number') {
        this.playerHeading = target.facingAngle;
      }
      this.playerPose = 'sit';
      this.audio.playInteractCue('furniture');
      this.showToast(`Seated on ${target.label} (Press E or move to stand)`);
      this.hostAdapter.recordInteraction({
        trcUserId: identity.trcUserId,
        playerCharacterId: identity.playerCharacterId,
        cityId: this.district.city.cityId,
        districtId: this.district.city.districtId,
        interactionId: target.interactionId,
        interactionType: target.type,
        note: `Used ${target.label}`,
      });
    } else if (
      target.type === 'office_desk' ||
      target.type === 'studio_desk' ||
      target.type === 'cafe_shift' ||
      target.type === 'street_dispatch'
    ) {
      if (target.seatOffset) {
        this.playerX = target.seatOffset.x;
        this.playerY = target.seatOffset.y;
        this.playerZ = target.seatOffset.z;
        if (typeof target.facingAngle === 'number') {
          this.playerHeading = target.facingAngle;
        }
        this.playerPose = 'sit';
      } else {
        this.playerPose = 'use_press';
        this.actionPoseTimer = 2.0;
      }
      this.audio.playInteractCue('furniture');
      if (this.identityState.employment.status === 'employed') {
        void this.executePhase3Action(
          {
            actionType: 'work_shift',
            interactionId: target.interactionId,
          },
          target.type,
          `Worked shift at ${target.label}`,
        );
      } else {
        this.showToast('Browse open district roles to accept a position before working shifts.');
        this.callbacks.onOpenIdentityHub?.('career');
      }
    } else if (target.type === 'school_board' || target.type === 'exam_hall') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.4;
      this.audio.playInteractCue('furniture');
      this.callbacks.onOpenIdentityHub?.('education');
    } else if (target.type === 'school_desk' || target.type === 'office_training') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 2.0;
      this.audio.playInteractCue('furniture');
      if (this.identityState.education.activeCourseId) {
        void this.executePhase3Action(
          {
            actionType: 'study_session',
            interactionId: target.interactionId,
          },
          target.type,
          `Completed study session at ${target.label}`,
        );
      } else {
        this.showToast('Choose a course to enroll in before starting a study session.');
        this.callbacks.onOpenIdentityHub?.('education');
      }
    } else if (target.type === 'sleep') {
      if (target.seatOffset) {
        this.playerX = target.seatOffset.x;
        this.playerY = target.seatOffset.y;
        this.playerZ = target.seatOffset.z;
      }
      this.playerHeading = target.facingAngle ?? 0;
      this.playerPose = 'sleep';
      this.audio.playInteractCue('furniture');
      void this.executePhase2Action(
        {
          actionType: 'sleep',
          interactionId: target.interactionId,
        },
        false,
        'sleep',
        'Slept in residence bed',
      );
    } else if (target.type === 'hygiene_shower') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 2.0;
      this.audio.playInteractCue('furniture');
      void this.executePhase2Action(
        {
          actionType: 'hygiene',
          interactionId: target.interactionId,
        },
        false,
        'hygiene_shower',
        'Refreshed in residence walk-in shower',
      );
    } else if (target.type === 'shop_counter') {
      this.activeDailyLifeMenu = {
        venue: 'cafe_counter',
        title: target.label,
        subtitle: `${this.district.city.displayName} Café & Local Kitchen`,
        interactionId: target.interactionId,
      };
      this.audio.playInteractCue('furniture');
    } else if (target.type === 'use_appliance') {
      this.activeDailyLifeMenu = {
        venue: 'home_stove',
        title: 'Kitchenette & Stove',
        subtitle: 'Cook a warm meal or grab filtered water',
        interactionId: target.interactionId,
      };
      this.audio.playInteractCue('furniture');
    } else if (target.type === 'fridge_take') {
      this.activeDailyLifeMenu = {
        venue: 'home_fridge',
        title: 'Residence Refrigerator',
        subtitle: 'Quick chilled meals & hydration at home',
        interactionId: target.interactionId,
      };
      this.audio.playInteractCue('furniture');
    } else if (target.type === 'home_exercise') {
      this.activeDailyLifeMenu = {
        venue: 'home_mat',
        title: 'Home Exercise Mat',
        subtitle: 'Mobility, stretching & conditioning indoors',
        interactionId: target.interactionId,
      };
      this.audio.playInteractCue('furniture');
    } else if (target.type === 'gym_station' || target.type === 'park_circuit') {
      this.activeDailyLifeMenu = {
        venue: target.type,
        title: target.label,
        subtitle: `${this.district.city.districtName} · Physical Development`,
        interactionId: target.interactionId,
      };
      this.audio.playInteractCue('furniture');
    } else if (target.type === 'plaza_board') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.4;
      this.audio.playInteractCue('furniture');
      this.callbacks.onOpenPhone?.('discover');
    } else if (target.type === 'lobby_node') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.5;
      this.audio.playInteractCue('city');
      void this.checkinLobbyNode(target.metadata?.nodeLabel);
      this.callbacks.onOpenPhone?.('presence');
    } else if (target.type === 'social_venue') {
      this.playerPose = 'talk_gestures';
      this.actionPoseTimer = 1.6;
      this.audio.playInteractCue('furniture');
      this.callbacks.onOpenRelationshipsHub?.('venues');
    } else if (
      target.type === 'property_board' ||
      target.type === 'venture_counter' ||
      target.type === 'travel_terminal'
    ) {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.4;
      this.audio.playInteractCue('furniture');
      const tab: Phase7HubTab =
        target.type === 'property_board'
          ? 'properties'
          : target.type === 'venture_counter'
            ? 'ventures'
            : 'migration';
      this.callbacks.onOpenVenturesHub?.(tab);
    } else if (
      target.type === 'civic_desk' ||
      target.type === 'hearing_room' ||
      target.type === 'service_board' ||
      target.type === 'safety_kiosk' ||
      target.type === 'legacy_desk'
    ) {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.4;
      this.audio.playInteractCue('furniture');
      const tab: Phase8HubTab =
        target.type === 'hearing_room'
          ? 'hearings'
          : target.type === 'service_board'
            ? 'service'
            : target.type === 'safety_kiosk'
              ? 'safety'
              : target.type === 'legacy_desk'
                ? 'legacy'
                : 'civic';
      this.callbacks.onOpenConsequencesHub?.(tab);
    } else if (target.type === 'notice_board' || target.type === 'feedback_kiosk') {
      this.playerPose = 'use_press';
      this.actionPoseTimer = 1.4;
      this.audio.playInteractCue('furniture');
      this.callbacks.onOpenProductionHub?.(
        target.type === 'feedback_kiosk' ? 'feedback' : 'notices',
      );
    } else if (target.type === 'greet_npc') {
      this.playerPose = 'handshake';
      this.actionPoseTimer = 2.0;
      const greetedNpc = this.district.npcs.find((n) => n.config.characterId === target.targetId);
      if (greetedNpc) {
        greetedNpc.greetWaveTimer = 2.6;
        greetedNpc.heading = Math.atan2(this.playerX - greetedNpc.x, this.playerZ - greetedNpc.z);
        greetedNpc.rig.root.rotation.y = greetedNpc.heading;
      } else if (target.targetId && this.pedestrianManager) {
        this.pedestrianManager.triggerGreet(target.targetId);
      }
      this.audio.playInteractCue('furniture');
      const line = target.metadata?.greetingLine ?? `Greeted ${target.label}`;
      this.showToast(`${target.label}: "${line}"`);
      this.hostAdapter.recordInteraction({
        trcUserId: identity.trcUserId,
        playerCharacterId: identity.playerCharacterId,
        cityId: this.district.city.cityId,
        districtId: this.district.city.districtId,
        interactionId: target.interactionId,
        interactionType: target.type,
        targetId: target.targetId,
        note: `Greeted ${target.label}`,
      });
      // Record a Phase 4 social greeting memory if this NPC is in the adult bond circle
      if (
        target.targetId &&
        this.relationshipsState.bonds.some((b) => b.subjectId === target.targetId && !b.blocked)
      ) {
        void this.executePhase4Action(
          {
            actionType: 'social_interact',
            subjectId: target.targetId,
            interactionKind: 'greet',
            interactionId: target.interactionId,
          },
          true,
        );
      }
      if (target.targetId) {
        this.processQuestWorldEvent({
          type: 'greet_npc',
          cityId: this.district.city.cityId,
          npcId: target.targetId,
          npcName: target.label,
        });
      }
    }

    this.syncPlayerTransform();
    this.emitHudSnapshot(true);
  }

  private async executePhase2Action(
    partial: Omit<
      DailyLifeActionRequest,
      'idempotencyKey' | 'expectedRevision' | 'clientAtIso' | 'worldTimeOfDay' | 'cityId' | 'districtId'
    >,
    silent = false,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<void> {
    if (!this.district || this.destroyed) return;
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): DailyLifeActionRequest => ({
      ...partial,
      idempotencyKey: `p2_${Date.now()}_${++this.phase2ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      worldTimeOfDay: Number(this.timeOfDay.toFixed(2)),
      cityId: districtCityId,
      districtId,
    });

    try {
      let res = await this.phase2HostPort.applyDailyLifeAction(buildRequest(this.vitalState.revision));
      // Optimistic concurrency reconciliation on revision_conflict (retry once with fresh revision)
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.vitalState = res.state;
        res = await this.phase2HostPort.applyDailyLifeAction(buildRequest(this.vitalState.revision));
      }
      if (this.destroyed) return;

      this.vitalState = res.state;
      const mods = deriveLocomotionModifiers(this.vitalState.vitals);
      const nextLocKey = `${mods.walkMul.toFixed(2)}:${mods.sprintAllowed}:${mods.postureState}`;
      const locomotionChanged = nextLocKey !== this.lastLocomotionKey;
      this.lastLocomotionKey = nextLocKey;

      if (!silent) {
        if (locomotionChanged && mods.reason) {
          this.showToast(`${res.message} · ${mods.reason}`);
        } else if (locomotionChanged && !mods.reason && res.ok) {
          this.showToast(`${res.message} · Full stride & sprint restored.`);
        } else {
          this.showToast(res.message);
        }
      } else if (locomotionChanged && mods.reason) {
        this.showToast(mods.reason);
      }

      if (res.ok && logInteractionType) {
        const identity = this.hostAdapter.getAuthenticatedIdentity();
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.itemId ?? partial.activityId,
          note: logNote ?? res.message,
        });
      }

      this.emitHudSnapshot(true);
    } catch {
      if (!silent) {
        this.showToast('Daily life action could not be synced.');
        this.emitHudSnapshot(true);
      }
    }
  }

  public closeDailyLifeMenu(): void {
    if (!this.activeDailyLifeMenu) return;
    this.activeDailyLifeMenu = null;
    this.emitHudSnapshot(true);
  }

  public selectDailyLifeFood(itemId: string): void {
    if (!this.district || this.screenState !== 'playing') return;
    const item = getFoodItem(itemId);
    if (!item) return;
    const menu = this.activeDailyLifeMenu;
    this.activeDailyLifeMenu = null;
    this.playerPose = 'use_press';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    const interactionType: InteractionType =
      menu?.venue === 'home_fridge'
        ? 'fridge_take'
        : menu?.venue === 'home_stove'
          ? 'use_appliance'
          : 'shop_counter';
    void this.executePhase2Action(
      {
        actionType: item.actionType,
        itemId: item.itemId,
        interactionId: menu?.interactionId,
      },
      false,
      interactionType,
      `Consumed ${item.name}`,
    );
    this.emitHudSnapshot(true);
  }

  public selectDailyLifeGym(activityId: string): void {
    if (!this.district || this.screenState !== 'playing') return;
    const act = getGymActivity(activityId);
    if (!act) return;
    const menu = this.activeDailyLifeMenu;
    this.activeDailyLifeMenu = null;
    this.playerPose = act.category === 'cardio' || act.category === 'sport' ? 'dance_groove' : 'use_press';
    this.actionPoseTimer = 2.6;
    this.audio.playInteractCue('furniture');
    const interactionType: InteractionType =
      menu?.venue === 'home_mat'
        ? 'home_exercise'
        : menu?.venue === 'park_circuit'
          ? 'park_circuit'
          : 'gym_station';
    void this.executePhase2Action(
      {
        actionType: act.actionType,
        activityId: act.activityId,
        interactionId: menu?.interactionId,
      },
      false,
      interactionType,
      `Completed ${act.name}`,
    );
    this.emitHudSnapshot(true);
  }

  private async executePhase3Action(
    partial: Omit<
      Phase3ActionRequest,
      'schema' | 'idempotencyKey' | 'expectedRevision' | 'clientAtIso' | 'cityId' | 'districtId' | 'characterId'
    >,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase3ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase3ActionRequest => ({
      ...partial,
      schema: PHASE3_IDENTITY_SCHEMA,
      idempotencyKey: `p3_${Date.now()}_${++this.phase3ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
    });

    try {
      let res = await this.phase3HostPort.applyPhase3Action(
        buildRequest(this.identityState.revision),
      );
      // Automatic optimistic concurrency reconciliation on revision_conflict (retry once)
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.identityState = res.state;
        res = await this.phase3HostPort.applyPhase3Action(
          buildRequest(this.identityState.revision),
        );
      }
      if (this.destroyed) return null;

      this.identityState = res.state;
      this.showToast(res.message);

      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.courseId ?? partial.examId ?? partial.jobId,
          note: logNote ?? res.message,
        });
      }

      this.emitHudSnapshot(true);
      return res;
    } catch {
      this.showToast('Identity & career action could not be synced.');
      this.emitHudSnapshot(true);
      return null;
    }
  }

  public updateBiography(patch: BiographyPatch): Promise<Phase3ActionResult | null> {
    return this.executePhase3Action({
      actionType: 'update_biography',
      biographyPatch: patch,
    });
  }

  public enrollCourse(courseId: string): Promise<Phase3ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase3Action(
      { actionType: 'enroll_course', courseId },
      'school_board',
      `Enrolled in ${courseId}`,
    );
  }

  public runStudySession(): Promise<Phase3ActionResult | null> {
    this.playerPose = 'use_press';
    this.actionPoseTimer = 1.8;
    this.audio.playInteractCue('furniture');
    return this.executePhase3Action(
      { actionType: 'study_session' },
      'school_desk',
      'Completed study session',
    );
  }

  public sitExam(examId: string): Promise<Phase3ActionResult | null> {
    this.playerPose = 'cheer';
    this.actionPoseTimer = 2.0;
    this.audio.playInteractCue('city');
    return this.executePhase3Action(
      { actionType: 'sit_exam', examId },
      'exam_hall',
      `Sat exam ${examId}`,
    );
  }

  public applyJob(jobId: string): Promise<Phase3ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase3Action(
      { actionType: 'apply_job', jobId },
      'office_desk',
      `Applied for ${jobId}`,
    );
  }

  public acceptJob(jobId: string): Promise<Phase3ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase3Action(
      { actionType: 'accept_job', jobId },
      'office_desk',
      `Accepted offer ${jobId}`,
    );
  }

  public resignJob(): Promise<Phase3ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase3Action(
      { actionType: 'resign_job' },
      'office_desk',
      'Resigned from active role',
    );
  }

  public runWorkShift(): Promise<Phase3ActionResult | null> {
    this.playerPose = 'use_press';
    this.actionPoseTimer = 2.0;
    this.audio.playInteractCue('furniture');
    return this.executePhase3Action(
      { actionType: 'work_shift' },
      'office_desk',
      'Completed scheduled work shift',
    );
  }

  public quickGoToCampusKiosk(): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    if (this.activeInterior) this.exitActiveBuilding();

    const board = this.district.staticInteractables.find((pt) => pt.type === 'school_board');
    this.playerX = 9.45;
    this.playerZ = -6.1;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = Math.PI / 2;
    this.playerPose = 'idle';
    this.camYawOffset = -0.28;
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    if (board) {
      this.nearbyInteractable = board;
    }
    this.audio.playInteractCue('furniture');
    this.callbacks.onOpenIdentityHub?.('education');
    this.emitHudSnapshot(true);
  }

  public quickGoToPlazaBoard(): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    if (this.activeInterior) this.exitActiveBuilding();

    const board = this.district.staticInteractables.find((pt) => pt.type === 'plaza_board');
    this.playerX = -9.35;
    this.playerZ = 16.0;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = -Math.PI * 0.68;
    this.playerPose = 'idle';
    this.camYawOffset = 0.08;
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    if (board) {
      this.nearbyInteractable = board;
    }
    this.audio.playInteractCue('furniture');
    this.showToast(`${this.district.city.districtName} Plaza Social Board & Lobby Node`);
    this.emitHudSnapshot(true);
  }

  // ==================== Phase 4 Relationships, Emotions & Boundaries ====================

  private async executePhase4Action(
    partial: Omit<
      Phase4ActionRequest,
      'schema' | 'idempotencyKey' | 'expectedRevision' | 'clientAtIso' | 'cityId' | 'districtId' | 'characterId' | 'playerAgeYears'
    >,
    silent = false,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase4ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase4ActionRequest => ({
      ...partial,
      schema: PHASE4_RELATIONSHIPS_SCHEMA,
      idempotencyKey: `p4_${Date.now()}_${++this.phase4ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
      playerAgeYears: this.identityState.biography.ageYears,
    });

    try {
      let res = await this.phase4HostPort.applyPhase4Action(
        buildRequest(this.relationshipsState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.relationshipsState = res.state;
        res = await this.phase4HostPort.applyPhase4Action(
          buildRequest(this.relationshipsState.revision),
        );
      }
      if (this.destroyed) return null;

      this.relationshipsState = res.state;
      if (!silent) {
        this.showToast(res.message);
      }
      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.subjectId ?? partial.venueId,
          note: logNote ?? res.message,
        });
      }
      this.emitHudSnapshot(true);
      return res;
    } catch {
      if (!silent) {
        this.showToast('Relationship action could not be synced.');
        this.emitHudSnapshot(true);
      }
      return null;
    }
  }

  public socialInteract(
    subjectId: string,
    interactionKind: SocialInteractionKind,
    venueId?: string,
  ): Promise<Phase4ActionResult | null> {
    this.playerPose = interactionKind === 'celebrate' ? 'cheer' : 'talk_gestures';
    this.actionPoseTimer = 1.8;
    this.audio.playInteractCue('furniture');
    return this.executePhase4Action(
      { actionType: 'social_interact', subjectId, interactionKind, venueId },
      false,
      'social_venue',
      `Socialized (${interactionKind})`,
    );
  }

  public proposeRelationshipStage(
    subjectId: string,
    targetStage: RelationshipStage,
  ): Promise<Phase4ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase4Action(
      { actionType: 'propose_stage', subjectId, targetStage },
      false,
      'social_venue',
      `Relationship proposal: ${targetStage}`,
    );
  }

  public updateConsentBoundaries(patch: ConsentBoundaryPatch): Promise<Phase4ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase4Action({
      actionType: 'update_boundaries',
      boundaryPatch: patch,
    });
  }

  public toggleBlockRelationship(subjectId: string, blocked?: boolean): Promise<Phase4ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase4Action({
      actionType: 'toggle_block',
      subjectId,
      blocked,
    });
  }

  public reportRelationshipSubject(subjectId: string, reason?: string): Promise<Phase4ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase4Action({
      actionType: 'report_subject',
      subjectId,
      reportReason: reason,
    });
  }

  // ==================== Phase 5 In-World Phone, Discovery & Presence ====================

  private async executePhase5Action(
    partial: Omit<
      Phase5ActionRequest,
      'schema' | 'idempotencyKey' | 'expectedRevision' | 'clientAtIso' | 'cityId' | 'districtId' | 'characterId' | 'playerAgeYears'
    >,
    silent = false,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase5ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase5ActionRequest => ({
      ...partial,
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: `p5_${Date.now()}_${++this.phase5ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
      playerAgeYears: this.identityState.biography.ageYears,
    });

    try {
      let res = await this.phase5HostPort.applyPhase5Action(
        buildRequest(this.socialState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.socialState = res.state;
        res = await this.phase5HostPort.applyPhase5Action(
          buildRequest(this.socialState.revision),
        );
      }
      if (this.destroyed) return null;

      this.socialState = res.state;
      if (!silent) {
        this.showToast(res.message);
      }
      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.contactId ?? partial.peerId ?? partial.invitationId,
          note: logNote ?? res.message,
        });
      }
      this.emitHudSnapshot(true);
      return res;
    } catch {
      if (!silent) {
        this.showToast('Phone social action could not be synced.');
        this.emitHudSnapshot(true);
      }
      return null;
    }
  }

  public updatePresenceProfile(patch: {
    status?: PresenceStatus;
    discoverable?: boolean;
    locationSharing?: LocationShareScope;
    locationDurationMinutes?: number;
  }): Promise<Phase5ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase5Action({
      actionType: 'update_presence',
      presencePatch: patch,
    });
  }

  public checkinLobbyNode(lobbyNodeLabel?: string): Promise<Phase5ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase5Action(
      { actionType: 'checkin_lobby_node', lobbyNodeLabel },
      false,
      'lobby_node',
      `Checked in at ${lobbyNodeLabel ?? 'District Lobby Node'}`,
    );
  }

  public introduceNearbyPeer(peerId: string): Promise<Phase5ActionResult | null> {
    this.playerPose = 'wave';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase5Action(
      { actionType: 'introduce_peer', peerId },
      false,
      'plaza_board',
      `Introduced to ${peerId}`,
    );
  }

  public async exchangePeerContact(peerId: string): Promise<Phase5ActionResult | null> {
    this.playerPose = 'texting';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('city');
    const peer = this.socialState.discoverablePeers.find((p) => p.peerId === peerId);
    const res = await this.executePhase5Action(
      { actionType: 'exchange_contact', peerId },
      false,
      'plaza_board',
      `Exchanged JAPA handle with ${peer?.displayName ?? peerId}`,
    );
    // Also mirror the adult contact into Phase 4 Bonds for unified continuity
    if (res?.ok && peer) {
      void this.executePhase4Action(
        {
          actionType: 'add_bond',
          subjectProfile: {
            subjectId: peer.peerId,
            displayName: peer.displayName,
            ageYears: peer.ageYears,
            occupation: peer.occupation,
            cityId: peer.cityId,
            subjectOpenToRomance: true,
          },
        },
        true,
      );
    }
    return res;
  }

  public declineNearbyPeer(peerId: string): Promise<Phase5ActionResult | null> {
    return this.executePhase5Action({ actionType: 'decline_peer', peerId });
  }

  public sendPhoneMessage(
    contactId: string,
    messageBody: string,
    messageKind: 'text' | 'voice_note' = 'text',
  ): Promise<Phase5ActionResult | null> {
    this.playerPose = messageKind === 'voice_note' ? 'phone_call' : 'texting';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase5Action({
      actionType: 'send_message',
      contactId,
      messageBody,
      messageKind,
    });
  }

  public markPhoneThreadRead(contactId: string): Promise<Phase5ActionResult | null> {
    return this.executePhase5Action({ actionType: 'mark_thread_read', contactId }, true);
  }

  public sendPhoneInvitation(
    contactId: string,
    inviteTitle: string,
    venueLabel: string,
    inviteNote?: string,
  ): Promise<Phase5ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase5Action({
      actionType: 'send_invitation',
      contactId,
      inviteTitle,
      venueLabel,
      inviteNote,
    });
  }

  public respondPhoneInvitation(
    invitationId: string,
    invitationResponse: 'accepted' | 'declined',
  ): Promise<Phase5ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase5Action({
      actionType: 'respond_invitation',
      invitationId,
      invitationResponse,
    });
  }

  public toggleMutePhoneContact(contactId: string): Promise<Phase5ActionResult | null> {
    return this.executePhase5Action({ actionType: 'toggle_mute_contact', contactId });
  }

  public toggleBlockPhoneContact(contactId: string): Promise<Phase5ActionResult | null> {
    return this.executePhase5Action({ actionType: 'toggle_block_contact', contactId });
  }

  public reportPhoneContact(contactId: string, reason?: string): Promise<Phase5ActionResult | null> {
    return this.executePhase5Action({
      actionType: 'report_contact',
      contactId,
      reportReason: reason,
    });
  }

  // ==================== Phase 6 Shared Events, Soft Gifts & Favor Ledger ====================

  private async executePhase6Action(
    partial: Omit<
      Phase6ActionRequest,
      'schema' | 'idempotencyKey' | 'expectedRevision' | 'clientAtIso' | 'cityId' | 'districtId' | 'characterId' | 'characterName'
    >,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase6ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase6ActionRequest => ({
      ...partial,
      schema: PHASE6_SHARED_SCHEMA,
      idempotencyKey: `p6_${Date.now()}_${++this.phase6ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
      characterName: this.identityState.biography.preferredName || identity.playerCharacterName,
    });

    try {
      let res = await this.phase6HostPort.applyPhase6Action(
        buildRequest(this.sharedState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.sharedState = res.state;
        res = await this.phase6HostPort.applyPhase6Action(
          buildRequest(this.sharedState.revision),
        );
      }
      if (this.destroyed) return null;

      this.sharedState = res.state;
      this.showToast(res.message);
      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.eventId ?? partial.giftId,
          note: logNote ?? res.message,
        });
      }
      this.emitHudSnapshot(true);
      return res;
    } catch {
      this.showToast('Shared social ledger action could not be synced.');
      this.emitHudSnapshot(true);
      return null;
    }
  }

  public hostSharedEvent(payload: {
    title: string;
    venueLabel: string;
    category: SharedEventCategory;
    description: string;
    startsLabel?: string;
  }): Promise<Phase6ActionResult | null> {
    this.playerPose = 'cheer';
    this.actionPoseTimer = 1.8;
    this.audio.playInteractCue('city');
    return this.executePhase6Action(
      { actionType: 'host_event', hostEventPayload: payload },
      'plaza_board',
      `Hosted shared event: ${payload.title}`,
    );
  }

  public attendSharedEvent(eventId: string): Promise<Phase6ActionResult | null> {
    this.playerPose = 'wave';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('city');
    return this.executePhase6Action(
      { actionType: 'attend_event', eventId },
      'plaza_board',
      `Attended shared event ${eventId}`,
    );
  }

  public sendSoftGift(
    giftId: string,
    recipientId: string,
    recipientName: string,
    giftNote?: string,
  ): Promise<Phase6ActionResult | null> {
    this.playerPose = 'thumbs_up';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('city');
    return this.executePhase6Action(
      { actionType: 'send_soft_gift', giftId, recipientId, recipientName, giftNote },
      'social_venue',
      `Sent soft gift ${giftId} to ${recipientName}`,
    );
  }

  // ==================== Phase 7 Property, Ventures, Migration & Remittances ====================

  private getPhase7CrossPhaseContext(): Phase7CrossPhaseContext {
    return {
      careerStanding: this.identityState.employment.careerStanding,
      credentialIds: [...this.identityState.education.earnedCredentialIds],
      favorBalance: this.sharedState.favorBalance,
    };
  }

  private async executePhase7Action(
    partial: Omit<
      Phase7ActionRequest,
      | 'schema'
      | 'idempotencyKey'
      | 'expectedRevision'
      | 'clientAtIso'
      | 'cityId'
      | 'districtId'
      | 'characterId'
      | 'context'
    >,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase7ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;
    const context = this.getPhase7CrossPhaseContext();

    const buildRequest = (expectedRevision: number): Phase7ActionRequest => ({
      ...partial,
      schema: PHASE7_VENTURES_SCHEMA,
      idempotencyKey: `p7_${Date.now()}_${++this.phase7ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
      context,
    });

    try {
      let res = await this.phase7HostPort.applyPhase7Action(
        buildRequest(this.venturesState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.venturesState = res.state;
        res = await this.phase7HostPort.applyPhase7Action(
          buildRequest(this.venturesState.revision),
        );
      }
      if (this.destroyed) return null;

      this.venturesState = res.state;
      this.showToast(res.message);

      if (res.ok && res.relocatedToCityId && res.relocatedToCityId !== districtCityId) {
        this.travelToCity(res.relocatedToCityId);
      }

      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.propertyId ?? partial.ventureId ?? partial.targetCityId ?? partial.channelId,
          note: logNote ?? res.message,
        });
      }

      this.emitHudSnapshot(true);
      return res;
    } catch {
      this.showToast('Venture & property action could not be synced.');
      this.emitHudSnapshot(true);
      return null;
    }
  }

  public leaseProperty(propertyId: string): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'lease_property', propertyId },
      'property_board',
      `Leased property ${propertyId}`,
    );
  }

  public acquireProperty(propertyId: string): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'acquire_property', propertyId },
      'property_board',
      `Acquired property ${propertyId}`,
    );
  }

  public maintainProperty(propertyId: string): Promise<Phase7ActionResult | null> {
    this.playerPose = 'use_press';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase7Action(
      { actionType: 'maintain_property', propertyId },
      'property_board',
      `Maintained property ${propertyId}`,
    );
  }

  public launchVenture(ventureId: string): Promise<Phase7ActionResult | null> {
    this.playerPose = 'cheer';
    this.actionPoseTimer = 1.8;
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'launch_venture', ventureId },
      'venture_counter',
      `Launched venture ${ventureId}`,
    );
  }

  public runVentureCycle(ventureId: string): Promise<Phase7ActionResult | null> {
    this.playerPose = 'use_press';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase7Action(
      { actionType: 'run_venture_cycle', ventureId },
      'venture_counter',
      `Completed venture cycle for ${ventureId}`,
    );
  }

  public hireVentureStaff(ventureId: string): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase7Action(
      { actionType: 'hire_staff', ventureId },
      'venture_counter',
      `Hired team member for ${ventureId}`,
    );
  }

  public applyMigrationPermit(targetCityId: CityId): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'apply_migration_permit', targetCityId },
      'travel_terminal',
      `Applied for migration permit to ${targetCityId}`,
    );
  }

  public relocateHomeCity(targetCityId: CityId): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'relocate_city', targetCityId },
      'travel_terminal',
      `Relocated home city to ${targetCityId}`,
    );
  }

  public sendDiasporaRemittance(
    channelId: string,
    recipientLabel: string,
    remittanceNote?: string,
  ): Promise<Phase7ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase7Action(
      { actionType: 'send_remittance', channelId, recipientLabel, remittanceNote },
      'travel_terminal',
      `Sent diaspora remittance via ${channelId}`,
    );
  }

  public quickGoToVentureTerminal(): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    if (this.activeInterior) this.exitActiveBuilding();

    const board = this.district.staticInteractables.find((pt) => pt.type === 'property_board');
    this.playerX = 9.35;
    this.playerZ = 22.0;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = Math.PI / 2;
    this.playerPose = 'idle';
    this.camYawOffset = -0.22;
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    if (board) {
      this.nearbyInteractable = board;
    }
    this.audio.playInteractCue('furniture');
    this.callbacks.onOpenVenturesHub?.('properties');
    this.emitHudSnapshot(true);
  }

  // ==================== Phase 8 Civic Standing, Safety, Life-Stage & Legacy ====================

  private async executePhase8Action(
    partial: Omit<
      Phase8ActionRequest,
      | 'schema'
      | 'idempotencyKey'
      | 'expectedRevision'
      | 'clientAtIso'
      | 'cityId'
      | 'districtId'
      | 'characterId'
    >,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase8ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase8ActionRequest => ({
      ...partial,
      schema: PHASE8_CONSEQUENCES_SCHEMA,
      idempotencyKey: `p8_${Date.now()}_${++this.phase8ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
    });

    try {
      let res = await this.phase8HostPort.applyPhase8Action(
        buildRequest(this.consequencesState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.consequencesState = res.state;
        res = await this.phase8HostPort.applyPhase8Action(
          buildRequest(this.consequencesState.revision),
        );
      }
      if (this.destroyed) return null;

      this.consequencesState = res.state;
      this.showToast(res.message);

      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.caseId ?? partial.caseTemplateId ?? partial.serviceId ?? partial.courseId,
          note: logNote ?? res.message,
        });
      }

      this.emitHudSnapshot(true);
      return res;
    } catch {
      this.showToast('Civic & legacy action could not be synced.');
      this.emitHudSnapshot(true);
      return null;
    }
  }

  public openCivicCase(caseTemplateId: string): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase8Action(
      { actionType: 'open_civic_case', caseTemplateId },
      'civic_desk',
      `Opened civic case ${caseTemplateId}`,
    );
  }

  public attendCivicHearing(
    caseId: string,
    hearingResponse: 'mediate_amicably' | 'submit_documentation' | 'accept_community_service',
  ): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase8Action(
      { actionType: 'attend_hearing', caseId, hearingResponse },
      'hearing_room',
      `Attended civic hearing for ${caseId}`,
    );
  }

  public completeCommunityService(serviceId: string): Promise<Phase8ActionResult | null> {
    this.playerPose = 'thumbs_up';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('city');
    return this.executePhase8Action(
      { actionType: 'complete_community_service', serviceId },
      'service_board',
      `Completed community service ${serviceId}`,
    );
  }

  public completeSafetyCourse(courseId: string): Promise<Phase8ActionResult | null> {
    this.playerPose = 'use_press';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase8Action(
      { actionType: 'complete_safety_course', courseId },
      'safety_kiosk',
      `Completed safety workshop ${courseId}`,
    );
  }

  public advanceLifeStage(): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase8Action(
      { actionType: 'advance_life_stage' },
      'legacy_desk',
      'Advanced adult life stage',
    );
  }

  public updateLegacyPlan(payload: {
    beneficiaryName: string;
    estateDirective: string;
    memorialNote: string;
  }): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase8Action(
      { actionType: 'update_legacy_plan', legacyPayload: payload },
      'legacy_desk',
      `Updated legacy plan for ${payload.beneficiaryName}`,
    );
  }

  public retirePermanently(
    confirmPermanent: boolean,
    permanentNote?: string,
  ): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase8Action(
      { actionType: 'retire_permanently', confirmPermanent, permanentNote },
      'legacy_desk',
      'Recorded permanent retirement',
    );
  }

  public recordCanonicalDeath(
    confirmPermanent: boolean,
    permanentNote?: string,
  ): Promise<Phase8ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase8Action(
      { actionType: 'record_canonical_death', confirmPermanent, permanentNote },
      'legacy_desk',
      'Archived canonical legacy estate',
    );
  }

  public quickGoToCivicKiosk(): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    if (this.activeInterior) this.exitActiveBuilding();

    const desk = this.district.staticInteractables.find((pt) => pt.type === 'civic_desk');
    this.playerX = -9.35;
    this.playerZ = 22.0;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = -Math.PI / 2;
    this.playerPose = 'idle';
    this.camYawOffset = 0.22;
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    if (desk) {
      this.nearbyInteractable = desk;
    }
    this.audio.playInteractCue('furniture');
    this.callbacks.onOpenConsequencesHub?.('civic');
    this.emitHudSnapshot(true);
  }

  // ==================== Phase 9 Settings, Telemetry, Notices, World Directory & Readiness ====================

  private async executePhase9Action(
    partial: Omit<
      Phase9ActionRequest,
      | 'schema'
      | 'idempotencyKey'
      | 'expectedRevision'
      | 'clientAtIso'
      | 'cityId'
      | 'districtId'
      | 'characterId'
    >,
    silent = false,
    logInteractionType?: InteractionType,
    logNote?: string,
  ): Promise<Phase9ActionResult | null> {
    if (!this.district || this.destroyed) return null;
    const identity = this.hostAdapter.getAuthenticatedIdentity();
    const districtCityId = this.district.city.cityId;
    const districtId = this.district.city.districtId;

    const buildRequest = (expectedRevision: number): Phase9ActionRequest => ({
      ...partial,
      schema: PHASE9_PRODUCTION_SCHEMA,
      idempotencyKey: `p9_${Date.now()}_${++this.phase9ActionSeq}_${partial.actionType}`,
      expectedRevision,
      clientAtIso: new Date().toISOString(),
      cityId: districtCityId,
      districtId,
      characterId: identity.playerCharacterId,
    });

    try {
      let res = await this.phase9HostPort.applyPhase9Action(
        buildRequest(this.productionState.revision),
      );
      if (!res.ok && res.rejectCode === 'revision_conflict') {
        this.productionState = res.state;
        res = await this.phase9HostPort.applyPhase9Action(
          buildRequest(this.productionState.revision),
        );
      }
      if (this.destroyed) return null;

      this.productionState = res.state;
      this.applyRuntimeProductionSettings(res.state.settings);
      if (!silent) {
        this.showToast(res.message);
      }
      if (res.ok && logInteractionType) {
        this.hostAdapter.recordInteraction({
          trcUserId: identity.trcUserId,
          playerCharacterId: identity.playerCharacterId,
          cityId: districtCityId,
          districtId,
          interactionId: partial.interactionId ?? `japa:${districtCityId}:${partial.actionType}`,
          interactionType: logInteractionType,
          targetId: partial.noticeId ?? partial.targetWorldCharacterId,
          note: logNote ?? res.message,
        });
      }
      this.emitHudSnapshot(true);
      return res;
    } catch {
      if (!silent) {
        this.showToast('Settings or notice action could not be synced.');
        this.emitHudSnapshot(true);
      }
      return null;
    }
  }

  public updateProductionSettings(
    settingsPatch: Phase9ActionRequest['settingsPatch'],
  ): Promise<Phase9ActionResult | null> {
    return this.executePhase9Action({ actionType: 'update_settings', settingsPatch });
  }

  public setTelemetryConsent(consented: boolean): Promise<Phase9ActionResult | null> {
    return this.executePhase9Action({
      actionType: 'set_telemetry_consent',
      telemetryConsented: consented,
    });
  }

  public dismissTelemetryPrompt(): Promise<Phase9ActionResult | null> {
    return this.executePhase9Action({ actionType: 'dismiss_telemetry_prompt' });
  }

  public acknowledgeDistrictNotice(noticeId: string): Promise<Phase9ActionResult | null> {
    return this.executePhase9Action(
      { actionType: 'acknowledge_notice', noticeId },
      false,
      'notice_board',
      `Acknowledged notice ${noticeId}`,
    );
  }

  public toggleFollowWorldCharacter(targetWorldCharacterId: string): Promise<Phase9ActionResult | null> {
    return this.executePhase9Action(
      { actionType: 'toggle_follow_character', targetWorldCharacterId },
      false,
      'notice_board',
      `Toggled follow on ${targetWorldCharacterId}`,
    );
  }

  public meetWorldCharacter(targetWorldCharacterId: string): Promise<Phase9ActionResult | null> {
    this.playerPose = 'wave';
    this.actionPoseTimer = 1.6;
    this.audio.playInteractCue('furniture');
    return this.executePhase9Action(
      { actionType: 'meet_world_character', targetWorldCharacterId },
      false,
      'notice_board',
      `Met World Character ${targetWorldCharacterId}`,
    );
  }

  public submitDistrictFeedback(
    category: FeedbackCategory,
    summary: string,
  ): Promise<Phase9ActionResult | null> {
    this.audio.playInteractCue('city');
    return this.executePhase9Action(
      { actionType: 'submit_feedback', feedbackPayload: { category, summary } },
      false,
      'feedback_kiosk',
      `Submitted ${category} feedback`,
    );
  }

  public advanceWorldCharacterSimulation(): Promise<Phase9ActionResult | null> {
    this.audio.playInteractCue('furniture');
    return this.executePhase9Action({ actionType: 'advance_world_simulation' });
  }

  public triggerSofaRest(): void {
    if (!this.district || this.screenState !== 'playing') return;
    this.audio.playInteractCue('furniture');
    const buildingId = this.activeInterior?.buildingId ?? 'home';
    void this.executePhase2Action(
      {
        actionType: 'rest',
        interactionId: `japa:${this.district.city.cityId}:${buildingId}:sofa_01:sit`,
      },
      false,
      'sit',
      'Rested briefly on sofa',
    );
  }

  public quickGoToFitnessStation(): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    if (this.activeInterior) this.exitActiveBuilding();

    const station = this.district.staticInteractables.find(
      (pt) => pt.type === 'gym_station' || pt.type === 'park_circuit',
    );
    if (!station) return;

    this.playerX = -9.45;
    this.playerZ = -6.4;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = -Math.PI / 2;
    this.playerPose = 'idle';
    this.camYawOffset = 0.28;
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    this.nearbyInteractable = station;
    this.activeDailyLifeMenu = {
      venue: station.type === 'park_circuit' ? 'park_circuit' : 'gym_station',
      title: station.label,
      subtitle: `${this.district.city.districtName} · Physical Development`,
      interactionId: station.interactionId,
    };
    this.audio.playInteractCue('furniture');
    this.emitHudSnapshot(true);
  }

  public quickEnterVehicle(index = 0): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeInterior) this.exitActiveBuilding();
    const veh = this.district.vehicles[index] ?? this.district.vehicles[0];
    if (!veh) return;
    this.activeVehicle = veh;
    this.playerPose = 'drive';
    this.syncPlayerTransform();
    animateHumanRig(this.playerRig, 'drive', 0, this.elapsed, 0.016, null, veh.rig.driveClip);
    this.audio.playInteractCue('vehicle');
    this.showToast(`Driving ${veh.displayName} · WASD to drive, E to exit`);
    this.processQuestWorldEvent({
      type: 'board_vehicle',
      cityId: this.district.city.cityId,
      vehicleId: veh.vehicleId,
      displayName: veh.displayName,
    });
    this.snapCameraImmediate();
    this.renderImmediate();
    this.emitHudSnapshot(true);
  }

  public acceptAndTrackQuest(questId: string): void {
    this.questDispatchState = acceptAndTrackQuest(this.questDispatchState, questId);
    saveQuestDispatchState(this.questDispatchState);
    this.syncQuestBeacon();
    const def = getQuestDefinition(questId);
    if (def) {
      this.audio.playInteractCue('furniture');
      this.showToast(`Tracking TRC Dispatch: ${def.title}`);
    }
    this.emitHudSnapshot(true);
  }

  public resolveQuestDecision(questId: string, choiceId: string): void {
    const res = resolveQuestDecision(this.questDispatchState, questId, choiceId);
    if (!res.changed) return;
    this.questDispatchState = res.state;
    saveQuestDispatchState(this.questDispatchState);
    this.applyQuestRewardsToHudState(res.favorDelta, res.standingDelta, res.civicDelta, {
      questId,
      kind: 'decision',
      choiceId,
    });
    this.syncQuestBeacon();
    this.audio.playInteractCue('furniture');
    if (res.toastMessage) {
      this.showToast(res.toastMessage);
    }
    this.emitHudSnapshot(true);
  }

  public navigateToQuestWaypoint(questId?: string): void {
    if (!this.district || this.screenState !== 'playing') return;
    const targetId = questId ?? this.questDispatchState.trackedQuestId;
    if (!targetId) return;
    const def = getQuestDefinition(targetId);
    const rec = this.questDispatchState.records[targetId];
    if (!def || !rec || def.cityId !== this.district.city.cityId) return;

    const step = def.steps[rec.currentStepIndex];
    if (!step?.waypoint) return;

    if (step.kind === 'enter_interior' && step.waypoint.interiorType) {
      this.quickEnterBuilding(step.waypoint.interiorType);
      return;
    }

    if (step.kind === 'board_vehicle') {
      const idx = step.waypoint.vehicleProfileOrId
        ? this.district.vehicles.findIndex((v) => v.vehicleId === step.waypoint?.vehicleProfileOrId)
        : 0;
      this.quickEnterVehicle(idx >= 0 ? idx : 0);
      return;
    }

    if (this.activeInterior) this.exitActiveBuilding();
    if (this.activeVehicle) this.exitCurrentVehicle();
    const resolved = resolveCircleVsAABBs(
      step.waypoint.x,
      step.waypoint.z,
      0.5,
      this.district.colliders,
    );
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.syncPlayerTransform();
    this.snapCameraImmediate();
    this.renderImmediate();
    this.processQuestWorldEvent({
      type: 'player_position',
      cityId: this.district.city.cityId,
      x: this.playerX,
      z: this.playerZ,
      isIndoors: false,
    });
    this.emitHudSnapshot(true);
  }

  private applyQuestRewardsToHudState(
    favorDelta: number,
    standingDelta: number,
    civicDelta: number,
    claim?: QuestClaimRequest,
  ): void {
    if (this.questHostPort) {
      // TRC server grants the reward from the quest catalogue and returns the updated ledgers.
      if (claim && (favorDelta > 0 || standingDelta > 0 || civicDelta > 0)) {
        void this.claimQuestRewardFromServer(claim);
      }
      return;
    }
    if (favorDelta > 0) {
      this.sharedState = {
        ...this.sharedState,
        favorBalance: this.sharedState.favorBalance + favorDelta,
        favorEarnedTotal: this.sharedState.favorEarnedTotal + favorDelta,
      };
    }
    if (standingDelta > 0) {
      this.identityState = {
        ...this.identityState,
        employment: {
          ...this.identityState.employment,
          careerStanding: Math.min(
            100,
            this.identityState.employment.careerStanding + standingDelta,
          ),
        },
      };
    }
    if (civicDelta > 0) {
      this.consequencesState = {
        ...this.consequencesState,
        civicStanding: Math.min(100, this.consequencesState.civicStanding + civicDelta),
      };
    }
  }

  private async claimQuestRewardFromServer(claim: QuestClaimRequest): Promise<void> {
    const port = this.questHostPort;
    if (!port) return;
    try {
      const result = await port.claimQuestReward(claim);
      if (result.states) {
        this.identityState = result.states.identity;
        this.sharedState = result.states.shared;
        this.consequencesState = result.states.consequences;
        this.emitHudSnapshot(true);
      }
      if (!result.ok) {
        this.showToast('That quest reward could not be saved. Try again later.');
      }
    } catch {
      this.showToast('That quest reward could not be saved. Try again later.');
    }
  }
  private processQuestWorldEvent(event: WorldQuestEvent): void {
    const res = evaluateWorldEventForQuests(this.questDispatchState, event);
    if (!res.changed) return;
    this.questDispatchState = res.state;
    saveQuestDispatchState(this.questDispatchState);
    this.applyQuestRewardsToHudState(
      res.favorDelta,
      res.standingDelta,
      res.civicDelta,
      res.completedQuestId ? { questId: res.completedQuestId, kind: 'complete' } : undefined,
    );
    this.syncQuestBeacon();
    if (res.toastMessage) {
      this.showToast(res.toastMessage);
    }
  }

  private syncQuestBeacon(): void {
    if (!this.questBeacon || !this.district) return;
    const active = getActiveQuestHudSummary(
      this.questDispatchState,
      this.district.city.cityId,
      this.playerX,
      this.playerZ,
      Boolean(this.activeInterior),
    );
    const shouldShow = Boolean(
      active?.waypoint && !this.activeInterior && active.cityId === this.district.city.cityId,
    );
    if (shouldShow && active?.waypoint) {
      this.questBeacon.setTarget(active.waypoint.x, active.waypoint.z, true);
    } else {
      this.questBeacon.setTarget(0, 0, false);
    }
  }

  public quickEnterBuilding(interiorType: 'residence' | 'cafe_shop' | 'office'): void {
    if (!this.district || this.screenState !== 'playing') return;
    if (this.activeVehicle) this.exitCurrentVehicle();
    const match = this.district.city.buildings.find((b) => b.interiorType === interiorType);
    if (match) {
      this.enterBuildingById(match.buildingId);
    }
  }

  private enterBuildingById(buildingId: string, silent = false): void {
    if (!this.district) return;
    const bCfg = this.district.city.buildings.find((b) => b.buildingId === buildingId);
    if (!bCfg) return;

    this.unloadInterior();
    this.nearbyInteractable = null;
    this.activeDailyLifeMenu = null;
    this.district.group.visible = false;
    this.weatherEffects.group.visible = false;

    const interior = buildFurnishedInterior(this.district.city.cityId, bCfg, this.textures);
    this.activeInterior = interior;
    this.scene.add(interior.group);

    this.playerX = interior.spawnPos.x;
    this.playerY = 0;
    this.playerZ = interior.spawnPos.z;
    this.playerHeading = interior.spawnHeading;
    this.playerPose = silent ? 'idle' : 'open_door';
    this.actionPoseTimer = silent ? 0 : 1.1;
    this.syncPlayerTransform();
    this.applyAtmosphere();
    this.snapCameraImmediate();
    this.renderImmediate();

    if (!silent) {
      this.audio.playInteractCue('door');
      this.showToast(`Entered ${bCfg.name}`);
      this.processQuestWorldEvent({
        type: 'enter_interior',
        cityId: this.district.city.cityId,
        interiorType: bCfg.interiorType,
        buildingName: bCfg.name,
      });
      this.saveCurrentState();
    }
    this.syncQuestBeacon();
    this.emitHudSnapshot(true);

    // Hydrate Mint 3D + Quaternius CC0 interior furniture GLBs
    const interiorToken = ++this.interiorLoadGen;
    void hydrateUpgradeableSlots(
      interior.upgradeSlots,
      this.isSoftwareGl,
      () => this.destroyed || interiorToken !== this.interiorLoadGen,
    );
  }

  public exitActiveBuilding(): void {
    if (!this.district || !this.activeInterior) return;
    const bCfg = this.district.city.buildings.find((b) => b.buildingId === this.activeInterior?.buildingId);
    this.unloadInterior();
    this.nearbyInteractable = null;
    this.activeDailyLifeMenu = null;
    this.district.group.visible = true;

    if (bCfg) {
      this.playerX = bCfg.exteriorExitPos.x;
      this.playerZ = bCfg.exteriorExitPos.z;
      this.playerHeading = bCfg.exteriorExitHeading;
    } else {
      this.playerX = this.district.city.spawnPosition.x;
      this.playerZ = this.district.city.spawnPosition.z;
    }
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerPose = 'idle';
    this.syncPlayerTransform();
    this.applyAtmosphere();
    this.snapCameraImmediate();
    this.renderImmediate();
    this.audio.playInteractCue('door');
    this.showToast(`Stepped out onto ${this.district.city.districtName}`);
    this.syncQuestBeacon();
    this.saveCurrentState();
    this.emitHudSnapshot(true);
  }

  private unloadInterior(): void {
    this.interiorLoadGen++;
    if (this.activeInterior) {
      this.scene.remove(this.activeInterior.group);
      this.activeInterior.dispose();
      this.activeInterior = null;
    }
  }

  private exitCurrentVehicle(): void {
    if (!this.activeVehicle || !this.district) return;
    const v = this.activeVehicle;
    const cosH = Math.cos(v.state.heading);
    const sinH = Math.sin(v.state.heading);
    const off = v.rig.exitOffsetLocal;
    const exitX = v.state.x + off.x * cosH + off.z * sinH;
    const exitZ = v.state.z - off.x * sinH + off.z * cosH;

    const resolved = resolveCircleVsAABBs(exitX, exitZ, 0.45, this.district.colliders);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    this.playerY = this.getOutdoorGroundY(this.playerX);
    this.playerHeading = v.state.heading;
    this.playerPose = 'idle';
    this.activeVehicle = null;
    this.audio.stopEngine();
    this.audio.playInteractCue('door');
    this.showToast(`Exited ${v.displayName}`);
    this.syncPlayerTransform();
    this.emitHudSnapshot(true);
  }

  private getOutdoorGroundY(x: number): number {
    // Sidewalks are at |x| >= 6.85 (y = 0.14), roadway is at y = 0.02
    return Math.abs(x) >= 6.85 ? 0.14 : 0.02;
  }

  private showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 3.6;
  }

  private applyAtmosphere(): void {
    if (!this.district) return;
    const city = this.district.city;
    const tod = computeTimeOfDayState(this.timeOfDay);
    const rainIntensity = this.weatherCycleState.rainIntensity;
    const stormIntensity = this.weatherCycleState.stormIntensity;
    const fogIntensity = this.weatherCycleState.fogIntensity;
    const heatHazeIntensity = this.weatherCycleState.heatHazeIntensity;
    const lightningFlash = this.weatherCycleState.lightningFlash;

    if (this.activeInterior) {
      (this.scene.background as THREE.Color).setHex(0x16181e);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x16181e);
      (this.scene.fog as THREE.FogExp2).density = 0.012;
      this.scene.environmentIntensity = 0.55;
      this.sunLight.intensity = 0.35;
      this.hemiLight.color.setHex(this.activeInterior.ambientColor);
      this.hemiLight.groundColor.setHex(0x4a433b);
      this.hemiLight.intensity = this.activeInterior.ambientIntensity;
      this.fillLight.intensity = 0.25;
      this.weatherEffects.group.visible = false;
      this.skyDome?.update({
        timeOfDay: this.timeOfDay,
        lighting: city.lighting,
        rainIntensity,
        fogIntensity,
        heatHazeIntensity,
        lightningFlash,
        anchorX: 0,
        anchorZ: 0,
        visible: false,
      });
      return;
    }

    // Outdoor dynamic sky dome, regional fog, tropical rainstorms, Atlanta heat haze & streetlights
    const palette = city.lighting;
    const atmo = computeEnvironmentAtmosphere({
      daylightFactor: tod.daylightFactor,
      nightLightIntensity: tod.nightLightIntensity,
      baseFogDay: palette.fogDensityDay,
      baseFogNight: palette.fogDensityNight,
      weather: this.weather,
      fogEnabled: this.fogEnabled,
    });

    const sky = computeSkyGradientPalette(
      this.timeOfDay,
      palette,
      rainIntensity,
      fogIntensity,
      heatHazeIntensity,
      lightningFlash,
    );

    // Match scene background & exponential fog smoothly to the sky dome's horizon band
    _colorA.setHex(sky.horizonHex);
    (this.scene.background as THREE.Color).copy(_colorA);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(_colorA);
    const baseFog =
      palette.fogDensityNight + (palette.fogDensityDay - palette.fogDensityNight) * tod.daylightFactor;
    fog.density =
      baseFog +
      rainIntensity * (0.0052 + stormIntensity * 0.0024) +
      fogIntensity * 0.024 +
      heatHazeIntensity * 0.0038;

    // Anchor procedural 3-stop sky dome (zenith/horizon/ground + sun/moon/stars) to active viewpoint
    const anchorX = this.activeVehicle ? this.activeVehicle.state.x : this.playerX;
    const anchorZ = this.activeVehicle ? this.activeVehicle.state.z : this.playerZ;
    this.skyDome?.update({
      timeOfDay: this.timeOfDay,
      lighting: palette,
      rainIntensity,
      fogIntensity,
      heatHazeIntensity,
      lightningFlash,
      anchorX,
      anchorZ,
      visible: true,
    });

    // Modulate studio IBL intensity & asphalt roughness/metalness (wet storm reflections or warm mirage sheen)
    this.scene.environmentIntensity =
      (0.18 + tod.daylightFactor * 0.82) *
        (1 - rainIntensity * 0.18) *
        (1 + heatHazeIntensity * 0.12) +
      lightningFlash * 0.55;
    this.district.roadMaterial.roughness = Math.max(
      0.22,
      0.84 - rainIntensity * (0.48 + stormIntensity * 0.1) - heatHazeIntensity * 0.16,
    );
    this.district.roadMaterial.metalness =
      0.04 + rainIntensity * (0.24 + stormIntensity * 0.08) + heatHazeIntensity * 0.06;

    // Sun position & intensity (with heat-haze solar warmth and tropical storm lightning pulse)
    const sunDist = 58;
    const elev = Math.max(0.14, tod.sunElevationRad);
    this.sunLight.position.set(
      Math.cos(tod.sunAzimuthRad) * Math.cos(elev) * sunDist,
      Math.sin(elev) * sunDist,
      Math.sin(tod.sunAzimuthRad) * Math.cos(elev) * sunDist,
    );
    this.sunLight.color
      .setHex(palette.sunWarmth)
      .lerp(_colorB.setHex(0xff7e33), tod.sunsetFactor * 0.85);
    if (heatHazeIntensity > 0.02) {
      this.sunLight.color.lerp(_colorB.setHex(0xffb85c), heatHazeIntensity * 0.52);
    }
    if (lightningFlash > 0.02) {
      this.sunLight.color.lerp(_colorB.setHex(0xe8f3ff), lightningFlash * 0.8);
    }
    this.sunLight.intensity =
      (0.14 + tod.daylightFactor * 2.2) *
        (1 - rainIntensity * (0.36 + stormIntensity * 0.14)) *
        (1 - fogIntensity * 0.28) *
        (1 + heatHazeIntensity * 0.22) +
      lightningFlash * 2.1;

    this.hemiLight.color
      .setHex(0x131e33)
      .lerp(_colorB.setHex(palette.hemiSkyDay), tod.daylightFactor);
    if (tod.sunsetFactor > 0.12) {
      this.hemiLight.color.lerp(_colorB.setHex(0xff9d5c), tod.sunsetFactor * 0.62);
    }
    if (heatHazeIntensity > 0.02) {
      this.hemiLight.color.lerp(_colorB.setHex(0xffd08a), heatHazeIntensity * 0.45);
    }
    if (fogIntensity > 0.02) {
      this.hemiLight.color.lerp(_colorB.setHex(0xc8d4de), fogIntensity * 0.42);
    }
    if (lightningFlash > 0.02) {
      this.hemiLight.color.lerp(_colorB.setHex(0xdceeff), lightningFlash * 0.72);
    }

    this.hemiLight.groundColor
      .setHex(0x0c0f16)
      .lerp(_colorB.setHex(palette.hemiGroundDay), tod.daylightFactor);
    if (tod.sunsetFactor > 0.15) {
      this.hemiLight.groundColor.lerp(_colorB.setHex(0x7d4c33), tod.sunsetFactor * 0.38);
    }
    if (heatHazeIntensity > 0.02) {
      this.hemiLight.groundColor.lerp(_colorB.setHex(0xa87c4f), heatHazeIntensity * 0.48);
    }
    this.hemiLight.intensity = 0.24 + tod.daylightFactor * 0.72 + lightningFlash * 0.65;
    this.fillLight.intensity = 0.12 + tod.daylightFactor * 0.38;

    // Streetlamps & building interior window glow at dusk/midnight + London fog/storm overcast visibility
    const fogLampBoost = Math.max(fogIntensity * 0.95, stormIntensity * 0.65);
    const lampEmissive = Math.max(atmo.streetLampEmissive, fogLampBoost);
    const lampPoint = Math.max(atmo.streetLampPointIntensity, fogLampBoost * 1.15);
    for (const mat of this.district.nightLampMats) {
      mat.emissiveIntensity = lampEmissive;
    }
    for (const mat of this.district.windowGlowMats) {
      mat.emissiveIntensity = Math.max(atmo.windowEmissive, fogLampBoost * 0.45);
    }
    for (const pt of this.district.nightPointLights) {
      pt.intensity = lampPoint;
    }
    for (const v of this.district.vehicles) {
      v.rig.headlightMat.emissiveIntensity =
        0.35 + Math.max(tod.nightLightIntensity, fogLampBoost * 0.7) * 2.4;
    }

    // Sync outdoor weather particle visibility & tint immediately on toggle
    this.weatherEffects.update({
      dt: 0.001,
      elapsed: this.elapsed,
      anchorX,
      anchorZ,
      rainIntensity,
      stormIntensity,
      fogIntensity,
      heatHazeIntensity,
      lightningFlash,
      windGust: this.weatherCycleState.windGust,
      daylightFactor: tod.daylightFactor,
      sunsetFactor: tod.sunsetFactor,
      visible: true,
    });
  }

  private attachEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onResize = (): void => {
    if (this.destroyed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' ||
        targetEl.tagName === 'TEXTAREA' ||
        targetEl.isContentEditable)
    ) {
      return;
    }

    const code = e.code;
    if (this.screenState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (code === 'Escape' && this.activeDailyLifeMenu) {
        this.closeDailyLifeMenu();
        return;
      }
      this.setScreenState(this.screenState === 'playing' ? 'paused' : 'playing');
      return;
    }

    if (this.screenState !== 'playing') return;

    if (!e.repeat) {
      if (code === 'KeyE') {
        e.preventDefault();
        this.triggerPrimaryInteraction();
        return;
      }
      if (code === 'KeyV') {
        e.preventDefault();
        this.cycleCameraMode();
        return;
      }
    }

    if (!this.keysHeld.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysHeld.add(code);

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keysHeld.clear();
    this.keysJustPressed.clear();
    this.isDraggingCamera = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.keysJustPressed.clear();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.screenState !== 'playing') return;
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingCamera || this.screenState !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYawOffset -= dx * 0.0055;
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dy * 0.004, 0.14, 0.85);
  };

  private onPointerUp = (): void => {
    this.isDraggingCamera = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebglError?.('WebGL context lost — please reload to resume 3D rendering.');
  };

  private syncPlayerTransform(): void {
    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const cosH = Math.cos(v.state.heading);
      const sinH = Math.sin(v.state.heading);
      const seat = v.rig.driverSeatLocal;
      this.playerX = v.state.x + seat.x * cosH + seat.z * sinH;
      this.playerZ = v.state.z - seat.x * sinH + seat.z * cosH;
      this.playerHeading = v.state.heading;

      // When Ara 3D vehicle + Ara 3D player are both active, seat the driver visibly inside!
      if (v.rig.hasAraModel && this.playerRig.araController) {
        this.playerY = 0.02 + seat.y;
        this.playerRig.root.visible = true;
      } else {
        this.playerY = seat.y - 0.55;
        this.playerRig.root.visible = false;
      }
    } else {
      this.playerRig.root.visible = true;
    }

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerHeading;
  }

  private getDesiredCameraTarget(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    if (this.screenState === 'title') {
      const radius = 26;
      const angle = this.titleOrbitAngle;
      outPos.set(Math.sin(angle) * radius, 10.5, Math.cos(angle) * radius - 3);
      outLook.set(0, 3.2, -3);
      return;
    }

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const profile = VEHICLE_HANDLING_PROFILES[v.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;
      const dist =
        profile.category === 'bus'
          ? 10.2
          : profile.category === 'keke' || profile.category === 'motorcycle'
            ? 5.6
            : 7.2;
      const height =
        profile.category === 'bus'
          ? 4.2
          : profile.category === 'keke' || profile.category === 'motorcycle'
            ? 2.4
            : 2.85;
      const yaw = v.state.heading + this.camYawOffset;
      outPos.set(
        v.state.x - Math.sin(yaw) * dist,
        height + this.camPitchOffset * 2.2,
        v.state.z - Math.cos(yaw) * dist,
      );
      outLook.set(
        v.state.x + Math.sin(v.state.heading) * 2.5,
        1.45,
        v.state.z + Math.cos(v.state.heading) * 2.5,
      );
      return;
    }

    // Foot camera (indoor or outdoor)
    const isIndoors = Boolean(this.activeInterior);
    const baseDist =
      this.cameraMode === 'close_up'
        ? 2.4
        : this.cameraMode === 'overhead'
          ? 12.0
          : isIndoors
            ? 3.9
            : 5.4;
    const baseHeight =
      this.cameraMode === 'close_up'
        ? 1.72
        : this.cameraMode === 'overhead'
          ? 11.5
          : isIndoors
            ? 2.05
            : 2.55;

    const yaw = this.playerHeading + this.camYawOffset;
    outPos.set(
      this.playerX - Math.sin(yaw) * baseDist,
      this.playerY + baseHeight + (this.cameraMode === 'close_up' || isIndoors ? 0 : this.camPitchOffset * 1.4),
      this.playerZ - Math.cos(yaw) * baseDist,
    );

    // Clamp interior camera inside room bounds so walls never block view;
    // outdoors, push camera clear of building facades & awnings (|x| <= 11.4 in frontage zone)
    if (this.activeInterior) {
      outPos.x = THREE.MathUtils.clamp(outPos.x, -6.1, 6.1);
      outPos.z = THREE.MathUtils.clamp(outPos.z, -5.0, 5.0);
      outPos.y = THREE.MathUtils.clamp(outPos.y, 1.5, 3.1);
    } else if (this.district) {
      const buildingColliders = this.district.colliders.filter((c) => (c.height ?? 0) >= 6);
      const resolvedCam = resolveCircleVsAABBs(outPos.x, outPos.z, 1.55, buildingColliders);
      outPos.x = resolvedCam.x;
      outPos.z = resolvedCam.z;
    }

    outLook.set(
      this.playerX + Math.sin(this.playerHeading) * (isIndoors ? 2.4 : 0.6),
      this.playerY + (this.cameraMode === 'close_up' ? 1.52 : isIndoors ? 1.25 : 1.38),
      this.playerZ + Math.cos(this.playerHeading) * (isIndoors ? 2.4 : 0.6),
    );
  }

  private snapCameraImmediate(): void {
    this.getDesiredCameraTarget(this.camCurrentPos, this.camCurrentLook);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastMessage = null;
      }
    }

    // Title screen slow scenic flyover
    if (this.screenState === 'title') {
      this.titleOrbitAngle += dt * 0.14;
      this.updateNpcs(dt);
      animateHumanRig(this.playerRig, 'idle', 0, this.elapsed, dt);
      return;
    }

    if (this.screenState !== 'playing' || !this.district) {
      return;
    }

    // Consume edge-triggered actions
    if (this.keysJustPressed.has('KeyE')) {
      this.triggerPrimaryInteraction();
    }
    if (this.keysJustPressed.has('KeyV')) {
      this.cycleCameraMode();
    }
    this.keysJustPressed.clear();

    const forwardInput =
      (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0);
    const turnInput =
      (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft') ? 1 : 0) -
      (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight') ? 1 : 0);
    const sprintHeld = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const profile = VEHICLE_HANDLING_PROFILES[v.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;

      // Combine static district colliders + other drivable vehicles + circulating ambient traffic
      const dynamicColliders: AABB2D[] = [...this.district.colliders];
      for (const other of this.district.vehicles) {
        if (other.vehicleId === v.vehicleId) continue;
        const op = VEHICLE_HANDLING_PROFILES[other.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;
        dynamicColliders.push(
          makeBuildingAABB(other.vehicleId, other.state.x, other.state.z, op.halfWidth * 2, op.halfLength * 2),
        );
      }
      if (this.trafficManager) {
        dynamicColliders.push(...this.trafficManager.getCollisionAABBs());
      }

      v.state = stepVehiclePhysics(
        v.state,
        {
          throttle: forwardInput > 0 ? 1 : 0,
          brakeReverse: forwardInput < 0 ? 1 : 0,
          steer: turnInput,
          handbrake: this.keysHeld.has('Space'),
        },
        profile,
        dt,
        dynamicColliders,
        this.district.bounds,
      );

      // Apply transforms, steering angle, wheel spin, and suspension pitch/roll
      v.rig.root.position.set(v.state.x, 0.02, v.state.z);
      v.rig.root.rotation.y = v.state.heading;
      v.rig.bodyGroup.rotation.x = v.state.pitch;
      v.rig.bodyGroup.rotation.z = v.state.roll;
      for (const fp of v.rig.frontWheelPivots) {
        fp.rotation.y = v.state.steerAngle;
      }
      for (const wm of v.rig.wheelSpinMeshes) {
        wm.rotation.x = v.state.wheelSpin;
      }

      // Brake light brightness + subtle speed FOV kick
      v.rig.taillightMat.emissiveIntensity = forwardInput < 0 || this.keysHeld.has('Space') ? 2.2 : 0.45;
      const speedRatio = Math.abs(v.state.speed) / profile.maxSpeed;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56 + speedRatio * 9, 6, dt);
      this.camera.updateProjectionMatrix();

      this.audio.updateEngine(true, profile.engineBaseHz, speedRatio);
      this.syncPlayerTransform();
      animateHumanRig(this.playerRig, 'drive', 0, this.elapsed, dt, null, v.rig.driveClip);
      this.nearbyInteractable = null;
    } else {
      // Restore normal FOV when on foot
      if (Math.abs(this.camera.fov - 56) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56, 6, dt);
        this.camera.updateProjectionMatrix();
      }
      this.audio.stopEngine();

      // Break out of sit/sleep/emote if player starts walking
      const isActionEmote =
        this.playerPose !== 'idle' &&
        this.playerPose !== 'walk' &&
        this.playerPose !== 'run' &&
        this.playerPose !== 'drive';
      if (isActionEmote && (forwardInput !== 0 || turnInput !== 0)) {
        this.playerPose = 'idle';
        this.actionPoseTimer = 0;
        this.playerY = this.activeInterior ? 0 : this.getOutdoorGroundY(this.playerX);
      }

      if (this.actionPoseTimer > 0) {
        this.actionPoseTimer -= dt;
        if (this.actionPoseTimer <= 0 && this.playerPose !== 'sit' && this.playerPose !== 'sleep') {
          this.playerPose = 'idle';
        }
      }

      if (this.playerPose !== 'sit' && this.playerPose !== 'sleep') {
        const moveMag = Math.abs(forwardInput) + Math.abs(turnInput);
        if (moveMag > 0) {
          // Turn & move relative to camera yaw so WASD feels natural
          const camBasis = this.playerHeading + this.camYawOffset;
          if (turnInput !== 0 && forwardInput === 0 && !this.isDraggingCamera) {
            // Strafe smoothly or turn gently
            this.playerHeading += turnInput * 2.5 * dt;
            this.playerSpeed = 0;
            this.playerPose = 'idle';
          } else {
            const locMods = deriveLocomotionModifiers(this.vitalState.vitals);
            const canSprint = sprintHeld && !this.activeInterior && locMods.sprintAllowed;
            const targetSpeed = (canSprint ? 6.2 : 3.2) * locMods.walkMul;
            const moveAngle = camBasis + Math.atan2(turnInput * 0.65, forwardInput);
            if (forwardInput !== 0) {
              // Smoothly rotate character toward direction of travel
              let deltaAngle = moveAngle - this.playerHeading;
              while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
              while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
              this.playerHeading += deltaAngle * (1 - Math.exp(-10 * dt));
            }

            const stepX = Math.sin(moveAngle) * targetSpeed * dt;
            const stepZ = Math.cos(moveAngle) * targetSpeed * dt;

            const activeColliders: AABB2D[] = this.activeInterior
              ? this.activeInterior.colliders
              : [
                  ...this.district.colliders,
                  ...this.district.vehicles.map((v) => {
                    const p = VEHICLE_HANDLING_PROFILES[v.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;
                    return makeBuildingAABB(v.vehicleId, v.state.x, v.state.z, p.halfWidth * 2, p.halfLength * 2);
                  }),
                  ...(this.trafficManager ? this.trafficManager.getCollisionAABBs() : []),
                ];
            const activeBounds = this.activeInterior ? this.activeInterior.bounds : this.district.bounds;

            const res = resolveCircleVsAABBs(this.playerX + stepX, this.playerZ + stepZ, 0.36, activeColliders);
            const clamped = clampToBounds(res.x, res.z, activeBounds, 0.36);

            const movedDist = Math.hypot(clamped.x - this.playerX, clamped.z - this.playerZ);
            this.playerX = clamped.x;
            this.playerZ = clamped.z;
            this.playerY = this.activeInterior ? 0 : this.getOutdoorGroundY(this.playerX);
            this.playerSpeed = dt > 1e-4 ? movedDist / dt : 0;
            this.playerPose = this.playerSpeed > 4.4 ? 'run' : this.playerSpeed > 0.25 ? 'walk' : 'idle';

            if (this.playerSpeed > 0.6) {
              this.audio.playFootstep(this.playerPose === 'run', Boolean(this.activeInterior));
            }
          }
        } else {
          this.playerSpeed = 0;
          if (this.actionPoseTimer <= 0) this.playerPose = 'idle';
        }
      }

      this.syncPlayerTransform();
      animateHumanRig(this.playerRig, this.playerPose, this.playerSpeed, this.elapsed, dt);

      // Resolve nearest interactable point
      const candidates: InteractablePoint[] = this.activeInterior
        ? this.activeInterior.interactables
        : [
            ...this.district.staticInteractables,
            ...this.district.vehicles.map((v) => ({
              interactionId: `japa:${this.district!.city.cityId}:${v.vehicleId}:drive`,
              type: 'enter_vehicle' as const,
              label: v.displayName,
              actionVerb: 'Drive',
              position: { x: v.state.x, y: 0, z: v.state.z },
              radius: 3.4,
              targetId: v.vehicleId,
            })),
            ...this.district.npcs.map((npc) => ({
              interactionId: `japa:${this.district!.city.cityId}:${npc.config.characterId}:greet`,
              type: 'greet_npc' as const,
              label: `${npc.config.name} (${npc.config.occupation})`,
              actionVerb: 'Greet',
              position: { x: npc.x, y: 0, z: npc.z },
              radius: 2.5,
              targetId: npc.config.characterId,
              metadata: { greetingLine: npc.config.greetingLine },
            })),
            ...(this.pedestrianManager ? this.pedestrianManager.getInteractables() : []),
          ];

      this.nearbyInteractable = findNearestInteractable(
        { x: this.playerX, y: this.playerY, z: this.playerZ },
        candidates,
      );
    }

    // Advance real-time day/night clock & regional dynamic weather progression
    const weatherStep = stepWeatherAndDayNightCycle(this.weatherCycleState, {
      utcOffsetHours: this.district.city.utcOffsetHours,
      dt,
      forceCalmClearWeather: this.productionState.settings.contentComfort.lowStimulationWeather,
    });
    this.timeOfDay = this.weatherCycleState.timeOfDay;
    this.weather = this.weatherCycleState.weather;
    this.fogEnabled = this.weatherCycleState.fogEnabled;
    this.heatHazeEnabled = this.weatherCycleState.heatHazeEnabled;
    if (weatherStep.weatherShifted && weatherStep.shiftNotice) {
      this.showToast(weatherStep.shiftNotice);
    }
    if (weatherStep.thunderTriggered) {
      this.audio.playThunderRumble(weatherStep.thunderIntensity, Boolean(this.activeInterior));
    }
    this.applyAtmosphere();
    this.audio.updateWeatherAmbience({
      rainIntensity: this.weatherCycleState.rainIntensity,
      stormIntensity: this.weatherCycleState.stormIntensity,
      fogIntensity: this.weatherCycleState.fogIntensity,
      heatHazeIntensity: this.weatherCycleState.heatHazeIntensity,
      windGust: this.weatherCycleState.windGust,
      isIndoors: Boolean(this.activeInterior),
    });

    // Update patrolling World Characters & regional weather particles outdoors
    if (!this.activeInterior) {
      this.updateNpcs(dt);
      const tod = computeTimeOfDayState(this.timeOfDay);
      const anchorX = this.activeVehicle ? this.activeVehicle.state.x : this.playerX;
      const anchorZ = this.activeVehicle ? this.activeVehicle.state.z : this.playerZ;
      this.weatherEffects.update({
        dt,
        elapsed: this.elapsed,
        anchorX,
        anchorZ,
        rainIntensity: this.weatherCycleState.rainIntensity,
        stormIntensity: this.weatherCycleState.stormIntensity,
        fogIntensity: this.weatherCycleState.fogIntensity,
        heatHazeIntensity: this.weatherCycleState.heatHazeIntensity,
        lightningFlash: this.weatherCycleState.lightningFlash,
        windGust: this.weatherCycleState.windGust,
        daylightFactor: tod.daylightFactor,
        sunsetFactor: tod.sunsetFactor,
        visible: true,
      });
    }

    // Periodic wall-clock vital decay tick (every 30s)
    this.vitalTickAccum += dt;
    if (this.vitalTickAccum >= 30) {
      this.vitalTickAccum = 0;
      void this.executePhase2Action({ actionType: 'tick' }, true);
    }
  }

  private updateNpcs(dt: number): void {
    if (!this.district) return;
    for (const npc of this.district.npcs) {
      const distToPlayer = Math.hypot(this.playerX - npc.x, this.playerZ - npc.z);
      const shouldLookAtPlayer =
        this.screenState === 'playing' && !this.activeInterior && !this.activeVehicle && distToPlayer < 4.5;
      const lookTarget = shouldLookAtPlayer
        ? _vecC.set(this.playerX, this.playerY + 1.55, this.playerZ)
        : null;

      if (npc.greetWaveTimer > 0) {
        npc.greetWaveTimer -= dt;
        animateHumanRig(npc.rig, 'wave', 0, this.elapsed, dt, lookTarget);
        continue;
      }

      const wps = npc.config.waypoints;
      if (wps.length < 2) {
        animateHumanRig(npc.rig, 'idle', 0, this.elapsed, dt, lookTarget);
        continue;
      }

      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
        const pausePose: CharacterPose =
          npc.config.araCarry === 'head_load'
            ? 'idle'
            : npc.config.idleBehavior === 'phone_call' ||
                npc.config.idleBehavior === 'texting' ||
                npc.config.idleBehavior === 'talk_gestures'
              ? npc.config.idleBehavior
              : 'idle';
        animateHumanRig(npc.rig, pausePose, 0, this.elapsed, dt, lookTarget);
        continue;
      }

      const target = wps[npc.waypointIndex];
      const dx = target.x - npc.x;
      const dz = target.z - npc.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.45) {
        npc.waypointIndex = (npc.waypointIndex + 1) % wps.length;
        npc.pauseTimer = 3.2;
        animateHumanRig(npc.rig, 'idle', 0, this.elapsed, dt, lookTarget);
        continue;
      }

      const speed = npc.config.walkSpeed;
      npc.x += (dx / dist) * speed * dt;
      npc.z += (dz / dist) * speed * dt;
      npc.heading = Math.atan2(dx, dz);
      npc.rig.root.position.set(npc.x, 0.14, npc.z);
      npc.rig.root.rotation.y = npc.heading;
      animateHumanRig(npc.rig, 'walk', speed, this.elapsed, dt, lookTarget);
    }

    // Step circulating ambient city traffic + intersection signal controller
    if (this.trafficManager) {
      const h = ((this.timeOfDay % 24) + 24) % 24;
      const isNightOrDusk = h < 6.5 || h > 18.25;
      const crossingPeds = this.pedestrianManager
        ? this.pedestrianManager.getAgents().map((a) => ({
            x: a.x,
            z: a.z,
            isCrossing: a.aiState === 'crossing',
          }))
        : [];
      const playerVehicleObstacles = this.district.vehicles.map((v) => {
        const prof = VEHICLE_HANDLING_PROFILES[v.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;
        return {
          x: v.state.x,
          z: v.state.z,
          halfWidth: prof.halfWidth,
          halfLength: prof.halfLength,
        };
      });
      this.trafficManager.update({
        timeOfDay: this.timeOfDay,
        weather: this.weather,
        isNightOrDusk,
        playerX: this.playerX,
        playerZ: this.playerZ,
        isPlayerOutdoors: !this.activeInterior && !this.activeVehicle,
        playerVehicles: playerVehicleObstacles,
        pedestrians: crossingPeds,
        dt,
      });
    }

    // Step dynamic sidewalk pedestrian spawning & waypoint AI pathfinding agents
    if (this.pedestrianManager) {
      const allRoadVehicles = [
        ...this.district.vehicles.map((v) => ({
          x: v.state.x,
          z: v.state.z,
          heading: v.state.heading,
          speed: v.state.speed,
        })),
        ...(this.trafficManager ? this.trafficManager.getCrowdObstacles() : []),
      ];
      this.pedestrianManager.update({
        timeOfDay: this.timeOfDay,
        weather: this.weather,
        playerX: this.playerX,
        playerY: this.playerY,
        playerZ: this.playerZ,
        isPlayingOutdoors:
          this.screenState === 'playing' && !this.activeInterior && !this.activeVehicle,
        colliders: this.district.colliders,
        vehicles: allRoadVehicles,
        elapsed: this.elapsed,
        dt,
      });
    }

    // Animate 3D TRC quest waypoint beacon and evaluate outdoor arrival triggers
    this.questBeacon?.update(dt);
    if (this.screenState === 'playing' && !this.activeInterior) {
      const px = this.activeVehicle ? this.activeVehicle.state.x : this.playerX;
      const pz = this.activeVehicle ? this.activeVehicle.state.z : this.playerZ;
      this.processQuestWorldEvent({
        type: 'player_position',
        cityId: this.district.city.cityId,
        x: px,
        z: pz,
        isIndoors: false,
      });
    }
  }

  private updateCamera(dt: number): void {
    this.getDesiredCameraTarget(_vecA, _vecB);
    const damp = 1 - Math.exp(-7.5 * dt);
    this.camCurrentPos.lerp(_vecA, damp);
    this.camCurrentLook.lerp(_vecB, damp);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  private emitHudSnapshot(force = false): void {
    if (!this.district) return;
    if (!force && this.hudEmitAccum < 0.12) return;
    this.hudEmitAccum = 0;

    const activeBldg = this.activeInterior
      ? this.district.city.buildings.find((b) => b.buildingId === this.activeInterior?.buildingId)
      : null;

    const speedKmh = this.activeVehicle ? getVehicleSpeedKmh(this.activeVehicle.state.speed) : 0;
    const gearLabel = this.activeVehicle ? getVehicleGear(this.activeVehicle.state.speed) : 'FOOT';
    const npcAraLoaded = this.district.npcs.reduce((acc, n) => acc + (n.rig.araController ? 1 : 0), 0);
    const crowdStats = this.pedestrianManager?.getHydrationStats() ?? { loaded: 0, total: 0 };
    const araLoadedCount = (this.playerRig?.araController ? 1 : 0) + npcAraLoaded + crowdStats.loaded;
    const araTotalCount = 1 + this.district.npcs.length + crowdStats.total;
    const araVehiclesLoaded = this.district.vehicles.reduce((acc, v) => acc + (v.rig.hasAraModel ? 1 : 0), 0);
    const araVehiclesTotal = this.district.vehicles.length;

    const locMods = deriveLocomotionModifiers(this.vitalState.vitals);
    const activeInteriorId = this.activeInterior?.buildingId ?? null;
    const activeVehicleId = this.activeVehicle?.vehicleId ?? null;
    const minimapBuildings = this.district.city.buildings.map((b) => ({
      id: b.buildingId,
      name: b.name,
      type: b.interiorType,
      x: b.footprint.x,
      z: b.footprint.z,
      width: b.footprint.width,
      depth: b.footprint.depth,
      isActiveInterior: activeInteriorId === b.buildingId,
    }));
    const minimapDrivableVehicles = this.district.vehicles.map((v) => {
      const profile = VEHICLE_HANDLING_PROFILES[v.profileId] ?? VEHICLE_HANDLING_PROFILES.city_sedan;
      return {
        id: v.vehicleId,
        label: v.displayName,
        category: profile.category,
        x: Number(v.state.x.toFixed(2)),
        z: Number(v.state.z.toFixed(2)),
        heading: Number(v.state.heading.toFixed(3)),
        speedKmh: getVehicleSpeedKmh(v.state.speed),
        isPlayerDriving: activeVehicleId === v.vehicleId,
      };
    });
    const minimapTrafficVehicles = this.trafficManager
      ? this.trafficManager.getVehicles().map((t) => ({
          id: t.id,
          x: Number(t.x.toFixed(2)),
          z: Number(t.z.toFixed(2)),
          heading: Number(t.heading.toFixed(3)),
          isBraking: t.isBraking,
        }))
      : [];

    const activeQuest = getActiveQuestHudSummary(
      this.questDispatchState,
      this.district.city.cityId,
      this.activeVehicle ? this.activeVehicle.state.x : this.playerX,
      this.activeVehicle ? this.activeVehicle.state.z : this.playerZ,
      Boolean(this.activeInterior),
    );

    this.callbacks.onHudUpdate({
      screenState: this.screenState,
      cityId: this.district.city.cityId,
      cityName: this.district.city.displayName,
      districtName: this.district.city.districtName,
      activeInteriorName: activeBldg?.name ?? null,
      activeInteriorType: activeBldg?.interiorType ?? null,
      activeVehicleName: this.activeVehicle?.displayName ?? null,
      speedKmh,
      gearLabel,
      pose: this.playerPose,
      timeOfDay: this.timeOfDay,
      dayPhaseLabel: getDayPhaseLabel(this.timeOfDay),
      dayNightCycleMode: this.weatherCycleState.cycleMode,
      dynamicWeatherEnabled: this.weatherCycleState.dynamicWeatherEnabled,
      weather: this.weather,
      fogEnabled: this.fogEnabled,
      heatHazeEnabled: this.heatHazeEnabled,
      weatherCondition: this.weatherCycleState.condition,
      weatherConditionLabel: getWeatherConditionLabel(this.weatherCycleState.condition),
      cameraMode: this.cameraMode,
      nearbyInteractable: this.nearbyInteractable
        ? {
            interactionId: this.nearbyInteractable.interactionId,
            label: this.nearbyInteractable.label,
            actionVerb: this.nearbyInteractable.actionVerb,
            type: this.nearbyInteractable.type,
          }
        : null,
      playerPos: { x: this.playerX, y: this.playerY, z: this.playerZ },
      minimap: {
        bounds: { ...this.district.bounds },
        playerHeading: Number(this.playerHeading.toFixed(3)),
        roadMarkingStyle: this.district.city.roadMarkingStyle,
        buildings: minimapBuildings,
        drivableVehicles: minimapDrivableVehicles,
        trafficVehicles: minimapTrafficVehicles,
        questWaypoint: activeQuest?.waypoint
          ? {
              x: activeQuest.waypoint.x,
              z: activeQuest.waypoint.z,
              label: activeQuest.waypoint.label,
            }
          : null,
      },
      playerAvatarName: this.playerAvatarName,
      playerAvatarPreset: this.playerCharacterPreset,
      playerAvatarSource: this.playerAvatarSource,
      playerCarryProp: this.playerCarryProp,
      playerExpression: this.playerExpression,
      araLoadedCount,
      araTotalCount,
      araVehiclesLoaded,
      araVehiclesTotal,
      worldModelsLoaded: this.worldModelsLoaded,
      worldModelsTotal: this.worldModelsTotal,
      activePedestrianCount: this.pedestrianManager?.activeCount ?? 0,
      activeTrafficCount: this.trafficManager?.activeCount ?? 0,
      trafficSignalPhase: this.trafficManager?.signalPhase ?? 'ns_green',
      vitals: {
        vitals: { ...this.vitalState.vitals },
        vitalRevision: this.vitalState.revision,
        fitnessProgress: this.vitalState.fitnessProgress,
        locomotionWalkMul: locMods.walkMul,
        sprintAllowed: locMods.sprintAllowed,
        postureState: locMods.postureState,
        locomotionReason: locMods.reason,
        activeEffects: this.vitalState.activeEffects,
        authorityMode: this.phase2HostPort.authorityMode,
      },
      activeDailyLifeMenu: this.activeDailyLifeMenu,
      identity: toPhase3HudSlice(this.identityState, this.phase3HostPort.authorityMode),
      identityState: this.identityState,
      relationships: toPhase4HudSlice(this.relationshipsState, this.phase4HostPort.authorityMode),
      relationshipsState: this.relationshipsState,
      social: toPhase5HudSlice(this.socialState, this.phase5HostPort.authorityMode),
      socialState: this.socialState,
      shared: toPhase6HudSlice(this.sharedState, this.phase6HostPort.authorityMode),
      sharedState: this.sharedState,
      ventures: toPhase7HudSlice(this.venturesState, this.phase7HostPort.authorityMode),
      venturesState: this.venturesState,
      consequences: toPhase8HudSlice(this.consequencesState, this.phase8HostPort.authorityMode),
      consequencesState: this.consequencesState,
      production: toPhase9HudSlice(this.productionState, this.phase9HostPort.authorityMode),
      productionState: this.productionState,
      questDispatchState: this.questDispatchState,
      activeQuest,
      toastMessage: this.toastMessage,
      isSoftwareGl: this.isSoftwareGl,
      fpsEstimate: this.fpsEstimate,
    });
  }

  private renderImmediate(): void {
    if (this.destroyed || !this.renderer || this.renderer.getContext().isContextLost()) return;
    this.renderer.render(this.scene, this.camera);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 45);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.destroyed || this.renderer.getContext().isContextLost()) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsSamples++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.75) {
      this.fpsEstimate = Math.max(1, Math.round(this.fpsSamples / this.fpsAccum));
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    this.stepSimulation(dt);
    this.updateCamera(dt);

    this.hudEmitAccum += dt;
    this.emitHudSnapshot(false);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.destroyed = true;
    this.playerLoadGen++;
    this.npcLoadGen++;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('webglcontextlost', this.onContextLost);
    }

    this.unloadInterior();
    if (this.pedestrianManager) {
      this.pedestrianManager.dispose();
      this.pedestrianManager = null;
    }
    if (this.trafficManager) {
      this.trafficManager.dispose();
      this.trafficManager = null;
    }
    if (this.district) {
      this.district.dispose();
      this.district = null;
    }
    this.weatherEffects?.dispose();
    this.questBeacon?.dispose();
    this.questBeacon = null;
    this.skyDome?.dispose();
    if (this.playerRig) {
      disposeHumanRig(this.playerRig);
    }
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.scene.environment = null;
    this.textures?.dispose();
    this.audio.dispose();
    this.renderer?.dispose();
  }
}
