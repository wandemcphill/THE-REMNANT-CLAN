import { test } from 'vitest';
import assert from './vitestAssert';
import {
  acceptAndTrackQuest,
  createInitialQuestDispatchState,
  evaluateWorldEventForQuests,
  getActiveQuestHudSummary,
  listQuestsForCity,
  resolveQuestDecision,
  syncTrackedQuestForCity,
  TRC_QUEST_CATALOGUE,
} from './questDispatch';

test('TRC quest catalogue provides tailored storylines across Lagos, London, and Atlanta with zero currency fields', () => {
  const lagos = listQuestsForCity('lagos');
  const london = listQuestsForCity('london');
  const atlanta = listQuestsForCity('atlanta');

  assert.equal(lagos.length, 3);
  assert.equal(london.length, 3);
  assert.equal(atlanta.length, 3);
  assert.equal(TRC_QUEST_CATALOGUE.length, 9);

  // Enforce TRC economy isolation: no wallet/coin/cash wording in catalogue definitions
  const serialized = JSON.stringify(TRC_QUEST_CATALOGUE).toLowerCase();
  assert.equal(serialized.includes('trc coin'), false);
  assert.equal(serialized.includes('wallet'), false);
});

test('Lagos storyline arc advances automatically on interior entry, vehicle boarding, and resolves via TRC decision', () => {
  let state = createInitialQuestDispatchState('char_test_01', 'lagos', '2026-12-16T10:00:00Z');
  assert.equal(state.trackedQuestId, 'trc_lagos_ekobrief');
  assert.equal(state.records.trc_lagos_ekobrief.status, 'active');
  assert.equal(state.records.trc_lagos_ekobrief.currentStepIndex, 0);

  // Wrong city interior event should not advance Lagos quest
  const wrongCity = evaluateWorldEventForQuests(state, {
    type: 'enter_interior',
    cityId: 'london',
    interiorType: 'office',
    buildingName: 'Bishopsgate Advisory Chambers',
  });
  assert.equal(wrongCity.changed, false);

  // Step 1: Enter Eko Maritime Trade Hub (office)
  const step1 = evaluateWorldEventForQuests(state, {
    type: 'enter_interior',
    cityId: 'lagos',
    interiorType: 'office',
    buildingName: 'Eko Maritime Trade Hub',
  });
  assert.equal(step1.changed, true);
  assert.equal(step1.state.records.trc_lagos_ekobrief.currentStepIndex, 1);
  state = step1.state;

  // Step 2: Board Lagos Danfo Commuter
  const step2 = evaluateWorldEventForQuests(state, {
    type: 'board_vehicle',
    cityId: 'lagos',
    vehicleId: 'lagos_danfo_01',
    displayName: 'Lagos Danfo Commuter',
  });
  assert.equal(step2.changed, true);
  assert.equal(step2.state.records.trc_lagos_ekobrief.currentStepIndex, 2);
  assert.match(step2.toastMessage ?? '', /Decision Ready/i);
  state = step2.state;

  // HUD summary flags Decision Ready
  const hudBeforeDecision = getActiveQuestHudSummary(state, 'lagos', 0, 0, false);
  assert.ok(hudBeforeDecision);
  assert.equal(hudBeforeDecision.isDecisionReady, true);

  // Step 3: Resolve TRC storyline decision
  const resolved = resolveQuestDecision(state, 'trc_lagos_ekobrief', 'transparent_audit');
  assert.equal(resolved.changed, true);
  assert.equal(resolved.completedQuestId, 'trc_lagos_ekobrief');
  assert.equal(resolved.state.records.trc_lagos_ekobrief.status, 'completed');
  assert.equal(resolved.favorDelta, 14);
  assert.equal(resolved.standingDelta, 8);
  assert.equal(resolved.civicDelta, 5);
  assert.equal(resolved.state.chronicle.length, 1);
  assert.equal(resolved.state.chronicle[0].choiceLabel, 'File a Transparent Audit Note');
});

test('syncTrackedQuestForCity surfaces London and Atlanta arcs cleanly on city travel', () => {
  let state = createInitialQuestDispatchState('char_test_02', 'lagos');
  assert.equal(state.trackedQuestId, 'trc_lagos_ekobrief');

  // Travel to London
  state = syncTrackedQuestForCity(state, 'london');
  assert.equal(state.trackedQuestId, 'trc_london_accord');
  assert.equal(state.records.trc_london_accord.status, 'active');

  const londonHud = getActiveQuestHudSummary(state, 'london', -7.5, 16, false);
  assert.ok(londonHud);
  assert.equal(londonHud.cityId, 'london');
  assert.ok(londonHud.waypoint);
  assert.equal(londonHud.waypoint.label, 'Bishopsgate Advisory Chambers');
  assert.ok(typeof londonHud.distanceMeters === 'number' && londonHud.distanceMeters > 0);

  // Accept Atlanta community quest explicitly and verify travel sync preserves it
  state = acceptAndTrackQuest(state, 'trc_atlanta_provisions');
  state = syncTrackedQuestForCity(state, 'atlanta');
  assert.equal(state.trackedQuestId, 'trc_atlanta_provisions');

  const atlantaHud = getActiveQuestHudSummary(state, 'atlanta', -7.5, 16, false);
  assert.ok(atlantaHud);
  assert.equal(atlantaHud.title, 'Midtown Cold Brew Briefing');
});
