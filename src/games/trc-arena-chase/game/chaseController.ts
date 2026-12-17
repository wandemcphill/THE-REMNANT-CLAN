import type {
  ChaseOutcomeType,
  DemoHarnessState,
  QueuedGiftDisplay,
  SimulatedGiftRequest,
  SpectatorReactionType,
  TrcGiftEngineEvent,
} from './types';
import {
  DEMO_OUTCOME_FIXTURES,
  PARTICIPANT_PRESETS,
  buildGiftEligibility,
  createInitialDemoState,
} from './fixtures';
import { shouldQueueGiftPresentation } from './dataContracts';

const MIN_STEP = 1;
const MAX_STEP = 7;

export function clampBoardStep(step: number): number {
  return Math.max(MIN_STEP, Math.min(MAX_STEP, Math.round(step)));
}

/**
 * Generates exact one-step-at-a-time intermediate steps for token traversal animations.
 * Example: buildTraversalPath(2, 5) => [3, 4, 5]
 */
export function buildTraversalPath(fromStep: number, toStep: number): number[] {
  const start = clampBoardStep(fromStep);
  const end = clampBoardStep(toStep);
  if (start === end) return [];
  const delta = end > start ? 1 : -1;
  const steps: number[] = [];
  for (let current = start + delta; current !== end + delta; current += delta) {
    steps.push(current);
  }
  return steps;
}

function formatDemoTime(seq: number): string {
  const baseMinutes = 52 + Math.floor(seq / 6);
  const hours = 16 + Math.floor(baseMinutes / 60);
  const mins = baseMinutes % 60;
  const secs = (seq % 6) * 10;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function withActivity(
  state: DemoHarnessState,
  kind: 'phase' | 'movement' | 'reaction' | 'gift' | 'reveal',
  text: string,
): DemoHarnessState {
  const nextSeq = state.sequenceCounter + 1;
  const entry = {
    id: `act-${nextSeq}`,
    kind,
    text,
    timestampLabel: formatDemoTime(nextSeq),
  };
  return {
    ...state,
    sequenceCounter: nextSeq,
    activityStream: [entry, ...state.activityStream].slice(0, 12),
  };
}

export function loadDemoFixture(
  playerPresetKey: 'kemi' | 'tobi' = 'kemi',
): DemoHarnessState {
  return createInitialDemoState(playerPresetKey);
}

export function switchPlayerIdentity(
  state: DemoHarnessState,
  presetKey: 'kemi' | 'tobi',
): DemoHarnessState {
  const nextPlayer = PARTICIPANT_PRESETS[presetKey];
  return withActivity(
    {
      ...state,
      player: { ...nextPlayer },
      giftEligibility: buildGiftEligibility(nextPlayer, state.chaser, state.host),
    },
    'phase',
    `Hot-seat identity set to ${nextPlayer.displayName}.`,
  );
}

export function setSelectedOffer(
  state: DemoHarnessState,
  offerId: string,
): DemoHarnessState {
  const offer = state.offers.find((o) => o.id === offerId);
  if (!offer) return state;
  const nextStep = clampBoardStep(offer.boardStep);
  const traversed = buildTraversalPath(state.playerStep, nextStep);
  return withActivity(
    {
      ...state,
      selectedOfferId: offer.id,
      playerStep: nextStep,
      playerTraversedSteps: traversed,
      roundStatusLabel: `${offer.label} Selected`,
    },
    'movement',
    `${offer.label} placed at Step ${nextStep}.`,
  );
}

export function setPlayerPosition(
  state: DemoHarnessState,
  targetStep: number,
): DemoHarnessState {
  const next = clampBoardStep(targetStep);
  const traversed = buildTraversalPath(state.playerStep, next);
  return withActivity(
    {
      ...state,
      playerStep: next,
      playerTraversedSteps: traversed,
    },
    'movement',
    `${state.player.shortName} moved to Step ${next}.`,
  );
}

export function setChaserPosition(
  state: DemoHarnessState,
  targetStep: number,
): DemoHarnessState {
  const next = clampBoardStep(targetStep);
  const traversed = buildTraversalPath(state.chaserStep, next);
  return withActivity(
    {
      ...state,
      chaserStep: next,
      chaserTraversedSteps: traversed,
    },
    'movement',
    `${state.chaser.shortName} moved to Step ${next}.`,
  );
}

export function stagePlayerDecision(
  state: DemoHarnessState,
  optionId: string,
): DemoHarnessState {
  // Prevent accidental edits after lock-in
  if (state.privatePlayerLockedAt !== null) return state;
  if (!state.selectionOptions.some((o) => o.id === optionId)) return state;
  return {
    ...state,
    privatePlayerSelectionId: optionId,
  };
}

export function lockPlayerSelection(
  state: DemoHarnessState,
  optionId?: string,
): DemoHarnessState {
  if (state.privatePlayerLockedAt !== null) return state;
  const chosenId = optionId ?? state.privatePlayerSelectionId ?? 'choice-a';
  if (!state.selectionOptions.some((o) => o.id === chosenId)) return state;
  const nextSeq = state.sequenceCounter + 1;
  const lockedAt = formatDemoTime(nextSeq);
  const chaserAlreadyLocked = state.privateChaserLockedAt !== null;
  const nextPhase = chaserAlreadyLocked ? 'BOTH_LOCKED' : 'PLAYER_LOCKED';
  return withActivity(
    {
      ...state,
      sequenceCounter: nextSeq,
      privatePlayerSelectionId: chosenId,
      privatePlayerLockedAt: lockedAt,
      phase: nextPhase,
      roundStatusLabel: chaserAlreadyLocked
        ? 'Both Selections Locked'
        : 'Player Locked In',
    },
    'phase',
    'Player selection received · LOCKED IN (value concealed).',
  );
}

export function lockChaserSelection(
  state: DemoHarnessState,
  optionId: string = 'choice-b',
): DemoHarnessState {
  if (state.privateChaserLockedAt !== null) return state;
  if (!state.selectionOptions.some((o) => o.id === optionId)) return state;
  const nextSeq = state.sequenceCounter + 1;
  const lockedAt = formatDemoTime(nextSeq);
  const playerAlreadyLocked = state.privatePlayerLockedAt !== null;
  const nextPhase = playerAlreadyLocked ? 'BOTH_LOCKED' : 'CHASER_LOCKED';
  return withActivity(
    {
      ...state,
      sequenceCounter: nextSeq,
      privateChaserSelectionId: optionId,
      privateChaserLockedAt: lockedAt,
      phase: nextPhase,
      roundStatusLabel: playerAlreadyLocked
        ? 'Both Selections Locked'
        : 'Chaser Locked In',
    },
    'phase',
    'Chaser selection received · LOCKED IN (value concealed).',
  );
}

export function startRevealCountdown(
  state: DemoHarnessState,
  seconds: number = 3,
): DemoHarnessState {
  if (
    state.privatePlayerLockedAt === null ||
    state.privateChaserLockedAt === null
  ) {
    return state;
  }
  return withActivity(
    {
      ...state,
      phase: 'REVEAL_COUNTDOWN',
      revealCountdownSeconds: Math.max(1, Math.round(seconds)),
      roundStatusLabel: 'Simultaneous Reveal Incoming',
    },
    'reveal',
    `Reveal countdown started (${Math.max(1, Math.round(seconds))}s).`,
  );
}

export function authoriseSimultaneousReveal(
  state: DemoHarnessState,
  outcomeType?: ChaseOutcomeType,
): DemoHarnessState {
  // Both selections must be locked before reveal can be authorised
  if (
    state.privatePlayerLockedAt === null ||
    state.privateChaserLockedAt === null
  ) {
    return state;
  }

  const resolvedOutcomeType: ChaseOutcomeType =
    outcomeType ??
    (state.outcome ? state.outcome.type : 'CONTINUES');
  const fixtureOutcome = DEMO_OUTCOME_FIXTURES[resolvedOutcomeType];

  return withActivity(
    {
      ...state,
      phase: 'REVEALED',
      revealAuthorised: true,
      revealCountdownSeconds: 0,
      outcome: { ...fixtureOutcome },
      playerStep: fixtureOutcome.playerFinalStep,
      chaserStep: fixtureOutcome.chaserFinalStep,
      playerTraversedSteps: buildTraversalPath(
        state.playerStep,
        fixtureOutcome.playerFinalStep,
      ),
      chaserTraversedSteps: buildTraversalPath(
        state.chaserStep,
        fixtureOutcome.chaserFinalStep,
      ),
      roundStatusLabel: `Revealed · ${fixtureOutcome.headline}`,
    },
    'reveal',
    `Official simultaneous reveal authorised: ${fixtureOutcome.headline}.`,
  );
}

export function applyOfficialOutcome(
  state: DemoHarnessState,
  outcomeType: ChaseOutcomeType,
): DemoHarnessState {
  const fixtureOutcome = DEMO_OUTCOME_FIXTURES[outcomeType];
  const nextPlayerId = state.privatePlayerSelectionId ?? 'choice-a';
  const nextChaserId = state.privateChaserSelectionId ?? 'choice-b';
  const nextSeq = state.sequenceCounter + 1;
  const fallbackLockedAt = formatDemoTime(nextSeq);

  // Flush queued gifts as a broadcast-break acknowledgement for the contestant side
  const totalQueued = state.queuedGifts.length;
  const latestSender =
    totalQueued > 0
      ? state.queuedGifts[state.queuedGifts.length - 1].event.senderName
      : state.giftHistory[0]?.senderName ?? 'TRC Audience';

  const flushedNextActive =
    state.activeGift ?? state.queuedGifts[0] ?? null;
  const remainingQueue = state.activeGift
    ? state.queuedGifts
    : state.queuedGifts.slice(1);

  return withActivity(
    {
      ...state,
      sequenceCounter: nextSeq,
      privatePlayerSelectionId: nextPlayerId,
      privatePlayerLockedAt: state.privatePlayerLockedAt ?? fallbackLockedAt,
      privateChaserSelectionId: nextChaserId,
      privateChaserLockedAt: state.privateChaserLockedAt ?? fallbackLockedAt,
      revealAuthorised: true,
      revealCountdownSeconds: null,
      phase: 'OUTCOME',
      outcome: { ...fixtureOutcome },
      playerStep: fixtureOutcome.playerFinalStep,
      chaserStep: fixtureOutcome.chaserFinalStep,
      playerTraversedSteps: buildTraversalPath(
        state.playerStep,
        fixtureOutcome.playerFinalStep,
      ),
      chaserTraversedSteps: buildTraversalPath(
        state.chaserStep,
        fixtureOutcome.chaserFinalStep,
      ),
      roundStatusLabel: fixtureOutcome.headline,
      activeGift: flushedNextActive
        ? { ...flushedNextActive, status: 'ACTIVE' }
        : null,
      queuedGifts: remainingQueue,
      broadcastBreakGiftAck:
        state.giftHistory.length > 0
          ? {
              count: state.giftHistory.length,
              latestSenderName: latestSender,
              label: `${state.giftHistory.length} broadcast gift${state.giftHistory.length === 1 ? '' : 's'} received during the break`,
            }
          : state.broadcastBreakGiftAck,
    },
    'reveal',
    `Official outcome displayed: ${fixtureOutcome.headline}.`,
  );
}

const REACTION_LABELS: Record<SpectatorReactionType, string> = {
  celebration: 'Celebration surge',
  surprise: 'Audience gasp',
  suspense: 'Suspense wave',
  applause: 'Studio applause',
  encouragement: 'Encouragement pulse',
};

export function triggerSpectatorReaction(
  state: DemoHarnessState,
  reaction: SpectatorReactionType,
): DemoHarnessState {
  const nextTotals = {
    ...state.reactionTotals,
    [reaction]: state.reactionTotals[reaction] + 1,
  };
  return withActivity(
    {
      ...state,
      reactionTotals: nextTotals,
      spectatorCount: state.spectatorCount,
    },
    'reaction',
    `${REACTION_LABELS[reaction]} from live spectators.`,
  );
}

export function addSpectatorComment(
  state: DemoHarnessState,
  authorName: string,
  message: string,
): DemoHarnessState {
  const trimmed = message.trim();
  if (!trimmed) return state;
  const nextSeq = state.sequenceCounter + 1;
  const cleanName = authorName.trim() || 'Live Viewer';
  const initials = cleanName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return {
    ...state,
    sequenceCounter: nextSeq,
    comments: [
      {
        id: `cmt-${nextSeq}`,
        authorId: `spec-custom-${nextSeq}`,
        authorName: cleanName,
        initials: initials || 'LV',
        message: trimmed.slice(0, 180),
        timestampLabel: formatDemoTime(nextSeq).slice(0, 5),
        accent: 'gold' as const,
      },
      ...state.comments,
    ].slice(0, 18),
  };
}

export function triggerSimulatedGift(
  state: DemoHarnessState,
  request: SimulatedGiftRequest,
): DemoHarnessState {
  const catalogueItem = state.giftCatalogue.find(
    (g) => g.giftId === request.giftId,
  );
  const eligibility = state.giftEligibility.find(
    (e) => e.participant.id === request.recipientId,
  );
  if (!catalogueItem || !eligibility || !eligibility.eligible) {
    return state;
  }

  const sender =
    state.spectators.find((s) => s.id === request.senderId) ??
    state.spectators[0];

  const nextSeq = state.sequenceCounter + 1;
  const quantity = Math.max(1, Math.min(10, Math.round(request.quantity)));

  const priorCountForPair = state.giftHistory.filter(
    (e) => e.giftId === request.giftId && e.recipientId === request.recipientId,
  ).length;

  const event: TrcGiftEngineEvent = {
    eventId: `sim-evt-${String(nextSeq).padStart(4, '0')}`,
    giftId: catalogueItem.giftId,
    senderId: sender.id,
    recipientId: eligibility.participant.id,
    senderName: sender.name,
    recipientName: eligibility.participant.shortName,
    quantity,
    comboCount: priorCountForPair + 1,
    dynamicPriceBadge: catalogueItem.displayBadge,
    isSimulated: true,
    createdAtLabel: formatDemoTime(nextSeq),
  };

  const shouldDefer = shouldQueueGiftPresentation(state.phase);
  const displayEntry: QueuedGiftDisplay = {
    event,
    catalogueItem,
    status: shouldDefer || state.activeGift !== null ? 'QUEUED' : 'ACTIVE',
    queuedReason: shouldDefer
      ? 'Deferred during lock / reveal phase to preserve stage clarity'
      : undefined,
  };

  const nextSpectators = state.spectators.map((spec) =>
    spec.id === sender.id
      ? { ...spec, supportCount: spec.supportCount + quantity }
      : spec,
  );

  const nextActive =
    !shouldDefer && state.activeGift === null ? displayEntry : state.activeGift;
  const nextQueued =
    !shouldDefer && state.activeGift === null
      ? state.queuedGifts
      : [...state.queuedGifts, displayEntry];

  const nextHistory = [event, ...state.giftHistory].slice(0, 20);

  return withActivity(
    {
      ...state,
      sequenceCounter: nextSeq,
      spectators: nextSpectators,
      activeGift: nextActive,
      queuedGifts: nextQueued,
      giftHistory: nextHistory,
    },
    'gift',
    shouldDefer
      ? `Simulated ${catalogueItem.name} ×${quantity} queued until after reveal.`
      : `Simulated ${catalogueItem.name} ×${quantity} sent to ${eligibility.participant.shortName}.`,
  );
}

export function advanceGiftQueue(state: DemoHarnessState): DemoHarnessState {
  if (state.queuedGifts.length === 0) {
    return { ...state, activeGift: null };
  }
  if (shouldQueueGiftPresentation(state.phase)) {
    return { ...state, activeGift: null };
  }
  const [nextItem, ...rest] = state.queuedGifts;
  return {
    ...state,
    activeGift: { ...nextItem, status: 'ACTIVE' },
    queuedGifts: rest,
  };
}

export function resetDemonstration(
  state: DemoHarnessState,
): DemoHarnessState {
  const presetKey =
    state.player.id === PARTICIPANT_PRESETS.tobi.id ? 'tobi' : 'kemi';
  return createInitialDemoState(presetKey);
}
