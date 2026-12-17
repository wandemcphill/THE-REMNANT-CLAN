/**
 * Per-viewer projections of the authoritative match state.
 *
 * The server holds the full `WhotMatchState` (every hand, the market order, the shuffle entropy). It never
 * sends that object anywhere. Instead it builds a NEW object for each viewer:
 *
 *  - `toPlayerView(state, userId)`  seated player: own hand in full, opponents' hands replaced by opaque
 *    face-down placeholders (only the count is real), the market replaced by placeholders (only the count is
 *    real), no entropy/seed/idempotency ids.
 *  - `toSpectatorView(state)`       same shape, but *every* hand is placeholders.
 *
 * The result is still a `WhotMatchState`, so the 3D lounge and HUD (written against the full state) render it
 * unchanged, while nothing secret is in the payload to be "hidden by the UI".
 */

import type { WhotCard } from '../cards/catalogue';
import type { WhotMatchState, WhotPlayerState } from './whotEngine';

function hiddenCard(tag: string, index: number): WhotCard {
  return {
    id: `hidden_${tag}_${index}`,
    shape: 'ball',
    number: 0,
    isWhot: false,
    basePointValue: 0,
    starDoubleValue: 0,
  };
}

const hiddenHand = (tag: string, count: number): WhotCard[] =>
  Array.from({ length: Math.max(0, count) }, (_, i) => hiddenCard(tag, i));

function project(state: WhotMatchState, viewerId: string | null): WhotMatchState {
  const players: WhotPlayerState[] = state.players.map((p) => {
    const isViewer = viewerId !== null && p.id === viewerId;
    return {
      id: p.id,
      displayName: p.displayName,
      avatarId: p.avatarId,
      seatIndex: p.seatIndex,
      kind: p.kind,
      aiLevel: undefined,
      hand: isViewer ? p.hand.map((c) => ({ ...c })) : hiddenHand(`p${p.seatIndex}`, p.hand.length),
      roundPoints: state.phase === 'round_over' || state.phase === 'match_over' ? p.roundPoints : 0,
      matchScore: p.matchScore,
      roundsWon: p.roundsWon,
      announcedLastCard: p.announcedLastCard,
      announcedSemiLastCard: p.announcedSemiLastCard,
      missedLastCardPending: isViewer ? p.missedLastCardPending : false,
      connectionStatus: p.connectionStatus,
      ready: p.ready,
      finishedOrder: p.finishedOrder,
    };
  });

  return {
    matchId: state.matchId,
    // The 32-bit seed is meaningless in server matches (WideRNG is keyed by `entropy`), and must not leak.
    seed: 0,
    ruleset: state.ruleset,
    cardTheme: state.cardTheme,
    phase: state.phase,
    roundNumber: state.roundNumber,
    turnNumber: state.turnNumber,
    direction: state.direction,
    activePlayerIndex: state.activePlayerIndex,
    players,
    drawPile: hiddenHand('market', state.drawPile.length),
    discardPile: state.discardPile.map((c) => ({ ...c })),
    activeShape: state.activeShape,
    activeNumber: state.activeNumber,
    pendingPenalty: { ...state.pendingPenalty },
    awaitingWhotPlayerId: state.awaitingWhotPlayerId,
    lastPlayedCardId: state.lastPlayedCardId,
    lastActionSummary: state.lastActionSummary,
    roundWinnerId: state.roundWinnerId,
    matchWinnerId: state.matchWinnerId,
    finalStandings: state.finalStandings.map((s) => ({ ...s })),
    events: state.events.map((e) => ({ ...e, payload: { ...e.payload } })),
    processedActionIds: [],
    forfeitedPlayerIds: [...(state.forfeitedPlayerIds ?? [])],
  };
}

/** Seated player's view: own hand only. */
export function toPlayerView(state: WhotMatchState, viewerUserId: string): WhotMatchState {
  return project(state, viewerUserId);
}

/** Spectator view: no hand, no market order. */
export function toSpectatorView(state: WhotMatchState): WhotMatchState {
  return project(state, null);
}

/** Cards that appear anywhere in a projection and are NOT public. Used by leak tests. */
export function collectRevealedCardIds(view: WhotMatchState): string[] {
  const ids: string[] = [];
  for (const p of view.players) for (const c of p.hand) if (!c.id.startsWith('hidden_')) ids.push(c.id);
  for (const c of view.drawPile) if (!c.id.startsWith('hidden_')) ids.push(c.id);
  return ids;
}
