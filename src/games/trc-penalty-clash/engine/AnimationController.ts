/**
 * TRC ARENA — PENALTY CLASH
 * Master 3D Animation, Environment, Appearance & Trophy Ceremony Orchestrator
 */

import * as THREE from 'three';
import {
  TRC_PALETTE,
  canParticipantSelectTarget,
  type MatchPhase,
  type PenaltyClashData,
  type PenaltyZone,
} from '../types';
import type { BuiltGoal } from '../stadium/GoalBuilder';
import type { BuiltPitch } from '../stadium/PitchBuilder';
import type { BuiltStadium } from '../stadium/StadiumBuilder';
import type { BuiltCrowd } from '../stadium/CrowdBuilder';
import type { BuiltLighting } from './LightingController';
import type { BuiltTrophyProp } from '../tournaments/TrophyCeremony';
import { GoalNetController } from './GoalNetController';
import { BallController } from './BallController';
import { CameraController } from './CameraController';
import { ShooterCharacter } from '../characters/ShooterCharacter';
import { GoalkeeperCharacter } from '../characters/GoalkeeperCharacter';
import { ReplayController } from '../replay/ReplayController';
import { PenaltyAudioEngine } from '../audio/PenaltyAudioEngine';

export interface EngineSnapshot {
  phase: MatchPhase;
  charactersLoaded: boolean;
  activeCamera: string;
  revealTime: number;
  hoveredZone: PenaltyZone | null;
}

export class AnimationController {
  private readonly goalNet: GoalNetController;
  public readonly replay = new ReplayController();

  private currentPhase: MatchPhase = 'title';
  private showTitleMode = true;
  private hoveredZone: PenaltyZone | null = null;
  private elapsed = 0;
  private ceremonyElapsed = 0;
  private ceremonyWasActive = false;

  private readonly ballPosScratch = new THREE.Vector3();
  private readonly handsPosScratch = new THREE.Vector3();
  private readonly goldColor = new THREE.Color(TRC_PALETTE.royalGold);
  private readonly emeraldColor = new THREE.Color(TRC_PALETTE.emerald);
  private readonly flameColor = new THREE.Color(TRC_PALETTE.coralFlame);

  private readonly deps: {
    goal: BuiltGoal;
    pitch: BuiltPitch;
    stadium: BuiltStadium;
    crowd: BuiltCrowd;
    lighting: BuiltLighting;
    ball: BallController;
    camera: CameraController;
    shooter: ShooterCharacter;
    goalkeeper: GoalkeeperCharacter;
    trophyCeremony: BuiltTrophyProp;
    audio: PenaltyAudioEngine;
    onPhaseChange?: (phase: MatchPhase) => void;
  };

  constructor(deps: AnimationController['deps']) {
    this.deps = deps;
    this.goalNet = new GoalNetController(deps.goal.netPanels);
  }

  public setShowTitleMode(active: boolean): void {
    this.showTitleMode = active;
    if (active) this.setPhase('title');
  }

  public setHoveredZone(zone: PenaltyZone | null): void {
    this.hoveredZone = zone;
  }

  public getPhase(): MatchPhase {
    return this.currentPhase;
  }

  private setPhase(next: MatchPhase): void {
    if (this.currentPhase === next) return;
    this.currentPhase = next;
    this.deps.onPhaseChange?.(next);
  }

  public syncData(data: PenaltyClashData): void {
    // Live environment & cosmetic ball skin sync
    if (data.environment) {
      this.deps.lighting.setEnvironment(data.environment);
    }
    if (data.ballSkin || data.customBall) {
      this.deps.ball.setBallSkin(data.ballSkin ?? 'black_white', data.customBall ?? null);
    }

    // Live character appearance sync (skin tone, height, jersey, foot, run-up, substitutions)
    if (data.ceremony?.active) {
      this.deps.shooter.syncIdentity({
        id: data.ceremony.championAppearance.id,
        displayName: data.ceremony.championAppearance.displayName,
        shortTag: data.ceremony.championAppearance.shortTag,
        squadNumber: data.ceremony.championAppearance.squadNumber,
        appearance: data.ceremony.championAppearance,
      });
    } else {
      this.deps.shooter.syncIdentity(data.shooter);
    }
    this.deps.goalkeeper.syncIdentity(data.goalkeeper);

    // Handle 5-Stage Championship Trophy Ceremony mode
    const ceremonyActive = Boolean(data.ceremony?.active);
    if (ceremonyActive) {
      if (!this.ceremonyWasActive) {
        this.ceremonyWasActive = true;
        this.ceremonyElapsed = 0;
        this.deps.trophyCeremony.setActive(true);
        this.deps.ball.setVisible(false);
        this.deps.goalkeeper.group.visible = false;
        this.deps.stadium.triggerGoalShow(true, 'GOAL');
        this.deps.lighting.setOutcomePulse(true, 'GOAL');
        this.deps.crowd.setReaction('goal');
        this.deps.audio.playImpact('GOAL');
      }
      this.setPhase('trophy_ceremony');
      return;
    } else if (this.ceremonyWasActive) {
      this.ceremonyWasActive = false;
      this.deps.trophyCeremony.setActive(false);
      this.deps.ball.setVisible(true);
      this.deps.goalkeeper.group.visible = true;
      this.deps.shooter.reset();
      this.deps.goalkeeper.reset();
      this.deps.stadium.triggerGoalShow(false);
      this.deps.lighting.setOutcomePulse(false);
      this.deps.crowd.setReaction('idle');
    }

    this.replay.setPlaybackRate(data.replay.playbackRate);
    this.deps.camera.requestOverridePreset(data.replay.requestedCamera ?? null);

    if (data.revealAuthorised && data.reveal) {
      const restarted = this.replay.syncReveal(data.reveal, data.replay.replayTriggerId);
      if (restarted) {
        this.goalNet.reset();
        this.deps.ball.reset();
        this.deps.shooter.reset();
        this.deps.goalkeeper.reset();
        this.deps.stadium.triggerGoalShow(false);
        this.deps.lighting.setOutcomePulse(false);
        this.deps.crowd.setReaction('tense');
        this.deps.audio.playWhistle();
      }
      this.setPhase(this.replay.getCurrentPhase());
    } else {
      const hadReveal = this.replay.getReveal() !== null;
      this.replay.reset();
      if (hadReveal) {
        this.goalNet.reset();
        this.deps.ball.reset();
        this.deps.shooter.reset();
        this.deps.goalkeeper.reset();
        this.deps.stadium.triggerGoalShow(false);
        this.deps.lighting.setOutcomePulse(false);
        this.deps.crowd.setReaction('idle');
      }
      if (this.showTitleMode) {
        this.setPhase('title');
      } else if (canParticipantSelectTarget(data)) {
        this.setPhase('selection');
      } else {
        this.setPhase('locked_waiting');
      }
    }
  }

  public update(dt: number, data: PenaltyClashData): EngineSnapshot {
    const safeDt = Math.min(0.25, Math.max(0, dt));
    this.elapsed += safeDt;

    for (let i = 0; i < this.deps.pitch.cornerFlagCloths.length; i++) {
      this.deps.pitch.cornerFlagCloths[i].rotation.y = Math.sin(this.elapsed * 3.8 + i) * 0.28;
    }

    if (data.ceremony?.active) {
      this.ceremonyElapsed += safeDt;
      const stage = this.deps.shooter.updateCeremony(safeDt, this.ceremonyElapsed);
      this.deps.shooter.getHandsWorldMidpoint(this.handsPosScratch);
      this.deps.trophyCeremony.updateCeremony(safeDt, this.ceremonyElapsed, stage, this.handsPosScratch);
      this.deps.goal.targetZonesGroup.visible = false;
      this.deps.camera.update({
        dt: safeDt,
        elapsed: this.elapsed,
        phase: 'trophy_ceremony',
        role: data.participantRole,
        reveal: null,
        revealTime: 0,
        playbackRate: 1.0,
        ballPos: this.handsPosScratch,
        cameraVariant: data.cameraVariant ?? 0,
      });
      this.deps.stadium.update(safeDt, this.elapsed);
      this.deps.crowd.update(safeDt, this.elapsed);
      this.deps.lighting.update(safeDt, this.elapsed);

      return {
        phase: 'trophy_ceremony',
        charactersLoaded: this.deps.shooter.isLoaded() && this.deps.goalkeeper.isLoaded(),
        activeCamera: this.deps.camera.getActivePreset(),
        revealTime: this.ceremonyElapsed,
        hoveredZone: null,
      };
    }

    if (data.revealAuthorised && data.reveal) {
      const step = this.replay.step(safeDt);
      const scaledDt = safeDt * this.replay.getPlaybackRate();

      this.deps.shooter.updateReveal(scaledDt, step.revealTime, data.reveal);
      this.deps.goalkeeper.updateReveal(scaledDt, step.revealTime, data.reveal);
      this.deps.ball.updateReveal(step.revealTime, data.reveal);

      if (step.kickJustHappened) {
        this.deps.audio.playKickStrike();
      }

      if (step.impactJustHappened) {
        this.deps.audio.playImpact(data.reveal.officialOutcome);
        if (data.reveal.impact.deformsNet) {
          this.goalNet.applyImpact(
            data.reveal.impact.position,
            data.reveal.impact.direction,
            data.reveal.impact.intensity,
          );
          this.deps.camera.triggerImpactShake(0.24);
        } else {
          this.deps.camera.triggerImpactShake(0.16);
        }
        this.deps.stadium.triggerGoalShow(true, data.reveal.officialOutcome);
        this.deps.lighting.setOutcomePulse(true, data.reveal.officialOutcome);
        this.deps.crowd.setReaction(data.reveal.officialOutcome === 'GOAL' ? 'goal' : 'save');
      }

      this.setPhase(step.phase);
      this.goalNet.update(scaledDt, this.elapsed);
    } else {
      this.deps.shooter.updateIdle(safeDt, data.shooterLocked);
      this.deps.goalkeeper.updateIdle(safeDt, data.goalkeeperLocked);
      this.deps.ball.reset();
      this.goalNet.update(safeDt, this.elapsed);
    }

    this.updateTargetZoneGridVisuals(data);

    this.deps.ball.getWorldPosition(this.ballPosScratch);
    this.deps.camera.update({
      dt: safeDt,
      elapsed: this.elapsed,
      phase: this.currentPhase,
      role: data.participantRole,
      reveal: data.revealAuthorised ? data.reveal : null,
      revealTime: this.replay.getRevealTime(),
      playbackRate: this.replay.getPlaybackRate(),
      ballPos: this.ballPosScratch,
      cameraVariant: data.cameraVariant ?? 0,
    });

    this.deps.stadium.update(safeDt, this.elapsed);
    this.deps.crowd.update(safeDt, this.elapsed);
    this.deps.lighting.update(safeDt, this.elapsed);

    return {
      phase: this.currentPhase,
      charactersLoaded: this.deps.shooter.isLoaded() && this.deps.goalkeeper.isLoaded(),
      activeCamera: this.deps.camera.getActivePreset(),
      revealTime: this.replay.getRevealTime(),
      hoveredZone: this.hoveredZone,
    };
  }

  private updateTargetZoneGridVisuals(data: PenaltyClashData): void {
    const grid = this.deps.goal.targetZonesGroup;
    if (this.showTitleMode || data.ceremony?.active) {
      grid.visible = false;
      return;
    }

    const selectable = canParticipantSelectTarget(data);
    const isReveal = data.revealAuthorised && data.reveal !== null;

    if (!selectable && !isReveal && data.localSelectedZone === null) {
      grid.visible = false;
      return;
    }

    if (isReveal && (this.currentPhase === 'reveal_flight' || this.currentPhase === 'reveal_impact')) {
      grid.visible = false;
      return;
    }

    grid.visible = true;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 5.2);

    for (const entry of this.deps.goal.targetZoneEntries) {
      const z = entry.zone;
      if (isReveal && data.reveal) {
        const isShot = z === data.reveal.revealedShooterZone;
        const isDive = z === data.reveal.revealedGoalkeeperZone;
        if (isShot || isDive) {
          entry.visualGroup.visible = true;
          const color = isShot && isDive ? this.emeraldColor : isShot ? this.goldColor : this.emeraldColor;
          entry.fillMaterial.color.copy(color);
          entry.fillMaterial.opacity = 0.22 + pulse * 0.08;
          entry.borderMaterial.color.copy(color);
          entry.borderMaterial.opacity = 0.92;
          entry.labelSprite.visible = true;
        } else {
          entry.visualGroup.visible = false;
        }
        continue;
      }

      entry.visualGroup.visible = true;
      const isSelected = data.localSelectedZone === z;
      const isHovered = selectable && this.hoveredZone === z;
      const roleAccent = data.participantRole === 'goalkeeper' ? this.emeraldColor : this.goldColor;

      if (isSelected) {
        entry.fillMaterial.color.copy(roleAccent);
        entry.fillMaterial.opacity = 0.30 + pulse * 0.1;
        entry.borderMaterial.color.copy(roleAccent);
        entry.borderMaterial.opacity = 0.96;
        entry.labelSprite.visible = true;
      } else if (isHovered) {
        entry.fillMaterial.color.copy(this.flameColor);
        entry.fillMaterial.opacity = 0.22;
        entry.borderMaterial.color.copy(this.goldColor);
        entry.borderMaterial.opacity = 0.88;
        entry.labelSprite.visible = true;
      } else {
        entry.fillMaterial.color.copy(roleAccent);
        entry.fillMaterial.opacity = selectable ? 0.06 : 0.02;
        entry.borderMaterial.color.copy(roleAccent);
        entry.borderMaterial.opacity = selectable ? 0.34 : 0.12;
        entry.labelSprite.visible = selectable;
      }
    }
  }
}
