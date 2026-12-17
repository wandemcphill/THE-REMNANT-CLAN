/**
 * TRC ARENA — PENALTY CLASH
 * Deterministic Reveal & Replay Timeline Controller (Pure Logic — Unit Testable)
 * Drives exact phase progression, slow-motion time scaling, one-shot event pulses,
 * and instant replay restarting from authoritative reveal payloads.
 */

import type { AuthorisedRevealPayload, MatchPhase } from '../types';

export interface TimelineStepEvents {
  phase: MatchPhase;
  revealTime: number;
  kickJustHappened: boolean;
  impactJustHappened: boolean;
  resultJustReached: boolean;
  isComplete: boolean;
}

export class ReplayController {
  private reveal: AuthorisedRevealPayload | null = null;
  private revealTime = 0;
  private playbackRate = 1.0;
  private lastTriggerId = -1;
  private kickFired = false;
  private impactFired = false;
  private resultFired = false;

  public setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.15, Math.min(2.0, rate));
  }

  public getPlaybackRate(): number {
    return this.playbackRate;
  }

  public getRevealTime(): number {
    return this.revealTime;
  }

  public getReveal(): AuthorisedRevealPayload | null {
    return this.reveal;
  }

  /**
   * Loads an authoritative reveal payload. If revealId changes or replayTriggerId increments,
   * resets timeline deterministically to t = 0 so replay is exact.
   */
  public syncReveal(reveal: AuthorisedRevealPayload | null, replayTriggerId: number): boolean {
    if (!reveal) {
      this.reset();
      return false;
    }

    const isNewReveal = this.reveal?.revealId !== reveal.revealId;
    const isNewReplay = replayTriggerId !== this.lastTriggerId;

    if (isNewReveal || isNewReplay) {
      this.reveal = reveal;
      this.lastTriggerId = replayTriggerId;
      this.restart();
      return true;
    }
    return false;
  }

  public restart(): void {
    this.revealTime = 0;
    this.kickFired = false;
    this.impactFired = false;
    this.resultFired = false;
  }

  public reset(): void {
    this.reveal = null;
    this.revealTime = 0;
    this.kickFired = false;
    this.impactFired = false;
    this.resultFired = false;
  }

  /**
   * Computes exact phase at current revealTime for the active reveal payload.
   */
  public getCurrentPhase(): MatchPhase {
    if (!this.reveal) return 'selection';
    const contactTime = this.reveal.timing.approachDurationSec + this.reveal.timing.kickSwingDurationSec * 0.55;
    const impactTime = contactTime + this.reveal.ballTrajectory.flightDurationSec;
    const resultTime = impactTime + Math.min(0.65, this.reveal.timing.postImpactHoldSec * 0.55);

    if (this.revealTime < contactTime) return 'reveal_approach';
    if (this.revealTime < impactTime) return 'reveal_flight';
    if (this.revealTime < resultTime) return 'reveal_impact';
    return 'result';
  }

  /**
   * Advances timeline by `dt * playbackRate` and returns deterministic one-shot events.
   */
  public step(dt: number): TimelineStepEvents {
    if (!this.reveal) {
      return {
        phase: 'selection',
        revealTime: 0,
        kickJustHappened: false,
        impactJustHappened: false,
        resultJustReached: false,
        isComplete: false,
      };
    }

    const scaledDt = Math.max(0, dt) * this.playbackRate;
    this.revealTime += scaledDt;

    const contactTime = this.reveal.timing.approachDurationSec + this.reveal.timing.kickSwingDurationSec * 0.55;
    const impactTime = contactTime + this.reveal.ballTrajectory.flightDurationSec;
    const resultTime = impactTime + Math.min(0.65, this.reveal.timing.postImpactHoldSec * 0.55);
    const totalDuration = impactTime + this.reveal.ballTrajectory.postImpactDurationSec + this.reveal.timing.postImpactHoldSec;

    let kickJustHappened = false;
    let impactJustHappened = false;
    let resultJustReached = false;

    if (!this.kickFired && this.revealTime >= contactTime) {
      this.kickFired = true;
      kickJustHappened = true;
    }
    if (!this.impactFired && this.revealTime >= impactTime) {
      this.impactFired = true;
      impactJustHappened = true;
    }
    if (!this.resultFired && this.revealTime >= resultTime) {
      this.resultFired = true;
      resultJustReached = true;
    }

    return {
      phase: this.getCurrentPhase(),
      revealTime: this.revealTime,
      kickJustHappened,
      impactJustHappened,
      resultJustReached,
      isComplete: this.revealTime >= totalDuration,
    };
  }
}
