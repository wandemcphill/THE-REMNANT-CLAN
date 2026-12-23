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
  chooseAlternatingBasicPunch,
  findBestTargetTechniqueIndex,
  isBodyTargetZone,
  isUpperBodyZoneGuarded,
  resolveDirectionalGuardZone,
  type UpperBodyZone,
} from "./TargetingAssist";
import type { BoxingSoundEngine } from "./BoxingSoundEngine";
import { resolveGloveContact } from "./PunchCollision";
import type { BoxingImpactKind } from "../engine/BoxingImpactEffects";
export type { UpperBodyZone } from "./TargetingAssist";
import {
  applyPunchFatigue,
  computeArmPerformance,
  resolvePhysicalArm,
  createInitialFatigueState,
  recoverFatigueTick,
  type BoxerFatigueState,
  type StrikeArmRole,
} from "./BoxingFatigueSystem";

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
  | "technique_0"
  | "technique_1"
  | "technique_2";

export interface HudSnapshot {
  playerTargetZone: UpperBodyZone;
  cpuTargetZone: UpperBodyZone;
  playerGuardZones: UpperBodyZone[];
  cpuGuardZones: UpperBodyZone[];
  movementAssist: boolean;
  defenseAssist: boolean;
  playerAutoGuardZone: UpperBodyZone | null;
  playerHeadGuard: boolean;
  phase: "intro" | "fighting" | "knockdown" | "round_break" | "finished";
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
  invulnerableUntil: number;
  counterWindowUntil: number;
  fatigue: BoxerFatigueState;
  knockdownsTotal: number;
  knockdownsThisRound: number;
  currentClipName: string;
  currentAction: THREE.AnimationAction | null;
  lockedAnimUntil: number;
  roundThrown: number;
  roundLanded: number;
  roundKdsScored: number;
  aiNextThinkAt: number;
  aiStrafeDir: number;
  targetZone: UpperBodyZone;
  guardZones: UpperBodyZone[];
  aiGuardUntil: number;
  skillGuardZone: UpperBodyZone | null;
  skillGuardUntil: number;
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

  private simTime = 0;
  phase: HudSnapshot["phase"] = "intro";
  round = 1;
  clockSec: number;
  private phaseTimer = 2.4;
  private countNumber = 0;
  private whoIsDown: "player" | "cpu" | null = null;
  private bannerText = "RING WALK & TOUCH GLOVES";
  private lastCallout = "";
  private activeStrike: ActiveStrike | null = null;
  private bufferedPlayerAction: AttackActionKey | null = null;
  private bufferedPlayerActionExpiresAt = 0;
  private roundHistory: MatchRoundStats[] = [];
  private timelineEvents: MatchTimelineEvent[] = [];
  private nextEventId = 1;
  private finishedResult: HudSnapshot["outcome"] | undefined;
  private excitement = 0.25;

  // Live player movement/guard state
  moveInputX = 0;
  moveInputZ = 0;
  guardHeld = false;
  playerMovementAssist = true;
  private playerAutoAttackZone: UpperBodyZone | null = null;
  private nextAutoAttackAt = 0;
  private nextAutoAttackUsesLead = true;
  playerDefenseAssist = true;
  private playerAutoGuardForStrike: ActiveStrike | null = null;
  private playerAutoGuardZone: UpperBodyZone | null = null;
  private playerAutoGuardUntil = 0;

  constructor(params: {
    setup: BoxingBoutSetup;
    playerRig: LoadedFighterRig;
    cpuRig: LoadedFighterRig;
    clips: BoxingClipLibrary;
    sound: BoxingSoundEngine;
    ringSurfaceY: number;
    onCameraShake: (strength: number) => void;
    onImpact: (position: THREE.Vector3, kind: BoxingImpactKind) => void;
  }) {
    this.setup = params.setup;
    this.clips = params.clips;
    this.sound = params.sound;
    this.ringSurfaceY = params.ringSurfaceY;
    this.onCameraShake = params.onCameraShake;
    this.onImpact = params.onImpact;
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
      pos: new THREE.Vector3(-0.45, params.ringSurfaceY, 0.45),
      velocity: new THREE.Vector3(),
      impactVelocity: new THREE.Vector3(),
      yaw: 0,
      hp: 100,
      stamina: 100,
      guard: 100,
      busyUntil: 0,
      invulnerableUntil: 0,
      counterWindowUntil: 0,
      fatigue: createInitialFatigueState(),
      knockdownsTotal: 0,
      knockdownsThisRound: 0,
      currentClipName: "",
      currentAction: null,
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
      pos: new THREE.Vector3(0.45, params.ringSurfaceY, -0.45),
      velocity: new THREE.Vector3(),
      impactVelocity: new THREE.Vector3(),
      yaw: Math.PI,
      hp: 100,
      stamina: 100,
      guard: 100,
      busyUntil: 0,
      invulnerableUntil: 0,
      counterWindowUntil: 0,
      fatigue: createInitialFatigueState(),
      knockdownsTotal: 0,
      knockdownsThisRound: 0,
      currentClipName: "",
      currentAction: null,
      lockedAnimUntil: 0,
      roundThrown: 0,
      roundLanded: 0,
      roundKdsScored: 0,
      aiNextThinkAt: 0.6,
      aiStrafeDir: -1,
      targetZone: "face_right",
      guardZones: [],
      aiGuardUntil: 0,
      skillGuardZone: null,
      skillGuardUntil: 0,
    };

    this.player.rig.setRobeVisible(true);
    this.cpu.rig.setRobeVisible(true);
    this.playCue(this.player, resolveFighterClip(this.player.profile, "salute"), false);
    this.playCue(this.cpu, resolveFighterClip(this.cpu.profile, "salute"), false);
    this.clips.ensureShowcaseLoaded().catch(() => {});
    this.syncTransforms();
  }

  private playCue(sim: FighterSim, cue: ResolvedAnimationCue, forceRestart = true): void {
    const clip = this.clips.getClip(cue.descriptor.clipName, cue.mirrorForSouthpaw, cue.descriptor.mixamoClipName);
    if (!clip) return;
    if (!forceRestart && sim.currentClipName === clip.name && sim.currentAction?.isRunning()) {
      return;
    }

    const nextAction = sim.rig.mixer.clipAction(clip);
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setLoop(
      cue.descriptor.loop ? THREE.LoopRepeat : THREE.LoopOnce,
      cue.descriptor.loop ? Infinity : 1,
    );
    nextAction.clampWhenFinished = !cue.descriptor.loop;
    nextAction.timeScale = cue.descriptor.timeScale * (cue.descriptor.loop ? 1 : cue.handSpeedScalar);

    if (sim.currentAction && sim.currentAction !== nextAction) {
      sim.currentAction.crossFadeTo(nextAction, cue.descriptor.fadeSeconds, false);
    }
    nextAction.play();
    sim.currentAction = nextAction;
    sim.currentClipName = clip.name;
  }

  private syncTransforms(): void {
    const dx = this.cpu.pos.x - this.player.pos.x;
    const dz = this.cpu.pos.z - this.player.pos.z;
    this.player.yaw = Math.atan2(dx, dz);
    this.cpu.yaw = Math.atan2(-dx, -dz);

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
    this.phase = "fighting";
    this.bannerText = "ROUND 1 — BOX!";
    this.lastCallout = "Fight on!";
    this.sound.playBell(1);
    this.playCue(this.player, resolveFighterClip(this.player.profile, "idle"), true);
    this.playCue(this.cpu, resolveFighterClip(this.cpu.profile, "idle"), true);
  }

  setPlayerTargetZone(zone: UpperBodyZone): void {
    this.player.targetZone = zone;
  }

  setPlayerAutoAttackZone(zone: UpperBodyZone | null): void {
    this.playerAutoAttackZone = zone;
    this.nextAutoAttackAt = this.simTime;
    if (zone) this.player.targetZone = zone;
  }

  setPlayerGuardZone(zone: UpperBodyZone, guarding: boolean): void {
    const zones = new Set(this.player.guardZones);
    if (guarding) zones.add(zone);
    else zones.delete(zone);
    this.player.guardZones = [...zones];
  }

  setMovementAssist(enabled: boolean): void {
    this.playerMovementAssist = enabled;
  }

  setDefenseAssist(enabled: boolean): void {
    this.playerDefenseAssist = enabled;
  }

  setPlayerBodyGuard(held: boolean): void {
    this.setPlayerGuardZone("ribs_left", held);
    this.setPlayerGuardZone("solar_plexus", held);
    this.setPlayerGuardZone("ribs_right", held);
  }

  private chooseTargetedAttack(zone: UpperBodyZone): AttackActionKey {
    const bestSlot = findBestTargetTechniqueIndex({
      equippedTechniqueIds: this.player.profile.equippedTechniques,
      techniques: TECHNIQUE_CATALOG,
      targetZone: zone,
      power: this.player.attrs.power,
      combinationFlow: this.player.attrs.combinationFlow,
      stamina: this.player.stamina,
    });
    if (bestSlot !== null) return `technique_${bestSlot}` as AttackActionKey;
    const useLeadHand = this.nextAutoAttackUsesLead;
    this.nextAutoAttackUsesLead = !this.nextAutoAttackUsesLead;
    return chooseAlternatingBasicPunch(zone, useLeadHand);
  }

  private updatePlayerAutoAttack(): void {
    const zone = this.playerAutoAttackZone;
    if (!zone || this.phase !== "fighting" || this.guardHeld || this.player.guardZones.length > 0 ||
        this.simTime < this.nextAutoAttackAt || this.simTime < this.player.busyUntil || this.activeStrike) return;
    this.player.targetZone = zone;
    this.executeCombatCommand(this.player, this.cpu, this.chooseTargetedAttack(zone), zone);
    this.nextAutoAttackAt = this.simTime + 0.12;
  }

  triggerPlayerAction(action: AttackActionKey, targetZone?: UpperBodyZone): void {
    if (this.phase === "intro") {
      this.startRoundOne();
    }
    if (this.phase !== "fighting") return;
    if (this.simTime < this.player.busyUntil) {
      // Keep one short-lived input rather than silently dropping taps during punch recovery.
      this.bufferedPlayerAction = action;
      this.bufferedPlayerActionExpiresAt = this.simTime + 0.85;
      this.lastCallout = "INPUT QUEUED";
      return;
    }
    this.executeCombatCommand(this.player, this.cpu, action, targetZone);
  }

  private executeCombatCommand(
    actor: FighterSim,
    target: FighterSim,
    action: AttackActionKey,
    requestedZone: UpperBodyZone = actor.targetZone,
  ): void {
    let strikeTargetZone = requestedZone;
    actor.targetZone = strikeTargetZone;
    // Defensive slips / weaves
    if (action === "slip_left" || action === "slip_right" || action === "bob_weave") {
      if (actor.stamina < 6) return;
      actor.stamina = Math.max(0, actor.stamina - 7);
      actor.busyUntil = this.simTime + 0.42;
      actor.invulnerableUntil = this.simTime + 0.4;
      actor.lockedAnimUntil = this.simTime + 0.42;
      const state: CombatStateName =
        action === "slip_left"
          ? "slipping_left"
          : action === "slip_right"
            ? "slipping_right"
            : "bobbing";
      this.playCue(actor, resolveFighterClip(actor.profile, state, actor.attrs.handSpeed), true);
      this.sound.playWhoosh();
      return;
    }

    // Specialized Equipped Technique Mapping
    let attackState: CombatStateName = "attack_jab";
    let baseCost = 7;
    let baseDamage = 6.5;
    let staminaDamage = 4;
    let reach = 1.48;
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
        actor.busyUntil = this.simTime + 0.48;
        actor.invulnerableUntil = this.simTime + 0.44;
        actor.counterWindowUntil = this.simTime + 1.25;
        actor.lockedAnimUntil = this.simTime + 0.48;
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
        actor.skillGuardZone = zone;
        actor.skillGuardUntil = this.simTime + 0.48;
        this.playCue(actor, cue, true);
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
      reach = 1.62;
      isBody = isBody || attackState === "attack_body_left" || attackState === "attack_body_right" ||
        attackState === "attack_combo_body_long" || attackState === "attack_combo_body_medium" ||
        attackState === "attack_combo_body_short" || attackState === "attack_body_jab_long";
    } else if (action === "power_punch") {
      attackState = isBody ? "attack_body_right" : "attack_cross";
      baseCost = 17;
      baseDamage = 15.4;
      staminaDamage = 10.5;
      reach = 1.62;
    } else if (action === "jab") {
      attackState = "attack_jab";
      baseCost = 6;
      baseDamage = 5.5;
      staminaDamage = 3.5;
      reach = 1.56;
    } else if (action === "cross") {
      attackState = "attack_cross";
      baseCost = 10;
      baseDamage = 9.5;
      staminaDamage = 6;
      reach = 1.62;
    } else if (action === "hook_left") {
      attackState = "attack_hook_left";
      baseCost = 12;
      baseDamage = 11.2;
      staminaDamage = 7;
      reach = 1.44;
    } else if (action === "hook_right") {
      attackState = "attack_hook_right";
      baseCost = 12;
      baseDamage = 11.8;
      staminaDamage = 7.5;
      reach = 1.44;
    } else if (action === "uppercut_left") {
      attackState = "attack_uppercut_left";
      baseCost = 12;
      baseDamage = 11.8;
      staminaDamage = 7.5;
      reach = 1.38;
    } else if (action === "uppercut_right") {
      attackState = "attack_uppercut_right";
      baseCost = 13;
      baseDamage = 12.6;
      staminaDamage = 8;
      reach = 1.38;
    } else if (action === "body_hook_left") {
      attackState = "attack_body_left";
      baseCost = 11;
      baseDamage = 8.4;
      staminaDamage = 14.5;
      reach = 1.44;
      isBody = true;
    } else if (action === "body_hook_right") {
      attackState = "attack_body_right";
      baseCost = 11.5;
      baseDamage = 8.8;
      staminaDamage = 14.5;
      reach = 1.44;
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
      isBody = skillTargetsBody;
      if (skillTargetsBody && !isBodyTargetZone(strikeTargetZone)) {
        strikeTargetZone = "solar_plexus";
      } else if (!skillTargetsBody && isBodyTargetZone(strikeTargetZone)) {
        strikeTargetZone = "face_left";
      }
    } else if (isBody) {
      // The target map must match the animation: attacks aimed below the chest
      // line use a body strike, not a head punch with body-zone damage.
      if (action === "jab" || action === "hook_left" || action === "uppercut_left") {
        attackState = "attack_body_left";
      } else if (action === "cross" || action === "hook_right" || action === "uppercut_right") {
        attackState = "attack_body_right";
      }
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
      this.lastCallout = actor.side === "player" ? "Low Stamina — Catch your breath!" : "";
      return;
    }

    const strikeArm: StrikeArmRole =
      attackState === "attack_jab" ||
      attackState === "attack_hook_left" ||
      attackState === "attack_uppercut_left" ||
      attackState === "attack_body_left"
        ? "lead"
        : attackState === "attack_cross" ||
            attackState === "attack_hook_right" ||
            attackState === "attack_uppercut_right" ||
            attackState === "attack_body_right" ||
            attackState === "attack_overhand"
          ? "rear"
          : "both";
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
    const finalDamage = baseDamage * powerFactor * (isCounterBoosted ? 1.32 : 1.0);

    const attackerCue = resolveFighterClip(actor.profile, attackState, effectiveHandSpeed);
    if (preferredMixamoClipName) {
      attackerCue.descriptor = { ...attackerCue.descriptor, mixamoClipName: preferredMixamoClipName };
    }
    const attackerClip = this.clips.getClip(
      attackerCue.descriptor.clipName,
      attackerCue.mirrorForSouthpaw,
      attackerCue.descriptor.mixamoClipName,
    );
    const usingMixamoClip =
      !!attackerCue.descriptor.mixamoClipName &&
      attackerClip?.name === attackerCue.descriptor.mixamoClipName;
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

    const impactDelaySec = Math.max(0.12, pairing.impactDelayMs / 1000);
    const effectivePlaybackRate =
      pairing.attackerCue.descriptor.timeScale * pairing.attackerCue.handSpeedScalar;
    const recoverDuration = Math.max(
      0.36,
      Math.min(1.45, (clipDurationSec * 0.76) / Math.max(0.1, effectivePlaybackRate)),
    );

    actor.busyUntil = this.simTime + recoverDuration;
    actor.lockedAnimUntil = this.simTime + recoverDuration;
    this.playCue(actor, pairing.attackerCue, true);
    this.sound.playWhoosh();

    // Add a short lunge impulse; footwork remains available during recovery.
    const dirToTarget = new THREE.Vector3().subVectors(target.pos, actor.pos).setY(0).normalize();
    if (dirToTarget.lengthSq() > 0.01) actor.velocity.addScaledVector(dirToTarget, 0.46);

    this.activeStrike = {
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
    };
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
  private resolveActiveStrike(): void {
    const s = this.activeStrike;
    if (!s || s.resolved) return;
    s.resolved = true;
    this.activeStrike = null;

    const attacker = s.attackerSide === "player" ? this.player : this.cpu;
    const defender = s.attackerSide === "player" ? this.cpu : this.player;
    const dist = attacker.pos.distanceTo(defender.pos);

    // Broad range guard, followed by actual animated glove-to-anatomy contact.
    if (dist > s.reach + 0.34) {
      defender.counterWindowUntil = this.simTime + 0.95;
      return;
    }

    if (this.simTime <= defender.invulnerableUntil) {
      // Slipped / rolled cleanly! Open crisp counter-punch window
      defender.counterWindowUntil = this.simTime + 1.25;
      this.lastCallout =
        defender.side === "player" ? "CLEAN SLIP! COUNTER WINDOW OPEN" : "Opponent Slipped!";
      this.timelineEvents.push({
        id: this.nextEventId++,
        roundNumber: this.round,
        timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
        eventType: "clean_slip",
        actorCorner: defender.side === "player" ? "red" : "blue",
        summary: defender.side === "player" ? "Clean slip counter window" : "Opponent slipped shot",
      });
      this.sound.playWhoosh();
      return;
    }

    attacker.rig.root.updateWorldMatrix(true, true);
    defender.rig.root.updateWorldMatrix(true, true);
    const targetCollider = this.getTargetCollider(defender, s.targetZone);
    const gloveCenters = this.getStrikeGloveCenters(attacker, s.strikeArm);
    const contact = resolveGloveContact(
      gloveCenters,
      targetCollider.center,
      targetCollider.radius,
      0.145 * (1 - s.accuracyPenalty),
    );
    if (!contact.hit) {
      defender.counterWindowUntil = this.simTime + 0.95;
      this.lastCallout = attacker.side === "player" ? "PUNCH MISSED" : "";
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
      cpuGuardActive: defender.side !== "cpu" || this.simTime < defender.aiGuardUntil,
      skillGuardZone: defender.skillGuardZone,
      skillGuardActive: this.simTime < defender.skillGuardUntil,
    });

    const chinRes = 0.72 + ((100 - defender.attrs.chinResistance) / 100) * 0.45;
    const bodyRes = 0.72 + ((100 - defender.attrs.bodyDurability) / 100) * 0.45;
    const resMult = s.isBody ? bodyRes : chinRes;

    let outcomeCategory: StrikeOutcomeCategory = "clean_hit";
    let appliedDamage = s.damageBase * resMult;

    if (defenderIsGuarding) {
      outcomeCategory = "blocked";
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
      const blockLock = Math.max(0.22, Math.min(0.72, blockDuration * 0.72 / blockRate));
      defender.busyUntil = this.simTime + blockLock;
      defender.lockedAnimUntil = this.simTime + blockLock;
      this.playCue(defender, blockCue, true);
      this.sound.playImpact("blocked");
      this.onCameraShake(0.035);
      this.onImpact(new THREE.Vector3(contact.contactPoint.x, contact.contactPoint.y, contact.contactPoint.z), "blocked");
      this.applyImpactImpulse(attacker, defender, 0.18);
      this.excitement = Math.min(1, this.excitement + 0.12);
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
      } else if (appliedDamage >= 11.5 || s.isCounterBoosted) {
        outcomeCategory = "heavy_hit";
      } else if (appliedDamage < 6) {
        outcomeCategory = "light_hit";
      }

      if (outcomeCategory === "knockdown") {
        this.onImpact(new THREE.Vector3(contact.contactPoint.x, contact.contactPoint.y, contact.contactPoint.z), "knockdown");
        this.triggerKnockdown(defender, attacker);
        return;
      }

      this.onImpact(
        new THREE.Vector3(contact.contactPoint.x, contact.contactPoint.y, contact.contactPoint.z),
        outcomeCategory === "heavy_hit" ? "heavy" : "light",
      );
      this.sound.playImpact(outcomeCategory === "heavy_hit" ? "heavy" : "light");
      this.onCameraShake(outcomeCategory === "heavy_hit" ? 0.16 : 0.08);
      this.excitement = Math.min(1, this.excitement + 0.28);
      if (s.isCounterBoosted) {
        this.lastCallout =
          attacker.side === "player" ? "FLASH COUNTER SHOT!" : "Caught by CPU Counter!";
        this.timelineEvents.push({
          id: this.nextEventId++,
          roundNumber: this.round,
          timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
          eventType: "combo_exchange",
          actorCorner: attacker.side === "player" ? "red" : "blue",
          summary: attacker.side === "player" ? "Flash counter impact" : "Counter exchange landed",
        });
      } else if (s.isBody) {
        this.lastCallout = "Heavy Body Shot — Gas Tank Drained!";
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
      defender.busyUntil = this.simTime + 0.34;
      defender.lockedAnimUntil = this.simTime + 0.36;
      this.playCue(defender, pair.receiverCue, true);
    }
  }

  private triggerKnockdown(downed: FighterSim, scorer: FighterSim): void {
    downed.knockdownsTotal += 1;
    downed.knockdownsThisRound += 1;
    scorer.roundKdsScored += 1;
    this.timelineEvents.push({
      id: this.nextEventId++,
      roundNumber: this.round,
      timestampSec: Math.round(this.setup.roundDurationSec - this.clockSec),
      eventType: "knockdown",
      actorCorner: scorer.side === "player" ? "red" : "blue",
      summary: `${scorer.side === "player" ? this.setup.fighter.name : this.setup.opponent.name} scored knockdown`,
    });
    this.sound.playImpact("knockdown");
    this.onCameraShake(0.24);
    this.excitement = 1.0;

    this.playCue(downed, resolveFighterClip(downed.profile, "knocked_down"), true);
    this.playCue(scorer, resolveFighterClip(scorer.profile, "idle"), true);

    // Three-knockdown rule in same round = automatic TKO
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
    this.phaseTimer = 0.85;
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
      this.playCue(loser, resolveFighterClip(loser.profile, "idle_tired" as CombatStateName), true);
    }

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
    const incoming = this.activeStrike;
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

  private updateCpuAi(dt: number): void {
    const cpu = this.cpu;
    const pl = this.player;
    const isBusy = this.simTime < cpu.busyUntil;

    const toPl = new THREE.Vector3().subVectors(pl.pos, cpu.pos);
    const dist = toPl.length();
    const fwd = toPl.clone().normalize();
    const perp = new THREE.Vector3(-fwd.z, 0, fwd.x);

    const style = cpu.profile.fightingStyle;
    const preferredDist =
      style === "out_boxer" ? 1.52 : style === "swarmer" ? 1.08 : style === "slugger" ? 1.24 : 1.32;
    const moveSpeed = 1.65 + (cpu.attrs.footwork / 100) * 0.9;

    // Periodic AI tactical choice
    if (!isBusy && this.simTime >= cpu.aiNextThinkAt) {
      const reactionInterval = Math.max(0.32, 0.92 - (cpu.attrs.reflexVision / 100) * 0.45);
      cpu.aiNextThinkAt = this.simTime + reactionInterval * (0.8 + Math.random() * 0.5);
      if (Math.random() < 0.3) cpu.aiStrafeDir = -cpu.aiStrafeDir;

      // The CPU telegraphs its own intended upper-body target. It also reads
      // the player's held target and sometimes closes the matching guard zone.
      const aimZones: UpperBodyZone[] =
        style === "swarmer"
          ? ["ribs_left", "ribs_right", "solar_plexus", "face_left", "face_right"]
          : style === "slugger"
            ? ["face_left", "face_right", "ribs_left", "solar_plexus"]
            : ["face_left", "face_right", "ribs_left", "ribs_right"];
      cpu.targetZone = aimZones[Math.floor(Math.random() * aimZones.length)];
      if (this.playerAutoAttackZone && Math.random() < 0.28 + cpu.attrs.reflexVision / 210) {
        cpu.guardZones = [this.playerAutoAttackZone];
        cpu.aiGuardUntil = this.simTime + reactionInterval * 1.2;
      } else if (this.simTime >= cpu.aiGuardUntil) {
        cpu.guardZones = [];
      }

      const playerAttacking = this.activeStrike?.attackerSide === "player";
      if (playerAttacking && Math.random() < 0.35 + (cpu.attrs.evasionSlip / 300)) {
        const defMove: AttackActionKey =
          style === "swarmer" ? "bob_weave" : Math.random() < 0.5 ? "slip_left" : "slip_right";
        this.executeCombatCommand(cpu, pl, defMove);
        return;
      }

      if (dist <= 1.58 && cpu.stamina > 16) {
        const roll = Math.random();
        if (style === "out_boxer") {
          this.executeCombatCommand(cpu, pl, roll < 0.55 ? "jab" : roll < 0.85 ? "cross" : "hook_left");
        } else if (style === "slugger") {
          this.executeCombatCommand(
            cpu,
            pl,
            roll < 0.3 ? "jab" : roll < 0.65 ? "cross" : roll < 0.85 ? "uppercut_right" : "hook_right",
          );
        } else if (style === "swarmer") {
          this.executeCombatCommand(
            cpu,
            pl,
            roll < 0.35 ? "body_hook_left" : roll < 0.7 ? "hook_left" : "cross",
          );
        } else {
          this.executeCombatCommand(cpu, pl, roll < 0.45 ? "jab" : roll < 0.75 ? "cross" : "uppercut_right");
        }
        return;
      }
    }

    // Inertia-based ring positioning. Fighters retain a little footwork during recovery.
    let moveState: CombatStateName = cpu.stamina < 22 ? "low_stamina_idle" : "idle";
    const moveDirection = new THREE.Vector3();
    if (dist > preferredDist + 0.14) {
      moveDirection.copy(fwd);
      moveState = "moving_forward";
    } else if (dist < preferredDist - 0.24) {
      moveDirection.copy(fwd).negate().multiplyScalar(0.8);
      moveState = "moving_back";
    } else {
      moveDirection.copy(perp).multiplyScalar(cpu.aiStrafeDir * 0.6);
      moveState = cpu.aiStrafeDir > 0 ? "strafing_right" : "strafing_left";
    }

    const busyScale = isBusy ? 0.28 : 1;
    const desiredVelocity = moveDirection.multiplyScalar(moveSpeed * busyScale);
    cpu.velocity.lerp(desiredVelocity, 1 - Math.exp(-12 * dt));
    cpu.velocity.y = 0;
    cpu.pos.addScaledVector(cpu.velocity, dt);
    cpu.pos.addScaledVector(cpu.impactVelocity, dt);
    cpu.impactVelocity.multiplyScalar(Math.exp(-5.5 * dt));
    this.clampToRing(cpu.pos);

    if (!isBusy && this.simTime >= cpu.lockedAnimUntil) {
      this.playCue(cpu, resolveFighterClip(cpu.profile, moveState, cpu.attrs.handSpeed), false);
    }
  }
  private updatePlayerMovement(dt: number): void {
    const p = this.player;
    const c = this.cpu;
    const mag = Math.min(1, Math.hypot(this.moveInputX, this.moveInputZ));
    const guarding = this.guardHeld || p.guardZones.length > 0;
    const busy = this.simTime < p.busyUntil;

    const toCpu = new THREE.Vector3().subVectors(c.pos, p.pos).setY(0);
    const fwd = toCpu.lengthSq() > 1e-4 ? toCpu.normalize() : new THREE.Vector3(0, 0, -1);
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const desiredDirection = new THREE.Vector3();
    let assistedMoveState: CombatStateName | null = null;

    if (mag > 0.08) {
      const nx = THREE.MathUtils.clamp(this.moveInputX, -1, 1);
      const nz = THREE.MathUtils.clamp(this.moveInputZ, -1, 1);
      desiredDirection.addScaledVector(fwd, -nz);
      desiredDirection.addScaledVector(right, nx);
      if (desiredDirection.lengthSq() > 1) desiredDirection.normalize();
      desiredDirection.multiplyScalar(mag);
    } else if (this.playerMovementAssist && !guarding && !busy) {
      const style = p.profile.fightingStyle;
      const preferred = style === "out_boxer" ? 1.52 : style === "swarmer" ? 1.08 : style === "slugger" ? 1.24 : 1.32;
      const distance = p.pos.distanceTo(c.pos);
      if (distance > preferred + 0.16) {
        desiredDirection.copy(fwd);
        assistedMoveState = "moving_forward";
      } else if (distance < preferred - 0.2) {
        desiredDirection.copy(fwd).multiplyScalar(-0.8);
        assistedMoveState = "moving_back";
      } else {
        desiredDirection.copy(right).multiplyScalar(p.aiStrafeDir * 0.16);
        assistedMoveState = p.aiStrafeDir > 0 ? "strafing_right" : "strafing_left";
      }
    }

    const baseSpeed = (1.75 + (p.attrs.footwork / 100) * 0.95) * (guarding ? 0.62 : 1);
    const desiredSpeed = baseSpeed * (busy ? 0.34 : 1);
    const desiredVelocity = desiredDirection.multiplyScalar(desiredSpeed);
    const response = 1 - Math.exp(-(desiredDirection.lengthSq() > 1e-4 ? 14 : 10) * dt);
    p.velocity.lerp(desiredVelocity, response);
    p.velocity.y = 0;
    p.pos.addScaledVector(p.velocity, dt);
    p.pos.addScaledVector(p.impactVelocity, dt);
    p.impactVelocity.multiplyScalar(Math.exp(-5.5 * dt));

    // Resolve body-to-body spacing while preserving continuous movement.
    const separation = new THREE.Vector3().subVectors(c.pos, p.pos);
    separation.y = 0;
    const minSpacing = 0.82;
    if (separation.length() < minSpacing && separation.length() > 1e-4) {
      const push = (minSpacing - separation.length()) * 0.5;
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

    // Movement can continue under attack animations; do not replace those animations.
    if (!busy && this.simTime >= p.lockedAnimUntil) {
      if (guarding && p.guard > 12) {
        this.playCue(p, resolveFighterClip(p.profile, "guarding", p.attrs.handSpeed), false);
      } else if (mag > 0.12 || assistedMoveState) {
        const st: CombatStateName =
          mag > 0.12
            ? Math.abs(this.moveInputZ) >= Math.abs(this.moveInputX)
              ? this.moveInputZ < 0
                ? "moving_forward"
                : "moving_back"
              : this.moveInputX > 0
                ? "strafing_right"
                : "strafing_left"
            : assistedMoveState!;
        this.playCue(p, resolveFighterClip(p.profile, st, p.attrs.handSpeed), false);
      } else {
        this.playCue(p, resolveFighterClip(p.profile, p.stamina < 20 ? "low_stamina_idle" : "idle"), false);
      }
    }
  }
  update(dt: number): { excitement: number } {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.simTime += clampedDt;
    this.excitement = Math.max(0.2, this.excitement - clampedDt * 0.18);

    this.player.rig.mixer.update(clampedDt);
    this.cpu.rig.mixer.update(clampedDt);

    if (this.phase === "intro") {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) this.startRoundOne();
    } else if (this.phase === "knockdown") {
      this.phaseTimer -= clampedDt;
      if (this.phaseTimer <= 0) {
        this.countNumber += 1;
        this.phaseTimer = 0.92;
        const downed = this.whoIsDown === "player" ? this.player : this.cpu;
        const chin = downed.attrs.chinResistance;
        const standProb = 0.55 + (chin / 100) * 0.35 - downed.knockdownsTotal * 0.18;

        if (this.countNumber >= 6 && Math.random() < standProb) {
          downed.hp = Math.max(24, 34 - downed.knockdownsTotal * 5);
          downed.stamina = Math.max(35, downed.stamina + 20);
          this.playCue(downed, resolveFighterClip(downed.profile, "recovering_getup"), true);
          downed.busyUntil = this.simTime + 1.15;
          downed.lockedAnimUntil = this.simTime + 1.15;
          this.phase = "fighting";
          this.whoIsDown = null;
          this.bannerText = "BACK ON THEIR FEET — BOX ON!";
          this.sound.playBell(1);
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
        this.round += 1;
        this.clockSec = this.setup.roundDurationSec;
        for (const sim of [this.player, this.cpu]) {
          const rec = 0.65 + (sim.attrs.recoveryRate / 100) * 0.55;
          sim.hp = Math.min(100, sim.hp + 16 * rec);
          sim.stamina = Math.min(100, sim.stamina + 38 * rec);
          sim.guard = 100;
          sim.pos.set(sim.side === "player" ? -0.45 : 0.45, this.ringSurfaceY, sim.side === "player" ? 0.45 : -0.45);
          sim.velocity.set(0, 0, 0);
          sim.impactVelocity.set(0, 0, 0);
        }
        this.phase = "fighting";
        this.bannerText = `ROUND ${this.round} — BOX!`;
        this.sound.playBell(1);
      }
    } else if (this.phase === "fighting") {
      this.clockSec = Math.max(0, this.clockSec - clampedDt);

      // Stamina & guard recovery
      for (const sim of [this.player, this.cpu]) {
        const capScalar = 0.75 + (sim.attrs.staminaCapacity / 100) * 0.5;
        const playerIsHoldingGuard =
          sim.side === "player" && (this.guardHeld || sim.guardZones.length > 0);
        const recRate = (playerIsHoldingGuard ? 3.5 : 10.5) * capScalar;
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

      this.updatePlayerDefenseAssist();
      if (this.activeStrike && !this.activeStrike.resolved && this.simTime >= this.activeStrike.impactAtSec) {
        this.resolveActiveStrike();
      }

      if (this.bufferedPlayerAction && this.simTime >= this.player.busyUntil) {
        const queuedAction = this.bufferedPlayerAction;
        const isFresh = this.simTime <= this.bufferedPlayerActionExpiresAt;
        this.bufferedPlayerAction = null;
        if (isFresh) {
          this.lastCallout = "";
          this.executeCombatCommand(this.player, this.cpu, queuedAction);
        }
      }

      if (this.phase === "fighting") {
        this.updatePlayerMovement(clampedDt);
        this.updateCpuAi(clampedDt);
        this.updatePlayerAutoAttack();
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
    return { excitement: this.excitement };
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
