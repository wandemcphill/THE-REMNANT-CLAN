import * as THREE from "three";
import {
  EQUALISED_ATTRIBUTES,
  FIGHTING_STYLE_INFO,
  TECHNIQUE_CATALOG,
} from "@/lib/boxing/rules";
import type {
  FighterSubAttributes,
  FightingStyle,
  MatchMethod,
  MatchOutcome,
  MatchRoundStats,
} from "@/lib/boxing/types";
import type { LoadedFighterRig } from "../characters/FighterRigBuilder";
import { BoxingClipLibrary } from "../animations/ClipLibraryLoader";
import {
  resolveFighterClip,
  resolveSynchronizedExchange,
  type CombatStateName,
  type FighterAnimationProfile,
  type ResolvedAnimationCue,
  type StrikeOutcomeCategory,
} from "../animations/AnimationResolver";
import type {
  BoxingBoutSetup,
  BoxingMatchResultSubmission,
} from "../integration/TrcBoxingBridge";
import type { MatchTimelineEvent } from "@/lib/boxing/ecosystem-types";
import {
  resolveBodyTargetPunchState,
  resolveFaceTargetPunchState,
  isBodyTargetZone,
  isUpperBodyZoneGuarded,
  resolveDirectionalGuardZone,
  type UpperBodyZone,
} from "./TargetingAssist";
import type { BoxingSoundEngine } from "./BoxingSoundEngine";
import {
  canResolveStrikeOnAnimatedContact,
  getStrikeContactWindupSec,
  resolveGloveContact,
  resolveContactWithBestSample,
} from "./PunchCollision";
import type { BoxingImpactKind } from "../engine/BoxingImpactEffects";
import type { ImpactVfxKind } from "./CombatVfxSystem";
export type { UpperBodyZone } from "./TargetingAssist";
import {
  applyPunchFatigue,
  computeArmPerformance,
  resolvePhysicalArm,
  createInitialFatigueState,
  recoverFatigueTick,
  resolveStrikeArmRole,
  type BoxerFatigueState,
  type StrikeArmRole,
} from "./BoxingFatigueSystem";
import {
  chooseCpuAttack,
  chooseCpuDefense,
  chooseCpuFootworkIntent,
  getCpuPreferredDistance,
  chooseCpuTargetZone,
  type CpuDefenseAction,
  type CpuFootworkIntent,
  type FootworkPressureContext,
} from "./CpuBoxingTactics";
import { expectedPhysicalHandForMove } from "../animations/AnimationCatalogue";

export type AttackActionKey =
  | "jab"
  | "cross"
  | "hook_left"
  | "hook_right"
  | "uppercut_left"
  | "uppercut_right"
  | "body_hook_left"
  | "body_hook_right"
  | "power_punch"
  | "slip_left"
  | "slip_right"
  | "bob_weave"
  | "lean_back"
  | "technique_0"
  | "technique_1"
  | "technique_2";

export interface CombatVisualEvent {
  type:
    | "impact"
    | "slip"
    | "knockdown"
    | "get_up"
    | "glove_trail"
    | "canvas_dust"
    | "round_start"
    | "victory";
  impactKind?: ImpactVfxKind;
  worldPos?: THREE.Vector3;
  direction?: THREE.Vector3;
  colorHex?: string;
  intensity?: number;
  side?: "player" | "cpu";
}

export interface HudSnapshot {
  playerTargetZone: UpperBodyZone;
  cpuTargetZone: UpperBodyZone;
  playerGuardZones: UpperBodyZone[];
  cpuGuardZones: UpperBodyZone[];
  movementAssist: boolean;
  defenseAssist: boolean;
  playerAutoGuardZone: UpperBodyZone | null;
  playerHeadGuard: boolean;
  phase: "intro" | "round_intro" | "fighting" | "knockdown" | "round_break" | "finished";
  round: number;
  maxRounds: number;
  clockSec: number;
  playerHp: number;
  playerStamina: number;
  playerGuard: number;
  playerCounterWindow: boolean;
  playerKnockdowns: number;
  playerLeftArmFatigue: number;
  playerRightArmFatigue: number;
  playerLegFatigue: number;
  playerHeadDamage: number;
  playerBodyDamage: number;
  cpuHp: number;
  cpuStamina: number;
  cpuGuard: number;
  cpuKnockdowns: number;
  countNumber: number;
  whoIsDown: "player" | "cpu" | null;
  bannerText: string;
  lastCallout: string;
  timelineEvents: MatchTimelineEvent[];
  outcome?: {
    outcome: MatchOutcome;
    method: MatchMethod;
    judgeScores: [string, string, string];
    rounds: MatchRoundStats[];
    endedRound: number;
    endedTimeSec: number;
    knockdownsScored: number;
    knockdownsSuffered: number;
  };
}

interface ActiveStrike {
  attackerSide: "player" | "cpu";
  attackState: CombatStateName;
  strikeArm: StrikeArmRole;
  accuracyPenalty: number;
  impactAtSec: number;
  resolved: boolean;
  damageBase: number;
  staminaDamage: number;
  reach: number;
  isBody: boolean;
  targetZone: UpperBodyZone;
  isCounterBoosted: boolean;
  startedAtSec: number;
  bestContactDistance: number;
  bestContactAtSec: number;
  bestGloveCenter: [number, number, number] | null;
  bestTargetCenter: [number, number, number] | null;
}

export type BoxingCombatResolution =
  | "out_of_range"
  | "evaded"
  | "miss"
  | "blocked"
  | "hit"
  | "knockdown";

export type BoxingStrikeInterruptReason =
  | "defense_cancel"
  | "replaced_by_new_strike"
  | "hit_reaction"
  | "guard_cancel"
  | "knockdown"
  | "round_end"
  | "match_end";

export interface BoxingCombatDiagnosticEvent {
  id: number;
  atSec: number;
  type: "strike_started" | "strike_resolved" | "strike_interrupted" | "defense_started" | "cpu_defense";
  actorSide?: "player" | "cpu";
  action?: AttackActionKey | CpuDefenseAction | "guard";
  attackState?: CombatStateName;
  strikeArm?: StrikeArmRole;
  physicalArm?: ReturnType<typeof resolvePhysicalArm>;
  targetZone?: UpperBodyZone;
  result?: BoxingCombatResolution;
  interruptionReason?: BoxingStrikeInterruptReason;
  interruptedBySide?: "player" | "cpu";
  clipName?: string;
  fighterDistance?: number;
  contactDistance?: number;
  gloveCenter?: [number, number, number];
  targetCenter?: [number, number, number];
  targetRadius?: number;
  gloveRadius?: number;
  bestContactDistance?: number;
  bestContactFraction?: number;
  bestGloveCenter?: [number, number, number];
  bestTargetCenter?: [number, number, number];
  incomingAttackState?: CombatStateName;
}

export interface BoxingCombatAcceptanceSnapshot {
  phase: HudSnapshot["phase"];
  simTimeSec: number;
  updateTickCount: number;
  hitStopRemainingSec: number;
  fighterDistance: number;
  player: {
    stance: FighterAnimationProfile["stance"];
    position: [number, number, number];
    hp: number;
    stamina: number;
    guard: number;
    thrown: number;
    landed: number;
    inputReady: boolean;
    clipName: string;
    guardZones: UpperBodyZone[];
    headGuardHeld: boolean;
    skillGuardZone: UpperBodyZone | null;
    skillGuardActive: boolean;
    leftArmFatigue: number;
    rightArmFatigue: number;
    leftGlove: [number, number, number];
    rightGlove: [number, number, number];
  };
  cpu: {
    stance: FighterAnimationProfile["stance"];
    fightingStyle: FightingStyle;
    position: [number, number, number];
    hp: number;
    stamina: number;
    guard: number;
    thrown: number;
    landed: number;
    clipName: string;
    guardZones: UpperBodyZone[];
    aiDecisionSequence: number;
    aiDefendedIncomingStrike: boolean;
    aiGuardActive: boolean;
    lastFootworkIntent: CpuFootworkIntent | null;
  };
  pendingStrikes: Array<{
    attackerSide: "player" | "cpu";
    attackState: CombatStateName;
    strikeArm: StrikeArmRole;
    physicalArm: ReturnType<typeof resolvePhysicalArm>;
    targetZone: UpperBodyZone;
    impactInSec: number;
    isBody: boolean;
  }>;
  events: BoxingCombatDiagnosticEvent[];
}

interface FighterSim {
  side: "player" | "cpu";
  rig: LoadedFighterRig;
  profile: FighterAnimationProfile;
  attrs: FighterSubAttributes;
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  impactVelocity: THREE.Vector3;
  yaw: number;
  hp: number;
  stamina: number;
  guard: number;
  busyUntil: number;
  defenseCancelAt: number;
  comboCancelAt: number;
  moveCancelAt: number;
  invulnerableUntil: number;
  counterWindowUntil: number;
  fatigue: BoxerFatigueState;
  knockdownsTotal: number;
  knockdownsThisRound: number;
  currentClipName: string;
  currentAction: THREE.AnimationAction | null;
  prevAction: THREE.AnimationAction | null;
  lockedAnimUntil: number;
  roundThrown: number;
  roundLanded: number;
  roundKdsScored: number;
  aiNextThinkAt: number;
  aiStrafeDir: number;
  aiDecisionSequence?: number;
  aiDefendedStrike?: ActiveStrike | null;
  targetZone: UpperBodyZone;
  guardZones: UpperBodyZone[];
  aiGuardUntil: number;
  skillGuardZone: UpperBodyZone | null;
  skillGuardUntil: number;
  stepAccum: number;
  /** Last time this fighter absorbed a heavy hit. */
  lastHitAtSec: number;
  /** Last time this fighter landed a heavy hit on the opponent. */
  lastHeavyLandedAtSec: number;
  gloveColorHex: string;
}

function buildCpuAttributes(style: FightingStyle, rating: number): FighterSubAttributes {
  const base = { ...FIGHTING_STYLE_INFO[style].baseline };
  const shift = rating - 58;
  for (const k of Object.keys(base) as (keyof FighterSubAttributes)[]) {
    base[k] = Math.max(40, Math.min(98, Math.round(base[k] + shift * 0.75)));
  }
  return base;
}

export class BoxingMatchEngine {
  readonly player: FighterSim;
  readonly cpu: FighterSim;
  private readonly setup: BoxingBoutSetup;
  private readonly clips: BoxingClipLibrary;
  private readonly sound: BoxingSoundEngine;
  private readonly ringSurfaceY: number;
  private readonly onCameraShake: (strength: number) => void;
  private readonly onImpact: (position: THREE.Vector3, kind: BoxingImpactKind) => void;
  private readonly onCombatEvent?: (ev: CombatVisualEvent) => void;

  private simTime = 0;
  private hitStopRemaining = 0;
  private updateTickCount = 0;
  phase: HudSnapshot["phase"] = "intro";
  round = 1;
  clockSec: number;
  private phaseTimer = 2.4;
  countNumber = 0;
  whoIsDown: "player" | "cpu" | null = null;
  private bannerText = "RING WALK & TOUCH GLOVES";
  private lastCallout = "";
  private calloutUntilSec = 0;
  private activeStrikes: ActiveStrike[] = [];
  private roundHistory: MatchRoundStats[] = [];
  private timelineEvents: MatchTimelineEvent[] = [];
  private nextEventId = 1;
  private finishedResult: HudSnapshot["outcome"] | undefined;
  private excitement = 0.25;
  private knockdownGroundedPlayed = false;
  private nextCombatDiagnosticId = 1;
  private combatDiagnosticEvents: BoxingCombatDiagnosticEvent[] = [];
  private lastCpuFootworkIntent: CpuFootworkIntent | null = null;
  private lastCountdownSecond = 21;

  private setCallout(text: string, durationSec = 2.2): void {
    this.lastCallout = text;
    this.calloutUntilSec = text ? this.simTime + durationSec : 0;
  }

  private recordCombatDiagnostic(
    event: Omit<BoxingCombatDiagnosticEvent, "id" | "atSec">,
  ): void {
    this.combatDiagnosticEvents.push({
      id: this.nextCombatDiagnosticId++,
      atSec: Number(this.simTime.toFixed(3)),
      ...event,
    });
    if (this.combatDiagnosticEvents.length > 160) {
      this.combatDiagnosticEvents.splice(0, this.combatDiagnosticEvents.length - 160);
    }
  }

  private interruptPendingStrikes(
    reason: BoxingStrikeInterruptReason,
    actorSide?: "player" | "cpu",
    interruptedBySide?: "player" | "cpu",
  ): void {
    const remaining: ActiveStrike[] = [];
    for (const strike of this.activeStrikes) {
      if (!strike.resolved && (!actorSide || strike.attackerSide === actorSide)) {
        const attacker = strike.attackerSide === "player" ? this.player : this.cpu;
        this.recordCombatDiagnostic({
          type: "strike_interrupted",
          actorSide: strike.attackerSide,
          attackState: strike.attackState,
          strikeArm: strike.strikeArm,
          physicalArm: resolvePhysicalArm(attacker.profile.stance, strike.strikeArm),
          targetZone: strike.targetZone,
          interruptionReason: reason,
          interruptedBySide,
          fighterDistance: Number(attacker.pos.distanceTo(
            strike.attackerSide === "player" ? this.cpu.pos : this.player.pos,
          ).toFixed(3)),
        });
      } else {
        remaining.push(strike);
      }
    }
    this.activeStrikes = remaining;
  }

  getWinnerSide(): "player" | "cpu" | "draw" | null {
    if (!this.finishedResult) return null;
    if (this.finishedResult.outcome === "win") return "player";
    if (this.finishedResult.outcome === "loss") return "cpu";
    return "draw";
  }

  // Responsive input buffer (queues taps pressed within 180ms of recovery end)
  private bufferedAction: AttackActionKey | null = null;
  private bufferedTargetZone: UpperBodyZone | null = null;
  private bufferedUntilSec = 0;

  // Movement is always computer-controlled during normal play. The assist
  // switch remains internal for deterministic isolated acceptance checks only.
  guardHeld = false;
  playerMovementAssist = true;
  playerDefenseMode: CpuDefenseAction | null = null;
  private playerDefenseModeStartedAt = 0;
  private readonly playerDefenseDrainPerSecond: Readonly<Record<CpuDefenseAction, number>> = {
    slip_left: 10,
    slip_right: 10,
    bob_weave: 8.5,
    lean_back: 8,
  };
  playerDefenseAssist = false;
  private playerAutoGuardForStrike: ActiveStrike | null = null;
  private playerAutoGuardZone: UpperBodyZone | null = null;
  private playerAutoGuardUntil = 0;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  constructor(params: {
    setup: BoxingBoutSetup;
    playerRig: LoadedFighterRig;
    cpuRig: LoadedFighterRig;
    clips: BoxingClipLibrary;
    sound: BoxingSoundEngine;
    ringSurfaceY: number;
    onCameraShake: (strength: number) => void;
    onImpact: (position: THREE.Vector3, kind: BoxingImpactKind) => void;
    onCombatEvent?: (ev: CombatVisualEvent) => void;
  }) {
    this.setup = params.setup;
    this.clips = params.clips;
    this.sound = params.sound;
    this.ringSurfaceY = params.ringSurfaceY;
    this.onCameraShake = params.onCameraShake;
    this.onImpact = params.onImpact;
    this.onCombatEvent = params.onCombatEvent;
    this.clockSec = params.setup.roundDurationSec;

    const isEqualised = params.setup.competitionFormat === "equalised_championship";
    const playerAttrs = isEqualised ? { ...EQUALISED_ATTRIBUTES } : { ...params.setup.fighter.attributes };
    const cpuAttrs = isEqualised
      ? { ...EQUALISED_ATTRIBUTES }
      : buildCpuAttributes(params.setup.opponent.fightingStyle, params.setup.opponent.rating);

    this.player = {
      side: "player",
      rig: params.playerRig,
      profile: {
        fightingStyle: params.setup.fighter.fightingStyle,
        stance: params.setup.fighter.stance,
        equippedTechniques: params.setup.fighter.equippedTechniques,
        ringWalkAnimId: params.setup.fighter.equippedCosmetics.ringWalkAnimId,
        victoryAnimId: params.setup.fighter.equippedCosmetics.victoryAnimId,
      },
      attrs: playerAttrs,
      pos: new THREE.Vector3(-0.72, params.ringSurfaceY, 0.82),
      velocity: new THREE.Vector3(),
      impactVelocity: new THREE.Vector3(),
      yaw: 0,
      hp: 100,
      stamina: 100,
      guard: 100,
      busyUntil: 0,
      defenseCancelAt: 0,
      comboCancelAt: 0,
      moveCancelAt: 0,
      invulnerableUntil: 0,
      counterWindowUntil: 0,
      fatigue: createInitialFatigueState(),
      knockdownsTotal: 0,
      knockdownsThisRound: 0,
      currentClipName: "",
      currentAction: null,
      prevAction: null,
      lockedAnimUntil: 0,
      roundThrown: 0,
      roundLanded: 0,
      roundKdsScored: 0,
      aiNextThinkAt: 0,
      aiStrafeDir: 1,
      targetZone: "face_left",
      guardZones: [],
      aiGuardUntil: 0,
      skillGuardZone: null,
      skillGuardUntil: 0,
      stepAccum: 0,
      lastHitAtSec: Number.NEGATIVE_INFINITY,
      lastHeavyLandedAtSec: Number.NEGATIVE_INFINITY,
      gloveColorHex: params.setup.fighter.appearance.glovesColor,
    };

    this.cpu = {
      side: "cpu",
      rig: params.cpuRig,
      profile: {
        fightingStyle: params.setup.opponent.fightingStyle,
        stance: params.setup.opponent.stance,
        equippedTechniques: FIGHTING_STYLE_INFO[params.setup.opponent.fightingStyle].starterTechniqueIds,
      },
      attrs: cpuAttrs,
      pos: new THREE.Vector3(0.72, params.ringSurfaceY, -0.82),
      velocity: new THREE.Vector3(),
      impactVelocity: new THREE.Vector3(),
      yaw: Math.PI,
      hp: 100,
      stamina: 100,
      guard: 100,
      busyUntil: 0,
      defenseCancelAt: 0,
      comboCancelAt: 0,
      moveCancelAt: 0,
      invulnerableUntil: 0,
      counterWindowUntil: 0,
      fatigue: createInitialFatigueState(),
      knockdownsTotal: 0,
      knockdownsThisRound: 0,
      currentClipName: "",
      currentAction: null,
      prevAction: null,
      lockedAnimUntil: 0,
      roundThrown: 0,
      roundLanded: 0,
      roundKdsScored: 0,
      aiNextThinkAt: 0.6,
      aiStrafeDir: -1,
      aiDecisionSequence: 0,
      aiDefendedStrike: null,
      targetZone: "face_right",
      guardZones: [],
      aiGuardUntil: 0,
      skillGuardZone: null,
      skillGuardUntil: 0,
      stepAccum: 0,
      lastHitAtSec: Number.NEGATIVE_INFINITY,
      lastHeavyLandedAtSec: Number.NEGATIVE_INFINITY,
      gloveColorHex: params.setup.opponent.glovesColor,
    };

    this.player.rig.setRobeVisible(true);
    this.cpu.rig.setRobeVisible(true);
    this.playCue(this.player, resolveFighterClip(this.player.profile, "idle"), false);
    this.playCue(this.cpu, resolveFighterClip(this.cpu.profile, "idle"), false);
    this.clips.ensureShowcaseLoaded().catch(() => {});
    this.syncTransforms();
  }

  private playCue(
    sim: FighterSim,
    cue: ResolvedAnimationCue,
    forceRestart = true,
    timeScaleOverride?: number,
    snapInstant = false,
  ): THREE.AnimationClip | null {
    const clip = this.clips.getClip(
      cue.descriptor.clipName,
      cue.mirrorForSouthpaw,
      cue.descriptor.mixamoClipName,
      expectedPhysicalHandForMove(cue.descriptor.move),
    );
    if (!clip) return null;
    if (!forceRestart && sim.currentClipName === clip.name && sim.currentAction?.isRunning()) {
      return clip;
    }

    const nextAction = sim.rig.mixer.clipAction(clip);
    // Stop any stale fading action older than the immediate previous transition so rapid combos stay crisp
    if (sim.prevAction && sim.prevAction !== sim.currentAction && sim.prevAction !== nextAction) {
      sim.prevAction.stop();
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setLoop(
      cue.descriptor.loop ? THREE.LoopRepeat : THREE.LoopOnce,
      cue.descriptor.loop ? Infinity : 1,
    );
    nextAction.clampWhenFinished = !cue.descriptor.loop;
    nextAction.timeScale =
      timeScaleOverride ??
      cue.descriptor.timeScale * (cue.descriptor.loop ? 1 : cue.handSpeedScalar);
    nextAction.setEffectiveWeight(1);

    const fadeSec = snapInstant
      ? Math.min(0.03, cue.descriptor.fadeSeconds)
      : cue.descriptor.fadeSeconds;
    if (sim.currentAction && sim.currentAction !== nextAction) {
      sim.prevAction = sim.currentAction;
      sim.currentAction.crossFadeTo(nextAction, fadeSec, false);
    } else {
      sim.prevAction = null;
    }
    nextAction.play();
    sim.currentAction = nextAction;
    sim.currentClipName = clip.name;
    return clip;
  }

  private syncTransforms(): void {
    const dx = this.cpu.pos.x - this.player.pos.x;
    const dz = this.cpu.pos.z - this.player.pos.z;
    const koFinished =
      this.phase === "finished" &&
      (this.finishedResult?.method === "KO" || this.finishedResult?.method === "TKO");
    const playerDown =
      (this.phase === "knockdown" && this.whoIsDown === "player") ||
      (koFinished && this.finishedResult?.outcome === "loss");
    const cpuDown =
      (this.phase === "knockdown" && this.whoIsDown === "cpu") ||
      (koFinished && this.finishedResult?.outcome === "win");

    if (!playerDown) this.player.yaw = Math.atan2(dx, dz);
    if (!cpuDown) this.cpu.yaw = Math.atan2(-dx, -dz);

    this.player.rig.root.position.copy(this.player.pos);
    this.player.rig.root.rotation.y = this.player.yaw;

    this.cpu.rig.root.position.copy(this.cpu.pos);
    this.cpu.rig.root.rotation.y = this.cpu.yaw;
  }

  skipIntro(): void {
    if (this.phase !== "intro") return;
    this.startRoundOne();
  }

  private startRoundOne(): void {
    this.player.rig.setRobeVisible(false);
    this.cpu.rig.setRobeVisible(false);
    this.beginRoundWalkIn(1);
  }

  /** Both corners walk in from opposite sides before every round bell. */
  private beginRoundWalkIn(roundNumber: number): void {
    this.phase = "round_intro";
    this.phaseTimer = 1.65;
    this.lastCountdownSecond = 21;
    this.bannerText = `ROUND ${roundNumber} — FIGHTERS TO CENTRE`;
    this.guardHeld = false;
    this.playerDefenseMode = null;
    this.bufferedAction = null;
    this.bufferedTargetZone = null;
    this.activeStrikes = [];

    this.player.pos.set(-1.62, this.ringSurfaceY, 1.52);
    this.cpu.pos.set(1.62, this.ringSurfaceY, -1.52);
    for (const sim of [this.player, this.cpu]) {
      sim.velocity.set(0, 0, 0);
      sim.impactVelocity.set(0, 0, 0);
      sim.guardZones = [];
      sim.aiGuardUntil = 0;
      sim.busyUntil = 0;
      sim.lockedAnimUntil = 0;
      this.playCue(sim, resolveFighterClip(sim.profile, "moving_forward", sim.attrs.handSpeed), true);
    }
    this.syncTransforms();
  }

  private updateRoundWalkIn(dt: number): void {
    const targets = [
      { fighter: this.player, target: new THREE.Vector3(-0.72, this.ringSurfaceY, 0.82) },
      { fighter: this.cpu, target: new THREE.Vector3(0.72, this.ringSurfaceY, -0.82) },
    ];
    let bothArrived = true;
    for (const { fighter, target } of targets) {
      const delta = new THREE.Vector3().subVectors(target, fighter.pos).setY(0);
      const distance = delta.length();
      if (distance > 0.045) {
        bothArrived = false;
        delta.normalize();
        const speed = Math.min(1.18, distance / Math.max(dt, 0.001));
        const desired = delta.multiplyScalar(speed);
        fighter.velocity.lerp(desired, 1 - Math.exp(-9 * dt));
        fighter.velocity.y = 0;
        fighter.pos.addScaledVector(fighter.velocity, dt);
        if (fighter.stepAccum + fighter.velocity.length() * dt >= 0.62) {
          fighter.stepAccum = 0;
          this.sound.playFootstep();
        } else {
          fighter.stepAccum += fighter.velocity.length() * dt;
        }
      } else {
        fighter.pos.copy(target);
        fighter.velocity.set(0, 0, 0);
      }
    }

    this.phaseTimer -= dt;
    if (bothArrived || this.phaseTimer <= 0) {
      for (const { fighter, target } of targets) {
        fighter.pos.copy(target);
        fighter.velocity.set(0, 0, 0);
        this.playCue(fighter, resolveFighterClip(fighter.profile, "idle", fighter.attrs.handSpeed), true);
      }
      this.phase = "fighting";
      this.bannerText = `ROUND ${this.round} — BOX!`;
      this.setCallout("FIGHT!", 1.35);
      this.sound.playBell(1);
      this.sound.playCrowdReaction("cheer");
      this.onCombatEvent?.({ type: "round_start" });
    }
  }

  setPlayerTargetZone(zone: UpperBodyZone): void {
    this.player.targetZone = zone;
  }

  setPlayerGuardZone(zone: UpperBodyZone, guarding: boolean): void {
    const zones = new Set(this.player.guardZones);
    if (guarding) zones.add(zone);
    else zones.delete(zone);
    this.player.guardZones = [...zones];
  }

  /** Internal test hook; no movement toggle is exposed to players. */
  setMovementAssist(enabled: boolean): void {
    this.playerMovementAssist = enabled;
  }

  setPlayerDefenseMode(mode: CpuDefenseAction | null): void {
    this.playerDefenseMode = mode;
    if (mode) {
      this.playerDefenseModeStartedAt = this.simTime;
      this.lastCallout =
        mode === "bob_weave" ? "BOB & WEAVE" :
        mode === "lean_back" ? "LEAN BACK" :
        mode === "slip_left" ? "SLIP LEFT" : "SLIP RIGHT";
    }
  }

  setDefenseAssist(enabled: boolean): void {
    this.playerDefenseAssist = enabled;
    if (!enabled) {
      // Turning off smart defence must release any previously scheduled auto-guard;
      // otherwise the last assisted reaction can remain active after the setting
      // is disabled and make subsequent attacks appear manually blocked.
      this.playerAutoGuardForStrike = null;
      this.playerAutoGuardZone = null;
      this.playerAutoGuardUntil = 0;
    }
  }

  setPlayerBodyGuard(held: boolean): void {
    this.setPlayerGuardZone("ribs_left", held);
    this.setPlayerGuardZone("solar_plexus", held);
    this.setPlayerGuardZone("ribs_right", held);
  }

  private isDefenseAction(action: AttackActionKey): boolean {
    return (
      action === "slip_left" ||
      action === "slip_right" ||
      action === "bob_weave" ||
      action === "lean_back"
    );
  }

  private getActionReach(action: AttackActionKey): number {
    if (action === "jab") return 1.6;
    if (action === "cross" || action === "power_punch") return 1.66;
    if (action === "hook_left" || action === "hook_right" ||
        action === "body_hook_left" || action === "body_hook_right") return 1.5;
    if (action === "uppercut_left" || action === "uppercut_right") return 1.44;
    return 1.66;
  }

  private isOffensiveAction(action: AttackActionKey): boolean {
    if (action.startsWith("technique_")) {
      const slot = Number(action.split("_")[1] ?? 0);
      const techniqueId = this.player.profile.equippedTechniques[slot];
      const category = techniqueId ? TECHNIQUE_CATALOG[techniqueId]?.category : undefined;
      return category === "punch" || category === "combo";
    }
    return !this.isDefenseAction(action);
  }

  triggerPlayerAction(action: AttackActionKey, targetZone?: UpperBodyZone): void {
    if (this.phase === "intro") {
      this.startRoundOne();
    }
    if (this.phase !== "fighting") return;
    if (targetZone) this.player.targetZone = targetZone;

    const gate = this.isDefenseAction(action)
      ? this.player.defenseCancelAt
      : this.player.comboCancelAt;
    const distance = this.player.pos.distanceTo(this.cpu.pos);
    const outsideRange = this.isOffensiveAction(action) &&
      distance > this.getActionReach(action) + 0.16;

    if (this.simTime < gate || outsideRange) {
      // A punch requested at long range is buffered while the AI closes the
      // gap. It is never fired into empty space simply because the user tapped.
      this.bufferedAction = action;
      // Store the aim selected at input time; releasing BODY/FACE while an
      // auto-step closes range must not silently retarget the queued punch.
      this.bufferedTargetZone = targetZone ?? this.player.targetZone;
      this.bufferedUntilSec = this.simTime + (outsideRange ? 2.6 : 0.32);
      if (outsideRange) this.lastCallout = "CLOSING DISTANCE — STAY ON TARGET";
      return;
    }

    this.bufferedAction = null;
    this.bufferedTargetZone = null;
    this.executeCombatCommand(this.player, this.cpu, action, targetZone);
  }

  clearInputState(): void {
    this.guardHeld = false;
    this.playerDefenseMode = null;
    // Clear every manual and assisted guard when focus/visibility is lost.
    // Otherwise a held body-guard zone can remain active after all keys are up.
    this.player.guardZones = [];
    this.playerAutoGuardForStrike = null;
    this.playerAutoGuardZone = null;
    this.playerAutoGuardUntil = 0;
    this.player.skillGuardZone = null;
    this.player.skillGuardUntil = 0;
    this.bufferedAction = null;
    this.bufferedTargetZone = null;
  }

  private executeCombatCommand(
    actor: FighterSim,
    target: FighterSim,
    action: AttackActionKey,
    requestedZone: UpperBodyZone = actor.targetZone,
  ): void {
    let strikeTargetZone = requestedZone;
    actor.targetZone = strikeTargetZone;
    // Defensive slips / weaves / pull-counter lean (cancelable into follow-up counter punch!)
    if (
      action === "slip_left" ||
      action === "slip_right" ||
      action === "bob_weave" ||
      action === "lean_back"
    ) {
      if (actor.stamina < 6) return;
      actor.stamina = Math.max(0, actor.stamina - 6.5);
      // Drop any pending un-resolved attack from this actor if they cancel into defense.
      this.interruptPendingStrikes("defense_cancel", actor.side);
      const state: CombatStateName =
        action === "slip_left"
          ? "slipping_left"
          : action === "slip_right"
            ? "slipping_right"
            : action === "lean_back"
              ? "leaning_back"
              : "bobbing";
      const cue = resolveFighterClip(actor.profile, state, actor.attrs.handSpeed);
      const clip = this.playCue(actor, cue, true, undefined, true);
      const totalDur = Math.max(0.28, (clip?.duration ?? 0.53) / (cue.descriptor.timeScale * cue.handSpeedScalar));
      actor.busyUntil = this.simTime + totalDur * 0.92;
      actor.comboCancelAt = this.simTime + totalDur * 0.55; // Snappy slip-counter punch!
      actor.defenseCancelAt = this.simTime + totalDur * 0.85;
      actor.moveCancelAt = this.simTime + totalDur * 0.68;
      actor.invulnerableUntil = this.simTime + Math.max(0.36, totalDur * 0.95);
      actor.lockedAnimUntil = this.simTime + totalDur * 0.82;
      this.sound.playWhoosh(false);
      this.recordCombatDiagnostic({
        type: "defense_started",
        actorSide: actor.side,
        action,
        clipName: actor.currentClipName,
      });
      return;
    }

    // Specialized Equipped Technique Mapping
    let attackState: CombatStateName = "attack_jab";
    let baseCost = 7;
    let baseDamage = 6.5;
    let staminaDamage = 4;
    let reach = 1.54;
    let isBody = isBodyTargetZone(strikeTargetZone);
    let preferredMixamoClipName: string | undefined;

    if (action.startsWith("technique_")) {
      const slotIdx = Number(action.split("_")[1] ?? 0);
      const techId = actor.profile.equippedTechniques[slotIdx];
      const tech = techId ? TECHNIQUE_CATALOG[techId] : undefined;
      if (!tech) return;
      baseCost = tech.staminaCost;
      preferredMixamoClipName = tech.mixamoClipName;

      if (tech.category === "defense") {
        if (actor.stamina < baseCost) return;
        actor.stamina -= baseCost;
        const defState = (
          tech.clipKey.startsWith("blocking_")
            ? tech.clipKey
            : tech.clipKey === "shoulder_roll"
              ? "shoulder_rolling"
              : tech.clipKey === "rope_a_dope"
                ? "rope_a_doping"
                : tech.clipKey === "bob_weave"
                  ? "bobbing"
                  : "slipping_left"
        ) as CombatStateName;
        const cue = resolveFighterClip(actor.profile, defState, actor.attrs.handSpeed);
        if (preferredMixamoClipName) cue.descriptor = { ...cue.descriptor, mixamoClipName: preferredMixamoClipName };
        const zone = resolveDirectionalGuardZone(tech.clipKey, requestedZone);
        const clip = this.playCue(actor, cue, true, undefined, true);
        const totalDur = Math.max(0.32, (clip?.duration ?? 0.6) / (cue.descriptor.timeScale * cue.handSpeedScalar));
        actor.busyUntil = this.simTime + totalDur * 0.9;
        actor.comboCancelAt = this.simTime + totalDur * 0.52;
        actor.defenseCancelAt = this.simTime + totalDur * 0.82;
        actor.moveCancelAt = this.simTime + totalDur * 0.65;
        actor.invulnerableUntil = this.simTime + Math.max(0.4, totalDur * 0.95);
        actor.counterWindowUntil = this.simTime + 1.3;
        actor.lockedAnimUntil = this.simTime + totalDur * 0.8;
        actor.skillGuardZone = zone;
        actor.skillGuardUntil = this.simTime + Math.max(0.48, totalDur * 0.9);
        this.sound.playWhoosh(false);
        return;
      }

      if (tech.category === "footwork") {
        if (actor.stamina < baseCost) return;
        actor.stamina -= baseCost;
        const moveState: CombatStateName =
          tech.clipKey === "pivot_left" ? "pivoting_left" :
          tech.clipKey === "pivot_right" ? "pivoting_right" :
          tech.clipKey === "strafing_left" ? "strafing_left" : "strafing_right";
        const cue = resolveFighterClip(actor.profile, moveState, actor.attrs.handSpeed);
        if (preferredMixamoClipName) cue.descriptor = { ...cue.descriptor, mixamoClipName: preferredMixamoClipName };
        actor.busyUntil = this.simTime + 0.38;
        actor.lockedAnimUntil = this.simTime + 0.38;
        const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), actor.yaw);
        actor.pos.addScaledVector(side, moveState.includes("left") ? -0.2 : 0.2);
        this.clampToRing(actor.pos);
        this.playCue(actor, cue, true);
        return;
      }

      const mixamoId = preferredMixamoClipName?.split("/").pop() ?? "";
      const premiumComboStates: Record<string, CombatStateName> = {
        "4_punch_combo": "attack_combo",
        "8_combo_punch": "attack_combo",
        "body_jab_cross_long": "attack_combo_body_long",
        "body_jab_cross_medium": "attack_combo_body_medium",
        "body_jab_cross_short": "attack_combo_body_short",
        "jab_cross_long": "attack_combo_head_long",
        "medium_jab_cross_to_the_head": "attack_combo_head_medium",
        "short_jab_cross": "attack_combo_head_short",
        "long_body_lead_jab": "attack_body_jab_long",
      };
      attackState = premiumComboStates[mixamoId] ??
        (tech.clipKey === "attack_combo" || tech.clipKey === "punch_combo"
          ? "attack_combo"
          : tech.clipKey === "attack_body_left" || tech.clipKey === "body_hook_left"
            ? "attack_body_left"
            : tech.clipKey === "attack_body_right" || tech.clipKey === "body_hook_right"
              ? "attack_body_right"
              : tech.clipKey === "attack_overhand" || tech.clipKey === "overhand"
                ? "attack_overhand"
                : tech.clipKey === "attack_uppercut_right" || tech.clipKey === "uppercut_right"
                  ? "attack_uppercut_right"
                  : tech.clipKey === "attack_uppercut_left" || tech.clipKey === "uppercut_left"
                    ? "attack_uppercut_left"
                    : tech.clipKey === "attack_hook_right" || tech.clipKey === "hook_right"
                      ? "attack_hook_right"
                      : tech.clipKey.includes("hook_right")
                        ? "attack_hook_right"
                          : tech.clipKey.includes("hook")
                          ? "attack_hook_left"
                          : tech.clipKey.includes("cross")
                            ? "attack_cross"
                            : "attack_jab");
      baseDamage = 9.5 * tech.damageMultiplier;
      staminaDamage = tech.category === "combo" ? 9 : 6;
      reach = 1.66;
      isBody = isBody || attackState === "attack_body_left" || attackState === "attack_body_right" ||
        attackState === "attack_combo_body_long" || attackState === "attack_combo_body_medium" ||
        attackState === "attack_combo_body_short" || attackState === "attack_body_jab_long";
    } else if (action === "power_punch") {
      attackState = isBody ? "attack_body_right" : "attack_cross";
      baseCost = 17;
      baseDamage = 15.4;
      staminaDamage = 10.5;
      reach = 1.66;
    } else if (action === "jab") {
      attackState = "attack_jab";
      baseCost = 6;
      baseDamage = 5.5;
      staminaDamage = 3.5;
      reach = 1.6;
    } else if (action === "cross") {
      attackState = "attack_cross";
      baseCost = 10;
      baseDamage = 9.5;
      staminaDamage = 6;
      reach = 1.66;
    } else if (action === "hook_left") {
      attackState = "attack_hook_left";
      baseCost = 12;
      baseDamage = 11.2;
      staminaDamage = 7;
      reach = 1.5;
    } else if (action === "hook_right") {
      attackState = "attack_hook_right";
      baseCost = 12;
      baseDamage = 11.8;
      staminaDamage = 7.5;
      reach = 1.5;
    } else if (action === "uppercut_left") {
      attackState = "attack_uppercut_left";
      baseCost = 13;
      baseDamage = 12.2;
      staminaDamage = 7.8;
      reach = 1.44;
    } else if (action === "uppercut_right") {
      attackState = "attack_uppercut_right";
      baseCost = 13;
      baseDamage = 12.6;
      staminaDamage = 8;
      reach = 1.44;
    } else if (action === "body_hook_left") {
      attackState = "attack_body_left";
      baseCost = 11;
      baseDamage = 8.4;
      staminaDamage = 14.5;
      reach = 1.5;
      isBody = true;
    } else if (action === "body_hook_right") {
      attackState = "attack_body_right";
      baseCost = 11;
      baseDamage = 8.8;
      staminaDamage = 15.0;
      reach = 1.5;
      isBody = true;
    }

    if (action.startsWith("technique_")) {
      const slotIdx = Number(action.split("_")[1] ?? 0);
      const selectedTechnique = TECHNIQUE_CATALOG[actor.profile.equippedTechniques[slotIdx] ?? ""];
      const skillTargetsBody = selectedTechnique
        ? /body|rib|liver|stomach/i.test(
            `${selectedTechnique.id} ${selectedTechnique.clipKey} ${selectedTechnique.mixamoClipName ?? ""}`,
          )
        : false;
      const requestedBodyTarget = isBodyTargetZone(strikeTargetZone);

      // The left-side FACE/BODY target is authoritative even when a purchased
      // technique normally aims at the opposite level. Keep its cost/damage
      // identity, but use the closest compatible body/head animation instead.
      if (selectedTechnique && requestedBodyTarget !== skillTargetsBody) {
        const skillSignature = `${selectedTechnique.id} ${selectedTechnique.clipKey} ${selectedTechnique.mixamoClipName ?? ""}`.toLowerCase();
        const prefersRearHand = /right|cross|rear|uppercut_right/.test(skillSignature);
        if (selectedTechnique.category === "combo") {
          attackState = requestedBodyTarget ? "attack_combo_body_medium" : "attack_combo_head_medium";
        } else if (requestedBodyTarget) {
          attackState = prefersRearHand ? "attack_body_right" : "attack_body_left";
        } else {
          attackState = prefersRearHand ? "attack_hook_right" : "attack_hook_left";
        }
        // Let the selected compatible catalogue animation supply its own clip.
        preferredMixamoClipName = undefined;
      }
      isBody = requestedBodyTarget;
    } else if (isBody) {
      // BODY uses an authored body-level clip for each selected hand.
      if (
        action === "jab" ||
        action === "cross" ||
        action === "hook_left" ||
        action === "hook_right" ||
        action === "uppercut_left" ||
        action === "uppercut_right"
      ) {
        attackState = resolveBodyTargetPunchState(action, attackState);
      }
    }

    // The rear uppercut's Mixamo take is body-authored. FACE uses the
    // native chin-authored clip while retaining the same right/rear glove.
    if (action === "uppercut_right" && !isBodyTargetZone(strikeTargetZone)) {
      attackState = resolveFaceTargetPunchState(action, attackState);
    }

    const stateTargetsBody =
      attackState === "attack_body_left" ||
      attackState === "attack_body_right" ||
      attackState === "attack_combo_body_long" ||
      attackState === "attack_combo_body_medium" ||
      attackState === "attack_combo_body_short" ||
      attackState === "attack_body_jab_long";
    if (stateTargetsBody && !isBodyTargetZone(strikeTargetZone)) {
      strikeTargetZone = "solar_plexus";
    }
    isBody = stateTargetsBody || isBody;
    actor.targetZone = strikeTargetZone;

    const fatigueFactor = actor.stamina < 18 ? 0.68 : 1.0;
    if (actor.stamina < baseCost * 0.6) {
      if (actor.side === "player") this.setCallout("Low Stamina — Catch your breath!", 1.6);
      return;
    }

    const strikeArm: StrikeArmRole = resolveStrikeArmRole(attackState);
    const armPerf = computeArmPerformance({
      fatigue: actor.fatigue,
      stance: actor.profile.stance,
      strikeArm,
      staminaRatio: actor.stamina / 100,
    });
    const { bodyTaxMultiplier } = applyPunchFatigue({
      fatigue: actor.fatigue,
      stance: actor.profile.stance,
      strikeArm,
      baseArmCost: isBody ? 10 : baseDamage >= 12 ? 12 : 6.5,
      baseLegCost: isBody ? 2.5 : 1.5,
      armEnduranceAttr: (actor.attrs.combinationFlow + actor.attrs.rotationTorque) * 0.5,
      legEnduranceAttr: (actor.attrs.footwork + actor.attrs.staminaCapacity) * 0.5,
      isExplosive: baseDamage >= 12,
    });

    actor.stamina = Math.max(0, actor.stamina - baseCost * bodyTaxMultiplier);
    actor.roundThrown += 1;

    const effectiveHandSpeed = actor.attrs.handSpeed * armPerf.speedMultiplier;
    const isCounterBoosted = this.simTime <= actor.counterWindowUntil;
    if (isCounterBoosted) actor.counterWindowUntil = 0;

    const powerFactor =
      (0.72 + (actor.attrs.power / 100) * 0.56) * fatigueFactor * armPerf.powerMultiplier;
    const isSparringCpu =
      actor.side === "cpu" && this.setup.mode === "sparring_drill";
    const finalDamage =
      baseDamage *
      powerFactor *
      (isCounterBoosted ? 1.32 : 1.0) *
      (isSparringCpu ? 0.56 : 1.0);

    const attackerCue = resolveFighterClip(actor.profile, attackState, effectiveHandSpeed);
    if (preferredMixamoClipName) {
      attackerCue.descriptor = { ...attackerCue.descriptor, mixamoClipName: preferredMixamoClipName };
    }
    const attackerClip = this.clips.getClip(
      attackerCue.descriptor.clipName,
      attackerCue.mirrorForSouthpaw,
      attackerCue.descriptor.mixamoClipName,
      expectedPhysicalHandForMove(attackerCue.descriptor.move),
    );
    const usingMixamoClip =
      !!attackerCue.descriptor.mixamoClipName &&
      (attackerClip?.name === attackerCue.descriptor.mixamoClipName ||
        attackerClip?.name === `${attackerCue.descriptor.mixamoClipName}__southpaw`);
    const clipDurationSec = attackerClip?.duration ?? 0.78;
    const pairing = resolveSynchronizedExchange({
      attackerProfile: actor.profile,
      receiverProfile: target.profile,
      attackState,
      outcome: "clean_hit",
      attackerHandSpeed: effectiveHandSpeed,
      attackerClipDurationSec: clipDurationSec,
      attackerClipIsMixamo: usingMixamoClip,
      attackerPreferredClipName: preferredMixamoClipName,
    });

    // Unify engine impact timing directly with the ACTUAL GLB clip duration & playback speed!
    const effectiveTimeScale =
      pairing.attackerCue.descriptor.timeScale * pairing.attackerCue.handSpeedScalar;
    const playedClip = this.playCue(actor, pairing.attackerCue, true, effectiveTimeScale, true);
    const actualClipDur = Math.max(
      0.28,
      (playedClip?.duration ?? clipDurationSec) / Math.max(0.1, effectiveTimeScale),
    );
    const impactFraction =
      (usingMixamoClip ? pairing.attackerCue.descriptor.mixamoImpactFraction : undefined) ??
      pairing.attackerCue.descriptor.impactFraction ??
      0.44;
    const impactDelaySec = Math.max(0.08, actualClipDur * impactFraction);

    // Responsive cancel windows: players can slip/guard right after peak extension and chain combos cleanly!
    actor.busyUntil = this.simTime + actualClipDur * 0.92;
    actor.defenseCancelAt = this.simTime + impactDelaySec + 0.035;
    actor.comboCancelAt = this.simTime + actualClipDur * 0.66;
    actor.moveCancelAt = this.simTime + actualClipDur * 0.72;
    actor.lockedAnimUntil = this.simTime + actualClipDur * 0.84;
    this.sound.playWhoosh(baseDamage >= 11);

    // Add a short lunge impulse; footwork remains available during recovery.
    const dirToTarget = this.tmpVecA.subVectors(target.pos, actor.pos).setY(0);
    const distanceToTarget = dirToTarget.length();
    if (distanceToTarget > 1e-4) {
      dirToTarget.normalize();
      // An offensive input from outside range automatically becomes a short
      // closing step plus the punch. The range queue below prevents early
      // swings at air; this lunge handles the final fraction of distance.
      const closingImpulse = THREE.MathUtils.clamp(
        0.42 + Math.max(0, distanceToTarget - reach * 0.72) * 0.62,
        0.42,
        1.12,
      );
      actor.velocity.addScaledVector(dirToTarget, closingImpulse);
    }

    // Maintain at most one pending strike per attacker while NEVER overwriting the opponent's swing.
    this.interruptPendingStrikes("replaced_by_new_strike", actor.side);
    this.activeStrikes.push({
      attackerSide: actor.side,
      attackState,
      strikeArm,
      accuracyPenalty: armPerf.accuracyPenalty,
      impactAtSec: this.simTime + impactDelaySec,
      resolved: false,
      damageBase: finalDamage,
      staminaDamage,
      reach,
      isBody,
      targetZone: strikeTargetZone,
      isCounterBoosted,
      startedAtSec: this.simTime,
      bestContactDistance: Number.POSITIVE_INFINITY,
      bestContactAtSec: this.simTime,
      bestGloveCenter: null,
      bestTargetCenter: null,
    });
    this.recordCombatDiagnostic({
      type: "strike_started",
      actorSide: actor.side,
      action,
      attackState,
      strikeArm,
      physicalArm: resolvePhysicalArm(actor.profile.stance, strikeArm),
      targetZone: strikeTargetZone,
      clipName: actor.currentClipName,
      fighterDistance: Number(actor.pos.distanceTo(target.pos).toFixed(3)),
    });
  }

  private clampToRing(p: THREE.Vector3): void {
    p.x = THREE.MathUtils.clamp(p.x, -2.55, 2.55);
    p.z = THREE.MathUtils.clamp(p.z, -2.55, 2.55);
    p.y = this.ringSurfaceY;
  }

  private getStrikeGloveCenters(attacker: FighterSim, strikeArm: StrikeArmRole): THREE.Vector3[] {
    const physicalArm = resolvePhysicalArm(attacker.profile.stance, strikeArm);
    const readGlove = (glove: THREE.Object3D | null, hand: THREE.Bone | null) => {
      const point = new THREE.Vector3();
      if (glove) {
        glove.updateWorldMatrix(true, true);
        const bounds = new THREE.Box3().setFromObject(glove);
        if (!bounds.isEmpty()) return bounds.getCenter(point);
        glove.getWorldPosition(point);
        return point;
      }
      if (hand) {
        hand.getWorldPosition(point);
        return point;
      }
      return null;
    };

    if (physicalArm === "left") {
      const point = readGlove(attacker.rig.leftGlove, attacker.rig.leftHandBone);
      return point ? [point] : [];
    }
    if (physicalArm === "right") {
      const point = readGlove(attacker.rig.rightGlove, attacker.rig.rightHandBone);
      return point ? [point] : [];
    }
    if (physicalArm === "both") {
      return [
        readGlove(attacker.rig.leftGlove, attacker.rig.leftHandBone),
        readGlove(attacker.rig.rightGlove, attacker.rig.rightHandBone),
      ].filter((point): point is THREE.Vector3 => point !== null);
    }
    return [];
  }

  private getTargetCollider(defender: FighterSim, zone: UpperBodyZone): { center: THREE.Vector3; radius: number } {
    const isFace = zone.startsWith("face");
    const center = new THREE.Vector3();
    defender.rig.root.updateWorldMatrix(true, true);

    if (isFace && defender.rig.headBone) {
      defender.rig.headBone.getWorldPosition(center);
    } else if (!isFace && defender.rig.torsoBone) {
      defender.rig.torsoBone.getWorldPosition(center);
    } else if (defender.rig.hipsBone) {
      defender.rig.hipsBone.getWorldPosition(center);
      center.y += isFace ? 0.78 : 0.62;
    } else {
      center.copy(defender.pos);
      center.y += isFace ? 1.62 : 1.18;
    }

    const side = zone.endsWith("_left") ? -1 : zone.endsWith("_right") ? 1 : 0;
    const localOffset = isFace
      ? new THREE.Vector3(side * 0.075, 0.025, 0)
      : new THREE.Vector3(side * 0.16, -0.025, 0);
    localOffset.applyQuaternion(defender.rig.root.quaternion);
    center.add(localOffset);
    return { center, radius: isFace ? 0.205 : 0.265 };
  }

  private applyImpactImpulse(attacker: FighterSim, defender: FighterSim, strength: number): void {
    const direction = new THREE.Vector3().subVectors(defender.pos, attacker.pos).setY(0);
    if (direction.lengthSq() < 1e-4) return;
    direction.normalize();
    defender.impactVelocity.addScaledVector(direction, strength);
    const maxSpeed = 2.8;
    if (defender.impactVelocity.length() > maxSpeed) defender.impactVelocity.setLength(maxSpeed);
  }

  private resolveStrike(s: ActiveStrike): void {
    if (s.resolved) return;
    s.resolved = true;

    const attacker = s.attackerSide === "player" ? this.player : this.cpu;
    const defender = s.attackerSide === "player" ? this.cpu : this.player;
    const dist = attacker.pos.distanceTo(defender.pos);

    // Broad range guard, followed by actual animated glove-to-anatomy contact.
    if (dist > s.reach + 0.34) {
      defender.counterWindowUntil = this.simTime + 0.95;
      this.recordCombatDiagnostic({
        type: "strike_resolved",
        actorSide: attacker.side,
        attackState: s.attackState,
        strikeArm: s.strikeArm,
        physicalArm: resolvePhysicalArm(attacker.profile.stance, s.strikeArm),
        targetZone: s.targetZone,
        result: "out_of_range",
        fighterDistance: Number(dist.toFixed(3)),
      });
      return;
    }

    if (this.simTime <= defender.invulnerableUntil) {
      defender.counterWindowUntil = this.simTime + 1.3;
      this.setCallout(
        defender.side === "player" ? "CLEAN SLIP! COUNTER WINDOW OPEN" : "Opponent Slipped!",
        1.8,
      );
      this.timelineEvents.push({
        id: this.nextEventId++,
        roundNumber: this.round,
        timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
        eventType: "clean_slip",
        actorCorner: defender.side === "player" ? "red" : "blue",
        summary: defender.side === "player" ? "Clean slip counter window" : "Opponent slipped shot",
      });
      this.sound.playWhoosh(false);
      this.sound.playCrowdReaction("ooh");
      this.onCombatEvent?.({ type: "slip", side: defender.side });
      this.recordCombatDiagnostic({
        type: "strike_resolved",
        actorSide: attacker.side,
        attackState: s.attackState,
        strikeArm: s.strikeArm,
        physicalArm: resolvePhysicalArm(attacker.profile.stance, s.strikeArm),
        targetZone: s.targetZone,
        result: "evaded",
        fighterDistance: Number(dist.toFixed(3)),
      });
      return;
    }

    attacker.rig.root.updateWorldMatrix(true, true);
    defender.rig.root.updateWorldMatrix(true, true);
    const targetCollider = this.getTargetCollider(defender, s.targetZone);
    const gloveCenters = this.getStrikeGloveCenters(attacker, s.strikeArm);
    const gloveRadius = 0.145 * (1 - s.accuracyPenalty);
    let contact = resolveGloveContact(
      gloveCenters,
      targetCollider.center,
      targetCollider.radius,
      gloveRadius,
    );

    // The rendered punch can cross the anatomy collider between simulation
    // ticks. Use the closest post-wind-up sample already captured from the
    // actual animated glove, but only when that historical sample itself
    // satisfies the same physical sphere-overlap test. This is temporal
    // collision sampling, not a wider hitbox or a fighter-root-distance hit.
    contact = resolveContactWithBestSample(
      contact,
      s.bestGloveCenter
        ? { x: s.bestGloveCenter[0], y: s.bestGloveCenter[1], z: s.bestGloveCenter[2] }
        : null,
      s.bestTargetCenter
        ? { x: s.bestTargetCenter[0], y: s.bestTargetCenter[1], z: s.bestTargetCenter[2] }
        : null,
      targetCollider.radius,
      gloveRadius,
    );
    if (!contact.hit) {
      defender.counterWindowUntil = this.simTime + 0.95;
      if (attacker.side === "player") this.setCallout("PUNCH MISSED", 1.2);
      this.recordCombatDiagnostic({
        type: "strike_resolved",
        actorSide: attacker.side,
        attackState: s.attackState,
        strikeArm: s.strikeArm,
        physicalArm: resolvePhysicalArm(attacker.profile.stance, s.strikeArm),
        targetZone: s.targetZone,
        result: "miss",
        fighterDistance: Number(dist.toFixed(3)),
        contactDistance: Number(contact.distance.toFixed(3)),
        gloveCenter: [
          Number(contact.contactPoint.x.toFixed(3)),
          Number(contact.contactPoint.y.toFixed(3)),
          Number(contact.contactPoint.z.toFixed(3)),
        ],
        targetCenter: [
          Number(targetCollider.center.x.toFixed(3)),
          Number(targetCollider.center.y.toFixed(3)),
          Number(targetCollider.center.z.toFixed(3)),
        ],
        targetRadius: Number(targetCollider.radius.toFixed(3)),
        gloveRadius: Number((0.145 * (1 - s.accuracyPenalty)).toFixed(3)),
        bestContactDistance: Number(s.bestContactDistance.toFixed(3)),
        bestContactFraction: Number(((s.bestContactAtSec - s.startedAtSec) / Math.max(0.001, s.impactAtSec - s.startedAtSec)).toFixed(3)),
        bestGloveCenter: s.bestGloveCenter ?? undefined,
        bestTargetCenter: s.bestTargetCenter ?? undefined,
      });
      return;
    }

    const assistedGuardZone =
      defender.side === "player" && this.simTime <= this.playerAutoGuardUntil
        ? this.playerAutoGuardZone
        : null;
    const defenderIsGuarding = isUpperBodyZoneGuarded({
      targetZone: s.targetZone,
      heldGuardZones: assistedGuardZone
        ? [...defender.guardZones, assistedGuardZone]
        : defender.guardZones,
      faceGuardHeld: defender.side === "player" && this.guardHeld && defender.guard > 12,
      cpuGuardActive:
        defender.side !== "cpu" ||
        (this.simTime < defender.aiGuardUntil && defender.guard > 12),
      skillGuardZone: defender.skillGuardZone,
      skillGuardActive: this.simTime < defender.skillGuardUntil,
    });

    const chinRes = 0.72 + ((100 - defender.attrs.chinResistance) / 100) * 0.45;
    const bodyRes = 0.72 + ((100 - defender.attrs.bodyDurability) / 100) * 0.45;
    const resMult = s.isBody ? bodyRes : chinRes;

    let outcomeCategory: StrikeOutcomeCategory = "clean_hit";
    let appliedDamage = s.damageBase * resMult;

    const impactDir = this.tmpVecB.subVectors(defender.pos, attacker.pos).setY(0).normalize();
    const contactPos = new THREE.Vector3(
      contact.contactPoint.x,
      contact.contactPoint.y,
      contact.contactPoint.z,
    );

    if (defenderIsGuarding) {
      outcomeCategory = "blocked";
      this.recordCombatDiagnostic({
        type: "strike_resolved",
        actorSide: attacker.side,
        attackState: s.attackState,
        strikeArm: s.strikeArm,
        physicalArm: resolvePhysicalArm(attacker.profile.stance, s.strikeArm),
        targetZone: s.targetZone,
        result: "blocked",
        fighterDistance: Number(dist.toFixed(3)),
        contactDistance: Number(contact.distance.toFixed(3)),
        gloveCenter: [
          Number(contact.contactPoint.x.toFixed(3)),
          Number(contact.contactPoint.y.toFixed(3)),
          Number(contact.contactPoint.z.toFixed(3)),
        ],
        targetCenter: [
          Number(targetCollider.center.x.toFixed(3)),
          Number(targetCollider.center.y.toFixed(3)),
          Number(targetCollider.center.z.toFixed(3)),
        ],
        targetRadius: Number(targetCollider.radius.toFixed(3)),
        gloveRadius: Number((0.145 * (1 - s.accuracyPenalty)).toFixed(3)),
      });
      appliedDamage *= 0.24;
      defender.guard = Math.max(0, defender.guard - s.damageBase * 1.45);
      const blockState: CombatStateName =
        s.targetZone === "face_left" ? "blocking_high_left" :
        s.targetZone === "face_right" ? "blocking_high_right" :
        s.targetZone === "ribs_left" ? "blocking_low_left" :
        s.targetZone === "ribs_right" ? "blocking_low_right" :
        s.isBody ? "blocking_low" : "blocking_high";
      const blockCue = resolveFighterClip(defender.profile, blockState, defender.attrs.handSpeed);
      const blockClip = this.clips.getClip(
        blockCue.descriptor.clipName,
        blockCue.mirrorForSouthpaw,
        blockCue.descriptor.mixamoClipName,
      );
      const blockDuration = blockClip?.duration ?? 0.42;
      const blockRate = Math.max(0.1, blockCue.descriptor.timeScale * blockCue.handSpeedScalar);
      const blockLock = Math.max(0.22, Math.min(0.72, (blockDuration * 0.72) / blockRate));
      defender.busyUntil = this.simTime + blockLock;
      defender.lockedAnimUntil = this.simTime + blockLock;
      this.playCue(defender, blockCue, true, undefined, true);
      defender.rig.mixer.update(0.024);
      this.sound.playImpact("blocked");
      this.onCameraShake(0.04);
      this.onImpact(contactPos.clone(), "blocked");
      this.applyImpactImpulse(attacker, defender, 0.22);
      this.excitement = Math.min(1, this.excitement + 0.14);
      this.onCombatEvent?.({
        type: "impact",
        impactKind: "blocked",
        worldPos: contactPos,
        direction: impactDir.clone(),
        intensity: 0.4,
      });
    } else {
      attacker.roundLanded += 1;
      const newHp = Math.max(0, defender.hp - appliedDamage);
      defender.hp = newHp;
      defender.stamina = Math.max(0, defender.stamina - s.staminaDamage);
      this.applyImpactImpulse(attacker, defender, Math.min(1.65, 0.28 + appliedDamage * 0.075));
      if (s.isBody) {
        defender.fatigue.bodyDamage = Math.min(100, defender.fatigue.bodyDamage + appliedDamage * 1.15);
      } else {
        defender.fatigue.headDamage = Math.min(100, defender.fatigue.headDamage + appliedDamage * 1.05);
      }

      if (newHp <= 0) {
        outcomeCategory = "knockdown";
      } else if (appliedDamage >= 11.2 || s.isCounterBoosted) {
        outcomeCategory = "heavy_hit";
      } else if (appliedDamage < 6) {
        outcomeCategory = "light_hit";
      }

      if (outcomeCategory === "heavy_hit") {
        defender.lastHitAtSec = this.simTime;
        attacker.lastHeavyLandedAtSec = this.simTime;
      }

      this.recordCombatDiagnostic({
        type: "strike_resolved",
        actorSide: attacker.side,
        attackState: s.attackState,
        strikeArm: s.strikeArm,
        physicalArm: resolvePhysicalArm(attacker.profile.stance, s.strikeArm),
        targetZone: s.targetZone,
        result: outcomeCategory === "knockdown" ? "knockdown" : "hit",
        fighterDistance: Number(dist.toFixed(3)),
        contactDistance: Number(contact.distance.toFixed(3)),
        gloveCenter: [
          Number(contact.contactPoint.x.toFixed(3)),
          Number(contact.contactPoint.y.toFixed(3)),
          Number(contact.contactPoint.z.toFixed(3)),
        ],
        targetCenter: [
          Number(targetCollider.center.x.toFixed(3)),
          Number(targetCollider.center.y.toFixed(3)),
          Number(targetCollider.center.z.toFixed(3)),
        ],
        targetRadius: Number(targetCollider.radius.toFixed(3)),
        gloveRadius: Number((0.145 * (1 - s.accuracyPenalty)).toFixed(3)),
      });
      if (outcomeCategory === "knockdown") {
        this.applyImpactImpulse(attacker, defender, 2.4);
        this.onImpact(contactPos.clone(), "knockdown");
        this.onCombatEvent?.({
          type: "impact",
          impactKind: "knockdown",
          worldPos: contactPos,
          direction: impactDir.clone(),
          intensity: 1.0,
        });
        this.triggerKnockdown(defender, attacker);
        // Step collapse immediately before short hit-stop so KO reaction fires on frame 0!
        defender.rig.mixer.update(0.032);
        this.hitStopRemaining = 0.038;
        return;
      }

      const isHeavy = outcomeCategory === "heavy_hit";
      this.hitStopRemaining = isHeavy ? 0.042 : 0.022;
      this.onImpact(contactPos.clone(), isHeavy ? "heavy" : "light");
      this.sound.playImpact(s.isBody ? "body" : isHeavy ? "heavy" : "light");
      if (isHeavy || s.isCounterBoosted) {
        this.sound.playCrowdReaction("ooh");
      }
      this.onCameraShake(isHeavy ? 0.17 : 0.085);
      this.excitement = Math.min(1, this.excitement + (isHeavy ? 0.34 : 0.2));

      this.onCombatEvent?.({
        type: "impact",
        impactKind: s.isCounterBoosted
          ? "counter"
          : s.isBody
            ? "body"
            : isHeavy
              ? "heavy"
              : "light",
        worldPos: contactPos,
        direction: impactDir.clone(),
        intensity: isHeavy ? 0.9 : 0.55,
      });
      if (s.isCounterBoosted) {
        this.setCallout(
          attacker.side === "player" ? "FLASH COUNTER SHOT!" : "Caught by CPU Counter!",
          1.8,
        );
        this.timelineEvents.push({
          id: this.nextEventId++,
          roundNumber: this.round,
          timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
          eventType: "combo_exchange",
          actorCorner: attacker.side === "player" ? "red" : "blue",
          summary: attacker.side === "player" ? "Flash counter impact" : "Counter exchange landed",
        });
      } else if (s.isBody) {
        this.setCallout("Heavy Body Shot — Gas Tank Drained!", 1.8);
        this.timelineEvents.push({
          id: this.nextEventId++,
          roundNumber: this.round,
          timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
          eventType: "body_rip",
          actorCorner: attacker.side === "player" ? "red" : "blue",
          summary: "Heavy body rip landed",
        });
      }
    }

    if (outcomeCategory !== "blocked") {
      const pair = resolveSynchronizedExchange({
        attackerProfile: attacker.profile,
        receiverProfile: defender.profile,
        attackState: s.attackState,
        outcome: outcomeCategory,
        attackerTargetIsBody: s.isBody,
      });
      const stun = outcomeCategory === "heavy_hit" ? 0.34 : 0.24;
      defender.busyUntil = this.simTime + stun;
      defender.defenseCancelAt = this.simTime + stun * 0.85;
      defender.comboCancelAt = this.simTime + stun;
      defender.moveCancelAt = this.simTime + stun * 0.85;
      defender.lockedAnimUntil = this.simTime + stun;
      // Cancel defender's un-resolved windup on clean/heavy hit so reactions feel authentic & synchronized.
      this.interruptPendingStrikes("hit_reaction", defender.side, attacker.side);
      this.playCue(defender, pair.receiverCue, true, undefined, true);
      // Step defender mixer 1 crisp frame right BEFORE hit-stop freezes the world so head snaps on contact!
      defender.rig.mixer.update(0.028);
    }
  }

  private triggerKnockdown(downed: FighterSim, scorer: FighterSim): void {
    this.interruptPendingStrikes("knockdown", undefined, scorer.side);
    downed.knockdownsTotal += 1;
    downed.knockdownsThisRound += 1;
    scorer.roundKdsScored += 1;
    this.knockdownGroundedPlayed = false;
    this.timelineEvents.push({
      id: this.nextEventId++,
      roundNumber: this.round,
      timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
      eventType: "knockdown",
      actorCorner: scorer.side === "player" ? "red" : "blue",
      summary: `${scorer.side === "player" ? this.setup.fighter.name : this.setup.opponent.name} scored knockdown`,
    });
    this.sound.playImpact("knockdown");
    this.sound.playCrowdReaction("knockdown");
    this.onCameraShake(0.24);
    this.excitement = 1.0;

    this.playCue(downed, resolveFighterClip(downed.profile, "knocked_down"), true);
    this.playCue(scorer, resolveFighterClip(scorer.profile, "idle"), true);
    this.onCombatEvent?.({
      type: "knockdown",
      worldPos: downed.pos.clone(),
      side: downed.side,
      intensity: 1.0,
    });

    if (downed.knockdownsThisRound >= 3 || downed.knockdownsTotal >= 4) {
      this.concludeMatch(
        scorer.side === "player" ? "win" : "loss",
        downed.knockdownsThisRound >= 3 ? "TKO" : "KO",
      );
      return;
    }

    this.phase = "knockdown";
    this.whoIsDown = downed.side;
    this.countNumber = 1;
    this.phaseTimer = 0.88;
    this.sound.playRefCount(1);
    this.bannerText = `${downed.side === "player" ? this.setup.fighter.name : this.setup.opponent.name} IS DOWN!`;
  }

  private finalizeRoundStats(): void {
    const pScoreRaw = this.player.roundLanded * 1.4 + this.player.roundKdsScored * 25;
    const cScoreRaw = this.cpu.roundLanded * 1.4 + this.cpu.roundKdsScored * 25;

    let fPts = 10;
    let oPts = 9;
    if (Math.abs(pScoreRaw - cScoreRaw) < 2 && this.player.roundKdsScored === this.cpu.roundKdsScored) {
      fPts = 10;
      oPts = 10;
    } else if (pScoreRaw >= cScoreRaw) {
      fPts = 10;
      oPts = Math.max(7, 9 - this.player.roundKdsScored);
    } else {
      oPts = 10;
      fPts = Math.max(7, 9 - this.cpu.roundKdsScored);
    }

    this.roundHistory.push({
      roundNumber: this.round,
      fighterPoints: fPts,
      opponentPoints: oPts,
      fighterThrown: this.player.roundThrown,
      fighterLanded: this.player.roundLanded,
      opponentThrown: this.cpu.roundThrown,
      opponentLanded: this.cpu.roundLanded,
      fighterKnockdowns: this.player.roundKdsScored,
      opponentKnockdowns: this.cpu.roundKdsScored,
    });

    this.player.roundThrown = 0;
    this.player.roundLanded = 0;
    this.player.roundKdsScored = 0;
    this.player.knockdownsThisRound = 0;

    this.cpu.roundThrown = 0;
    this.cpu.roundLanded = 0;
    this.cpu.roundKdsScored = 0;
    this.cpu.knockdownsThisRound = 0;
  }

  private concludeByDecision(): void {
    const pTotal = this.roundHistory.reduce((s, r) => s + r.fighterPoints, 0);
    const cTotal = this.roundHistory.reduce((s, r) => s + r.opponentPoints, 0);

    const j1 = `${pTotal}-${cTotal}`;
    const j2 = `${Math.max(pTotal - 1, 0)}-${cTotal}`;
    const j3 = `${pTotal}-${Math.max(cTotal - 1, 0)}`;

    if (pTotal === cTotal) {
      this.concludeMatch("draw", "DRAW", [j1, j1, j1]);
    } else if (pTotal > cTotal) {
      const method: MatchMethod = pTotal - cTotal <= 1 ? "SD" : "UD";
      this.concludeMatch("win", method, [j1, j2, j3]);
    } else {
      const method: MatchMethod = cTotal - pTotal <= 1 ? "SD" : "UD";
      this.concludeMatch("loss", method, [j1, j2, j3]);
    }
  }

  private concludeMatch(
    outcome: MatchOutcome,
    method: MatchMethod,
    judges?: [string, string, string],
  ): void {
    if (this.phase === "finished") return;
    this.interruptPendingStrikes("match_end");
    if (this.roundHistory.length < this.round) {
      this.finalizeRoundStats();
    }

    const totalP = this.roundHistory.reduce((s, r) => s + r.fighterPoints, 0);
    const totalC = this.roundHistory.reduce((s, r) => s + r.opponentPoints, 0);
    const judgeScores: [string, string, string] = judges ?? [
      `${totalP}-${totalC}`,
      `${totalP}-${totalC}`,
      `${totalP}-${totalC}`,
    ];

    this.phase = "finished";
    this.sound.playBell(3);
    this.sound.playCrowdReaction("victory");
    if (method === "KO" || method === "TKO") {
      this.timelineEvents.push({
        id: this.nextEventId++,
        roundNumber: this.round,
        timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
        eventType: "knockout",
        actorCorner: outcome === "loss" ? "blue" : "red",
        summary: `${method} finish in Round ${this.round}`,
      });
    }
    this.bannerText =
      outcome === "win"
        ? `VICTORY BY ${method}!`
        : outcome === "draw"
          ? "MAJORITY DRAW"
          : `DEFEAT BY ${method}`;

    const winner = outcome === "loss" ? this.cpu : this.player;
    const loser = outcome === "loss" ? this.player : this.cpu;

    this.playCue(winner, resolveFighterClip(winner.profile, "victory"), true);
    if (method !== "KO" && method !== "TKO") {
      this.playCue(loser, resolveFighterClip(loser.profile, "defeat"), true);
    }
    this.onCombatEvent?.({
      type: "victory",
      side: winner.side,
      worldPos: winner.pos.clone(),
    });

    this.finishedResult = {
      outcome,
      method,
      judgeScores,
      rounds: this.roundHistory,
      endedRound: this.round,
      endedTimeSec: Math.max(
        1,
        Math.round(this.setup.roundDurationSec - this.clockSec),
      ),
      knockdownsScored: this.cpu.knockdownsTotal,
      knockdownsSuffered: this.player.knockdownsTotal,
    };
  }

  private updatePlayerDefenseAssist(): void {
    const incoming = this.activeStrikes.find(
      (st) => !st.resolved && st.attackerSide === "cpu",
    );
    if (
      !this.playerDefenseAssist ||
      this.phase !== "fighting" ||
      !incoming ||
      incoming.resolved ||
      incoming.attackerSide !== "cpu" ||
      this.playerAutoGuardForStrike === incoming
    ) return;

    const timeToImpact = incoming.impactAtSec - this.simTime;
    const reactionLead = 0.5 - (this.player.attrs.reflexVision / 100) * 0.22;
    if (timeToImpact > reactionLead || timeToImpact < -0.04) return;

    const manuallyCovered =
      (this.guardHeld && incoming.targetZone.startsWith("face")) ||
      this.player.guardZones.includes(incoming.targetZone);
    if (manuallyCovered || this.player.guard < 12) return;

    this.playerAutoGuardForStrike = incoming;
    this.playerAutoGuardZone = incoming.targetZone;
    this.playerAutoGuardUntil = incoming.impactAtSec + 0.06;
    this.lastCallout = `SMART GUARD — ${incoming.targetZone.replaceAll("_", " ").toUpperCase()}`;
  }

  private getFootworkPressureContext(
    self: FighterSim,
    opponent: FighterSim,
  ): FootworkPressureContext {
    return {
      selfHeavyHitAgeSec: Number.isFinite(self.lastHitAtSec)
        ? Math.max(0, this.simTime - self.lastHitAtSec)
        : undefined,
      opponentHeavyHitAgeSec: Number.isFinite(self.lastHeavyLandedAtSec)
        ? Math.max(0, this.simTime - self.lastHeavyLandedAtSec)
        : undefined,
      opponentHp: opponent.hp,
    };
  }

  private updateCpuAi(dt: number): void {
    const cpu = this.cpu;
    const player = this.player;
    const isBusy = this.simTime < cpu.busyUntil;

    const toPlayer = new THREE.Vector3().subVectors(player.pos, cpu.pos).setY(0);
    const distance = toPlayer.length();
    const forward = distance > 1e-4
      ? toPlayer.clone().multiplyScalar(1 / distance)
      : new THREE.Vector3(0, 0, 1);
    const perpendicular = new THREE.Vector3(-forward.z, 0, forward.x);

    const style = cpu.profile.fightingStyle;
    const preferredDistance = getCpuPreferredDistance(style);
    const moveSpeed = 1.65 + (cpu.attrs.footwork / 100) * 0.9;

    // Expire timed CPU guard coverage every simulation tick, not only when the
    // slower tactical decision timer happens to run.
    if (this.simTime >= cpu.aiGuardUntil) {
      cpu.guardZones = [];
    }

    // React to the real pending player strike, including manually triggered
    // punches. The previous implementation only read the player's auto-target
    // selector, so ordinary keyboard/touch attacks were invisible to CPU guard.
    const incoming = this.activeStrikes.find(
      (strike) => !strike.resolved && strike.attackerSide === "player",
    ) ?? null;

    if (
      this.simTime >= cpu.defenseCancelAt &&
      incoming &&
      cpu.aiDefendedStrike !== incoming
    ) {
      const timeToImpact = incoming.impactAtSec - this.simTime;
      const reactionLead = 0.18 + (cpu.attrs.reflexVision / 100) * 0.24;
      if (timeToImpact <= reactionLead && timeToImpact >= -0.02) {
        const sequence = cpu.aiDecisionSequence ?? 0;
        const defensiveChoice = chooseCpuDefense(
          style,
          incoming.attackState,
          cpu.stamina,
          cpu.attrs.evasionSlip,
          sequence,
          cpu.guard,
        );
        this.recordCombatDiagnostic({
          type: "cpu_defense",
          actorSide: "cpu",
          action: defensiveChoice,
          incomingAttackState: incoming.attackState,
          targetZone: incoming.targetZone,
          clipName: cpu.currentClipName,
        });
        cpu.aiDefendedStrike = incoming;
        cpu.aiNextThinkAt = Math.max(cpu.aiNextThinkAt, this.simTime + 0.2);

        if (defensiveChoice === "guard") {
          // Exact-zone coverage and the matching guard animation stay active
          // through impact; collision-only blocking looked like the CPU was
          // taking hits without visibly raising its hands.
          cpu.guardZones = [incoming.targetZone];
          cpu.aiGuardUntil = incoming.impactAtSec + 0.08;
          // Hold the guarding pose until the block resolves so the normal
          // footwork animation cannot replace it in this same simulation tick.
          cpu.busyUntil = Math.max(cpu.busyUntil, incoming.impactAtSec + 0.06);
          cpu.lockedAnimUntil = Math.max(cpu.lockedAnimUntil, incoming.impactAtSec + 0.06);
          this.playCue(
            cpu,
            resolveFighterClip(cpu.profile, this.getGuardingState(cpu), cpu.attrs.handSpeed),
            false,
            undefined,
            true,
          );
        } else {
          cpu.guardZones = [];
          cpu.aiGuardUntil = 0;
          this.executeCombatCommand(cpu, player, defensiveChoice);
          return;
        }
      }
    } else if (!incoming && cpu.aiDefendedStrike) {
      cpu.aiDefendedStrike = null;
    }

    if (!isBusy && this.simTime >= cpu.aiNextThinkAt) {
      const isSparring = this.setup.mode === "sparring_drill";
      // Deterministic reaction cadence: higher ring vision shortens the interval.
      // Sparring deliberately leaves the player more room to practise.
      const baseInterval = 0.72 - (cpu.attrs.reflexVision / 100) * 0.34;
      const reactionInterval = Math.max(
        isSparring ? 0.58 : 0.28,
        baseInterval * (isSparring ? 1.28 : 1),
      );
      cpu.aiNextThinkAt = this.simTime + reactionInterval;
      cpu.aiDecisionSequence = (cpu.aiDecisionSequence ?? 0) + 1;
      const sequence = cpu.aiDecisionSequence;

      // Change circling direction on a deliberate cadence instead of a random
      // 30% flip. This keeps the AI reproducible in automated fights.
      if (sequence % 3 === 0) cpu.aiStrafeDir *= -1;

      const playerIsRecovering = this.simTime <= player.invulnerableUntil;
      if (!(isSparring && playerIsRecovering) && distance <= preferredDistance + 0.04 && cpu.stamina > 16) {
        const targetZone = chooseCpuTargetZone(
          player.guardZones,
          this.guardHeld,
          sequence,
        );
        cpu.targetZone = targetZone;
        const attack = chooseCpuAttack(style, sequence - 1, targetZone, cpu.stamina);
        this.executeCombatCommand(cpu, player, attack, targetZone);
        return;
      }
    }

    // Ring-aware footwork: first escape rope-side pressure, then recover the
    // style's preferred distance, and finally circle with the selected stance.
    const moveDirection = new THREE.Vector3();
    let moveState: CombatStateName = cpu.stamina < 22 ? "low_stamina_idle" : "idle";
    const edgeMargin = 1.92;
    const footworkIntent = chooseCpuFootworkIntent(
      cpu.pos,
      distance,
      preferredDistance,
      edgeMargin,
      this.getFootworkPressureContext(cpu, player),
    );
    this.lastCpuFootworkIntent = footworkIntent;
    const ringCenterCorrection = new THREE.Vector3(
      Math.abs(cpu.pos.x) > edgeMargin ? (cpu.pos.x > 0 ? -1 : 1) : 0,
      0,
      Math.abs(cpu.pos.z) > edgeMargin ? (cpu.pos.z > 0 ? -1 : 1) : 0,
    );

    const lateralOpponentSpeed = THREE.MathUtils.clamp(
      player.velocity.dot(perpendicular),
      -0.8,
      0.8,
    );
    if (footworkIntent === "escape_rope") {
      ringCenterCorrection.normalize();
      moveDirection.copy(ringCenterCorrection)
        .addScaledVector(perpendicular, cpu.aiStrafeDir * 0.34);
      moveState = moveDirection.dot(perpendicular) >= 0
        ? "strafing_right"
        : "strafing_left";
    } else if (footworkIntent === "pressure" || footworkIntent === "advance") {
      // Lead the opponent's lateral escape rather than chasing their old position.
      moveDirection.copy(forward)
        .addScaledVector(perpendicular, THREE.MathUtils.clamp(lateralOpponentSpeed * 0.22, -0.18, 0.18));
      moveState = "moving_forward";
    } else if (footworkIntent === "retreat") {
      moveDirection.copy(forward).multiplyScalar(-1)
        .addScaledVector(perpendicular, cpu.aiStrafeDir * 0.2);
      moveState = "moving_back";
    } else {
      moveDirection.copy(perpendicular).multiplyScalar(cpu.aiStrafeDir * 0.5);
      moveState = cpu.aiStrafeDir > 0 ? "strafing_right" : "strafing_left";
    }

    const guarding = cpu.guardZones.length > 0 || this.simTime < cpu.aiGuardUntil;
    const busyScale = this.simTime < cpu.busyUntil ? 0.48 : 1;
    const guardScale = guarding ? 0.72 : 1;
    const desiredVelocity = moveDirection.multiplyScalar(moveSpeed * busyScale * guardScale);
    cpu.velocity.lerp(desiredVelocity, 1 - Math.exp(-14 * dt));
    cpu.velocity.y = 0;
    cpu.pos.addScaledVector(cpu.velocity, dt);
    cpu.pos.addScaledVector(cpu.impactVelocity, dt);
    cpu.impactVelocity.multiplyScalar(Math.exp(-5.5 * dt));
    this.clampToRing(cpu.pos);

    cpu.stepAccum += Math.hypot(cpu.velocity.x, cpu.velocity.z) * dt;
    if (cpu.stepAccum >= 0.82) {
      cpu.stepAccum = 0;
      this.sound.playFootstep();
      this.onCombatEvent?.({ type: "canvas_dust", worldPos: cpu.pos.clone(), intensity: 0.36 });
    }

    if (this.simTime >= cpu.busyUntil && this.simTime >= cpu.lockedAnimUntil) {
      const cpuGuardingState = guarding ? this.getGuardingState(cpu) : moveState;
      this.playCue(cpu, resolveFighterClip(cpu.profile, cpuGuardingState, cpu.attrs.handSpeed), false);
    }
  }

  private getGuardingState(fighter: FighterSim, faceGuardHeld = false): CombatStateName {
    const bodyOnly = !faceGuardHeld &&
      fighter.guardZones.length > 0 &&
      fighter.guardZones.every((zone) => isBodyTargetZone(zone));
    return bodyOnly ? "guarding_low" : "guarding";
  }

  private updatePlayerMovement(dt: number): void {
    const p = this.player;
    const c = this.cpu;

    // Release a buffered punch only when both its recovery window and physical
    // glove range are ready. The AI keeps moving the fighter into position.
    if (this.bufferedAction) {
      const queued = this.bufferedAction;
      const gate = this.isDefenseAction(queued) ? p.defenseCancelAt : p.comboCancelAt;
      const inRange = !this.isOffensiveAction(queued) ||
        p.pos.distanceTo(c.pos) <= this.getActionReach(queued) + 0.2;
      if (this.simTime > this.bufferedUntilSec) {
        this.bufferedAction = null;
        this.bufferedTargetZone = null;
      } else if (this.simTime >= gate && inRange) {
        const queuedTargetZone = this.bufferedTargetZone ?? p.targetZone;
        this.bufferedAction = null;
        this.bufferedTargetZone = null;
        this.executeCombatCommand(p, c, queued, queuedTargetZone);
        return;
      }
    }

    const guarding = this.guardHeld || p.guardZones.length > 0;
    const guardingState = this.getGuardingState(p, this.guardHeld);
    const busy = this.simTime < p.busyUntil;
    if (guarding && p.guard > 12 && this.simTime >= p.defenseCancelAt &&
        this.simTime < p.lockedAnimUntil && !busy) {
      this.interruptPendingStrikes("guard_cancel", "player");
      p.busyUntil = this.simTime;
      p.lockedAnimUntil = this.simTime;
      this.playCue(p, resolveFighterClip(p.profile, guardingState, p.attrs.handSpeed), false, undefined, true);
    }

    const toCpu = new THREE.Vector3().subVectors(c.pos, p.pos).setY(0);
    const distance = toCpu.length();
    const forward = distance > 1e-4
      ? toCpu.clone().multiplyScalar(1 / distance)
      : new THREE.Vector3(0, 0, -1);
    const perpendicular = new THREE.Vector3(-forward.z, 0, forward.x);
    const preferredDistance = getCpuPreferredDistance(p.profile.fightingStyle);
    const footworkIntent = chooseCpuFootworkIntent(
      p.pos,
      distance,
      preferredDistance,
      1.92,
      this.getFootworkPressureContext(p, c),
    );

    let moveDirection = new THREE.Vector3();
    let moveState: CombatStateName = p.stamina < 22 ? "low_stamina_idle" : "idle";
    const ringCorrection = new THREE.Vector3(
      Math.abs(p.pos.x) > 1.92 ? (p.pos.x > 0 ? -1 : 1) : 0,
      0,
      Math.abs(p.pos.z) > 1.92 ? (p.pos.z > 0 ? -1 : 1) : 0,
    );
    const opponentLateralSpeed = THREE.MathUtils.clamp(c.velocity.dot(perpendicular), -0.8, 0.8);
    if (this.simTime >= p.aiNextThinkAt) {
      p.aiNextThinkAt = this.simTime + 0.82 + (100 - p.attrs.reflexVision) * 0.002;
      p.aiStrafeDir *= -1;
    }

    if (footworkIntent === "escape_rope") {
      ringCorrection.normalize();
      moveDirection.copy(ringCorrection).addScaledVector(perpendicular, p.aiStrafeDir * 0.36);
      moveState = moveDirection.dot(perpendicular) >= 0 ? "strafing_right" : "strafing_left";
    } else if (footworkIntent === "pressure" || footworkIntent === "advance") {
      moveDirection.copy(forward)
        .addScaledVector(perpendicular, THREE.MathUtils.clamp(opponentLateralSpeed * 0.22, -0.18, 0.18));
      moveState = "moving_forward";
    } else if (footworkIntent === "retreat") {
      moveDirection.copy(forward).multiplyScalar(-1)
        .addScaledVector(perpendicular, p.aiStrafeDir * 0.22);
      moveState = "moving_back";
    } else {
      moveDirection.copy(perpendicular).multiplyScalar(p.aiStrafeDir * 0.48);
      moveState = p.aiStrafeDir > 0 ? "strafing_right" : "strafing_left";
    }

    const defenseMode = this.playerDefenseMode;
    if (defenseMode) {
      const drain = this.playerDefenseDrainPerSecond[defenseMode] * dt;
      p.stamina = Math.max(0, p.stamina - drain);
      if (p.stamina <= 0.5) {
        this.playerDefenseMode = null;
        this.lastCallout = "EXHAUSTED — RECOVER YOUR STAMINA";
      } else {
        const cadence = defenseMode === "bob_weave" ? 0.68 : 0.78;
        const evadeWindow = defenseMode === "bob_weave" ? 0.2 : 0.14;
        const phase = (this.simTime - this.playerDefenseModeStartedAt) % cadence;
        if (!guarding && phase >= 0 && phase <= evadeWindow) {
          // Brief rhythmic evasion windows, not permanent invulnerability.
          p.invulnerableUntil = Math.max(p.invulnerableUntil, this.simTime + dt + 0.012);
        }

        if (defenseMode === "slip_left") {
          moveDirection.addScaledVector(perpendicular, -0.78);
          moveState = "slipping_left";
        } else if (defenseMode === "slip_right") {
          moveDirection.addScaledVector(perpendicular, 0.78);
          moveState = "slipping_right";
        } else if (defenseMode === "lean_back") {
          moveDirection.addScaledVector(forward, -0.58);
          moveState = "leaning_back";
        } else {
          moveDirection.addScaledVector(perpendicular, p.aiStrafeDir * 0.34);
          moveState = "bobbing";
        }
      }
    }

    if (!this.playerMovementAssist) moveDirection.set(0, 0, 0);
    if (moveDirection.lengthSq() > 1) moveDirection.normalize();
    const footworkSpeed = 1.82 + (p.attrs.footwork / 100) * 1.02;
    const desiredSpeed = footworkSpeed * (guarding ? 0.68 : 1) * (busy ? 0.5 : 1);
    const desiredVelocity = moveDirection.multiplyScalar(desiredSpeed);
    p.velocity.lerp(desiredVelocity, 1 - Math.exp(-14 * dt));
    p.velocity.y = 0;
    p.pos.addScaledVector(p.velocity, dt);
    p.pos.addScaledVector(p.impactVelocity, dt);
    p.impactVelocity.multiplyScalar(Math.exp(-5.5 * dt));

    // Resolve minimum body spacing after both fighters' movement targets are applied.
    const separation = new THREE.Vector3().subVectors(c.pos, p.pos).setY(0);
    if (separation.length() < 0.84 && separation.length() > 1e-4) {
      const push = (0.84 - separation.length()) * 0.5;
      separation.normalize();
      p.pos.addScaledVector(separation, -push);
      c.pos.addScaledVector(separation, push);
    }
    const beforeX = p.pos.x;
    const beforeZ = p.pos.z;
    this.clampToRing(p.pos);
    this.clampToRing(c.pos);
    if (p.pos.x !== beforeX) p.velocity.x = 0;
    if (p.pos.z !== beforeZ) p.velocity.z = 0;

    const distanceTravelled = Math.hypot(p.velocity.x, p.velocity.z) * dt;
    p.stepAccum += distanceTravelled;
    if (p.stepAccum >= 0.82) {
      p.stepAccum = 0;
      this.sound.playFootstep();
      this.onCombatEvent?.({ type: "canvas_dust", worldPos: p.pos.clone(), intensity: 0.38 });
    }

    // Preserve attack animation during simultaneous defence + offence. As soon
    // as the punch frees the rig, the held defensive movement resumes.
    if (!busy && this.simTime >= p.lockedAnimUntil) {
      if (guarding && p.guard > 12) {
        this.playCue(p, resolveFighterClip(p.profile, guardingState, p.attrs.handSpeed), false);
      } else if (this.playerDefenseMode && p.stamina > 0.5) {
        const state = this.playerDefenseMode === "bob_weave" ? "bobbing" :
          this.playerDefenseMode === "lean_back" ? "leaning_back" :
          this.playerDefenseMode === "slip_left" ? "slipping_left" : "slipping_right";
        this.playCue(p, resolveFighterClip(p.profile, state, p.attrs.handSpeed), false);
      } else if (distanceTravelled > 0.0005) {
        this.playCue(p, resolveFighterClip(p.profile, moveState, p.attrs.handSpeed), false);
      } else {
        const lowStam = p.stamina < 20;
        const staggered = p.hp < 26 && p.stamina < 35;
        this.playCue(
          p,
          resolveFighterClip(p.profile, staggered ? "staggered" : lowStam ? "low_stamina_idle" : "idle"),
          false,
        );
      }
    }
  }

  update(dt: number): { excitement: number; hitStopped: boolean } {
    this.updateTickCount += 1;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.excitement = Math.max(0.22, this.excitement - clampedDt * 0.16);

    // Hit-stop impact freeze gives heavy punches unmistakable physical crunch!
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - clampedDt);
      return { excitement: this.excitement, hitStopped: true };
    }

    this.simTime += clampedDt;
    if (this.lastCallout && this.simTime >= this.calloutUntilSec) {
      this.lastCallout = "";
    }

    // Dynamic progressive sweat sheen on fighters as rounds & exertion increase
    const roundFrac = Math.min(1, (this.round - 1) * 0.25 + (1 - this.clockSec / Math.max(1, this.setup.roundDurationSec)) * 0.45);
    this.player.rig.setSweatLevel(Math.min(1, roundFrac + (100 - this.player.stamina) * 0.003));
    this.cpu.rig.setSweatLevel(Math.min(1, roundFrac + (100 - this.cpu.stamina) * 0.003));

    this.player.rig.mixer.update(clampedDt);
    this.cpu.rig.mixer.update(clampedDt);

    // Sample the animated glove against the target collider throughout the
    // wind-up. This lets us calibrate the impact timestamp against the real
    // GLB trajectory instead of guessing from the clip duration alone.
    for (const strike of this.activeStrikes) {
      if (strike.resolved) continue;
      const attacker = strike.attackerSide === "player" ? this.player : this.cpu;
      const defender = strike.attackerSide === "player" ? this.cpu : this.player;
      attacker.rig.root.updateWorldMatrix(true, true);
      defender.rig.root.updateWorldMatrix(true, true);
      const targetCollider = this.getTargetCollider(defender, strike.targetZone);
      const gloveCenters = this.getStrikeGloveCenters(attacker, strike.strikeArm);
      const measurement = resolveGloveContact(
        gloveCenters,
        targetCollider.center,
        targetCollider.radius,
        0.145 * (1 - strike.accuracyPenalty),
      );
      const elapsedSinceStart = this.simTime - strike.startedAtSec;
      const contactWindupSec = getStrikeContactWindupSec(
        strike.impactAtSec - strike.startedAtSec,
      );
      if (
        canResolveStrikeOnAnimatedContact(
          measurement.hit,
          elapsedSinceStart,
          contactWindupSec,
        )
      ) {
        // Retarget impact to the real GLB glove-contact frame. Resolving later
        // at the nominal clip fraction can sample the glove after it has passed
        // the anatomy target, producing a visible near-hit that registers as miss.
        strike.impactAtSec = Math.min(strike.impactAtSec, this.simTime);
      }
      // Ignore the resting/guard pose before the strike has meaningfully
      // started; only samples after the same minimum wind-up used by contact
      // resolution may become candidates for a real collision.
      if (
        elapsedSinceStart >= contactWindupSec &&
        measurement.distance < strike.bestContactDistance
      ) {
        strike.bestContactDistance = measurement.distance;
        strike.bestContactAtSec = this.simTime;
        strike.bestGloveCenter = [
          Number(measurement.contactPoint.x.toFixed(3)),
          Number(measurement.contactPoint.y.toFixed(3)),
          Number(measurement.contactPoint.z.toFixed(3)),
        ];
        strike.bestTargetCenter = [
          Number(targetCollider.center.x.toFixed(3)),
          Number(targetCollider.center.y.toFixed(3)),
          Number(targetCollider.center.z.toFixed(3)),
        ];
      }
    }

    // Emit glove motion trail on active power punches
    for (const strike of this.activeStrikes) {
      if (!strike.resolved && strike.damageBase >= 9.0) {
        const attacker = strike.attackerSide === "player" ? this.player : this.cpu;
        const side: "left" | "right" =
          strike.strikeArm === "lead"
            ? attacker.profile.stance === "southpaw"
              ? "right"
              : "left"
            : attacker.profile.stance === "southpaw"
              ? "left"
              : "right";
        const gPos = new THREE.Vector3();
        attacker.rig.getGloveWorldPos(side, gPos);
        this.onCombatEvent?.({
          type: "glove_trail",
          worldPos: gPos,
          colorHex: strike.isCounterBoosted ? "#facc15" : attacker.gloveColorHex,
        });
      }
    }

    if (this.phase === "intro") {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) this.startRoundOne();
    } else if (this.phase === "round_intro") {
      this.updateRoundWalkIn(clampedDt);
    } else if (this.phase === "knockdown") {
      const downed = this.whoIsDown === "player" ? this.player : this.cpu;
      // Transition cleanly into grounded-down breathing loop after collapse lands
      if (!this.knockdownGroundedPlayed && this.countNumber >= 2) {
        this.knockdownGroundedPlayed = true;
        this.playCue(downed, resolveFighterClip(downed.profile, "grounded_down"), true);
      }

      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        this.countNumber += 1;
        this.phaseTimer = 0.92;
        this.sound.playRefCount(this.countNumber);
        const chin = downed.attrs.chinResistance;
        const standProb = 0.55 + (chin / 100) * 0.35 - downed.knockdownsTotal * 0.18;

        if (this.countNumber >= 6 && Math.random() < standProb) {
          downed.hp = Math.max(28, 42 - downed.knockdownsTotal * 6);
          downed.stamina = Math.max(40, downed.stamina + 24);
          this.playCue(downed, resolveFighterClip(downed.profile, "recovering_getup"), true);
          downed.busyUntil = this.simTime + 1.1;
          downed.invulnerableUntil = this.simTime + 1.5;
          downed.lockedAnimUntil = this.simTime + 1.1;
          this.phase = "fighting";
          this.whoIsDown = null;
          this.bannerText = "BACK ON THEIR FEET — BOX ON!";
          this.setCallout("Fighter recovers!", 1.8);
          this.sound.playBell(1);
          this.sound.playCrowdReaction("cheer");
          this.onCombatEvent?.({ type: "get_up", side: downed.side, worldPos: downed.pos.clone() });
        } else if (this.countNumber >= 10) {
          this.concludeMatch(this.whoIsDown === "cpu" ? "win" : "loss", "KO");
        }
      }
    } else if (this.phase === "round_break") {
      for (const sim of [this.player, this.cpu]) {
        recoverFatigueTick({
          fatigue: sim.fatigue,
          dtSec: clampedDt,
          recoveryAttr: sim.attrs.recoveryRate,
          isIdle: true,
          isCornerBreak: true,
        });
      }
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        this.interruptPendingStrikes("round_end");
        this.round += 1;
        this.clockSec = this.setup.roundDurationSec;
        for (const sim of [this.player, this.cpu]) {
          const rec = 0.65 + (sim.attrs.recoveryRate / 100) * 0.55;
          sim.hp = Math.min(100, sim.hp + 16 * rec);
          sim.stamina = Math.min(100, sim.stamina + 38 * rec);
          sim.guard = 100;
          sim.lastHitAtSec = Number.NEGATIVE_INFINITY;
          sim.lastHeavyLandedAtSec = Number.NEGATIVE_INFINITY;
          sim.velocity.set(0, 0, 0);
          sim.impactVelocity.set(0, 0, 0);
        }
        this.beginRoundWalkIn(this.round);
      }
    } else if (this.phase === "fighting") {
      this.clockSec = Math.max(0, this.clockSec - clampedDt);
      const countdownSecond = Math.ceil(this.clockSec);
      if (countdownSecond <= 20 && countdownSecond > 0 && countdownSecond !== this.lastCountdownSecond) {
        this.lastCountdownSecond = countdownSecond;
        this.sound.playCountdownTick(countdownSecond);
        if (countdownSecond === 20) this.setCallout("FINAL 20 SECONDS — KEEP THE PRESSURE!", 1.8);
        if (countdownSecond === 10) this.setCallout("FINAL 10 SECONDS!", 1.6);
        if (countdownSecond <= 5) this.setCallout(`${countdownSecond} SECONDS!`, 0.72);
      }

      for (const sim of [this.player, this.cpu]) {
        const capScalar = 0.75 + (sim.attrs.staminaCapacity / 100) * 0.5;
        const playerIsHoldingGuard =
          sim.side === "player" && (this.guardHeld || sim.guardZones.length > 0);
        const playerIsWeavingOrSlipping =
          sim.side === "player" && this.playerDefenseMode !== null;
        const recRate = (playerIsWeavingOrSlipping ? 0 : playerIsHoldingGuard ? 3.5 : 10.5) * capScalar;
        if (this.simTime > sim.busyUntil) {
          sim.stamina = Math.min(100, sim.stamina + recRate * clampedDt);
          const armPerf = computeArmPerformance({
            fatigue: sim.fatigue,
            stance: sim.profile.stance,
            strikeArm: "both",
            staminaRatio: sim.stamina / 100,
          });
          sim.guard = Math.min(100, sim.guard + 8 * armPerf.guardRecoveryMult * clampedDt);
        }
        recoverFatigueTick({
          fatigue: sim.fatigue,
          dtSec: clampedDt,
          recoveryAttr: sim.attrs.recoveryRate,
          isIdle: this.simTime > sim.busyUntil,
        });
      }

      if (this.activeStrikes.length > 0) {
        const due = this.activeStrikes.filter(
          (st) => !st.resolved && this.simTime >= st.impactAtSec,
        );
        for (const st of due) {
          if (this.phase !== "fighting") break;
          this.resolveStrike(st);
        }
        this.activeStrikes = this.activeStrikes.filter((st) => !st.resolved);
      }

      if (this.phase === "fighting") {
        this.updatePlayerMovement(clampedDt);
        this.updateCpuAi(clampedDt);
        this.updatePlayerDefenseAssist();
      }

      if (this.clockSec <= 0 && this.phase === "fighting") {
        this.sound.playBell(2);
        this.finalizeRoundStats();
        if (this.round >= this.setup.roundsScheduled) {
          this.concludeByDecision();
        } else {
          this.phase = "round_break";
          this.phaseTimer = 3.0;
          this.bannerText = `END OF ROUND ${this.round} — CORNER RECOVERY`;
        }
      }
    }

    this.syncTransforms();
    return { excitement: this.excitement, hitStopped: false };
  }

  getAcceptanceSnapshot(): BoxingCombatAcceptanceSnapshot {
    const vector = (value: THREE.Vector3): [number, number, number] => [
      Number(value.x.toFixed(3)),
      Number(value.y.toFixed(3)),
      Number(value.z.toFixed(3)),
    ];
    const glovePosition = (
      fighter: FighterSim,
      side: "left" | "right",
    ): [number, number, number] => {
      const out = new THREE.Vector3();
      fighter.rig.getGloveWorldPos(side, out);
      return vector(out);
    };
    const fighterDistance = this.player.pos.distanceTo(this.cpu.pos);

    return {
      phase: this.phase,
      simTimeSec: Number(this.simTime.toFixed(3)),
      updateTickCount: this.updateTickCount,
      hitStopRemainingSec: Number(this.hitStopRemaining.toFixed(3)),
      fighterDistance: Number(fighterDistance.toFixed(3)),
      player: {
        stance: this.player.profile.stance,
        position: vector(this.player.pos),
        hp: Math.round(this.player.hp),
        stamina: Math.round(this.player.stamina),
        guard: Math.round(this.player.guard),
        thrown: this.player.roundThrown,
        landed: this.player.roundLanded,
        inputReady: this.phase === "fighting" && this.simTime >= this.player.comboCancelAt,
        clipName: this.player.currentClipName,
        guardZones: [...this.player.guardZones],
        headGuardHeld: this.guardHeld,
        skillGuardZone: this.player.skillGuardZone,
        skillGuardActive: this.simTime < this.player.skillGuardUntil,
        leftArmFatigue: Number(this.player.fatigue.leftArmFatigue.toFixed(2)),
        rightArmFatigue: Number(this.player.fatigue.rightArmFatigue.toFixed(2)),
        leftGlove: glovePosition(this.player, "left"),
        rightGlove: glovePosition(this.player, "right"),
      },
      cpu: {
        stance: this.cpu.profile.stance,
        fightingStyle: this.cpu.profile.fightingStyle,
        position: vector(this.cpu.pos),
        hp: Math.round(this.cpu.hp),
        stamina: Math.round(this.cpu.stamina),
        guard: Math.round(this.cpu.guard),
        thrown: this.cpu.roundThrown,
        landed: this.cpu.roundLanded,
        clipName: this.cpu.currentClipName,
        guardZones: [...this.cpu.guardZones],
        aiDecisionSequence: this.cpu.aiDecisionSequence ?? 0,
        aiDefendedIncomingStrike: Boolean(this.cpu.aiDefendedStrike),
        aiGuardActive: this.simTime < this.cpu.aiGuardUntil && this.cpu.guard > 12,
        lastFootworkIntent: this.lastCpuFootworkIntent,
      },
      pendingStrikes: this.activeStrikes
        .filter((strike) => !strike.resolved)
        .map((strike) => {
          const attacker = strike.attackerSide === "player" ? this.player : this.cpu;
          return {
            attackerSide: strike.attackerSide,
            attackState: strike.attackState,
            strikeArm: strike.strikeArm,
            physicalArm: resolvePhysicalArm(attacker.profile.stance, strike.strikeArm),
            targetZone: strike.targetZone,
            impactInSec: Number(Math.max(0, strike.impactAtSec - this.simTime).toFixed(3)),
            isBody: strike.isBody,
          };
        }),
      events: this.combatDiagnosticEvents.slice(-120),
    };
  }

  getHudSnapshot(): HudSnapshot {
    return {
      phase: this.phase,
      playerTargetZone: this.player.targetZone,
      cpuTargetZone: this.cpu.targetZone,
      playerGuardZones: [...this.player.guardZones],
      cpuGuardZones: this.simTime < this.cpu.aiGuardUntil ? [...this.cpu.guardZones] : [],
      movementAssist: this.playerMovementAssist,
      defenseAssist: this.playerDefenseAssist,
      playerAutoGuardZone:
        this.simTime <= this.playerAutoGuardUntil ? this.playerAutoGuardZone : null,
      playerHeadGuard: this.guardHeld,
      round: this.round,
      maxRounds: this.setup.roundsScheduled,
      clockSec: this.clockSec,
      playerHp: Math.round(this.player.hp),
      playerStamina: Math.round(this.player.stamina),
      playerGuard: Math.round(this.player.guard),
      playerCounterWindow: this.simTime <= this.player.counterWindowUntil,
      playerKnockdowns: this.player.knockdownsTotal,
      playerLeftArmFatigue: Math.round(this.player.fatigue.leftArmFatigue),
      playerRightArmFatigue: Math.round(this.player.fatigue.rightArmFatigue),
      playerLegFatigue: Math.round(this.player.fatigue.legFatigue),
      playerHeadDamage: Math.round(this.player.fatigue.headDamage),
      playerBodyDamage: Math.round(this.player.fatigue.bodyDamage),
      cpuHp: Math.round(this.cpu.hp),
      cpuStamina: Math.round(this.cpu.stamina),
      cpuGuard: Math.round(this.cpu.guard),
      cpuKnockdowns: this.cpu.knockdownsTotal,
      countNumber: this.countNumber,
      whoIsDown: this.whoIsDown,
      bannerText: this.bannerText,
      lastCallout: this.lastCallout,
      timelineEvents: [...this.timelineEvents],
      outcome: this.finishedResult,
    };
  }

  toMatchSubmission(): BoxingMatchResultSubmission | null {
    if (!this.finishedResult) return null;
    return {
      fighterId: this.setup.fighter.id,
      opponentName: this.setup.opponent.name,
      opponentStyle: this.setup.opponent.fightingStyle,
      opponentRating: this.setup.opponent.rating,
      mode: this.setup.mode,
      competitionFormat: this.setup.competitionFormat,
      outcome: this.finishedResult.outcome,
      method: this.finishedResult.method,
      endedRound: this.finishedResult.endedRound,
      endedTimeSec: this.finishedResult.endedTimeSec,
      roundsScheduled: this.setup.roundsScheduled,
      knockdownsScored: this.finishedResult.knockdownsScored,
      knockdownsSuffered: this.finishedResult.knockdownsSuffered,
      judgeScores: this.finishedResult.judgeScores,
      rounds: this.finishedResult.rounds,
    };
  }
}
