/**
 * Five-Level Progressive Nigerian Whot Computer Opponent AI.
 * Strictly receives ONLY AIPlayerView (its own hand + public match info).
 * Never accesses opponent hands or hidden draw-pile order.
 */

import {
  PLAYABLE_SHAPES,
  type PlayableShape,
  type WhotCard,
} from '@/lib/games/whot/cards/catalogue';
import { SeededRNG } from '@/lib/games/whot/engine/prng';
import {
  getLegalMoves,
  type PendingPenaltyState,
  type PlayerAction,
  type WhotMatchState,
} from '@/lib/games/whot/engine/whotEngine';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';

export type AITierName =
  | 'Beginner'
  | 'Casual'
  | 'Tactical'
  | 'Advanced'
  | 'Expert'
  | 'Master';

export interface AILevelSpec {
  level: number;
  tier: AITierName;
  title: string;
  description: string;
  noiseFactor: number;
  usesDiscardMemory: boolean;
  usesOpponentPressure: boolean;
  usesMultiTurnLookahead: boolean;
  /** Internal strength tier selected from the original evaluator (1–20). */
  strategyLevel?: number;
}

const LEGACY_AI_LEVEL_SPECS: readonly AILevelSpec[] = Array.from({ length: 20 }, (_, i) => {
  const level = i + 1;
  if (level <= 4) {
    return {
      level,
      tier: 'Beginner',
      title: `Beginner L${level}`,
      description: 'Learns basic shape/number matching with occasional suboptimal plays.',
      noiseFactor: 0.45 - (level - 1) * 0.08,
      usesDiscardMemory: false,
      usesOpponentPressure: false,
      usesMultiTurnLookahead: false,
    };
  }
  if (level <= 8) {
    return {
      level,
      tier: 'Casual',
      title: `Casual L${level}`,
      description: 'Prefers shedding high-point cards, defends penalties, and picks dominant WHOT shapes.',
      noiseFactor: 0.16 - (level - 5) * 0.03,
      usesDiscardMemory: false,
      usesOpponentPressure: true,
      usesMultiTurnLookahead: false,
    };
  }
  if (level <= 12) {
    return {
      level,
      tier: 'Tactical',
      title: `Tactical L${level}`,
      description: 'Tracks public discard history, preserves special cards, and punishes low-card opponents.',
      noiseFactor: 0.06 - (level - 9) * 0.012,
      usesDiscardMemory: true,
      usesOpponentPressure: true,
      usesMultiTurnLookahead: false,
    };
  }
  if (level <= 16) {
    return {
      level,
      tier: 'Advanced',
      title: `Advanced L${level}`,
      description: 'Adapts to custom rulesets, chains Hold On combos, and manages endgame Last Card setups.',
      noiseFactor: 0.02,
      usesDiscardMemory: true,
      usesOpponentPressure: true,
      usesMultiTurnLookahead: true,
    };
  }
  if (level <= 19) {
    return {
      level,
      tier: 'Expert',
      title: `Expert L${level}`,
      description: 'Compares multi-turn shedding sequences and estimates remaining public shape scarcity.',
      noiseFactor: 0.005,
      usesDiscardMemory: true,
      usesOpponentPressure: true,
      usesMultiTurnLookahead: true,
    };
  }
  return {
    level: 20,
    tier: 'Master',
    title: 'Lagos Grandmaster L20',
    description: 'Maximum strategic evaluation using full public card counting, combo sequencing, and shape lock control.',
    noiseFactor: 0,
    usesDiscardMemory: true,
    usesOpponentPressure: true,
    usesMultiTurnLookahead: true,
  };
});

const PUBLIC_AI_LEVELS = [
  { title: "Easy", tier: "Beginner" as const, description: "Learns the rules and makes occasional weaker choices." },
  { title: "Normal", tier: "Casual" as const, description: "Uses useful special cards and starts applying pressure." },
  { title: "Hard", tier: "Tactical" as const, description: "Tracks public discards and reacts to opponents nearing a win." },
  { title: "Expert", tier: "Advanced" as const, description: "Plans combinations and weighs endgame consequences." },
  { title: "Master", tier: "Master" as const, description: "Uses the strongest evaluator, public card counting and multi-turn lookahead." },
] as const;
const STRATEGY_LEVELS = [1, 5, 10, 15, 20] as const;

/** Five simple public levels mapped onto the strongest five tiers of the original evaluator. */
export const AI_LEVEL_SPECS: readonly AILevelSpec[] = STRATEGY_LEVELS.map((strategyLevel, index) => ({
  ...LEGACY_AI_LEVEL_SPECS[strategyLevel - 1],
  level: index + 1,
  strategyLevel,
  title: PUBLIC_AI_LEVELS[index].title,
  tier: PUBLIC_AI_LEVELS[index].tier,
  description: PUBLIC_AI_LEVELS[index].description,
}));

export function getAILevelSpec(level: number): AILevelSpec {
  const clamped = Math.max(1, Math.min(5, Math.round(level)));
  return AI_LEVEL_SPECS[clamped - 1];
}

/**
 * Strictly sanitized view given to AI decision logic — guarantees zero access
 * to opponents' private hands or hidden draw pile order.
 */
export interface AIPlayerView {
  readonly playerId: string;
  readonly ownHand: readonly WhotCard[];
  readonly playableCardIds: readonly string[];
  readonly canDraw: boolean;
  readonly mustChooseWhotShape: boolean;
  readonly activeShape: PlayableShape;
  readonly activeNumber: number;
  readonly pendingPenalty: Readonly<PendingPenaltyState>;
  readonly publicDiscardHistory: readonly WhotCard[];
  readonly publicOpponents: readonly {
    playerId: string;
    cardCount: number;
    announcedLastCard: boolean;
  }[];
  readonly nextOpponentCardCount: number;
  readonly ruleset: WhotRuleset;
  readonly turnNumber: number;
  readonly seed: number;
}

export function buildAIPlayerView(state: WhotMatchState, playerId: string): AIPlayerView {
  const playerIdx = state.players.findIndex((p) => p.id === playerId);
  if (playerIdx === -1) {
    throw new Error(`AI player ${playerId} not found in match state.`);
  }
  const player = state.players[playerIdx];
  const legal = getLegalMoves(state, playerId);
  const step = state.direction === 'clockwise' ? 1 : -1;
  const nextIdx = (((playerIdx + step) % state.players.length) + state.players.length) % state.players.length;

  return {
    playerId,
    ownHand: player.hand.slice(),
    playableCardIds: legal.playableCardIds,
    canDraw: legal.canDraw,
    mustChooseWhotShape: legal.mustChooseWhotShape,
    activeShape: state.activeShape,
    activeNumber: state.activeNumber,
    pendingPenalty: { ...state.pendingPenalty },
    publicDiscardHistory: state.discardPile.slice(),
    publicOpponents: state.players
      .filter((p) => p.id !== playerId)
      .map((p) => ({
        playerId: p.id,
        cardCount: p.hand.length,
        announcedLastCard: p.announcedLastCard,
      })),
    nextOpponentCardCount: state.players[nextIdx].hand.length,
    ruleset: state.ruleset,
    turnNumber: state.turnNumber,
    seed: state.seed,
  };
}

function chooseBestWhotShape(view: AIPlayerView, spec: AILevelSpec, rng: SeededRNG): PlayableShape {
  const strategyLevel = spec.strategyLevel ?? spec.level;
  const shapeScores: Record<PlayableShape, number> = {
    ball: 0,
    angle: 0,
    cross: 0,
    carpet: 0,
    star: 0,
  };

  for (const card of view.ownHand) {
    if (!card.isWhot) {
      const s = card.shape as PlayableShape;
      shapeScores[s] += 10 + (strategyLevel >= 5 ? card.starDoubleValue * 0.4 : 0);
    }
  }

  // Higher levels also factor in scarcity from public discard history
  if (spec.usesDiscardMemory) {
    for (const disc of view.publicDiscardHistory) {
      if (!disc.isWhot) {
        const s = disc.shape as PlayableShape;
        // More discarded of a shape means opponents are less likely to hold it
        shapeScores[s] += 0.9;
      }
    }
  }

  // Beginner levels occasionally make suboptimal shape calls
  if (spec.noiseFactor > 0.2 && rng.next() < spec.noiseFactor) {
    return rng.pick(PLAYABLE_SHAPES);
  }

  let best: PlayableShape = 'ball';
  let bestScore = -Infinity;
  for (const s of PLAYABLE_SHAPES) {
    const jitter = spec.noiseFactor > 0 ? rng.next() * spec.noiseFactor * 8 : 0;
    if (shapeScores[s] + jitter > bestScore) {
      bestScore = shapeScores[s] + jitter;
      best = s;
    }
  }
  return best;
}

function scoreCandidateCard(
  card: WhotCard,
  view: AIPlayerView,
  spec: AILevelSpec,
  rng: SeededRNG
): number {
  const rs = view.ruleset;
  const strategyLevel = spec.strategyLevel ?? spec.level;
  const remainingAfter = view.ownHand.filter((c) => c.id !== card.id);

  // Instant win (Check Up!) always highest priority
  if (remainingAfter.length === 0) {
    return 10000;
  }

  let score = 20;

  // Penalty defense is critical for Casual+
  if (view.pendingPenalty.type !== 'none') {
    score += strategyLevel >= 5 ? 250 : 120;
  }

  // Shed high point value cards early (Star counts double in classic scoring)
  if (strategyLevel >= 5) {
    score += card.starDoubleValue * 1.4;
  }

  // Preserve WHOT wildcard until necessary or endgame
  if (card.isWhot) {
    if (view.ownHand.length <= 2) {
      score += 65;
    } else if (strategyLevel >= 5) {
      score -= 45;
    }
  }

  // Opponent pressure (if next opponent has <= 2 cards, attack with Pick 2/3, Suspension, General Market)
  const opponentCloseToWin = view.publicOpponents.some((o) => o.cardCount <= 2);
  const nextCloseToWin = view.nextOpponentCardCount <= 2;

  if (spec.usesOpponentPressure) {
    if (card.number === 2 && rs.specialCards.pickTwo.enabled) {
      score += nextCloseToWin ? 95 : 22;
    }
    if (card.number === 5 && rs.specialCards.pickThree.enabled) {
      score += nextCloseToWin ? 115 : 28;
    }
    if (card.number === 8 && rs.specialCards.suspension.enabled) {
      score += nextCloseToWin ? 85 : 15;
    }
    if (card.number === 14 && rs.specialCards.generalMarket.enabled) {
      score += opponentCloseToWin ? 90 : 25;
    }
  }

  // Hold On (1) combo evaluation — extra valuable if we have a follow-up card!
  if (card.number === 1 && rs.specialCards.holdOn.enabled && rs.specialCards.holdOn.mode === 'play_again') {
    const followUps = remainingAfter.filter(
      (c) => c.isWhot || c.shape === card.shape || c.number === 1
    );
    if (followUps.length > 0) {
      score += spec.usesMultiTurnLookahead ? 85 + followUps.length * 14 : 45;
    } else if (strategyLevel >= 9) {
      score -= 18; // Don't waste Hold On without follow-up
    }
  }

  // Multi-turn lookahead: prefer leaving a hand with high connectivity (matching shapes/numbers)
  if (spec.usesMultiTurnLookahead && !card.isWhot) {
    const sameShapeLeft = remainingAfter.filter((c) => !c.isWhot && c.shape === card.shape).length;
    const sameNumberLeft = remainingAfter.filter((c) => c.number === card.number).length;
    score += sameShapeLeft * 9 + sameNumberLeft * 6;

    // Shape lock awareness from public discard history
    if (spec.usesDiscardMemory) {
      const discardedOfShape = view.publicDiscardHistory.filter((d) => d.shape === card.shape).length;
      score += discardedOfShape * 1.6;
    }

    // Endgame 2-card management: avoid getting stuck with an unplayable final card
    if (remainingAfter.length === 1) {
      const last = remainingAfter[0];
      if (last.isWhot && rs.specialCards.whotCard.allowPlayAsLastCard) {
        score += 90;
      } else if (last.shape === card.shape || last.number === card.number) {
        score += 40;
      }
    }
  }

  // Beginner noise makes early levels genuinely beatable while still playing legally
  if (spec.noiseFactor > 0) {
    score += (rng.next() - 0.5) * spec.noiseFactor * 160;
  }

  return score;
}

/**
 * Computes the AI's next legal PlayerAction strictly from AIPlayerView.
 */
export function decideAIAction(view: AIPlayerView, level: number): PlayerAction {
  const spec = getAILevelSpec(level);
  const rng = new SeededRNG(view.seed + view.turnNumber * 1009 + level * 97);

  if (view.mustChooseWhotShape) {
    return {
      type: 'declare_whot_shape',
      playerId: view.playerId,
      shape: chooseBestWhotShape(view, spec, rng),
    };
  }

  // Announce Last Card before playing down to 1 card (higher levels rarely forget)
  if (
    view.ruleset.announcements.requireLastCardAnnouncement &&
    !view.ruleset.announcements.automaticAnnouncement &&
    view.ownHand.length === 2 &&
    view.playableCardIds.length > 0
  ) {
    const strategyLevel = spec.strategyLevel ?? spec.level;
    const rememberChance = strategyLevel <= 2 ? 0.65 : strategyLevel <= 5 ? 0.88 : 0.99;
    if (rng.next() < rememberChance) {
      // Check if already announced via view isn't tracked on ownHand, caller handles announce_last_card or play
    }
  }

  if (view.playableCardIds.length === 0) {
    return {
      type: 'draw_card',
      playerId: view.playerId,
    };
  }

  const playableCards = view.ownHand.filter((c) => view.playableCardIds.includes(c.id));
  let bestCard = playableCards[0];
  let bestScore = -Infinity;

  for (const card of playableCards) {
    const score = scoreCandidateCard(card, view, spec, rng);
    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  return {
    type: 'play_card',
    playerId: view.playerId,
    cardId: bestCard.id,
    declaredShape: bestCard.isWhot ? chooseBestWhotShape(view, spec, rng) : undefined,
  };
}

/**
 * Convenience helper that builds a sanitized AIPlayerView from match state
 * and returns a legal action (handling manual Last Card announcement automatically for AI).
 */
export function computeAIMoveForMatch(state: WhotMatchState, playerId: string, level: number): PlayerAction {
  const player = state.players.find((p) => p.id === playerId);
  if (
    player &&
    state.phase === 'playing' &&
    state.ruleset.announcements.requireLastCardAnnouncement &&
    !state.ruleset.announcements.automaticAnnouncement &&
    !player.announcedLastCard &&
    player.hand.length === 2
  ) {
    const legal = getLegalMoves(state, playerId);
    if (legal.playableCardIds.length > 0 && (getAILevelSpec(level).strategyLevel ?? level) >= 9) {
      return { type: 'announce_last_card', playerId };
    }
  }
  const view = buildAIPlayerView(state, playerId);
  return decideAIAction(view, level);
}
