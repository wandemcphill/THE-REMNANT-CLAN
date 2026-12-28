/**
 * TRC Danfo — Complete Operations Hub Drawer (`Tab`)
 * Consolidates Garage/Dealership, GPS Route Navigation, Financial Ledger & Banking,
 * Cargo Contracts, TRC Outdoor Advertising Manager (Live 3D Billboards),
 * Competition (Rankings, Danfo Duel, Spectator, Gifting via TRCPlatformBridge),
 * Mixamo Asset Inspector/Loader, and Game Settings.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type {
  AdCampaign,
  CargoContract,
  ConductorProfile,
  DanfoDuelSession,
  EconomyState,
  GameSettings,
  GraphicsQuality,
  OwnedVehicle,
  RoutePlan,
  VehicleClassId,
  WeatherType,
} from '../types';
import type {
  TRCCompetitionRecord,
  TRCGiftItem,
  TRCGiftRecipient,
  TRCGiftRecord,
  TRCPlatformBridge,
  TRCPlayerIdentity,
  TRCProfitRankingEntry,
  TRCSpectatorSession,
  TRCWalletSummary,
} from '../bridge/TRCPlatformBridge';
import {
  BILLBOARD_SLOTS,
  CONDUCTOR_ROSTER,
  FUEL_STATIONS,
  VEHICLE_SPECS,
  vehicleCanHaulCargo,
} from '../game/config/gameData';
import {
  BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
  INITIAL_MIXAMO_ANIMATION_MANIFEST,
  INITIAL_MIXAMO_CHARACTER_MANIFEST,
  UNSUPPORTED_LEGACY_FBX_FILES,
} from '../game/characters/mixamoManifest';
import { getAssetHealthForGame } from '@/lib/assets/runtimeAssetHealth';
import {
  loadMixamoAssetFromUrl,
  type MixamoInspectionReport,
} from '../game/characters/mixamoPipeline';
import { computeRoutePlan, LAGOS_ROAD_NODES } from '../game/roads/roadGraph';

export type HubTabId =
  | 'garage'
  | 'navigation'
  | 'ledger'
  | 'cargo'
  | 'ads'
  | 'social'
  | 'mixamo'
  | 'settings';

interface OperationsHubProps {
  initialTab: HubTabId;
  bridge: TRCPlatformBridge;
  player: TRCPlayerIdentity;
  economy: EconomyState;
  ownedVehicles: OwnedVehicle[];
  activeVehicle: OwnedVehicle | null;
  hiredConductor: ConductorProfile | null;
  activeRoute: RoutePlan | null;
  currentNodeId: string;
  weather: WeatherType;
  fuelScarcityActive: boolean;
  cargoContracts: CargoContract[];
  adCampaigns: AdCampaign[];
  duelState: DanfoDuelSession | null;
  settings: GameSettings;
  onClose: () => void;
  onPurchaseVehicle: (classId: VehicleClassId) => { ok: boolean; message: string };
  onSelectVehicle: (instanceId: string) => void;
  onHireConductor: (conductorId: string | null) => void;
  onSelectRoute: (route: RoutePlan | null) => void;
  onTeleportToNode: (nodeId: string) => void;
  onBankCash: () => void;
  onWithdrawFloat: (amountNaira: number) => void;
  onEndShiftNextDay: () => void;
  onAcceptCargo: (contractId: string, negotiatedPrice: number) => boolean;
  onBookAdCampaign: (
    input: Omit<AdCampaign, 'id' | 'estimatedImpressions' | 'completedVideoPlays' | 'isDevelopmentData'>,
  ) => Promise<void>;
  onClearAdCampaign?: (billboardId: string) => void;
  onStartLocalDuel: () => void;
  onJoinSpectator: (sessionIndex: number) => void;
  onOpenEventsPanel?: () => void;
  onOpenSpectatorPanel?: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onSetWeather: (w: WeatherType) => void;
  onToggleScarcity: () => void;
  onSaveNow: () => void;
  onResetCareer: () => void;
  onMixamoAssetLoaded?: (payload: {
    object: import('three').Object3D;
    animations: import('three').AnimationClip[];
    report: MixamoInspectionReport;
  }) => string;
}

const TABS: { id: HubTabId; label: string }[] = [
  { id: 'garage', label: 'Garage & Fleet' },
  { id: 'navigation', label: 'Routes & Map' },
  { id: 'ledger', label: 'Ledger & Bank' },
  { id: 'cargo', label: 'Cargo Contracts' },
  { id: 'ads', label: 'TRC Ad Network' },
  { id: 'social', label: 'Rankings / Duel / Gifts' },
  { id: 'mixamo', label: 'Mixamo Pipeline' },
  { id: 'settings', label: 'Settings' },
];

export const OperationsHub: React.FC<OperationsHubProps> = ({
  initialTab,
  bridge,
  player,
  economy,
  ownedVehicles,
  activeVehicle,
  hiredConductor,
  activeRoute,
  currentNodeId,
  weather,
  fuelScarcityActive,
  cargoContracts,
  adCampaigns,
  duelState,
  settings,
  onClose,
  onPurchaseVehicle,
  onSelectVehicle,
  onHireConductor,
  onSelectRoute,
  onTeleportToNode,
  onBankCash,
  onWithdrawFloat,
  onEndShiftNextDay,
  onAcceptCargo,
  onBookAdCampaign,
  onClearAdCampaign,
  onStartLocalDuel,
  onJoinSpectator,
  onOpenEventsPanel,
  onOpenSpectatorPanel,
  onUpdateSettings,
  onSetWeather,
  onToggleScarcity,
  onSaveNow,
  onResetCareer,
  onMixamoAssetLoaded,
}) => {
  const [tab, setTab] = useState<HubTabId>(initialTab);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Route selection state
  const [destNodeId, setDestNodeId] = useState('yaba_sabo');

  // Cargo negotiation state
  const [cargoOffers, setCargoOffers] = useState<Record<string, number>>({});

  // Ad booking state
  const [adSlotId, setAdSlotId] = useState(BILLBOARD_SLOTS[0].id);
  const [adAdvertiser, setAdAdvertiser] = useState('Lagos Express Foods');
  const [adHeadline, setAdHeadline] = useState('HOT JOLLOF AT MARYLAND');
  const [adTagline, setAdTagline] = useState('Open 24/7 · Quick Pickup by Ojota & Yaba');
  const [adMediaType, setAdMediaType] = useState<AdCampaign['mediaType']>('video_loop');
  const [adMediaUrl, setAdMediaUrl] = useState('');
  const [adTier, setAdTier] = useState<AdCampaign['tier']>('premium');
  const [adAccent, setAdAccent] = useState('#f4b806');

  // Bridge data for Social tab
  const [walletSummary, setWalletSummary] = useState<TRCWalletSummary | null>(null);
  const [rankings, setRankings] = useState<TRCProfitRankingEntry[]>([]);
  const [rankingsAreDevelopment, setRankingsAreDevelopment] = useState(bridge.mode !== 'trc_production');
  const [rankingsNote, setRankingsNote] = useState<string | null>(null);
  const [duelHistory, setDuelHistory] = useState<TRCCompetitionRecord[]>([]);
  const [spectatorSessions, setSpectatorSessions] = useState<TRCSpectatorSession[]>([]);
  const [giftCatalog, setGiftCatalog] = useState<TRCGiftItem[]>([]);
  const [giftRecipients, setGiftRecipients] = useState<TRCGiftRecipient[]>([]);
  const [giftHistory, setGiftHistory] = useState<TRCGiftRecord[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState('');

  // Mixamo runtime inspection state
  const [mixamoReports, setMixamoReports] = useState<MixamoInspectionReport[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab !== 'social') return;
    let active = true;
    (async () => {
      const [wRes, rRes, dRes, sRes, gcRes, grRes, ghRes] = await Promise.all([
        bridge.wallet.getWalletSummary(player.playerId),
        bridge.progression.getProfitRankings(economy.seasonNumber),
        bridge.competition.getHistory(player.playerId),
        bridge.spectator.listAvailableSessions(),
        bridge.gifting.getCatalog(),
        bridge.gifting.getEligibleRecipients(),
        bridge.gifting.getGiftHistory(player.playerId),
      ]);
      if (!active) return;
      if (wRes.data) setWalletSummary(wRes.data);
      if (rRes.status === 'success' && rRes.data) {
        setRankings(rRes.data);
        setRankingsAreDevelopment(rRes.isDevelopmentData);
        setRankingsNote(rRes.data.length === 0 ? 'No season results posted yet.' : null);
      } else {
        setRankings([]);
        setRankingsAreDevelopment(rRes.isDevelopmentData);
        setRankingsNote(rRes.errorMessage || 'Rankings could not be loaded.');
      }
      if (dRes.data) setDuelHistory(dRes.data);
      if (sRes.data) setSpectatorSessions(sRes.data);
      if (gcRes.data) setGiftCatalog(gcRes.data);
      if (grRes.data) {
        setGiftRecipients(grRes.data);
        if (!selectedRecipientId && grRes.data[0]) setSelectedRecipientId(grRes.data[0].playerId);
      }
      if (ghRes.data) setGiftHistory(ghRes.data);
    })();
    return () => {
      active = false;
    };
  }, [tab, bridge, player.playerId, economy.seasonNumber, selectedRecipientId]);

  const giftAttemptKeys = useRef(new Map<string, string>());

  const handleSendGift = async (giftId: string) => {
    if (!selectedRecipientId) return;
    const attemptKey = `${selectedRecipientId}:${giftId}`;
    let idempotencyKey = giftAttemptKeys.current.get(attemptKey);
    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      giftAttemptKeys.current.set(attemptKey, idempotencyKey);
    }
    const recipient = giftRecipients.find((person) => person.playerId === selectedRecipientId);
    const res = await bridge.gifting.sendGift({
      idempotencyKey,
      recipientId: selectedRecipientId,
      giftId,
      recipientName: recipient?.displayName,
    });
    if (res.status === 'success' && res.data) {
      giftAttemptKeys.current.delete(attemptKey);
      setFeedback(
        `Sent "${res.data.giftName}" to ${recipient?.displayName || res.data.recipientName} (${res.isDevelopmentData ? 'DEV SANDBOX' : 'VERIFIED TRC'}).`,
      );
      const [wRes, ghRes] = await Promise.all([
        bridge.wallet.getWalletSummary(player.playerId),
        bridge.gifting.getGiftHistory(player.playerId),
      ]);
      if (wRes.data) setWalletSummary(wRes.data);
      if (ghRes.data) setGiftHistory(ghRes.data);
    } else {
      setFeedback(res.errorMessage || 'Gift request rejected.');
    }
  };

  const handleMixamoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const nextReports: MixamoInspectionReport[] = [];
    const notes: string[] = [];
    for (const file of Array.from(files)) {
      const url = URL.createObjectURL(file);
      try {
        const loaded = await loadMixamoAssetFromUrl(url, file.name);
        nextReports.push(loaded.report);
        if (onMixamoAssetLoaded) {
          notes.push(
            onMixamoAssetLoaded({
              object: loaded.object,
              animations: loaded.animations,
              report: loaded.report,
            }),
          );
        }
      } catch {
        setFeedback(`Failed to parse ${file.name}. Ensure valid Mixamo FBX or GLB format.`);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (nextReports.length > 0) {
      setMixamoReports((prev) => [...nextReports, ...prev]);
      setFeedback(
        notes.filter(Boolean).join(' · ') ||
          `Inspected ${nextReports.length} Mixamo asset file(s) and verified bone compatibility.`,
      );
    }
  };

  const routeVehicle = activeVehicle?.classId || 'keke_napep';
  const fastRoute = computeRoutePlan({
    fromNodeId: currentNodeId,
    toNodeId: destNodeId,
    vehicleClass: routeVehicle,
    weather,
    rushHourMultiplier: 1.1,
    avoidCongestion: false,
  });
  const shortcutRoute = computeRoutePlan({
    fromNodeId: currentNodeId,
    toNodeId: destNodeId,
    vehicleClass: routeVehicle,
    weather,
    rushHourMultiplier: 1.1,
    avoidCongestion: true,
  });
  const routeChoices = [fastRoute, shortcutRoute].filter((route, index, all): route is NonNullable<typeof route> => {
    if (!route) return false;
    const signature = route.steps.map((step) => step.edgeId).join('|');
    return all.findIndex((other) => other?.steps.map((step) => step.edgeId).join('|') === signature) === index;
  });

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.88)' }}
    >
      <div
        className="w-full max-w-5xl h-[86vh] rounded border border-white/15 flex flex-col overflow-hidden text-neutral-100"
        style={{ backgroundColor: '#12151b' }}
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4 bg-neutral-950/70">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-2xl font-extrabold tracking-wide text-[#f4b806] uppercase whitespace-nowrap">
              TRC Danfo Operations
            </span>
            <span className="text-xs text-neutral-400 truncate hidden md:inline">
              {player.displayName} · Season {economy.seasonNumber}, Day {economy.currentDay} · Total Funds ₦
              {(economy.bankedSavings + economy.currentDayCash).toLocaleString()}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Operations Hub"
            onClick={onClose}
            className="p-2 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto bg-neutral-950/40 shrink-0">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setFeedback(null);
              }}
              className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#f4b806] text-neutral-950'
                  : 'text-neutral-300 hover:bg-neutral-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="px-5 py-2 bg-emerald-950/80 border-b border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-emerald-300 hover:text-white ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* TAB 1: GARAGE, DEALERSHIP & CONDUCTOR HIRING */}
          {tab === 'garage' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-bold uppercase text-white">
                    Lagos Commercial Vehicle Dealership
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Available Capital: ₦{(economy.bankedSavings + economy.currentDayCash).toLocaleString()} ·
                    Career begins with no free vehicle — purchase a Keke Napep to start earning.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(VEHICLE_SPECS) as VehicleClassId[]).map((classId) => {
                  const spec = VEHICLE_SPECS[classId];
                  const ownedInstance = ownedVehicles.find((v) => v.classId === classId);
                  const isActive = activeVehicle?.classId === classId;
                  const canAfford = economy.bankedSavings + economy.currentDayCash >= spec.priceNaira;

                  return (
                    <div
                      key={classId}
                      className="p-4 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-display text-lg font-bold text-[#f4b806] uppercase">
                              {spec.name}
                            </h4>
                            <div className="text-xs text-neutral-400">{spec.localName}</div>
                          </div>
                          <div className="text-right font-mono-num">
                            <div className="text-sm font-bold text-white">
                              ₦{spec.priceNaira.toLocaleString()}
                            </div>
                            <div className="text-[11px] text-neutral-400">
                              {spec.capacity} Seats · {spec.topSpeedKmh} km/h
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-neutral-300 mt-2 leading-relaxed">
                          {spec.description}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-400">
                          <span>
                            Conductor: {spec.requiresConductor ? 'Required' : 'Not Required'}
                          </span>
                          <span>·</span>
                          <span
                            className={
                              spec.prohibitedOnIslandRestricted ? 'text-red-400' : 'text-emerald-400'
                            }
                          >
                            {spec.prohibitedOnIslandRestricted
                              ? 'Restricted from Island VIP Routes'
                              : 'Cleared for Island / Marina'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                        {ownedInstance ? (
                          <>
                            <span className="text-xs font-mono-num text-emerald-400">
                              Owned ({ownedInstance.plateNumber}) · {Math.round(ownedInstance.condition)}% HP
                            </span>
                            <button
                              type="button"
                              disabled={isActive}
                              onClick={() => {
                                onSelectVehicle(ownedInstance.instanceId);
                                setFeedback(`Active vehicle switched to ${spec.name}.`);
                              }}
                              className="px-4 py-1.5 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 disabled:bg-emerald-900/60 disabled:text-emerald-200 text-xs font-bold cursor-pointer"
                            >
                              {isActive ? 'Currently Driving' : 'Drive Vehicle'}
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="text-xs text-neutral-500">
                              Tank {spec.fuelTankLiters}L · {spec.massKg}kg
                            </span>
                            <button
                              type="button"
                              data-buy-vehicle={classId}
                              disabled={!canAfford}
                              onClick={() => {
                                const res = onPurchaseVehicle(classId);
                                setFeedback(res.message);
                              }}
                              className="px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:bg-neutral-800 disabled:text-neutral-500 text-neutral-950 text-xs font-bold cursor-pointer"
                            >
                              Buy {spec.name}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Conductor Roster */}
              <div className="pt-2">
                <h3 className="font-display text-lg font-bold uppercase text-white mb-2">
                  Lagos Conductor Crew (Required for Yellow Danfo & Transit Bus)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {CONDUCTOR_ROSTER.map((cond) => {
                    const isHired = hiredConductor?.id === cond.id;
                    return (
                      <div
                        key={cond.id}
                        className="p-3.5 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-sm text-white">{cond.name}</span>
                            <span className="text-xs font-mono-num text-[#f4b806]">
                              ₦{cond.dailyWageNaira.toLocaleString()}/day
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-400">
                            &ldquo;{cond.nickname}&rdquo; · {cond.personality}
                          </div>
                          <div className="mt-2 text-[11px] text-neutral-300 space-y-0.5 font-mono-num">
                            <div>Agbero Negotiation: {Math.round(cond.negotiationSkill * 100)}%</div>
                            <div>Crowd Pull Bonus: +{Math.round(cond.crowdPullBonus * 100)}%</div>
                            <div>Risk Awareness: {Math.round(cond.riskSense * 100)}%</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onHireConductor(isHired ? null : cond.id);
                            setFeedback(
                              isHired
                                ? `Dismissed ${cond.name}.`
                                : `Hired ${cond.name} ("${cond.nickname}") as your conductor.`,
                            );
                          }}
                          className={`mt-2 py-1.5 rounded text-xs font-bold cursor-pointer ${
                            isHired
                              ? 'bg-emerald-900/70 text-emerald-200 border border-emerald-500/40'
                              : 'bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 text-neutral-100'
                          }`}
                        >
                          {isHired ? 'Hired (Click to Release)' : 'Hire Conductor'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: LAGOS ROUTE PLANNER & FAST TRAVEL TEST POINTS */}
          {tab === 'navigation' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  Lagos Road-Graph GPS Planner
                </h3>
                <div>
                  <label htmlFor="dest-node" className="block text-xs text-neutral-400 mb-1">
                    Select Destination
                  </label>
                  <select
                    id="dest-node"
                    value={destNodeId}
                    onChange={(e) => setDestNodeId(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-sm text-white"
                  >
                    {LAGOS_ROAD_NODES.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name} {n.isIslandRestricted ? '(Island Restricted)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {routeChoices.length === 0 && (
                  <p className="text-xs text-rose-300">
                    This vehicle cannot legally reach that destination. A Yellow Danfo and a Keke stay off restricted Island roads.
                  </p>
                )}
                {routeChoices.map((plannedRoute) => (
                  <div key={plannedRoute.id} className="p-4 rounded bg-neutral-900 border border-white/10 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between font-mono-num">
                      <span className="font-bold text-[#f4b806]">{plannedRoute.label}</span>
                      <span>
                        {(plannedRoute.totalDistanceM / 1000).toFixed(1)} km · ~
                        {plannedRoute.estimatedMinutes} min
                      </span>
                    </div>
                    <p className="text-amber-200">{plannedRoute.conductorNote}</p>
                    <ol className="space-y-1 text-neutral-300 pt-1 border-t border-white/10">
                      {plannedRoute.steps.map((s, idx) => (
                        <li key={s.edgeId + idx} className="flex justify-between gap-2">
                          <span>
                            {idx + 1}. {s.streetName}
                            {s.isFlooded && ' [FLOODED]'}
                          </span>
                          <span className="font-mono-num text-neutral-400">{s.distanceM}m</span>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRoute(plannedRoute);
                        setFeedback(`GPS locked to ${plannedRoute.label}: ${plannedRoute.destinationName}.`);
                      }}
                      className="w-full py-2 rounded bg-[#f4b806] text-neutral-950 font-bold cursor-pointer"
                    >
                      Use {plannedRoute.label}
                    </button>
                  </div>
                ))}
                {activeRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRoute(null);
                      setFeedback('GPS route cleared.');
                    }}
                    className="px-3 py-2 rounded bg-neutral-800 text-neutral-300 text-xs cursor-pointer"
                  >
                    Clear active GPS
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  Lagos Fuel Stations & Landmarks
                </h3>
                <div className="space-y-2 text-xs">
                  {FUEL_STATIONS.map((st) => (
                    <div
                      key={st.id}
                      className="p-2.5 rounded bg-neutral-900 border border-white/10 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-white">{st.brand}</span>
                        <span className="text-neutral-400 ml-2 capitalize">
                          ({st.district.replace('_', ' ')})
                        </span>
                      </div>
                      <span className="font-mono-num text-[#f4b806]">
                        ₦{st.basePricePerLiter}/L (Rank #{st.priceRank})
                      </span>
                    </div>
                  ))}
                </div>
                {bridge.mode !== 'trc_production' && (
                <div className="pt-2">
                  <div className="text-xs text-neutral-400 mb-2">
                    Quick Inspection Jump (local test only — a TRC career has to drive):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['ojota_park', 'maryland_jct', 'yaba_sabo', 'tmb_north_approach', 'oyingbo_hub', 'marina_cms'].map(
                      (nid) => (
                        <button
                          key={nid}
                          type="button"
                          onClick={() => {
                            onTeleportToNode(nid);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-[11px] text-neutral-200 cursor-pointer"
                        >
                          {LAGOS_ROAD_NODES.find((n) => n.id === nid)?.name}
                        </button>
                      ),
                    )}
                  </div>
                </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: FINANCIAL LEDGER & PROTECTED BANKING */}
          {tab === 'ledger' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono-num">
                <div className="p-3.5 rounded bg-neutral-900 border border-white/10">
                  <div className="text-[11px] text-neutral-400">Today&apos;s Cash (In Vehicle)</div>
                  <div className="text-xl font-bold text-emerald-400">
                    ₦{economy.currentDayCash.toLocaleString()}
                  </div>
                </div>
                <div className="p-3.5 rounded bg-neutral-900 border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-300">Banked Savings (Robbery-Safe)</div>
                  <div className="text-xl font-bold text-white">
                    ₦{economy.bankedSavings.toLocaleString()}
                  </div>
                </div>
                <div className="p-3.5 rounded bg-neutral-900 border border-white/10">
                  <div className="text-[11px] text-neutral-400">Career Net Profit</div>
                  <div className="text-xl font-bold text-[#f4b806]">
                    ₦{economy.careerNetProfit.toLocaleString()}
                  </div>
                </div>
                <div className="p-3.5 rounded bg-neutral-900 border border-white/10">
                  <div className="text-[11px] text-neutral-400">Trips / Cargo Done</div>
                  <div className="text-xl font-bold text-white">
                    {economy.completedTrips} / {economy.completedCargo}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={economy.currentDayCash <= 0}
                  onClick={() => {
                    onBankCash();
                    setFeedback('Current-day transport cash deposited into protected Banked Savings.');
                  }}
                  className="px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  Deposit Today&apos;s Cash to Bank (₦{economy.currentDayCash.toLocaleString()})
                </button>
                {[2_000, 5_000, 10_000].map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    disabled={economy.bankedSavings <= 0}
                    onClick={() => onWithdrawFloat(amount)}
                    className="px-4 py-2 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 text-neutral-100 text-xs font-semibold border border-white/10 cursor-pointer"
                  >
                    Draw ₦{amount.toLocaleString()} change float
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onEndShiftNextDay();
                    setFeedback('Shift closed. Daily cash banked and new Lagos career day started.');
                  }}
                  className="px-4 py-2 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-xs font-semibold border border-white/10 cursor-pointer"
                >
                  Close Shift & Advance to Day {economy.currentDay + 1}
                </button>
              </div>

              <div className="rounded border border-white/10 overflow-hidden">
                <table className="w-full text-left text-xs font-mono-num">
                  <thead className="bg-neutral-950 text-neutral-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Day / Time</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {economy.ledger.slice(0, 20).map((entry) => (
                      <tr key={entry.id} className="hover:bg-white/5">
                        <td className="px-3 py-2 text-neutral-400">
                          D{entry.day} · {entry.timeLabel}
                        </td>
                        <td className="px-3 py-2 capitalize text-neutral-300">
                          {entry.category.replace('_', ' ')}
                        </td>
                        <td className="px-3 py-2 font-sans text-neutral-200">{entry.description}</td>
                        <td
                          className={`px-3 py-2 text-right font-bold ${
                            entry.amountNaira >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {entry.amountNaira >= 0 ? '+' : ''}₦{entry.amountNaira.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: CARGO DELIVERY CONTRACTS */}
          {tab === 'cargo' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  Lagos Commercial Cargo Contracts
                </h3>
                <p className="text-xs text-neutral-400">
                  Negotiate a fair delivery rate, drive to the pickup depot, and deliver intact through Lagos traffic.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {cargoContracts.map((c) => {
                  const offer = cargoOffers[c.id] ?? Math.round(c.guidePriceNaira * 1.1);
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded bg-neutral-900 border border-white/10 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm text-[#f4b806]">{c.title}</div>
                          <div className="text-neutral-400">Client: {c.clientName}</div>
                        </div>
                        <span className="font-mono-num text-neutral-300 uppercase">{c.status}</span>
                      </div>
                      <p className="text-neutral-300">{c.cargoDescription}</p>
                      <div className="text-neutral-400">
                        Route: <strong className="text-white">{c.originName}</strong> →{' '}
                        <strong className="text-white">{c.destinationName}</strong> · Min Vehicle:{' '}
                        {VEHICLE_SPECS[c.minVehicleClass].name}
                      </div>
                      {c.status === 'available' && (() => {
                        const legalRoute = Boolean(
                          activeVehicle &&
                            computeRoutePlan({
                              fromNodeId: currentNodeId,
                              toNodeId: c.originNodeId,
                              vehicleClass: activeVehicle.classId,
                              weather,
                              rushHourMultiplier: 1,
                            }) &&
                            computeRoutePlan({
                              fromNodeId: c.originNodeId,
                              toNodeId: c.destinationNodeId,
                              vehicleClass: activeVehicle.classId,
                              weather,
                              rushHourMultiplier: 1,
                            }),
                        );
                        return (
                        <div className="pt-2 border-t border-white/10 space-y-2">
                          <div className="flex items-center justify-between font-mono-num">
                            <span>Negotiate Offer (Guide: ₦{c.guidePriceNaira.toLocaleString()})</span>
                            <span className="text-emerald-400 font-bold">
                              ₦{offer.toLocaleString()}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={Math.round(c.guidePriceNaira * 0.9)}
                            max={Math.round(c.guidePriceNaira * 1.35)}
                            step={500}
                            value={offer}
                            onChange={(e) =>
                              setCargoOffers({ ...cargoOffers, [c.id]: Number(e.target.value) })
                            }
                            className="w-full accent-[#f4b806]"
                          />
                          <button
                            type="button"
                            disabled={
                              !activeVehicle ||
                              !vehicleCanHaulCargo(activeVehicle.classId, c.minVehicleClass) ||
                              !legalRoute
                            }
                            onClick={() => {
                              const accepted = onAcceptCargo(c.id, offer);
                              if (accepted) {
                                setFeedback(`Accepted cargo "${c.title}" for ₦${offer.toLocaleString()}. Drive to ${c.originName} to load.`);
                              }
                            }}
                            className="w-full py-2 rounded bg-[#f4b806] text-neutral-950 font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {!activeVehicle
                              ? 'Buy a vehicle first'
                              : !vehicleCanHaulCargo(activeVehicle.classId, c.minVehicleClass)
                                ? `Needs ${VEHICLE_SPECS[c.minVehicleClass].name}`
                                : !legalRoute
                                  ? 'No legal road in this vehicle'
                                  : 'Accept & Lock GPS to Pickup'}
                          </button>
                        </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: LIVE 3D OUTDOOR ADVERTISING NETWORK (BILLBOARDS, GANTRIES & STREET PANELS) */}
          {tab === 'ads' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-3">
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  Live 3D Billboards & Street Ad Media
                </h3>
                <p className="text-xs text-neutral-400">
                  All {BILLBOARD_SLOTS.length} outdoor billboards, highway gantries, bus-shelter lightboxes, and
                  street totems are live in the 3D world. Empty slots display{' '}
                  <strong className="text-[#f4b806]">“PLACE YOUR ADVERTS HERE”</strong> until you upload a
                  picture, video, or live headline below.
                </p>

                <div className="space-y-2.5 text-xs">
                  <div>
                    <label htmlFor="ad-slot" className="block text-neutral-400 mb-1">
                      Advertising Slot ({BILLBOARD_SLOTS.length} Live 3D Locations)
                    </label>
                    <select
                      id="ad-slot"
                      value={adSlotId}
                      onChange={(e) => setAdSlotId(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                    >
                      {BILLBOARD_SLOTS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.format.replace('_', ' ')} · {s.dimensionsM.width}m×
                          {s.dimensionsM.height}m · ₦{s.dailyRateNaira.toLocaleString()}/day)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="ad-adv" className="block text-neutral-400 mb-1">Advertiser</label>
                      <input
                        id="ad-adv"
                        value={adAdvertiser}
                        onChange={(e) => setAdAdvertiser(e.target.value)}
                        className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="ad-format" className="block text-neutral-400 mb-1">Display Format</label>
                      <select
                        id="ad-format"
                        value={adMediaType}
                        onChange={(e) => setAdMediaType(e.target.value as AdCampaign['mediaType'])}
                        className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                      >
                        <option value="video_loop">Live Video (.mp4 / .webm)</option>
                        <option value="static">Live Picture / Banner Image</option>
                        <option value="scrolling_ticker">LED Scrolling Ticker</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="ad-head" className="block text-neutral-400 mb-1">Headline</label>
                    <input
                      id="ad-head"
                      value={adHeadline}
                      onChange={(e) => setAdHeadline(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ad-tag" className="block text-neutral-400 mb-1">Tagline</label>
                    <input
                      id="ad-tag"
                      value={adTagline}
                      onChange={(e) => setAdTagline(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                    />
                  </div>

                  {/* Direct Picture & Video Upload + URL Input */}
                  <div className="p-3 rounded bg-neutral-900 border border-white/10 space-y-2">
                    <div className="text-[11px] font-semibold text-neutral-200">
                      Upload Live Picture or Video Creative (Instant 3D Playback)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="px-3 py-2 rounded bg-neutral-800 hover:bg-neutral-700 text-center text-neutral-100 font-semibold cursor-pointer">
                        Upload Picture
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === 'string') {
                                setAdMediaUrl(reader.result);
                                setAdMediaType('static');
                                setFeedback(`Loaded picture "${file.name}" — click Publish Live to display on billboard.`);
                              }
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                      <label className="px-3 py-2 rounded bg-neutral-800 hover:bg-neutral-700 text-center text-neutral-100 font-semibold cursor-pointer">
                        Upload Video
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/ogg"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const objUrl = URL.createObjectURL(file);
                            setAdMediaUrl(objUrl);
                            setAdMediaType('video_loop');
                            setFeedback(`Loaded video "${file.name}" — click Publish Live to stream on 3D billboard.`);
                          }}
                        />
                      </label>
                    </div>
                    <input
                      id="ad-url"
                      placeholder="Or paste Image (.png/.jpg/.webp) or Video (.mp4/.webm) URL"
                      value={adMediaUrl.startsWith('data:') ? '[Uploaded Local Picture Ready]' : adMediaUrl}
                      onChange={(e) => setAdMediaUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-neutral-950 border border-white/15 text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <div>
                      <label htmlFor="ad-tier" className="block text-neutral-400 mb-1">Campaign Tier</label>
                      <select
                        id="ad-tier"
                        value={adTier}
                        onChange={(e) => setAdTier(e.target.value as AdCampaign['tier'])}
                        className="w-full px-3 py-2 rounded bg-neutral-900 border border-white/15 text-white"
                      >
                        <option value="standard">Standard</option>
                        <option value="frequent">Frequent</option>
                        <option value="premium">Premium</option>
                        <option value="exclusive">Exclusive Location</option>
                      </select>
                    </div>
                    <div>
                      <div className="text-neutral-400 mb-1">Accent Color</div>
                      <div className="flex items-center gap-2 pt-1">
                        {['#f4b806', '#22c55e', '#38bdf8', '#fb923c', '#f43f5e'].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Campaign accent ${hex}`}
                            onClick={() => setAdAccent(hex)}
                            className={`w-6 h-6 rounded border-2 cursor-pointer ${
                              adAccent === hex ? 'border-white' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onBookAdCampaign({
                        billboardId: adSlotId,
                        advertiserName: adAdvertiser || 'TRC Partner',
                        headline: adHeadline || 'LAGOS OUTDOOR',
                        tagline: adTagline || 'Live 3D Placement',
                        accentColor: adAccent,
                        bgColor: '#121826',
                        mediaType: adMediaType,
                        mediaUrl: adMediaUrl.trim() || undefined,
                        tier: adTier,
                        startDay: economy.currentDay,
                        endDay: economy.currentDay + 14,
                        frequencyWeight: adTier === 'exclusive' ? 1.0 : 0.85,
                      });
                      setFeedback('Advert published live to 3D Lagos billboard!');
                    }}
                    className="w-full py-2.5 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold cursor-pointer"
                  >
                    Publish Live to 3D Billboard
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-xl font-bold uppercase text-white">
                  Live Slot Status ({BILLBOARD_SLOTS.length} Boards)
                </h3>
                <div className="space-y-2 text-xs max-h-[440px] overflow-y-auto pr-1">
                  {BILLBOARD_SLOTS.map((slot) => {
                    const camp = adCampaigns.find((c) => c.billboardId === slot.id);
                    return (
                      <div
                        key={slot.id}
                        className="p-3 rounded bg-neutral-900 border border-white/10 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">{slot.name}</span>
                          <span className="text-[10px] font-mono-num uppercase text-amber-300">
                            {camp ? camp.mediaType.replace('_', ' ') : 'VACANT · PLACE ADVERTS HERE'}
                          </span>
                        </div>
                        {camp ? (
                          <>
                            <div className="text-neutral-300">
                              {camp.headline} · <span className="text-neutral-400">{camp.advertiserName}</span>
                            </div>
                            <div className="font-mono-num text-neutral-400 flex items-center justify-between pt-1">
                              <span>
                                Est. Views: {camp.estimatedImpressions.toLocaleString()} · Plays:{' '}
                                {camp.completedVideoPlays}
                              </span>
                              {onClearAdCampaign && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClearAdCampaign(slot.id);
                                    setFeedback(`Cleared ${slot.name} — now displaying "PLACE YOUR ADVERTS HERE".`);
                                  }}
                                  className="px-2 py-1 rounded bg-neutral-800 hover:bg-red-700 text-neutral-200 hover:text-white text-[10px] font-semibold cursor-pointer"
                                >
                                  Clear Ad
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="text-neutral-400 flex items-center justify-between">
                            <span>
                              Displaying: <strong className="text-[#f4b806]">“PLACE YOUR ADVERTS HERE”</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setAdSlotId(slot.id)}
                              className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[10px] font-semibold cursor-pointer"
                            >
                              Select Slot
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: PROFIT RANKINGS, DANFO DUEL, SPECTATOR & GIFTING (TRCPlatformBridge) */}
          {tab === 'social' && (
            <div className="space-y-6">
              <div className="p-3 rounded bg-amber-950/50 border border-amber-500/30 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Bridge Mode: <strong>{bridge.adapterLabel}</strong> —{' '}
                  {bridge.mode === 'trc_production'
                    ? 'Wallet, gifts, and season rankings use the signed-in TRC account. Danfo Duel and spectator stay on this device. Naira is not TRC Coins.'
                    : 'This is a local test session. Wallet, gifts, and rankings here are not live TRC accounts. Naira is not TRC Coins.'}
                </span>
                {walletSummary && (
                  <span className="font-mono-num font-bold text-white">
                    TRC Platform Wallet: {walletSummary.trcCoinBalance.toLocaleString()} TRC Coins
                    (Distinct from ₦ Game Economy)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Profit Rankings */}
                <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-3">
                  <h4 className="font-display text-lg font-bold uppercase text-[#f4b806]">
                    Season {economy.seasonNumber} Net Profit Rankings (
                    {rankingsAreDevelopment ? 'Local Test Data' : 'TRC'})
                  </h4>
                  {rankingsNote && <p className="text-xs text-neutral-400">{rankingsNote}</p>}
                  <div className="space-y-2 text-xs font-mono-num">
                    {rankings.map((r) => (
                      <div
                        key={r.playerId}
                        className={`p-2.5 rounded flex items-center justify-between ${
                          r.isCurrentPlayer
                            ? 'bg-[#f4b806]/20 border border-[#f4b806]/50'
                            : 'bg-neutral-950/60'
                        }`}
                      >
                        <div>
                          <span className="text-[#f4b806] font-bold mr-2">#{r.rank}</span>
                          <span className="font-sans font-semibold text-white">{r.displayName}</span>
                        </div>
                        <div className="text-right">
                          <div className="text-emerald-400 font-bold">
                            ₦{r.netProfitNaira.toLocaleString()} Net
                          </div>
                          <div className="text-[10px] text-neutral-400">{r.completedTrips} trips</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Danfo Duel & Spectator */}
                <div className="space-y-4">
                  <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-2.5 text-xs">
                    <h4 className="font-display text-lg font-bold uppercase text-white">
                      Danfo Duel (Local Challenge Simulation)
                    </h4>
                    <p className="text-neutral-400">
                      Compete in a 90-second Lagos commercial earnings sprint against an AI rival driver.
                    </p>
                    <button
                      type="button"
                      disabled={duelState?.status === 'active' || !activeVehicle}
                      onClick={() => {
                        onStartLocalDuel();
                        onClose();
                      }}
                      className="px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:opacity-40 text-neutral-950 font-bold cursor-pointer"
                    >
                      {duelState?.status === 'active'
                        ? 'Duel In Progress'
                        : 'Start Local Danfo Duel'}
                    </button>
                    {duelHistory.length > 0 && (
                      <div className="pt-2 border-t border-white/10 space-y-1 font-mono-num text-[11px]">
                        {duelHistory.slice(0, 3).map((m) => (
                          <div key={m.matchId} className="flex justify-between">
                            <span>vs {m.opponentName}</span>
                            <span className="uppercase text-[#f4b806]">{m.outcome}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-lg font-bold uppercase text-white">
                        Spectator Mode (Observe Live Lagos Traffic)
                      </h4>
                      <div className="flex gap-1.5">
                        {onOpenSpectatorPanel && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenSpectatorPanel();
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Watch Live &amp; Races
                          </button>
                        )}
                        {onOpenEventsPanel && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenEventsPanel();
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-neutral-950 font-bold text-[11px] cursor-pointer"
                          >
                            Roadside Events
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {spectatorSessions.length === 0 && (
                        <p className="text-neutral-400">
                          No live TRC spectator stream. The driving camera can still follow local traffic.
                        </p>
                      )}
                      {spectatorSessions.map((sess, idx) => (
                        <div
                          key={sess.sessionId}
                          className="p-2 rounded bg-neutral-950/60 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-white">{sess.driverName}</div>
                            <div className="text-[11px] text-neutral-400">{sess.district}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onJoinSpectator(idx);
                              onClose();
                            }}
                            className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 font-bold cursor-pointer"
                          >
                            Watch
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* TRC Gifting */}
              <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-lg font-bold uppercase text-white">
                    TRC Gifting (Bridge Transaction Contract)
                  </h4>
                  <select
                    aria-label="Gift Recipient"
                    value={selectedRecipientId}
                    onChange={(e) => setSelectedRecipientId(e.target.value)}
                    className="px-3 py-1.5 rounded bg-neutral-950 border border-white/15 text-white"
                  >
                    {giftRecipients.map((r) => (
                      <option key={r.playerId} value={r.playerId}>
                        To: {r.displayName} ({r.currentDistrict})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {giftCatalog.map((g) => (
                    <div
                      key={g.id}
                      className="p-3 rounded bg-neutral-950/70 border border-white/10 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-white">{g.name}</div>
                        <div className="text-[11px] text-neutral-400 mt-0.5">{g.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSendGift(g.id)}
                        className="py-1.5 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 font-bold cursor-pointer"
                      >
                        Send ({g.costTrcCoins} TRC Coins · Dev)
                      </button>
                    </div>
                  ))}
                </div>
                {giftHistory.length > 0 && (
                  <div className="pt-2 border-t border-white/10 text-[11px] font-mono-num text-neutral-300">
                    Recent Dev Gifts:{' '}
                    {giftHistory
                      .slice(0, 3)
                      .map((h) => `${h.giftName} → ${h.recipientName} (${h.status})`)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: MIXAMO 3D CHARACTER & ANIMATION PIPELINE */}
          {tab === 'mixamo' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-bold uppercase text-white">
                    Mixamo FBX / GLB Asset Pipeline & Animation Manifest
                  </h3>
                  <p className="text-neutral-400">
                    Active production pipeline powered by Three.js FBXLoader, SkeletonUtils, and automatic
                    Mixamo bone-prefix retargeting (<code className="text-amber-300">mixamorig9 → mixamorig</code>).
                  </p>
                </div>
                <label className="px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold cursor-pointer">
                  Inspect / Override Mixamo (.fbx / .glb)
                  <input
                    type="file"
                    accept=".fbx,.glb,.gltf"
                    multiple
                    onChange={handleMixamoFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {(() => {
                const liveHealth = getAssetHealthForGame('trc-danfo');
                const loadedChars = liveHealth.filter(
                  (r) => r.assetId.startsWith('character:') && r.status === 'loaded',
                );
                const loadedVehicles = liveHealth.filter(
                  (r) => r.assetId.startsWith('vehicle:') && r.status === 'loaded',
                );
                const failedAssets = liveHealth.filter((r) => r.status === 'failed');
                const mixamoHealth = liveHealth.find((r) => r.assetId === 'mixamo:base_character');
                return (
                  <div className="p-3.5 rounded bg-emerald-950/40 border border-emerald-500/30 space-y-1.5 font-mono-num">
                    <div className="font-bold text-emerald-300">
                      LIVE RUNTIME ASSET TELEMETRY · {loadedChars.length} Rigged Nigerian Characters Loaded · {loadedVehicles.length} Vehicle GLBs Loaded
                      {failedAssets.length > 0 ? ` · ${failedAssets.length} Failed` : ''}
                    </div>
                    <div className="text-neutral-200">
                      Primary Street &amp; Driver Characters: Git-tracked PBR Nigerian Ara3D GLBs (`/assets/avatars/glb/*.glb`) with SkeletonUtils cloning &amp; seated clip composition.
                    </div>
                    <div className="text-neutral-300">
                      Mixamo Auxiliary Rig (`{BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH}`):{' '}
                      <span className={mixamoHealth?.status === 'loaded' ? 'text-emerald-300' : 'text-amber-300'}>
                        {mixamoHealth ? `${mixamoHealth.status} (${mixamoHealth.animationClips.length} clips)` : 'loading / idle'}
                      </span>
                    </div>
                    {failedAssets.length > 0 && (
                      <div className="text-rose-300 text-[11px] pt-1">
                        Failed Assets: {failedAssets.map((f) => `${f.assetId} (${f.errorReason || 'error'})`).join('; ')}
                      </div>
                    )}
                    <div className="text-amber-300/90 text-[11px] pt-1">
                      Preserved Legacy Note: {UNSUPPORTED_LEGACY_FBX_FILES.length} zip-pack copies of Y Bot.fbx use legacy FBX 6100 (unsupported by Three.js FBXLoader); excluded from runtime shipment.
                    </div>
                  </div>
                );
              })()}

              {mixamoReports.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold text-emerald-400">Runtime Uploaded / Inspected Files:</div>
                  {mixamoReports.map((rep, i) => (
                    <div
                      key={`${rep.fileName}_${i}`}
                      className="p-3 rounded bg-neutral-900 border border-emerald-500/30 font-mono-num"
                    >
                      <div className="font-bold text-white">
                        {rep.fileName} ({rep.format.toUpperCase()}) ·{' '}
                        {rep.isAnimationOnly ? 'Animation-Only File' : 'Skinned Character Model'}
                      </div>
                      <div className="text-neutral-300 mt-1">
                        Bones: {rep.boneCount} · Core Mixamo Match: {rep.matchedCoreBones}/20 ·
                        Prefix: &ldquo;{rep.detectedPrefix || 'none'}&rdquo; · Clips: {rep.clipCount} ·
                        Compatible: {rep.isCompatibleMixamoRig ? 'YES' : 'NEEDS RETARGET'}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 rounded bg-neutral-900 border border-white/10 space-y-2">
                  <div className="font-bold text-[#f4b806] uppercase">
                    Character Role Slots ({INITIAL_MIXAMO_CHARACTER_MANIFEST.length} Active)
                  </div>
                  {INITIAL_MIXAMO_CHARACTER_MANIFEST.map((c) => (
                    <div key={c.slot} className="flex justify-between gap-2 border-b border-white/5 pb-1">
                      <span>{c.label}</span>
                      <span className="font-mono-num text-emerald-400">{c.status}</span>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded bg-neutral-900 border border-white/10 space-y-2">
                  <div className="font-bold text-[#f4b806] uppercase">
                    Animation State Manifest ({INITIAL_MIXAMO_ANIMATION_MANIFEST.length} States)
                  </div>
                  {INITIAL_MIXAMO_ANIMATION_MANIFEST.map((a) => (
                    <div key={a.action} className="flex justify-between gap-2 border-b border-white/5 pb-1">
                      <span className="truncate" title={a.notes}>
                        {a.label}
                        {a.sourcePrefix && a.sourcePrefix !== 'mixamorig' ? ` (${a.sourcePrefix}→)` : ''}
                      </span>
                      <span
                        className={`font-mono-num shrink-0 ${
                          a.status === 'validated_bound' ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: AUDIO, GRAPHICS, WORLD CONTROLS & SAVE MANAGEMENT */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-3">
                <h4 className="font-display text-lg font-bold uppercase text-white">
                  Audio & Interface Settings
                </h4>
                {(
                  [
                    ['masterVolume', 'Master Volume'],
                    ['engineVolume', 'Engine Volume'],
                    ['ambientVolume', 'Lagos Ambience & Rain'],
                    ['dialogueVolume', 'Conductor Dialogue'],
                    ['uiVolume', 'Interface Feedback'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <div className="flex justify-between mb-1">
                      <span>{label}</span>
                      <span className="font-mono-num">{Math.round(settings[key] * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings[key]}
                      onChange={(e) => onUpdateSettings({ [key]: Number(e.target.value) })}
                      className="w-full accent-[#f4b806]"
                    />
                  </div>
                ))}

                <div className="pt-2 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showMinimap}
                      onChange={(e) => onUpdateSettings({ showMinimap: e.target.checked })}
                      className="accent-[#f4b806]"
                    />
                    Show Lagos Road Minimap
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.useTouchControls}
                      onChange={(e) => onUpdateSettings({ useTouchControls: e.target.checked })}
                      className="accent-[#f4b806]"
                    />
                    Enable On-Screen Mobile Touch Controls
                  </label>
                </div>
              </div>

              <div className="p-4 rounded bg-neutral-900 border border-white/10 space-y-3">
                <h4 className="font-display text-lg font-bold uppercase text-white">
                  Performance, World Events & Career Save
                </h4>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Graphics Quality Preset</span>
                    <span className="font-mono-num uppercase text-[#f4b806]">
                      {settings.graphicsQuality.replace('_', '-')}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5" data-testid="graphics-quality-selector">
                    {(
                      [
                        ['ultra_low', 'Ultra-Low'],
                        ['low', 'Low'],
                        ['medium', 'Medium'],
                        ['high', 'High'],
                      ] as Array<[GraphicsQuality, string]>
                    ).map(([q, label]) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onUpdateSettings({ graphicsQuality: q })}
                        className={`py-1.5 rounded font-bold text-[11px] cursor-pointer border ${
                          settings.graphicsQuality === q
                            ? 'bg-[#f4b806] text-neutral-950 border-[#f4b806]'
                            : 'bg-neutral-800 text-neutral-300 border-white/10 hover:bg-neutral-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[10px] text-neutral-400">
                    Ultra-Low disables distant character rigs and uses instanced crowd proxies for maximum FPS on integrated GPUs &amp; mobile. Gameplay physics and race fairness are unchanged.
                  </p>
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Traffic Density</span>
                    <span className="font-mono-num">{Math.round(settings.trafficDensity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1}
                    step={0.1}
                    value={settings.trafficDensity}
                    onChange={(e) => onUpdateSettings({ trafficDensity: Number(e.target.value) })}
                    className="w-full accent-[#f4b806]"
                  />
                </div>

                {bridge.mode === 'trc_production' ? (
                  <p className="text-neutral-400">
                    Weather and fuel scarcity follow the Lagos career day. They are not switched by hand.
                  </p>
                ) : (
                  <>
                <div>
                  <span className="block text-neutral-400 mb-1.5">Weather Conditions</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['clear', 'overcast', 'light_rain', 'heavy_rain'] as WeatherType[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onSetWeather(w)}
                        className={`py-1.5 rounded capitalize font-semibold cursor-pointer ${
                          weather === w
                            ? 'bg-[#f4b806] text-neutral-950'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {w.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleScarcity}
                  className="w-full py-2 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 font-semibold border border-amber-500/30 cursor-pointer"
                >
                  {fuelScarcityActive ? 'End Lagos Fuel Scarcity Event' : 'Trigger Fuel Scarcity Event'}
                </button>
                  </>
                )}

                <div className="pt-3 border-t border-white/10 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSaveNow();
                      setFeedback('Career saved to IndexedDB & local storage.');
                    }}
                    className="flex-1 py-2 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    Save Career Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetCareer();
                      onClose();
                    }}
                    className="px-4 py-2 rounded bg-red-900/80 hover:bg-red-800 text-red-100 font-semibold cursor-pointer"
                  >
                    Reset Career
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
