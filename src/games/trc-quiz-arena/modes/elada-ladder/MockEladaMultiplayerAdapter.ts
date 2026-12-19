import { createPrng } from '../../engine/prng';
import {
  advanceAfterStage1Evaluation,
  advanceAfterStage2Evaluation,
  advanceAfterStage3Evaluation,
  beginEladaStage1,
  beginEladaStage2,
  beginEladaStage3,
  buildEladaMatchResult,
  createEladaMatchState,
  nominateStage2Target,
  proceedToEladaResults,
  selectStage1Tile,
  selectStage2Tile,
  skipStage1Question,
  submitStage1Answer,
  submitStage2TargetAnswer,
  submitStage3Answer,
  tickEladaStage2Timer,
  type CreateEladaMatchParams,
} from './EladaLadderEngine';
import type { EladaMatchResult, EladaMatchState } from './EladaLadderTypes';

/**
 * Clean multiplayer transport contract for real human-to-human Elada Ladder rooms.
 * In production (Antigravity), replace MockEladaMultiplayerAdapter with a
 * server-authoritative WebSocket / Realtime channel adapter.
 */
export interface EladaMultiplayerAdapter {
  readonly isDevelopmentSimulation: boolean;
  readonly adapterLabel: string;
  /** Computes the next deterministic action for a simulated participant in dev preview mode. */
  stepSimulatedParticipantTurn(state: EladaMatchState, stepSeed: number): EladaMatchState;
}

/**
 * Deterministic AI Studio Development Simulation adapter.
 * Explicitly labeled as a development simulation so non-primary participants can be
 * exercised locally without claiming simulated participants are real TRC members.
 */
export class MockEladaMultiplayerAdapter implements EladaMultiplayerAdapter {
  readonly isDevelopmentSimulation = true;
  readonly adapterLabel = 'Development Simulation (AI Studio Preview)';

  stepSimulatedParticipantTurn(
    state: EladaMatchState,
    stepSeed: number
  ): EladaMatchState {
    if (state.winnerId || state.stateName === 'RESULTS') {
      return state;
    }

    const rng = createPrng(
      state.config.seed + stepSeed * 97 + state.totalActionsProcessed * 31
    );

    if (state.stateName === 'CONTESTANT_READY') {
      return beginEladaStage1(state);
    }

    if (state.stateName === 'STAGE_1_NUMBER_SELECTION' && state.activeSelectorId) {
      const available = state.stage1Tiles.filter((t) => !t.used);
      if (available.length === 0) return state;
      const pick = available[Math.floor(rng() * available.length)];
      return selectStage1Tile(state, state.activeSelectorId, pick.tileNumber);
    }

    if (
      state.stateName === 'STAGE_1_QUESTION_ACTIVE' &&
      state.activeSelectorId &&
      state.activeQuestion
    ) {
      const roll = rng();
      const simulatedElapsedMs = Math.round(1800 + rng() * 10500);
      // ~68% correct, ~14% skip, ~18% wrong
      if (roll < 0.68) {
        return submitStage1Answer(
          state,
          state.activeSelectorId,
          state.activeQuestion.correctIndex,
          simulatedElapsedMs
        );
      }
      if (roll < 0.82) {
        return skipStage1Question(state, state.activeSelectorId);
      }
      const wrongIdx = (state.activeQuestion.correctIndex + 1 + Math.floor(rng() * 3)) % 4;
      return submitStage1Answer(
        state,
        state.activeSelectorId,
        wrongIdx,
        simulatedElapsedMs
      );
    }

    if (state.stateName === 'STAGE_1_ANSWER_EVALUATION') {
      return advanceAfterStage1Evaluation(state);
    }

    if (state.stateName === 'STAGE_1_COMPLETE') {
      return beginEladaStage2(state);
    }

    if (state.stateName === 'STAGE_2_NUMBER_SELECTION' && state.activeSelectorId) {
      const available = state.stage2Tiles.filter((t) => !t.used);
      if (available.length === 0) return state;
      const pick = available[Math.floor(rng() * available.length)];
      return selectStage2Tile(state, state.activeSelectorId, pick.tileNumber);
    }

    if (state.stateName === 'STAGE_2_TARGET_SELECTION' && state.activeSelectorId) {
      const rivals = state.contestants.filter((c) => c.id !== state.activeSelectorId);
      if (rivals.length === 0) return state;
      const sortedRivals = [...rivals].sort((a, b) => b.rung - a.rung);
      const topRung = sortedRivals[0].rung;
      const topRivals = sortedRivals.filter((r) => r.rung === topRung);
      const chosenTarget = topRivals[Math.floor(rng() * topRivals.length)];
      return nominateStage2Target(state, state.activeSelectorId, chosenTarget.id);
    }

    if (
      state.stateName === 'STAGE_2_TARGET_ANSWER' &&
      state.activeTargetId &&
      state.activeQuestion
    ) {
      const roll = rng();
      const simulatedElapsedMs = Math.round(2100 + rng() * 11500);
      // ~55% target answers correctly, ~38% wrong, ~7% failed-challenge timeout
      if (roll < 0.55) {
        return submitStage2TargetAnswer(
          state,
          state.activeTargetId,
          state.activeQuestion.correctIndex,
          simulatedElapsedMs
        );
      }
      if (roll < 0.93) {
        const wrongIdx = (state.activeQuestion.correctIndex + 1 + Math.floor(rng() * 3)) % 4;
        return submitStage2TargetAnswer(
          state,
          state.activeTargetId,
          wrongIdx,
          simulatedElapsedMs
        );
      }
      return tickEladaStage2Timer(state, state.stage2DeadlineMs + 100);
    }

    if (state.stateName === 'STAGE_2_ANSWER_EVALUATION') {
      return advanceAfterStage2Evaluation(state);
    }

    if (state.stateName === 'STAGE_2_COMPLETE') {
      return beginEladaStage3(state);
    }

    // Stage 3 Simultaneous Sudden Death & Tie-Breaker (NO BUZZER)
    if (
      (state.stateName === 'STAGE_3_QUESTION_ACTIVE' ||
        state.stateName === 'STAGE_3_TIEBREAK_ACTIVE') &&
      state.activeQuestion
    ) {
      const pendingEligible = state.stage3.eligibleContestantIds.filter(
        (id) => !state.stage3.submissionsById[id]
      );
      if (pendingEligible.length === 0) return state;

      // Pick the next unsubmitted contestant (prefer simulated participants if primary human hasn't answered yet in interactive preview)
      const nextId =
        pendingEligible.find((id) => {
          const c = state.contestants.find((x) => x.id === id);
          return c && !c.isPrimaryHuman;
        }) ?? pendingEligible[0];

      const simulatedElapsedMs = Math.round(1700 + rng() * 11800);
      const roll = rng();
      // ~72% correct so sudden death reaches Rung 12 decisively
      if (roll < 0.72) {
        return submitStage3Answer(
          state,
          nextId,
          state.activeQuestion.correctIndex,
          simulatedElapsedMs
        );
      }
      const wrongIdx = (state.activeQuestion.correctIndex + 1 + Math.floor(rng() * 3)) % 4;
      return submitStage3Answer(state, nextId, wrongIdx, simulatedElapsedMs);
    }

    if (state.stateName === 'STAGE_3_ANSWER_EVALUATION') {
      return advanceAfterStage3Evaluation(state);
    }

    if (state.stateName === 'BRIEFCASE_CLAIMED') {
      return proceedToEladaResults(state);
    }

    return state;
  }
}

export const defaultEladaMultiplayerAdapter = new MockEladaMultiplayerAdapter();

/**
 * Runs a complete Elada Match — Ladder Match deterministically through the real
 * EladaLadderEngine (used for non-human tournament heats and integration verification).
 */
export function simulateEladaMatchToCompletion(
  params: CreateEladaMatchParams
): { finalState: EladaMatchState; result: EladaMatchResult } {
  const adapter = new MockEladaMultiplayerAdapter();
  let state = createEladaMatchState({
    ...params,
    startImmediatelyInStage1: true,
  });

  let guardSteps = 0;
  const maxSteps = 2500;
  while (
    state.stateName !== 'RESULTS' &&
    !state.insufficientInventoryError &&
    guardSteps < maxSteps
  ) {
    guardSteps += 1;
    state = adapter.stepSimulatedParticipantTurn(state, guardSteps);
  }

  if (state.stateName === 'BRIEFCASE_CLAIMED') {
    state = proceedToEladaResults(state);
  }

  const result = buildEladaMatchResult(state);
  if (!result) {
    throw new Error(
      state.insufficientInventoryError ??
        'Elada Match simulation did not reach a briefcase winner within step budget.'
    );
  }

  return { finalState: state, result };
}
