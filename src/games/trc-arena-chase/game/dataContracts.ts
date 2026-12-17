import type {
  ChasePhase,
  ContestantStageData,
  DemoHarnessState,
  RevealedChoiceSummary,
  SpectatorSafeStageData,
} from './types';

const CRITICAL_DECISION_PHASES: ReadonlySet<ChasePhase> = new Set([
  'OFFER_SELECTION',
  'SELECTION_OPEN',
  'PLAYER_LOCKED',
  'CHASER_LOCKED',
  'BOTH_LOCKED',
  'REVEAL_COUNTDOWN',
  'REVEALED',
]);

export function shouldQueueGiftPresentation(phase: ChasePhase): boolean {
  return (
    phase === 'PLAYER_LOCKED' ||
    phase === 'CHASER_LOCKED' ||
    phase === 'BOTH_LOCKED' ||
    phase === 'REVEAL_COUNTDOWN' ||
    phase === 'REVEALED'
  );
}

export function isDecisionPhase(phase: ChasePhase): boolean {
  return CRITICAL_DECISION_PHASES.has(phase);
}

function resolveOptionSummary(
  state: DemoHarnessState,
  optionId: string | null,
  lockedAtLabel: string | null,
): RevealedChoiceSummary | undefined {
  if (!optionId) return undefined;
  const found = state.selectionOptions.find((opt) => opt.id === optionId);
  if (!found) return undefined;
  return {
    optionId: found.id,
    code: found.code,
    label: found.label,
    lockedAtLabel: lockedAtLabel ?? 'Confirmed',
  };
}

function buildPublicBoardSteps(state: DemoHarnessState) {
  return state.boardSteps.map((step) => {
    const playerHere = step.stepNumber === state.playerStep;
    const chaserHere = step.stepNumber === state.chaserStep;
    const traversedP = state.playerTraversedSteps.includes(step.stepNumber);
    const traversedC = state.chaserTraversedSteps.includes(step.stepNumber);
    let traversedBy: 'player' | 'chaser' | 'both' | null = null;
    if (traversedP && traversedC) traversedBy = 'both';
    else if (traversedP) traversedBy = 'player';
    else if (traversedC) traversedBy = 'chaser';

    const selectedOffer = state.offers.find(
      (o) => o.id === state.selectedOfferId && o.boardStep === step.stepNumber,
    );

    const highlighted = Boolean(
      playerHere ||
        chaserHere ||
        selectedOffer ||
        (step.isSafetyZone && state.outcome?.type === 'SAFE_ESCAPED'),
    );

    const highlightTone: 'gold' | 'coral' | 'emerald' | 'neutral' =
      chaserHere && playerHere
        ? 'coral'
        : step.isSafetyZone
          ? 'emerald'
          : chaserHere
            ? 'coral'
            : playerHere
              ? 'gold'
              : selectedOffer
                ? selectedOffer.tone
                : 'neutral';

    return {
      ...step,
      highlighted,
      highlightTone,
      traversedBy,
    };
  });
}

/**
 * Builds the CONTESTANT_AUTHORISED payload.
 * Guarantees:
 * - Zero spectator comments, audience suggestions, reaction feeds, or spectator rosters.
 * - Zero gift interruptions while a decision/reveal is in progress.
 * - Player can see their own private selection; Chaser's selection is only included when authorised or revealed.
 */
export function buildContestantStageData(
  state: DemoHarnessState,
): ContestantStageData {
  const playerLockStatus =
    state.privatePlayerLockedAt !== null ? 'LOCKED_IN' : 'WAITING';
  const chaserLockStatus =
    state.privateChaserLockedAt !== null ? 'LOCKED_IN' : 'WAITING';

  const payload: ContestantStageData = {
    contractType: 'CONTESTANT_AUTHORISED',
    sessionId: state.sessionId,
    roundTitle: state.roundTitle,
    roundStatusLabel: state.roundStatusLabel,
    phase: state.phase,
    player: { ...state.player },
    chaser: { ...state.chaser },
    boardSteps: buildPublicBoardSteps(state),
    offers: state.offers.map((offer) => ({ ...offer })),
    selectedOfferId: state.selectedOfferId,
    playerStep: state.playerStep,
    chaserStep: state.chaserStep,
    playerTraversedSteps: [...state.playerTraversedSteps],
    chaserTraversedSteps: [...state.chaserTraversedSteps],
    selectionOptions: state.selectionOptions.map((opt) => ({ ...opt })),
    playerLockStatus,
    chaserLockStatus,
    revealCountdownSeconds: state.revealCountdownSeconds,
  };

  const privatePlayerSummary = resolveOptionSummary(
    state,
    state.privatePlayerSelectionId,
    state.privatePlayerLockedAt,
  );
  if (privatePlayerSummary) {
    payload.playerPrivateSelection = privatePlayerSummary;
  }

  // Only include Chaser selection if explicitly authorised by game engine OR after simultaneous reveal
  const canRevealChaserToPlayer =
    state.chaserSelectionVisibleToContestant ||
    (state.revealAuthorised &&
      (state.phase === 'REVEALED' || state.phase === 'OUTCOME'));

  if (canRevealChaserToPlayer) {
    const chaserSummary = resolveOptionSummary(
      state,
      state.privateChaserSelectionId,
      state.privateChaserLockedAt,
    );
    if (chaserSummary) {
      payload.chaserAuthorisedSelection = chaserSummary;
    }
  }

  if (
    state.revealAuthorised &&
    (state.phase === 'REVEALED' || state.phase === 'OUTCOME') &&
    state.outcome
  ) {
    payload.officialOutcome = { ...state.outcome };
  }

  // Break-only acknowledgement: never interrupt an active decision or pre-reveal phase
  if (
    !isDecisionPhase(state.phase) &&
    state.broadcastBreakGiftAck &&
    state.broadcastBreakGiftAck.count > 0
  ) {
    payload.broadcastBreakGiftNotice = { ...state.broadcastBreakGiftAck };
  }

  return payload;
}

/**
 * Builds the SPECTATOR_SAFE_PUBLIC payload.
 * CRITICAL: Before revealAuthorised === true (and phase REVEALED | OUTCOME),
 * private player & chaser selections are OMITTED completely from the object graph.
 */
export function buildSpectatorSafeStageData(
  state: DemoHarnessState,
): SpectatorSafeStageData {
  const playerLockStatus =
    state.privatePlayerLockedAt !== null ? 'LOCKED_IN' : 'WAITING';
  const chaserLockStatus =
    state.privateChaserLockedAt !== null ? 'LOCKED_IN' : 'WAITING';

  const canDiscloseReveal =
    state.revealAuthorised &&
    (state.phase === 'REVEALED' || state.phase === 'OUTCOME');

  const payload: SpectatorSafeStageData = {
    contractType: 'SPECTATOR_SAFE_PUBLIC',
    sessionId: state.sessionId,
    roundTitle: state.roundTitle,
    roundStatusLabel: state.roundStatusLabel,
    phase: state.phase,
    player: { ...state.player },
    chaser: { ...state.chaser },
    host: { ...state.host },
    boardSteps: buildPublicBoardSteps(state),
    publicOffers: state.offers.map((offer) => ({ ...offer })),
    publicSelectedOfferId: state.selectedOfferId,
    playerStep: state.playerStep,
    chaserStep: state.chaserStep,
    playerTraversedSteps: [...state.playerTraversedSteps],
    chaserTraversedSteps: [...state.chaserTraversedSteps],
    playerLockStatus,
    playerLockMessage:
      playerLockStatus === 'LOCKED_IN'
        ? 'Player selection received'
        : 'Awaiting player lock',
    chaserLockStatus,
    chaserLockMessage:
      chaserLockStatus === 'LOCKED_IN'
        ? 'Chaser selection received'
        : 'Awaiting chaser lock',
    revealCountdownSeconds: state.revealCountdownSeconds,
    spectatorCount: state.spectatorCount,
    spectators: state.spectators.map((s) => ({ ...s })),
    comments: state.comments.map((c) => ({ ...c })),
    reactionTotals: { ...state.reactionTotals },
    activityStream: state.activityStream.map((a) => ({ ...a })),
    giftCatalogue: state.giftCatalogue.map((g) => ({ ...g })),
    giftEligibility: state.giftEligibility.map((e) => ({
      ...e,
      participant: { ...e.participant },
    })),
    activeGift: state.activeGift
      ? {
          ...state.activeGift,
          event: { ...state.activeGift.event },
          catalogueItem: { ...state.activeGift.catalogueItem },
        }
      : null,
    queuedGiftCount: state.queuedGifts.length,
    giftsDeferredForTension: shouldQueueGiftPresentation(state.phase),
  };

  if (canDiscloseReveal) {
    const playerSelection = resolveOptionSummary(
      state,
      state.privatePlayerSelectionId,
      state.privatePlayerLockedAt,
    );
    const chaserSelection = resolveOptionSummary(
      state,
      state.privateChaserSelectionId,
      state.privateChaserLockedAt,
    );
    if (playerSelection && chaserSelection) {
      payload.officialReveal = {
        playerSelection,
        chaserSelection,
        ...(state.outcome ? { outcome: { ...state.outcome } } : {}),
      };
    }
  }

  return payload;
}

const FORBIDDEN_PRE_REVEAL_KEYS = [
  'privatePlayerSelectionId',
  'privateChaserSelectionId',
  'playerPrivateSelection',
  'chaserAuthorisedSelection',
  'hiddenChoice',
  'hiddenSelection',
  'pendingOutcome',
];

const FORBIDDEN_CONTESTANT_KEYS = [
  'comments',
  'spectators',
  'spectatorCount',
  'reactionTotals',
  'activityStream',
  'giftCatalogue',
  'giftEligibility',
  'activeGift',
  'queuedGifts',
  'queuedGiftCount',
];

/**
 * Audits a serialized spectator payload to guarantee zero leakage of hidden selections
 * or pre-authorisation outcomes.
 */
export function auditSpectatorPayloadSafety(
  payload: SpectatorSafeStageData,
  revealAuthorised: boolean,
): { safe: boolean; violations: string[] } {
  const violations: string[] = [];
  const keys = collectKeys(payload);

  for (const forbidden of FORBIDDEN_PRE_REVEAL_KEYS) {
    if (keys.includes(forbidden)) {
      violations.push(`Forbidden private key present: ${forbidden}`);
    }
  }

  if (!revealAuthorised && 'officialReveal' in payload) {
    violations.push('officialReveal must be omitted before revealAuthorised is true');
  }

  if (!revealAuthorised && payload.phase !== 'REVEALED' && payload.phase !== 'OUTCOME') {
    const raw = JSON.stringify(payload);
    if (raw.includes('choice-a') || raw.includes('choice-b') || raw.includes('choice-c')) {
      violations.push('Hidden option ID leaked inside serialized spectator payload');
    }
  }

  return { safe: violations.length === 0, violations };
}

/**
 * Audits a contestant payload to guarantee zero spectator commentary or gift interruptions
 * during critical decision phases.
 */
export function auditContestantPayloadIsolation(
  payload: ContestantStageData,
): { safe: boolean; violations: string[] } {
  const violations: string[] = [];
  const keys = collectKeys(payload);

  for (const forbidden of FORBIDDEN_CONTESTANT_KEYS) {
    if (keys.includes(forbidden)) {
      violations.push(`Forbidden spectator key entered contestant payload: ${forbidden}`);
    }
  }

  if (isDecisionPhase(payload.phase) && 'broadcastBreakGiftNotice' in payload) {
    violations.push('Gift notice must not appear on contestant payload during active decision');
  }

  return { safe: violations.length === 0, violations };
}

function collectKeys(obj: unknown, seen = new Set<object>()): string[] {
  if (!obj || typeof obj !== 'object') return [];
  if (seen.has(obj)) return [];
  seen.add(obj);
  const found: string[] = [];
  if (Array.isArray(obj)) {
    for (const item of obj) {
      found.push(...collectKeys(item, seen));
    }
    return found;
  }
  for (const [key, value] of Object.entries(obj)) {
    found.push(key);
    found.push(...collectKeys(value, seen));
  }
  return found;
}
