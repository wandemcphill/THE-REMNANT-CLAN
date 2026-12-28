/**
 * TRC Danfo — Primary Mountable React Game Module (`TRCDanfoGame`)
 *
 * Self-contained 3D Lagos commercial transport simulation designed to be mounted directly
 * inside The Remnant Clan (TRC) host React application.
 *
 * Host embedding guarantees:
 * - Zero global auth/login UI or competing TRC Wallet implementation
 * - Accepts typed `TRCPlatformBridge` + `TRCPlayerIdentity` from TRC host (with local dev fallback)
 * - Scoped `.trc-danfo-root` styling; fills parent container cleanly via ResizeObserver
 * - Full WebGL/audio/timer cleanup on unmount (safe for route transitions & remounts)
 * - Mirrors phase state on `document.body.dataset.state` (`title` | `playing` | `paused` | `gameover`)
 * - Supports `?autostart=1` query param for automated verification & instant dev launch
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import type {
  TRCPlatformBridge,
  TRCPlayerIdentity,
  TRCRealtimeConnectionState,
  TRCSpectatorSession,
} from './bridge/TRCPlatformBridge';
import {
  createVerifiedLocalDevelopmentBridge,
  DEFAULT_LOCAL_DEV_PLAYER,
} from './bridge/localDevelopmentAdapter';
import {
  buildDropoffCrowdReaction,
  buildRouteCalloutReaction,
  dropoffCompletesTrip,
  evaluateFareCollectionAction,
  remainingSeats,
  getLagosCommuterName,
  type CrowdReactionEvent,
  type IssuedTicketRecord,
} from './game/boarding/fareCollectionService';
import type { AnimationActionKey } from './game/characters/mixamoManifest';
import type { MixamoInspectionReport } from './game/characters/mixamoPipeline';
import { formatWorldClock, weatherForCareerHour } from './game/clock/worldClock';
import {
  CAREER_STARTING_CAPITAL_NAIRA,
  CONDUCTOR_ROSTER,
  DEFAULT_DRIVER_CUSTOMIZATION,
  DEFAULT_GAME_SETTINGS,
  FUEL_STATIONS,
  nearestOpenFuelStation,
  cargoDeadlineMissed,
  vehicleCanHaulCargo,
  INITIAL_AD_CAMPAIGNS,
  INITIAL_CARGO_CONTRACTS,
  SHIRT_COLORS,
  SKIN_TONES,
  VEHICLE_SPECS,
} from './game/config/gameData';
import {
  advanceCareerDay,
  applyRobberyLoss,
  bankCurrentDayCash,
  withdrawChangeFloat,
  createInitialEconomyState,
  fuelLitersThatFit,
  fuelPumpSaleAllowed,
  fuelScarcityForCareerDay,
  getEffectiveFuelPricePerLiter,
  purchaseVehicleTransaction,
  recordCargoPayout,
  recordFareCollection,
  recordOperatingExpense,
  sellVehicleTransaction,
} from './game/economy/economyService';
import {
  checkIslandRestrictionViolation,
  createAgberoEncounter,
  createGroupOffer,
  evaluateGroupPickupEligibility,
  pauseKeyOnEncounter,
} from './game/encounters/encounterService';
import {
  LagosEngineController,
  type EngineExternalState,
} from './game/engine/LagosEngineController';
import {
  createInitialSparePartsInventory,
  getEffectiveFuelTankLiters,
  getShopNearestRoadNodeId,
  getVehicleUpgradeModifiers,
  installVehicleUpgrade,
  SPARE_PARTS_CATALOG,
  useSparePartOnVehicle,
  VEHICLE_UPGRADES_CATALOG,
} from './game/maintenance/autoPartsService';
import {
  applyMechanicServiceToVehicle,
  applyRoadsideAssistToVehicle,
  roadsideJerrycanSale,
  getWorkshopNearestRoadNodeId,
  type MechanicServiceKind,
} from './game/maintenance/maintenanceService';
import {
  clearCareerLocal,
  createFreshCareerSave,
  loadCareerLocal,
  migrateCareerSave,
  newerCareerSave,
  saveCareerLocal,
} from './game/persistence/saveService';
import {
  computeRoutePlan,
  findNearestLocation,
  LAGOS_ROAD_NODES,
  NODE_MAP,
} from './game/roads/roadGraph';
import { rerouteFromPosition } from './game/roads/navigationEngine';
import type {
  ActiveEncounter,
  ActivePassenger,
  AdCampaign,
  AutoDealershipData,
  AutoPartsShopData,
  CareerSaveData,
  CargoContract,
  DanfoDuelSession,
  DriverCustomization,
  EconomyState,
  GamePhase,
  GameSettings,
  HUDTelemetrySnapshot,
  MechanicWorkshopData,
  OwnedVehicle,
  RoutePlan,
  SparePartItemId,
  SparePartsInventory,
  VehicleClassId,
  VehicleUpgradeId,
  WeatherType,
} from './types';
import { AutoPartsShopModal } from './ui/AutoPartsShopModal';
import { AutoShopModal } from './ui/AutoShopModal';
import { BoardingFareOverlay, type BoardingDeskTab } from './ui/BoardingFareOverlay';
import { DriverSetupModal } from './ui/DriverSetupModal';
import { DrivingHUD } from './ui/DrivingHUD';
import { EncounterModal } from './ui/EncounterModal';
import { OperationsHub, type HubTabId } from './ui/OperationsHub';
import {
  buildLagosRoadsideEvent,
  createDecisionQueue,
  enqueueDecision,
  resolveActiveDecision,
  type DecisionQueueState,
} from './game/encounters/decisionQueue';
import {
  SpectatorPanel,
  type SpectatorConnectionState,
  type SpectatorSessionCard,
  type WatchedRaceParticipant,
} from './ui/SpectatorPanel';
import type { MultiplayerRaceRoom, RaceParticipant } from './game/challenge/multiplayerRaceService';
import {
  submitRaceProgressResilient,
  type RaceNetworkStatus,
} from './game/challenge/raceSyncClient';
import { InteractiveLagosMapModal } from './ui/InteractiveLagosMapModal';
import { evaluateLagosCalendar } from './game/clock/lagosCalendar';
import { buildSimulatedTrafficFeed } from './game/traffic/trafficProvider';
import { evaluateRoadConditions } from './game/roads/roadConditions';
import { RoadsideMechanicModal } from './ui/RoadsideMechanicModal';
import { TitleScreen } from './ui/TitleScreen';

export interface TRCDanfoGameProps {
  /** Injected TRC host platform bridge. Omit in standalone dev to use local development adapter. */
  platformBridge?: TRCPlatformBridge;
  /** Authenticated player identity supplied by TRC host. */
  player?: TRCPlayerIdentity;
  /** Optional initial game settings overrides from host preferences. */
  initialSettings?: Partial<GameSettings>;
  /** Optional CSS class on the mount container. */
  className?: string;
}

const VALID_HUB_TABS: HubTabId[] = [
  'garage',
  'navigation',
  'ledger',
  'cargo',
  'ads',
  'social',
  'mixamo',
  'settings',
];

function createDefaultTelemetry(
  worldTimeMinutes: number,
  weather: WeatherType,
): HUDTelemetrySnapshot {
  return {
    speedKmh: 0,
    gear: 'N',
    rpmRatio: 0.12,
    fuelLiters: 0,
    fuelTankLiters: 12,
    condition: 100,
    engineHealth: 100,
    tyreHealth: 100,
    brakeHealth: 100,
    engineRunning: true,
    headlightsOn: false,
    wipersOn: false,
    leftIndicator: false,
    rightIndicator: false,
    doorOpen: false,
    onFoot: true,
    currentDistrictName: 'Ojota Motor Park',
    currentStreetName: 'Ikorodu Road (Ojota - Maryland)',
    inRestrictedZone: false,
    inFloodZone: false,
    worldTimeLabel: formatWorldClock(worldTimeMinutes),
    timePhase: 'day',
    weather,
    floodLevel: 0,
    fuelScarcityActive: false,
    cameraMode: 'chase',
    playerX: 3.4,
    playerZ: -174,
    playerHeading: 0,
    nearbyInteractable: null,
    passengersOnBoard: 0,
    vehicleCapacity: 0,
    waitingAtNearbyStop: 0,
    walkingToDoorCount: 0,
    nearestStopId: 'ojota_park',
    nearestStopName: 'Ojota Motor Park',
    distanceToNearestStopM: 6,
    nearestMechanicId: 'mech_ojota_baba',
    nearestMechanicName: 'Baba Ibeji Auto Clinic',
    distanceToNearestMechanicM: 38,
    engineTempC: 86,
    engineWearPercent: 0,
    waitingCommuters: [],
    conductorSpeech: null,
    activeRoute: null,
    nextWaypointDistanceM: 0,
    nextStreetName: null,
    duelState: null,
  };
}

function inferMixamoActionFromName(fileName: string): AnimationActionKey {
  const low = fileName.toLowerCase();
  if (low.includes('run') || low.includes('sprint')) return 'running';
  if (low.includes('walk')) return 'walking';
  if (low.includes('sit') || low.includes('driv')) return 'sitting';
  if (low.includes('wave') || low.includes('hail')) return 'waving';
  if (low.includes('talk') || low.includes('call') || low.includes('argue')) return 'talking';
  if (low.includes('gestur') || low.includes('point')) return 'gesturing';
  if (low.includes('enter') || low.includes('board')) return 'entering_vehicle';
  if (low.includes('exit') || low.includes('leave')) return 'exiting_vehicle';
  if (low.includes('stand')) return 'standing';
  return 'idle';
}

export const TRCDanfoGame: React.FC<TRCDanfoGameProps> = ({
  platformBridge,
  player: injectedPlayer,
  initialSettings,
  className = '',
}) => {
  const player = injectedPlayer || DEFAULT_LOCAL_DEV_PLAYER;

  // Standalone Vite may use the local adapter. A TRC-authenticated host player must
  // never silently fall back to that mock bridge — that would fake platform integration.
  const bridge = useMemo<TRCPlatformBridge>(() => {
    if (platformBridge) return platformBridge;
    if (injectedPlayer && injectedPlayer.isAuthenticatedByTRC && !injectedPlayer.isDevelopmentIdentity) {
      throw new Error(
        'TRCDanfoGame requires platformBridge when player.isAuthenticatedByTRC is true. Inject createTrcProductionBridge from the TRC host.',
      );
    }
    return createVerifiedLocalDevelopmentBridge(player);
  }, [platformBridge, injectedPlayer, player]);

  // Authoritative simulation & UI state
  const [phase, setPhase] = useState<GamePhase>('title');
  const [driver, setDriver] = useState<DriverCustomization>({
    ...DEFAULT_DRIVER_CUSTOMIZATION,
    name: player.displayName,
  });
  const [economy, setEconomy] = useState<EconomyState>(() => createInitialEconomyState());
  const [ownedVehicles, setOwnedVehicles] = useState<OwnedVehicle[]>([]);
  const [activeVehicleInstanceId, setActiveVehicleInstanceId] = useState<string | null>(null);
  const [hiredConductorId, setHiredConductorId] = useState<string | null>(null);
  const [passengers, setPassengers] = useState<ActivePassenger[]>([]);
  const [activeRoute, setActiveRoute] = useState<RoutePlan | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState<boolean>(false);
  const activeRouteRef = useRef<RoutePlan | null>(null);
  const [worldTimeMinutes, setWorldTimeMinutes] = useState<number>(8 * 60 + 15);
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [fuelScarcityActive, setFuelScarcityActive] = useState<boolean>(false);
  const fuelScarcityRef = useRef(false);
  const fuelEmptyWarnedRef = useRef(false);
  const cloudSaveWarnedRef = useRef(false);
  const engineStalledWarnedRef = useRef(false);
  const [cargoContracts, setCargoContracts] = useState<CargoContract[]>(() =>
    INITIAL_CARGO_CONTRACTS.map((c) => ({ ...c })),
  );
  const [adCampaigns, setAdCampaigns] = useState<AdCampaign[]>(() =>
    INITIAL_AD_CAMPAIGNS.map((c) => ({ ...c })),
  );
  const [sparePartsInventory, setSparePartsInventory] = useState<SparePartsInventory>(() =>
    createInitialSparePartsInventory(),
  );
  const [settings, setSettings] = useState<GameSettings>(() => {
    const isMobileViewport =
      typeof window !== 'undefined' &&
      (window.innerWidth < 820 || (navigator.maxTouchPoints ?? 0) > 0);
    return {
      ...DEFAULT_GAME_SETTINGS,
      ...(isMobileViewport
        ? {
            graphicsQuality: 'low' as const,
            trafficDensity: 0.5,
            pedestrianDensity: 0.5,
            useTouchControls: true,
          }
        : {}),
      ...(initialSettings || {}),
    };
  });

  // Transient UI state
  const [savedCareer, setSavedCareer] = useState<CareerSaveData | null>(null);
  const [hubOpen, setHubOpen] = useState<boolean>(false);
  const [hubTab, setHubTab] = useState<HubTabId>('garage');
  const [decisionQueue, setDecisionQueue] = useState<DecisionQueueState>(() => createDecisionQueue());
  const [spectatorPanelOpen, setSpectatorPanelOpen] = useState<boolean>(false);
  const [liveSpectatorCards, setLiveSpectatorCards] = useState<SpectatorSessionCard[]>([]);
  const [liveRaceRooms, setLiveRaceRooms] = useState<MultiplayerRaceRoom[]>([]);
  const [watchedSessionId, setWatchedSessionId] = useState<string | null>(null);
  const [watchedRaceParticipant, setWatchedRaceParticipant] = useState<WatchedRaceParticipant | null>(null);
  const watchedRaceParticipantRef = useRef<WatchedRaceParticipant | null>(null);
  watchedRaceParticipantRef.current = watchedRaceParticipant;
  const [spectatorLastPollIso, setSpectatorLastPollIso] = useState<string | null>(null);
  const [spectatorConnState, setSpectatorConnState] = useState<SpectatorConnectionState>('connected');
  const [spectatorReconnectTick, setSpectatorReconnectTick] = useState<number>(0);
  const [activeRaceRoom, setActiveRaceRoom] = useState<MultiplayerRaceRoom | null>(null);
  const [raceBusy, setRaceBusy] = useState<boolean>(false);
  const [raceError, setRaceError] = useState<string | null>(null);
  const [raceNetworkStatus, setRaceNetworkStatus] = useState<RaceNetworkStatus>('online');
  const activeRaceRoomRef = useRef<MultiplayerRaceRoom | null>(null);
  const raceOdometerMRef = useRef<number>(0);
  const raceLastPosRef = useRef<{ x: number; z: number } | null>(null);
  const raceProgressInFlightRef = useRef<boolean>(false);
  const raceMutationSeqRef = useRef<number>(0);
  const raceProgressSeqRef = useRef<number>(0);
  const [boardingDeskOpen, setBoardingDeskOpen] = useState<boolean>(false);
  const [boardingDeskTab, setBoardingDeskTab] = useState<BoardingDeskTab>('boarding');
  const [serviceDeskOpen, setServiceDeskOpen] = useState<boolean>(false);
  const [forcedWorkshopId, setForcedWorkshopId] = useState<string | null>(null);
  const [autoShopOpen, setAutoShopOpen] = useState<boolean>(false);
  const [activeDealershipId, setActiveDealershipId] = useState<string | null>(null);
  const [partsShopOpen, setPartsShopOpen] = useState<boolean>(false);
  const [activePartsShopId, setActivePartsShopId] = useState<string | null>(null);
  const [cabinMoodScore, setCabinMoodScore] = useState<number>(82);
  const [totalTicketsIssued, setTotalTicketsIssued] = useState<number>(0);
  const [lastIssuedTicket, setLastIssuedTicket] = useState<IssuedTicketRecord | null>(null);
  const [crowdReactions, setCrowdReactions] = useState<CrowdReactionEvent[]>([]);
  const [activeEncounter, setActiveEncounter] = useState<ActiveEncounter | null>(null);
  const [spectatorSessionIndex, setSpectatorSessionIndex] = useState<number>(0);
  const [spectatorSessions, setSpectatorSessions] = useState<TRCSpectatorSession[]>([]);
  const [activeSpectatorSession, setActiveSpectatorSession] = useState<TRCSpectatorSession | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<TRCRealtimeConnectionState>('connecting');
  const [liveSpectatorTelemetry, setLiveSpectatorTelemetry] = useState<{
    driverName: string;
    speedKmh: number;
    district: string;
    passengers: number;
    earningsNaira: number;
  } | null>(null);
  const [duelState, setDuelState] = useState<DanfoDuelSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingRobberyArmed, setPendingRobberyArmed] = useState<boolean>(false);

  const [telemetry, setTelemetry] = useState<HUDTelemetrySnapshot>(() =>
    createDefaultTelemetry(8 * 60 + 15, 'clear'),
  );

  // Refs for stable callbacks inside Three.js engine loop
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LagosEngineController | null>(null);
  const toastTimerRef = useRef<number>(0);
  const ticketSeqRef = useRef<number>(1);
  const cabinMoodRef = useRef<number>(cabinMoodScore);
  const worldTimeRef = useRef<number>(worldTimeMinutes);
  const economyRef = useRef<EconomyState>(economy);
  const activeVehicleRef = useRef<OwnedVehicle | null>(null);
  const hiredConductorRef = useRef<typeof CONDUCTOR_ROSTER[number] | null>(null);
  const weatherRef = useRef<WeatherType>(weather);
  const cargoContractsRef = useRef<CargoContract[]>(cargoContracts);
  const duelRef = useRef<DanfoDuelSession | null>(duelState);
  const pendingRobberyRef = useRef<boolean>(pendingRobberyArmed);
  const charterPendingRef = useRef<{
    groupId: string;
    willAttemptRobbery: boolean;
    destinationName: string;
    destinationNodeId: string;
  } | null>(null);
  const passengersRef = useRef<ActivePassenger[]>(passengers);
  const lastVehicleSaveMsRef = useRef(0);
  const worldPoseRef = useRef({ x: 3.4, z: -174, heading: 0 });
  const latestTelemetryRef = useRef<HUDTelemetrySnapshot>(telemetry);
  activeRaceRoomRef.current = activeRaceRoom;

  const activeVehicle = useMemo(
    () => ownedVehicles.find((v) => v.instanceId === activeVehicleInstanceId) || null,
    [ownedVehicles, activeVehicleInstanceId],
  );
  const hiredConductor = useMemo(
    () => CONDUCTOR_ROSTER.find((c) => c.id === hiredConductorId) || null,
    [hiredConductorId],
  );

  // Keep refs synced
  cabinMoodRef.current = cabinMoodScore;
  worldTimeRef.current = worldTimeMinutes;
  economyRef.current = economy;
  fuelScarcityRef.current = fuelScarcityActive;
  activeVehicleRef.current = activeVehicle;
  hiredConductorRef.current = hiredConductor;
  weatherRef.current = weather;
  cargoContractsRef.current = cargoContracts;
  duelRef.current = duelState;
  pendingRobberyRef.current = pendingRobberyArmed;
  passengersRef.current = passengers;
  activeRouteRef.current = activeRoute;

  const pushCrowdReaction = useCallback((rx: CrowdReactionEvent) => {
    setCrowdReactions((prev) => [rx, ...prev].slice(0, 8));
    if (rx.moodDelta !== 0) {
      setCabinMoodScore((score) => Math.max(0, Math.min(100, score + rx.moodDelta)));
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const applyRaceRoute = useCallback(
    (room: MultiplayerRaceRoom) => {
      const route = computeRoutePlan({
        fromNodeId: room.fromNodeId,
        toNodeId: room.toNodeId,
        vehicleClass: activeVehicleRef.current?.classId || 'yellow_danfo',
        weather: room.weather || weatherRef.current,
        rushHourMultiplier: 1.0,
      });
      if (route) {
        setActiveRoute(route);
      }
    },
    [],
  );

  const fetchOpenRaces = useCallback(async () => {
    try {
      const res = await fetch('/api/danfo/races');
      if (!res.ok) return;
      const json = (await res.json()) as { rooms?: MultiplayerRaceRoom[] };
      setLiveRaceRooms(json.rooms ?? []);
    } catch {
      // Non-fatal offline
    }
  }, []);

  const refreshActiveRaceRoom = useCallback(async (roomCode?: string) => {
    const code = roomCode || activeRaceRoomRef.current?.roomCode;
    if (!code) return;
    const seqAtStart = raceMutationSeqRef.current;
    try {
      const res = await fetch(`/api/danfo/races?roomCode=${encodeURIComponent(code)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { room?: MultiplayerRaceRoom };
      if (json.room && raceMutationSeqRef.current === seqAtStart) {
        setActiveRaceRoom(json.room);
      }
    } catch {
      // Non-fatal transient network drop
    }
  }, []);

  const runRaceAction = useCallback(
    async (
      payload: Record<string, unknown>,
      opts?: { applyRoute?: boolean; resetOdometer?: boolean; clearOnSuccess?: boolean; successToast?: string },
    ) => {
      raceMutationSeqRef.current += 1;
      setRaceBusy(true);
      setRaceError(null);
      try {
        const res = await fetch('/api/danfo/races', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = (await res.json().catch(() => ({}))) as { room?: MultiplayerRaceRoom; error?: string; deleted?: boolean };
        if (!res.ok) {
          setRaceError(json.error || `Race request failed (${res.status})`);
          return;
        }
        raceMutationSeqRef.current += 1;
        if (opts?.clearOnSuccess) {
          setActiveRaceRoom(null);
          raceOdometerMRef.current = 0;
          raceLastPosRef.current = null;
          if (opts.successToast) showToast(opts.successToast);
          void fetchOpenRaces();
          return;
        }
        if (json.room) {
          if (opts?.resetOdometer) {
            raceOdometerMRef.current = 0;
            raceProgressSeqRef.current = 0;
            raceLastPosRef.current = { x: worldPoseRef.current.x, z: worldPoseRef.current.z };
          }
          // Reconcile local odometer if reconnecting to an in-progress room with prior server progress
          const myPart = json.room.participants.find((p) => p.playerId === player.playerId);
          if (myPart && !opts?.resetOdometer) {
            const serverCovered = Math.max(0, json.room.totalDistanceM - myPart.distanceRemainingM);
            if (serverCovered > raceOdometerMRef.current) {
              raceOdometerMRef.current = serverCovered;
            }
            if ((myPart.lastProgressSeq ?? 0) > raceProgressSeqRef.current) {
              raceProgressSeqRef.current = myPart.lastProgressSeq ?? 0;
            }
          }
          setRaceNetworkStatus('online');
          setActiveRaceRoom(json.room);
          if (opts?.applyRoute) applyRaceRoute(json.room);
          if (opts?.successToast) showToast(opts.successToast);
        }
      } catch (err) {
        setRaceError(err instanceof Error ? err.message : 'Network error');
      } finally {
        setRaceBusy(false);
      }
    },
    [applyRaceRoute, fetchOpenRaces, showToast],
  );

  // Fetch open lobbies whenever Map / Multiplayer dialog opens
  useEffect(() => {
    if (mapModalOpen) {
      void fetchOpenRaces();
    }
  }, [mapModalOpen, fetchOpenRaces]);

  // Poll active multiplayer race room every 2s & submit validated driving progress when racing
  useEffect(() => {
    if (!activeRaceRoom || activeRaceRoom.status === 'completed') return;
    const roomId = activeRaceRoom.roomId;
    const roomCode = activeRaceRoom.roomCode;
    const totalDistM = activeRaceRoom.totalDistanceM;

    const timer = window.setInterval(() => {
      void (async () => {
        const cur = activeRaceRoomRef.current;
        if (!cur || cur.roomId !== roomId) return;

        // Track real driven distance (scaled 3x so races progress briskly while staying below server 4.5x cap)
        const pose = worldPoseRef.current;
        const speedKmh = latestTelemetryRef.current.speedKmh || 0;
        if (cur.status === 'racing') {
          const startsMs = cur.startsAtIso ? Date.parse(cur.startsAtIso) : 0;
          const myPart = cur.participants.find((p) => p.playerId === player.playerId);
          if (Date.now() >= startsMs && myPart && myPart.connected && !myPart.finishedAtIso && phase === 'playing') {
            if (raceLastPosRef.current) {
              const stepM = Math.hypot(pose.x - raceLastPosRef.current.x, pose.z - raceLastPosRef.current.z);
              if (stepM > 0.25 && stepM < 120) {
                raceOdometerMRef.current += stepM * 3.0;
              }
            }
            raceLastPosRef.current = { x: pose.x, z: pose.z };

            if (!raceProgressInFlightRef.current) {
              raceProgressInFlightRef.current = true;
              const seqAtStart = raceMutationSeqRef.current;
              const expectedSeq = Math.max(myPart.lastProgressSeq ?? 0, raceProgressSeqRef.current);
              const nextSeq = expectedSeq + 1;
              try {
                const distRem = Math.max(0, Math.round(totalDistM - raceOdometerMRef.current));
                const syncRes = await submitRaceProgressResilient(
                  {
                    roomId,
                    roomCode,
                    playerId: player.playerId,
                    distanceRemainingM: distRem,
                    speedKmh: Number(speedKmh.toFixed(1)),
                    posX: Number(pose.x.toFixed(2)),
                    posY: 0,
                    posZ: Number(pose.z.toFixed(2)),
                    heading: Number(pose.heading.toFixed(3)),
                    progressSeq: nextSeq,
                    expectedProgressSeq: expectedSeq,
                    txId: `${roomId}_${player.playerId}_${nextSeq}`,
                  },
                  {
                    maxAttempts: 3,
                    baseDelayMs: 250,
                    timeoutMs: 8000,
                    onStatusChange: setRaceNetworkStatus,
                  },
                );
                if (syncRes.room && raceMutationSeqRef.current === seqAtStart) {
                  const freshMine = syncRes.room.participants.find((p) => p.playerId === player.playerId);
                  if (freshMine && typeof freshMine.lastProgressSeq === 'number') {
                    raceProgressSeqRef.current = freshMine.lastProgressSeq;
                  }
                  setActiveRaceRoom(syncRes.room);
                  if (syncRes.ok) return;
                }
              } catch {
                setRaceNetworkStatus('offline');
              } finally {
                raceProgressInFlightRef.current = false;
              }
            }
          }
        }
        await refreshActiveRaceRoom(roomCode);
      })();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [activeRaceRoom?.roomId, activeRaceRoom?.roomCode, activeRaceRoom?.status, activeRaceRoom?.totalDistanceM, phase, player.playerId, refreshActiveRaceRoom]);

  // Build snapshot payload for saving
  const buildCurrentSave = useCallback(
    (overrides?: Partial<CareerSaveData>): CareerSaveData => ({
      schemaVersion: 1,
      savedAtIso: new Date().toISOString(),
      playerId: player.playerId,
      driver,
      economy,
      ownedVehicles,
      activeVehicleInstanceId,
      hiredConductorId,
      worldTimeMinutes,
      weather,
      fuelScarcityActive,
      adCampaigns,
      sparePartsInventory,
      settings,
      passengersOnBoard: passengers,
      worldX: worldPoseRef.current.x,
      worldZ: worldPoseRef.current.z,
      worldHeading: worldPoseRef.current.heading,
      cargoContracts,
      activeRoute,
      ...(overrides || {}),
    }),
    [
      player.playerId,
      driver,
      economy,
      ownedVehicles,
      activeVehicleInstanceId,
      hiredConductorId,
      worldTimeMinutes,
      weather,
      fuelScarcityActive,
      adCampaigns,
      sparePartsInventory,
      settings,
      passengers,
      cargoContracts,
      activeRoute,
    ],
  );

  const persistCareer = useCallback(
    async (overrides?: Partial<CareerSaveData>, report = false) => {
      const payload = buildCurrentSave(overrides);
      await saveCareerLocal(payload);
      const cloud = await bridge.persistence.saveCareer(payload);
      setSavedCareer(payload);
      const cloudFailed = bridge.mode === 'trc_production' && cloud.status !== 'success';
      if (!cloudFailed) cloudSaveWarnedRef.current = false;
      if (report && !cloudFailed && bridge.mode === 'trc_production') {
        showToast('Career saved to your TRC account.');
      } else if (report && bridge.mode !== 'trc_production') {
        showToast('Career progress saved on this device.');
      } else if (cloudFailed && (report || !cloudSaveWarnedRef.current)) {
        cloudSaveWarnedRef.current = true;
        const migrationBlocked = cloud.errorCode === 'MIGRATION_REQUIRED';
        showToast(
          migrationBlocked
            ? 'Saved on this device. TRC cloud career needs migration 20261307_trc_danfo_career.sql.'
            : cloud.errorMessage || 'Saved on this device. TRC has not stored this career yet.',
        );
      }
      return cloud;
    },
    [buildCurrentSave, bridge, showToast],
  );
  const persistCareerRef = useRef(persistCareer);
  persistCareerRef.current = persistCareer;

  const submitSeasonStanding = useCallback(
    async (econ: EconomyState) => {
      const primaryVehicle =
        ownedVehicles.find((vehicle) => vehicle.instanceId === activeVehicleInstanceId)?.classId ||
        ownedVehicles[0]?.classId ||
        'keke_napep';
      const result = await bridge.progression.submitSeasonResult({
        playerId: player.playerId,
        displayName: driver.name,
        seasonNumber: econ.seasonNumber,
        netProfitNaira: econ.careerNetProfit,
        grossRevenueNaira: econ.historicalEarnings,
        operatingExpensesNaira: econ.historicalExpenses,
        completedTrips: econ.completedTrips,
        primaryVehicle,
      });
      if (bridge.mode === 'trc_production' && result.status !== 'success') {
        showToast(
          result.errorCode === 'MIGRATION_REQUIRED'
            ? 'Season ranking needs migration 20261307_trc_danfo_career.sql on TRC.'
            : result.errorMessage || 'TRC could not record this season standing.',
        );
      }
    },
    [activeVehicleInstanceId, bridge, driver.name, ownedVehicles, player.playerId, showToast],
  );
  const submitSeasonStandingRef = useRef(submitSeasonStanding);
  submitSeasonStandingRef.current = submitSeasonStanding;

  // Hydrate existing career save on mount + handle optional ?autostart=1
  useEffect(() => {
    let mounted = true;
    (async () => {
      const localSave = await loadCareerLocal(player.playerId);
      let remoteSave: CareerSaveData | null = null;
      try {
        const remote = await bridge.persistence.loadCareer(player.playerId);
        if (remote.status === 'success' && remote.data) {
          remoteSave = migrateCareerSave(
            { ...remote.data, playerId: player.playerId },
            player.playerId,
          );
        } else if (
          mounted &&
          bridge.mode === 'trc_production' &&
          remote.status !== 'success' &&
          remote.errorCode === 'MIGRATION_REQUIRED'
        ) {
          showToast(
            'TRC cloud career needs migration 20261307_trc_danfo_career.sql. Progress still saves on this device.',
          );
        }
      } catch {
        remoteSave = null;
      }
      const loaded = newerCareerSave(localSave, remoteSave, player.playerId);
      if (!mounted) return;
      if (loaded && loaded !== localSave) {
        await saveCareerLocal(loaded);
      } else if (loaded && localSave && remoteSave && loaded === localSave && loaded !== remoteSave) {
        void bridge.persistence.saveCareer(loaded);
      }
      if (loaded) {
        setSavedCareer(loaded);
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        if (loaded && loaded.ownedVehicles.length > 0) {
          setDriver(loaded.driver);
          setEconomy(loaded.economy);
          setOwnedVehicles(loaded.ownedVehicles);
          setActiveVehicleInstanceId(loaded.activeVehicleInstanceId || loaded.ownedVehicles[0].instanceId);
          setHiredConductorId(loaded.hiredConductorId);
          setWorldTimeMinutes(loaded.worldTimeMinutes);
          setWeather(loaded.weather);
          setFuelScarcityActive(loaded.fuelScarcityActive);
          setAdCampaigns(loaded.adCampaigns);
          setSparePartsInventory(loaded.sparePartsInventory || createInitialSparePartsInventory());
          setSettings(loaded.settings);
          setPassengers(loaded.passengersOnBoard || []);
          if (typeof loaded.worldX === 'number' && typeof loaded.worldZ === 'number') {
            engineRef.current?.placeVehicle(loaded.worldX, loaded.worldZ, loaded.worldHeading ?? 0);
          }
          if (loaded.cargoContracts) setCargoContracts(loaded.cargoContracts);
          if (loaded.activeRoute) setActiveRoute(loaded.activeRoute);
        } else {
          // Autostart mode buys the starter Keke Napep with the ₦480,000 capital so immediate driving tests work
          const fresh = createFreshCareerSave(player.playerId);
          const tx = purchaseVehicleTransaction(fresh.economy, [], 'keke_napep', '08:15');
          const driver = { ...fresh.driver, name: player.displayName };
          setDriver(driver);
          setEconomy(tx.economy);
          setOwnedVehicles(tx.ownedVehicles);
          setActiveVehicleInstanceId(tx.purchasedVehicle?.instanceId || null);
          setSparePartsInventory(fresh.sparePartsInventory || createInitialSparePartsInventory());
          if (tx.ok && tx.purchasedVehicle) {
            await saveCareerLocal({
              ...fresh,
              driver,
              economy: tx.economy,
              ownedVehicles: tx.ownedVehicles,
              activeVehicleInstanceId: tx.purchasedVehicle.instanceId,
            });
          }
        }
        setPhase('playing');
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bridge, player.playerId, player.displayName, showToast]);

  // Mirror phase to document.body.dataset.state per TRC/testing lifecycle contract
  useEffect(() => {
    const mapped =
      phase === 'title' || phase === 'character_setup'
        ? 'title'
        : phase === 'paused'
          ? 'paused'
          : 'playing';
    document.body.dataset.state = mapped;
    return () => {
      delete document.body.dataset.state;
    };
  }, [phase]);

  // Compute active cargo origin/destination nodes for engine proximity prompts
  const activeCargo = useMemo(
    () => cargoContracts.find((c) => c.status === 'accepted' || c.status === 'picked_up') || null,
    [cargoContracts],
  );

  // Build external state snapshot passed into LagosEngineController
  const engineExternalState: EngineExternalState = useMemo(
    () => ({
      phase:
        hubOpen || activeEncounter || serviceDeskOpen || autoShopOpen || partsShopOpen
          ? 'paused'
          : phase,
      driver,
      activeVehicle,
      hiredConductor,
      passengers,
      activeRoute,
      weather,
      worldTimeMinutes,
      fuelScarcityActive,
      adCampaigns,
      settings,
      spectatorSessionIndex,
      activeCargoOriginId: activeCargo?.status === 'accepted' ? activeCargo.originNodeId : null,
      activeCargoDestId: activeCargo?.status === 'picked_up' ? activeCargo.destinationNodeId : null,
      duelState,
    }),
    [
      hubOpen,
      activeEncounter,
      serviceDeskOpen,
      autoShopOpen,
      partsShopOpen,
      phase,
      driver,
      activeVehicle,
      hiredConductor,
      passengers,
      activeRoute,
      weather,
      worldTimeMinutes,
      fuelScarcityActive,
      adCampaigns,
      settings,
      spectatorSessionIndex,
      activeCargo,
      duelState,
    ],
  );

  // Handle in-world [E] interaction prompts
  const handleWorldInteract = useCallback(
    (interactable: NonNullable<HUDTelemetrySnapshot['nearbyInteractable']>) => {
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const veh = activeVehicleRef.current;

      if (interactable.kind === 'fuel_station') {
        if (!veh) {
          showToast('Buy a vehicle in the Automobile Shop first before refueling.');
          return;
        }
        setActiveEncounter({ kind: 'fuel_station', stationId: interactable.id });
        return;
      }

      if (interactable.kind === 'mechanic') {
        setHubOpen(false);
        setBoardingDeskOpen(false);
        setAutoShopOpen(false);
        setPartsShopOpen(false);
        setForcedWorkshopId(interactable.id);
        setServiceDeskOpen(true);
        return;
      }

      if (interactable.kind === 'auto_shop') {
        setHubOpen(false);
        setBoardingDeskOpen(false);
        setServiceDeskOpen(false);
        setPartsShopOpen(false);
        setActiveDealershipId(interactable.id);
        setAutoShopOpen(true);
        return;
      }

      if (interactable.kind === 'parts_shop') {
        setHubOpen(false);
        setBoardingDeskOpen(false);
        setServiceDeskOpen(false);
        setAutoShopOpen(false);
        setActivePartsShopId(interactable.id);
        setPartsShopOpen(true);
        return;
      }

      if (interactable.kind === 'cargo_pickup') {
        const current = cargoContractsRef.current.find((c) => c.status === 'accepted');
        if (!current || !veh) return;
        const route = computeRoutePlan({
          fromNodeId: current.originNodeId,
          toNodeId: current.destinationNodeId,
          vehicleClass: veh.classId,
          weather: weatherRef.current,
          rushHourMultiplier: 1.0,
        });
        if (!route) {
          showToast(
            `${VEHICLE_SPECS[veh.classId].name} cannot legally reach ${current.destinationName}. The load stays at the depot.`,
          );
          return;
        }
        setCargoContracts((prev) => {
          const next = prev.map((c) =>
            c.id === current.id
              ? { ...c, status: 'picked_up' as const, pickedUpAtIso: new Date().toISOString() }
              : c,
          );
          void persistCareerRef.current({ cargoContracts: next, activeRoute: route });
          return next;
        });
        setActiveRoute(route);
        engineRef.current?.sayConductor(route.conductorNote);
        showToast(`Loaded "${current.title}". GPS is locked to ${current.destinationName}.`);
        return;
      }

      if (interactable.kind === 'cargo_dropoff') {
        const current = cargoContractsRef.current.find((c) => c.status === 'picked_up');
        if (!current) return;
        const payout = Math.round(
          (current.negotiatedPriceNaira || current.guidePriceNaira) *
            Math.max(0.65, current.cargoIntegrity / 100),
        );
        setCargoContracts((prev) => {
          const next = prev.map((c) => (c.id === current.id ? { ...c, status: 'delivered' as const } : c));
          setEconomy((econ) => {
            const nextEcon = recordCargoPayout(econ, payout, `Delivered ${current.title}`, timeLabel);
            void persistCareerRef.current({
              economy: nextEcon,
              cargoContracts: next,
              activeRoute: null,
            });
            return nextEcon;
          });
          return next;
        });
        setActiveRoute(null);
        showToast(`Cargo delivered! Collected ₦${payout.toLocaleString()} (${current.cargoIntegrity}% integrity).`);
        return;
      }

      if (interactable.kind === 'bus_stop') {
        if (!veh) {
          setHubTab('garage');
          setHubOpen(true);
          showToast('Purchase your first Keke Napep (₦450,000) to carry Lagos passengers.');
          return;
        }
        const engine = engineRef.current;
        if (!engine) return;
        const specForStop = VEHICLE_SPECS[veh.classId];
        const needsConductor = specForStop.requiresConductor && !hiredConductorRef.current;
        const unpaidHere = passengersRef.current.filter(
          (pax) => pax.destinationNodeId === interactable.id && !pax.farePaid,
        );

        // Paid passengers can leave. Unpaid passengers stay until the fare desk issues a ticket.
        const alighted = engine.alightPassengersForStop(interactable.id);
        if (needsConductor && alighted.length === 0 && unpaidHere.length === 0) {
          setHubTab('garage');
          setHubOpen(true);
          showToast('A Yellow Danfo cannot board passengers until you hire a conductor in Operations.');
          return;
        }

        setBoardingDeskOpen(true);
        const boardingCount = needsConductor ? 0 : engine.beginBoardingAtCurrentStop();
        if (needsConductor) {
          setBoardingDeskTab(unpaidHere.length > 0 ? 'fares' : 'boarding');
          showToast(
            unpaidHere.length > 0
              ? `${unpaidHere.length} passenger(s) stay on board at ${interactable.label} until the fare is collected.`
              : `${alighted.length} passenger(s) alighted. Hire a conductor before the next boarding.`,
          );
          return;
        }
        if (unpaidHere.length > 0) {
          setBoardingDeskTab('fares');
          showToast(
            alighted.length > 0
              ? `${alighted.length} paid passenger(s) alighted. ${unpaidHere.length} still owe the fare.`
              : `${unpaidHere.length} passenger(s) stay on board at ${interactable.label} until the fare is collected.`,
          );
          return;
        }

        if (alighted.length > 0 && boardingCount > 0) {
          setBoardingDeskTab('fares');
          showToast(`${alighted.length} passenger(s) alighted · ${boardingCount} boarding at ${interactable.label}.`);
        } else if (alighted.length > 0) {
          setBoardingDeskTab('boarding');
          showToast(`${alighted.length} passenger(s) alighted safely at ${interactable.label}.`);
        } else if (boardingCount > 0) {
          setBoardingDeskTab('fares');
          showToast(`${boardingCount} passenger(s) boarding at ${interactable.label} — collect fares in Fare Desk!`);
        } else if (passengersRef.current.some((p) => !p.farePaid)) {
          setBoardingDeskTab('fares');
          showToast(`Uncollected fares on board — issue tickets in the Fare Desk.`);
        } else {
          setBoardingDeskTab('boarding');
          // Offer an All-or-Nothing Group Charter if seats permit
          const spec = VEHICLE_SPECS[veh.classId];
          const freeSeats = remainingSeats(
            spec.capacity,
            passengersRef.current.length,
            engine.countWalkingToDoor(),
          );
          const originNode = NODE_MAP[interactable.id];
          if (originNode && freeSeats >= 3) {
            const candidates = LAGOS_ROAD_NODES.filter(
              (n) =>
                n.isBusStop &&
                n.id !== originNode.id &&
                (!spec.prohibitedOnIslandRestricted || !n.isIslandRestricted),
            );
            const destNode =
              candidates[Math.floor(Math.random() * candidates.length)] || LAGOS_ROAD_NODES[0];
            const offer = createGroupOffer({
              originNode,
              destNode,
              vehicleClass: veh.classId,
              freeSeats,
              timePhase: telemetry.timePhase,
              weather: weatherRef.current,
              conductor: hiredConductorRef.current,
              currentSimSec: performance.now() / 1000,
            });
            setActiveEncounter({ kind: 'group_offer', offer });
          } else {
            showToast(`Opened Boarding Desk at ${interactable.label}. Call out route to draw commuters.`);
          }
        }
      }
    },
    [showToast, telemetry.timePhase],
  );

  // Mount / Unmount Three.js LagosEngineController once per container lifecycle
  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    const controller = new LagosEngineController(container, engineExternalState, {
      onTelemetry: (snap) => {
        worldPoseRef.current = {
          x: snap.playerX,
          z: snap.playerZ,
          heading: snap.playerHeading,
        };
        latestTelemetryRef.current = snap;
        setTelemetry(snap);
      },
      onPassengerBoarded: (pax) => {
        const timeLabel = formatWorldClock(worldTimeRef.current);
        setPassengers((prev) => [...prev, pax]);
        const tendered = pax.tenderedNaira ?? pax.fareNaira;
        pushCrowdReaction({
          id: `board_${pax.id}`,
          speakerName: pax.name,
          text:
            tendered > pax.fareNaira
              ? `"Going to ${pax.destinationName} — I have ₦${tendered.toLocaleString()}, hold my change o!"`
              : `"Going to ${pax.destinationName} — exact ₦${pax.fareNaira.toLocaleString()} ready."`,
          sentiment: 'boarding_chatter',
          moodDelta: 2,
          timeLabel,
        });
        if (!activeRouteRef.current) {
          const veh = activeVehicleRef.current;
          if (veh) {
            const route = computeRoutePlan({
              fromNodeId: pax.originNodeId,
              toNodeId: pax.destinationNodeId,
              vehicleClass: veh.classId,
              weather: weatherRef.current,
              rushHourMultiplier: 1,
            });
            setActiveRoute(route);
            if (route) engineRef.current?.sayConductor(route.conductorNote);
          }
        }
      },
      onCharterGroupBoarded: (groupPax) => {
        const pending = charterPendingRef.current;
        const groupId = groupPax[0]?.groupId;
        if (!pending || !groupId || pending.groupId !== groupId) return;
        charterPendingRef.current = null;
        const timeLabel = formatWorldClock(worldTimeRef.current);
        const total = groupPax.reduce((sum, pax) => sum + pax.fareNaira, 0);
        setPassengers((prev) => {
          const nextPassengers = [...prev, ...groupPax];
          setEconomy((econ) => {
            const nextEcon = recordFareCollection(
              econ,
              total,
              `Group charter (${groupPax.length} pax) to ${pending.destinationName}`,
              timeLabel,
              0,
            );
            void persistCareerRef.current({
              economy: nextEcon,
              passengersOnBoard: nextPassengers,
              activeRoute: activeRouteRef.current,
            });
            return nextEcon;
          });
          return nextPassengers;
        });
        if (pending.willAttemptRobbery) setPendingRobberyArmed(true);
        showToast(
          `All ${groupPax.length} charter passengers boarded. Collected ₦${total.toLocaleString()}.`,
        );
      },
      onCharterGroupAborted: (groupId) => {
        const pending = charterPendingRef.current;
        if (!pending || pending.groupId !== groupId) return;
        charterPendingRef.current = null;
        setActiveRoute((route) => {
          const stillNeeded = passengersRef.current.some(
            (pax) => pax.destinationNodeId === pending.destinationNodeId,
          );
          return stillNeeded ? route : null;
        });
        showToast(`The charter to ${pending.destinationName} walked off. No fare was taken.`);
      },
      onPassengerAlighted: (pax) => {
        const timeLabel = formatWorldClock(worldTimeRef.current);
        const dest = NODE_MAP[pax.destinationNodeId];
        const completed =
          !!dest &&
          dropoffCompletesTrip({
            x: worldPoseRef.current.x,
            z: worldPoseRef.current.z,
            destinationX: dest.x,
            destinationZ: dest.z,
          });
        if (!completed) {
          setPassengers((prev) => {
            const nextPassengers = prev.filter((p) => p.id !== pax.id);
            const route = activeRouteRef.current;
            const stillOnThisRoute = nextPassengers.some(
              (p) => p.destinationNodeId === route?.destinationNodeId,
            );
            let nextRoute = route;
            if (route && !stillOnThisRoute) {
              const nextPax = nextPassengers[0];
              const veh = activeVehicleRef.current;
              const here = findNearestLocation(worldPoseRef.current.x, worldPoseRef.current.z).nearestNode.id;
              nextRoute =
                nextPax && veh
                  ? computeRoutePlan({
                      fromNodeId: here,
                      toNodeId: nextPax.destinationNodeId,
                      vehicleClass: veh.classId,
                      weather: weatherRef.current,
                      rushHourMultiplier: 1,
                    })
                  : null;
              setActiveRoute(nextRoute);
            }
            void persistCareerRef.current({
              passengersOnBoard: nextPassengers,
              ...(route && !stillOnThisRoute ? { activeRoute: nextRoute } : {}),
            });
            return nextPassengers;
          });
          showToast(`${pax.name} got down before ${pax.destinationName}. No drop-off pay.`);
          return;
        }
        const tipRate = cabinMoodRef.current >= 70 ? 0.2 : 0.1;
        const tip = Math.round((pax.fareNaira * tipRate) / 10) * 10;
        setPassengers((prev) => {
          const nextPassengers = prev.filter((p) => p.id !== pax.id);
          setEconomy((econ) => {
            const nextEcon = recordFareCollection(
              econ,
              tip,
              `Completed drop-off at ${pax.destinationName}`,
              timeLabel,
              1,
            );
            void persistCareerRef.current({
              economy: nextEcon,
              passengersOnBoard: nextPassengers,
            });
            const route = activeRouteRef.current;
            const stillOnThisRoute = nextPassengers.some(
              (p) => p.destinationNodeId === route?.destinationNodeId,
            );
            if (route && !stillOnThisRoute) {
              const nextPax = nextPassengers[0];
              const veh = activeVehicleRef.current;
              const nextRoute =
                nextPax && veh
                  ? computeRoutePlan({
                      fromNodeId: pax.destinationNodeId,
                      toNodeId: nextPax.destinationNodeId,
                      vehicleClass: veh.classId,
                      weather: weatherRef.current,
                      rushHourMultiplier: 1,
                    })
                  : null;
              setActiveRoute(nextRoute);
              if (nextRoute) engineRef.current?.sayConductor(nextRoute.conductorNote);
            }
            return nextEcon;
          });
          return nextPassengers;
        });
        const dropRx = buildDropoffCrowdReaction({
          alightedCount: 1,
          stopName: pax.destinationName,
          cabinMoodScore: cabinMoodRef.current,
          tipNaira: tip,
          timeLabel,
        });
        pushCrowdReaction(dropRx);
        engineRef.current?.playCrowdReactionSfx(dropRx.sentiment);
      },
      onVehicleDelta: ({ fuelBurned, odometerDeltaKm, wearDelta, collided, collisionImpact }) => {
        const activeId = activeVehicleRef.current?.instanceId;
        if (!activeId) return;
        setOwnedVehicles((prev) => {
          let emptyTankRoute: RoutePlan | null = null;
          const next = prev.map((v) => {
            if (v.instanceId !== activeId) return v;
            const mods = getVehicleUpgradeModifiers(v.installedUpgrades);
            const nextFuel = Math.max(0, v.fuelLiters - fuelBurned);
            if (v.fuelLiters > 0.2 && nextFuel <= 0.05 && !fuelEmptyWarnedRef.current) {
              fuelEmptyWarnedRef.current = true;
              const station = nearestOpenFuelStation(
                worldPoseRef.current.x,
                worldPoseRef.current.z,
                fuelScarcityRef.current,
              );
              if (station) {
                const fromId = findNearestLocation(
                  worldPoseRef.current.x,
                  worldPoseRef.current.z,
                ).nearestNode.id;
                const toId = findNearestLocation(station.x, station.z).nearestNode.id;
                const route = computeRoutePlan({
                  fromNodeId: fromId,
                  toNodeId: toId,
                  vehicleClass: v.classId,
                  weather: weatherRef.current,
                  rushHourMultiplier: 1,
                });
                if (route) {
                  emptyTankRoute = route;
                  setActiveRoute(route);
                  engineRef.current?.sayConductor(
                    `Tank empty. Nearest open pump is ${station.brand}. Follow the gold line.`,
                  );
                }
              }
              showToast('Fuel tank empty. GPS is pointing at the nearest station that still has petrol.');
            }
            if (nextFuel > 0.2) fuelEmptyWarnedRef.current = false;
            const crashDmg = collided ? Math.min(18, collisionImpact * 1.4) : 0;
            const nextEng = Math.max(
              0,
              v.engineHealth - wearDelta * 0.8 * mods.engineWearMultiplier - crashDmg * 0.5,
            );
            if (v.engineHealth > 5 && nextEng <= 5 && !engineStalledWarnedRef.current) {
              engineStalledWarnedRef.current = true;
              showToast('The engine has died. It will not move until a mechanic repairs it.');
              engineRef.current?.sayConductor('Engine don die! Find mechanic before we fit move.');
            }
            if (nextEng > 15) engineStalledWarnedRef.current = false;
            const nextTyre = Math.max(
              10,
              v.tyreHealth - wearDelta * 1.1 * mods.tyreWearMultiplier,
            );
            const nextBrake = Math.max(
              10,
              v.brakeHealth - wearDelta * 0.7 * mods.brakeWearMultiplier,
            );
            const nextCond = Math.round((nextEng + nextTyre + nextBrake) / 3);
            return {
              ...v,
              fuelLiters: nextFuel,
              odometerKm: v.odometerKm + odometerDeltaKm,
              engineHealth: nextEng,
              tyreHealth: nextTyre,
              brakeHealth: nextBrake,
              condition: nextCond,
            };
          });
          const now = performance.now();
          const waitMs = collided ? 8000 : 20000;
          let nextCargo = cargoContractsRef.current;
          if (collided && collisionImpact > 3) {
            nextCargo = cargoContractsRef.current.map((c) =>
              c.status === 'picked_up'
                ? {
                    ...c,
                    cargoIntegrity: Math.max(35, Math.round(c.cargoIntegrity - collisionImpact * 1.8)),
                  }
                : c,
            );
            setCargoContracts(nextCargo);
          }
          const cargoDamaged = nextCargo.some(
            (contract, index) =>
              contract.cargoIntegrity !== cargoContractsRef.current[index]?.cargoIntegrity,
          );
          const engineDied = next.some(
            (vehicle, index) => vehicle.engineHealth <= 5 && (prev[index]?.engineHealth ?? 100) > 5,
          );
          if (emptyTankRoute || cargoDamaged || engineDied || now - lastVehicleSaveMsRef.current > waitMs) {
            lastVehicleSaveMsRef.current = now;
            void persistCareerRef.current({
              ownedVehicles: next,
              cargoContracts: nextCargo,
              ...(emptyTankRoute ? { activeRoute: emptyTankRoute } : {}),
            });
          }
          return next;
        });
      },
      onInteractPressed: (interactable) => {
        handleWorldInteract(interactable);
      },
      onTogglePause: () => {
        setHubOpen((open) => {
          if (open) return false;
          setServiceDeskOpen((svcOpen) => {
            if (svcOpen) return false;
            setAutoShopOpen((autoOpen) => {
              if (autoOpen) return false;
              setPartsShopOpen((partsOpen) => {
                if (partsOpen) return false;
                setBoardingDeskOpen((deskOpen) => {
                  if (deskOpen) return false;
                  setActiveEncounter((enc) => {
                    const action = pauseKeyOnEncounter(enc?.kind ?? null);
                    if (action === 'hold') return enc;
                    if (action === 'dismiss') return null;
                    setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p));
                    return enc;
                  });
                  return false;
                });
                return false;
              });
              return false;
            });
            return false;
          });
          return false;
        });
      },
      onToggleHub: () => {
        setPhase((p) => {
          if (p === 'playing') {
            setBoardingDeskOpen(false);
            setServiceDeskOpen(false);
            setAutoShopOpen(false);
            setPartsShopOpen(false);
            setHubOpen((o) => !o);
          }
          return p;
        });
      },
      onToggleBoardingDesk: () => {
        setPhase((p) => {
          if (p === 'playing') {
            setHubOpen(false);
            setServiceDeskOpen(false);
            setAutoShopOpen(false);
            setPartsShopOpen(false);
            setBoardingDeskOpen((o) => !o);
          }
          return p;
        });
      },
      onToggleServiceDesk: () => {
        setPhase((p) => {
          if (p === 'playing') {
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setAutoShopOpen(false);
            setPartsShopOpen(false);
            setForcedWorkshopId(null);
            setServiceDeskOpen((o) => !o);
          }
          return p;
        });
      },
      onToggleAutoShop: () => {
        setPhase((p) => {
          if (p === 'playing') {
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setServiceDeskOpen(false);
            setPartsShopOpen(false);
            setActiveDealershipId(null);
            setAutoShopOpen((o) => !o);
          }
          return p;
        });
      },
      onTogglePartsShop: () => {
        setPhase((p) => {
          if (p === 'playing') {
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setServiceDeskOpen(false);
            setAutoShopOpen(false);
            setActivePartsShopId(null);
            setPartsShopOpen((o) => !o);
          }
          return p;
        });
      },
      onIslandRestrictionEntered: () => {
        const veh = activeVehicleRef.current;
        if (!veh) return;
        const violation = checkIslandRestrictionViolation({
          vehicleClass: veh.classId,
          inIslandRestrictedZone: true,
        });
        if (violation) {
          setActiveEncounter(violation);
        }
      },
      onAgberoTriggered: (locationName) => {
        const veh = activeVehicleRef.current;
        if (!veh) return;
        const agb = createAgberoEncounter({
          locationName,
          vehicleClass: veh.classId,
          conductor: hiredConductorRef.current,
        });
        setActiveEncounter(agb);
      },
      onWorldTimeMinuteTick: (newMinutes, wrappedDay) => {
        setWorldTimeMinutes(newMinutes);
        const nowMs = Date.now();
        setCargoContracts((prev) => {
          let missed = false;
          const next = prev.map((contract) => {
            if (
              contract.status === 'picked_up' &&
              cargoDeadlineMissed(contract.pickedUpAtIso, nowMs, contract.timeLimitMin)
            ) {
              missed = true;
              return { ...contract, status: 'failed' as const };
            }
            return contract;
          });
          if (!missed) return prev;
          setActiveRoute(null);
          void persistCareerRef.current({ cargoContracts: next, activeRoute: null });
          showToast('Cargo deadline missed. The client cancelled the delivery and the GPS route is cleared.');
          return next;
        });
        if (newMinutes % 60 === 0) {
          const scheduled = weatherForCareerHour(
            economyRef.current.currentDay,
            Math.floor(newMinutes / 60),
          );
          if (scheduled) {
            setWeather(scheduled);
            void persistCareerRef.current({
              weather: scheduled,
              worldTimeMinutes: newMinutes,
            });
            showToast(
              scheduled === 'heavy_rain'
                ? 'Heavy rain over Lagos. Wet roads and flood pockets will cut grip.'
                : scheduled === 'light_rain'
                  ? 'Light rain started. The asphalt is getting slick.'
                  : scheduled === 'overcast'
                    ? 'Clouds have covered Lagos.'
                    : 'The rain has passed. Roads are drying.',
            );
          }
        }
        if (wrappedDay) {
          const condWage = hiredConductorRef.current?.dailyWageNaira || 0;
          setEconomy((prev) => {
            const rolled = advanceCareerDay(prev, condWage, '00:00');
            const next = rolled.economy;
            const scarce = fuelScarcityForCareerDay(next.currentDay);
            setFuelScarcityActive(scarce);
            if (!rolled.wagePaid) setHiredConductorId(null);
            void persistCareerRef.current({
              economy: next,
              fuelScarcityActive: scarce,
              worldTimeMinutes: newMinutes,
              ...(rolled.wagePaid ? {} : { hiredConductorId: null }),
            });
            void submitSeasonStandingRef.current(next);
            showToast(
              !rolled.wagePaid
                ? `New day. The conductor left — ₦${rolled.wageShortfall.toLocaleString()} wage was not in the bank.`
                : scarce
                  ? 'New day. Cheaper fuel stations are reporting scarcity. Black-market petrol is available.'
                  : 'Midnight passed — yesterday’s cash banked safely into savings.',
            );
            return next;
          });
        }
        // Trigger contextual robbery mid-trip if a high-risk group charter was armed
        if (pendingRobberyRef.current && economyRef.current.currentDayCash > 0) {
          setPendingRobberyArmed(false);
          setActiveEncounter({
            kind: 'robbery',
            id: `rob_${Date.now().toString(36)}`,
            groupSize: 4,
            threatMessage:
              'Halfway down a dimly lit stretch, the charter group suddenly demands today’s fare bag! Your banked savings remain completely protected.',
            conductorAdvice: hiredConductorRef.current
              ? `${hiredConductorRef.current.nickname}: "Oga, remember your bank money safe! We fit distract them or head straight to the police post!"`
              : 'Cooperate to keep the vehicle undamaged, attempt a distraction, or race toward the nearest patrol checkpoint.',
            cashAtRisk: economyRef.current.currentDayCash,
            resolved: false,
          });
        }
      },
      onAdImpressionEstimate: (campaignId, billboardId, impressions, videoPlays) => {
        setAdCampaigns((prev) =>
          prev.map((c) =>
            c.id === campaignId
              ? {
                  ...c,
                  estimatedImpressions: c.estimatedImpressions + impressions,
                  completedVideoPlays: c.completedVideoPlays + videoPlays,
                }
              : c,
          ),
        );
        void bridge.advertising.reportImpressions({
          campaignId,
          billboardId,
          estimatedImpressionsDelta: impressions,
          completedVideoPlaysDelta: videoPlays,
          timePhase: 'day',
          trafficDensity: settings.trafficDensity,
          avgSpeedKmh: 40,
          isSimulationEstimate: true,
        });
      },
    });

    engineRef.current = controller;

    return () => {
      window.clearTimeout(toastTimerRef.current);
      controller.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push reactive external state updates to LagosEngineController without rebuilding WebGL
  useEffect(() => {
    engineRef.current?.updateExternalState(engineExternalState);
  }, [engineExternalState]);

  // Live Multiplayer Driver Broadcast & Durable Session Heartbeat
  const activeVehicleClass = activeVehicle?.classId ?? null;
  useEffect(() => {
    const rt = bridge.realtime;
    if (!rt || phase !== 'playing' || !activeVehicleClass) return;

    const sessionId = `drv_${player.playerId}`;
    const sendLiveHeartbeat = () => {
      const snap = latestTelemetryRef.current;
      void rt.sendHeartbeat?.({
        sessionId,
        driverName: driver.name || player.displayName,
        vehicleClass: activeVehicleClass,
        district: snap.streamingStats?.v5District || snap.currentDistrictName || 'oshodi_interchange',
        x: snap.playerX,
        y: 0,
        z: snap.playerZ,
        heading: snap.playerHeading,
        speedKmh: snap.speedKmh,
        passengers: passengersRef.current.length,
        earningsNaira: economyRef.current.currentDayCash + economyRef.current.bankedSavings,
        isCompetition: Boolean(duelRef.current && duelRef.current.status === 'active'),
        competitionRoute: duelRef.current?.routeLabel || null,
      });
    };

    sendLiveHeartbeat();
    const hbId = window.setInterval(sendLiveHeartbeat, 15_000);
    const bcastId = window.setInterval(() => {
      const snap = latestTelemetryRef.current;
      rt.broadcastPosition({
        sessionId,
        playerId: player.playerId,
        driverName: driver.name || player.displayName,
        vehicleClass: activeVehicleClass,
        district: snap.streamingStats?.v5District || snap.currentDistrictName || 'oshodi_interchange',
        x: snap.playerX,
        y: 0,
        z: snap.playerZ,
        heading: snap.playerHeading,
        speedKmh: snap.speedKmh,
        passengers: passengersRef.current.length,
        earningsNaira: economyRef.current.currentDayCash + economyRef.current.bankedSavings,
        ts: Date.now(),
      });
    }, 250);

    const onUnload = () => {
      void rt.endSession?.();
    };
    window.addEventListener('beforeunload', onUnload);

    return () => {
      window.clearInterval(hbId);
      window.clearInterval(bcastId);
      window.removeEventListener('beforeunload', onUnload);
      void rt.endSession?.();
    };
  }, [bridge, phase, activeVehicleClass, player.playerId, player.displayName, driver.name]);

  // Live Spectator Panel polling (1.5s) with timeout & reconnect state for fresh remote poses
  useEffect(() => {
    if (!spectatorPanelOpen) return;
    let cancelled = false;
    let consecutiveFailures = 0;

    const fetchJsonWithTimeout = async (url: string) => {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 6000);
      try {
        return await fetch(url, { signal: ctrl.signal });
      } finally {
        window.clearTimeout(t);
      }
    };

    const pollSpectatorFeeds = async () => {
      try {
        const [sRes, rRes] = await Promise.all([
          fetchJsonWithTimeout('/api/danfo/sessions'),
          fetchJsonWithTimeout('/api/danfo/races'),
        ]);
        if (cancelled) return;
        if (!rRes.ok && !sRes.ok) {
          throw new Error(`Feed HTTP ${rRes.status}`);
        }
        consecutiveFailures = 0;
        setSpectatorConnState('connected');

        if (sRes.ok) {
          const sj = (await sRes.json()) as { sessions?: SpectatorSessionCard[] };
          setLiveSpectatorCards(sj.sessions ?? []);
        }
        if (rRes.ok) {
          const rj = (await rRes.json()) as { rooms?: MultiplayerRaceRoom[] };
          const rooms = rj.rooms ?? [];
          setLiveRaceRooms(rooms);
          setSpectatorLastPollIso(new Date().toISOString());

          const curWatch = watchedRaceParticipantRef.current;
          if (curWatch) {
            const room = rooms.find((r) => r.roomId === curWatch.roomId);
            const p = room?.participants.find((pt) => pt.playerId === curWatch.participant.playerId);
            if (room && p) {
              setWatchedRaceParticipant({
                roomId: room.roomId,
                roomCode: room.roomCode,
                roomStatus: room.status,
                participant: p,
              });
              if (Number.isFinite(p.posX) && Number.isFinite(p.posZ)) {
                engineRef.current?.setRemoteSpectatorTarget({
                  sessionId: `race_${room.roomId}_${p.playerId}`,
                  driverName: p.driverName,
                  vehicleClass: p.vehicleClass,
                  x: Number(p.posX),
                  y: Number(p.posY ?? 0),
                  z: Number(p.posZ),
                  heading: Number(p.heading ?? 0),
                  speedKmh: p.speedKmh,
                });
              }
            }
          }
        }
      } catch {
        if (cancelled) return;
        consecutiveFailures += 1;
        setSpectatorConnState(consecutiveFailures >= 3 ? 'lost' : 'reconnecting');
      }
    };
    void pollSpectatorFeeds();
    const timer = window.setInterval(() => void pollSpectatorFeeds(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [spectatorPanelOpen, spectatorReconnectTick]);

  // Live Multiplayer Spectator Discovery, Realtime Sync, Reconnect & Cleanup
  useEffect(() => {
    if (phase !== 'spectating') {
      if (!watchedRaceParticipantRef.current) {
        engineRef.current?.setRemoteSpectatorTarget(null);
      }
      setLiveSpectatorTelemetry(null);
      return;
    }
    if (watchedRaceParticipantRef.current) {
      // Locked onto a real server-polled race participant — do not overwrite with lobby session discovery.
      return;
    }

    let cancelled = false;
    let joinedSessionId: string | null = null;
    const unsubConn = bridge.realtime?.onConnectionChange?.((state) => {
      if (!cancelled) setRealtimeStatus(state);
    });

    const syncTarget = (sess: TRCSpectatorSession) => {
      engineRef.current?.setRemoteSpectatorTarget({
        sessionId: sess.sessionId,
        driverName: sess.driverName,
        vehicleClass: sess.vehicleClass,
        x: sess.x ?? 3.4,
        y: sess.y ?? 0,
        z: sess.z ?? -174,
        heading: sess.heading ?? 0,
        speedKmh: sess.speedKmh ?? 0,
      });
      setLiveSpectatorTelemetry({
        driverName: sess.driverName,
        speedKmh: Math.round(sess.speedKmh ?? 0),
        district: sess.district,
        passengers: sess.passengers ?? 0,
        earningsNaira: sess.earningsNaira ?? 0,
      });
    };

    const discoverAndJoin = async () => {
      const listRes = await bridge.spectator.listAvailableSessions();
      if (cancelled) return;
      const list = (listRes.data || []).filter((s) => s.sessionId !== `drv_${player.playerId}`);
      setSpectatorSessions(list);
      if (list.length === 0) {
        setActiveSpectatorSession(null);
        engineRef.current?.setRemoteSpectatorTarget(null);
        setLiveSpectatorTelemetry(null);
        return;
      }

      const chosen =
        (activeSpectatorSession && list.find((s) => s.sessionId === activeSpectatorSession.sessionId)) ||
        list[spectatorSessionIndex % list.length];

      if (joinedSessionId !== chosen.sessionId) {
        if (joinedSessionId) {
          void bridge.spectator.leaveSession(joinedSessionId);
        }
        const joinRes = await bridge.spectator.joinSession(chosen.sessionId);
        if (cancelled) return;
        if (joinRes.status === 'success' && joinRes.data) {
          joinedSessionId = joinRes.data.sessionId;
          setActiveSpectatorSession(joinRes.data);
          syncTarget(joinRes.data);
        }
      } else {
        // Fallback position refresh if realtime was reconnecting
        syncTarget(chosen);
      }
    };

    void discoverAndJoin();
    const pollId = window.setInterval(() => {
      void discoverAndJoin();
    }, 8_000);

    const unsubUpdates = bridge.realtime?.onDriverUpdate((msg) => {
      if (cancelled) return;
      if (joinedSessionId && msg.sessionId !== joinedSessionId) return;
      if (!joinedSessionId) return;
      engineRef.current?.setRemoteSpectatorTarget({
        sessionId: msg.sessionId,
        driverName: msg.driverName,
        vehicleClass: msg.vehicleClass,
        x: msg.x,
        y: msg.y,
        z: msg.z,
        heading: msg.heading,
        speedKmh: msg.speedKmh,
      });
      setLiveSpectatorTelemetry({
        driverName: msg.driverName,
        speedKmh: Math.round(msg.speedKmh),
        district: msg.district,
        passengers: msg.passengers,
        earningsNaira: msg.earningsNaira,
      });
    });

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      unsubConn?.();
      unsubUpdates?.();
      if (joinedSessionId) {
        void bridge.spectator.leaveSession(joinedSessionId);
      }
      engineRef.current?.setRemoteSpectatorTarget(null);
      setActiveSpectatorSession(null);
      setLiveSpectatorTelemetry(null);
    };
  }, [phase, bridge, player.playerId, spectatorSessionIndex]);

  // Local Danfo Duel 90-second timer & settlement
  useEffect(() => {
    if (!duelState || duelState.status !== 'active' || phase !== 'playing' || hubOpen) return;
    const id = window.setInterval(() => {
      setDuelState((prev) => {
        if (!prev || prev.status !== 'active') return prev;
        const nextElapsed = prev.elapsedSec + 1;
        // AI rival collects realistic Lagos fares periodically
        const rivalTick = Math.random() < 0.45 ? Math.round(400 + Math.random() * 700) : 0;
        const nextOpp = prev.opponentEarningsNaira + rivalTick;
        if (nextElapsed >= prev.durationSec) {
          const outcome: 'won' | 'lost' | 'draw' =
            prev.playerEarningsNaira > nextOpp
              ? 'won'
              : prev.playerEarningsNaira < nextOpp
                ? 'lost'
                : 'draw';
          void bridge.competition.submitMatchResult({
            opponentName: prev.opponentName,
            routeLabel: 'Lagos Commercial Corridor',
            playerEarningsNaira: prev.playerEarningsNaira,
            opponentEarningsNaira: nextOpp,
            outcome,
            isLocalSimulation: true,
          });
          showToast(
            `Danfo Duel Finished (${outcome.toUpperCase()})! You ₦${prev.playerEarningsNaira.toLocaleString()} vs ${prev.opponentName} ₦${nextOpp.toLocaleString()}.`,
          );
          return {
            ...prev,
            elapsedSec: prev.durationSec,
            opponentEarningsNaira: nextOpp,
            status: outcome === 'won' ? 'won' : 'lost',
          };
        }
        return { ...prev, elapsedSec: nextElapsed, opponentEarningsNaira: nextOpp };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [duelState, phase, hubOpen, bridge, showToast]);

  // Gameplay action handlers
  const handleContinueCareer = useCallback(() => {
    engineRef.current?.unlockAudio();
    if (savedCareer) {
      setDriver(savedCareer.driver);
      setEconomy(savedCareer.economy);
      setOwnedVehicles(savedCareer.ownedVehicles);
      setActiveVehicleInstanceId(savedCareer.activeVehicleInstanceId);
      setHiredConductorId(savedCareer.hiredConductorId);
      setWorldTimeMinutes(savedCareer.worldTimeMinutes);
      setWeather(savedCareer.weather);
      setFuelScarcityActive(savedCareer.fuelScarcityActive);
      setAdCampaigns(savedCareer.adCampaigns);
      setSparePartsInventory(
        savedCareer.sparePartsInventory || createInitialSparePartsInventory(),
      );
      setSettings(savedCareer.settings);
      setPassengers(savedCareer.passengersOnBoard || []);
      if (typeof savedCareer.worldX === 'number' && typeof savedCareer.worldZ === 'number') {
        engineRef.current?.placeVehicle(
          savedCareer.worldX,
          savedCareer.worldZ,
          savedCareer.worldHeading ?? 0,
        );
      }
      if (savedCareer.cargoContracts) setCargoContracts(savedCareer.cargoContracts);
      if (savedCareer.activeRoute) setActiveRoute(savedCareer.activeRoute);
      const firstPassenger = savedCareer.passengersOnBoard?.[0];
      const resumedVehicle = savedCareer.ownedVehicles.find(
        (v) => v.instanceId === savedCareer.activeVehicleInstanceId,
      );
      if (!savedCareer.activeRoute && firstPassenger && resumedVehicle) {
        setActiveRoute(
          computeRoutePlan({
            fromNodeId: firstPassenger.originNodeId,
            toNodeId: firstPassenger.destinationNodeId,
            vehicleClass: resumedVehicle.classId,
            weather: savedCareer.weather,
            rushHourMultiplier: 1,
          }),
        );
      }
      setPhase('playing');
      if (savedCareer.ownedVehicles.length === 0) {
        setHubTab('garage');
        setHubOpen(true);
      }
    } else {
      setPhase('character_setup');
    }
  }, [savedCareer]);

  const handleStartNewCareer = useCallback(() => {
    engineRef.current?.unlockAudio();
    const fresh = createFreshCareerSave(player.playerId);
    setDriver({ ...fresh.driver, name: player.displayName });
    setEconomy(fresh.economy);
    setOwnedVehicles([]);
    setActiveVehicleInstanceId(null);
    setHiredConductorId(null);
    setPassengers([]);
    setActiveRoute(null);
    setWorldTimeMinutes(fresh.worldTimeMinutes);
    setWeather('clear');
    setFuelScarcityActive(false);
    setAdCampaigns(INITIAL_AD_CAMPAIGNS.map((c) => ({ ...c })));
    setSparePartsInventory(createInitialSparePartsInventory());
    setCargoContracts(INITIAL_CARGO_CONTRACTS.map((c) => ({ ...c })));
    setPhase('character_setup');
  }, [player.playerId, player.displayName]);

  const handleConfirmDriver = useCallback(
    (configuredDriver: DriverCustomization) => {
      setDriver(configuredDriver);
      setPhase('playing');
      // Career starts with ₦480,000 and NO free vehicle — open Dealership so player buys their first Keke Napep!
      setHubTab('garage');
      setHubOpen(true);
      void persistCareer({ driver: configuredDriver });
    },
    [persistCareer],
  );

  const handlePurchaseVehicle = useCallback(
    (classId: VehicleClassId) => {
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = purchaseVehicleTransaction(economy, ownedVehicles, classId, timeLabel);
      if (!res.ok || !res.purchasedVehicle) {
        return { ok: false, message: res.reason || 'Unable to complete purchase.' };
      }
      setEconomy(res.economy);
      setOwnedVehicles(res.ownedVehicles);
      setActiveVehicleInstanceId(res.purchasedVehicle.instanceId);
      void persistCareer({
        economy: res.economy,
        ownedVehicles: res.ownedVehicles,
        activeVehicleInstanceId: res.purchasedVehicle.instanceId,
      });
      showToast(
        `Purchased ${VEHICLE_SPECS[classId].name} (${res.purchasedVehicle.plateNumber})! Ready to drive.`,
      );
      return {
        ok: true,
        message: `Purchased ${VEHICLE_SPECS[classId].name} (${res.purchasedVehicle.plateNumber}). Close Operations to start driving!`,
      };
    },
    [economy, ownedVehicles, persistCareer, showToast],
  );

  const handleOpenHub = useCallback((requestedTab?: string) => {
    const resolved: HubTabId =
      requestedTab && VALID_HUB_TABS.includes(requestedTab as HubTabId)
        ? (requestedTab as HubTabId)
        : 'garage';
    setBoardingDeskOpen(false);
    setServiceDeskOpen(false);
    setAutoShopOpen(false);
    setPartsShopOpen(false);
    setHubTab(resolved);
    setHubOpen(true);
  }, []);

  // Roadside Mechanic Servicing, Automobile Shop & Automobile Parts Shop Handlers
  const handleCompleteWorkshopService = useCallback(
    (serviceKind: MechanicServiceKind, workshop: MechanicWorkshopData, costNaira: number) => {
      if (!activeVehicle) return;
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = recordOperatingExpense(
        economy,
        costNaira,
        'repair',
        `${workshop.name} — ${serviceKind.replace(/_/g, ' ')}`,
        timeLabel,
        true,
      );
      if (!res.ok) {
        showToast(res.reason || 'Insufficient funds for workshop service.');
        return;
      }
      const { updatedVehicle } = applyMechanicServiceToVehicle({
        vehicle: activeVehicle,
        serviceKind,
        workshop,
        currentDay: economy.currentDay,
        costNaira,
      });
      const nextVehicles = ownedVehicles.map((v) =>
        v.instanceId === activeVehicle.instanceId ? updatedVehicle : v,
      );
      setEconomy(res.economy);
      setOwnedVehicles(nextVehicles);
      engineRef.current?.playEngineRevTuneSfx();
      void persistCareer({ economy: res.economy, ownedVehicles: nextVehicles });
      showToast(
        `${workshop.mechanicName} completed ${serviceKind.replace(/_/g, ' ')} for ₦${costNaira.toLocaleString()}!`,
      );
    },
    [activeVehicle, economy, ownedVehicles, persistCareer, showToast],
  );

  const handleRoadsidePatch = useCallback(
    (workshop: MechanicWorkshopData, costNaira: number) => {
      if (!activeVehicle) return;
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = recordOperatingExpense(
        economy,
        costNaira,
        'repair',
        `Roadside mechanic patch (${workshop.name})`,
        timeLabel,
        true,
      );
      if (!res.ok) {
        showToast(res.reason || 'Insufficient funds for roadside patch.');
        return;
      }
      const { updatedVehicle } = applyRoadsideAssistToVehicle({
        vehicle: activeVehicle,
        mode: 'emergency_patch',
        nearestWorkshop: workshop,
        currentDay: economy.currentDay,
        costNaira,
      });
      const nextVehicles = ownedVehicles.map((v) =>
        v.instanceId === activeVehicle.instanceId ? updatedVehicle : v,
      );
      setEconomy(res.economy);
      setOwnedVehicles(nextVehicles);
      engineRef.current?.playMechanicWrenchSfx();
      window.setTimeout(() => engineRef.current?.playEngineRevTuneSfx(), 260);
      void persistCareer({ economy: res.economy, ownedVehicles: nextVehicles });
      showToast(`Mobile mechanic from ${workshop.name} patched engine & cooling!`);
    },
    [activeVehicle, economy, ownedVehicles, persistCareer, showToast],
  );

  const handleRoadsideFuelDelivery = useCallback(
    (workshop: MechanicWorkshopData, _quotedLiters: number, _quotedCost: number) => {
      if (!activeVehicle) return;
      const sale = roadsideJerrycanSale(activeVehicle);
      if (sale.liters <= 0) {
        showToast('The tank is already full. The runner was not paid.');
        return;
      }
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = recordOperatingExpense(
        economy,
        sale.costNaira,
        'fuel',
        `Emergency roadside jerrycan (${sale.liters}L from ${workshop.name})`,
        timeLabel,
        true,
      );
      if (!res.ok) {
        showToast(res.reason || 'Insufficient funds for roadside fuel.');
        return;
      }
      const { updatedVehicle } = applyRoadsideAssistToVehicle({
        vehicle: activeVehicle,
        mode: 'jerrycan_fuel',
        nearestWorkshop: workshop,
        currentDay: economy.currentDay,
        costNaira: sale.costNaira,
        litersDelivered: sale.liters,
      });
      const nextVehicles = ownedVehicles.map((v) =>
        v.instanceId === activeVehicle.instanceId ? updatedVehicle : v,
      );
      setEconomy(res.economy);
      setOwnedVehicles(nextVehicles);
      engineRef.current?.playFuelPumpGlugSfx();
      void persistCareer({ economy: res.economy, ownedVehicles: nextVehicles });
      showToast(`Delivered +${sale.liters}L emergency petrol for ₦${sale.costNaira.toLocaleString()}.`);
    },
    [activeVehicle, economy, ownedVehicles, persistCareer, showToast],
  );

  const handleTowToBay = useCallback(
    (workshop: MechanicWorkshopData, costNaira: number) => {
      const timeLabel = formatWorldClock(worldTimeRef.current);
      let nextEcon = economy;
      if (costNaira > 0) {
        const res = recordOperatingExpense(
          economy,
          costNaira,
          'repair',
          `Tow truck recovery to ${workshop.name}`,
          timeLabel,
          true,
        );
        if (!res.ok) {
          showToast(res.reason || 'Insufficient funds for tow recovery.');
          return;
        }
        nextEcon = res.economy;
        setEconomy(nextEcon);
      }
      engineRef.current?.teleportToMechanicBay(workshop.id);
      setForcedWorkshopId(workshop.id);
      void persistCareer({ economy: nextEcon });
      showToast(
        costNaira > 0
          ? `Towed into ${workshop.name} service bay for ₦${costNaira.toLocaleString()}.`
          : `Pulled directly into ${workshop.name} service bay!`,
      );
    },
    [economy, persistCareer, showToast],
  );

  const handleSelectVehicle = useCallback(
    (id: string) => {
      const nextVehicle = ownedVehicles.find((vehicle) => vehicle.instanceId === id);
            const nextRoute =
        nextVehicle && activeRoute
          ? computeRoutePlan({
              fromNodeId: findNearestLocation(worldPoseRef.current.x, worldPoseRef.current.z).nearestNode.id,
              toNodeId: activeRoute.destinationNodeId,
              vehicleClass: nextVehicle.classId,
              weather,
              rushHourMultiplier: 1,
            })
          : null;
      passengersRef.current = [];
      setActiveVehicleInstanceId(id);
      setPassengers([]);
      setActiveRoute(nextRoute);
      void persistCareer({
        activeVehicleInstanceId: id,
        passengersOnBoard: [],
        activeRoute: nextRoute,
      });
      if (activeRoute && !nextRoute && nextVehicle) {
        showToast(
          `${VEHICLE_SPECS[nextVehicle.classId].name} cannot legally follow that route. GPS cleared.`,
        );
      } else if (nextRoute) {
        engineRef.current?.sayConductor(nextRoute.conductorNote);
      } else {
        showToast('Switched active commercial fleet vehicle.');
      }
    },
    [activeRoute, ownedVehicles, persistCareer, showToast, weather],
  );

  const handleSetGpsToWorkshop = useCallback(
    (workshop: MechanicWorkshopData) => {
      const targetNodeId = getWorkshopNearestRoadNodeId(workshop);
      const fromNodeId = findNearestLocation(telemetry.playerX, telemetry.playerZ).nearestNode.id;
      const route = computeRoutePlan({
        fromNodeId,
        toNodeId: targetNodeId,
        vehicleClass: activeVehicle?.classId || 'keke_napep',
        weather,
        rushHourMultiplier: 1.0,
      });
      if (route) {
        setActiveRoute(route);
        void persistCareer({ activeRoute: route });
        showToast(`GPS locked to ${workshop.name} (${workshop.district.toUpperCase()}).`);
      } else {
        showToast(`${workshop.name} is not a legal drive in this vehicle.`);
      }
      setServiceDeskOpen(false);
    },
    [activeVehicle?.classId, persistCareer, showToast, telemetry.playerX, telemetry.playerZ, weather],
  );

  const handleUseBootPart = useCallback(
    (partId: SparePartItemId) => {
      if (!activeVehicle) {
        showToast('Get into an owned vehicle before fitting spare parts.');
        return;
      }
      const res = useSparePartOnVehicle({
        vehicle: activeVehicle,
        inventory: sparePartsInventory,
        partId,
        currentDay: economy.currentDay,
      });
      if (!res.ok) {
        showToast(res.reason || 'Could not apply spare part.');
        return;
      }
      const nextVehicles = ownedVehicles.map((v) =>
        v.instanceId === activeVehicle.instanceId ? res.updatedVehicle : v,
      );
      setOwnedVehicles(nextVehicles);
      setSparePartsInventory(res.updatedInventory);
      if (partId === 'fuel_jerrycan_10l') {
        engineRef.current?.playFuelPumpGlugSfx();
      } else {
        engineRef.current?.playMechanicWrenchSfx();
      }
      void persistCareer({
        ownedVehicles: nextVehicles,
        sparePartsInventory: res.updatedInventory,
      });
      showToast(res.summary || 'Applied spare part to vehicle.');
    },
    [activeVehicle, economy.currentDay, ownedVehicles, persistCareer, showToast, sparePartsInventory],
  );

  const handleBuySparePart = useCallback(
    (partId: SparePartItemId, priceNaira: number, shop: AutoPartsShopData) => {
      const part = SPARE_PARTS_CATALOG.find((p) => p.id === partId);
      if (!part) return;
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = recordOperatingExpense(
        economy,
        priceNaira,
        'parts',
        `Bought ${part.name} at ${shop.name}`,
        timeLabel,
        true,
      );
      if (!res.ok) {
        showToast(res.reason || 'Insufficient funds to buy spare part.');
        return;
      }
      const nextInv: SparePartsInventory = {
        ...sparePartsInventory,
        [partId]: (sparePartsInventory[partId] || 0) + 1,
      };
      setEconomy(res.economy);
      setSparePartsInventory(nextInv);
      engineRef.current?.playChangeCoinsSfx();
      void persistCareer({ economy: res.economy, sparePartsInventory: nextInv });
      showToast(`Loaded ${part.name} into vehicle boot (₦${priceNaira.toLocaleString()}).`);
    },
    [economy, persistCareer, showToast, sparePartsInventory],
  );

  const handleBuyAndInstallUpgrade = useCallback(
    (upgradeId: VehicleUpgradeId, priceNaira: number, shop: AutoPartsShopData) => {
      if (!activeVehicle) {
        showToast('Purchase and select a vehicle first to install upgrades.');
        return;
      }
      const upg = VEHICLE_UPGRADES_CATALOG.find((u) => u.id === upgradeId);
      if (!upg) return;
      if ((activeVehicle.installedUpgrades || []).includes(upgradeId)) {
        showToast(`${upg.name} is already installed on this vehicle.`);
        return;
      }
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = recordOperatingExpense(
        economy,
        priceNaira,
        'parts',
        `Installed ${upg.name} at ${shop.name}`,
        timeLabel,
        true,
      );
      if (!res.ok) {
        showToast(res.reason || 'Insufficient funds for upgrade.');
        return;
      }
      const installed = installVehicleUpgrade({
        vehicle: activeVehicle,
        upgradeId,
        shop,
        currentDay: economy.currentDay,
        costNaira: priceNaira,
      });
      if (!installed.ok) {
        showToast(installed.reason || 'Could not install upgrade.');
        return;
      }
      const nextVehicles = ownedVehicles.map((v) =>
        v.instanceId === activeVehicle.instanceId ? installed.updatedVehicle : v,
      );
      setEconomy(res.economy);
      setOwnedVehicles(nextVehicles);
      engineRef.current?.playMechanicWrenchSfx();
      window.setTimeout(() => engineRef.current?.playEngineRevTuneSfx(), 240);
      void persistCareer({ economy: res.economy, ownedVehicles: nextVehicles });
      showToast(`Installed ${upg.name} (${upg.effectSummary})!`);
    },
    [activeVehicle, economy, ownedVehicles, persistCareer, showToast],
  );

  const handleSellVehicle = useCallback(
    (vehicleInstanceId: string, salePriceNaira: number, dealership: AutoDealershipData) => {
      const target = ownedVehicles.find((v) => v.instanceId === vehicleInstanceId);
      if (!target) return;
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const res = sellVehicleTransaction(
        economy,
        ownedVehicles,
        vehicleInstanceId,
        salePriceNaira,
        dealership.name,
        timeLabel,
      );
      if (!res.ok) {
        showToast(res.reason || 'Could not sell vehicle.');
        return;
      }
      const soldActive = activeVehicleInstanceId === vehicleInstanceId;
      const nextActiveId = soldActive
        ? res.ownedVehicles[0]?.instanceId || null
        : activeVehicleInstanceId;
      setEconomy(res.economy);
      setOwnedVehicles(res.ownedVehicles);
      setActiveVehicleInstanceId(nextActiveId);
      if (soldActive) {
        passengersRef.current = [];
        setPassengers([]);
        setActiveRoute(null);
      }
      engineRef.current?.playChangeCoinsSfx();
      void persistCareer({
        economy: res.economy,
        ownedVehicles: res.ownedVehicles,
        activeVehicleInstanceId: nextActiveId,
        ...(soldActive ? { passengersOnBoard: [], activeRoute: null } : {}),
      });
      showToast(
        `Sold ${VEHICLE_SPECS[target.classId].name} (${target.plateNumber}) at ${dealership.name} for ₦${salePriceNaira.toLocaleString()}!`,
      );
    },
    [activeVehicleInstanceId, economy, ownedVehicles, persistCareer, showToast],
  );

  const handleSetGpsToDealership = useCallback(
    (dealership: AutoDealershipData) => {
      const targetNodeId = getShopNearestRoadNodeId(dealership.district);
      const fromNodeId = findNearestLocation(telemetry.playerX, telemetry.playerZ).nearestNode.id;
      const route = computeRoutePlan({
        fromNodeId,
        toNodeId: targetNodeId,
        vehicleClass: activeVehicle?.classId || 'keke_napep',
        weather,
        rushHourMultiplier: 1.0,
      });
      if (route) {
        setActiveRoute(route);
        void persistCareer({ activeRoute: route });
        showToast(`GPS locked to ${dealership.name}. Drive there.`);
      } else {
        showToast(`${dealership.name} is not a legal drive in this vehicle.`);
      }
      setAutoShopOpen(false);
    },
    [activeVehicle?.classId, persistCareer, showToast, telemetry.playerX, telemetry.playerZ, weather],
  );

  const handleVisitDealership = useCallback(
    (dealership: AutoDealershipData) => {
      if (bridge.mode === 'trc_production') return;
      engineRef.current?.teleportToAutoShop(dealership.id);
      setActiveDealershipId(dealership.id);
      showToast(`Arrived at ${dealership.name} showroom forecourt.`);
    },
    [bridge.mode, showToast],
  );

  const handleSetGpsToPartsShop = useCallback(
    (shop: AutoPartsShopData) => {
      const targetNodeId = getShopNearestRoadNodeId(shop.district);
      const fromNodeId = findNearestLocation(telemetry.playerX, telemetry.playerZ).nearestNode.id;
      const route = computeRoutePlan({
        fromNodeId,
        toNodeId: targetNodeId,
        vehicleClass: activeVehicle?.classId || 'keke_napep',
        weather,
        rushHourMultiplier: 1.0,
      });
      if (route) {
        setActiveRoute(route);
        void persistCareer({ activeRoute: route });
        showToast(`GPS locked to ${shop.name}. Drive there.`);
      } else {
        showToast(`${shop.name} is not a legal drive in this vehicle.`);
      }
      setPartsShopOpen(false);
    },
    [activeVehicle?.classId, persistCareer, showToast, telemetry.playerX, telemetry.playerZ, weather],
  );

  const handleVisitPartsShop = useCallback(
    (shop: AutoPartsShopData) => {
      if (bridge.mode === 'trc_production') return;
      engineRef.current?.teleportToPartsShop(shop.id);
      setActivePartsShopId(shop.id);
      showToast(`Pulled up at ${shop.name} spare parts depot.`);
    },
    [bridge.mode, showToast],
  );

  const handleClearAdCampaign = useCallback(
    (billboardId: string) => {
      const next = adCampaigns.filter((c) => c.billboardId !== billboardId);
      setAdCampaigns(next);
      void persistCareer({ adCampaigns: next });
      showToast('Ad slot cleared — live billboard now shows "PLACE YOUR ADVERTS HERE".');
    },
    [adCampaigns, persistCareer, showToast],
  );

  // Interactive Boarding & Conductor Fare Desk Handlers
  const handleBoardSpecificPassenger = useCallback(
    (worldPassengerId: string) => {
      const veh = activeVehicleRef.current;
      if (veh && VEHICLE_SPECS[veh.classId].requiresConductor && !hiredConductorRef.current) {
        showToast('Hire a conductor before this Danfo can take passengers.');
        return;
      }
      const ok = engineRef.current?.boardSpecificPassenger(worldPassengerId);
      if (ok) {
        showToast('Passenger walking to door — collect their fare once seated!');
      }
    },
    [showToast],
  );

  const handleBoardAllAtStop = useCallback(() => {
    const veh = activeVehicleRef.current;
    if (veh && VEHICLE_SPECS[veh.classId].requiresConductor && !hiredConductorRef.current) {
      showToast('Hire a conductor before this Danfo can take passengers.');
      return;
    }
    const count = engineRef.current?.beginBoardingAtCurrentStop() || 0;
    if (count > 0) {
      setBoardingDeskTab('fares');
      showToast(`${count} commuter${count === 1 ? '' : 's'} boarding — switch to Fare & Tickets to issue tickets.`);
    } else {
      showToast('No seats available or no commuters ready at this stop.');
    }
  }, [showToast]);

  const handleConductorCallout = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const added = engine.summonCommutersAtNearestStop();
    const timeLabel = formatWorldClock(worldTimeRef.current);
    const destPreview =
      telemetry.activeRoute?.destinationName ||
      telemetry.waitingCommuters[0]?.destinationName ||
      'Maryland / Yaba';
    const { conductorLine, reaction } = buildRouteCalloutReaction({
      stopName: telemetry.nearestStopName,
      destinationPreview: destPreview,
      conductor: hiredConductorRef.current,
      waitingCount: telemetry.waitingAtNearbyStop + added,
      timeLabel,
    });
    engine.sayConductor(conductorLine);
    pushCrowdReaction(reaction);
    if (added > 0) {
      showToast(`Route callout drew ${added} fresh commuter${added === 1 ? '' : 's'} to ${telemetry.nearestStopName}!`);
    }
  }, [
    pushCrowdReaction,
    showToast,
    telemetry.activeRoute?.destinationName,
    telemetry.nearestStopName,
    telemetry.waitingAtNearbyStop,
    telemetry.waitingCommuters,
  ]);

  const handleCollectFare = useCallback(
    (passengerId: string, mode: 'issue_exact' | 'ask_small_money' | 'short_change') => {
      const target = passengersRef.current.find((p) => p.id === passengerId);
      if (!target) return;
      const timeLabel = formatWorldClock(worldTimeRef.current);
      const seq = ticketSeqRef.current;
      const result = evaluateFareCollectionAction({
        passenger: target,
        mode,
        originName: NODE_MAP[target.originNodeId]?.name || telemetry.nearestStopName,
        timeLabel,
        ticketSequence: seq,
        conductor: hiredConductorRef.current,
        purseNaira: economyRef.current.currentDayCash,
      });

      pushCrowdReaction(result.reaction);

      if (result.ok && result.ticket) {
        passengersRef.current = passengersRef.current.map((p) =>
          p.id === passengerId ? result.updatedPassenger : p,
        );
        economyRef.current = {
          ...economyRef.current,
          currentDayCash: economyRef.current.currentDayCash + result.fareCollectedNaira,
        };
        ticketSeqRef.current += 1;
        setTotalTicketsIssued((n) => n + 1);
        setLastIssuedTicket(result.ticket);
        setPassengers((prev) => {
          const nextPassengers = prev.map((p) =>
            p.id === passengerId ? result.updatedPassenger : p,
          );
          setEconomy((econ) => {
            const nextEcon = recordFareCollection(
              econ,
              result.fareCollectedNaira,
              `Ticket #${result.ticket!.ticketNumber} (${target.name} → ${target.destinationName})`,
              timeLabel,
              0,
            );
            void persistCareerRef.current({
              economy: nextEcon,
              passengersOnBoard: nextPassengers,
            });
            return nextEcon;
          });
          return nextPassengers;
        });
        if (duelRef.current && duelRef.current.status === 'active') {
          setDuelState((prev) =>
            prev
              ? { ...prev, playerEarningsNaira: prev.playerEarningsNaira + result.fareCollectedNaira }
              : prev,
          );
        }

        // Layered Audio Feedback: Ticket punch/tear -> change coins -> passenger crowd reaction
        engineRef.current?.playTicketIssueSfx();
        if (result.changeGivenNaira > 0) {
          window.setTimeout(() => engineRef.current?.playChangeCoinsSfx(), 110);
        }
        window.setTimeout(
          () => engineRef.current?.playCrowdReactionSfx(result.reaction.sentiment),
          210,
        );
      } else {
        engineRef.current?.playCrowdReactionSfx(result.reaction.sentiment);
        if (result.reason) showToast(result.reason);
      }
    },
    [pushCrowdReaction, showToast, telemetry.nearestStopName],
  );

  const handleCollectAllFares = useCallback(() => {
    const unpaid = passengersRef.current.filter((p) => !p.farePaid);
    if (unpaid.length === 0) return;

    const timeLabel = formatWorldClock(worldTimeRef.current);
    let totalCollected = 0;
    let totalChangeGiven = 0;
    let totalMoodDelta = 0;
    let latestTicket: IssuedTicketRecord | null = null;
    let purseNaira = economyRef.current.currentDayCash;
    const updatedMap = new Map<string, ActivePassenger>();

    for (const pax of unpaid) {
      const seq = ticketSeqRef.current;
      const res = evaluateFareCollectionAction({
        passenger: pax,
        mode: 'issue_exact',
        originName: NODE_MAP[pax.originNodeId]?.name || telemetry.nearestStopName,
        timeLabel,
        ticketSequence: seq,
        conductor: hiredConductorRef.current,
        purseNaira,
      });
      if (res.ok && res.ticket) {
        ticketSeqRef.current += 1;
        totalCollected += res.fareCollectedNaira;
        purseNaira += res.fareCollectedNaira;
        passengersRef.current = passengersRef.current.map((p) =>
          p.id === pax.id ? res.updatedPassenger : p,
        );
        totalChangeGiven += res.changeGivenNaira;
        totalMoodDelta += res.moodDelta;
        latestTicket = res.ticket;
        updatedMap.set(pax.id, res.updatedPassenger);
      }
    }

    if (updatedMap.size === 0) {
      showToast("Today's cash cannot make change for these fares. Ask each passenger for small money.");
      return;
    }
    economyRef.current = {
      ...economyRef.current,
      currentDayCash: economyRef.current.currentDayCash + totalCollected,
    };

    setTotalTicketsIssued((n) => n + updatedMap.size);
    if (latestTicket) setLastIssuedTicket(latestTicket);
    setPassengers((prev) => {
      const nextPassengers = prev.map((p) => updatedMap.get(p.id) || p);
      setEconomy((econ) => {
        const nextEcon = recordFareCollection(
          econ,
          totalCollected,
          `Issued ${updatedMap.size} transit tickets (${telemetry.currentDistrictName})`,
          timeLabel,
          0,
        );
        void persistCareerRef.current({
          economy: nextEcon,
          passengersOnBoard: nextPassengers,
        });
        return nextEcon;
      });
      return nextPassengers;
    });
    if (duelRef.current && duelRef.current.status === 'active') {
      setDuelState((prev) =>
        prev ? { ...prev, playerEarningsNaira: prev.playerEarningsNaira + totalCollected } : prev,
      );
    }

    pushCrowdReaction({
      id: `batch_${Date.now().toString(36)}`,
      speakerName: `${updatedMap.size} Passengers`,
      text: `"Sharp conductor! All ${updatedMap.size} tickets issued — ₦${totalCollected.toLocaleString()} settled!"`,
      sentiment: 'cheer',
      moodDelta: Math.min(12, totalMoodDelta),
      timeLabel,
    });

    // Staggered ticket tear + coin + crowd cheer SFX
    engineRef.current?.playTicketIssueSfx();
    if (totalChangeGiven > 0) {
      window.setTimeout(() => engineRef.current?.playChangeCoinsSfx(), 130);
    }
    window.setTimeout(() => engineRef.current?.playCrowdReactionSfx('cheer'), 250);
  }, [pushCrowdReaction, showToast, telemetry.currentDistrictName, telemetry.nearestStopName]);

  const handleAlightSpecificPassenger = useCallback((passengerId: string) => {
    engineRef.current?.alightSpecificPassenger(passengerId);
  }, []);

  const handleAlightAtStop = useCallback(() => {
    const alighted = engineRef.current?.alightPassengersForStop(telemetry.nearestStopId) || [];
    if (alighted.length > 0) {
      showToast(`${alighted.length} passenger(s) alighted safely at ${telemetry.nearestStopName}.`);
    }
  }, [showToast, telemetry.nearestStopId, telemetry.nearestStopName]);

  const handleCycleWeather = useCallback(() => {
    if (bridge.mode === 'trc_production') return;
    const order: WeatherType[] = ['clear', 'overcast', 'light_rain', 'heavy_rain'];
    setWeather((w) => {
      const next = order[(order.indexOf(w) + 1) % order.length];
      showToast(`Lagos Weather: ${next.replace('_', ' ').toUpperCase()}`);
      return next;
    });
  }, [bridge.mode, showToast]);

  const handleAdvanceTimePreset = useCallback(() => {
    if (bridge.mode === 'trc_production') return;
    // Cycle between Morning Rush (08:30), Lagos Twilight (18:10), and Lagos Night (21:30)
    setWorldTimeMinutes((m) => {
      if (m < 17 * 60) {
        showToast('Lagos Twilight (18:10) — Golden dusk & commuter surge');
        return 18 * 60 + 10;
      }
      if (m < 20 * 60) {
        showToast('Lagos Night (21:30) — Headlights, streetlamps & lit billboards');
        return 21 * 60 + 30;
      }
      showToast('Lagos Morning Rush (08:30) — High commuter demand');
      return 8 * 60 + 30;
    });
  }, [bridge.mode, showToast]);

  const handleMixamoAssetLoaded = useCallback(
    (payload: {
      object: THREE.Object3D;
      animations: THREE.AnimationClip[];
      report: MixamoInspectionReport;
    }) => {
      const engine = engineRef.current;
      if (!engine) return 'Engine not initialized.';
      if (!payload.report.isAnimationOnly && payload.report.hasSkinnedMesh) {
        const clips: Partial<Record<AnimationActionKey, THREE.AnimationClip>> = {};
        if (payload.animations[0]) {
          clips[inferMixamoActionFromName(payload.report.fileName)] = payload.animations[0];
          if (!clips.idle) clips.idle = payload.animations[0];
        }
        engine.applyMixamoDriver(payload.object, payload.report, clips);
        showToast(`Loaded Mixamo character "${payload.report.fileName}" live as your 3D Driver!`);
        return `Attached skinned character "${payload.report.fileName}" to Player Driver rig (${payload.report.matchedCoreBones}/20 Mixamo bones).`;
      }
      if (payload.animations.length > 0) {
        const actionKey = inferMixamoActionFromName(payload.report.fileName);
        const bound = engine.bindMixamoClipToDriver(actionKey, payload.animations[0]);
        return bound
          ? `Retargeted animation "${payload.report.fileName}" → "${actionKey}" on active Mixamo driver.`
          : `Inspected animation "${payload.report.fileName}" (${actionKey}). Upload a skinned Mixamo character first to preview live.`;
      }
      return `Inspected ${payload.report.fileName} (${payload.report.boneCount} bones).`;
    },
    [showToast],
  );

  // Current nearest road node for route planning
  const nearestNodeId = useMemo(
    () => findNearestLocation(telemetry.playerX, telemetry.playerZ).nearestNode.id,
    [telemetry.playerX, telemetry.playerZ],
  );

  return (
    <div
      className={`trc-danfo-root relative w-full h-full min-h-[540px] overflow-hidden select-none bg-[#0d1117] text-neutral-100 ${className}`}
      data-phase={phase}
    >
      {/* Isolated Full-Bleed Three.js WebGL Mount Container */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {/* 1. TITLE SCREEN */}
      {phase === 'title' && (
        <TitleScreen
          player={player}
          bridgeMode={bridge.mode}
          hasSavedCareer={Boolean(savedCareer)}
          savedSummary={
            savedCareer
              ? {
                  day: savedCareer.economy.currentDay,
                  vehiclesCount: savedCareer.ownedVehicles.length,
                  bankedNaira: savedCareer.economy.bankedSavings,
                }
              : undefined
          }
          onContinueCareer={handleContinueCareer}
          onStartNewCareer={handleStartNewCareer}
          onEnterSpectator={() => {
            engineRef.current?.unlockAudio();
            setPhase('spectating');
          }}
        />
      )}

      {/* 2. DRIVER CUSTOMISATION MODAL */}
      {phase === 'character_setup' && (
        <DriverSetupModal
          initialDriver={driver}
          startingCapitalNaira={CAREER_STARTING_CAPITAL_NAIRA}
          onConfirm={handleConfirmDriver}
          onBack={() => setPhase('title')}
        />
      )}

      {/* 3. DRIVING HUD (PLAYING) */}
      {phase === 'playing' && (
        <DrivingHUD
          telemetry={telemetry}
          economy={economy}
          activeVehicle={activeVehicle}
          muted={settings.muted}
          showMinimap={settings.showMinimap}
          showSubtitles={settings.showConductorSubtitles}
          useTouchControls={settings.useTouchControls}
          boardingDeskOpen={boardingDeskOpen}
          serviceDeskOpen={serviceDeskOpen}
          autoShopOpen={autoShopOpen}
          partsShopOpen={partsShopOpen}
          unpaidFareCount={passengers.filter((p) => !p.farePaid).length}
          passengersCount={passengers.length}
          onToggleBoardingDesk={() => {
            engineRef.current?.unlockAudio();
            setHubOpen(false);
            setServiceDeskOpen(false);
            setAutoShopOpen(false);
            setPartsShopOpen(false);
            setBoardingDeskOpen((open) => !open);
          }}
          onToggleServiceDesk={() => {
            engineRef.current?.unlockAudio();
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setAutoShopOpen(false);
            setPartsShopOpen(false);
            setForcedWorkshopId(null);
            setServiceDeskOpen((open) => !open);
          }}
          onToggleAutoShop={() => {
            engineRef.current?.unlockAudio();
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setServiceDeskOpen(false);
            setPartsShopOpen(false);
            setActiveDealershipId(null);
            setAutoShopOpen((open) => !open);
          }}
          onTogglePartsShop={() => {
            engineRef.current?.unlockAudio();
            setHubOpen(false);
            setBoardingDeskOpen(false);
            setServiceDeskOpen(false);
            setAutoShopOpen(false);
            setActivePartsShopId(null);
            setPartsShopOpen((open) => !open);
          }}
          onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
          onCycleCamera={() => {
            const next = engineRef.current?.cycleCameraMode();
            if (next) showToast(`Camera: ${next.toUpperCase()}`);
          }}
          onOpenHub={handleOpenHub}
          onPause={() => setPhase('paused')}
          onInteract={() => {
            if (telemetry.nearbyInteractable) {
              handleWorldInteract(telemetry.nearbyInteractable);
            }
          }}
          onHorn={() => engineRef.current?.triggerHorn()}
          onToggleOnFoot={() => engineRef.current?.toggleOnFoot()}
          onTouchInput={(input) => engineRef.current?.setTouchInput(input)}
          onCycleWeather={handleCycleWeather}
          onAdvanceTimePreset={handleAdvanceTimePreset}
          allowWorldOverrides={bridge.mode !== 'trc_production'}
          onSetDrivingMode={(mode) => {
            engineRef.current?.setDrivingMode(mode);
            showToast(mode === 'auto' ? 'Mode: AUTO-DRIVE' : 'Mode: SELF-DRIVE');
          }}
          onSetAutoDriveActive={(active) => {
            engineRef.current?.setAutoDriveActive(active);
          }}
          onAdjustAutoDriveSpeed={(delta) => {
            engineRef.current?.adjustAutoDriveSpeed(delta);
          }}
          onOpenInteractiveMap={() => setMapModalOpen(true)}
          onReroute={() => {
            if (!activeRoute) return;
            const rerouted = rerouteFromPosition({
              fromX: telemetry.playerX,
              fromZ: telemetry.playerZ,
              destinationNodeId: activeRoute.destinationNodeId,
              preference: 'fastest',
              vehicleClass: activeVehicle?.classId || 'yellow_danfo',
              weather,
              rushHourMultiplier: 1.0,
              trafficSegments: buildSimulatedTrafficFeed({ rushHourMultiplier: 1.0, weather, seed: economy.currentDay }).segments,
              defects: evaluateRoadConditions(evaluateLagosCalendar(economy.currentDay, worldTimeMinutes)),
            });
            if (rerouted) {
              setActiveRoute(rerouted);
              showToast(`Rerouted via ${rerouted.label} (~${rerouted.estimatedMinutes}m)`);
            }
          }}
        />
      )}

      {phase === 'playing' && mapModalOpen && (
        <InteractiveLagosMapModal
          open={mapModalOpen}
          onClose={() => setMapModalOpen(false)}
          playerX={telemetry.playerX}
          playerZ={telemetry.playerZ}
          nearestNodeId={telemetry.nearestStopId || 'ojota_park'}
          vehicleClass={activeVehicle?.classId || 'yellow_danfo'}
          weather={weather}
          rushHourMultiplier={1.0}
          trafficSource={telemetry.trafficSource || 'SIMULATED'}
          trafficFetchedAtIso={telemetry.trafficFetchedAtIso || new Date().toISOString()}
          trafficSegments={buildSimulatedTrafficFeed({ rushHourMultiplier: 1.0, weather, seed: economy.currentDay }).segments}
          roadDefects={evaluateRoadConditions(evaluateLagosCalendar(economy.currentDay, worldTimeMinutes))}
          calendar={evaluateLagosCalendar(economy.currentDay, worldTimeMinutes)}
          activeRoute={activeRoute}
          onSelectRoute={(route) => {
            setActiveRoute(route);
            showToast(`Route set: ${route.label} (~${route.estimatedMinutes}m)`);
          }}
          roadChallenge={telemetry.roadChallenge || null}
          onStartChallenge={(presetId) => {
            engineRef.current?.startRoadChallenge(presetId);
            showToast('Lagos Road Challenge started!');
          }}
          onStopChallenge={() => {
            engineRef.current?.stopRoadChallenge();
          }}
          gameTimeLabel={telemetry.worldTimeLabel}
          mappedNetwork={engineRef.current?.getLaneNetworkData() ?? null}
          currentPlayerId={player.playerId}
          isAuthenticated={Boolean(player.isAuthenticatedByTRC && !player.isDevelopmentIdentity)}
          activeRaceRoom={activeRaceRoom}
          availableRaceRooms={liveRaceRooms}
          raceBusy={raceBusy}
          raceError={raceError}
          raceNetworkStatus={raceNetworkStatus}
          onCreateRaceRoom={(presetId, includeSimulatedAi) => {
            const cal = evaluateLagosCalendar(economy.currentDay, worldTimeMinutes);
            void runRaceAction(
              {
                action: 'create',
                presetId,
                driverName: driver.name,
                vehicleClass: activeVehicle?.classId || 'yellow_danfo',
                weather,
                seasonLabel: cal.seasonLabel,
                includeSimulatedAi,
              },
              { applyRoute: true, resetOdometer: true, successToast: 'Online race room created! Share the 6-char code.' },
            );
          }}
          onJoinRaceRoom={(roomCode) => {
            void runRaceAction(
              {
                action: 'join',
                roomCode,
                driverName: driver.name,
                vehicleClass: activeVehicle?.classId || 'yellow_danfo',
              },
              { applyRoute: true, resetOdometer: true, successToast: `Joined room ${roomCode}!` },
            );
          }}
          onStartRaceRoom={() => {
            if (!activeRaceRoom) return;
            void runRaceAction(
              { action: 'start', roomId: activeRaceRoom.roomId },
              { resetOdometer: true, successToast: 'Race starting! 3-second synced countdown.' },
            );
          }}
          onReconnectRaceRoom={() => {
            if (!activeRaceRoom) return;
            void runRaceAction(
              {
                action: 'reconnect',
                roomId: activeRaceRoom.roomId,
                driverName: driver.name,
                vehicleClass: activeVehicle?.classId || 'yellow_danfo',
              },
              { successToast: 'Reconnected to race room!' },
            );
          }}
          onLeaveRaceRoom={() => {
            if (!activeRaceRoom) return;
            void runRaceAction(
              { action: 'leave', roomId: activeRaceRoom.roomId },
              { successToast: 'Disconnected from race room.' },
            );
          }}
          onRefreshRaceRoom={() => {
            void refreshActiveRaceRoom();
          }}
          onDeleteRaceRoom={() => {
            if (!activeRaceRoom) return;
            void runRaceAction(
              { action: 'delete', roomId: activeRaceRoom.roomId },
              { clearOnSuccess: true, successToast: 'Race room closed and removed.' },
            );
          }}
        />
      )}

      {/* 3a. COMPACT LIVE MULTIPLAYER RACE HUD (clear of navbar, top-right buttons & minimap) */}
      {phase === 'playing' && activeRaceRoom && !mapModalOpen && !hubOpen && (
        <div
          data-testid="live-race-hud"
          className="fixed left-4 top-[235px] z-30 w-64 rounded-lg border border-emerald-500/50 p-2.5 text-[11px] text-slate-100 shadow-xl space-y-1.5"
          style={{ backgroundColor: 'rgba(9, 14, 22, 0.92)' }}
        >
          <div className="flex items-center justify-between gap-1 border-b border-slate-800 pb-1">
            <span className="font-mono font-bold text-amber-300">ROOM {activeRaceRoom.roomCode}</span>
            <div className="flex items-center gap-1">
              <span
                className={`rounded px-1 py-0.5 text-[8px] font-bold uppercase ${
                  raceNetworkStatus === 'online'
                    ? 'bg-emerald-600/25 text-emerald-300'
                    : raceNetworkStatus === 'offline'
                      ? 'bg-red-600/30 text-red-300'
                      : 'bg-amber-600/30 text-amber-300'
                }`}
              >
                {raceNetworkStatus}
              </span>
              <span className="rounded bg-emerald-600/25 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-200">
                {activeRaceRoom.status}
              </span>
            </div>
          </div>
          {activeRaceRoom.participants.slice(0, 4).map((p) => (
            <div key={p.playerId} className="flex items-center justify-between text-[10px]">
              <span className="truncate">
                <b className="text-amber-300">#{p.rank ?? '-'}</b> {p.driverName}{' '}
                <span className={p.isSimulatedAi ? 'text-amber-400' : 'text-emerald-400'}>
                  {p.isSimulatedAi ? '[AI]' : '[LIVE]'}
                </span>
                {!p.connected && <span className="text-red-400 ml-1">[OFF]</span>}
              </span>
              <span className="font-mono shrink-0 ml-1">{p.distanceRemainingM}m</span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setMapModalOpen(true)}
            className="w-full rounded border border-slate-700 bg-slate-800/80 py-1 text-[10px] font-bold uppercase text-sky-200 hover:bg-slate-700 cursor-pointer"
          >
            Open Race Controls
          </button>
        </div>
      )}

      {/* 3b. INTERACTIVE PASSENGER BOARDING & CONDUCTOR FARE COLLECTION HUD OVERLAY */}
      {phase === 'playing' &&
        boardingDeskOpen &&
        !hubOpen &&
        !activeEncounter &&
        !serviceDeskOpen &&
        !autoShopOpen &&
        !partsShopOpen && (
          <BoardingFareOverlay
            activeTab={boardingDeskTab}
            onTabChange={setBoardingDeskTab}
            onClose={() => setBoardingDeskOpen(false)}
            activeVehicle={activeVehicle}
            hiredConductor={hiredConductor}
            nearestStopId={telemetry.nearestStopId}
            nearestStopName={telemetry.nearestStopName}
            distanceToNearestStopM={telemetry.distanceToNearestStopM}
            speedKmh={telemetry.speedKmh}
            waitingCommuters={telemetry.waitingCommuters}
            walkingToDoorCount={telemetry.walkingToDoorCount}
            passengers={passengers}
            cabinMoodScore={cabinMoodScore}
            lastIssuedTicket={lastIssuedTicket}
            totalTicketsIssued={totalTicketsIssued}
            crowdReactions={crowdReactions}
            onBoardPassenger={handleBoardSpecificPassenger}
            onBoardAll={handleBoardAllAtStop}
            onConductorCallout={handleConductorCallout}
            onCollectFare={handleCollectFare}
            onCollectAllFares={handleCollectAllFares}
            onAlightPassenger={handleAlightSpecificPassenger}
            onAlightAtStop={handleAlightAtStop}
          />
        )}

      {/* 3c. ROADSIDE MECHANIC REPAIR SHOP & SERVICING STATION MODAL ([M] or Bay [E]) */}
      {phase === 'playing' && serviceDeskOpen && !hubOpen && !activeEncounter && (
        <RoadsideMechanicModal
          activeVehicle={activeVehicle}
          economy={economy}
          sparePartsInventory={sparePartsInventory}
          playerX={telemetry.playerX}
          playerZ={telemetry.playerZ}
          rpmRatio={telemetry.rpmRatio}
          speedKmh={telemetry.speedKmh}
          forcedWorkshopId={forcedWorkshopId}
          onClose={() => {
            setServiceDeskOpen(false);
            setForcedWorkshopId(null);
          }}
          onCompleteWorkshopService={handleCompleteWorkshopService}
          onRoadsidePatch={handleRoadsidePatch}
          onRoadsideFuelDelivery={handleRoadsideFuelDelivery}
          onTowToBay={handleTowToBay}
          onSetGpsToWorkshop={handleSetGpsToWorkshop}
          onUseBootPart={handleUseBootPart}
          onOpenPartsShop={() => {
            setServiceDeskOpen(false);
            setActivePartsShopId(null);
            setPartsShopOpen(true);
          }}
          onPlayWrenchSfx={() => engineRef.current?.playMechanicWrenchSfx()}
        />
      )}

      {/* 3d. AUTOMOBILE DEALERSHIP SHOP MODAL ([G] or Showroom [E]) */}
      {phase === 'playing' && autoShopOpen && !hubOpen && !activeEncounter && (
        <AutoShopModal
          dealershipId={activeDealershipId}
          economy={economy}
          ownedVehicles={ownedVehicles}
          activeVehicle={activeVehicle}
          playerX={telemetry.playerX}
          playerZ={telemetry.playerZ}
          onClose={() => {
            setAutoShopOpen(false);
            setActiveDealershipId(null);
          }}
          onBuyVehicle={handlePurchaseVehicle}
          onSellVehicle={handleSellVehicle}
          onSelectActiveVehicle={handleSelectVehicle}
          onSetGpsToDealership={handleSetGpsToDealership}
          onVisitDealership={handleVisitDealership}
          allowInstantVisit={bridge.mode !== 'trc_production'}
        />
      )}

      {/* 3e. AUTOMOBILE SPARE PARTS & UPGRADES SHOP MODAL ([U] or Depot [E]) */}
      {phase === 'playing' && partsShopOpen && !hubOpen && !activeEncounter && (
        <AutoPartsShopModal
          shopId={activePartsShopId}
          economy={economy}
          activeVehicle={activeVehicle}
          sparePartsInventory={sparePartsInventory}
          playerX={telemetry.playerX}
          playerZ={telemetry.playerZ}
          onClose={() => {
            setPartsShopOpen(false);
            setActivePartsShopId(null);
          }}
          onBuySparePart={handleBuySparePart}
          onUseBootPart={handleUseBootPart}
          onBuyAndInstallUpgrade={handleBuyAndInstallUpgrade}
          onSetGpsToShop={handleSetGpsToPartsShop}
          onVisitShop={handleVisitPartsShop}
          allowInstantVisit={bridge.mode !== 'trc_production'}
        />
      )}

      {/* 4. SPECTATOR OVERLAY BAR */}
      {phase === 'spectating' && (
        <div className="absolute top-4 inset-x-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div
            className="px-4 py-2.5 rounded border border-white/15 pointer-events-auto flex flex-wrap items-center gap-3 text-xs"
            style={{ backgroundColor: 'rgba(14, 16, 20, 0.92)' }}
          >
            <span className="font-display text-base font-extrabold uppercase text-[#f4b806]">
              {activeSpectatorSession
                ? `Spectating: ${liveSpectatorTelemetry?.driverName || activeSpectatorSession.driverName}`
                : 'Spectating Lagos Traffic'}
            </span>
            <span className="text-neutral-300 font-mono-num">
              {activeSpectatorSession && liveSpectatorTelemetry
                ? `${liveSpectatorTelemetry.speedKmh} km/h · ${liveSpectatorTelemetry.district} · ${liveSpectatorTelemetry.passengers} pax`
                : `${telemetry.currentDistrictName} · ${telemetry.worldTimeLabel}`}
            </span>
            {activeSpectatorSession && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  realtimeStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : realtimeStatus === 'reconnecting'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-neutral-700 text-neutral-300'
                }`}
              >
                {realtimeStatus}
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                setSpectatorSessionIndex((i) =>
                  spectatorSessions.length > 0 ? (i + 1) % spectatorSessions.length : (i + 1) % 3,
                )
              }
              className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 font-semibold cursor-pointer"
            >
              Switch Driver Camera
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (activeSpectatorSession) {
                void bridge.spectator.leaveSession(activeSpectatorSession.sessionId);
                setActiveSpectatorSession(null);
              }
              engineRef.current?.setRemoteSpectatorTarget(null);
              setPhase(ownedVehicles.length > 0 ? 'playing' : 'title');
            }}
            className="pointer-events-auto px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs cursor-pointer"
          >
            Exit Spectator Mode
          </button>
        </div>
      )}

      {/* 5. CONTEXTUAL ENCOUNTER MODAL (Agbero, Group Offer, Robbery, LASTMA, Fuel) */}
      {phase === 'playing' && activeEncounter && (
        <EncounterModal
          encounter={activeEncounter}
          economy={economy}
          activeVehicle={activeVehicle}
          hiredConductor={hiredConductor}
          fuelStation={
            activeEncounter.kind === 'fuel_station'
              ? FUEL_STATIONS.find((s) => s.id === activeEncounter.stationId)
              : undefined
          }
          fuelScarcityActive={fuelScarcityActive}
          passengersCount={passengers.length}
          onClose={() => setActiveEncounter(null)}
          onAgberoPay={(amount) => {
            const timeLabel = formatWorldClock(worldTimeRef.current);
            const res = recordOperatingExpense(
              economy,
              amount,
              'agbero',
              `Agbero park ticket at ${activeEncounter.kind === 'agbero' ? activeEncounter.locationName : 'Lagos Park'}`,
              timeLabel,
            );
            if (!res.ok) {
              showToast(res.reason || 'Insufficient funds for the park levy.');
              return;
            }
            setEconomy(res.economy);
            setActiveEncounter(null);
            void persistCareer({ economy: res.economy });
            showToast(`Paid ₦${amount.toLocaleString()} loading ticket. Park cleared.`);
          }}
          onAgberoNegotiate={() => {
            if (activeEncounter.kind !== 'agbero') return;
            setActiveEncounter({
              ...activeEncounter,
              negotiated: true,
              message: `${hiredConductor ? hiredConductor.nickname : 'You'} bargained the levy down to ₦${activeEncounter.negotiatedNaira.toLocaleString()}.`,
            });
          }}
          onAgberoRefuse={() => {
            setActiveEncounter(null);
            if (activeVehicle) {
              const damaged = ownedVehicles.map((v) =>
                v.instanceId === activeVehicle.instanceId
                  ? { ...v, condition: Math.max(20, v.condition - 6) }
                  : v,
              );
              setOwnedVehicles(damaged);
              void persistCareer({ ownedVehicles: damaged });
            }
            showToast('Pulled off without paying! Agberos banged the vehicle body (-6% condition).');
          }}
          onGroupAccept={(selectedCount) => {
            if (activeEncounter.kind !== 'group_offer' || !activeVehicle) return;
            const offer = activeEncounter.offer;
            if (telemetry.speedKmh > 16) {
              showToast('Stop the vehicle. Passengers walk to the door only while you are stopped.');
              return;
            }
            const destNode = NODE_MAP[offer.destinationNodeId];
            const currentOccupancy =
              passengersRef.current.length + (engineRef.current?.countWalkingToDoor() ?? 0);
            const freeSeats = Math.max(0, VEHICLE_SPECS[activeVehicle.classId].capacity - currentOccupancy);
            const acceptCount = Math.max(1, Math.min(offer.groupSize, selectedCount ?? offer.groupSize));
            const isFullCharter = acceptCount === offer.groupSize;
            if (isFullCharter) {
              const check = evaluateGroupPickupEligibility({
                groupSize: offer.groupSize,
                vehicleClass: activeVehicle.classId,
                currentOccupancy,
                destinationIsIslandRestricted: Boolean(destNode?.isIslandRestricted),
                conductorHired: Boolean(hiredConductorRef.current),
              });
              if (!check.eligible) {
                showToast(check.reason || 'Group cannot board.');
                setActiveEncounter(null);
                return;
              }
            } else if (acceptCount > freeSeats) {
              showToast(`Only ${freeSeats} seat(s) free.`);
              return;
            } else if (destNode?.isIslandRestricted && VEHICLE_SPECS[activeVehicle.classId].prohibitedOnIslandRestricted) {
              showToast(`${VEHICLE_SPECS[activeVehicle.classId].name} is restricted on Lagos Island routes.`);
              return;
            }
            const engine = engineRef.current;
            if (!engine) return;
            const perHead = isFullCharter
              ? Math.round(offer.offeredTotalFareNaira / offer.groupSize)
              : Math.round(offer.standardFareNaira / offer.groupSize);
            const members = Array.from({ length: acceptCount }, (_, i) => {
              const gender = i % 2 === 0 ? ('male' as const) : ('female' as const);
              const id = `grp_${offer.id}_p${i}`;
              return {
                id,
                name: getLagosCommuterName(id, gender),
                gender,
                destinationNodeId: offer.destinationNodeId,
                destinationName: offer.destinationName,
                fareNaira: perHead,
                skinTone: SKIN_TONES[i % SKIN_TONES.length].hex,
                shirtColor: SHIRT_COLORS[i % SHIRT_COLORS.length].hex,
                trouserColor: '#1f2937',
              };
            });
            const spawned = engine.beginCharterBoarding(offer.id, members);
            if (spawned !== acceptCount) {
              showToast('The passengers could not gather at this stop.');
              return;
            }
            charterPendingRef.current = {
              groupId: offer.id,
              willAttemptRobbery: isFullCharter ? offer.willAttemptRobbery : false,
              destinationName: offer.destinationName,
              destinationNodeId: offer.destinationNodeId,
            };
            const route = computeRoutePlan({
              fromNodeId: offer.originNodeId,
              toNodeId: offer.destinationNodeId,
              vehicleClass: activeVehicle.classId,
              weather,
              rushHourMultiplier: 1.0,
            });
            setActiveRoute(route);
            if (route) engine.sayConductor(route.conductorNote);
            setActiveEncounter(null);
            showToast(
              `${offer.groupSize} charter passengers are walking to the door. Stay stopped until they all board.`,
            );
          }}
          onGroupDecline={() => {
            setActiveEncounter(null);
            showToast('Declined the passenger group offer.');
          }}
          onRobberyResolve={(choice) => {
            const timeLabel = formatWorldClock(worldTimeRef.current);
            let nextEcon = economy;
            let toast = 'Reached Police Patrol Post safely! Threat fled — zero cash lost.';
            if (choice === 'cooperate') {
              const loss = applyRobberyLoss(
                economy,
                0.85,
                timeLabel,
                'Roadside robbery — cooperated to protect vehicle',
              );
              nextEcon = loss.economy;
              toast = `Lost ₦${loss.stolenNaira.toLocaleString()} from today’s cash. Banked savings (₦${nextEcon.bankedSavings.toLocaleString()}) remained 100% protected!`;
            } else if (choice === 'distract') {
              const success = Math.random() < (hiredConductor ? 0.65 : 0.4);
              const loss = applyRobberyLoss(
                economy,
                success ? 0.25 : 0.95,
                timeLabel,
                success
                  ? 'Roadside robbery — partial escape via distraction'
                  : 'Roadside robbery — distraction failed',
              );
              nextEcon = loss.economy;
              toast = success
                ? `Distraction worked! Only ₦${loss.stolenNaira.toLocaleString()} taken; Banked savings untouched.`
                : `Distraction failed! Lost ₦${loss.stolenNaira.toLocaleString()} today’s cash; Banked savings protected.`;
            } else if (Math.random() >= 0.55) {
              const loss = applyRobberyLoss(
                economy,
                0.65,
                timeLabel,
                'Roadside robbery — swerved toward checkpoint',
              );
              nextEcon = loss.economy;
              toast = `Lost ₦${loss.stolenNaira.toLocaleString()} today’s cash before reaching patrol post. Banked savings protected.`;
            }
            setEconomy(nextEcon);
            setPassengers((prev) => {
              const nextPassengers = prev.filter((p) => !p.id.startsWith('grp_'));
              void persistCareer({
                economy: nextEcon,
                passengersOnBoard: nextPassengers,
              });
              return nextPassengers;
            });
            showToast(toast);
            setActiveEncounter(null);
          }}
          onEnforcementPay={(fineNaira) => {
            const timeLabel = formatWorldClock(worldTimeRef.current);
            const res = recordOperatingExpense(
              economy,
              fineNaira,
              'fine',
              'LASTMA Island Restricted Corridor Fine',
              timeLabel,
              true,
            );
            if (!res.ok) {
              showToast(res.reason || 'Insufficient funds for the LASTMA fine.');
              return;
            }
            setEconomy(res.economy);
            setActiveEncounter(null);
            void persistCareer({ economy: res.economy });
            engineRef.current?.teleportToNode('oyingbo_hub');
            showToast(
              `Paid ₦${fineNaira.toLocaleString()} LASTMA fine and returned to Oyingbo Mainland corridor.`,
            );
          }}
          onRefuel={(liters, isBlackMarket, useConductorErrand) => {
            if (activeEncounter.kind !== 'fuel_station' || !activeVehicle) return;
            const st = FUEL_STATIONS.find((s) => s.id === activeEncounter.stationId);
            if (!st) return;
            const pumpDry = fuelScarcityActive && st.priceRank <= 2;
            const buyingBlackMarket = isBlackMarket || (useConductorErrand && pumpDry);
            if (
              !fuelPumpSaleAllowed({
                priceRank: st.priceRank,
                scarcityActive: fuelScarcityActive,
                blackMarket: buyingBlackMarket,
              })
            ) {
              showToast(`${st.brand} pumps are dry today. Black-market fuel is the only supply here.`);
              return;
            }
            const maxTank = getEffectiveFuelTankLiters(
              activeVehicle.classId,
              activeVehicle.installedUpgrades,
            );
            const litersBought = fuelLitersThatFit(liters, activeVehicle.fuelLiters, maxTank);
            if (litersBought <= 0) {
              showToast('The tank is already full.');
              return;
            }
            const unitPrice = getEffectiveFuelPricePerLiter(st, fuelScarcityActive, buyingBlackMarket);
            const totalCost = litersBought * unitPrice + (useConductorErrand ? 1_200 : 0);
            const timeLabel = formatWorldClock(worldTimeRef.current);
            const res = recordOperatingExpense(
              economy,
              totalCost,
              'fuel',
              `${buyingBlackMarket ? 'Black-market' : st.brand} fuel (${litersBought}L)`,
              timeLabel,
              true,
            );
            if (!res.ok) {
              showToast(res.reason || 'Insufficient funds for fuel.');
              return;
            }
            const fueledVehicles = ownedVehicles.map((v) =>
              v.instanceId === activeVehicle.instanceId
                ? { ...v, fuelLiters: Math.min(maxTank, v.fuelLiters + litersBought) }
                : v,
            );
            setEconomy(res.economy);
            setOwnedVehicles(fueledVehicles);
            void persistCareer({ economy: res.economy, ownedVehicles: fueledVehicles });
            engineRef.current?.playFuelPumpGlugSfx();
            setActiveEncounter(null);
            showToast(`Refueled +${litersBought}L for ₦${totalCost.toLocaleString()}.`);
          }}
        />
      )}

      {/* 6. OPERATIONS HUB DRAWER (Tab) */}
      {hubOpen && phase === 'playing' && (
        <OperationsHub
          initialTab={hubTab}
          bridge={bridge}
          player={player}
          economy={economy}
          ownedVehicles={ownedVehicles}
          activeVehicle={activeVehicle}
          hiredConductor={hiredConductor}
          activeRoute={activeRoute}
          currentNodeId={nearestNodeId}
          weather={weather}
          fuelScarcityActive={fuelScarcityActive}
          cargoContracts={cargoContracts}
          adCampaigns={adCampaigns}
          duelState={duelState}
          settings={settings}
          onClose={() => setHubOpen(false)}
          onPurchaseVehicle={handlePurchaseVehicle}
          onSelectVehicle={handleSelectVehicle}
          onHireConductor={(cid) => {
            setHiredConductorId(cid);
            void persistCareer({ hiredConductorId: cid });
          }}
          onSelectRoute={(r) => {
            setActiveRoute(r);
            void persistCareer({ activeRoute: r });
            if (r) engineRef.current?.sayConductor(r.conductorNote);
          }}
          onTeleportToNode={(nodeId) => {
            engineRef.current?.teleportToNode(nodeId);
            showToast(`Jumped to ${NODE_MAP[nodeId]?.name || nodeId}.`);
          }}
          onBankCash={() => {
            const timeLabel = formatWorldClock(worldTimeRef.current);
            const { economy: nextEcon, depositedNaira } = bankCurrentDayCash(economy, timeLabel);
            setEconomy(nextEcon);
            void persistCareer({ economy: nextEcon });
            if (depositedNaira > 0) {
              showToast(`Banked ₦${depositedNaira.toLocaleString()} into robbery-protected savings.`);
            }
          }}
          onWithdrawFloat={(amount) => {
            const timeLabel = formatWorldClock(worldTimeRef.current);
            const { economy: nextEcon, withdrawnNaira } = withdrawChangeFloat(economy, amount, timeLabel);
            if (withdrawnNaira <= 0) {
              showToast('The bank has no savings to draw.');
              return;
            }
            setEconomy(nextEcon);
            void persistCareer({ economy: nextEcon });
            showToast(
              `Drew ₦${withdrawnNaira.toLocaleString()} into today’s cash. A robbery can take this until you bank it again.`,
            );
          }}
          onEndShiftNextDay={() => {
            const rolled = advanceCareerDay(
              economy,
              hiredConductor?.dailyWageNaira || 0,
              formatWorldClock(worldTimeRef.current),
            );
            const nextEcon = rolled.economy;
            const scarce = fuelScarcityForCareerDay(nextEcon.currentDay);
            setEconomy(nextEcon);
            if (!rolled.wagePaid) setHiredConductorId(null);
            setWorldTimeMinutes(7 * 60 + 30);
            setFuelScarcityActive(scarce);
            setWeather('clear');
            void persistCareer({
              economy: nextEcon,
              worldTimeMinutes: 7 * 60 + 30,
              fuelScarcityActive: scarce,
              weather: 'clear',
              ...(rolled.wagePaid ? {} : { hiredConductorId: null }),
            });
            void submitSeasonStanding(nextEcon);
            showToast(
              !rolled.wagePaid
                ? `Day ${nextEcon.currentDay}. The conductor left — ₦${rolled.wageShortfall.toLocaleString()} wage was not in the bank.`
                : scarce
                  ? `Day ${nextEcon.currentDay} starts with fuel scarcity. The cheaper pumps are dry.`
                  : `Started Career Day ${nextEcon.currentDay} — fresh morning rush in Lagos!`,
            );
          }}
          onAcceptCargo={(contractId, negotiatedPrice) => {
            const target = cargoContracts.find((c) => c.id === contractId);
            if (!target) return false;
            if (!activeVehicle) {
              showToast('Buy a vehicle before accepting a cargo contract.');
              return false;
            }
            if (!vehicleCanHaulCargo(activeVehicle.classId, target.minVehicleClass)) {
              showToast(
                `${VEHICLE_SPECS[activeVehicle.classId].name} cannot haul this load. You need a ${VEHICLE_SPECS[target.minVehicleClass].name}.`,
              );
              return false;
            }
            const toPickup = computeRoutePlan({
              fromNodeId: nearestNodeId,
              toNodeId: target.originNodeId,
              vehicleClass: activeVehicle.classId,
              weather,
              rushHourMultiplier: 1,
            });
            const toDelivery = computeRoutePlan({
              fromNodeId: target.originNodeId,
              toNodeId: target.destinationNodeId,
              vehicleClass: activeVehicle.classId,
              weather,
              rushHourMultiplier: 1,
            });
            if (!toPickup || !toDelivery) {
              showToast(
                `${VEHICLE_SPECS[activeVehicle.classId].name} has no legal road for this run to ${target.destinationName}.`,
              );
              return false;
            }
            const nextContracts = cargoContracts.map((c) =>
              c.id === contractId
                ? {
                    ...c,
                    status: 'accepted' as const,
                    negotiatedPriceNaira: negotiatedPrice,
                    acceptedAtSimSec: performance.now() / 1000,
                  }
                : c,
            );
            setCargoContracts(nextContracts);
            setActiveRoute(toPickup);
            void persistCareer({ cargoContracts: nextContracts, activeRoute: toPickup });
            engineRef.current?.sayConductor(toPickup.conductorNote);
            return true;
          }}
          onBookAdCampaign={async (input) => {
            const res = await bridge.advertising.submitCampaignBooking(input);
            if (res.data) {
              const nextAds = [
                res.data,
                ...adCampaigns.filter((c) => c.billboardId !== res.data!.billboardId),
              ];
              setAdCampaigns(nextAds);
              void persistCareer({ adCampaigns: nextAds });
              showToast(`Live ad published on billboard (${res.data.mediaType.toUpperCase()})!`);
            }
          }}
          onClearAdCampaign={handleClearAdCampaign}
          onStartLocalDuel={() => {
            const rivalNames = ['Emeka Express', 'Seyi Yellow', 'Kazeem 3MB', 'Mama Bola Transit'];
            const opponentName = rivalNames[Math.floor(Math.random() * rivalNames.length)];
            setDuelState({
              id: `duel_${Date.now().toString(36)}`,
              opponentName,
              opponentVehicle: activeVehicle?.classId || 'yellow_danfo',
              routeOriginId: nearestNodeId,
              routeDestId: 'yaba_sabo',
              routeLabel: 'Lagos Mainland Commercial Sprint',
              targetEarningsNaira: 12_000,
              durationSec: 90,
              elapsedSec: 0,
              playerEarningsNaira: 0,
              opponentEarningsNaira: 0,
              status: 'active',
              isLocalSimulation: true,
            });
            showToast(`Danfo Duel started against ${opponentName}! Earn max fares in 90 seconds!`);
          }}
          onJoinSpectator={(idx) => {
            setSpectatorSessionIndex(idx);
            setPhase('spectating');
          }}
          onOpenEventsPanel={() => {
            const eventKinds = [
              'police_checkpoint',
              'traffic_incident',
              'roadside_seller',
              'flood_closure',
              'fuel_shortage',
              'unusual_passenger',
              'breakdown',
            ] as const;
            const picked = eventKinds[Math.floor(Math.random() * eventKinds.length)];
            const nowSec = Math.floor(Date.now() / 1000);
            const ev = buildLagosRoadsideEvent(picked, telemetry.currentDistrictName || 'Oshodi', nowSec);
            setDecisionQueue((prev) => enqueueDecision(prev, ev, nowSec, 0));
            showToast(`Roadside event queued: ${ev.title}`);
          }}
          onOpenSpectatorPanel={() => {
            setSpectatorPanelOpen(true);
            void (async () => {
              try {
                const [sRes, rRes] = await Promise.all([
                  fetch('/api/danfo/sessions'),
                  fetch('/api/danfo/races'),
                ]);
                if (sRes.ok) {
                  const sj = (await sRes.json()) as { sessions?: SpectatorSessionCard[] };
                  setLiveSpectatorCards(sj.sessions ?? []);
                }
                if (rRes.ok) {
                  const rj = (await rRes.json()) as { rooms?: MultiplayerRaceRoom[] };
                  setLiveRaceRooms(rj.rooms ?? []);
                }
              } catch {
                // Non-fatal offline
              }
            })();
          }}
          onUpdateSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onSetWeather={(w) => {
            if (bridge.mode === 'trc_production') return;
            setWeather(w);
          }}
          onToggleScarcity={() => {
            if (bridge.mode === 'trc_production') return;
            setFuelScarcityActive((v) => !v);
          }}
          onSaveNow={() => {
            void persistCareer();
          }}
          onResetCareer={() => {
            void clearCareerLocal(player.playerId);
            setSavedCareer(null);
            handleStartNewCareer();
          }}
          onMixamoAssetLoaded={handleMixamoAssetLoaded}
        />
      )}

      {/* 6b. UNIFIED SINGLE-MODAL CONTEXTUAL DECISION QUEUE */}
      {phase === 'playing' && !activeEncounter && decisionQueue.active && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(8, 10, 14, 0.78)' }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-amber-500/45 p-5 text-slate-100 shadow-2xl space-y-4"
            style={{ backgroundColor: '#12161f' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Roadside Event · Priority {decisionQueue.active.priority}
                {decisionQueue.pending.length > 0 ? ` (+${decisionQueue.pending.length} queued)` : ''}
              </span>
            </div>
            <h3 className="font-display text-xl font-extrabold text-white">
              {decisionQueue.active.title}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">{decisionQueue.active.message}</p>
            <div className="flex flex-col gap-2">
              {decisionQueue.active.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const ev = decisionQueue.active!;
                    if (opt.id === 'buy_refreshments') {
                      const res = recordOperatingExpense(
                        economy,
                        500,
                        'parts',
                        'Chilled water & snacks for passengers',
                        formatWorldClock(worldTimeRef.current),
                        true,
                      );
                      if (res.ok) {
                        setEconomy(res.economy);
                        showToast('Bought refreshments (₦500) — cabin mood boosted!');
                      } else {
                        showToast(res.reason || 'Not enough funds.');
                      }
                    } else if (opt.id === 'reroute_safe' || opt.id === 'reroute_around') {
                      setMapModalOpen(true);
                      showToast(`Choose detour around ${ev.title}.`);
                    } else if (opt.id === 'call_mechanic') {
                      setForcedWorkshopId(null);
                      setServiceDeskOpen(true);
                    } else {
                      showToast(`${ev.title}: ${opt.label}`);
                    }
                    setDecisionQueue((prev) => resolveActiveDecision(prev, Math.floor(Date.now() / 1000)));
                  }}
                  className={`w-full py-2.5 px-3 rounded text-xs font-bold cursor-pointer ${
                    opt.tone === 'primary'
                      ? 'bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950'
                      : opt.tone === 'danger'
                        ? 'bg-red-900/80 hover:bg-red-800 text-red-100 border border-red-500/30'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-100 border border-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6c. READ-ONLY LIVE SPECTATOR & ROAD CHALLENGES PANEL */}
      {spectatorPanelOpen && (
        <SpectatorPanel
          activeSession={liveSpectatorCards.find((s) => s.sessionId === watchedSessionId) ?? null}
          watchedRaceParticipant={watchedRaceParticipant}
          availableSessions={liveSpectatorCards}
          activeRaces={liveRaceRooms}
          lastPollIso={spectatorLastPollIso}
          connectionState={spectatorConnState}
          onReconnect={() => {
            setSpectatorConnState('reconnecting');
            setSpectatorReconnectTick((n) => n + 1);
          }}
          onWatchSession={(sid) => {
            setWatchedRaceParticipant(null);
            setWatchedSessionId(sid);
            const card = liveSpectatorCards.find((s) => s.sessionId === sid);
            if (card && Number.isFinite(card.posX) && Number.isFinite(card.posZ)) {
              engineRef.current?.setRemoteSpectatorTarget({
                sessionId: card.sessionId,
                driverName: card.driverName,
                vehicleClass: (card.vehicleClass as VehicleClassId) || 'yellow_danfo',
                x: Number(card.posX),
                y: Number(card.posY ?? 0),
                z: Number(card.posZ),
                heading: Number(card.heading ?? 0),
                speedKmh: card.speedKmh,
              });
              setPhase('spectating');
              showToast(`Spectating ${card.driverName} (read-only camera).`);
            } else {
              showToast('Viewing live driver telemetry (read-only).');
            }
          }}
          onWatchRaceParticipant={(room, participant) => {
            setWatchedSessionId(null);
            setWatchedRaceParticipant({
              roomId: room.roomId,
              roomCode: room.roomCode,
              roomStatus: room.status,
              participant,
            });
            if (Number.isFinite(participant.posX) && Number.isFinite(participant.posZ)) {
              engineRef.current?.setRemoteSpectatorTarget({
                sessionId: `race_${room.roomId}_${participant.playerId}`,
                driverName: participant.driverName,
                vehicleClass: participant.vehicleClass,
                x: Number(participant.posX),
                y: Number(participant.posY ?? 0),
                z: Number(participant.posZ),
                heading: Number(participant.heading ?? 0),
                speedKmh: participant.speedKmh,
              });
              setPhase('spectating');
              showToast(`Locked onto ${participant.driverName} (read-only spectator camera).`);
            } else {
              showToast(`Watching ${participant.driverName} telemetry (awaiting 3D coords).`);
            }
          }}
          onExitSpectator={() => {
            setSpectatorPanelOpen(false);
            setWatchedSessionId(null);
            setWatchedRaceParticipant(null);
            engineRef.current?.setRemoteSpectatorTarget(null);
            if (phase === 'spectating') setPhase('playing');
          }}
        />
      )}

      {/* 7. PAUSE OVERLAY */}
      {phase === 'paused' && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(8, 10, 14, 0.84)' }}
        >
          <div
            className="w-full max-w-sm rounded border border-white/15 p-6 text-center space-y-4"
            style={{ backgroundColor: '#13161c' }}
          >
            <h2 className="font-display text-3xl font-extrabold uppercase text-[#f4b806] tracking-wide">
              Paused
            </h2>
            <p className="text-xs text-neutral-400">
              {driver.name} · Day {economy.currentDay} · Banked ₦{economy.bankedSavings.toLocaleString()}
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPhase('playing')}
                className="w-full py-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-sm cursor-pointer"
              >
                Resume Driving
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase('playing');
                  setHubTab('garage');
                  setHubOpen(true);
                }}
                className="w-full py-2.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 font-semibold text-sm cursor-pointer"
              >
                Operations & Garage
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase('playing');
                  setSpectatorPanelOpen(true);
                  void (async () => {
                    try {
                      const [sRes, rRes] = await Promise.all([
                        fetch('/api/danfo/sessions'),
                        fetch('/api/danfo/races'),
                      ]);
                      if (sRes.ok) {
                        const sj = (await sRes.json()) as { sessions?: SpectatorSessionCard[] };
                        setLiveSpectatorCards(sj.sessions ?? []);
                      }
                      if (rRes.ok) {
                        const rj = (await rRes.json()) as { rooms?: MultiplayerRaceRoom[] };
                        setLiveRaceRooms(rj.rooms ?? []);
                      }
                    } catch {
                      // Non-fatal
                    }
                  })();
                }}
                className="w-full py-2.5 rounded bg-sky-900/80 hover:bg-sky-800 text-sky-100 font-semibold text-sm border border-sky-500/30 cursor-pointer"
              >
                Watch Live &amp; Races
              </button>
              <button
                type="button"
                onClick={() => {
                  void persistCareer(undefined, true);
                }}
                className="w-full py-2.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 font-semibold text-sm cursor-pointer"
              >
                Save Career
              </button>
              <button
                type="button"
                onClick={() => {
                  setHubOpen(false);
                  setActiveEncounter(null);
                  setPhase('title');
                }}
                className="w-full py-2.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-neutral-300 text-sm cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. NON-BLOCKING TOAST NOTIFICATION */}
      {toast && (
        <div
          className="absolute bottom-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-2 rounded border border-[#f4b806]/50 text-xs font-semibold text-amber-100 shadow-lg max-w-lg text-center"
          style={{ backgroundColor: 'rgba(14, 16, 20, 0.95)' }}
        >
          {toast}
        </div>
      )}
    </div>
  );
};
