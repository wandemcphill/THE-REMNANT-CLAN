/**
 * Authoritative, deterministic, event-driven Nigerian Whot Game Engine.
 * Drives all human and computer moves; UI components never make independent rule decisions.
 */

import {
  CANONICAL_WHOT_DECK,
  CARD_BY_ID,
  PLAYABLE_SHAPES,
  type CardThemeId,
  type PlayableShape,
  type WhotCard,
} from '@/lib/games/whot/cards/catalogue';
import type { TurnDirection, WhotRuleset } from '@/lib/games/whot/rulesets/types';
import { SeededRNG, WideRNG, type RandomSource } from '@/lib/games/whot/engine/prng';

export type PlayerKind = 'human' | 'computer';
export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface PlayerSeatConfig {
  id: string;
  displayName: string;
  avatarId: string;
  kind: PlayerKind;
  aiLevel?: number;
}

export interface WhotPlayerState {
  id: string;
  displayName: string;
  avatarId: string;
  seatIndex: number;
  kind: PlayerKind;
  aiLevel?: number;
  hand: WhotCard[];
  roundPoints: number;
  matchScore: number;
  roundsWon: number;
  announcedLastCard: boolean;
  announcedSemiLastCard: boolean;
  missedLastCardPending: boolean;
  connectionStatus: ConnectionStatus;
  ready: boolean;
  finishedOrder: number | null;
}

export type PendingPenaltyType = 'none' | 'pick_two' | 'pick_three';

export interface PendingPenaltyState {
  type: PendingPenaltyType;
  accumulatedCards: number;
  sourcePlayerId: string | null;
  stackDepth: number;
}

export type GameEventType =
  | 'MatchCreated'
  | 'CardsDealt'
  | 'TurnStarted'
  | 'CardPlayed'
  | 'WhotShapeDeclared'
  | 'PenaltyAccumulated'
  | 'CardsDrawn'
  | 'PlayerSuspended'
  | 'GeneralMarketTriggered'
  | 'HoldOnTriggered'
  | 'LastCardAnnounced'
  | 'MissedLastCardPenalty'
  | 'CheckUpDeclared'
  | 'DeckReshuffled'
  | 'PlayerForfeited'
  | 'RoundEnded'
  | 'MatchEnded'
  | 'TournamentAdvanced';

export interface WhotGameEvent {
  eventId: string;
  seq: number;
  type: GameEventType;
  timestampMs: number;
  actorId?: string;
  payload: Record<string, unknown>;
}

export type MatchPhase =
  | 'playing'
  | 'awaiting_whot_shape'
  | 'round_over'
  | 'match_over'
  | 'cancelled';

export interface WhotMatchState {
  matchId: string;
  seed: number;
  ruleset: WhotRuleset;
  cardTheme: CardThemeId;
  phase: MatchPhase;
  roundNumber: number;
  turnNumber: number;
  direction: TurnDirection;
  activePlayerIndex: number;
  players: WhotPlayerState[];
  drawPile: WhotCard[];
  discardPile: WhotCard[];
  activeShape: PlayableShape;
  activeNumber: number;
  pendingPenalty: PendingPenaltyState;
  awaitingWhotPlayerId: string | null;
  lastPlayedCardId: string | null;
  lastActionSummary: string;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  finalStandings: { playerId: string; position: number; score: number; cardsLeft: number }[];
  events: WhotGameEvent[];
  processedActionIds: string[];
  /**
   * 128-bit hex secret used to shuffle (WideRNG) in server-authoritative matches. Never leaves the server:
   * every client projection drops it. Offline solo matches omit it and fall back to the 32-bit seed.
   */
  entropy?: string;
  /** Players removed mid-match, in the order they left (latest forfeiter ranks highest among the forfeited). */
  forfeitedPlayerIds?: string[];
}

export interface LegalMovesResult {
  playableCardIds: string[];
  canDraw: boolean;
  mustResolvePenalty: boolean;
  canDeclareLastCard: boolean;
  mustChooseWhotShape: boolean;
}

export type PlayerAction =
  | { actionId?: string; type: 'play_card'; playerId: string; cardId: string; declaredShape?: PlayableShape }
  | { actionId?: string; type: 'declare_whot_shape'; playerId: string; shape: PlayableShape }
  | { actionId?: string; type: 'draw_card'; playerId: string }
  | { actionId?: string; type: 'announce_last_card'; playerId: string }
  | { actionId?: string; type: 'start_next_round' }
  /** Server-only: removes a player who disconnected past the grace period, timed out repeatedly or resigned. */
  | { actionId?: string; type: 'forfeit_player'; playerId: string };

function makeEvent(
  state: WhotMatchState,
  type: GameEventType,
  actorId: string | undefined,
  payload: Record<string, unknown>
): WhotGameEvent {
  const seq = state.events.length + 1;
  return {
    eventId: `${state.matchId}_evt_${seq}`,
    seq,
    type,
    timestampMs: 1700000000000 + seq * 100,
    actorId,
    payload,
  };
}

function getNextIndex(currentIndex: number, count: number, direction: TurnDirection, steps = 1): number {
  const delta = direction === 'clockwise' ? steps : -steps;
  return (((currentIndex + delta) % count) + count) % count;
}

export function calculateHandPoints(hand: readonly WhotCard[], ruleset: WhotRuleset): number {
  return hand.reduce((sum, card) => {
    if (ruleset.scoringSystem === 'classic_star_double') {
      return sum + card.starDoubleValue;
    }
    return sum + card.basePointValue;
  }, 0);
}

/**
 * Creates a brand-new seeded Whot match state and deals the opening round.
 */
export function createWhotMatch(params: {
  matchId: string;
  seed: number;
  ruleset: WhotRuleset;
  cardTheme?: CardThemeId;
  seats: readonly PlayerSeatConfig[];
  entropy?: string;
}): WhotMatchState {
  const { matchId, seed, ruleset, seats } = params;
  if (seats.length < ruleset.minPlayers || seats.length > ruleset.maxPlayers) {
    throw new Error(
      `Invalid player count ${seats.length} for ruleset ${ruleset.id} (allowed ${ruleset.minPlayers}-${ruleset.maxPlayers}).`
    );
  }

  const players: WhotPlayerState[] = seats.map((s, idx) => ({
    id: s.id,
    displayName: s.displayName,
    avatarId: s.avatarId,
    seatIndex: idx,
    kind: s.kind,
    aiLevel: s.aiLevel,
    hand: [],
    roundPoints: 0,
    matchScore: 0,
    roundsWon: 0,
    announcedLastCard: false,
    announcedSemiLastCard: false,
    missedLastCardPending: false,
    connectionStatus: 'connected',
    ready: true,
    finishedOrder: null,
  }));

  const state: WhotMatchState = {
    matchId,
    seed,
    ruleset,
    cardTheme: params.cardTheme ?? 'classic_nigerian',
    phase: 'playing',
    roundNumber: 1,
    turnNumber: 1,
    direction: ruleset.initialDirection,
    activePlayerIndex: 0,
    players,
    drawPile: [],
    discardPile: [],
    activeShape: 'ball',
    activeNumber: 1,
    pendingPenalty: {
      type: 'none',
      accumulatedCards: 0,
      sourcePlayerId: null,
      stackDepth: 0,
    },
    awaitingWhotPlayerId: null,
    lastPlayedCardId: null,
    lastActionSummary: 'Match initialized.',
    roundWinnerId: null,
    matchWinnerId: null,
    finalStandings: [],
    events: [],
    processedActionIds: [],
    forfeitedPlayerIds: [],
    ...(params.entropy ? { entropy: params.entropy } : {}),
  };

  state.events.push(
    makeEvent(state, 'MatchCreated', undefined, {
      matchId,
      rulesetId: ruleset.id,
      rulesetVersion: ruleset.version,
      playerCount: players.length,
    })
  );

  dealRound(state, 1);
  return state;
}

function makeRng(state: WhotMatchState, kind: 'round' | 'reshuffle', salt: number): RandomSource {
  if (state.entropy) return new WideRNG(state.entropy, kind === 'round' ? salt : 0x40000000 + salt);
  return new SeededRNG(kind === 'round' ? state.seed + salt * 7919 : state.seed + salt);
}

function dealRound(state: WhotMatchState, roundNumber: number): void {
  const rng = makeRng(state, 'round', roundNumber);
  const deck = rng.shuffle(CANONICAL_WHOT_DECK);

  state.roundNumber = roundNumber;
  state.turnNumber = 1;
  state.phase = 'playing';
  state.direction = state.ruleset.initialDirection;
  state.activePlayerIndex = (roundNumber - 1) % state.players.length;
  state.pendingPenalty = {
    type: 'none',
    accumulatedCards: 0,
    sourcePlayerId: null,
    stackDepth: 0,
  };
  state.awaitingWhotPlayerId = null;
  state.roundWinnerId = null;

  for (const player of state.players) {
    player.hand = [];
    player.roundPoints = 0;
    player.announcedLastCard = false;
    player.announcedSemiLastCard = false;
    player.missedLastCardPending = false;
    player.finishedOrder = null;
  }

  for (let c = 0; c < state.ruleset.startingHandSize; c++) {
    for (const player of state.players) {
      const card = deck.pop();
      if (card) player.hand.push(card);
    }
  }

  // Pick a non-special starter card where possible so round opens cleanly.
  const specialStarterNumbers = new Set([1, 2, 5, 8, 14, 20]);
  let starterIdx = deck.findIndex((c) => !c.isWhot && !specialStarterNumbers.has(c.number));
  if (starterIdx === -1) {
    starterIdx = deck.findIndex((c) => !c.isWhot);
  }
  if (starterIdx === -1) starterIdx = 0;

  const [starter] = deck.splice(starterIdx, 1);
  state.discardPile = [starter];
  state.drawPile = deck;
  state.activeShape = starter.isWhot ? 'ball' : (starter.shape as PlayableShape);
  state.activeNumber = starter.number;
  state.lastPlayedCardId = starter.id;
  state.lastActionSummary = `Round ${roundNumber} dealt. Opening card: ${starter.shape.toUpperCase()} ${starter.number}.`;

  state.events.push(
    makeEvent(state, 'CardsDealt', undefined, {
      roundNumber,
      startingHandSize: state.ruleset.startingHandSize,
      starterCardId: starter.id,
      activeShape: state.activeShape,
      activeNumber: state.activeNumber,
    })
  );

  state.events.push(
    makeEvent(state, 'TurnStarted', state.players[state.activePlayerIndex].id, {
      playerId: state.players[state.activePlayerIndex].id,
      turnNumber: state.turnNumber,
    })
  );
}

/**
 * Determines whether a specific card can be played by the active player right now.
 */
export function isCardPlayable(state: WhotMatchState, card: WhotCard, player: WhotPlayerState): boolean {
  const rs = state.ruleset;

  // Penalty defense phase
  if (state.pendingPenalty.type !== 'none' && state.pendingPenalty.accumulatedCards > 0) {
    const ps = rs.penaltyStacking;
    if (state.pendingPenalty.type === 'pick_two') {
      if (card.number === 2 && rs.specialCards.pickTwo.enabled && ps.allowPickTwoStacking) {
        return state.pendingPenalty.accumulatedCards + rs.specialCards.pickTwo.penaltyCount <= ps.maxAccumulatedPenalty;
      }
      if (card.number === 5 && rs.specialCards.pickThree.enabled && ps.allowCrossStacking) {
        return state.pendingPenalty.accumulatedCards + rs.specialCards.pickThree.penaltyCount <= ps.maxAccumulatedPenalty;
      }
      if (card.isWhot && rs.specialCards.whotCard.enabled && rs.specialCards.whotCard.canDefendPenalty) {
        return true;
      }
      return false;
    }
    if (state.pendingPenalty.type === 'pick_three') {
      if (card.number === 5 && rs.specialCards.pickThree.enabled && ps.allowPickThreeStacking) {
        return state.pendingPenalty.accumulatedCards + rs.specialCards.pickThree.penaltyCount <= ps.maxAccumulatedPenalty;
      }
      if (card.number === 2 && rs.specialCards.pickTwo.enabled && ps.allowCrossStacking) {
        return state.pendingPenalty.accumulatedCards + rs.specialCards.pickTwo.penaltyCount <= ps.maxAccumulatedPenalty;
      }
      if (card.isWhot && rs.specialCards.whotCard.enabled && rs.specialCards.whotCard.canDefendPenalty) {
        return true;
      }
      return false;
    }
  }

  // WHOT wildcard check
  if (card.isWhot) {
    if (!rs.specialCards.whotCard.enabled) return false;
    if (player.hand.length === 1 && !rs.specialCards.whotCard.allowPlayAsLastCard) {
      return false;
    }
    return true;
  }

  const shapeMatches = rs.matchByShape && card.shape === state.activeShape;
  const numberMatches = rs.matchByNumber && card.number === state.activeNumber;
  return shapeMatches || numberMatches;
}

/**
 * Single authoritative legal-moves evaluator used by both the UI and Computer AI.
 */
export function getLegalMoves(state: WhotMatchState, playerId: string): LegalMovesResult {
  if (state.phase === 'awaiting_whot_shape') {
    return {
      playableCardIds: [],
      canDraw: false,
      mustResolvePenalty: false,
      canDeclareLastCard: false,
      mustChooseWhotShape: state.awaitingWhotPlayerId === playerId,
    };
  }

  if (state.phase !== 'playing') {
    return {
      playableCardIds: [],
      canDraw: false,
      mustResolvePenalty: false,
      canDeclareLastCard: false,
      mustChooseWhotShape: false,
    };
  }

  const player = state.players.find((p) => p.id === playerId);
  const activePlayer = state.players[state.activePlayerIndex];
  if (!player) {
    return {
      playableCardIds: [],
      canDraw: false,
      mustResolvePenalty: false,
      canDeclareLastCard: false,
      mustChooseWhotShape: false,
    };
  }

  const canDeclareLastCard =
    state.ruleset.announcements.requireLastCardAnnouncement &&
    !player.announcedLastCard &&
    (player.hand.length === 1 || (player.id === activePlayer.id && player.hand.length === 2));

  if (player.id !== activePlayer.id) {
    return {
      playableCardIds: [],
      canDraw: false,
      mustResolvePenalty: false,
      canDeclareLastCard,
      mustChooseWhotShape: false,
    };
  }

  const playableCardIds = player.hand.filter((c) => isCardPlayable(state, c, player)).map((c) => c.id);
  const mustResolvePenalty = state.pendingPenalty.type !== 'none' && state.pendingPenalty.accumulatedCards > 0;
  const marketHasCards = state.drawPile.length > 0 || state.discardPile.length > 1;
  // With no drawable market cards, a player holding a legal card must play it.
  // Players with no legal card may still use draw_card to pass the turn.
  const canDraw =
    mustResolvePenalty ||
    playableCardIds.length === 0 ||
    (marketHasCards && state.ruleset.allowVoluntaryDrawWithLegalCard);

  return {
    playableCardIds,
    canDraw,
    mustResolvePenalty,
    canDeclareLastCard,
    mustChooseWhotShape: false,
  };
}

function reshuffleDiscardIntoDrawPile(state: WhotMatchState): boolean {
  if (state.discardPile.length <= 1) {
    return false;
  }
  const topCard = state.discardPile[state.discardPile.length - 1];
  const recyclable = state.discardPile.slice(0, state.discardPile.length - 1);
  const rng = makeRng(state, 'reshuffle', state.turnNumber * 3571 + state.events.length * 17);
  const shuffled = rng.shuffle(recyclable);
  state.drawPile = [...shuffled, ...state.drawPile];
  state.discardPile = [topCard];
  state.events.push(
    makeEvent(state, 'DeckReshuffled', undefined, {
      cardsReturned: shuffled.length,
      newMarketCount: state.drawPile.length,
    })
  );
  return true;
}

function drawCardsFromMarket(state: WhotMatchState, player: WhotPlayerState, count: number): WhotCard[] {
  const drawn: WhotCard[] = [];
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.ruleset.marketExhaustionPolicy === 'reshuffle_discard') {
        const ok = reshuffleDiscardIntoDrawPile(state);
        if (!ok) break;
      } else {
        break;
      }
    }
    const card = state.drawPile.pop();
    if (!card) break;
    player.hand.push(card);
    drawn.push(card);
  }
  if (drawn.length > 0) {
    player.announcedLastCard = false;
    player.missedLastCardPending = false;
  }
  return drawn;
}

function selectMarketExhaustionWinner(state: WhotMatchState): WhotPlayerState {
  return state.players.slice().sort((a, b) =>
    calculateHandPoints(a.hand, state.ruleset) - calculateHandPoints(b.hand, state.ruleset) ||
    a.hand.length - b.hand.length ||
    a.seatIndex - b.seatIndex
  )[0];
}

function finalizeRound(state: WhotMatchState, winnerId: string, reason: 'check_up' | 'market_exhausted'): void {
  state.roundWinnerId = winnerId;
  const winner = state.players.find((p) => p.id === winnerId)!;
  winner.roundsWon += 1;

  for (const p of state.players) {
    p.roundPoints = calculateHandPoints(p.hand, state.ruleset);
    p.matchScore += p.roundPoints;
  }

  state.events.push(
    makeEvent(state, 'RoundEnded', winnerId, {
      roundNumber: state.roundNumber,
      winnerId,
      winnerName: winner.displayName,
      reason,
      scores: state.players.map((p) => ({
        playerId: p.id,
        roundPoints: p.roundPoints,
        matchScore: p.matchScore,
        cardsLeft: p.hand.length,
      })),
    })
  );

  if (state.roundNumber >= state.ruleset.totalRounds) {
    const sorted = state.players
      .slice()
      .sort((a, b) => {
        if (state.ruleset.scoringSystem === 'wins_only') {
          if (b.roundsWon !== a.roundsWon) return b.roundsWon - a.roundsWon;
        }
        if (a.id === winnerId && state.ruleset.totalRounds === 1) return -1;
        if (b.id === winnerId && state.ruleset.totalRounds === 1) return 1;
        if (a.matchScore !== b.matchScore) return a.matchScore - b.matchScore;
        return a.hand.length - b.hand.length;
      });

    state.finalStandings = sorted.map((p, idx) => ({
      playerId: p.id,
      position: idx + 1,
      score: p.matchScore,
      cardsLeft: p.hand.length,
    }));
    state.matchWinnerId = sorted[0].id;
    state.phase = 'match_over';
    state.lastActionSummary = `${sorted[0].displayName} wins the match!`;

    state.events.push(
      makeEvent(state, 'MatchEnded', sorted[0].id, {
        winnerId: sorted[0].id,
        winnerName: sorted[0].displayName,
        standings: state.finalStandings,
      })
    );
  } else {
    state.phase = 'round_over';
    state.lastActionSummary = `${winner.displayName} wins Round ${state.roundNumber}!`;
  }
}

function advanceTurn(state: WhotMatchState, steps = 1): void {
  state.activePlayerIndex = getNextIndex(state.activePlayerIndex, state.players.length, state.direction, steps);
  state.turnNumber += 1;
  const nextPlayer = state.players[state.activePlayerIndex];

  // Check if previous turn left a missed Last Card announcement unannounced
  for (const p of state.players) {
    if (p.missedLastCardPending && p.id !== nextPlayer.id) {
      p.missedLastCardPending = false;
      if (state.ruleset.announcements.missedAnnouncementPenalty > 0) {
        const drawn = drawCardsFromMarket(state, p, state.ruleset.announcements.missedAnnouncementPenalty);
        state.events.push(
          makeEvent(state, 'MissedLastCardPenalty', p.id, {
            playerId: p.id,
            cardsDrawn: drawn.length,
          })
        );
      }
    }
  }

  state.events.push(
    makeEvent(state, 'TurnStarted', nextPlayer.id, {
      playerId: nextPlayer.id,
      turnNumber: state.turnNumber,
    })
  );
}

/**
 * Removes a player mid-match (forfeit / abandonment). Their cards go to the bottom of the market so all 54
 * cards stay conserved. With one player left that player wins immediately. Returns false when nothing changed.
 */
function applyForfeit(state: WhotMatchState, playerId: string): boolean {
  if (state.phase === 'match_over' || state.phase === 'cancelled') return false;
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return false;
  const leaving = state.players[idx];
  const wasActive = idx === state.activePlayerIndex;
  const wasAwaitingShape = state.awaitingWhotPlayerId === playerId;

  state.forfeitedPlayerIds = [...(state.forfeitedPlayerIds ?? []), playerId];
  state.drawPile = [...leaving.hand, ...state.drawPile];
  state.players.splice(idx, 1);
  state.events.push(
    makeEvent(state, 'PlayerForfeited', playerId, { playerId, displayName: leaving.displayName })
  );

  if (state.players.length === 1) {
    const winner = state.players[0];
    winner.roundsWon += 1;
    state.roundWinnerId = winner.id;
    state.matchWinnerId = winner.id;
    const ranked = [winner.id, ...(state.forfeitedPlayerIds ?? []).slice().reverse()];
    state.finalStandings = ranked.map((id, i) => {
      const p = id === winner.id ? winner : undefined;
      return { playerId: id, position: i + 1, score: p ? p.matchScore : 0, cardsLeft: p ? p.hand.length : 0 };
    });
    state.phase = 'match_over';
    state.awaitingWhotPlayerId = null;
    state.lastActionSummary = `${winner.displayName} wins by forfeit.`;
    state.events.push(
      makeEvent(state, 'MatchEnded', winner.id, {
        winnerId: winner.id,
        winnerName: winner.displayName,
        standings: state.finalStandings,
        reason: 'forfeit',
      })
    );
    return true;
  }

  // Re-point the active index at whoever should play next.
  if (idx < state.activePlayerIndex) {
    state.activePlayerIndex -= 1;
  } else if (wasActive) {
    state.activePlayerIndex =
      state.direction === 'clockwise'
        ? idx % state.players.length
        : (idx - 1 + state.players.length) % state.players.length;
  }
  if (wasAwaitingShape) {
    state.phase = 'playing';
    state.awaitingWhotPlayerId = null;
  }
  if (wasActive || wasAwaitingShape) {
    state.turnNumber += 1;
    state.events.push(
      makeEvent(state, 'TurnStarted', state.players[state.activePlayerIndex].id, {
        playerId: state.players[state.activePlayerIndex].id,
        turnNumber: state.turnNumber,
      })
    );
  }
  state.lastActionSummary = `${leaving.displayName} left the table.`;
  return true;
}

/**
 * Pure reducer applying a validated PlayerAction to a cloned WhotMatchState.
 * Duplicate actionIds are safely ignored for network replay idempotency.
 */
export function applyPlayerAction(prevState: WhotMatchState, action: PlayerAction): WhotMatchState {
  if (action.actionId && prevState.processedActionIds.includes(action.actionId)) {
    return prevState;
  }

  const state: WhotMatchState = JSON.parse(JSON.stringify(prevState)) as WhotMatchState;
  if (action.actionId) {
    state.processedActionIds.push(action.actionId);
  }

  if (action.type === 'start_next_round') {
    if (state.phase !== 'round_over') return prevState;
    dealRound(state, state.roundNumber + 1);
    return state;
  }

  if (action.type === 'forfeit_player') {
    if (!applyForfeit(state, action.playerId)) return prevState;
    return state;
  }

  if (action.type === 'announce_last_card') {
    const player = state.players.find((p) => p.id === action.playerId);
    if (!player) return prevState;
    if (player.hand.length <= 2 && !player.announcedLastCard) {
      player.announcedLastCard = true;
      player.missedLastCardPending = false;
      state.lastActionSummary = `${player.displayName}: ${state.ruleset.announcements.phrases.lastCard}`;
      state.events.push(
        makeEvent(state, 'LastCardAnnounced', player.id, {
          playerId: player.id,
          phrase: state.ruleset.announcements.phrases.lastCard,
          cardsRemaining: player.hand.length,
        })
      );
      return state;
    }
    return prevState;
  }

  if (action.type === 'declare_whot_shape') {
    if (state.phase !== 'awaiting_whot_shape' || state.awaitingWhotPlayerId !== action.playerId) {
      return prevState;
    }
    if (!PLAYABLE_SHAPES.includes(action.shape)) return prevState;
    const player = state.players.find((p) => p.id === action.playerId)!;
    state.activeShape = action.shape;
    state.phase = 'playing';
    state.awaitingWhotPlayerId = null;
    state.lastActionSummary = `${player.displayName} called ${action.shape.toUpperCase()}!`;
    state.events.push(
      makeEvent(state, 'WhotShapeDeclared', player.id, {
        playerId: player.id,
        declaredShape: action.shape,
      })
    );
    advanceTurn(state, 1);
    return state;
  }

  const activePlayer = state.players[state.activePlayerIndex];
  if (state.phase !== 'playing' || !activePlayer || activePlayer.id !== action.playerId) {
    return prevState;
  }

  if (action.type === 'draw_card') {
    const legal = getLegalMoves(state, activePlayer.id);
    if (!legal.canDraw) return prevState;

    // Resolving an accumulated penalty
    if (state.pendingPenalty.type !== 'none' && state.pendingPenalty.accumulatedCards > 0) {
      const count = state.pendingPenalty.accumulatedCards;
      const drawn = drawCardsFromMarket(state, activePlayer, count);
      state.pendingPenalty = {
        type: 'none',
        accumulatedCards: 0,
        sourcePlayerId: null,
        stackDepth: 0,
      };
      state.lastActionSummary = `${activePlayer.displayName} picked ${drawn.length} penalty card${drawn.length === 1 ? '' : 's'}.`;
      state.events.push(
        makeEvent(state, 'CardsDrawn', activePlayer.id, {
          playerId: activePlayer.id,
          count: drawn.length,
          reason: 'penalty',
        })
      );
      if (state.drawPile.length === 0 && state.ruleset.marketExhaustionPolicy === 'end_round_lowest_points') {
        const best = selectMarketExhaustionWinner(state);
        finalizeRound(state, best.id, 'market_exhausted');
        return state;
      }
      if (state.ruleset.penaltyStacking.endTurnAfterPenaltyDraw) {
        advanceTurn(state, 1);
      }
      return state;
    }

    // Normal market draw
    let drawn: WhotCard[] = [];
    if (state.ruleset.drawBehavior === 'draw_one') {
      drawn = drawCardsFromMarket(state, activePlayer, 1);
    } else if (state.ruleset.drawBehavior === 'draw_n') {
      drawn = drawCardsFromMarket(state, activePlayer, state.ruleset.drawCount);
    } else {
      // draw_until_playable with anti-infinite-loop cap
      for (let i = 0; i < state.ruleset.maxDrawUntilPlayable; i++) {
        const one = drawCardsFromMarket(state, activePlayer, 1);
        if (one.length === 0) break;
        drawn.push(one[0]);
        if (isCardPlayable(state, one[0], activePlayer)) break;
      }
    }

    state.lastActionSummary = `${activePlayer.displayName} went to Market (${drawn.length} card${drawn.length === 1 ? '' : 's'}).`;
    state.events.push(
      makeEvent(state, 'CardsDrawn', activePlayer.id, {
        playerId: activePlayer.id,
        count: drawn.length,
        reason: 'market',
      })
    );

    if (
      state.drawPile.length === 0 &&
      state.ruleset.marketExhaustionPolicy === 'end_round_lowest_points'
    ) {
      const best = selectMarketExhaustionWinner(state);
      finalizeRound(state, best.id, 'market_exhausted');
      return state;
    }

    // Draw-and-play lets the player immediately play the drawn card if legal
    const lastDrawn = drawn[drawn.length - 1];
    if (
      state.ruleset.drawResolution === 'draw_and_play' &&
      lastDrawn &&
      isCardPlayable(state, lastDrawn, activePlayer)
    ) {
      return state;
    }

    advanceTurn(state, 1);
    return state;
  }

  if (action.type === 'play_card') {
    const cardIdx = activePlayer.hand.findIndex((c) => c.id === action.cardId);
    if (cardIdx === -1) return prevState;
    const card = activePlayer.hand[cardIdx];
    if (!isCardPlayable(state, card, activePlayer)) {
      return prevState;
    }

    // Remove card from hand and place on discard pile
    activePlayer.hand.splice(cardIdx, 1);
    state.discardPile.push(card);
    state.lastPlayedCardId = card.id;
    state.activeNumber = card.number;
    if (!card.isWhot) {
      state.activeShape = card.shape as PlayableShape;
    }

    state.events.push(
      makeEvent(state, 'CardPlayed', activePlayer.id, {
        playerId: activePlayer.id,
        cardId: card.id,
        shape: card.shape,
        number: card.number,
        cardsRemaining: activePlayer.hand.length,
      })
    );

    // Handle 1-card remaining announcement rule
    if (activePlayer.hand.length === 1) {
      if (state.ruleset.announcements.automaticAnnouncement) {
        activePlayer.announcedLastCard = true;
        state.events.push(
          makeEvent(state, 'LastCardAnnounced', activePlayer.id, {
            playerId: activePlayer.id,
            phrase: state.ruleset.announcements.phrases.lastCard,
            cardsRemaining: 1,
          })
        );
      } else if (state.ruleset.announcements.requireLastCardAnnouncement && !activePlayer.announcedLastCard) {
        if (state.ruleset.announcements.allowCorrectionBeforeNextTurn) {
          activePlayer.missedLastCardPending = true;
        } else if (state.ruleset.announcements.missedAnnouncementPenalty > 0) {
          const drawn = drawCardsFromMarket(
            state,
            activePlayer,
            state.ruleset.announcements.missedAnnouncementPenalty
          );
          state.events.push(
            makeEvent(state, 'MissedLastCardPenalty', activePlayer.id, {
              playerId: activePlayer.id,
              cardsDrawn: drawn.length,
            })
          );
        }
      }
    }

    // Victory Check Up! (emptying hand legally)
    if (activePlayer.hand.length === 0) {
      state.pendingPenalty = {
        type: 'none',
        accumulatedCards: 0,
        sourcePlayerId: null,
        stackDepth: 0,
      };
      state.events.push(
        makeEvent(state, 'CheckUpDeclared', activePlayer.id, {
          playerId: activePlayer.id,
          phrase: state.ruleset.announcements.phrases.checkUp,
          winningCardId: card.id,
        })
      );
      finalizeRound(state, activePlayer.id, 'check_up');
      return state;
    }

    // Resolve Special Card Effects
    const sc = state.ruleset.specialCards;

    // WHOT (20)
    if (card.isWhot && sc.whotCard.enabled) {
      // If defending penalty with WHOT when enabled, clear penalty
      if (state.pendingPenalty.type !== 'none' && sc.whotCard.canDefendPenalty) {
        state.pendingPenalty = { type: 'none', accumulatedCards: 0, sourcePlayerId: null, stackDepth: 0 };
      }

      if (action.declaredShape && PLAYABLE_SHAPES.includes(action.declaredShape)) {
        state.activeShape = action.declaredShape;
        state.lastActionSummary = `${activePlayer.displayName} played WHOT and requested ${action.declaredShape.toUpperCase()}!`;
        state.events.push(
          makeEvent(state, 'WhotShapeDeclared', activePlayer.id, {
            playerId: activePlayer.id,
            declaredShape: action.declaredShape,
          })
        );
        advanceTurn(state, 1);
        return state;
      }

      if (sc.whotCard.requireShapeDeclaration) {
        state.phase = 'awaiting_whot_shape';
        state.awaitingWhotPlayerId = activePlayer.id;
        state.lastActionSummary = `${activePlayer.displayName} played WHOT — select the next shape.`;
        return state;
      }

      advanceTurn(state, 1);
      return state;
    }

    // Hold On (1)
    if (card.number === 1 && sc.holdOn.enabled && sc.holdOn.mode !== 'disabled') {
      state.events.push(
        makeEvent(state, 'HoldOnTriggered', activePlayer.id, {
          playerId: activePlayer.id,
          mode: sc.holdOn.mode,
        })
      );
      if (sc.holdOn.mode === 'play_again') {
        state.lastActionSummary = `${activePlayer.displayName} played Hold On! Plays again.`;
        state.turnNumber += 1;
        state.events.push(
          makeEvent(state, 'TurnStarted', activePlayer.id, {
            playerId: activePlayer.id,
            turnNumber: state.turnNumber,
          })
        );
        return state;
      }
      if (sc.holdOn.mode === 'skip_next') {
        state.lastActionSummary = `${activePlayer.displayName} played Hold On! Next player skipped.`;
        advanceTurn(state, 2);
        return state;
      }
    }

    // Pick Two (2)
    if (card.number === 2 && sc.pickTwo.enabled) {
      const added = sc.pickTwo.penaltyCount;
      const newAccum = Math.min(
        state.pendingPenalty.accumulatedCards + added,
        state.ruleset.penaltyStacking.maxAccumulatedPenalty
      );
      state.pendingPenalty = {
        type: 'pick_two',
        accumulatedCards: newAccum,
        sourcePlayerId: activePlayer.id,
        stackDepth: state.pendingPenalty.stackDepth + 1,
      };
      state.lastActionSummary = `${activePlayer.displayName} played Pick Two! (+${newAccum} cards pending)`;
      state.events.push(
        makeEvent(state, 'PenaltyAccumulated', activePlayer.id, {
          penaltyType: 'pick_two',
          added,
          accumulatedCards: newAccum,
          stackDepth: state.pendingPenalty.stackDepth,
        })
      );
      advanceTurn(state, 1);
      return state;
    }

    // Pick Three (5)
    if (card.number === 5 && sc.pickThree.enabled) {
      const added = sc.pickThree.penaltyCount;
      const newAccum = Math.min(
        state.pendingPenalty.accumulatedCards + added,
        state.ruleset.penaltyStacking.maxAccumulatedPenalty
      );
      state.pendingPenalty = {
        type: 'pick_three',
        accumulatedCards: newAccum,
        sourcePlayerId: activePlayer.id,
        stackDepth: state.pendingPenalty.stackDepth + 1,
      };
      state.lastActionSummary = `${activePlayer.displayName} played Pick Three! (+${newAccum} cards pending)`;
      state.events.push(
        makeEvent(state, 'PenaltyAccumulated', activePlayer.id, {
          penaltyType: 'pick_three',
          added,
          accumulatedCards: newAccum,
          stackDepth: state.pendingPenalty.stackDepth,
        })
      );
      advanceTurn(state, 1);
      return state;
    }

    // Suspension (8)
    if (card.number === 8 && sc.suspension.enabled) {
      const skippedCount = Math.min(sc.suspension.playersSuspended, state.players.length - 1);
      const suspendedIds: string[] = [];
      for (let s = 1; s <= skippedCount; s++) {
        const idx = getNextIndex(state.activePlayerIndex, state.players.length, state.direction, s);
        suspendedIds.push(state.players[idx].id);
      }
      state.events.push(
        makeEvent(state, 'PlayerSuspended', activePlayer.id, {
          sourcePlayerId: activePlayer.id,
          suspendedPlayerIds: suspendedIds,
        })
      );
      state.lastActionSummary = `${activePlayer.displayName} played Suspension!`;
      if (sc.suspension.grantExtraTurn) {
        state.turnNumber += 1;
        state.events.push(
          makeEvent(state, 'TurnStarted', activePlayer.id, {
            playerId: activePlayer.id,
            turnNumber: state.turnNumber,
          })
        );
        return state;
      }
      advanceTurn(state, skippedCount + 1);
      return state;
    }

    // General Market (14)
    if (card.number === 14 && sc.generalMarket.enabled) {
      const affectedIds: string[] = [];
      for (const p of state.players) {
        if (sc.generalMarket.exemptCurrentPlayer && p.id === activePlayer.id) continue;
        drawCardsFromMarket(state, p, sc.generalMarket.drawCount);
        affectedIds.push(p.id);
      }
      state.events.push(
        makeEvent(state, 'GeneralMarketTriggered', activePlayer.id, {
          sourcePlayerId: activePlayer.id,
          affectedPlayerIds: affectedIds,
          drawCount: sc.generalMarket.drawCount,
        })
      );
      state.lastActionSummary = `${activePlayer.displayName} played General Market! Everyone else draws ${sc.generalMarket.drawCount}.`;
      if (sc.generalMarket.grantExtraTurn) {
        state.turnNumber += 1;
        state.events.push(
          makeEvent(state, 'TurnStarted', activePlayer.id, {
            playerId: activePlayer.id,
            turnNumber: state.turnNumber,
          })
        );
        return state;
      }
      advanceTurn(state, 1);
      return state;
    }

    // Ordinary card
    state.lastActionSummary = `${activePlayer.displayName} played ${card.shape.toUpperCase()} ${card.number}.`;
    advanceTurn(state, 1);
    return state;
  }

  return prevState;
}

/**
 * Verifies exact 54-card conservation invariant across all hands, draw pile, and discard pile.
 */
export function verifyCardConservation(state: WhotMatchState): {
  totalCards: number;
  uniqueCardIds: number;
  conserved: boolean;
} {
  const allIds: string[] = [];
  for (const p of state.players) {
    for (const c of p.hand) allIds.push(c.id);
  }
  for (const c of state.drawPile) allIds.push(c.id);
  for (const c of state.discardPile) allIds.push(c.id);

  const unique = new Set(allIds);
  const allValid = allIds.every((id) => CARD_BY_ID.has(id));
  return {
    totalCards: allIds.length,
    uniqueCardIds: unique.size,
    conserved: allIds.length === 54 && unique.size === 54 && allValid,
  };
}

/**
 * Replays a sequence of actions from an initial match config to verify deterministic state recovery.
 */
export function replayMatchActions(
  initialParams: Parameters<typeof createWhotMatch>[0],
  actions: readonly PlayerAction[]
): WhotMatchState {
  let current = createWhotMatch(initialParams);
  for (const act of actions) {
    current = applyPlayerAction(current, act);
  }
  return current;
}
