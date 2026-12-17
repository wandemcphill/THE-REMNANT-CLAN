import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialDemoState } from './fixtures';
import {
  auditContestantPayloadIsolation,
  auditSpectatorPayloadSafety,
  buildContestantStageData,
  buildSpectatorSafeStageData,
} from './dataContracts';
import {
  applyOfficialOutcome,
  authoriseSimultaneousReveal,
  lockChaserSelection,
  lockPlayerSelection,
  startRevealCountdown,
  triggerSimulatedGift,
} from './chaseController';

test('spectator payload omits hidden player and chaser selections before reveal', () => {
  let state = createInitialDemoState('kemi');
  state = lockPlayerSelection(state, 'choice-a');
  state = lockChaserSelection(state, 'choice-b');
  state = startRevealCountdown(state, 3);

  const spectatorData = buildSpectatorSafeStageData(state);
  const audit = auditSpectatorPayloadSafety(spectatorData, state.revealAuthorised);

  assert.equal(audit.safe, true, audit.violations.join('; '));
  assert.equal(spectatorData.playerLockStatus, 'LOCKED_IN');
  assert.equal(spectatorData.chaserLockStatus, 'LOCKED_IN');
  assert.equal('officialReveal' in spectatorData, false);
  const serialized = JSON.stringify(spectatorData);
  assert.equal(serialized.includes('Advance Alpha'), false);
  assert.equal(serialized.includes('Guard Bravo'), false);
});

test('spectator payload reveals both choices only after authorisation', () => {
  let state = createInitialDemoState('kemi');
  state = lockPlayerSelection(state, 'choice-a');
  state = lockChaserSelection(state, 'choice-c');
  state = authoriseSimultaneousReveal(state, 'SAFE_ESCAPED');

  const spectatorData = buildSpectatorSafeStageData(state);
  const audit = auditSpectatorPayloadSafety(spectatorData, state.revealAuthorised);

  assert.equal(audit.safe, true, audit.violations.join('; '));
  assert.equal(spectatorData.officialReveal?.playerSelection.code, 'A');
  assert.equal(spectatorData.officialReveal?.chaserSelection.code, 'C');
  assert.equal(spectatorData.officialReveal?.outcome?.type, 'SAFE_ESCAPED');
});

test('contestant payload excludes spectator comments, audience reactions, and decision-time gifts', () => {
  let state = createInitialDemoState('kemi');
  state = triggerSimulatedGift(state, {
    giftId: 'trc-gift-crown-01',
    recipientId: state.player.id,
    quantity: 1,
    senderId: state.spectators[0].id,
  });
  state = lockPlayerSelection(state, 'choice-b');

  const contestantData = buildContestantStageData(state);
  const audit = auditContestantPayloadIsolation(contestantData);

  assert.equal(audit.safe, true, audit.violations.join('; '));
  assert.equal(contestantData.playerPrivateSelection?.code, 'B');
  assert.equal(contestantData.chaserAuthorisedSelection, undefined);
  assert.equal('broadcastBreakGiftNotice' in contestantData, false);
});

test('broadcast-break gift acknowledgement only appears after round outcome', () => {
  let state = createInitialDemoState('kemi');
  state = triggerSimulatedGift(state, {
    giftId: 'trc-gift-crown-01',
    recipientId: state.player.id,
    quantity: 2,
    senderId: state.spectators[0].id,
  });
  state = applyOfficialOutcome(state, 'CONTINUES');

  const contestantData = buildContestantStageData(state);
  assert.ok(contestantData.broadcastBreakGiftNotice);
  assert.equal(contestantData.broadcastBreakGiftNotice?.count, 1);
});
