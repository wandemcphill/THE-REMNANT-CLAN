import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PLAYER_ARA_PRESET, getAvailableCities } from './contracts/cityCatalogue';
import { LocalDevHostAdapter } from './contracts/localHostAdapter';
import {
  AraCarryPropId,
  AraEmoteId,
  AraExpressionId,
  CityId,
  DayNightCycleMode,
  EngineHudSnapshot,
  EnvironmentPresetId,
  InteriorType,
  JapaHostAdapter,
  Phase3HubTab,
  Phase4HubTab,
  Phase7HubTab,
  Phase8HubTab,
  Phase9HubTab,
  PhoneSectionTab,
  QuestDispatchTab,
  SharedSocialHubTab,
  WeatherCondition,
  WeatherMode,
} from './contracts/types';
import { HudOverlay } from './ui/HudOverlay';
import { PauseModal, TravelModal } from './ui/Modals';
import { TitleScreen } from './ui/TitleScreen';
import { JapaEngine } from './world/JapaEngine';
import type { MinimapMode } from './sim/minimapProjection';
import type { JapaQuestHostPort } from '@/lib/japa/quests';
import { createInitialQuestDispatchState, getActiveQuestHudSummary } from './sim/questDispatch';
import {
  DEFAULT_VITALS,
  deriveLocomotionModifiers,
  JapaPhase2HostPort,
} from '@/lib/japa/phase2';
import {
  BiographyPatch,
  createInitialIdentityState,
  JapaPhase3HostPort,
  toPhase3HudSlice,
} from '@/lib/japa/phase3';
import {
  ConsentBoundaryPatch,
  createInitialRelationshipsState,
  JapaPhase4HostPort,
  RelationshipStage,
  SocialInteractionKind,
  toPhase4HudSlice,
} from '@/lib/japa/phase4';
import {
  createInitialSocialPhoneState,
  JapaPhase5HostPort,
  LocationShareScope,
  PresenceStatus,
  toPhase5HudSlice,
} from '@/lib/japa/phase5';
import {
  createInitialSharedSocialState,
  JapaPhase6HostPort,
  SharedEventCategory,
  toPhase6HudSlice,
} from '@/lib/japa/phase6';
import {
  createInitialVenturesState,
  JapaPhase7HostPort,
  toPhase7HudSlice,
} from '@/lib/japa/phase7';
import {
  createInitialConsequencesState,
  JapaPhase8HostPort,
  toPhase8HudSlice,
} from '@/lib/japa/phase8';
import {
  createInitialProductionState,
  FeedbackCategory,
  GraphicsQualityTier,
  JapaPhase9HostPort,
  ProductionSettings,
  toPhase9HudSlice,
} from '@/lib/japa/phase9';

export interface JapaWorldModuleProps {
  /**
   * Authoritative TRC host adapter supplied by Grok when mounted inside TRC.
   * Defaults to LocalDevHostAdapter for isolated development preview.
   */
  hostAdapter?: JapaHostAdapter;
  /**
   * Authoritative TRC Phase 2 vitals host port supplied by Grok when mounted inside TRC.
   * Defaults to LocalPredictivePhase2HostPort using `applyDailyLifeActionLocal`.
   */
  phase2HostPort?: JapaPhase2HostPort;
  /**
   * Authoritative TRC Phase 3 identity/education/career host port supplied by Grok.
   * Defaults to LocalPredictivePhase3HostPort using `applyPhase3ActionLocal`.
   */
  phase3HostPort?: JapaPhase3HostPort;
  /**
   * Authoritative TRC Phase 4 relationships/emotions/boundaries host port supplied by Grok.
   * Defaults to LocalPredictivePhase4HostPort until `/api/japa/relationships` ships.
   */
  phase4HostPort?: JapaPhase4HostPort;
  /**
   * Authoritative TRC Phase 5 phone/discovery/presence host port supplied by Grok.
   * Defaults to LocalPredictivePhase5HostPort until `/api/japa/social` ships.
   */
  phase5HostPort?: JapaPhase5HostPort;
  /**
   * Authoritative TRC Phase 6 shared events & soft Favor ledger host port supplied by Grok.
   * Defaults to LocalPredictivePhase6HostPort until `/api/japa/shared` ships.
   */
  phase6HostPort?: JapaPhase6HostPort;
  /**
   * Authoritative TRC Phase 7 ventures, property, migration & remittance host port.
   * Defaults to LocalPredictivePhase7HostPort until `TrcPhase7HostPort` mounts.
   */
  phase7HostPort?: JapaPhase7HostPort;
  /**
   * Authoritative TRC Phase 8 civic standing, safety, ageing & legacy host port.
   * Defaults to LocalPredictivePhase8HostPort until `TrcPhase8HostPort` mounts.
   */
  phase8HostPort?: JapaPhase8HostPort;
  /**
   * Authoritative TRC Phase 9 settings, telemetry, notices & readiness host port.
   * Defaults to LocalPredictivePhase9HostPort until `TrcPhase9HostPort` mounts.
   */
  phase9HostPort?: JapaPhase9HostPort;
  /**
   * TRC patch (see japa/reports/studio-quest-reward-claim-request.md): when present, quest rewards are
   * claimed from the TRC server instead of being added to the in-memory HUD state.
   */
  questHostPort?: JapaQuestHostPort;
}

export const JapaWorldModule: React.FC<JapaWorldModuleProps> = ({
  hostAdapter,
  phase2HostPort,
  phase3HostPort,
  phase4HostPort,
  phase5HostPort,
  phase6HostPort,
  phase7HostPort,
  phase8HostPort,
  phase9HostPort,
  questHostPort,
}) => {
  const adapter = useMemo(() => hostAdapter ?? new LocalDevHostAdapter(), [hostAdapter]);
  const identity = useMemo(() => adapter.getAuthenticatedIdentity(), [adapter]);
  const initialSave = useMemo(() => adapter.loadPlayerState(), [adapter]);
  const defaultCity = initialSave?.cityId ?? getAvailableCities()[0].cityId;
  const defaultPreset = initialSave?.playerCharacterPreset ?? DEFAULT_PLAYER_ARA_PRESET;
  const defaultCarryProp: AraCarryPropId = initialSave?.playerCarryProp ?? 'default';
  const defaultExpression: AraExpressionId = initialSave?.playerExpression ?? 'neutral';

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<JapaEngine | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [vitalsOpen, setVitalsOpen] = useState(true);
  const [identityHubTab, setIdentityHubTab] = useState<Phase3HubTab | null>(null);
  const [relationshipsHubTab, setRelationshipsHubTab] = useState<Phase4HubTab | null>(null);
  const [phoneTab, setPhoneTab] = useState<PhoneSectionTab | null>(null);
  const [sharedHubTab, setSharedHubTab] = useState<SharedSocialHubTab | null>(null);
  const [venturesHubTab, setVenturesHubTab] = useState<Phase7HubTab | null>(null);
  const [consequencesHubTab, setConsequencesHubTab] = useState<Phase8HubTab | null>(null);
  const [productionHubTab, setProductionHubTab] = useState<Phase9HubTab | null>(null);
  const [dispatchHubTab, setDispatchHubTab] = useState<QuestDispatchTab | null>(null);
  const [envPanelOpen, setEnvPanelOpen] = useState(false);
  const [charPanelOpen, setCharPanelOpen] = useState(false);
  const [minimapExpanded, setMinimapExpanded] = useState(true);
  const [minimapMode, setMinimapMode] = useState<MinimapMode>('district');
  const [travelOpen, setTravelOpen] = useState(false);

  const [hud, setHud] = useState<EngineHudSnapshot>(() => {
    const initialMods = deriveLocomotionModifiers(DEFAULT_VITALS);
    const initialIdState = createInitialIdentityState(
      identity.playerCharacterId,
      identity.playerCharacterName,
      defaultCity,
      defaultPreset,
    );
    const initialRelState = createInitialRelationshipsState(
      identity.playerCharacterId,
      defaultCity,
      initialIdState.biography.ageYears,
    );
    const initialSocialState = createInitialSocialPhoneState(
      identity.playerCharacterId,
      identity.playerCharacterName,
      defaultCity,
      initialIdState.biography.ageYears,
    );
    const initialSharedState = createInitialSharedSocialState(
      identity.playerCharacterId,
      defaultCity,
    );
    const initialVenturesState = createInitialVenturesState(
      identity.playerCharacterId,
      defaultCity,
    );
    const initialConsequencesState = createInitialConsequencesState(
      identity.playerCharacterId,
      defaultCity,
    );
    const initialProductionState = createInitialProductionState(
      identity.playerCharacterId,
      defaultCity,
    );
    const initialDispatchState = createInitialQuestDispatchState(
      identity.playerCharacterId,
      defaultCity,
    );
    const initialActiveQuest = getActiveQuestHudSummary(
      initialDispatchState,
      defaultCity,
      -7.5,
      16,
      false,
    );
    return {
      screenState: 'title',
      cityId: defaultCity,
      cityName: defaultCity === 'london' ? 'London' : defaultCity === 'atlanta' ? 'Atlanta' : 'Lagos',
      districtName: '',
      activeInteriorName: null,
      activeInteriorType: null,
      activeVehicleName: null,
      speedKmh: 0,
      gearLabel: 'FOOT',
      pose: 'idle',
      timeOfDay: 16.2,
      dayPhaseLabel: 'Afternoon',
      dayNightCycleMode: 'live_cycle',
      dynamicWeatherEnabled: true,
      weather: 'clear',
      fogEnabled: false,
      heatHazeEnabled: false,
      weatherCondition: 'clear',
      weatherConditionLabel: 'Clear Skies',
      cameraMode: 'third_person',
      nearbyInteractable: null,
      playerPos: { x: -7.5, y: 0, z: 16 },
      minimap: {
        bounds: { minX: -34, maxX: 34, minZ: -38, maxZ: 38 },
        playerHeading: Math.PI,
        roadMarkingStyle:
          defaultCity === 'atlanta'
            ? 'us_double_yellow'
            : defaultCity === 'london'
              ? 'uk_dashed_zebra'
              : 'lagos_white_curb',
        buildings: [],
        drivableVehicles: [],
        trafficVehicles: [],
      },
      playerAvatarName: defaultPreset,
      playerAvatarPreset: defaultPreset,
      playerAvatarSource: 'loading_ara3d',
      playerCarryProp: defaultCarryProp,
      playerExpression: defaultExpression,
      araLoadedCount: 0,
      araTotalCount: 5,
      araVehiclesLoaded: 0,
      araVehiclesTotal: 3,
      worldModelsLoaded: 0,
      worldModelsTotal: 0,
      activePedestrianCount: 0,
      activeTrafficCount: 0,
      trafficSignalPhase: 'ns_green',
      vitals: {
        vitals: { ...DEFAULT_VITALS },
        vitalRevision: 1,
        fitnessProgress: 20,
        locomotionWalkMul: initialMods.walkMul,
        sprintAllowed: initialMods.sprintAllowed,
        postureState: initialMods.postureState,
        locomotionReason: initialMods.reason,
        activeEffects: [],
        authorityMode: phase2HostPort?.authorityMode ?? 'local_predictive',
      },
      activeDailyLifeMenu: null,
      identity: toPhase3HudSlice(
        initialIdState,
        phase3HostPort?.authorityMode ?? 'local_predictive',
      ),
      identityState: initialIdState,
      relationships: toPhase4HudSlice(
        initialRelState,
        phase4HostPort?.authorityMode ?? 'local_predictive',
      ),
      relationshipsState: initialRelState,
      social: toPhase5HudSlice(
        initialSocialState,
        phase5HostPort?.authorityMode ?? 'local_predictive',
      ),
      socialState: initialSocialState,
      shared: toPhase6HudSlice(
        initialSharedState,
        phase6HostPort?.authorityMode ?? 'local_predictive',
      ),
      sharedState: initialSharedState,
      ventures: toPhase7HudSlice(
        initialVenturesState,
        phase7HostPort?.authorityMode ?? 'local_predictive',
      ),
      venturesState: initialVenturesState,
      consequences: toPhase8HudSlice(
        initialConsequencesState,
        phase8HostPort?.authorityMode ?? 'local_predictive',
      ),
      consequencesState: initialConsequencesState,
      production: toPhase9HudSlice(
        initialProductionState,
        phase9HostPort?.authorityMode ?? 'local_predictive',
      ),
      productionState: initialProductionState,
      questDispatchState: initialDispatchState,
      activeQuest: initialActiveQuest,
      toastMessage: null,
      isSoftwareGl: false,
      fpsEstimate: 60,
    };
  });

  // Mount Three.js engine once in isolated ref container so React UI re-renders never reset WebGL
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const params = new URLSearchParams(window.location.search);
    const paramCity = params.get('city') as CityId | null;
    const autoStart = params.get('autostart') === '1';

    let engine: JapaEngine | null = null;
    try {
      engine = new JapaEngine(
        el,
        adapter,
        {
          onHudUpdate: (snap) => setHud(snap),
          onOpenIdentityHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setRelationshipsHubTab(null);
            setPhoneTab(null);
            setSharedHubTab(null);
            setVenturesHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(null);
            setIdentityHubTab(tab);
          },
          onOpenRelationshipsHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setPhoneTab(null);
            setSharedHubTab(null);
            setVenturesHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(null);
            setRelationshipsHubTab(tab);
          },
          onOpenPhone: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setRelationshipsHubTab(null);
            setSharedHubTab(null);
            setVenturesHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(null);
            setPhoneTab(tab);
          },
          onOpenSharedHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setRelationshipsHubTab(null);
            setPhoneTab(null);
            setVenturesHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(null);
            setSharedHubTab(tab);
          },
          onOpenVenturesHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setRelationshipsHubTab(null);
            setPhoneTab(null);
            setSharedHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(null);
            setVenturesHubTab(tab);
          },
          onOpenConsequencesHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setRelationshipsHubTab(null);
            setPhoneTab(null);
            setSharedHubTab(null);
            setVenturesHubTab(null);
            setProductionHubTab(null);
            setConsequencesHubTab(tab);
          },
          onOpenProductionHub: (tab) => {
            setEnvPanelOpen(false);
            setCharPanelOpen(false);
            setIdentityHubTab(null);
            setRelationshipsHubTab(null);
            setPhoneTab(null);
            setSharedHubTab(null);
            setVenturesHubTab(null);
            setConsequencesHubTab(null);
            setProductionHubTab(tab);
          },
          onWebglError: (msg) => setWebglError(msg),
        },
        paramCity ?? undefined,
        phase2HostPort,
        phase3HostPort,
        phase4HostPort,
        phase5HostPort,
        phase6HostPort,
        phase7HostPort,
        phase8HostPort,
        phase9HostPort,
        questHostPort,
      );
      engineRef.current = engine;
      const weatherParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('weather')
          : null;
      if (
        weatherParam === 'clear' ||
        weatherParam === 'tropical_rainstorm' ||
        weatherParam === 'london_fog' ||
        weatherParam === 'atlanta_heat_haze'
      ) {
        engine.setWeatherCondition(weatherParam, true);
      }
      if (autoStart) {
        engine.startGame();
      }
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL viewport.');
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, [
    adapter,
    phase2HostPort,
    phase3HostPort,
    phase4HostPort,
    phase5HostPort,
    phase6HostPort,
    phase7HostPort,
    phase8HostPort,
    phase9HostPort,
    questHostPort,
  ]);

  // Global hotkeys (M mute, H dock, N vitals, J career, B bonds, K phone, G shared, U ventures, I civic, O settings, L env, C character, T travel, Esc close hub)
  useEffect(() => {
    const closeAllHubs = () => {
      setEnvPanelOpen(false);
      setCharPanelOpen(false);
      setIdentityHubTab(null);
      setRelationshipsHubTab(null);
      setPhoneTab(null);
      setSharedHubTab(null);
      setVenturesHubTab(null);
      setConsequencesHubTab(null);
      setProductionHubTab(null);
      setDispatchHubTab(null);
    };

    const onKey = (e: KeyboardEvent) => {
      if (hud.screenState !== 'playing') return;
      if (
        e.code === 'Escape' &&
        (identityHubTab ||
          relationshipsHubTab ||
          phoneTab ||
          sharedHubTab ||
          venturesHubTab ||
          consequencesHubTab ||
          productionHubTab ||
          dispatchHubTab)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeAllHubs();
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.tagName === 'SELECT' ||
          targetEl.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'KeyM') {
        setMuted((prev) => {
          const next = !prev;
          engineRef.current?.setMuted(next);
          return next;
        });
      } else if (e.code === 'KeyH') {
        setDockExpanded((prev) => !prev);
      } else if (e.code === 'KeyN') {
        setVitalsOpen((prev) => !prev);
      } else if (e.code === 'KeyJ') {
        const next = identityHubTab ? null : 'overview';
        closeAllHubs();
        setIdentityHubTab(next);
      } else if (e.code === 'KeyB') {
        const next = relationshipsHubTab ? null : 'bonds';
        closeAllHubs();
        setRelationshipsHubTab(next);
      } else if (e.code === 'KeyK') {
        const next = phoneTab ? null : 'contacts';
        closeAllHubs();
        setPhoneTab(next);
      } else if (e.code === 'KeyG') {
        const next = sharedHubTab ? null : 'events';
        closeAllHubs();
        setSharedHubTab(next);
      } else if (e.code === 'KeyU') {
        const next = venturesHubTab ? null : 'properties';
        closeAllHubs();
        setVenturesHubTab(next);
      } else if (e.code === 'KeyI') {
        const next = consequencesHubTab ? null : 'civic';
        closeAllHubs();
        setConsequencesHubTab(next);
      } else if (e.code === 'KeyO') {
        const next = productionHubTab ? null : 'settings';
        closeAllHubs();
        setProductionHubTab(next);
      } else if (e.code === 'KeyL') {
        const next = !envPanelOpen;
        closeAllHubs();
        setEnvPanelOpen(next);
      } else if (e.code === 'KeyC') {
        const next = !charPanelOpen;
        closeAllHubs();
        setCharPanelOpen(next);
      } else if (e.code === 'KeyT') {
        setTravelOpen((prev) => !prev);
      } else if (e.code === 'KeyZ') {
        setMinimapExpanded((prev) => !prev);
      } else if (e.code === 'KeyQ') {
        const next: QuestDispatchTab | null = dispatchHubTab ? null : 'dispatches';
        closeAllHubs();
        setDispatchHubTab(next);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    hud.screenState,
    identityHubTab,
    relationshipsHubTab,
    phoneTab,
    sharedHubTab,
    venturesHubTab,
    consequencesHubTab,
    productionHubTab,
    dispatchHubTab,
    envPanelOpen,
    charPanelOpen,
  ]);

  const handleSelectTitleCity = useCallback((cityId: CityId) => {
    engineRef.current?.loadCity(cityId, null);
  }, []);

  const handleStart = useCallback(() => {
    setTravelOpen(false);
    engineRef.current?.startGame();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCameraMode();
  }, []);

  const handlePause = useCallback(() => {
    setTravelOpen(false);
    engineRef.current?.setScreenState('paused');
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setScreenState('playing');
  }, []);

  const handleTravelCity = useCallback((cityId: CityId) => {
    const ok = engineRef.current?.travelToCity(cityId);
    if (ok) {
      setTravelOpen(false);
      engineRef.current?.setScreenState('playing');
    }
  }, []);

  const handleSelectPreset = useCallback((presetId: EnvironmentPresetId) => {
    engineRef.current?.applyEnvironmentPreset(presetId);
  }, []);

  const handleSetTimeOfDay = useCallback((h: number) => {
    engineRef.current?.setTimeOfDay(h);
  }, []);

  const handleSetCycleMode = useCallback((mode: DayNightCycleMode) => {
    engineRef.current?.setDayNightCycleMode(mode);
  }, []);

  const handleToggleDynamicWeather = useCallback(() => {
    engineRef.current?.setDynamicWeatherEnabled(!hud.dynamicWeatherEnabled);
  }, [hud.dynamicWeatherEnabled]);

  const handleSetWeather = useCallback((w: WeatherMode) => {
    engineRef.current?.setWeather(w);
  }, []);

  const handleToggleFog = useCallback(() => {
    engineRef.current?.setFogEnabled(!hud.fogEnabled);
  }, [hud.fogEnabled]);

  const handleToggleHeatHaze = useCallback(() => {
    engineRef.current?.setHeatHazeEnabled(!hud.heatHazeEnabled);
  }, [hud.heatHazeEnabled]);

  const handleSelectWeatherCondition = useCallback((condition: WeatherCondition) => {
    engineRef.current?.setWeatherCondition(condition);
  }, []);

  const handleQuickDrive = useCallback((vehicleIndex = 0) => {
    engineRef.current?.quickEnterVehicle(vehicleIndex);
  }, []);

  const handleQuickInterior = useCallback((t: InteriorType) => {
    engineRef.current?.quickEnterBuilding(t);
  }, []);

  const handleExitInterior = useCallback(() => {
    engineRef.current?.exitActiveBuilding();
  }, []);

  const handlePrimaryInteract = useCallback(() => {
    engineRef.current?.triggerPrimaryInteraction();
  }, []);

  const handleSelectCharacter = useCallback((presetOrUrl: string) => {
    void engineRef.current?.setPlayerCharacter(presetOrUrl, true);
  }, []);

  const handleSelectCarryProp = useCallback((carryProp: AraCarryPropId) => {
    engineRef.current?.setPlayerCarryProp(carryProp);
  }, []);

  const handleSelectExpression = useCallback((expression: AraExpressionId) => {
    engineRef.current?.setPlayerExpression(expression);
  }, []);

  const handleTriggerEmote = useCallback((emote: AraEmoteId) => {
    engineRef.current?.triggerPlayerEmote(emote);
  }, []);

  const handleToggleEnvPanel = useCallback(() => {
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setEnvPanelOpen((p) => !p);
  }, []);

  const handleToggleCharPanel = useCallback(() => {
    setEnvPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setCharPanelOpen((p) => !p);
  }, []);

  const handleSofaRest = useCallback(() => {
    engineRef.current?.triggerSofaRest();
  }, []);

  const handleSelectDailyFood = useCallback((itemId: string) => {
    engineRef.current?.selectDailyLifeFood(itemId);
  }, []);

  const handleSelectDailyGym = useCallback((activityId: string) => {
    engineRef.current?.selectDailyLifeGym(activityId);
  }, []);

  const handleCloseDailyMenu = useCallback(() => {
    engineRef.current?.closeDailyLifeMenu();
  }, []);

  const handleQuickFitness = useCallback(() => {
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    engineRef.current?.quickGoToFitnessStation();
  }, []);

  const handleQuickCampus = useCallback(() => {
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    engineRef.current?.quickGoToCampusKiosk();
  }, []);

  const handleQuickPlaza = useCallback(() => {
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    engineRef.current?.quickGoToPlazaBoard();
  }, []);

  const handleOpenIdentityHub = useCallback((tab: Phase3HubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setIdentityHubTab(tab);
  }, []);

  const handleOpenDispatchHub = useCallback((tab: QuestDispatchTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(tab);
  }, []);

  const handleCloseDispatchHub = useCallback(() => {
    setDispatchHubTab(null);
  }, []);

  const handleAcceptAndTrackQuest = useCallback((questId: string) => {
    engineRef.current?.acceptAndTrackQuest(questId);
  }, []);

  const handleResolveQuestDecision = useCallback((questId: string, choiceId: string) => {
    engineRef.current?.resolveQuestDecision(questId, choiceId);
    setDispatchHubTab('chronicle');
  }, []);

  const handleNavigateQuestWaypoint = useCallback((questId?: string) => {
    engineRef.current?.navigateToQuestWaypoint(questId);
  }, []);

  const handleCloseIdentityHub = useCallback(() => {
    setIdentityHubTab(null);
  }, []);

  const handleOpenRelationshipsHub = useCallback((tab: Phase4HubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setRelationshipsHubTab(tab);
  }, []);

  const handleCloseRelationshipsHub = useCallback(() => {
    setRelationshipsHubTab(null);
  }, []);

  const handleOpenPhone = useCallback((tab: PhoneSectionTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setPhoneTab(tab);
  }, []);

  const handleClosePhone = useCallback(() => {
    setPhoneTab(null);
  }, []);

  const handleOpenSharedHub = useCallback((tab: SharedSocialHubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setSharedHubTab(tab);
  }, []);

  const handleCloseSharedHub = useCallback(() => {
    setSharedHubTab(null);
  }, []);

  const handleOpenVenturesHub = useCallback((tab: Phase7HubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setVenturesHubTab(tab);
  }, []);

  const handleCloseVenturesHub = useCallback(() => {
    setVenturesHubTab(null);
  }, []);

  const handleOpenConsequencesHub = useCallback((tab: Phase8HubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setProductionHubTab(null);
    setDispatchHubTab(null);
    setConsequencesHubTab(tab);
  }, []);

  const handleCloseConsequencesHub = useCallback(() => {
    setConsequencesHubTab(null);
  }, []);

  const handleOpenProductionHub = useCallback((tab: Phase9HubTab) => {
    setEnvPanelOpen(false);
    setCharPanelOpen(false);
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setConsequencesHubTab(null);
    setDispatchHubTab(null);
    setProductionHubTab(tab);
  }, []);

  const handleCloseProductionHub = useCallback(() => {
    setProductionHubTab(null);
  }, []);

  const handleQuickVentures = useCallback(() => {
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setConsequencesHubTab(null);
    setProductionHubTab(null);
    engineRef.current?.quickGoToVentureTerminal();
  }, []);

  const handleQuickCivic = useCallback(() => {
    setIdentityHubTab(null);
    setRelationshipsHubTab(null);
    setPhoneTab(null);
    setSharedHubTab(null);
    setVenturesHubTab(null);
    setProductionHubTab(null);
    engineRef.current?.quickGoToCivicKiosk();
  }, []);

  const handleUpdateBiography = useCallback((patch: BiographyPatch) => {
    return engineRef.current?.updateBiography(patch) ?? Promise.resolve(null);
  }, []);

  const handleEnrollCourse = useCallback((courseId: string) => {
    return engineRef.current?.enrollCourse(courseId) ?? Promise.resolve(null);
  }, []);

  const handleStudySession = useCallback(() => {
    return engineRef.current?.runStudySession() ?? Promise.resolve(null);
  }, []);

  const handleSitExam = useCallback((examId: string) => {
    return engineRef.current?.sitExam(examId) ?? Promise.resolve(null);
  }, []);

  const handleApplyJob = useCallback((jobId: string) => {
    return engineRef.current?.applyJob(jobId) ?? Promise.resolve(null);
  }, []);

  const handleAcceptJob = useCallback((jobId: string) => {
    return engineRef.current?.acceptJob(jobId) ?? Promise.resolve(null);
  }, []);

  const handleResignJob = useCallback(() => {
    return engineRef.current?.resignJob() ?? Promise.resolve(null);
  }, []);

  const handleWorkShift = useCallback(() => {
    return engineRef.current?.runWorkShift() ?? Promise.resolve(null);
  }, []);

  // Phase 4 handlers
  const handleSocialInteract = useCallback(
    (subjectId: string, interactionKind: SocialInteractionKind, venueId?: string) => {
      return engineRef.current?.socialInteract(subjectId, interactionKind, venueId) ?? Promise.resolve(null);
    },
    [],
  );

  const handleProposeStage = useCallback((subjectId: string, targetStage: RelationshipStage) => {
    return engineRef.current?.proposeRelationshipStage(subjectId, targetStage) ?? Promise.resolve(null);
  }, []);

  const handleUpdateBoundaries = useCallback((patch: ConsentBoundaryPatch) => {
    return engineRef.current?.updateConsentBoundaries(patch) ?? Promise.resolve(null);
  }, []);

  const handleToggleBlockRelationship = useCallback((subjectId: string, blocked?: boolean) => {
    return engineRef.current?.toggleBlockRelationship(subjectId, blocked) ?? Promise.resolve(null);
  }, []);

  const handleReportRelationshipSubject = useCallback((subjectId: string, reason?: string) => {
    return engineRef.current?.reportRelationshipSubject(subjectId, reason) ?? Promise.resolve(null);
  }, []);

  // Phase 5 handlers
  const handleUpdatePresence = useCallback(
    (patch: {
      status?: PresenceStatus;
      discoverable?: boolean;
      locationSharing?: LocationShareScope;
      locationDurationMinutes?: number;
    }) => {
      return engineRef.current?.updatePresenceProfile(patch) ?? Promise.resolve(null);
    },
    [],
  );

  const handleCheckinLobbyNode = useCallback((lobbyNodeLabel?: string) => {
    return engineRef.current?.checkinLobbyNode(lobbyNodeLabel) ?? Promise.resolve(null);
  }, []);

  const handleIntroducePeer = useCallback((peerId: string) => {
    return engineRef.current?.introduceNearbyPeer(peerId) ?? Promise.resolve(null);
  }, []);

  const handleExchangePeerContact = useCallback((peerId: string) => {
    return engineRef.current?.exchangePeerContact(peerId) ?? Promise.resolve(null);
  }, []);

  const handleDeclinePeer = useCallback((peerId: string) => {
    return engineRef.current?.declineNearbyPeer(peerId) ?? Promise.resolve(null);
  }, []);

  const handleSendMessage = useCallback(
    (contactId: string, body: string, kind: 'text' | 'voice_note' = 'text') => {
      return engineRef.current?.sendPhoneMessage(contactId, body, kind) ?? Promise.resolve(null);
    },
    [],
  );

  const handleMarkThreadRead = useCallback((contactId: string) => {
    return engineRef.current?.markPhoneThreadRead(contactId) ?? Promise.resolve(null);
  }, []);

  const handleSendInvitation = useCallback(
    (contactId: string, title: string, venueLabel: string, note?: string) => {
      return engineRef.current?.sendPhoneInvitation(contactId, title, venueLabel, note) ?? Promise.resolve(null);
    },
    [],
  );

  const handleRespondInvitation = useCallback(
    (invitationId: string, response: 'accepted' | 'declined') => {
      return engineRef.current?.respondPhoneInvitation(invitationId, response) ?? Promise.resolve(null);
    },
    [],
  );

  const handleToggleMuteContact = useCallback((contactId: string) => {
    return engineRef.current?.toggleMutePhoneContact(contactId) ?? Promise.resolve(null);
  }, []);

  const handleToggleBlockContact = useCallback((contactId: string) => {
    return engineRef.current?.toggleBlockPhoneContact(contactId) ?? Promise.resolve(null);
  }, []);

  const handleReportContact = useCallback((contactId: string, reason?: string) => {
    return engineRef.current?.reportPhoneContact(contactId, reason) ?? Promise.resolve(null);
  }, []);

  // Phase 6 handlers
  const handleHostSharedEvent = useCallback(
    (payload: {
      title: string;
      venueLabel: string;
      category: SharedEventCategory;
      description: string;
      startsLabel?: string;
    }) => {
      return engineRef.current?.hostSharedEvent(payload) ?? Promise.resolve(null);
    },
    [],
  );

  const handleAttendSharedEvent = useCallback((eventId: string) => {
    return engineRef.current?.attendSharedEvent(eventId) ?? Promise.resolve(null);
  }, []);

  const handleSendSoftGift = useCallback(
    (giftId: string, recipientId: string, recipientName: string, note?: string) => {
      return engineRef.current?.sendSoftGift(giftId, recipientId, recipientName, note) ?? Promise.resolve(null);
    },
    [],
  );

  // Phase 7 handlers
  const handleLeaseProperty = useCallback((propertyId: string) => {
    void engineRef.current?.leaseProperty(propertyId);
  }, []);
  const handleAcquireProperty = useCallback((propertyId: string) => {
    void engineRef.current?.acquireProperty(propertyId);
  }, []);
  const handleMaintainProperty = useCallback((propertyId: string) => {
    void engineRef.current?.maintainProperty(propertyId);
  }, []);
  const handleLaunchVenture = useCallback((ventureId: string) => {
    void engineRef.current?.launchVenture(ventureId);
  }, []);
  const handleRunVentureCycle = useCallback((ventureId: string) => {
    void engineRef.current?.runVentureCycle(ventureId);
  }, []);
  const handleHireStaff = useCallback((ventureId: string) => {
    void engineRef.current?.hireVentureStaff(ventureId);
  }, []);
  const handleApplyPermit = useCallback((targetCityId: CityId) => {
    void engineRef.current?.applyMigrationPermit(targetCityId);
  }, []);
  const handleRelocateCity = useCallback((targetCityId: CityId) => {
    void engineRef.current?.relocateHomeCity(targetCityId);
  }, []);
  const handleSendRemittance = useCallback(
    (channelId: string, recipientLabel: string, note: string) => {
      void engineRef.current?.sendDiasporaRemittance(channelId, recipientLabel, note);
    },
    [],
  );

  // Phase 8 handlers
  const handleOpenCivicCase = useCallback((caseTemplateId: string) => {
    void engineRef.current?.openCivicCase(caseTemplateId);
  }, []);
  const handleAttendHearing = useCallback(
    (
      caseId: string,
      response: 'mediate_amicably' | 'submit_documentation' | 'accept_community_service',
    ) => {
      void engineRef.current?.attendCivicHearing(caseId, response);
    },
    [],
  );
  const handleCompleteService = useCallback((serviceId: string) => {
    void engineRef.current?.completeCommunityService(serviceId);
  }, []);
  const handleCompleteSafetyCourse = useCallback((courseId: string) => {
    void engineRef.current?.completeSafetyCourse(courseId);
  }, []);
  const handleAdvanceLifeStage = useCallback(() => {
    void engineRef.current?.advanceLifeStage();
  }, []);
  const handleUpdateLegacyPlan = useCallback(
    (payload: { beneficiaryName: string; estateDirective: string; memorialNote: string }) => {
      void engineRef.current?.updateLegacyPlan(payload);
    },
    [],
  );
  const handleRetirePermanently = useCallback((confirmPermanent: boolean, note?: string) => {
    void engineRef.current?.retirePermanently(confirmPermanent, note);
  }, []);
  const handleRecordCanonicalDeath = useCallback((confirmPermanent: boolean, note?: string) => {
    void engineRef.current?.recordCanonicalDeath(confirmPermanent, note);
  }, []);

  // Phase 9 handlers
  const handleUpdateProductionSettings = useCallback(
    (patch: {
      audioVolume?: number;
      audioMuted?: boolean;
      graphicsQuality?: GraphicsQualityTier;
      reducedMotion?: boolean;
      highContrast?: boolean;
      fontScale?: ProductionSettings['fontScale'];
      contentComfort?: Partial<ProductionSettings['contentComfort']>;
    }) => {
      if (typeof patch.audioMuted === 'boolean') {
        setMuted(patch.audioMuted);
      }
      void engineRef.current?.updateProductionSettings(patch);
    },
    [],
  );
  const handleSetTelemetryConsent = useCallback((consented: boolean) => {
    void engineRef.current?.setTelemetryConsent(consented);
  }, []);
  const handleDismissTelemetryPrompt = useCallback(() => {
    void engineRef.current?.dismissTelemetryPrompt();
  }, []);
  const handleAcknowledgeNotice = useCallback((noticeId: string) => {
    void engineRef.current?.acknowledgeDistrictNotice(noticeId);
  }, []);
  const handleToggleFollowWorldCharacter = useCallback((characterId: string) => {
    void engineRef.current?.toggleFollowWorldCharacter(characterId);
  }, []);
  const handleMeetWorldCharacter = useCallback((characterId: string) => {
    void engineRef.current?.meetWorldCharacter(characterId);
  }, []);
  const handleAdvanceWorldSim = useCallback(() => {
    void engineRef.current?.advanceWorldCharacterSimulation();
  }, []);
  const handleSubmitFeedback = useCallback((category: FeedbackCategory, summary: string) => {
    void engineRef.current?.submitDistrictFeedback(category, summary);
  }, []);

  return (
    <main
      className="relative w-full h-full overflow-hidden bg-[#0e1116]"
      data-testid="japa-world-module"
      data-city={hud.cityId}
      data-interior={hud.activeInteriorType ?? 'outdoors'}
      data-vehicle={hud.activeVehicleName ? 'driving' : 'foot'}
      data-avatar-source={hud.playerAvatarSource}
      data-avatar-name={hud.playerAvatarName}
      data-ara-loaded={`${hud.araLoadedCount}/${hud.araTotalCount}`}
      data-ara-vehicles={`${hud.araVehiclesLoaded}/${hud.araVehiclesTotal}`}
      data-world-models={`${hud.worldModelsLoaded}/${hud.worldModelsTotal}`}
      data-pedestrians={hud.activePedestrianCount}
      data-traffic-count={hud.activeTrafficCount}
      data-traffic-signal={hud.trafficSignalPhase}
      data-time-of-day={hud.timeOfDay.toFixed(2)}
      data-day-phase={hud.dayPhaseLabel}
      data-weather={hud.weather}
      data-fog={hud.fogEnabled ? 'true' : 'false'}
      data-heat-haze={hud.heatHazeEnabled ? 'true' : 'false'}
      data-weather-condition={hud.weatherCondition}
      data-cycle-mode={hud.dayNightCycleMode}
      data-dynamic-weather={hud.dynamicWeatherEnabled ? 'true' : 'false'}
      data-pose={hud.pose}
      data-expression={hud.playerExpression}
      data-vital-revision={hud.vitals.vitalRevision}
      data-locomotion-mul={hud.vitals.locomotionWalkMul}
      data-sprint-allowed={hud.vitals.sprintAllowed ? 'true' : 'false'}
      data-vital-hunger={Math.round(hud.vitals.vitals.hunger)}
      data-vital-hydration={Math.round(hud.vitals.vitals.hydration)}
      data-vital-energy={Math.round(hud.vitals.vitals.energy)}
      data-vital-hygiene={Math.round(hud.vitals.vitals.hygiene)}
      data-vital-fitness={Math.round(hud.vitals.vitals.fitness)}
      data-vital-health={Math.round(hud.vitals.vitals.health)}
      data-identity-revision={hud.identity.identityRevision}
      data-education-stage={hud.identity.educationStage}
      data-course-progress={hud.identity.courseProgress}
      data-credentials-count={hud.identity.earnedCredentialCount}
      data-employment-status={hud.identity.employmentStatus}
      data-career-standing={hud.identity.careerStanding}
      data-phase4-revision={hud.relationships.relationshipsRevision}
      data-bonds-count={hud.relationships.activeBondCount}
      data-phase5-revision={hud.social.socialRevision}
      data-presence-status={hud.social.presenceStatus}
      data-phase6-revision={hud.shared.sharedRevision}
      data-favor-balance={hud.shared.favorBalance}
      data-phase7-revision={hud.ventures.venturesRevision}
      data-venture-equity={hud.ventures.ventureEquity}
      data-phase8-revision={hud.consequences.consequencesRevision}
      data-life-stage={hud.consequences.lifeStage}
      data-phase9-revision={hud.production.productionRevision}
      data-telemetry-consent={hud.production.telemetryConsented ? 'true' : 'false'}
      data-reduced-motion={hud.productionState.settings.reducedMotion ? 'true' : 'false'}
      data-high-contrast={hud.productionState.settings.highContrast ? 'true' : 'false'}
      data-font-scale={hud.productionState.settings.fontScale}
    >
      {/* Isolated full-bleed 3D WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        data-testid="japa-webgl-canvas-mount"
        className="w-full h-full"
      />

      {webglError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-[#0e1116]">
          <div className="max-w-md p-6 rounded-lg border border-white/15 bg-[#151a23]">
            <h1 className="font-display text-xl font-bold mb-2">3D Viewport Unavailable</h1>
            <p className="text-sm text-[#c7c2b6]">{webglError}</p>
          </div>
        </div>
      )}

      {hud.screenState === 'title' && !webglError && (
        <TitleScreen
          selectedCityId={hud.cityId}
          playerName={identity.playerCharacterName}
          trcDisplayName={identity.trcDisplayName}
          hasSavedState={Boolean(initialSave)}
          onSelectCity={handleSelectTitleCity}
          onStart={handleStart}
        />
      )}

      {hud.screenState === 'playing' && !webglError && (
        <HudOverlay
          hud={hud}
          muted={muted}
          dockExpanded={dockExpanded}
          vitalsOpen={vitalsOpen}
          identityHubTab={identityHubTab}
          relationshipsHubTab={relationshipsHubTab}
          phoneTab={phoneTab}
          sharedHubTab={sharedHubTab}
          venturesHubTab={venturesHubTab}
          consequencesHubTab={consequencesHubTab}
          productionHubTab={productionHubTab}
          dispatchHubTab={dispatchHubTab}
          envPanelOpen={envPanelOpen}
          charPanelOpen={charPanelOpen}
          minimapExpanded={minimapExpanded}
          minimapMode={minimapMode}
          onToggleDock={() => setDockExpanded((p) => !p)}
          onToggleVitals={() => setVitalsOpen((p) => !p)}
          onToggleMinimapExpanded={() => setMinimapExpanded((p) => !p)}
          onToggleMinimapMode={() => setMinimapMode((m) => (m === 'district' ? 'follow' : 'district'))}
          onOpenIdentityHub={handleOpenIdentityHub}
          onCloseIdentityHub={handleCloseIdentityHub}
          onOpenRelationshipsHub={handleOpenRelationshipsHub}
          onCloseRelationshipsHub={handleCloseRelationshipsHub}
          onOpenPhone={handleOpenPhone}
          onClosePhone={handleClosePhone}
          onOpenSharedHub={handleOpenSharedHub}
          onCloseSharedHub={handleCloseSharedHub}
          onOpenVenturesHub={handleOpenVenturesHub}
          onCloseVenturesHub={handleCloseVenturesHub}
          onOpenConsequencesHub={handleOpenConsequencesHub}
          onCloseConsequencesHub={handleCloseConsequencesHub}
          onOpenProductionHub={handleOpenProductionHub}
          onCloseProductionHub={handleCloseProductionHub}
          onOpenDispatchHub={handleOpenDispatchHub}
          onCloseDispatchHub={handleCloseDispatchHub}
          onAcceptAndTrackQuest={handleAcceptAndTrackQuest}
          onResolveQuestDecision={handleResolveQuestDecision}
          onNavigateQuestWaypoint={handleNavigateQuestWaypoint}
          onTravelToCityDirect={handleTravelCity}
          onUpdateBiography={handleUpdateBiography}
          onEnrollCourse={handleEnrollCourse}
          onStudySession={handleStudySession}
          onSitExam={handleSitExam}
          onApplyJob={handleApplyJob}
          onAcceptJob={handleAcceptJob}
          onResignJob={handleResignJob}
          onWorkShift={handleWorkShift}
          onQuickCampus={handleQuickCampus}
          onQuickPlaza={handleQuickPlaza}
          onSocialInteract={handleSocialInteract}
          onProposeStage={handleProposeStage}
          onUpdateBoundaries={handleUpdateBoundaries}
          onToggleBlockRelationship={handleToggleBlockRelationship}
          onReportRelationshipSubject={handleReportRelationshipSubject}
          onUpdatePresence={handleUpdatePresence}
          onCheckinLobbyNode={handleCheckinLobbyNode}
          onIntroducePeer={handleIntroducePeer}
          onExchangePeerContact={handleExchangePeerContact}
          onDeclinePeer={handleDeclinePeer}
          onSendMessage={handleSendMessage}
          onMarkThreadRead={handleMarkThreadRead}
          onSendInvitation={handleSendInvitation}
          onRespondInvitation={handleRespondInvitation}
          onToggleMuteContact={handleToggleMuteContact}
          onToggleBlockContact={handleToggleBlockContact}
          onReportContact={handleReportContact}
          onHostSharedEvent={handleHostSharedEvent}
          onAttendSharedEvent={handleAttendSharedEvent}
          onSendSoftGift={handleSendSoftGift}
          onToggleEnvPanel={handleToggleEnvPanel}
          onToggleCharPanel={handleToggleCharPanel}
          onSelectCharacter={handleSelectCharacter}
          onSelectCarryProp={handleSelectCarryProp}
          onSelectExpression={handleSelectExpression}
          onTriggerEmote={handleTriggerEmote}
          onToggleMute={handleToggleMute}
          onCycleCamera={handleCycleCamera}
          onOpenTravel={() => setTravelOpen(true)}
          onPause={handlePause}
          onPrimaryInteract={handlePrimaryInteract}
          onSofaRest={handleSofaRest}
          onSelectDailyFood={handleSelectDailyFood}
          onSelectDailyGym={handleSelectDailyGym}
          onCloseDailyMenu={handleCloseDailyMenu}
          onQuickFitness={handleQuickFitness}
          onSelectPreset={handleSelectPreset}
          onSetTimeOfDay={handleSetTimeOfDay}
          onSetCycleMode={handleSetCycleMode}
          onToggleDynamicWeather={handleToggleDynamicWeather}
          onSetWeather={handleSetWeather}
          onToggleFog={handleToggleFog}
          onToggleHeatHaze={handleToggleHeatHaze}
          onSelectWeatherCondition={handleSelectWeatherCondition}
          onQuickDrive={handleQuickDrive}
          onQuickInterior={handleQuickInterior}
          onExitInterior={handleExitInterior}
          onQuickVentures={handleQuickVentures}
          onQuickCivic={handleQuickCivic}
          onLeaseProperty={handleLeaseProperty}
          onAcquireProperty={handleAcquireProperty}
          onMaintainProperty={handleMaintainProperty}
          onLaunchVenture={handleLaunchVenture}
          onRunVentureCycle={handleRunVentureCycle}
          onHireStaff={handleHireStaff}
          onApplyPermit={handleApplyPermit}
          onRelocateCity={handleRelocateCity}
          onSendRemittance={handleSendRemittance}
          onOpenCivicCase={handleOpenCivicCase}
          onAttendHearing={handleAttendHearing}
          onCompleteService={handleCompleteService}
          onCompleteSafetyCourse={handleCompleteSafetyCourse}
          onAdvanceLifeStage={handleAdvanceLifeStage}
          onUpdateLegacyPlan={handleUpdateLegacyPlan}
          onRetirePermanently={handleRetirePermanently}
          onRecordCanonicalDeath={handleRecordCanonicalDeath}
          onUpdateProductionSettings={handleUpdateProductionSettings}
          onSetTelemetryConsent={handleSetTelemetryConsent}
          onDismissTelemetryPrompt={handleDismissTelemetryPrompt}
          onAcknowledgeNotice={handleAcknowledgeNotice}
          onToggleFollowWorldCharacter={handleToggleFollowWorldCharacter}
          onMeetWorldCharacter={handleMeetWorldCharacter}
          onAdvanceWorldSim={handleAdvanceWorldSim}
          onSubmitFeedback={handleSubmitFeedback}
        />
      )}

      {hud.screenState === 'paused' && !travelOpen && (
        <PauseModal
          cityName={hud.cityName}
          districtName={hud.districtName}
          playerName={identity.playerCharacterName}
          recentEvents={adapter.getRecentEvents()}
          onResume={handleResume}
          onSave={() => engineRef.current?.saveCurrentState()}
          onOpenTravel={() => setTravelOpen(true)}
          onResetPosition={() => {
            engineRef.current?.resetPosition();
            engineRef.current?.setScreenState('playing');
          }}
          onReturnToTitle={() => {
            engineRef.current?.saveCurrentState();
            engineRef.current?.setScreenState('title');
          }}
        />
      )}

      {travelOpen && (
        <TravelModal
          currentCityId={hud.cityId}
          onSelectCity={handleTravelCity}
          onClose={() => setTravelOpen(false)}
        />
      )}
    </main>
  );
};
