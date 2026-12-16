import { CityId, InteriorType } from '../contracts/types';

export type QuestDispatchTab = 'dispatches' | 'active' | 'chronicle';
export type QuestArcCategory = 'storyline' | 'district' | 'community';
export type QuestStatus = 'available' | 'active' | 'completed';

export type QuestObjectiveKind =
  | 'enter_interior'
  | 'board_vehicle'
  | 'greet_npc'
  | 'visit_location'
  | 'decision';

export interface QuestWaypoint {
  x: number;
  z: number;
  label: string;
  interiorType?: InteriorType;
  vehicleProfileOrId?: string;
  npcId?: string;
}

export interface QuestDecisionOption {
  choiceId: string;
  label: string;
  consequenceHint: string;
  outcomeSummary: string;
  favorDelta: number;
  standingDelta: number;
  civicDelta: number;
}

export interface QuestStepDefinition {
  stepId: string;
  title: string;
  instruction: string;
  kind: QuestObjectiveKind;
  waypoint?: QuestWaypoint;
  targetInteriorType?: InteriorType;
  targetVehicleIds?: string[];
  targetNpcId?: string;
  arrivalRadius?: number;
  decisionPrompt?: string;
  decisionOptions?: QuestDecisionOption[];
}

export interface QuestDispatchDefinition {
  questId: string;
  cityId: CityId;
  chapterCode: string;
  title: string;
  category: QuestArcCategory;
  senderName: string;
  senderRole: string;
  briefing: string;
  rewardSummary: string;
  baseFavorReward: number;
  baseStandingReward: number;
  steps: QuestStepDefinition[];
}

export interface QuestProgressRecord {
  questId: string;
  status: QuestStatus;
  currentStepIndex: number;
  completedStepIds: string[];
  chosenDecisionId?: string;
  chosenDecisionLabel?: string;
  outcomeSummary?: string;
  acceptedAtIso?: string;
  completedAtIso?: string;
}

export interface QuestChronicleEntry {
  entryId: string;
  questId: string;
  cityId: CityId;
  title: string;
  senderName: string;
  choiceLabel: string;
  outcomeSummary: string;
  favorAwarded: number;
  standingAwarded: number;
  civicAwarded: number;
  timestampIso: string;
}

export interface QuestDispatchState {
  schemaVersion: 1;
  characterId: string;
  trackedQuestId: string | null;
  records: Record<string, QuestProgressRecord>;
  chronicle: QuestChronicleEntry[];
  totalFavorEarned: number;
  totalStandingEarned: number;
  totalCivicEarned: number;
}

export type WorldQuestEvent =
  | { type: 'enter_interior'; cityId: CityId; interiorType: InteriorType; buildingName: string }
  | { type: 'board_vehicle'; cityId: CityId; vehicleId: string; displayName: string }
  | { type: 'greet_npc'; cityId: CityId; npcId: string; npcName: string }
  | { type: 'player_position'; cityId: CityId; x: number; z: number; isIndoors: boolean };

export interface QuestAdvanceResult {
  state: QuestDispatchState;
  changed: boolean;
  toastMessage: string | null;
  completedQuestId: string | null;
  favorDelta: number;
  standingDelta: number;
  civicDelta: number;
}

export interface ActiveQuestHudSummary {
  questId: string;
  cityId: CityId;
  chapterCode: string;
  title: string;
  senderName: string;
  stepIndex: number;
  totalSteps: number;
  stepTitle: string;
  stepInstruction: string;
  stepKind: QuestObjectiveKind;
  isDecisionReady: boolean;
  waypoint: QuestWaypoint | null;
  distanceMeters: number | null;
}

export const TRC_QUEST_CATALOGUE: QuestDispatchDefinition[] = [
  // =========================================================================
  // LAGOS — Victoria Island Crescent
  // =========================================================================
  {
    questId: 'trc_lagos_ekobrief',
    cityId: 'lagos',
    chapterCode: 'ARC 01 · LAGOS',
    title: 'Corridor Charter: Eko Maritime Brief',
    category: 'storyline',
    senderName: 'Adaora Nwosu',
    senderRole: 'TRC Lagos Trade Liaison · Fintech Lead',
    briefing:
      'The Remnant Clan is coordinating a diaspora commerce register between Victoria Island, Shoreditch, and Midtown Atlanta. Collect the harbour brief at Eko Maritime Trade Hub, inspect the crescent transit lane, and sign off on the reporting posture.',
    rewardSummary: '+14 Social Favor · +8 Career Standing',
    baseFavorReward: 10,
    baseStandingReward: 6,
    steps: [
      {
        stepId: 'lagos_eko_visit_office',
        title: 'Collect Maritime Brief',
        instruction: 'Enter Eko Maritime Trade Hub on the west avenue.',
        kind: 'enter_interior',
        targetInteriorType: 'office',
        waypoint: {
          x: -12.6,
          z: -15,
          label: 'Eko Maritime Trade Hub',
          interiorType: 'office',
        },
      },
      {
        stepId: 'lagos_eko_board_transit',
        title: 'Inspect Crescent Transit Lane',
        instruction: 'Board the Lagos Danfo Commuter, Keke Napep, or City Sedan.',
        kind: 'board_vehicle',
        targetVehicleIds: ['lagos_danfo_01', 'lagos_keke_01', 'lagos_sedan_01'],
        waypoint: {
          x: 5.1,
          z: -6,
          label: 'Lagos Danfo Commuter',
          vehicleProfileOrId: 'lagos_danfo_01',
        },
      },
      {
        stepId: 'lagos_eko_decision',
        title: 'Sign TRC Corridor Posture',
        instruction: 'Open TRC Dispatch to choose how to record the harbour manifest variance.',
        kind: 'decision',
        decisionPrompt:
          'Eko Maritime flagged an informal customs surcharge on three diaspora shipments. How should TRC log this in the Lagos–London charter?',
        decisionOptions: [
          {
            choiceId: 'transparent_audit',
            label: 'File a Transparent Audit Note',
            consequenceHint: 'Favors civic accountability and long-term institutional trust.',
            outcomeSummary:
              'Logged an open compliance addendum in the TRC Lagos register; municipal partners commended the transparency.',
            favorDelta: 4,
            standingDelta: 2,
            civicDelta: 5,
          },
          {
            choiceId: 'quiet_mediator',
            label: 'Mediate via Adaora’s Fintech Circle',
            consequenceHint: 'Preserves rapid shipment momentum and deepens local business rapport.',
            outcomeSummary:
              'Resolved the variance through private trade mediation, keeping diaspora goods moving on schedule.',
            favorDelta: 7,
            standingDelta: 4,
            civicDelta: 1,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_lagos_relay',
    cityId: 'lagos',
    chapterCode: 'DISPATCH · LAGOS',
    title: 'Victoria Island Express Relay',
    category: 'district',
    senderName: 'Tunde Balogun',
    senderRole: 'Logistics Dispatch Rider',
    briefing:
      'A sealed cultural exchange packet bound for London arrived early on the east promenade. Deliver it to Buka & Espresso Corner before evening traffic peaks.',
    rewardSummary: '+10 Social Favor · +5 Career Standing',
    baseFavorReward: 6,
    baseStandingReward: 3,
    steps: [
      {
        stepId: 'lagos_relay_cafe',
        title: 'Deliver Packet to Café Counter',
        instruction: 'Enter Buka & Espresso Corner on the east promenade.',
        kind: 'enter_interior',
        targetInteriorType: 'cafe_shop',
        waypoint: {
          x: 12.6,
          z: 9,
          label: 'Buka & Espresso Corner',
          interiorType: 'cafe_shop',
        },
      },
      {
        stepId: 'lagos_relay_decision',
        title: 'Credit the Rider Co-op',
        instruction: 'Open TRC Dispatch to decide how to recognize the Victoria Island courier team.',
        kind: 'decision',
        decisionPrompt:
          'Buka & Espresso Corner wants to sponsor a recurring TRC express drop-off. Who should lead the dispatch roster?',
        decisionOptions: [
          {
            choiceId: 'rider_coop',
            label: 'Co-Sign with Tunde’s Rider Collective',
            consequenceHint: 'Builds strong neighborhood favor and reliable street logistics.',
            outcomeSummary:
              'Partnered with Tunde’s collective as official TRC Victoria Island couriers, boosting local goodwill.',
            favorDelta: 6,
            standingDelta: 2,
            civicDelta: 2,
          },
          {
            choiceId: 'direct_trc_desk',
            label: 'Manage Directly from Your Desk',
            consequenceHint: 'Raises personal operational standing across TRC hubs.',
            outcomeSummary:
              'Centralized the drop-off manifest under your name, establishing a fast-track dispatch reputation.',
            favorDelta: 4,
            standingDelta: 5,
            civicDelta: 1,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_lagos_gallery',
    cityId: 'lagos',
    chapterCode: 'COMMUNITY · LAGOS',
    title: 'Crescent Evening Culture Salon',
    category: 'community',
    senderName: 'Zainab Ibrahim',
    senderRole: 'Market & Gallery Curator',
    briefing:
      'Zainab is curating a TRC diaspora visual showcase linking Lagos residences with London studios. Check the terrace acoustic lounge at Ahmadu Terrace Apartment and select the lead theme.',
    rewardSummary: '+11 Social Favor · +4 Civic Standing',
    baseFavorReward: 7,
    baseStandingReward: 2,
    steps: [
      {
        stepId: 'lagos_gallery_res',
        title: 'Inspect Ahmadu Terrace Lounge',
        instruction: 'Enter Ahmadu Terrace Apartment to review the salon layout.',
        kind: 'enter_interior',
        targetInteriorType: 'residence',
        waypoint: {
          x: -12.6,
          z: 7,
          label: 'Ahmadu Terrace Apartment',
          interiorType: 'residence',
        },
      },
      {
        stepId: 'lagos_gallery_decision',
        title: 'Select Exhibition Theme',
        instruction: 'Open TRC Dispatch to lock the Lagos showcase theme.',
        kind: 'decision',
        decisionPrompt:
          'Which creative lens should headline TRC’s Lagos-to-London cultural night?',
        decisionOptions: [
          {
            choiceId: 'waterfront_arch',
            label: 'Lagos Waterfront Architecture',
            consequenceHint: 'Attracts urban planners, architects, and civic sponsors.',
            outcomeSummary:
              'Curated an architectural photography evening celebrating Victoria Island’s modern skyline.',
            favorDelta: 4,
            standingDelta: 4,
            civicDelta: 4,
          },
          {
            choiceId: 'street_soundscapes',
            label: 'Soundscapes of Victoria Island',
            consequenceHint: 'Draws musicians, hospitality founders, and broad community turnout.',
            outcomeSummary:
              'Launched an intimate live-audio listening salon that filled Ahmadu Terrace with local creatives.',
            favorDelta: 7,
            standingDelta: 2,
            civicDelta: 2,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // LONDON — Redchurch Terrace
  // =========================================================================
  {
    questId: 'trc_london_accord',
    cityId: 'london',
    chapterCode: 'ARC 02 · LONDON',
    title: 'Bishopsgate Remnant Accord',
    category: 'storyline',
    senderName: 'Oliver Grant',
    senderRole: 'TRC UK Counsel · Solicitor',
    briefing:
      'Following the Lagos brief, Bishopsgate Advisory Chambers is drafting the UK–Nigeria–US diaspora fellowship accord. Review the chambers dossier, make a terrace courier run, and ratify the membership clause.',
    rewardSummary: '+14 Social Favor · +8 Career Standing',
    baseFavorReward: 9,
    baseStandingReward: 6,
    steps: [
      {
        stepId: 'london_accord_office',
        title: 'Review Chambers Dossier',
        instruction: 'Enter Bishopsgate Advisory Chambers on the west terrace.',
        kind: 'enter_interior',
        targetInteriorType: 'office',
        waypoint: {
          x: -12.6,
          z: -15,
          label: 'Bishopsgate Advisory Chambers',
          interiorType: 'office',
        },
      },
      {
        stepId: 'london_accord_vehicle',
        title: 'Run Shoreditch Filing Loop',
        instruction: 'Board the London Black Cab, Route 38 Red Bus, or Shoreditch Courier Bike.',
        kind: 'board_vehicle',
        targetVehicleIds: ['london_sedan_01', 'london_bus_01', 'london_moto_01'],
        waypoint: {
          x: -5.1,
          z: 12,
          label: 'London Black Cab',
          vehicleProfileOrId: 'london_sedan_01',
        },
      },
      {
        stepId: 'london_accord_decision',
        title: 'Ratify Fellowship Clause',
        instruction: 'Open TRC Dispatch to choose the governance model for the London chapter.',
        kind: 'decision',
        decisionPrompt:
          'Oliver asks how TRC London should balance open newcomer access with advisory vetting.',
        decisionOptions: [
          {
            choiceId: 'open_newcomer_seat',
            label: 'Reserve Open Seats for New Arrivals',
            consequenceHint: 'Maximizes diaspora warmth, community favor, and newcomer mobility.',
            outcomeSummary:
              'Ratified guaranteed newcomer seats on Redchurch Terrace, earning rapid community trust.',
            favorDelta: 7,
            standingDelta: 2,
            civicDelta: 4,
          },
          {
            choiceId: 'credential_panel',
            label: 'Establish Credential-Verified Panel',
            consequenceHint: 'Strengthens formal institutional standing with London chambers.',
            outcomeSummary:
              'Instituted a peer-reviewed advisory panel that elevated TRC’s standing across Bishopsgate.',
            favorDelta: 4,
            standingDelta: 5,
            civicDelta: 3,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_london_roastery',
    cityId: 'london',
    chapterCode: 'DISPATCH · LONDON',
    title: 'Flat White & Shift Check-In',
    category: 'district',
    senderName: 'Chidinma Okafor',
    senderRole: 'NHS Specialist Nurse',
    briefing:
      'Chidinma is welcoming newly relocated healthcare professionals before her hospital shift. Meet at Thames Roastery & Bakery to organize the Redchurch welcome kit.',
    rewardSummary: '+11 Social Favor · +5 Civic Standing',
    baseFavorReward: 6,
    baseStandingReward: 3,
    steps: [
      {
        stepId: 'london_roastery_visit',
        title: 'Visit Thames Roastery',
        instruction: 'Enter Thames Roastery & Bakery on the east side of Redchurch Terrace.',
        kind: 'enter_interior',
        targetInteriorType: 'cafe_shop',
        waypoint: {
          x: 12.6,
          z: 9,
          label: 'Thames Roastery & Bakery',
          interiorType: 'cafe_shop',
        },
      },
      {
        stepId: 'london_roastery_decision',
        title: 'Shape Newcomer Welcome Kit',
        instruction: 'Open TRC Dispatch to finalize the healthcare fellowship support format.',
        kind: 'decision',
        decisionPrompt:
          'How should TRC London invest its volunteer hours for newly arrived NHS staff?',
        decisionOptions: [
          {
            choiceId: 'peer_mentorship',
            label: 'Host Weekly Peer Mentorship Circles',
            consequenceHint: 'Deepens personal bonds and emotional resilience.',
            outcomeSummary:
              'Scheduled weekly coffee circles at Thames Roastery pairing veteran nurses with newcomers.',
            favorDelta: 7,
            standingDelta: 2,
            civicDelta: 4,
          },
          {
            choiceId: 'transit_housing_guide',
            label: 'Publish a Housing & Transit Playbook',
            consequenceHint: 'Reaches a wider cohort across London with structured guidance.',
            outcomeSummary:
              'Published an open Shoreditch relocation playbook adopted across TRC UK channels.',
            favorDelta: 5,
            standingDelta: 4,
            civicDelta: 5,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_london_mews',
    cityId: 'london',
    chapterCode: 'COMMUNITY · LONDON',
    title: 'Redchurch Mews Residency',
    category: 'community',
    senderName: 'Priya Patel',
    senderRole: 'Studio Director',
    briefing:
      'Priya secured temporary access to 14 Redchurch Mews Flat for TRC diaspora fellows visiting from Lagos and Atlanta. Walk through the residence and set the shared studio layout.',
    rewardSummary: '+10 Social Favor · +4 Career Standing',
    baseFavorReward: 6,
    baseStandingReward: 3,
    steps: [
      {
        stepId: 'london_mews_flat',
        title: 'Walk Through 14 Redchurch Mews',
        instruction: 'Enter 14 Redchurch Mews Flat on the west terrace.',
        kind: 'enter_interior',
        targetInteriorType: 'residence',
        waypoint: {
          x: -12.6,
          z: 7,
          label: '14 Redchurch Mews Flat',
          interiorType: 'residence',
        },
      },
      {
        stepId: 'london_mews_decision',
        title: 'Configure Mews Mezzanine',
        instruction: 'Open TRC Dispatch to assign the primary use of the residency lounge.',
        kind: 'decision',
        decisionPrompt:
          'How should Priya configure the shared mezzanine at 14 Redchurch Mews?',
        decisionOptions: [
          {
            choiceId: 'coworking_table',
            label: 'Shared Diaspora Co-Working Table',
            consequenceHint: 'Supports founders, remote engineers, and visiting fellows.',
            outcomeSummary:
              'Outfitted the flat with a calm co-working desk that became a hub for visiting TRC builders.',
            favorDelta: 4,
            standingDelta: 5,
            civicDelta: 2,
          },
          {
            choiceId: 'listening_room',
            label: 'Acoustic Studio & Listening Room',
            consequenceHint: 'Attracts London and Atlanta audio producers and storytellers.',
            outcomeSummary:
              'Turned the mezzanine into a warm creative lounge linking Shoreditch and Peachtree artists.',
            favorDelta: 6,
            standingDelta: 3,
            civicDelta: 2,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // ATLANTA — Peachtree Midtown
  // =========================================================================
  {
    questId: 'trc_atlanta_signal',
    cityId: 'atlanta',
    chapterCode: 'ARC 03 · ATLANTA',
    title: 'Peachtree Broadcast Signal',
    category: 'storyline',
    senderName: 'Marcus Reid',
    senderRole: 'TRC Atlanta Audio Producer',
    briefing:
      'Midtown Media & Tech Plaza is ready to bridge the live TRC audio broadcast between Lagos, London, and Atlanta. Test the studio desk, run a Peachtree mobile check, and lock the premiere format.',
    rewardSummary: '+15 Social Favor · +8 Career Standing',
    baseFavorReward: 10,
    baseStandingReward: 6,
    steps: [
      {
        stepId: 'atlanta_signal_office',
        title: 'Check Studio Desk',
        instruction: 'Enter Midtown Media & Tech Plaza on the west boulevard.',
        kind: 'enter_interior',
        targetInteriorType: 'office',
        waypoint: {
          x: -12.6,
          z: -15,
          label: 'Midtown Media & Tech Plaza',
          interiorType: 'office',
        },
      },
      {
        stepId: 'atlanta_signal_vehicle',
        title: 'Run Peachtree Field Check',
        instruction: 'Board the Piedmont Crossover SUV, Muscle Coupe, or Sport Cruiser.',
        kind: 'board_vehicle',
        targetVehicleIds: ['atlanta_suv_01', 'atlanta_sedan_01', 'atlanta_moto_01'],
        waypoint: {
          x: -5.1,
          z: 12,
          label: 'Piedmont Crossover SUV',
          vehicleProfileOrId: 'atlanta_suv_01',
        },
      },
      {
        stepId: 'atlanta_signal_decision',
        title: 'Greenlight Premiere Broadcast',
        instruction: 'Open TRC Dispatch to pick the transatlantic broadcast format.',
        kind: 'decision',
        decisionPrompt:
          'All three TRC cities are synced on the board. What should headline the Peachtree premiere?',
        decisionOptions: [
          {
            choiceId: 'live_town_hall',
            label: 'Live 3-City Diaspora Town Hall',
            consequenceHint: 'Sparks immediate participation across Lagos, London, and Atlanta.',
            outcomeSummary:
              'Broadcast an energetic 3-city open town hall connecting residents across three time zones.',
            favorDelta: 8,
            standingDelta: 3,
            civicDelta: 4,
          },
          {
            choiceId: 'curated_documentary',
            label: 'Curated Founders & Builders Episode',
            consequenceHint: 'Delivers polished storytelling and long-tail career prestige.',
            outcomeSummary:
              'Aired a crisp documentary feature spotlighting TRC entrepreneurs from VI to Midtown.',
            favorDelta: 5,
            standingDelta: 6,
            civicDelta: 2,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_atlanta_provisions',
    cityId: 'atlanta',
    chapterCode: 'DISPATCH · ATLANTA',
    title: 'Midtown Cold Brew Briefing',
    category: 'district',
    senderName: 'Elena Morales',
    senderRole: 'Biotech Analyst',
    briefing:
      'Elena compiled neighborhood wellness and STEM mentorship proposals for TRC Atlanta. Drop by Peachtree Provisions & Coffee to review the notes and endorse a focus track.',
    rewardSummary: '+10 Social Favor · +5 Civic Standing',
    baseFavorReward: 6,
    baseStandingReward: 3,
    steps: [
      {
        stepId: 'atlanta_provisions_cafe',
        title: 'Meet at Peachtree Provisions',
        instruction: 'Enter Peachtree Provisions & Coffee on the east sidewalk.',
        kind: 'enter_interior',
        targetInteriorType: 'cafe_shop',
        waypoint: {
          x: 12.6,
          z: 9,
          label: 'Peachtree Provisions & Coffee',
          interiorType: 'cafe_shop',
        },
      },
      {
        stepId: 'atlanta_provisions_decision',
        title: 'Endorse Community Track',
        instruction: 'Open TRC Dispatch to endorse Atlanta’s next fellowship grant.',
        kind: 'decision',
        decisionPrompt:
          'Which neighborhood program should TRC Atlanta launch first this quarter?',
        decisionOptions: [
          {
            choiceId: 'health_workshops',
            label: 'Neighborhood Health & Fitness Clinics',
            consequenceHint: 'Elevates civic wellbeing and community resilience.',
            outcomeSummary:
              'Backed monthly Midtown wellness clinics open to all residents along Peachtree.',
            favorDelta: 6,
            standingDelta: 2,
            civicDelta: 5,
          },
          {
            choiceId: 'stem_mentorship',
            label: 'Biotech & Engineering Mentorship',
            consequenceHint: 'Accelerates career placement and cross-city fellowships.',
            outcomeSummary:
              'Launched Elena’s mentorship pipeline bridging Lagos, London, and Atlanta researchers.',
            favorDelta: 4,
            standingDelta: 5,
            civicDelta: 3,
          },
        ],
      },
    ],
  },
  {
    questId: 'trc_atlanta_lofts',
    cityId: 'atlanta',
    chapterCode: 'COMMUNITY · ATLANTA',
    title: 'Piedmont Lofts Open House',
    category: 'community',
    senderName: 'Devon Brooks',
    senderRole: 'Midtown Real Estate Broker',
    briefing:
      'Two sunlit units just opened at Piedmont Park Lofts for relocating TRC members. Tour the residence and advise Devon on fair lease terms.',
    rewardSummary: '+10 Social Favor · +5 Career Standing',
    baseFavorReward: 6,
    baseStandingReward: 3,
    steps: [
      {
        stepId: 'atlanta_lofts_res',
        title: 'Tour Piedmont Park Lofts',
        instruction: 'Enter Piedmont Park Lofts on the west avenue.',
        kind: 'enter_interior',
        targetInteriorType: 'residence',
        waypoint: {
          x: -12.6,
          z: 7,
          label: 'Piedmont Park Lofts',
          interiorType: 'residence',
        },
      },
      {
        stepId: 'atlanta_lofts_decision',
        title: 'Recommend Lease Structure',
        instruction: 'Open TRC Dispatch to submit your housing recommendation.',
        kind: 'decision',
        decisionPrompt:
          'Devon can structure the new Piedmont Lofts units for TRC fellows in two ways. Which do you endorse?',
        decisionOptions: [
          {
            choiceId: 'flexible_relocation',
            label: 'Flexible 6-Month Landing Leases',
            consequenceHint: 'Lowers friction for newcomers arriving from Lagos and London.',
            outcomeSummary:
              'Secured flexible landing leases at Piedmont Lofts so relocating members settle without stress.',
            favorDelta: 6,
            standingDelta: 3,
            civicDelta: 3,
          },
          {
            choiceId: 'equity_pool',
            label: 'Long-Term Resident Co-Op Terms',
            consequenceHint: 'Builds deeper neighborhood roots and venture credibility.',
            outcomeSummary:
              'Structured a resident stability agreement applauded by Midtown housing advisors.',
            favorDelta: 4,
            standingDelta: 5,
            civicDelta: 4,
          },
        ],
      },
    ],
  },
];

export function listQuestsForCity(cityId: CityId): QuestDispatchDefinition[] {
  return TRC_QUEST_CATALOGUE.filter((q) => q.cityId === cityId);
}

export function getQuestDefinition(questId: string): QuestDispatchDefinition | undefined {
  return TRC_QUEST_CATALOGUE.find((q) => q.questId === questId);
}

export function getDefaultStorylineQuestId(cityId: CityId): string {
  const first = TRC_QUEST_CATALOGUE.find((q) => q.cityId === cityId && q.category === 'storyline');
  return first?.questId ?? TRC_QUEST_CATALOGUE[0].questId;
}

export function createInitialQuestDispatchState(
  characterId: string,
  initialCityId: CityId,
  nowIso = new Date().toISOString(),
): QuestDispatchState {
  const records: Record<string, QuestProgressRecord> = {};
  const leadId = getDefaultStorylineQuestId(initialCityId);

  for (const def of TRC_QUEST_CATALOGUE) {
    const isLead = def.questId === leadId;
    records[def.questId] = {
      questId: def.questId,
      status: isLead ? 'active' : 'available',
      currentStepIndex: 0,
      completedStepIds: [],
      acceptedAtIso: isLead ? nowIso : undefined,
    };
  }

  return {
    schemaVersion: 1,
    characterId,
    trackedQuestId: leadId,
    records,
    chronicle: [],
    totalFavorEarned: 0,
    totalStandingEarned: 0,
    totalCivicEarned: 0,
  };
}

export function acceptAndTrackQuest(
  state: QuestDispatchState,
  questId: string,
  nowIso = new Date().toISOString(),
): QuestDispatchState {
  const def = getQuestDefinition(questId);
  if (!def) return state;

  const existing = state.records[questId] ?? {
    questId,
    status: 'available' as QuestStatus,
    currentStepIndex: 0,
    completedStepIds: [],
  };

  if (existing.status === 'completed') {
    return state;
  }

  return {
    ...state,
    trackedQuestId: questId,
    records: {
      ...state.records,
      [questId]: {
        ...existing,
        status: 'active',
        acceptedAtIso: existing.acceptedAtIso ?? nowIso,
      },
    },
  };
}

/**
 * When a player travels to another city, ensure an active/lead quest in that city
 * is automatically surfaced as tracked if the current tracked quest belongs to another city.
 */
export function syncTrackedQuestForCity(
  state: QuestDispatchState,
  cityId: CityId,
  nowIso = new Date().toISOString(),
): QuestDispatchState {
  const currentDef = state.trackedQuestId ? getQuestDefinition(state.trackedQuestId) : undefined;
  const currentRec = state.trackedQuestId ? state.records[state.trackedQuestId] : undefined;
  if (currentDef && currentDef.cityId === cityId && currentRec?.status === 'active') {
    return state;
  }

  // Prefer an already-active quest in the target city
  const cityQuests = listQuestsForCity(cityId);
  const activeInCity = cityQuests.find((q) => state.records[q.questId]?.status === 'active');
  if (activeInCity) {
    return {
      ...state,
      trackedQuestId: activeInCity.questId,
    };
  }

  // Otherwise auto-activate the next uncompleted storyline/district dispatch in this city
  const nextAvailable = cityQuests.find((q) => {
    const rec = state.records[q.questId];
    return !rec || rec.status === 'available';
  });
  if (nextAvailable) {
    return acceptAndTrackQuest(state, nextAvailable.questId, nowIso);
  }

  return {
    ...state,
    trackedQuestId: null,
  };
}

export function evaluateWorldEventForQuests(
  state: QuestDispatchState,
  event: WorldQuestEvent,
  nowIso = new Date().toISOString(),
): QuestAdvanceResult {
  let changed = false;
  let toastMessage: string | null = null;
  let completedQuestId: string | null = null;
  let favorDelta = 0;
  let standingDelta = 0;
  let civicDelta = 0;

  const nextRecords: Record<string, QuestProgressRecord> = { ...state.records };
  let nextTrackedId = state.trackedQuestId;

  // Evaluate tracked quest first, then any other active quest in the same city
  const activeQuestIds = Object.values(nextRecords)
    .filter((r) => r.status === 'active')
    .map((r) => r.questId)
    .sort((a, b) => (a === state.trackedQuestId ? -1 : b === state.trackedQuestId ? 1 : 0));

  for (const questId of activeQuestIds) {
    const def = getQuestDefinition(questId);
    const rec = nextRecords[questId];
    if (!def || !rec || def.cityId !== event.cityId) continue;

    const step = def.steps[rec.currentStepIndex];
    if (!step) continue;

    let stepMatched = false;

    if (step.kind === 'enter_interior' && event.type === 'enter_interior') {
      if (!step.targetInteriorType || step.targetInteriorType === event.interiorType) {
        stepMatched = true;
      }
    } else if (step.kind === 'board_vehicle' && event.type === 'board_vehicle') {
      if (
        !step.targetVehicleIds ||
        step.targetVehicleIds.length === 0 ||
        step.targetVehicleIds.includes(event.vehicleId)
      ) {
        stepMatched = true;
      }
    } else if (step.kind === 'greet_npc' && event.type === 'greet_npc') {
      if (!step.targetNpcId || step.targetNpcId === event.npcId) {
        stepMatched = true;
      }
    } else if (
      step.kind === 'visit_location' &&
      event.type === 'player_position' &&
      !event.isIndoors &&
      step.waypoint
    ) {
      const radius = step.arrivalRadius ?? 4.5;
      const dist = Math.hypot(event.x - step.waypoint.x, event.z - step.waypoint.z);
      if (dist <= radius) {
        stepMatched = true;
      }
    }

    if (!stepMatched) continue;

    changed = true;
    const completedStepIds = rec.completedStepIds.includes(step.stepId)
      ? rec.completedStepIds
      : [...rec.completedStepIds, step.stepId];
    const nextIndex = rec.currentStepIndex + 1;

    if (nextIndex >= def.steps.length) {
      // Completed without decision step
      nextRecords[questId] = {
        ...rec,
        status: 'completed',
        currentStepIndex: def.steps.length,
        completedStepIds,
        completedAtIso: nowIso,
      };
      completedQuestId = questId;
      favorDelta += def.baseFavorReward;
      standingDelta += def.baseStandingReward;
      toastMessage = `TRC Dispatch Complete: ${def.title} (+${def.baseFavorReward} Favor)`;
      if (nextTrackedId === questId) {
        nextTrackedId = null;
      }
    } else {
      const upcomingStep = def.steps[nextIndex];
      nextRecords[questId] = {
        ...rec,
        currentStepIndex: nextIndex,
        completedStepIds,
      };
      if (upcomingStep.kind === 'decision') {
        toastMessage = `TRC Decision Ready: ${def.title} — Open Dispatch (Q)`;
      } else {
        toastMessage = `Dispatch Updated: ${upcomingStep.title}`;
      }
    }
  }

  if (!changed) {
    return {
      state,
      changed: false,
      toastMessage: null,
      completedQuestId: null,
      favorDelta: 0,
      standingDelta: 0,
      civicDelta: 0,
    };
  }

  return {
    state: {
      ...state,
      trackedQuestId: nextTrackedId,
      records: nextRecords,
      totalFavorEarned: state.totalFavorEarned + favorDelta,
      totalStandingEarned: state.totalStandingEarned + standingDelta,
      totalCivicEarned: state.totalCivicEarned + civicDelta,
    },
    changed: true,
    toastMessage,
    completedQuestId,
    favorDelta,
    standingDelta,
    civicDelta,
  };
}

export function resolveQuestDecision(
  state: QuestDispatchState,
  questId: string,
  choiceId: string,
  nowIso = new Date().toISOString(),
): QuestAdvanceResult {
  const def = getQuestDefinition(questId);
  const rec = state.records[questId];
  if (!def || !rec || rec.status !== 'active') {
    return {
      state,
      changed: false,
      toastMessage: null,
      completedQuestId: null,
      favorDelta: 0,
      standingDelta: 0,
      civicDelta: 0,
    };
  }

  const step = def.steps[rec.currentStepIndex];
  if (!step || step.kind !== 'decision' || !step.decisionOptions) {
    return {
      state,
      changed: false,
      toastMessage: null,
      completedQuestId: null,
      favorDelta: 0,
      standingDelta: 0,
      civicDelta: 0,
    };
  }

  const chosen = step.decisionOptions.find((opt) => opt.choiceId === choiceId);
  if (!chosen) {
    return {
      state,
      changed: false,
      toastMessage: null,
      completedQuestId: null,
      favorDelta: 0,
      standingDelta: 0,
      civicDelta: 0,
    };
  }

  const completedStepIds = rec.completedStepIds.includes(step.stepId)
    ? rec.completedStepIds
    : [...rec.completedStepIds, step.stepId];
  const nextIndex = rec.currentStepIndex + 1;
  const isFinished = nextIndex >= def.steps.length;

  const favorAwarded = (isFinished ? def.baseFavorReward : 0) + chosen.favorDelta;
  const standingAwarded = (isFinished ? def.baseStandingReward : 0) + chosen.standingDelta;
  const civicAwarded = chosen.civicDelta;

  const nextRec: QuestProgressRecord = {
    ...rec,
    status: isFinished ? 'completed' : 'active',
    currentStepIndex: nextIndex,
    completedStepIds,
    chosenDecisionId: chosen.choiceId,
    chosenDecisionLabel: chosen.label,
    outcomeSummary: chosen.outcomeSummary,
    completedAtIso: isFinished ? nowIso : undefined,
  };

  const entry: QuestChronicleEntry = {
    entryId: `chron_${questId}_${Date.now()}`,
    questId,
    cityId: def.cityId,
    title: def.title,
    senderName: def.senderName,
    choiceLabel: chosen.label,
    outcomeSummary: chosen.outcomeSummary,
    favorAwarded,
    standingAwarded,
    civicAwarded,
    timestampIso: nowIso,
  };

  // Pick next available quest in the same city automatically if finished
  let nextTrackedId = state.trackedQuestId;
  const nextRecords: Record<string, QuestProgressRecord> = {
    ...state.records,
    [questId]: nextRec,
  };

  if (isFinished && nextTrackedId === questId) {
    const nextInCity = listQuestsForCity(def.cityId).find(
      (q) => q.questId !== questId && nextRecords[q.questId]?.status === 'active',
    );
    nextTrackedId = nextInCity?.questId ?? null;
  }

  return {
    state: {
      ...state,
      trackedQuestId: nextTrackedId,
      records: nextRecords,
      chronicle: [entry, ...state.chronicle].slice(0, 40),
      totalFavorEarned: state.totalFavorEarned + favorAwarded,
      totalStandingEarned: state.totalStandingEarned + standingAwarded,
      totalCivicEarned: state.totalCivicEarned + civicAwarded,
    },
    changed: true,
    toastMessage: `TRC Dispatch Complete: ${def.title} (+${favorAwarded} Favor, +${standingAwarded} Standing)`,
    completedQuestId: isFinished ? questId : null,
    favorDelta: favorAwarded,
    standingDelta: standingAwarded,
    civicDelta: civicAwarded,
  };
}

export function getActiveQuestHudSummary(
  state: QuestDispatchState,
  currentCityId: CityId,
  playerX: number,
  playerZ: number,
  isIndoors: boolean,
): ActiveQuestHudSummary | null {
  if (!state.trackedQuestId) return null;
  const def = getQuestDefinition(state.trackedQuestId);
  const rec = state.records[state.trackedQuestId];
  if (!def || !rec || rec.status !== 'active') return null;

  const step = def.steps[rec.currentStepIndex];
  if (!step) return null;

  const sameCity = def.cityId === currentCityId;
  const waypoint = sameCity && step.waypoint ? step.waypoint : null;
  const distanceMeters =
    waypoint && !isIndoors ? Math.round(Math.hypot(waypoint.x - playerX, waypoint.z - playerZ)) : null;

  return {
    questId: def.questId,
    cityId: def.cityId,
    chapterCode: def.chapterCode,
    title: def.title,
    senderName: def.senderName,
    stepIndex: rec.currentStepIndex,
    totalSteps: def.steps.length,
    stepTitle: step.title,
    stepInstruction: sameCity
      ? step.instruction
      : `Travel to ${def.cityId === 'lagos' ? 'Lagos' : def.cityId === 'london' ? 'London' : 'Atlanta'} to continue this dispatch.`,
    stepKind: step.kind,
    isDecisionReady: sameCity && step.kind === 'decision',
    waypoint,
    distanceMeters,
  };
}

export function loadQuestDispatchState(
  characterId: string,
  initialCityId: CityId,
): QuestDispatchState {
  const key = `japa_trc_dispatch_v1:${characterId}`;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createInitialQuestDispatchState(characterId, initialCityId);
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return createInitialQuestDispatchState(characterId, initialCityId);
    }
    const parsed = JSON.parse(raw) as Partial<QuestDispatchState>;
    if (parsed.schemaVersion !== 1 || !parsed.records) {
      return createInitialQuestDispatchState(characterId, initialCityId);
    }
    const base = createInitialQuestDispatchState(characterId, initialCityId);
    const mergedRecords: Record<string, QuestProgressRecord> = { ...base.records };
    for (const def of TRC_QUEST_CATALOGUE) {
      const savedRec = parsed.records[def.questId];
      if (savedRec && typeof savedRec.currentStepIndex === 'number') {
        mergedRecords[def.questId] = savedRec;
      }
    }
    const hydrated: QuestDispatchState = {
      schemaVersion: 1,
      characterId,
      trackedQuestId: parsed.trackedQuestId ?? base.trackedQuestId,
      records: mergedRecords,
      chronicle: Array.isArray(parsed.chronicle) ? parsed.chronicle : [],
      totalFavorEarned: typeof parsed.totalFavorEarned === 'number' ? parsed.totalFavorEarned : 0,
      totalStandingEarned:
        typeof parsed.totalStandingEarned === 'number' ? parsed.totalStandingEarned : 0,
      totalCivicEarned: typeof parsed.totalCivicEarned === 'number' ? parsed.totalCivicEarned : 0,
    };
    return syncTrackedQuestForCity(hydrated, initialCityId);
  } catch {
    return createInitialQuestDispatchState(characterId, initialCityId);
  }
}

export function saveQuestDispatchState(state: QuestDispatchState): void {
  const key = `japa_trc_dispatch_v1:${state.characterId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // Ignore quota or storage restriction errors
  }
}
