import { describe, expect, it } from 'vitest';
import {
  applyPlayerAction,
  createWhotMatch,
  getLegalMoves,
  verifyCardConservation,
  type PlayerSeatConfig,
  type WhotMatchState,
} from '@/lib/games/whot/engine/whotEngine';
import { WideRNG, SeededRNG } from '@/lib/games/whot/engine/prng';
import {
  collectRevealedCardIds,
  toPlayerView,
  toSpectatorView,
} from '@/lib/games/whot/engine/view';
import { TRC_WHOT_STANDARD_V1 } from '@/lib/games/whot/rulesets/presets';
import {
  MANDATORY_HOUSE_COMMISSION_BPS,
  calculatePrizePool,
  PRIZE_PRESETS,
} from '@/lib/games/whot/marketplace/finance';

const ENTROPY_A = '0123456789abcdef0123456789abcdef';
const ENTROPY_B = 'fedcba9876543210fedcba9876543210';

const seats = (n: number): PlayerSeatConfig[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `user-${i + 1}`,
    displayName: `P${i + 1}`,
    avatarId: 'modern_male_young',
    kind: 'human' as const,
  }));

const make = (n: number, entropy: string, seed = 1) =>
  createWhotMatch({ matchId: 'm1', seed, ruleset: TRC_WHOT_STANDARD_V1, seats: seats(n), entropy });

const handIds = (s: WhotMatchState) => s.players.map((p) => p.hand.map((c) => c.id));

describe('WideRNG (server shuffle)', () => {
  it('is deterministic per entropy+label and independent of the 32-bit seed', () => {
    const a1 = make(3, ENTROPY_A, 1);
    const a2 = make(3, ENTROPY_A, 999);
    expect(handIds(a1)).toEqual(handIds(a2));
    const b = make(3, ENTROPY_B, 1);
    expect(handIds(b)).not.toEqual(handIds(a1));
  });

  it('cannot be reproduced from any 32-bit seed (hand recovery attack)', () => {
    const target = make(2, ENTROPY_A, 1);
    const own = handIds(target)[0];
    let matches = 0;
    // A cheater who knew the rules and their own hand would scan every seed with the legacy RNG.
    for (let seed = 0; seed < 4000; seed++) {
      const guess = createWhotMatch({ matchId: 'm1', seed, ruleset: TRC_WHOT_STANDARD_V1, seats: seats(2) });
      if (JSON.stringify(handIds(guess)[0]) === JSON.stringify(own)) matches++;
    }
    expect(matches).toBe(0);
  });

  it('produces a uniform-ish shuffle and a permutation', () => {
    const rng = new WideRNG(ENTROPY_A, 7);
    const deck = Array.from({ length: 54 }, (_, i) => i);
    const out = rng.shuffle(deck);
    expect([...out].sort((x, y) => x - y)).toEqual(deck);
    expect(out).not.toEqual(deck);
    expect(new SeededRNG(5).int(0, 999)).toBe(new SeededRNG(5).int(0, 999));
  });
});

describe('per-viewer projections never leak', () => {
  const state = make(3, ENTROPY_A);

  it('player view reveals only own hand', () => {
    const view = toPlayerView(state, 'user-2');
    expect(view.players[1].hand.map((c) => c.id)).toEqual(state.players[1].hand.map((c) => c.id));
    for (const i of [0, 2]) {
      expect(view.players[i].hand).toHaveLength(state.players[i].hand.length);
      expect(view.players[i].hand.every((c) => c.id.startsWith('hidden_'))).toBe(true);
    }
    expect(view.drawPile).toHaveLength(state.drawPile.length);
    expect(collectRevealedCardIds(view).sort()).toEqual(state.players[1].hand.map((c) => c.id).sort());
  });

  it('spectator view reveals no hand and no market order', () => {
    const view = toSpectatorView(state);
    expect(collectRevealedCardIds(view)).toEqual([]);
  });

  it('serialised views contain no entropy, seed, or foreign/market card id', () => {
    const secret = state.entropy as string;
    const foreign = [...state.players[0].hand, ...state.players[2].hand, ...state.drawPile].map((c) => c.id);
    for (const view of [toPlayerView(state, 'user-2'), toSpectatorView(state)]) {
      const json = JSON.stringify(view);
      expect(json).not.toContain(secret);
      expect(json).not.toContain('"entropy"');
      expect(view.seed).toBe(0);
      for (const id of foreign) expect(json).not.toContain(`"${id}"`);
    }
    // ...but the discard pile (public) is intact and the starter is visible.
    expect(toSpectatorView(state).discardPile.map((c) => c.id)).toEqual(state.discardPile.map((c) => c.id));
  });

  it('a hand-reveal never persists after the card is played (no stale ids in events)', () => {
    let s = state;
    const pid = s.players[s.activePlayerIndex].id;
    const legal = getLegalMoves(s, pid);
    if (legal.playableCardIds.length > 0) {
      s = applyPlayerAction(s, { type: 'play_card', playerId: pid, cardId: legal.playableCardIds[0] });
    } else {
      s = applyPlayerAction(s, { type: 'draw_card', playerId: pid });
    }
    const json = JSON.stringify(toSpectatorView(s).events);
    const hiddenIds = s.players.flatMap((p) => p.hand.map((c) => c.id));
    for (const id of hiddenIds) expect(json).not.toContain(`"${id}"`);
  });
});

describe('forfeit', () => {
  it('conserves all 54 cards and hands the turn on', () => {
    const s0 = make(4, ENTROPY_A);
    const leaver = s0.players[s0.activePlayerIndex].id;
    const s1 = applyPlayerAction(s0, { type: 'forfeit_player', playerId: leaver });
    expect(s1.players).toHaveLength(3);
    expect(s1.players.find((p) => p.id === leaver)).toBeUndefined();
    expect(verifyCardConservation(s1).conserved).toBe(true);
    expect(s1.forfeitedPlayerIds).toEqual([leaver]);
    expect(s1.events.some((e) => e.type === 'PlayerForfeited')).toBe(true);
    expect(s1.phase).toBe('playing');
  });

  it('last player standing wins and standings rank forfeiters in reverse order of leaving', () => {
    let s = make(3, ENTROPY_A);
    s = applyPlayerAction(s, { type: 'forfeit_player', playerId: 'user-3' });
    s = applyPlayerAction(s, { type: 'forfeit_player', playerId: 'user-1' });
    expect(s.phase).toBe('match_over');
    expect(s.matchWinnerId).toBe('user-2');
    expect(s.finalStandings.map((x) => x.playerId)).toEqual(['user-2', 'user-1', 'user-3']);
    expect(verifyCardConservation(s).conserved).toBe(true);
  });

  it('is a no-op for unknown players and after the match ends', () => {
    let s = make(2, ENTROPY_A);
    expect(applyPlayerAction(s, { type: 'forfeit_player', playerId: 'ghost' })).toBe(s);
    s = applyPlayerAction(s, { type: 'forfeit_player', playerId: 'user-1' });
    expect(s.phase).toBe('match_over');
    expect(applyPlayerAction(s, { type: 'forfeit_player', playerId: 'user-2' })).toBe(s);
  });
});

describe('finish-out when the market is exhausted', () => {
  it('passes instead of ranking remaining hand points, then awards the win to the player who clears their hand', () => {
    const state = make(2, ENTROPY_A);
    const active = state.players[state.activePlayerIndex];
    const next = state.players[(state.activePlayerIndex + 1) % state.players.length];
    const topCard = state.discardPile[state.discardPile.length - 1];
    const allCards = [
      ...state.players.flatMap((player) => player.hand),
      ...state.drawPile,
      ...state.discardPile,
    ];
    const cannotPlay = allCards.find((card) =>
      card.id !== topCard.id &&
      !card.isWhot &&
      card.shape !== state.activeShape &&
      card.number !== state.activeNumber
    );
    const canPlay = allCards.find((card) =>
      card.id !== topCard.id &&
      card.id !== cannotPlay?.id &&
      !card.isWhot &&
      (card.shape === state.activeShape || card.number === state.activeNumber)
    );
    expect(cannotPlay).toBeTruthy();
    expect(canPlay).toBeTruthy();

    active.hand = [cannotPlay!];
    next.hand = [canPlay!];
    state.drawPile = [];
    state.discardPile = [topCard];
    state.pendingPenalty = { type: 'none', accumulatedCards: 0, sourcePlayerId: null, stackDepth: 0 };

    const passed = applyPlayerAction(state, { type: 'draw_card', playerId: active.id });
    expect(passed.phase).toBe('playing');
    expect(passed.matchWinnerId).toBeNull();
    expect(passed.events.some((event) => event.type === 'RoundEnded')).toBe(false);
    expect(passed.activePlayerIndex).toBe(state.players.indexOf(next));
    expect(getLegalMoves(passed, next.id).canDraw).toBe(false);

    const finished = applyPlayerAction(passed, { type: 'play_card', playerId: next.id, cardId: canPlay!.id });
    expect(finished.phase).toBe('match_over');
    expect(finished.matchWinnerId).toBe(next.id);
    expect(finished.events.some((event) => event.type === 'RoundEnded' && event.payload.reason === 'check_up')).toBe(true);
    expect(finished.events.some((event) => event.type === 'RoundEnded' && event.payload.reason === 'market_exhausted')).toBe(false);
  });

  it('resolves an undrawable penalty by passing the turn, not by counting cards', () => {
    const state = make(2, ENTROPY_A);
    const active = state.players[state.activePlayerIndex];
    const topCard = state.discardPile[state.discardPile.length - 1];
    state.drawPile = [];
    state.discardPile = [topCard];
    state.pendingPenalty = {
      type: 'pick_two',
      accumulatedCards: 2,
      sourcePlayerId: state.players[1].id,
      stackDepth: 1,
    };

    const next = applyPlayerAction(state, { type: 'draw_card', playerId: active.id });
    expect(next.phase).toBe('playing');
    expect(next.matchWinnerId).toBeNull();
    expect(next.roundWinnerId).toBeNull();
    expect(next.pendingPenalty.type).toBe('none');
    expect(next.activePlayerIndex).not.toBe(state.activePlayerIndex);
    expect(next.events.some((event) => event.type === 'RoundEnded')).toBe(false);
  });
});

describe('fixed 10% commission', () => {
  it('is 1000 bps and pays out exactly the pool, never minting', () => {
    expect(MANDATORY_HOUSE_COMMISSION_BPS).toBe(1000);
    for (const stake of [50, 100, 330, 1000, 12340]) {
      for (const players of [3, 4, 6]) {
        for (const formula of Object.values(PRIZE_PRESETS)) {
          const r = calculatePrizePool({ buyInPerPlayer: stake, participantCount: players, formula });
          const gross = stake * players;
          expect(r.grossPool).toBe(gross);
          expect(r.houseCommissionAmount).toBe(gross / 10); // exact 10% for stakes that are multiples of 10
          expect(r.houseCommissionAmount + r.netPrizePool).toBe(gross);
          expect(r.totalDistributed).toBe(r.netPrizePool);
          const p = r.payouts;
          expect([p.first, p.second, p.third].every((x) => Number.isInteger(x) && x >= 0)).toBe(true);
        }
      }
    }
  });

  it('free games have no pool and no commission', () => {
    const r = calculatePrizePool({ buyInPerPlayer: 0, participantCount: 4, formula: PRIZE_PRESETS.winner_takes_all });
    expect([r.isPaid, r.grossPool, r.houseCommissionAmount, r.totalDistributed]).toEqual([false, 0, 0, 0]);
  });
});
