export type ArenaViewMode = 'contestant' | 'spectator' | 'harness';

export type StepCategory =
  | 'TOP_SAFETY'
  | 'HIGH_OFFER'
  | 'MIDDLE_OFFER'
  | 'LOW_OFFER'
  | 'STANDARD';

export type OfferTier = 'HIGH' | 'MIDDLE' | 'LOW' | 'SAFETY';

export type ChasePhase =
  | 'READY'
  | 'OFFER_SELECTION'
  | 'SELECTION_OPEN'
  | 'PLAYER_LOCKED'
  | 'CHASER_LOCKED'
  | 'BOTH_LOCKED'
  | 'REVEAL_COUNTDOWN'
  | 'REVEALED'
  | 'OUTCOME';

export type ChaseOutcomeType =
  | 'CAUGHT'
  | 'MISDIRECTED'
  | 'SAFE_ESCAPED'
  | 'CONTINUES';

export type LockStatus = 'WAITING' | 'LOCKED_IN';

export type AvatarAssetKey =
  | 'player_kemi'
  | 'player_tobi'
  | 'chaser_vex'
  | 'host_darius';

export interface ParticipantIdentity {
  id: string;
  displayName: string;
  shortName: string;
  role: 'PLAYER' | 'CHASER' | 'HOST' | 'PARTICIPANT';
  title: string;
  cityOrDivision: string;
  /** Optional external/CDN profile image URL for production TRC integration */
  avatarUrl?: string;
  /** Optional local bundled studio portrait key for demo/fallback use */
  avatarKey?: AvatarAssetKey;
  monogram: string;
}

export interface BoardStepConfig {
  stepNumber: number; // 1 (bottom) to 7 (top safety)
  label: string;
  category: StepCategory;
  isSafetyZone: boolean;
  offerTier?: OfferTier;
  offerDisplayLabel?: string;
  offerDisplayValue?: string;
  highlighted?: boolean;
  highlightTone?: 'gold' | 'coral' | 'emerald' | 'neutral';
  traversedBy?: 'player' | 'chaser' | 'both' | null;
}

export interface ChaseOfferOption {
  id: string;
  tier: OfferTier;
  label: string;
  displayValue: string;
  boardStep: number;
  note: string;
  tone: 'gold' | 'emerald' | 'coral';
}

export interface SelectionOption {
  id: string;
  code: string;
  label: string;
  description: string;
}

export interface RevealedChoiceSummary {
  optionId: string;
  code: string;
  label: string;
  lockedAtLabel: string;
}

export interface ChaseOutcomePayload {
  type: ChaseOutcomeType;
  headline: string;
  summary: string;
  playerFinalStep: number;
  chaserFinalStep: number;
  awardedLabel: string;
}

export type SpectatorReactionType =
  | 'celebration'
  | 'surprise'
  | 'suspense'
  | 'applause'
  | 'encouragement';

export interface SpectatorMember {
  id: string;
  name: string;
  initials: string;
  accent: 'gold' | 'emerald' | 'coral' | 'neutral';
  tierLabel: string;
  supportCount: number;
  isActive: boolean;
}

export interface SpectatorComment {
  id: string;
  authorId: string;
  authorName: string;
  initials: string;
  message: string;
  timestampLabel: string;
  accent: 'gold' | 'emerald' | 'coral' | 'neutral';
}

export interface BroadcastActivityItem {
  id: string;
  kind: 'phase' | 'movement' | 'reaction' | 'gift' | 'reveal';
  text: string;
  timestampLabel: string;
}

/**
 * External TRC twelve-gift animation engine contract (adapter input).
 * Mirrors the exact event fields requested for Pillowfort integration.
 */
export interface TrcGiftEngineEvent {
  eventId: string;
  giftId: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  recipientName: string;
  quantity: number;
  comboCount?: number;
  dynamicPriceBadge?: string;
  isSimulated: true;
  createdAtLabel: string;
}

export interface TrcGiftCatalogueItem {
  giftId: string;
  name: string;
  tierLabel: string;
  accent: 'gold' | 'coral' | 'emerald';
  durationMs: number;
  priority: 'standard' | 'spotlight';
  displayBadge: string;
}

export interface GiftRecipientEligibility {
  participant: ParticipantIdentity;
  eligible: boolean;
  reason?: string;
}

export interface SimulatedGiftRequest {
  giftId: string;
  recipientId: string;
  quantity: number;
  senderId: string;
}

export interface QueuedGiftDisplay {
  event: TrcGiftEngineEvent;
  catalogueItem: TrcGiftCatalogueItem;
  status: 'QUEUED' | 'ACTIVE' | 'COMPLETED';
  queuedReason?: string;
}

/**
 * Internal controller state owned ONLY by ChaseDemoHarness / parent controller.
 * Never passed directly to ChaseContestantStage or ChaseSpectatorStage.
 */
export interface DemoHarnessState {
  sessionId: string;
  fixtureId: string;
  roundTitle: string;
  roundStatusLabel: string;
  phase: ChasePhase;
  player: ParticipantIdentity;
  chaser: ParticipantIdentity;
  host: ParticipantIdentity;
  boardSteps: BoardStepConfig[];
  offers: ChaseOfferOption[];
  selectedOfferId: string | null;
  playerStep: number;
  chaserStep: number;
  playerTraversedSteps: number[];
  chaserTraversedSteps: number[];
  selectionOptions: SelectionOption[];
  // Confidential pre-reveal state (stripped before building spectator data)
  privatePlayerSelectionId: string | null;
  privatePlayerLockedAt: string | null;
  privateChaserSelectionId: string | null;
  privateChaserLockedAt: string | null;
  // Explicit authorisation flags
  chaserSelectionVisibleToContestant: boolean;
  revealAuthorised: boolean;
  revealCountdownSeconds: number | null;
  outcome: ChaseOutcomePayload | null;
  // Spectator-only community state (never passed into contestant data)
  spectatorCount: number;
  spectators: SpectatorMember[];
  comments: SpectatorComment[];
  reactionTotals: Record<SpectatorReactionType, number>;
  activityStream: BroadcastActivityItem[];
  giftCatalogue: TrcGiftCatalogueItem[];
  giftEligibility: GiftRecipientEligibility[];
  activeGift: QueuedGiftDisplay | null;
  queuedGifts: QueuedGiftDisplay[];
  giftHistory: TrcGiftEngineEvent[];
  broadcastBreakGiftAck: {
    count: number;
    latestSenderName: string;
    label: string;
  } | null;
  // Deterministic sequence counter (replaces Math.random())
  sequenceCounter: number;
}

/**
 * Contestant-authorised data contract.
 * Intentionally excludes spectator comments, audience suggestions, reaction feeds,
 * and live gift interruptions during critical decisions.
 */
export interface ContestantStageData {
  contractType: 'CONTESTANT_AUTHORISED';
  sessionId: string;
  roundTitle: string;
  roundStatusLabel: string;
  phase: ChasePhase;
  player: ParticipantIdentity;
  chaser: ParticipantIdentity;
  boardSteps: BoardStepConfig[];
  offers: ChaseOfferOption[];
  selectedOfferId: string | null;
  playerStep: number;
  chaserStep: number;
  playerTraversedSteps: number[];
  chaserTraversedSteps: number[];
  selectionOptions: SelectionOption[];
  // Player always sees their own lock status and own selection once selected/locked
  playerLockStatus: LockStatus;
  playerPrivateSelection?: RevealedChoiceSummary;
  // Chaser lock status is visible; chaser's private choice is only included if authorised
  chaserLockStatus: LockStatus;
  chaserAuthorisedSelection?: RevealedChoiceSummary;
  revealCountdownSeconds: number | null;
  officialOutcome?: ChaseOutcomePayload;
  // Strictly null during active decision / lock / countdown / reveal phases
  broadcastBreakGiftNotice?: {
    count: number;
    latestSenderName: string;
    label: string;
  };
}

/**
 * Spectator-safe public broadcast data contract.
 * Before revealAuthorised === true, private player/chaser selection properties
 * MUST be completely omitted from this object (not null, not hidden, not empty string).
 */
export interface SpectatorSafeStageData {
  contractType: 'SPECTATOR_SAFE_PUBLIC';
  sessionId: string;
  roundTitle: string;
  roundStatusLabel: string;
  phase: ChasePhase;
  player: ParticipantIdentity;
  chaser: ParticipantIdentity;
  host: ParticipantIdentity;
  boardSteps: BoardStepConfig[];
  publicOffers: ChaseOfferOption[];
  publicSelectedOfferId: string | null;
  playerStep: number;
  chaserStep: number;
  playerTraversedSteps: number[];
  chaserTraversedSteps: number[];
  playerLockStatus: LockStatus;
  playerLockMessage: string;
  chaserLockStatus: LockStatus;
  chaserLockMessage: string;
  revealCountdownSeconds: number | null;
  // Present ONLY after parent controller authorises simultaneous reveal
  officialReveal?: {
    playerSelection: RevealedChoiceSummary;
    chaserSelection: RevealedChoiceSummary;
    outcome?: ChaseOutcomePayload;
  };
  // Spectator-only community & gifting data
  spectatorCount: number;
  spectators: SpectatorMember[];
  comments: SpectatorComment[];
  reactionTotals: Record<SpectatorReactionType, number>;
  activityStream: BroadcastActivityItem[];
  giftCatalogue: TrcGiftCatalogueItem[];
  giftEligibility: GiftRecipientEligibility[];
  activeGift: QueuedGiftDisplay | null;
  queuedGiftCount: number;
  giftsDeferredForTension: boolean;
}

export type ChaseContestantAction =
  | { type: 'SELECT_OFFER'; offerId: string }
  | { type: 'SELECT_DECISION'; optionId: string }
  | { type: 'LOCK_PLAYER_SELECTION' };
