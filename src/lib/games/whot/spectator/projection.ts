/**
 * Mandatory Spectator Privacy Boundary & Join-Next-Round FIFO Queue.
 * toSpectatorProjection constructs a brand-new sanitized object containing
 * ZERO private hands, ZERO draw pile cards, and ZERO hidden engine state.
 */

import type { CardThemeId, PlayableShape, WhotCard } from '@/lib/games/whot/cards/catalogue';
import type { MatchPhase, PendingPenaltyState, WhotMatchState } from '@/lib/games/whot/engine/whotEngine';
import type { TurnDirection } from '@/lib/games/whot/rulesets/types';

export interface SpectatorPublicPlayer {
  readonly id: string;
  readonly displayName: string;
  /** Public TRC identity fields are enriched by the authenticated match route; absent for offline/bot seats. */
  readonly username?: string | null;
  readonly profilePhotoUrl?: string | null;
  readonly avatarId: string;
  readonly seatIndex: number;
  readonly kind: 'human' | 'computer';
  readonly cardCount: number;
  readonly roundPoints: number;
  readonly matchScore: number;
  readonly roundsWon: number;
  readonly announcedLastCard: boolean;
  readonly connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  readonly isActiveTurn: boolean;
}

export interface SpectatorPublicProjection {
  readonly matchId: string;
  readonly rulesetId: string;
  readonly rulesetName: string;
  readonly cardTheme: CardThemeId;
  readonly phase: MatchPhase;
  readonly roundNumber: number;
  readonly turnNumber: number;
  readonly direction: TurnDirection;
  readonly activePlayerId: string;
  readonly activeShape: PlayableShape;
  readonly activeNumber: number;
  readonly topDiscardCard: WhotCard | null;
  readonly discardCount: number;
  readonly marketRemainingCount: number;
  readonly pendingPenalty: Readonly<PendingPenaltyState>;
  readonly lastActionSummary: string;
  readonly roundWinnerId: string | null;
  readonly matchWinnerId: string | null;
  readonly players: readonly SpectatorPublicPlayer[];
  readonly recentPublicEvents: readonly {
    eventId: string;
    seq: number;
    type: string;
    actorId?: string;
    summary: string;
  }[];
  readonly broadcastDelayMs: number;
  readonly projectedAtUtc: string;
}

/**
 * Constructs a completely new spectator-safe public projection.
 * Guaranteed never to include player private hands, hidden deck order, or secret cards.
 */
export type WhotPlayerPublicIdentity = { username?: string | null; profilePhotoUrl?: string | null };

export function toSpectatorProjection(
  state: WhotMatchState,
  broadcastDelayMs = 0,
  identities: Readonly<Record<string, WhotPlayerPublicIdentity>> = {}
): SpectatorPublicProjection {
  const activePlayer = state.players[state.activePlayerIndex];
  const topCard = state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null;

  const players: SpectatorPublicPlayer[] = state.players.map((p, idx) => ({
    id: p.id,
    displayName: p.displayName,
    username: identities[p.id]?.username ?? null,
    profilePhotoUrl: identities[p.id]?.profilePhotoUrl ?? null,
    avatarId: p.avatarId,
    seatIndex: p.seatIndex,
    kind: p.kind,
    cardCount: p.hand.length,
    roundPoints: p.roundPoints,
    matchScore: p.matchScore,
    roundsWon: p.roundsWon,
    announcedLastCard: p.announcedLastCard,
    connectionStatus: p.connectionStatus,
    isActiveTurn: idx === state.activePlayerIndex && state.phase === 'playing',
  }));

  const recentPublicEvents = state.events.slice(-12).map((evt) => ({
    eventId: evt.eventId,
    seq: evt.seq,
    type: evt.type,
    actorId: evt.actorId,
    summary: `${evt.type}${evt.actorId ? ` (${evt.actorId})` : ''}`,
  }));

  return Object.freeze({
    matchId: state.matchId,
    rulesetId: state.ruleset.id,
    rulesetName: state.ruleset.name,
    cardTheme: state.cardTheme,
    phase: state.phase,
    roundNumber: state.roundNumber,
    turnNumber: state.turnNumber,
    direction: state.direction,
    activePlayerId: activePlayer?.id ?? '',
    activeShape: state.activeShape,
    activeNumber: state.activeNumber,
    topDiscardCard: topCard ? { ...topCard } : null,
    discardCount: state.discardPile.length,
    marketRemainingCount: state.drawPile.length,
    pendingPenalty: { ...state.pendingPenalty },
    lastActionSummary: state.lastActionSummary,
    roundWinnerId: state.roundWinnerId,
    matchWinnerId: state.matchWinnerId,
    players,
    recentPublicEvents,
    broadcastDelayMs,
    projectedAtUtc: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Spectator Request to Join Next Game or Round (Section 79)
// ---------------------------------------------------------------------------

export type JoinRequestTarget = 'next_game' | 'next_round';
export type JoinRequestStatus =
  | 'queued'
  | 'invited'
  | 'confirmed_seated'
  | 'cancelled'
  | 'declined'
  | 'rejected';

export interface SpectatorJoinRequest {
  requestId: string;
  roomId: string;
  spectatorId: string;
  displayName: string;
  avatarId: string;
  target: JoinRequestTarget;
  requestedAtSeq: number;
  status: JoinRequestStatus;
  buyInRequired: number;
  termsAccepted: boolean;
  walletReservationId?: string;
}

export interface RoomNextRoundQueueState {
  roomId: string;
  isTournament: boolean;
  tournamentRegistrationClosed: boolean;
  allowMidMatchRoundReplacement: boolean;
  maxCapacity: number;
  currentSeatCount: number;
  buyInAmount: number;
  isHandInProgress: boolean;
  fifoQueue: SpectatorJoinRequest[];
  nextSeq: number;
}

export function createNextRoundQueue(params: {
  roomId: string;
  isTournament: boolean;
  tournamentRegistrationClosed?: boolean;
  allowMidMatchRoundReplacement: boolean;
  maxCapacity: number;
  currentSeatCount: number;
  buyInAmount: number;
  isHandInProgress: boolean;
}): RoomNextRoundQueueState {
  return {
    roomId: params.roomId,
    isTournament: params.isTournament,
    tournamentRegistrationClosed: params.tournamentRegistrationClosed ?? false,
    allowMidMatchRoundReplacement: params.allowMidMatchRoundReplacement,
    maxCapacity: params.maxCapacity,
    currentSeatCount: params.currentSeatCount,
    buyInAmount: params.buyInAmount,
    isHandInProgress: params.isHandInProgress,
    fifoQueue: [],
    nextSeq: 1,
  };
}

export function requestJoinNextRound(
  queue: RoomNextRoundQueueState,
  input: {
    spectatorId: string;
    displayName: string;
    avatarId: string;
    target: JoinRequestTarget;
    termsAccepted: boolean;
  }
): { ok: boolean; error?: string; queue: RoomNextRoundQueueState; position?: number; request?: SpectatorJoinRequest } {
  // Enforce tournament restriction: spectators cannot enter an existing bracket after registration closes
  if (queue.isTournament && queue.tournamentRegistrationClosed) {
    return {
      ok: false,
      error: 'Tournament registration is closed. Spectators cannot enter an active tournament bracket.',
      queue,
    };
  }

  if (input.target === 'next_round' && !queue.allowMidMatchRoundReplacement) {
    return {
      ok: false,
      error: 'This room does not accept replacement participants between rounds. Request Next Game instead.',
      queue,
    };
  }

  if (queue.buyInAmount > 0 && !input.termsAccepted) {
    return {
      ok: false,
      error: 'You must review and confirm the published buy-in and prize-sharing terms before joining the waiting list.',
      queue,
    };
  }

  const existing = queue.fifoQueue.find(
    (r) => r.spectatorId === input.spectatorId && (r.status === 'queued' || r.status === 'invited')
  );
  if (existing) {
    const active = queue.fifoQueue.filter((r) => r.status === 'queued' || r.status === 'invited');
    return {
      ok: true,
      queue,
      position: active.findIndex((r) => r.requestId === existing.requestId) + 1,
      request: existing,
    };
  }

  const req: SpectatorJoinRequest = {
    requestId: `jn_${queue.roomId}_${queue.nextSeq}`,
    roomId: queue.roomId,
    spectatorId: input.spectatorId,
    displayName: input.displayName,
    avatarId: input.avatarId,
    target: input.target,
    requestedAtSeq: queue.nextSeq,
    status: 'queued',
    buyInRequired: queue.buyInAmount,
    termsAccepted: input.termsAccepted,
  };

  const nextQueue: RoomNextRoundQueueState = {
    ...queue,
    nextSeq: queue.nextSeq + 1,
    fifoQueue: [...queue.fifoQueue, req],
  };

  const active = nextQueue.fifoQueue.filter((r) => r.status === 'queued' || r.status === 'invited');
  return {
    ok: true,
    queue: nextQueue,
    position: active.length,
    request: req,
  };
}

export function cancelJoinNextRound(
  queue: RoomNextRoundQueueState,
  spectatorId: string
): RoomNextRoundQueueState {
  return {
    ...queue,
    fifoQueue: queue.fifoQueue.map((r) =>
      r.spectatorId === spectatorId && (r.status === 'queued' || r.status === 'invited')
        ? { ...r, status: 'cancelled' as const }
        : r
    ),
  };
}

/**
 * Allocates available seats at a valid round/game boundary strictly in FIFO order.
 * Strictly blocks mid-hand seat allocation!
 */
export function allocateSeatsAtBoundary(
  queue: RoomNextRoundQueueState,
  boundary: 'round_boundary' | 'game_boundary',
  reserveWallet?: (spectatorId: string, buyIn: number) => { ok: boolean; reservationId?: string; error?: string }
): {
  ok: boolean;
  error?: string;
  queue: RoomNextRoundQueueState;
  seatedRequests: SpectatorJoinRequest[];
} {
  if (queue.isHandInProgress) {
    return {
      ok: false,
      error: 'Cannot allocate spectator seats during an active hand. Wait for round or game boundary.',
      queue,
      seatedRequests: [],
    };
  }
  if (queue.isTournament && queue.tournamentRegistrationClosed) {
    return {
      ok: false,
      error: 'Tournament bracket is locked.',
      queue,
      seatedRequests: [],
    };
  }

  let seatsOpen = Math.max(0, queue.maxCapacity - queue.currentSeatCount);
  const seatedRequests: SpectatorJoinRequest[] = [];
  const updatedQueue = queue.fifoQueue.map((req) => {
    if (seatsOpen <= 0) return req;
    if (req.status !== 'queued' && req.status !== 'invited') return req;
    if (boundary === 'round_boundary' && req.target === 'next_game') return req;

    if (queue.buyInAmount > 0) {
      if (!reserveWallet) return req;
      const res = reserveWallet(req.spectatorId, queue.buyInAmount);
      if (!res.ok) {
        return { ...req, status: 'rejected' as const };
      }
      seatsOpen -= 1;
      const confirmed: SpectatorJoinRequest = {
        ...req,
        status: 'confirmed_seated',
        walletReservationId: res.reservationId,
      };
      seatedRequests.push(confirmed);
      return confirmed;
    }

    seatsOpen -= 1;
    const confirmed: SpectatorJoinRequest = { ...req, status: 'confirmed_seated' };
    seatedRequests.push(confirmed);
    return confirmed;
  });

  return {
    ok: true,
    queue: {
      ...queue,
      currentSeatCount: queue.currentSeatCount + seatedRequests.length,
      fifoQueue: updatedQueue,
    },
    seatedRequests,
  };
}
