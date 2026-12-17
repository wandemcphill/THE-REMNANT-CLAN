import type {
  BoardStepConfig,
  ChaseOfferOption,
  ChaseOutcomePayload,
  ChaseOutcomeType,
  DemoHarnessState,
  GiftRecipientEligibility,
  ParticipantIdentity,
  SelectionOption,
  SpectatorComment,
  SpectatorMember,
  TrcGiftCatalogueItem,
} from './types';

export const PARTICIPANT_PRESETS: Record<'kemi' | 'tobi', ParticipantIdentity> = {
  kemi: {
    id: 'plr-kemi-01',
    displayName: 'Kemi Adeyemi',
    shortName: 'Kemi',
    role: 'PLAYER',
    title: 'Challenger · Hot Seat',
    cityOrDivision: 'Lagos Chapter',
    avatarKey: 'player_kemi',
    monogram: 'KA',
  },
  tobi: {
    id: 'plr-tobi-02',
    displayName: 'Tobi Balogun',
    shortName: 'Tobi',
    role: 'PLAYER',
    title: 'Challenger · Hot Seat',
    cityOrDivision: 'Abuja Chapter',
    avatarKey: 'player_tobi',
    monogram: 'TB',
  },
};

export const CHASER_PRESET: ParticipantIdentity = {
  id: 'chs-vex-01',
  displayName: 'Victor "The Ember" Kane',
  shortName: 'The Ember',
  role: 'CHASER',
  title: 'TRC Resident Chaser',
  cityOrDivision: 'The Arena Vault',
  avatarKey: 'chaser_vex',
  monogram: 'VK',
};

export const HOST_PRESET: ParticipantIdentity = {
  id: 'hst-darius-01',
  displayName: 'Darius Cole',
  shortName: 'Darius',
  role: 'HOST',
  title: 'Arena Broadcast Host',
  cityOrDivision: 'Studio A · Main Stage',
  avatarKey: 'host_darius',
  monogram: 'DC',
};

export const DEMO_OFFERS: ChaseOfferOption[] = [
  {
    id: 'offer-high',
    tier: 'HIGH',
    label: 'High Offer',
    displayValue: 'Fixture 100 Units',
    boardStep: 3,
    note: 'Starts closer to the Chaser · Supplied demo offer',
    tone: 'gold',
  },
  {
    id: 'offer-middle',
    tier: 'MIDDLE',
    label: 'Middle Offer',
    displayValue: 'Fixture 40 Units',
    boardStep: 4,
    note: 'Standard midpoint entry · Supplied demo offer',
    tone: 'emerald',
  },
  {
    id: 'offer-low',
    tier: 'LOW',
    label: 'Low Offer',
    displayValue: 'Fixture 10 Units',
    boardStep: 5,
    note: 'Starts closer to Safety · Supplied demo offer',
    tone: 'coral',
  },
  {
    id: 'offer-safety',
    tier: 'SAFETY',
    label: 'Top Safety Zone',
    displayValue: 'Step 7 · Safe',
    boardStep: 7,
    note: 'Configured target summit · Supplied demo designation',
    tone: 'emerald',
  },
];

export const DEMO_BOARD_STEPS: BoardStepConfig[] = [
  {
    stepNumber: 7,
    label: 'Top Safety Zone',
    category: 'TOP_SAFETY',
    isSafetyZone: true,
    offerTier: 'SAFETY',
    offerDisplayLabel: 'Safety Summit',
    offerDisplayValue: 'SECURED',
  },
  {
    stepNumber: 6,
    label: 'Ascent Threshold',
    category: 'STANDARD',
    isSafetyZone: false,
  },
  {
    stepNumber: 5,
    label: 'Low Offer Entry',
    category: 'LOW_OFFER',
    isSafetyZone: false,
    offerTier: 'LOW',
    offerDisplayLabel: 'Low Offer',
    offerDisplayValue: 'Fixture 10 Units',
  },
  {
    stepNumber: 4,
    label: 'Middle Offer Entry',
    category: 'MIDDLE_OFFER',
    isSafetyZone: false,
    offerTier: 'MIDDLE',
    offerDisplayLabel: 'Middle Offer',
    offerDisplayValue: 'Fixture 40 Units',
  },
  {
    stepNumber: 3,
    label: 'High Offer Entry',
    category: 'HIGH_OFFER',
    isSafetyZone: false,
    offerTier: 'HIGH',
    offerDisplayLabel: 'High Offer',
    offerDisplayValue: 'Fixture 100 Units',
  },
  {
    stepNumber: 2,
    label: 'Pressure Lane',
    category: 'STANDARD',
    isSafetyZone: false,
  },
  {
    stepNumber: 1,
    label: 'Chaser Launch',
    category: 'STANDARD',
    isSafetyZone: false,
  },
];

export const DEMO_SELECTION_OPTIONS: SelectionOption[] = [
  {
    id: 'choice-a',
    code: 'A',
    label: 'Advance Alpha',
    description: 'Demonstration option slot A (supplied fixture)',
  },
  {
    id: 'choice-b',
    code: 'B',
    label: 'Guard Bravo',
    description: 'Demonstration option slot B (supplied fixture)',
  },
  {
    id: 'choice-c',
    code: 'C',
    label: 'Pivot Charlie',
    description: 'Demonstration option slot C (supplied fixture)',
  },
];

export const DEMO_OUTCOME_FIXTURES: Record<ChaseOutcomeType, ChaseOutcomePayload> = {
  CAUGHT: {
    type: 'CAUGHT',
    headline: 'CAUGHT',
    summary: 'The Ember closed the final gap. Predetermined demonstration outcome.',
    playerFinalStep: 3,
    chaserFinalStep: 3,
    awardedLabel: 'Round Concluded',
  },
  MISDIRECTED: {
    type: 'MISDIRECTED',
    headline: 'MISDIRECTED',
    summary: 'Supplied signals diverged across the board lane. Predetermined demonstration outcome.',
    playerFinalStep: 4,
    chaserFinalStep: 2,
    awardedLabel: 'Separation Preserved',
  },
  SAFE_ESCAPED: {
    type: 'SAFE_ESCAPED',
    headline: 'SAFE / ESCAPED',
    summary: 'Hot-seat challenger cleared Step 7 before pursuit arrived. Predetermined demonstration outcome.',
    playerFinalStep: 7,
    chaserFinalStep: 5,
    awardedLabel: 'Safety Summit Reached',
  },
  CONTINUES: {
    type: 'CONTINUES',
    headline: 'CONTINUES',
    summary: 'Both locks resolved cleanly and the pursuit moves to the next turn. Predetermined demonstration outcome.',
    playerFinalStep: 5,
    chaserFinalStep: 3,
    awardedLabel: 'Chase Active',
  },
};

export const DEMO_SPECTATORS: SpectatorMember[] = [
  {
    id: 'spec-amara',
    name: 'Amara N.',
    initials: 'AN',
    accent: 'gold',
    tierLabel: 'Top Supporter',
    supportCount: 14,
    isActive: true,
  },
  {
    id: 'spec-chidi',
    name: 'Chidi O.',
    initials: 'CO',
    accent: 'emerald',
    tierLabel: 'Clan Regular',
    supportCount: 11,
    isActive: true,
  },
  {
    id: 'spec-fiona',
    name: 'Fiona M.',
    initials: 'FM',
    accent: 'coral',
    tierLabel: 'Arena Watcher',
    supportCount: 9,
    isActive: true,
  },
  {
    id: 'spec-yusuf',
    name: 'Yusuf A.',
    initials: 'YA',
    accent: 'gold',
    tierLabel: 'Clan Regular',
    supportCount: 7,
    isActive: true,
  },
  {
    id: 'spec-sade',
    name: 'Sade K.',
    initials: 'SK',
    accent: 'neutral',
    tierLabel: 'Live Viewer',
    supportCount: 4,
    isActive: true,
  },
];

export const DEMO_INITIAL_COMMENTS: SpectatorComment[] = [
  {
    id: 'cmt-1',
    authorId: 'spec-amara',
    authorName: 'Amara N.',
    initials: 'AN',
    message: 'The tension on this seven-step tower is unreal tonight.',
    timestampLabel: '16:50',
    accent: 'gold',
  },
  {
    id: 'cmt-2',
    authorId: 'spec-chidi',
    authorName: 'Chidi O.',
    initials: 'CO',
    message: 'Kemi stayed composed facing The Ember on the opening setup.',
    timestampLabel: '16:51',
    accent: 'emerald',
  },
  {
    id: 'cmt-3',
    authorId: 'spec-fiona',
    authorName: 'Fiona M.',
    initials: 'FM',
    message: 'Waiting for both lock lights before that simultaneous reveal.',
    timestampLabel: '16:51',
    accent: 'coral',
  },
];

export const DEMO_GIFT_CATALOGUE: TrcGiftCatalogueItem[] = [
  {
    giftId: 'trc-gift-crown-01',
    name: 'Obsidian Crown',
    tierLabel: 'Engine Slot 01 · Simulated',
    accent: 'gold',
    durationMs: 3600,
    priority: 'spotlight',
    displayBadge: 'SIM · 01',
  },
  {
    giftId: 'trc-gift-ember-04',
    name: 'Coral Torch',
    tierLabel: 'Engine Slot 04 · Simulated',
    accent: 'coral',
    durationMs: 3200,
    priority: 'standard',
    displayBadge: 'SIM · 04',
  },
  {
    giftId: 'trc-gift-shield-07',
    name: 'Emerald Seal',
    tierLabel: 'Engine Slot 07 · Simulated',
    accent: 'emerald',
    durationMs: 3200,
    priority: 'standard',
    displayBadge: 'SIM · 07',
  },
  {
    giftId: 'trc-gift-applause-11',
    name: 'Stage Ovation',
    tierLabel: 'Engine Slot 11 · Simulated',
    accent: 'gold',
    durationMs: 3000,
    priority: 'standard',
    displayBadge: 'SIM · 11',
  },
];

export function buildGiftEligibility(
  player: ParticipantIdentity,
  chaser: ParticipantIdentity,
  host: ParticipantIdentity,
): GiftRecipientEligibility[] {
  return [
    { participant: player, eligible: true },
    { participant: chaser, eligible: true },
    { participant: host, eligible: true },
    {
      participant: {
        id: 'prt-stage-04',
        displayName: 'TRC Broadcast Crew',
        shortName: 'Crew',
        role: 'PARTICIPANT',
        title: 'Floor Production Team',
        cityOrDivision: 'Studio A',
        avatarKey: 'host_darius',
        monogram: 'TC',
      },
      eligible: false,
      reason: 'Not eligible in this demo fixture',
    },
  ];
}

export function createInitialDemoState(
  playerPresetKey: 'kemi' | 'tobi' = 'kemi',
): DemoHarnessState {
  const player = PARTICIPANT_PRESETS[playerPresetKey];
  const chaser = CHASER_PRESET;
  const host = HOST_PRESET;

  return {
    sessionId: 'TRC-CHASE-DEMO-01',
    fixtureId: 'fixture-opening-duel',
    roundTitle: 'TRC Arena · The Chase',
    roundStatusLabel: 'Selection Open',
    phase: 'SELECTION_OPEN',
    player,
    chaser,
    host,
    boardSteps: DEMO_BOARD_STEPS.map((step) => ({ ...step })),
    offers: DEMO_OFFERS.map((offer) => ({ ...offer })),
    selectedOfferId: 'offer-middle',
    playerStep: 4,
    chaserStep: 2,
    playerTraversedSteps: [],
    chaserTraversedSteps: [],
    selectionOptions: DEMO_SELECTION_OPTIONS.map((opt) => ({ ...opt })),
    privatePlayerSelectionId: null,
    privatePlayerLockedAt: null,
    privateChaserSelectionId: null,
    privateChaserLockedAt: null,
    chaserSelectionVisibleToContestant: false,
    revealAuthorised: false,
    revealCountdownSeconds: null,
    outcome: null,
    spectatorCount: 1284,
    spectators: DEMO_SPECTATORS.map((s) => ({ ...s })),
    comments: DEMO_INITIAL_COMMENTS.map((c) => ({ ...c })),
    reactionTotals: {
      celebration: 184,
      surprise: 92,
      suspense: 318,
      applause: 245,
      encouragement: 167,
    },
    activityStream: [
      {
        id: 'act-init-1',
        kind: 'phase',
        text: 'Middle Offer active at Step 4. Pursuit begins at Step 2.',
        timestampLabel: '16:50',
      },
      {
        id: 'act-init-2',
        kind: 'movement',
        text: `${player.shortName} positioned in the Hot Seat.`,
        timestampLabel: '16:51',
      },
    ],
    giftCatalogue: DEMO_GIFT_CATALOGUE.map((g) => ({ ...g })),
    giftEligibility: buildGiftEligibility(player, chaser, host),
    activeGift: null,
    queuedGifts: [],
    giftHistory: [],
    broadcastBreakGiftAck: null,
    sequenceCounter: 1,
  };
}
