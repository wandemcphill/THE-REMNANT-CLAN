import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDemoState } from './fixtures';
import {
  applyOfficialOutcome,
  authoriseSimultaneousReveal,
  buildTraversalPath,
  lockChaserSelection,
  lockPlayerSelection,
  resetDemonstration,
  setChaserPosition,
  setPlayerPosition,
  setSelectedOffer,
  triggerSimulatedGift,
  triggerSpectatorReaction,
} from './chaseController';

test('buildTraversalPath returns step-by-step intermediate board positions', () => {
  assert.deepEqual(buildTraversalPath(2, 5), [3, 4, 5]);
  assert.deepEqual(buildTraversalPath(5, 2), [4, 3, 2]);
  assert.deepEqual(buildTraversalPath(4, 4), []);
});

test('lock-in prevents accidental repeated player selection', () => {
  let state = createInitialDemoState('kemi');
  state = lockPlayerSelection(state, 'choice-a');
  const afterSecondLock = lockPlayerSelection(state, 'choice-c');

  assert.equal(afterSecondLock.privatePlayerSelectionId, 'choice-a');
  assert.equal(afterSecondLock.phase, 'PLAYER_LOCKED');
});

test('simultaneous reveal requires both player and chaser locks', () => {
  let state = createInitialDemoState('kemi');
  state = lockPlayerSelection(state, 'choice-a');
  const prematureReveal = authoriseSimultaneousReveal(state, 'SAFE_ESCAPED');
  assert.equal(prematureReveal.revealAuthorised, false);

  state = lockChaserSelection(state, 'choice-b');
  const validReveal = authoriseSimultaneousReveal(state, 'SAFE_ESCAPED');
  assert.equal(validReveal.revealAuthorised, true);
  assert.equal(validReveal.outcome?.type, 'SAFE_ESCAPED');
  assert.equal(validReveal.playerStep, 7);
});

test('gifts defer during locked/reveal phases and never alter outcomes', () => {
  let state = createInitialDemoState('kemi');
  state = lockPlayerSelection(state, 'choice-a');
  state = lockChaserSelection(state, 'choice-b');
  state = triggerSimulatedGift(state, {
    giftId: 'trc-gift-crown-01',
    recipientId: state.player.id,
    quantity: 1,
    senderId: state.spectators[0].id,
  });

  assert.equal(state.activeGift, null);
  assert.equal(state.queuedGifts.length, 1);
  assert.equal(state.outcome, null);

  state = applyOfficialOutcome(state, 'CAUGHT');
  assert.equal(state.outcome?.type, 'CAUGHT');
  assert.equal(state.activeGift?.status, 'ACTIVE');
});

test('offer selection, positions, reactions, and reset are completely deterministic', () => {
  let state = createInitialDemoState('tobi');
  state = setSelectedOffer(state, 'offer-high');
  assert.equal(state.playerStep, 3);

  state = setPlayerPosition(state, 5);
  state = setChaserPosition(state, 4);
  state = triggerSpectatorReaction(state, 'suspense');

  assert.equal(state.playerStep, 5);
  assert.equal(state.chaserStep, 4);
  assert.equal(state.reactionTotals.suspense, 319);

  const reset = resetDemonstration(state);
  assert.equal(reset.playerStep, 4);
  assert.equal(reset.chaserStep, 2);
  assert.equal(reset.phase, 'SELECTION_OPEN');
  assert.equal(reset.player.id, 'plr-tobi-02');
});
