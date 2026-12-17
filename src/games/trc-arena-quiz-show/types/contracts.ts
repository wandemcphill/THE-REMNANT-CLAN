// ============================================================================
// EKO PRIME ARENA — STRICTLY SEPARATED BROADCAST DATA CONTRACTS
// ============================================================================
// Architectural Security Rule:
// `ContestantStageData` and `SpectatorSafeData` are completely separate types
// and separate runtime objects. During active answering, `SpectatorSafeData`
// NEVER contains active question text, answer options, private selections,
// or the correct answer.
// ============================================================================

export type ContestantStatus = 'WAITING' | 'ON_TURN' | 'BUZZED_IN' | 'ELIMINATED';

export type AnswerOptionId = 'A' | 'B' | 'C' | 'D';

export type CountdownVisualStatus = 'IDLE' | 'NORMAL' | 'WARNING' | 'CRITICAL' | 'EXPIRED';

export type GameBroadcastStatus =
  | 'STANDBY'
  | 'QUESTION_ACTIVE'
  | 'BUZZER_OPEN'
  | 'CONTESTANT_BUZZED'
  | 'ANSWER_LOCKED'
  | 'QUESTION_CLOSED'
  | 'OFFICIAL_REVEAL';

export type SpectatorBroadcastPhase =
  | 'STANDBY'
  | 'ACTIVE_ANSWERING'
  | 'ANSWERS_LOCKED'
  | 'PUBLIC_REVEAL';

export type ReactionType = 'APPLAUSE' | 'CELEBRATION' | 'SURPRISE' | 'ENCOURAGEMENT';

export type DemoViewMode = 'contestant' | 'spectator' | 'controls';

export type TriviaCategoryId = 'lagos-culture' | 'afrobeats' | 'nollywood' | 'tech-gaming';

export interface TriviaCategoryMeta {
  id: TriviaCategoryId;
  label: string;
  shortLabel: string;
  tagline: string;
  accentColor: string;
  icon: string;
}

export interface CountdownState {
  remainingSeconds: number;
  totalSeconds: number;
  status: CountdownVisualStatus;
  label?: string;
}

export interface ContestantPublicProfile {
  id: string;
  code: string;
  name: string;
  city: string;
  avatar: string;
  score: number;
  scoreDelta: number | null;
  scoreDeltaSeq: number;
  status: ContestantStatus;
  isLocalContestant?: boolean;
}

export interface AnswerChoice {
  id: AnswerOptionId;
  text: string;
}

export interface ActiveQuestionPayload {
  id: string;
  category: string;
  difficulty: 'STANDARD' | 'CHALLENGE' | 'PRIME';
  text: string;
  options: [AnswerChoice, AnswerChoice, AnswerChoice, AnswerChoice];
}

export interface BuzzerState {
  enabled: boolean;
  lockedReason: string | null;
  buzzedContestantId: string | null;
  buzzedContestantName: string | null;
  buzzTimestampLabel: string | null;
  buzzSeq: number;
}

export interface ContestantRevealPayload {
  isRevealed: boolean;
  correctOptionId: AnswerOptionId | null;
  contestantResult: 'CORRECT' | 'INCORRECT' | 'NONE';
  explanationTitle: string;
  explanationText: string;
}

export interface StreakData {
  current: number;
  multiplier: number;
  label: string;
  active: boolean;
}

export type HostReactionState =
  | 'IDLE_PRESENTING'
  | 'QUESTION_REVEAL'
  | 'CORRECT_CELEBRATION'
  | 'LIGHTNING_STREAK';

export interface HostPresenterState {
  hostName: string;
  hostRole: string;
  hostAvatar: string;
  reaction: HostReactionState;
  badgeLabel: string;
  headline: string;
  commentary: string;
  accentTone: 'gold' | 'emerald' | 'coral' | 'cyan';
  reactionSeq: number;
  streakLevel: number;
}

/**
 * PRIVATE CONTESTANT CONTRACT
 * Authorized ONLY for QuizContestantStage.
 * Contains ZERO spectator comments, audience hints, or interruptive gift feeds.
 */
export interface ContestantStageData {
  brandTitle: string;
  roundLabel: string;
  roundCategory: TriviaCategoryMeta;
  questionNumber: number;
  totalQuestions: number;
  gameStatus: GameBroadcastStatus;
  countdown: CountdownState;
  contestants: ContestantPublicProfile[];
  activeQuestion: ActiveQuestionPayload | null;
  buzzer: BuzzerState;
  selectedOptionId: AnswerOptionId | null;
  answerLocked: boolean;
  reveal: ContestantRevealPayload;
  streak: StreakData;
  audiencePoll: {
    active: boolean;
    used: boolean;
    totalVotes: number;
    percentages: Record<AnswerOptionId, number>;
  };
  lightningRoundActive: boolean;
  coinMultiplier: 1 | 2;
  hostPresenter: HostPresenterState;
  breakAcknowledgement: string | null;
}

// ============================================================================
// SPECTATOR-SAFE PUBLIC BROADCAST CONTRACT
// ============================================================================

export interface PublicBuzzerEvent {
  contestantId: string;
  contestantName: string;
  contestantCode: string;
  timestampLabel: string;
  seq: number;
}

export interface PublicContestantResponse {
  contestantId: string;
  contestantName: string;
  selectedOptionId: AnswerOptionId;
  isCorrect: boolean;
}

/**
 * Supplied ONLY after answers are locked and the question is officially closed.
 */
export interface PublicRevealPayload {
  questionId: string;
  category: string;
  difficulty: 'STANDARD' | 'CHALLENGE' | 'PRIME';
  questionText: string;
  options: [AnswerChoice, AnswerChoice, AnswerChoice, AnswerChoice];
  correctOptionId: AnswerOptionId;
  explanationTitle: string;
  explanationText: string;
  authorisedResponses: PublicContestantResponse[];
}

export interface SpectatorMember {
  id: string;
  name: string;
  initials: string;
  badgeColor: string;
  tier: 'VIP' | 'SUPPORTER' | 'VIEWER';
  online: boolean;
}

export interface TopSupporter {
  id: string;
  name: string;
  initials: string;
  pointsLabel: string;
  rank: number;
}

export interface SpectatorComment {
  id: string;
  senderName: string;
  senderBadge?: string;
  text: string;
  timestamp: string;
}

export interface SpectatorActivityItem {
  id: string;
  kind: 'REACTION' | 'GIFT' | 'STAGE' | 'MILESTONE';
  text: string;
  timestamp: string;
}

export interface GiftCatalogueItem {
  giftId: string;
  name: string;
  tagline: string;
  tier: 'GOLD' | 'CORAL' | 'EMERALD' | 'PRIME';
  accentColor: string;
  iconKey: 'crown' | 'spark' | 'drum' | 'trophy' | 'star' | 'comet';
  simulatedBadge: string;
}

export interface GiftRecipient {
  id: string;
  name: string;
  role: 'CONTESTANT' | 'HOST' | 'PRODUCER';
  avatar: string;
  eligible: boolean;
  ineligibleReason?: string;
}

/**
 * Reusable Gift Presentation Adapter Event Contract
 * Compatible with external gift animation module integration.
 */
export interface GiftPresentationEvent {
  eventId: string;
  giftId: string;
  giftName: string;
  giftAccent: string;
  giftIconKey: GiftCatalogueItem['iconKey'];
  senderId: string;
  recipientId: string;
  senderName: string;
  recipientName: string;
  quantity: number;
  comboCount?: number;
  dynamicPriceBadge?: string;
  isSimulated: true;
}

export interface AudiencePollSnapshot {
  active: boolean;
  used: boolean;
  totalVotes: number;
  votes: Record<AnswerOptionId, number>;
  percentages: Record<AnswerOptionId, number>;
  spectatorVotedOption: AnswerOptionId | null;
}

/**
 * PUBLIC SPECTATOR-SAFE CONTRACT
 * Authorized for QuizSpectatorStage.
 * Strictly omits active question text, answer options, private selections,
 * and correct answers during active answering (`publicReveal === null`).
 */
export interface SpectatorSafeData {
  brandTitle: string;
  roundLabel: string;
  roundCategory: TriviaCategoryMeta;
  questionNumber: number;
  totalQuestions: number;
  broadcastPhase: SpectatorBroadcastPhase;
  stageHeadline: string;
  stageSubline: string;
  cameraLabel: string;
  countdown: CountdownState;
  contestants: ContestantPublicProfile[];
  buzzerEvent: PublicBuzzerEvent | null;
  spectatorCount: number;
  spectators: SpectatorMember[];
  topSupporters: TopSupporter[];
  comments: SpectatorComment[];
  activityFeed: SpectatorActivityItem[];
  reactionCounts: Record<ReactionType, number>;
  lastReaction: { type: ReactionType; seq: number } | null;
  giftCatalogue: GiftCatalogueItem[];
  eligibleRecipients: GiftRecipient[];
  giftQueue: GiftPresentationEvent[];
  activeGift: GiftPresentationEvent | null;
  audiencePoll: AudiencePollSnapshot;
  lightningRoundActive: boolean;
  coinMultiplier: 1 | 2;
  hostPresenter: HostPresenterState;
  publicReveal: PublicRevealPayload | null;
}

export interface GlobalSettings {
  lowData: boolean;
  muted: boolean;
  reducedMotion: boolean;
}

export interface StageFxEvent {
  type: 'BUZZ' | 'CORRECT' | 'INCORRECT' | 'SCORE_BURST' | 'GIFT' | 'REVEAL' | 'VIEW_CHANGE';
  accent?: string;
  intensity?: number;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    view: DemoViewMode;
    score: number;
    lives: number;
    player: {
      contestantCount: number;
      activeContestantId: string;
      phase: GameBroadcastStatus;
      spectatorPhase: SpectatorBroadcastPhase;
      categoryId: TriviaCategoryId;
      categoryLabel: string;
      questionId: string;
      streak: number;
      audiencePollActive: boolean;
      audiencePollTotalVotes: number;
      lightningRoundActive: boolean;
      coinMultiplier: 1 | 2;
      hostReaction: HostReactionState;
    };
    spectatorLeakCheck: {
      hasActiveQuestionInSpectatorPayload: boolean;
      hasHiddenDomInSpectatorStage: boolean;
    };
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setView(view: DemoViewMode): void;
  dismissTitle(): void;
  triggerDemoAction(action: string, payload?: unknown): void;
}
