import React from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  Car,
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudRain,
  Dumbbell,
  Eye,
  Globe,
  GraduationCap,
  Heart,
  HeartHandshake,
  Landmark,
  MapPin,
  Pause,
  Radio,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Store,
  Sun,
  UserRound,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { getCityById } from '../contracts/cityCatalogue';
import {
  AraCarryPropId,
  AraEmoteId,
  AraExpressionId,
  CityId,
  DayNightCycleMode,
  EngineHudSnapshot,
  EnvironmentPresetId,
  InteriorType,
  Phase3HubTab,
  Phase4HubTab,
  Phase7HubTab,
  Phase8HubTab,
  Phase9HubTab,
  PhoneSectionTab,
  QuestDispatchTab,
  SharedSocialHubTab,
  VehicleSpawnConfig,
  WeatherCondition,
  WeatherMode,
} from '../contracts/types';
import type { BiographyPatch, Phase3ActionResult } from '@/lib/japa/phase3';
import type {
  ConsentBoundaryPatch,
  Phase4ActionResult,
  RelationshipStage,
  SocialInteractionKind,
} from '@/lib/japa/phase4';
import type {
  LocationShareScope,
  Phase5ActionResult,
  PresenceStatus,
} from '@/lib/japa/phase5';
import type { Phase6ActionResult, SharedEventCategory } from '@/lib/japa/phase6';
import type { FeedbackCategory, GraphicsQualityTier, ProductionSettings } from '@/lib/japa/phase9';
import { computeTimeOfDayState } from '../sim/interactionSystem';
import { CharacterPanel } from './CharacterPanel';
import { ConsequencesPanel } from './ConsequencesPanel';
import { DailyLifeMenuModal } from './DailyLifeMenuModal';
import { EnvironmentPanel } from './EnvironmentPanel';
import { HudMinimap } from './HudMinimap';
import { IdentityCareerPanel } from './IdentityCareerPanel';
import { JapaPhonePanel } from './JapaPhonePanel';
import { ProductionPanel } from './ProductionPanel';
import { QuestDispatchPanel } from './QuestDispatchPanel';
import { QuestTrackerStrip } from './QuestTrackerStrip';
import { RelationshipsPanel } from './RelationshipsPanel';
import { SharedSocialPanel, SoftGiftRecipientOption } from './SharedSocialPanel';
import { VenturesPanel } from './VenturesPanel';
import { VitalsHud } from './VitalsHud';
import type { MinimapMode } from '../sim/minimapProjection';
import { TRC_QUEST_CATALOGUE } from '../sim/questDispatch';

function getShortVehicleLabel(v: VehicleSpawnConfig): string {
  const n = v.displayName.toLowerCase();
  if (n.includes('danfo')) return 'Danfo';
  if (n.includes('keke')) return 'Keke';
  if (n.includes('black cab')) return 'Black Cab';
  if (n.includes('red bus') || n.includes('route 38')) return 'Red Bus';
  if (n.includes('courier')) return 'Courier Bike';
  if (n.includes('muscle')) return 'Muscle';
  if (n.includes('cruiser') || v.profileId === 'dispatch_motorcycle') return 'Bike';
  if (v.profileId === 'urban_suv') return 'SUV';
  if (v.profileId === 'transit_bus') return 'Bus';
  return 'Sedan';
}

interface HudOverlayProps {
  hud: EngineHudSnapshot;
  muted: boolean;
  dockExpanded: boolean;
  vitalsOpen: boolean;
  identityHubTab: Phase3HubTab | null;
  relationshipsHubTab: Phase4HubTab | null;
  phoneTab: PhoneSectionTab | null;
  sharedHubTab: SharedSocialHubTab | null;
  venturesHubTab: Phase7HubTab | null;
  consequencesHubTab: Phase8HubTab | null;
  productionHubTab: Phase9HubTab | null;
  dispatchHubTab: QuestDispatchTab | null;
  envPanelOpen: boolean;
  charPanelOpen: boolean;
  minimapExpanded: boolean;
  minimapMode: MinimapMode;
  onToggleDock: () => void;
  onToggleVitals: () => void;
  onToggleMinimapExpanded: () => void;
  onToggleMinimapMode: () => void;
  onOpenIdentityHub: (tab: Phase3HubTab) => void;
  onCloseIdentityHub: () => void;
  onOpenRelationshipsHub: (tab: Phase4HubTab) => void;
  onCloseRelationshipsHub: () => void;
  onOpenPhone: (tab: PhoneSectionTab) => void;
  onClosePhone: () => void;
  onOpenSharedHub: (tab: SharedSocialHubTab) => void;
  onCloseSharedHub: () => void;
  onOpenVenturesHub: (tab: Phase7HubTab) => void;
  onCloseVenturesHub: () => void;
  onOpenConsequencesHub: (tab: Phase8HubTab) => void;
  onCloseConsequencesHub: () => void;
  onOpenProductionHub: (tab: Phase9HubTab) => void;
  onCloseProductionHub: () => void;
  onOpenDispatchHub: (tab: QuestDispatchTab) => void;
  onCloseDispatchHub: () => void;
  onAcceptAndTrackQuest: (questId: string) => void;
  onResolveQuestDecision: (questId: string, choiceId: string) => void;
  onNavigateQuestWaypoint: (questId?: string) => void;
  onTravelToCityDirect: (cityId: CityId) => void;
  onUpdateBiography: (patch: BiographyPatch) => Promise<Phase3ActionResult | null>;
  onEnrollCourse: (courseId: string) => Promise<Phase3ActionResult | null>;
  onStudySession: () => Promise<Phase3ActionResult | null>;
  onSitExam: (examId: string) => Promise<Phase3ActionResult | null>;
  onApplyJob: (jobId: string) => Promise<Phase3ActionResult | null>;
  onAcceptJob: (jobId: string) => Promise<Phase3ActionResult | null>;
  onResignJob: () => Promise<Phase3ActionResult | null>;
  onWorkShift: () => Promise<Phase3ActionResult | null>;
  onQuickCampus: () => void;
  onQuickPlaza: () => void;
  onSocialInteract: (
    subjectId: string,
    interactionKind: SocialInteractionKind,
    venueId?: string,
  ) => Promise<Phase4ActionResult | null>;
  onProposeStage: (
    subjectId: string,
    targetStage: RelationshipStage,
  ) => Promise<Phase4ActionResult | null>;
  onUpdateBoundaries: (patch: ConsentBoundaryPatch) => Promise<Phase4ActionResult | null>;
  onToggleBlockRelationship: (
    subjectId: string,
    blocked?: boolean,
  ) => Promise<Phase4ActionResult | null>;
  onReportRelationshipSubject: (
    subjectId: string,
    reason?: string,
  ) => Promise<Phase4ActionResult | null>;
  onUpdatePresence: (patch: {
    status?: PresenceStatus;
    discoverable?: boolean;
    locationSharing?: LocationShareScope;
    locationDurationMinutes?: number;
  }) => Promise<Phase5ActionResult | null>;
  onCheckinLobbyNode: (lobbyNodeLabel?: string) => Promise<Phase5ActionResult | null>;
  onIntroducePeer: (peerId: string) => Promise<Phase5ActionResult | null>;
  onExchangePeerContact: (peerId: string) => Promise<Phase5ActionResult | null>;
  onDeclinePeer: (peerId: string) => Promise<Phase5ActionResult | null>;
  onSendMessage: (
    contactId: string,
    body: string,
    kind?: 'text' | 'voice_note',
  ) => Promise<Phase5ActionResult | null>;
  onMarkThreadRead: (contactId: string) => Promise<Phase5ActionResult | null>;
  onSendInvitation: (
    contactId: string,
    title: string,
    venueLabel: string,
    note?: string,
  ) => Promise<Phase5ActionResult | null>;
  onRespondInvitation: (
    invitationId: string,
    response: 'accepted' | 'declined',
  ) => Promise<Phase5ActionResult | null>;
  onToggleMuteContact: (contactId: string) => Promise<Phase5ActionResult | null>;
  onToggleBlockContact: (contactId: string) => Promise<Phase5ActionResult | null>;
  onReportContact: (contactId: string, reason?: string) => Promise<Phase5ActionResult | null>;
  onHostSharedEvent: (payload: {
    title: string;
    venueLabel: string;
    category: SharedEventCategory;
    description: string;
    startsLabel?: string;
  }) => Promise<Phase6ActionResult | null>;
  onAttendSharedEvent: (eventId: string) => Promise<Phase6ActionResult | null>;
  onSendSoftGift: (
    giftId: string,
    recipientId: string,
    recipientName: string,
    note?: string,
  ) => Promise<Phase6ActionResult | null>;
  onToggleEnvPanel: () => void;
  onToggleCharPanel: () => void;
  onSelectCharacter: (presetOrUrl: string) => void;
  onSelectCarryProp: (carryProp: AraCarryPropId) => void;
  onSelectExpression: (expression: AraExpressionId) => void;
  onTriggerEmote: (emote: AraEmoteId) => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onOpenTravel: () => void;
  onPause: () => void;
  onPrimaryInteract: () => void;
  onSofaRest: () => void;
  onSelectDailyFood: (itemId: string) => void;
  onSelectDailyGym: (activityId: string) => void;
  onCloseDailyMenu: () => void;
  onQuickFitness: () => void;
  onSelectPreset: (presetId: EnvironmentPresetId) => void;
  onSetTimeOfDay: (hours: number) => void;
  onSetCycleMode: (mode: DayNightCycleMode) => void;
  onToggleDynamicWeather: () => void;
  onSetWeather: (weather: WeatherMode) => void;
  onToggleFog: () => void;
  onToggleHeatHaze: () => void;
  onSelectWeatherCondition: (condition: WeatherCondition) => void;
  onQuickDrive: (vehicleIndex?: number) => void;
  onQuickInterior: (type: InteriorType) => void;
  onExitInterior: () => void;
  onQuickVentures: () => void;
  onQuickCivic: () => void;
  // Phase 7 handlers
  onLeaseProperty: (propertyId: string) => void;
  onAcquireProperty: (propertyId: string) => void;
  onMaintainProperty: (propertyId: string) => void;
  onLaunchVenture: (ventureId: string) => void;
  onRunVentureCycle: (ventureId: string) => void;
  onHireStaff: (ventureId: string) => void;
  onApplyPermit: (targetCityId: CityId) => void;
  onRelocateCity: (targetCityId: CityId) => void;
  onSendRemittance: (channelId: string, recipientLabel: string, note: string) => void;
  // Phase 8 handlers
  onOpenCivicCase: (caseTemplateId: string) => void;
  onAttendHearing: (
    caseId: string,
    response: 'mediate_amicably' | 'submit_documentation' | 'accept_community_service',
  ) => void;
  onCompleteService: (serviceId: string) => void;
  onCompleteSafetyCourse: (courseId: string) => void;
  onAdvanceLifeStage: () => void;
  onUpdateLegacyPlan: (payload: {
    beneficiaryName: string;
    estateDirective: string;
    memorialNote: string;
  }) => void;
  onRetirePermanently: (confirmPermanent: boolean, note?: string) => void;
  onRecordCanonicalDeath: (confirmPermanent: boolean, note?: string) => void;
  // Phase 9 handlers
  onUpdateProductionSettings: (patch: {
    audioVolume?: number;
    audioMuted?: boolean;
    graphicsQuality?: GraphicsQualityTier;
    reducedMotion?: boolean;
    highContrast?: boolean;
    fontScale?: ProductionSettings['fontScale'];
    contentComfort?: Partial<ProductionSettings['contentComfort']>;
  }) => void;
  onSetTelemetryConsent: (consented: boolean) => void;
  onDismissTelemetryPrompt: () => void;
  onAcknowledgeNotice: (noticeId: string) => void;
  onToggleFollowWorldCharacter: (characterId: string) => void;
  onMeetWorldCharacter: (characterId: string) => void;
  onAdvanceWorldSim: () => void;
  onSubmitFeedback: (category: FeedbackCategory, summary: string) => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  muted,
  dockExpanded,
  vitalsOpen,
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
  minimapExpanded,
  minimapMode,
  onToggleDock,
  onToggleVitals,
  onToggleMinimapExpanded,
  onToggleMinimapMode,
  onOpenIdentityHub,
  onCloseIdentityHub,
  onOpenRelationshipsHub,
  onCloseRelationshipsHub,
  onOpenPhone,
  onClosePhone,
  onOpenSharedHub,
  onCloseSharedHub,
  onOpenVenturesHub,
  onCloseVenturesHub,
  onOpenConsequencesHub,
  onCloseConsequencesHub,
  onOpenProductionHub,
  onCloseProductionHub,
  onOpenDispatchHub,
  onCloseDispatchHub,
  onAcceptAndTrackQuest,
  onResolveQuestDecision,
  onNavigateQuestWaypoint,
  onTravelToCityDirect,
  onUpdateBiography,
  onEnrollCourse,
  onStudySession,
  onSitExam,
  onApplyJob,
  onAcceptJob,
  onResignJob,
  onWorkShift,
  onQuickCampus,
  onQuickPlaza,
  onSocialInteract,
  onProposeStage,
  onUpdateBoundaries,
  onToggleBlockRelationship,
  onReportRelationshipSubject,
  onUpdatePresence,
  onCheckinLobbyNode,
  onIntroducePeer,
  onExchangePeerContact,
  onDeclinePeer,
  onSendMessage,
  onMarkThreadRead,
  onSendInvitation,
  onRespondInvitation,
  onToggleMuteContact,
  onToggleBlockContact,
  onReportContact,
  onHostSharedEvent,
  onAttendSharedEvent,
  onSendSoftGift,
  onToggleEnvPanel,
  onToggleCharPanel,
  onSelectCharacter,
  onSelectCarryProp,
  onSelectExpression,
  onTriggerEmote,
  onToggleMute,
  onCycleCamera,
  onOpenTravel,
  onPause,
  onPrimaryInteract,
  onSofaRest,
  onSelectDailyFood,
  onSelectDailyGym,
  onCloseDailyMenu,
  onQuickFitness,
  onSelectPreset,
  onSetTimeOfDay,
  onSetCycleMode,
  onToggleDynamicWeather,
  onSetWeather,
  onToggleFog,
  onToggleHeatHaze,
  onSelectWeatherCondition,
  onQuickDrive,
  onQuickInterior,
  onExitInterior,
  onQuickVentures,
  onQuickCivic,
  onLeaseProperty,
  onAcquireProperty,
  onMaintainProperty,
  onLaunchVenture,
  onRunVentureCycle,
  onHireStaff,
  onApplyPermit,
  onRelocateCity,
  onSendRemittance,
  onOpenCivicCase,
  onAttendHearing,
  onCompleteService,
  onCompleteSafetyCourse,
  onAdvanceLifeStage,
  onUpdateLegacyPlan,
  onRetirePermanently,
  onRecordCanonicalDeath,
  onUpdateProductionSettings,
  onSetTelemetryConsent,
  onDismissTelemetryPrompt,
  onAcknowledgeNotice,
  onToggleFollowWorldCharacter,
  onMeetWorldCharacter,
  onAdvanceWorldSim,
  onSubmitFeedback,
}) => {
  const tod = computeTimeOfDayState(hud.timeOfDay);
  const cityVehicles = getCityById(hud.cityId)?.vehicles ?? [];
  const anyHubOpen = Boolean(
    identityHubTab ||
      relationshipsHubTab ||
      phoneTab ||
      sharedHubTab ||
      venturesHubTab ||
      consequencesHubTab ||
      productionHubTab ||
      dispatchHubTab,
  );
  const completedQuestCount = Object.values(hud.questDispatchState.records).filter(
    (r) => r.status === 'completed',
  ).length;
  const activeQuestCount = Object.values(hud.questDispatchState.records).filter(
    (r) => r.status === 'active',
  ).length;
  const phoneAlerts = hud.social.unreadMessageCount + hud.social.pendingInvitationCount;

  const softGiftRecipients: SoftGiftRecipientOption[] = React.useMemo(() => {
    const map = new Map<string, SoftGiftRecipientOption>();
    for (const bond of hud.relationshipsState.bonds) {
      if (!bond.blocked) {
        map.set(bond.subjectId, { id: bond.subjectId, name: bond.displayName, cityId: bond.cityId });
      }
    }
    for (const contact of hud.socialState.contacts) {
      if (!contact.blocked && !map.has(contact.contactId)) {
        map.set(contact.contactId, {
          id: contact.contactId,
          name: contact.displayName,
          cityId: contact.cityId,
        });
      }
    }
    return [...map.values()].sort(
      (a, b) => (a.cityId === hud.cityId ? -1 : 0) - (b.cityId === hud.cityId ? -1 : 0),
    );
  }, [hud.relationshipsState.bonds, hud.socialState.contacts, hud.cityId]);

  const interactPromptText = hud.activeVehicleName
    ? `Exit ${hud.activeVehicleName}`
    : hud.pose === 'sit'
      ? 'Stand Up'
      : hud.pose === 'sleep'
        ? 'Wake Up'
        : hud.nearbyInteractable
          ? `${hud.nearbyInteractable.actionVerb} · ${hud.nearbyInteractable.label}`
          : null;

  const atmosphereSummary = hud.activeInteriorName
    ? hud.activeInteriorName
    : [
        hud.dayPhaseLabel,
        hud.weatherCondition !== 'clear' ? hud.weatherConditionLabel : null,
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top Perimeter Row: Location Cluster (Left) + Utility Icons (Right) */}
      <div className="absolute inset-x-4 top-4 sm:inset-x-5 sm:top-5 flex items-start justify-between gap-4">
        {/* Top-Left Location & Live Vitals Column */}
        <div className="flex flex-col items-start gap-2">
          <div
            className="px-3.5 py-2.5 rounded-md border border-white/12 pointer-events-auto"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <div className="flex items-baseline gap-2.5">
              <span className="font-display font-semibold text-base tracking-tight text-[#f5f2eb] whitespace-nowrap">
                {hud.cityName}
              </span>
              <span className="text-xs text-[#b8b3a6] whitespace-nowrap">{hud.districtName}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-[#c7c2b5] font-mono-num">
              <span>{tod.formattedClock}</span>
              <span aria-hidden="true">·</span>
              <span>{atmosphereSummary}</span>
              {hud.activeVehicleName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#e8ae54] font-semibold">
                    {hud.speedKmh} km/h [{hud.gearLabel}]
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="japa-identity-strip"
            onClick={(e) => {
              e.currentTarget.blur();
              if (identityHubTab) {
                onCloseIdentityHub();
              } else {
                onOpenIdentityHub('overview');
              }
            }}
            className={`${anyHubOpen ? 'hidden md:block' : 'block'} w-[232px] text-left px-3 py-2 rounded-md border border-white/12 hover:border-[#d99b43] pointer-events-auto transition-colors cursor-pointer`}
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[#f5f2eb] truncate">
                {hud.identity.preferredName}
              </span>
              <span className="font-mono-num text-[10px] text-[#e5b25b] shrink-0">
                Stand. {hud.identity.careerStanding}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#b8b3a6] truncate">
              {hud.identity.activeJobTitle
                ? hud.identity.activeJobTitle
                : hud.identity.activeCourseName
                  ? `${hud.identity.activeCourseName} (${hud.identity.courseProgress}%)`
                  : `${hud.identity.earnedCredentialCount} credential(s) · Open Career`}
            </div>
          </button>

          {/* Compact Emotion & Soft Favor Strip (strictly Favor, never Coin/wallet) */}
          <div
            data-testid="japa-emotion-favor-strip"
            className={`${anyHubOpen ? 'hidden md:grid' : 'grid'} w-[232px] rounded-md border border-white/12 pointer-events-auto grid-cols-2 divide-x divide-white/10 overflow-hidden`}
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-emotion-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                if (relationshipsHubTab) {
                  onCloseRelationshipsHub();
                } else {
                  onOpenRelationshipsHub('emotions');
                }
              }}
              className="px-2.5 py-1.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#a59f92] truncate">
                {hud.relationships.dominantMoodLabel}
              </div>
              <div className="font-mono-num text-[11px] text-[#f5f2eb] truncate">
                Trust {Math.round(hud.relationships.emotions.trust)}
              </div>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-favor-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                if (sharedHubTab) {
                  onCloseSharedHub();
                } else {
                  onOpenSharedHub('events');
                }
              }}
              className="px-2.5 py-1.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <div className="text-[10px] uppercase tracking-[0.1em] text-[#a59f92]">
                Social Favor
              </div>
              <div className="font-mono-num text-[11px] font-semibold text-[#e6b15c] truncate">
                {hud.shared.favorBalance} {hud.shared.favorLabel}
              </div>
            </button>
          </div>

          {/* Compact Life-Stage & Venture Equity Strip (Phase 7 & 8 HUD slices) */}
          <div
            data-testid="japa-lifestage-ventures-strip"
            className={`${anyHubOpen ? 'hidden md:grid' : 'grid'} w-[232px] rounded-md border border-white/12 pointer-events-auto grid-cols-2 divide-x divide-white/10 overflow-hidden`}
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-lifestage-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                if (consequencesHubTab) {
                  onCloseConsequencesHub();
                } else {
                  onOpenConsequencesHub('legacy');
                }
              }}
              className="px-2 py-1.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <div className="text-[10px] uppercase tracking-[0.09em] text-[#a59f92] truncate">
                {hud.consequences.lifeStageLabel}
              </div>
              <div className="font-mono-num text-[10.5px] text-[#f5f2eb] whitespace-nowrap">
                {hud.consequences.ageYears}y · Civ {hud.consequences.civicStanding}
              </div>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-ventures-strip-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                if (venturesHubTab) {
                  onCloseVenturesHub();
                } else {
                  onOpenVenturesHub('properties');
                }
              }}
              className="px-2 py-1.5 text-left hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <div className="text-[10px] uppercase tracking-[0.09em] text-[#a59f92] truncate">
                Ventures
              </div>
              <div className="font-mono-num text-[10.5px] font-semibold text-[#e6b15c] whitespace-nowrap">
                {hud.ventures.ventureEquity} Eq · {hud.ventures.supportUnits} Sup
              </div>
            </button>
          </div>

          {vitalsOpen && (
            <div className={anyHubOpen ? 'hidden md:block' : 'block'}>
              <VitalsHud vitalsSlice={hud.vitals} />
            </div>
          )}
        </div>

        {/* Top-Right Utility Row + Real-Time District Minimap Column */}
        <div className="flex flex-col items-end gap-2">
        <div
          className={`${anyHubOpen ? 'hidden md:flex' : 'flex'} items-center justify-end flex-wrap gap-1 sm:gap-1.5 pointer-events-auto max-w-[160px] sm:max-w-none`}
        >
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-dispatch-btn"
            aria-expanded={Boolean(dispatchHubTab)}
            aria-label="Open TRC Storyline Dispatch Hub"
            title="TRC Storyline Dispatch (Q)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (dispatchHubTab) {
                onCloseDispatchHub();
              } else {
                onOpenDispatchHub(hud.activeQuest?.isDecisionReady ? 'active' : 'dispatches');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              dispatchHubTab || hud.activeQuest?.isDecisionReady
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor:
                dispatchHubTab || hud.activeQuest?.isDecisionReady
                  ? 'rgba(34, 28, 20, 0.92)'
                  : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Radio className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Dispatch</span>
            {activeQuestCount > 0 && (
              <span className="font-mono-num text-[11px] font-semibold text-[#e6b15c]">
                {activeQuestCount}
              </span>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-expanded={Boolean(identityHubTab)}
            aria-label="Open Identity, Education and Career Hub"
            title="Identity, Education & Career (J)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (identityHubTab) {
                onCloseIdentityHub();
              } else {
                onOpenIdentityHub('overview');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              identityHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: identityHubTab ? 'rgba(34, 28, 20, 0.92)' : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Briefcase className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Career</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-bonds-btn"
            aria-expanded={Boolean(relationshipsHubTab)}
            aria-label="Open Relationships, Emotions and Boundaries Hub"
            title="Bonds & Emotions (B)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (relationshipsHubTab) {
                onCloseRelationshipsHub();
              } else {
                onOpenRelationshipsHub('bonds');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              relationshipsHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: relationshipsHubTab
                ? 'rgba(34, 28, 20, 0.92)'
                : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Heart className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Bonds</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-phone-btn"
            aria-expanded={Boolean(phoneTab)}
            aria-label="Open In-World JAPA Phone"
            title="JAPA Phone (K)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (phoneTab) {
                onClosePhone();
              } else {
                onOpenPhone('contacts');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              phoneTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: phoneTab ? 'rgba(34, 28, 20, 0.92)' : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Smartphone className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Phone</span>
            {phoneAlerts > 0 && (
              <span className="font-mono-num text-[11px] font-semibold text-[#e6b15c]">
                {phoneAlerts}
              </span>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-shared-btn"
            aria-expanded={Boolean(sharedHubTab)}
            aria-label="Open Shared Events, Soft Gifts and Favor Ledger"
            title="Shared Events & Favor (G)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (sharedHubTab) {
                onCloseSharedHub();
              } else {
                onOpenSharedHub('events');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              sharedHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: sharedHubTab
                ? 'rgba(34, 28, 20, 0.92)'
                : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <HeartHandshake className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Shared</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-ventures-btn"
            aria-expanded={Boolean(venturesHubTab)}
            aria-label="Open Property, Ventures and Migration Terminal"
            title="Ventures, Property & Migration (U)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (venturesHubTab) {
                onCloseVenturesHub();
              } else {
                onOpenVenturesHub('properties');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              venturesHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: venturesHubTab
                ? 'rgba(34, 28, 20, 0.92)'
                : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Store className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Ventures</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-civic-btn"
            aria-expanded={Boolean(consequencesHubTab)}
            aria-label="Open Civic Standing, Safety and Legacy Desk"
            title="Civic, Safety & Legacy (I)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (consequencesHubTab) {
                onCloseConsequencesHub();
              } else {
                onOpenConsequencesHub('civic');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              consequencesHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: consequencesHubTab
                ? 'rgba(34, 28, 20, 0.92)'
                : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Landmark className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Civic</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-settings-btn"
            aria-expanded={Boolean(productionHubTab)}
            aria-label="Open Settings, Notices, World Directory and Launch Readiness"
            title="Settings, Notices & Readiness (O)"
            onClick={(e) => {
              e.currentTarget.blur();
              if (productionHubTab) {
                onCloseProductionHub();
              } else {
                onOpenProductionHub('settings');
              }
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              productionHubTab
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{
              backgroundColor: productionHubTab
                ? 'rgba(34, 28, 20, 0.92)'
                : 'rgba(13, 16, 22, 0.84)',
            }}
          >
            <Settings className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden xl:inline">Settings</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-expanded={vitalsOpen}
            aria-label="Toggle daily vitals HUD"
            title="Daily Vitals (N)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleVitals();
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              vitalsOpen
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{ backgroundColor: vitalsOpen ? 'rgba(34, 28, 20, 0.92)' : 'rgba(13, 16, 22, 0.84)' }}
          >
            <Activity className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden 2xl:inline">Vitals</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-expanded={charPanelOpen}
            aria-label="Open character selector"
            title="Ara 3D Character (C)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCharPanel();
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              charPanelOpen
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{ backgroundColor: charPanelOpen ? 'rgba(34, 28, 20, 0.92)' : 'rgba(13, 16, 22, 0.84)' }}
          >
            <UserRound className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden 2xl:inline">Character</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-env-btn"
            aria-expanded={envPanelOpen}
            aria-label="Open environmental controls"
            title="Environment Controls (L)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleEnvPanel();
            }}
            className={`h-9 px-2 rounded-md border flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
              envPanelOpen
                ? 'border-[#d99b43] text-[#f7f4ec]'
                : 'border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white'
            }`}
            style={{ backgroundColor: envPanelOpen ? 'rgba(34, 28, 20, 0.92)' : 'rgba(13, 16, 22, 0.84)' }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden 2xl:inline">Environment</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Travel to another city"
            title="City Travel (T)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenTravel();
            }}
            className="h-9 px-2 rounded-md border border-white/12 text-[#ebe7de] hover:border-[#d99b43] hover:text-white flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <Globe className="w-3.5 h-3.5 text-[#d99b43]" />
            <span className="hidden 2xl:inline">Cities</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Cycle camera angle"
            title="Camera View (V)"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="w-9 h-9 rounded-md border border-white/12 text-[#ebe7de] hover:border-white/35 flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <Eye className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Toggle Audio (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 rounded-md border border-white/12 text-[#ebe7de] hover:border-white/35 flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#c26a5a]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause simulation"
            title="Pause (Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 rounded-md border border-white/12 text-[#ebe7de] hover:border-white/35 flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.84)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        <HudMinimap
          hud={hud}
          expanded={minimapExpanded}
          mode={minimapMode}
          hiddenByHub={anyHubOpen}
          onToggleExpanded={onToggleMinimapExpanded}
          onToggleMode={onToggleMinimapMode}
        />

        <QuestTrackerStrip
          activeQuest={hud.activeQuest}
          completedCount={completedQuestCount}
          totalCount={TRC_QUEST_CATALOGUE.length}
          hiddenByHub={anyHubOpen}
          onOpenDispatchHub={onOpenDispatchHub}
          onNavigateWaypoint={() => onNavigateQuestWaypoint()}
        />
        </div>
      </div>

      {/* Bottom Center Stack: Toast + Contextual [E] Prompt + Environment Panel + Collapsible Control Dock */}
      <div className="absolute inset-x-4 bottom-4 sm:inset-x-5 sm:bottom-5 flex flex-col items-center gap-2">
        {hud.toastMessage && (
          <div
            role="status"
            className="px-4 py-2 rounded-md border border-[#d99b43]/40 text-xs sm:text-sm text-[#f4efe4] max-w-lg text-center"
            style={{ backgroundColor: 'rgba(15, 18, 25, 0.9)' }}
          >
            {hud.toastMessage}
          </div>
        )}

        {identityHubTab && (
          <IdentityCareerPanel
            cityId={hud.cityId}
            activeTab={identityHubTab}
            identityState={hud.identityState}
            onSelectTab={onOpenIdentityHub}
            onUpdateBiography={onUpdateBiography}
            onEnrollCourse={onEnrollCourse}
            onStudySession={onStudySession}
            onSitExam={onSitExam}
            onApplyJob={onApplyJob}
            onAcceptJob={onAcceptJob}
            onResignJob={onResignJob}
            onWorkShift={onWorkShift}
            onClose={onCloseIdentityHub}
          />
        )}

        {relationshipsHubTab && (
          <RelationshipsPanel
            cityId={hud.cityId}
            activeTab={relationshipsHubTab}
            dominantMoodLabel={hud.relationships.dominantMoodLabel}
            relationshipsState={hud.relationshipsState}
            onSelectTab={onOpenRelationshipsHub}
            onSocialInteract={onSocialInteract}
            onProposeStage={onProposeStage}
            onUpdateBoundaries={onUpdateBoundaries}
            onToggleBlock={onToggleBlockRelationship}
            onReportSubject={onReportRelationshipSubject}
            onClose={onCloseRelationshipsHub}
          />
        )}

        {phoneTab && (
          <JapaPhonePanel
            cityId={hud.cityId}
            activeTab={phoneTab}
            socialState={hud.socialState}
            authorityMode={hud.social.authorityMode}
            onSelectTab={onOpenPhone}
            onUpdatePresence={onUpdatePresence}
            onCheckinLobbyNode={onCheckinLobbyNode}
            onIntroducePeer={onIntroducePeer}
            onExchangePeerContact={onExchangePeerContact}
            onDeclinePeer={onDeclinePeer}
            onSendMessage={onSendMessage}
            onMarkThreadRead={onMarkThreadRead}
            onSendInvitation={onSendInvitation}
            onRespondInvitation={onRespondInvitation}
            onToggleMuteContact={onToggleMuteContact}
            onToggleBlockContact={onToggleBlockContact}
            onReportContact={onReportContact}
            onClose={onClosePhone}
          />
        )}

        {sharedHubTab && (
          <SharedSocialPanel
            cityId={hud.cityId}
            activeTab={sharedHubTab}
            sharedState={hud.sharedState}
            recipientOptions={softGiftRecipients}
            onSelectTab={onOpenSharedHub}
            onHostEvent={onHostSharedEvent}
            onAttendEvent={onAttendSharedEvent}
            onSendSoftGift={onSendSoftGift}
            onClose={onCloseSharedHub}
          />
        )}

        <VenturesPanel
          open={Boolean(venturesHubTab)}
          activeTab={venturesHubTab ?? 'properties'}
          onChangeTab={onOpenVenturesHub}
          onClose={onCloseVenturesHub}
          cityId={hud.cityId}
          cityName={hud.cityName}
          venturesState={hud.venturesState}
          careerStanding={hud.identity.careerStanding}
          credentialCount={hud.identity.earnedCredentialCount}
          favorBalance={hud.shared.favorBalance}
          onLeaseProperty={onLeaseProperty}
          onAcquireProperty={onAcquireProperty}
          onMaintainProperty={onMaintainProperty}
          onLaunchVenture={onLaunchVenture}
          onRunVentureCycle={onRunVentureCycle}
          onHireStaff={onHireStaff}
          onApplyPermit={onApplyPermit}
          onRelocateCity={onRelocateCity}
          onSendRemittance={onSendRemittance}
        />

        <ConsequencesPanel
          open={Boolean(consequencesHubTab)}
          activeTab={consequencesHubTab ?? 'civic'}
          onChangeTab={onOpenConsequencesHub}
          onClose={onCloseConsequencesHub}
          cityId={hud.cityId}
          cityName={hud.cityName}
          consequencesState={hud.consequencesState}
          onOpenCase={onOpenCivicCase}
          onAttendHearing={onAttendHearing}
          onCompleteService={onCompleteService}
          onCompleteSafetyCourse={onCompleteSafetyCourse}
          onAdvanceLifeStage={onAdvanceLifeStage}
          onUpdateLegacyPlan={onUpdateLegacyPlan}
          onRetirePermanently={onRetirePermanently}
          onRecordCanonicalDeath={onRecordCanonicalDeath}
        />

        <ProductionPanel
          open={Boolean(productionHubTab)}
          activeTab={productionHubTab ?? 'settings'}
          onChangeTab={onOpenProductionHub}
          onClose={onCloseProductionHub}
          cityId={hud.cityId}
          cityName={hud.cityName}
          productionState={hud.productionState}
          diagnostics={{
            araLoadedCount: hud.araLoadedCount,
            araTotalCount: hud.araTotalCount,
            araVehiclesLoaded: hud.araVehiclesLoaded,
            araVehiclesTotal: hud.araVehiclesTotal,
            worldModelsLoaded: hud.worldModelsLoaded,
            worldModelsTotal: hud.worldModelsTotal,
            authoritySummary:
              hud.production.authorityMode === 'trc_authoritative'
                ? 'TRC Authoritative'
                : 'Local Predictive (TRC-Ready)',
          }}
          onUpdateSettings={onUpdateProductionSettings}
          onSetTelemetryConsent={onSetTelemetryConsent}
          onDismissTelemetryPrompt={onDismissTelemetryPrompt}
          onAcknowledgeNotice={onAcknowledgeNotice}
          onToggleFollowCharacter={onToggleFollowWorldCharacter}
          onMeetWorldCharacter={onMeetWorldCharacter}
          onAdvanceWorldSim={onAdvanceWorldSim}
          onSubmitFeedback={onSubmitFeedback}
        />

        {dispatchHubTab && (
          <QuestDispatchPanel
            cityId={hud.cityId}
            activeTab={dispatchHubTab}
            dispatchState={hud.questDispatchState}
            activeQuest={hud.activeQuest}
            onSelectTab={onOpenDispatchHub}
            onAcceptAndTrack={onAcceptAndTrackQuest}
            onResolveDecision={onResolveQuestDecision}
            onNavigateQuestWaypoint={(qId) => {
              onCloseDispatchHub();
              onNavigateQuestWaypoint(qId);
            }}
            onTravelToCity={(targetCity) => {
              onCloseDispatchHub();
              onTravelToCityDirect(targetCity);
            }}
            onClose={onCloseDispatchHub}
          />
        )}

        {!anyHubOpen && hud.activeDailyLifeMenu && (
          <DailyLifeMenuModal
            menu={hud.activeDailyLifeMenu}
            cityId={hud.cityId}
            vitals={hud.vitals.vitals}
            onSelectFood={onSelectDailyFood}
            onSelectGym={onSelectDailyGym}
            onClose={onCloseDailyMenu}
          />
        )}

        {!anyHubOpen && !hud.activeDailyLifeMenu && interactPromptText && (
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPrimaryInteract();
              }}
              className="px-4 py-2 rounded-md border border-[#d99b43] text-sm font-medium text-[#f7f4ec] hover:bg-[#2a2216] flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
              style={{ backgroundColor: 'rgba(18, 19, 24, 0.92)' }}
            >
              <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-[#d99b43] text-[#111317]">
                E
              </span>
              <span>{interactPromptText}</span>
            </button>

            {hud.pose === 'sit' && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSofaRest();
                }}
                className="px-3.5 py-2 rounded-md border border-white/20 text-xs sm:text-sm font-medium text-[#f2eee5] hover:border-[#d99b43] hover:bg-[#2a2216] cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: 'rgba(18, 19, 24, 0.92)' }}
              >
                Rest (+Energy)
              </button>
            )}
          </div>
        )}

        {charPanelOpen && (
          <CharacterPanel
            activePreset={hud.playerAvatarPreset}
            activeAvatarName={hud.playerAvatarName}
            avatarSource={hud.playerAvatarSource}
            activeCarryProp={hud.playerCarryProp}
            activeExpression={hud.playerExpression}
            activePose={hud.pose}
            araLoadedCount={hud.araLoadedCount}
            araTotalCount={hud.araTotalCount}
            araVehiclesLoaded={hud.araVehiclesLoaded}
            araVehiclesTotal={hud.araVehiclesTotal}
            onSelectCharacter={onSelectCharacter}
            onSelectCarryProp={onSelectCarryProp}
            onSelectExpression={onSelectExpression}
            onTriggerEmote={onTriggerEmote}
            onClose={onToggleCharPanel}
          />
        )}

        {envPanelOpen && (
          <EnvironmentPanel
            timeOfDay={hud.timeOfDay}
            dayPhaseLabel={hud.dayPhaseLabel}
            dayNightCycleMode={hud.dayNightCycleMode}
            dynamicWeatherEnabled={hud.dynamicWeatherEnabled}
            weather={hud.weather}
            fogEnabled={hud.fogEnabled}
            heatHazeEnabled={hud.heatHazeEnabled}
            weatherCondition={hud.weatherCondition}
            weatherConditionLabel={hud.weatherConditionLabel}
            isIndoors={Boolean(hud.activeInteriorName)}
            onSelectPreset={onSelectPreset}
            onSetTimeOfDay={onSetTimeOfDay}
            onSetCycleMode={onSetCycleMode}
            onToggleDynamicWeather={onToggleDynamicWeather}
            onToggleRain={() => onSetWeather(hud.weather === 'clear' ? 'rain' : 'clear')}
            onToggleFog={onToggleFog}
            onToggleHeatHaze={onToggleHeatHaze}
            onSelectWeatherCondition={onSelectWeatherCondition}
            onClose={onToggleEnvPanel}
          />
        )}

        {/* Collapsible Bottom Control Dock (Cinema / Zen toggle) */}
        <div className="pointer-events-auto flex flex-col items-center">
          <button
            type="button"
            tabIndex={-1}
            aria-expanded={dockExpanded}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDock();
            }}
            className="px-3 py-1 rounded-t-md border border-b-0 border-white/12 text-[11px] text-[#c7c2b6] hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'rgba(13, 16, 22, 0.86)' }}
          >
            {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{dockExpanded ? 'Hide Controls' : 'Show Controls'}</span>
          </button>

          {dockExpanded && (
            <div
              className="px-3 py-2 rounded-md border border-white/12 flex flex-wrap items-center justify-center gap-2 max-w-[94vw]"
              style={{ backgroundColor: 'rgba(13, 16, 22, 0.9)' }}
            >
              {/* Quick Lighting Presets */}
              <div className="flex items-center gap-1 pr-2 border-r border-white/12">
                <Sun className="w-3.5 h-3.5 text-[#d99b43] mr-1 shrink-0" />
                {(
                  [
                    { id: 'golden_hour', label: 'Sunset', h: 18.25, testId: 'dock-preset-sunset' },
                    { id: 'midnight', label: 'Midnight', h: 0.0, testId: 'dock-preset-midnight' },
                    { id: 'midday', label: 'Midday', h: 12.5, testId: 'dock-preset-midday' },
                  ] as const
                ).map((preset) => {
                  const diff = Math.abs(hud.timeOfDay - preset.h);
                  const active = Math.min(diff, 24 - diff) < 0.75;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={preset.testId}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectPreset(preset.id);
                      }}
                      className={`px-2 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#d99b43] text-[#111317] font-semibold'
                          : 'text-[#cfc9bc] hover:text-white hover:bg-white/8'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Regional Weather Quick Toggles (Storm/Rain, Fog, Heat Haze) */}
              <div className="flex items-center gap-1 pr-2 border-r border-white/12">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="dock-rain-btn"
                  aria-pressed={hud.weather === 'rain'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSetWeather(hud.weather === 'clear' ? 'rain' : 'clear');
                  }}
                  className={`px-2 py-1 text-xs rounded flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    hud.weather === 'rain'
                      ? 'bg-[#2c4e6e] text-white font-medium'
                      : 'text-[#cfc9bc] hover:text-white hover:bg-white/8'
                  }`}
                >
                  <CloudRain className="w-3.5 h-3.5" />
                  <span>{hud.cityId === 'lagos' ? 'Storm' : 'Rain'}</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="dock-fog-btn"
                  aria-pressed={hud.fogEnabled}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFog();
                  }}
                  className={`px-2 py-1 text-xs rounded flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    hud.fogEnabled
                      ? 'bg-[#3b4656] text-white font-medium'
                      : 'text-[#cfc9bc] hover:text-white hover:bg-white/8'
                  }`}
                >
                  <CloudFog className="w-3.5 h-3.5" />
                  <span>Fog</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="dock-haze-btn"
                  aria-pressed={hud.heatHazeEnabled}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleHeatHaze();
                  }}
                  className={`px-2 py-1 text-xs rounded flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    hud.heatHazeEnabled
                      ? 'bg-[#6b431f] text-white font-medium'
                      : 'text-[#cfc9bc] hover:text-white hover:bg-white/8'
                  }`}
                >
                  <Waves className="w-3.5 h-3.5" />
                  <span>Haze</span>
                </button>
              </div>

              {/* Direct Vehicle & Interior Inspection Shortcuts */}
              <div className="flex flex-wrap items-center justify-center gap-1">
                {hud.activeVehicleName ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onPrimaryInteract();
                    }}
                    className="px-2.5 py-1 text-xs rounded bg-[#d99b43] text-[#111317] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Car className="w-3.5 h-3.5" />
                    <span>Exit Vehicle</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-1 sm:pr-2 sm:border-r sm:border-white/12">
                    <Car className="w-3.5 h-3.5 text-[#d99b43] mr-0.5 shrink-0" />
                    {cityVehicles.map((veh, idx) => (
                      <button
                        key={veh.vehicleId}
                        type="button"
                        tabIndex={-1}
                        title={`Drive ${veh.displayName}`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onQuickDrive(idx);
                        }}
                        className="px-2 py-1 text-xs rounded text-[#cfc9bc] hover:text-white hover:bg-white/8 cursor-pointer whitespace-nowrap"
                      >
                        {getShortVehicleLabel(veh)}
                      </button>
                    ))}
                  </div>
                )}

                {hud.activeInteriorName ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onExitInterior();
                    }}
                    className="px-2.5 py-1 text-xs rounded bg-[#d99b43] text-[#111317] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Exit to Street</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickInterior('residence');
                      }}
                      className="px-2 py-1 text-xs rounded text-[#cfc9bc] hover:text-white hover:bg-white/8 cursor-pointer whitespace-nowrap"
                    >
                      Residence
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickInterior('cafe_shop');
                      }}
                      className="px-2 py-1 text-xs rounded text-[#cfc9bc] hover:text-white hover:bg-white/8 cursor-pointer whitespace-nowrap"
                    >
                      Café
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickInterior('office');
                      }}
                      className="px-2 py-1 text-xs rounded text-[#cfc9bc] hover:text-white hover:bg-white/8 cursor-pointer whitespace-nowrap"
                    >
                      Office
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      title="Visit district outdoor fitness & park workout station"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickFitness();
                      }}
                      className="px-2 py-1 text-xs rounded text-[#e5be78] hover:text-white hover:bg-white/8 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Dumbbell className="w-3.5 h-3.5" />
                      <span>Fitness</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      title="Visit district school course board & accredited exam kiosk"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickCampus();
                      }}
                      className="px-2 py-1 text-xs rounded text-[#e5be78] hover:text-white hover:bg-white/8 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>Campus</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="dock-plaza-btn"
                      title="Visit district Plaza Social Board & Presence Lobby Node"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickPlaza();
                      }}
                      className="px-2 py-1 text-xs rounded text-[#e5be78] hover:text-white hover:bg-white/8 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Plaza</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="dock-ventures-btn"
                      title="Visit district Property Board, Venture Counter & Travel Terminal"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickVentures();
                      }}
                      className="px-2 py-1 text-xs rounded text-[#e5be78] hover:text-white hover:bg-white/8 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Ventures</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      data-testid="dock-civic-btn"
                      title="Visit district Civic Desk, Safety Kiosk & Legacy Pavilion"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onQuickCivic();
                      }}
                      className="px-2 py-1 text-xs rounded text-[#e5be78] hover:text-white hover:bg-white/8 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Landmark className="w-3.5 h-3.5" />
                      <span>Civic</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

