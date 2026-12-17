/**
 * TRC ARENA — PENALTY CLASH
 * Deterministic Shot Trajectory & Demonstration Fixtures (NO Math.random())
 * Supports all 7 Run-Up Styles, 6 Shot Techniques (Panenka, Power, Placed, Low Driven, Finesse, Delayed Chip),
 * Left/Right footedness, and default 5-shooter + 1-goalkeeper rosters.
 */

import {
  type AuthorisedRevealPayload,
  type BallTrajectorySpec,
  type CharacterAppearance,
  type DominantFoot,
  type GoalkeeperDiveConfig,
  type GoalkeeperDiveDirection,
  type GoalkeeperDiveHeight,
  type OfficialOutcome,
  type PenaltyClashData,
  type PenaltyZone,
  type PlayerIdentity,
  type RunUpStyle,
  type ShotTechnique,
  type TeamRoster,
  type Vec3Tuple,
  GOAL_DIMENSIONS,
  RUN_UP_STYLE_META,
  SHOT_TECHNIQUE_META,
  getZoneMetadata,
} from '../types';

export const DEFAULT_USER_ROSTER: TeamRoster = {
  teamId: 'trc-user-squad',
  teamName: 'TRC VANGUARD',
  orderMode: 'fixed_rotation',
  designatedShooterId: 'shooter-1',
  shooters: [
    {
      id: 'shooter-1',
      displayName: 'Tunde Adeyemi',
      shortTag: 'ADE',
      squadNumber: 9,
      skinToneHex: '#54311D',
      hairHex: '#15110E',
      heightCm: 182,
      shirtHex: '#1A2B52',
      shortsHex: '#111520',
      socksHex: '#F5C542',
      bootsHex: '#1C1F26',
      dominantFoot: 'right',
      runUpStyle: 'classic',
      shotTechnique: 'placed',
    },
    {
      id: 'shooter-2',
      displayName: 'Kola Balogun',
      shortTag: 'BAL',
      squadNumber: 10,
      skinToneHex: '#3B2214',
      hairHex: '#110E0C',
      heightCm: 176,
      shirtHex: '#1A2B52',
      shortsHex: '#111520',
      socksHex: '#F5C542',
      bootsHex: '#C82333',
      dominantFoot: 'left',
      runUpStyle: 'stutter_step',
      shotTechnique: 'finesse',
    },
    {
      id: 'shooter-3',
      displayName: 'Michael Obi',
      shortTag: 'OBI',
      squadNumber: 7,
      skinToneHex: '#73462A',
      hairHex: '#1B1510',
      heightCm: 186,
      shirtHex: '#1A2B52',
      shortsHex: '#111520',
      socksHex: '#F5C542',
      bootsHex: '#F5C542',
      dominantFoot: 'right',
      runUpStyle: 'long_accelerating',
      shotTechnique: 'power',
    },
    {
      id: 'shooter-4',
      displayName: 'Daniel Eze',
      shortTag: 'EZE',
      squadNumber: 11,
      skinToneHex: '#9A6340',
      hairHex: '#201712',
      heightCm: 174,
      shirtHex: '#1A2B52',
      shortsHex: '#111520',
      socksHex: '#F5C542',
      bootsHex: '#2CEAA3',
      dominantFoot: 'left',
      runUpStyle: 'slow_deliberate',
      shotTechnique: 'panenka',
    },
    {
      id: 'shooter-5',
      displayName: 'Victor Musa',
      shortTag: 'MUS',
      squadNumber: 14,
      skinToneHex: '#54311D',
      hairHex: '#14100E',
      heightCm: 189,
      shirtHex: '#1A2B52',
      shortsHex: '#111520',
      socksHex: '#F5C542',
      bootsHex: '#F4F6FA',
      dominantFoot: 'right',
      runUpStyle: 'angled',
      shotTechnique: 'low_driven',
    },
  ],
  goalkeeper: {
    id: 'keeper-1',
    displayName: 'Emmanuel Okafor',
    shortTag: 'OKA',
    squadNumber: 1,
    skinToneHex: '#54311D',
    hairHex: '#14100E',
    heightCm: 193,
    shirtHex: '#0F7A57',
    shortsHex: '#0D1715',
    socksHex: '#0F7A57',
    bootsHex: '#191D24',
    gloveHex: '#F4F7FA',
    dominantFoot: 'right',
    runUpStyle: 'classic',
    shotTechnique: 'power',
  },
};

export const DEFAULT_AI_ROSTER: TeamRoster = {
  teamId: 'trc-ai-squad',
  teamName: 'LAGOS ROYALS AI',
  orderMode: 'fixed_rotation',
  designatedShooterId: 'ai-shooter-1',
  shooters: [
    {
      id: 'ai-shooter-1',
      displayName: 'Sadiq Bello',
      shortTag: 'BEL',
      squadNumber: 9,
      skinToneHex: '#73462A',
      hairHex: '#16110E',
      heightCm: 184,
      shirtHex: '#A6202E',
      shortsHex: '#1A1316',
      socksHex: '#A6202E',
      bootsHex: '#171920',
      dominantFoot: 'right',
      runUpStyle: 'classic',
      shotTechnique: 'power',
    },
    {
      id: 'ai-shooter-2',
      displayName: 'Chidi Nwachukwu',
      shortTag: 'NWA',
      squadNumber: 8,
      skinToneHex: '#3B2214',
      hairHex: '#120E0C',
      heightCm: 178,
      shirtHex: '#A6202E',
      shortsHex: '#1A1316',
      socksHex: '#A6202E',
      bootsHex: '#F5C542',
      dominantFoot: 'left',
      runUpStyle: 'angled',
      shotTechnique: 'finesse',
    },
    {
      id: 'ai-shooter-3',
      displayName: 'Ibrahim Sule',
      shortTag: 'SUL',
      squadNumber: 19,
      skinToneHex: '#9A6340',
      hairHex: '#1A1310',
      heightCm: 188,
      shirtHex: '#A6202E',
      shortsHex: '#1A1316',
      socksHex: '#A6202E',
      bootsHex: '#171920',
      dominantFoot: 'right',
      runUpStyle: 'stop_and_go',
      shotTechnique: 'placed',
    },
    {
      id: 'ai-shooter-4',
      displayName: 'Femi Adebayo',
      shortTag: 'ADB',
      squadNumber: 20,
      skinToneHex: '#54311D',
      hairHex: '#14100D',
      heightCm: 175,
      shirtHex: '#A6202E',
      shortsHex: '#1A1316',
      socksHex: '#A6202E',
      bootsHex: '#F4F6FA',
      dominantFoot: 'left',
      runUpStyle: 'short_quick',
      shotTechnique: 'low_driven',
    },
    {
      id: 'ai-shooter-5',
      displayName: 'Yusuf Garba',
      shortTag: 'GAR',
      squadNumber: 22,
      skinToneHex: '#C18A62',
      hairHex: '#231A13',
      heightCm: 181,
      shirtHex: '#A6202E',
      shortsHex: '#1A1316',
      socksHex: '#A6202E',
      bootsHex: '#171920',
      dominantFoot: 'right',
      runUpStyle: 'slow_deliberate',
      shotTechnique: 'panenka',
    },
  ],
  goalkeeper: {
    id: 'ai-keeper-1',
    displayName: 'Babatunde Lawal',
    shortTag: 'LAW',
    squadNumber: 1,
    skinToneHex: '#3B2214',
    hairHex: '#120E0C',
    heightCm: 192,
    shirtHex: '#D19A1B',
    shortsHex: '#17181E',
    socksHex: '#D19A1B',
    bootsHex: '#181A22',
    gloveHex: '#1C2230',
    dominantFoot: 'right',
    runUpStyle: 'classic',
    shotTechnique: 'power',
  },
};

export function appearanceToIdentity(a: CharacterAppearance): PlayerIdentity {
  return {
    id: a.id,
    displayName: a.displayName,
    shortTag: a.shortTag,
    squadNumber: a.squadNumber,
    accentHex: a.shirtHex,
    kitPrimaryHex: a.shirtHex,
    kitSecondaryHex: a.socksHex,
    appearance: a,
  };
}

export const DEMO_SHOOTER: PlayerIdentity = appearanceToIdentity(DEFAULT_USER_ROSTER.shooters[0]);
export const DEMO_GOALKEEPER: PlayerIdentity = appearanceToIdentity(DEFAULT_USER_ROSTER.goalkeeper);

function zoneToDiveDirection(zone: PenaltyZone): GoalkeeperDiveDirection {
  const col = getZoneMetadata(zone).col;
  if (col === 0) return 'left';
  if (col === 2) return 'right';
  return 'center';
}

function zoneToDiveHeight(zone: PenaltyZone): GoalkeeperDiveHeight {
  const row = getZoneMetadata(zone).row;
  if (row === 0) return 'high';
  if (row === 2) return 'low';
  return 'mid';
}

export function buildDeterministicRevealPayload(params: {
  revealId: string;
  shooterZone: PenaltyZone;
  goalkeeperZone: PenaltyZone;
  officialOutcome: OfficialOutcome;
  dominantFoot?: DominantFoot;
  runUpStyle?: RunUpStyle;
  shotTechnique?: ShotTechnique;
}): AuthorisedRevealPayload {
  const {
    revealId,
    shooterZone,
    goalkeeperZone,
    officialOutcome,
    dominantFoot = 'right',
    runUpStyle = 'classic',
    shotTechnique = 'placed',
  } = params;

  const shotMeta = getZoneMetadata(shooterZone);
  const techMeta = SHOT_TECHNIQUE_META[shotTechnique];
  const runMeta = RUN_UP_STYLE_META[runUpStyle];

  const spot: Vec3Tuple = { x: 0, y: GOAL_DIMENSIONS.ballRadius, z: GOAL_DIMENSIONS.penaltySpotZ };
  const goalPlaneTarget: Vec3Tuple = {
    x: shotMeta.worldCenter.x,
    y: shotTechnique === 'low_driven' ? Math.min(0.65, shotMeta.worldCenter.y) : shotMeta.worldCenter.y,
    z: officialOutcome === 'GOAL' ? -1.42 : 0.48,
  };

  // Footedness & technique curl
  const naturalCurveSign = dominantFoot === 'right' ? -1 : 1;
  const zoneSign = shotMeta.col === 0 ? -1 : shotMeta.col === 2 ? 1 : naturalCurveSign * 0.35;
  const curveMeters = 0.55 * techMeta.curveFactor * (shotTechnique === 'finesse' ? naturalCurveSign : zoneSign);

  // Technique-differentiated arc lift (Panenka & Delayed Chip produce unmistakable high lofted arc!)
  const rowLift = shotMeta.row === 0 ? 0.36 : shotMeta.row === 1 ? 0.22 : 0.1;
  const peakBoost = techMeta.arcLiftMeters + rowLift * 0.5;

  const mid1: Vec3Tuple = {
    x: spot.x + (goalPlaneTarget.x - spot.x) * 0.36 + curveMeters * 0.72,
    y: spot.y + (goalPlaneTarget.y - spot.y) * 0.52 + peakBoost,
    z: spot.z + (goalPlaneTarget.z - spot.z) * 0.36,
  };

  const mid2: Vec3Tuple = {
    x: spot.x + (goalPlaneTarget.x - spot.x) * 0.72 + curveMeters * 0.42,
    y: spot.y + (goalPlaneTarget.y - spot.y) * 0.86 + peakBoost * (shotTechnique === 'panenka' ? 0.75 : 0.38),
    z: spot.z + (goalPlaneTarget.z - spot.z) * 0.72,
  };

  const waypoints: Vec3Tuple[] = [spot, mid1, mid2, goalPlaneTarget];

  let postImpactWaypoints: Vec3Tuple[];
  if (officialOutcome === 'GOAL') {
    postImpactWaypoints = [
      goalPlaneTarget,
      { x: goalPlaneTarget.x * 0.92, y: Math.max(0.32, goalPlaneTarget.y * 0.45), z: -1.68 },
      { x: goalPlaneTarget.x * 0.84, y: GOAL_DIMENSIONS.ballRadius, z: -1.15 },
      { x: goalPlaneTarget.x * 0.78, y: GOAL_DIMENSIONS.ballRadius, z: -0.72 },
    ];
  } else {
    const deflectX = goalPlaneTarget.x >= 0 ? goalPlaneTarget.x + 2.35 : goalPlaneTarget.x - 2.35;
    postImpactWaypoints = [
      goalPlaneTarget,
      { x: (goalPlaneTarget.x + deflectX) * 0.55, y: Math.max(0.9, goalPlaneTarget.y + 0.55), z: 2.35 },
      { x: deflectX * 0.92, y: GOAL_DIMENSIONS.ballRadius, z: 4.4 },
      { x: deflectX * 1.15, y: 0.42, z: 5.8 },
      { x: deflectX * 1.3, y: GOAL_DIMENSIONS.ballRadius, z: 7.0 },
    ];
  }

  const flightDurationSec =
    officialOutcome === 'GOAL' ? techMeta.flightDurationSec : Math.max(0.4, techMeta.flightDurationSec * 0.88);

  const ballTrajectory: BallTrajectorySpec = {
    waypoints,
    postImpactWaypoints,
    flightDurationSec,
    postImpactDurationSec: officialOutcome === 'GOAL' ? 0.95 : 1.15,
    spin: {
      axisX: shotTechnique === 'panenka' ? 14 : shotMeta.row === 0 ? -24 : -18,
      axisY: (curveMeters >= 0 ? 1 : -1) * (shotTechnique === 'finesse' ? 32 : 20),
      axisZ: (curveMeters >= 0 ? -1 : 1) * 8,
      curveMeters,
    },
  };

  const diveZone = officialOutcome === 'SAVE' ? shooterZone : goalkeeperZone;
  const diveMeta = getZoneMetadata(diveZone);
  const direction = zoneToDiveDirection(diveZone);
  const height = zoneToDiveHeight(diveZone);

  const reachTarget: Vec3Tuple =
    officialOutcome === 'SAVE'
      ? { x: goalPlaneTarget.x, y: goalPlaneTarget.y, z: 0.48 }
      : {
          x: diveMeta.worldCenter.x * (diveZone === shooterZone ? 0.78 : 0.96),
          y: Math.max(0.45, diveMeta.worldCenter.y * (diveZone === shooterZone ? 0.8 : 0.95)),
          z: 0.35,
        };

  const goalkeeperDive: GoalkeeperDiveConfig = {
    direction,
    height,
    reachTarget,
    reactionDelaySec: officialOutcome === 'SAVE' ? 0.04 : 0.14,
    diveDurationSec: officialOutcome === 'SAVE' ? 0.48 : 0.58,
    recoveryDurationSec: 0.85,
    lateralDistanceMeters: direction === 'center' ? 0.18 : Math.min(2.55, Math.abs(reachTarget.x) * 0.88),
    peakLiftMeters: height === 'high' ? 0.68 : height === 'mid' ? 0.42 : 0.16,
  };

  const dx = goalPlaneTarget.x - mid2.x;
  const dy = goalPlaneTarget.y - mid2.y;
  const dz = goalPlaneTarget.z - mid2.z;
  const len = Math.hypot(dx, dy, dz) || 1;

  return {
    revealId,
    revealedShooterZone: shooterZone,
    revealedGoalkeeperZone: goalkeeperZone,
    officialOutcome,
    dominantFoot,
    runUpStyle,
    shotTechnique,
    ballTrajectory,
    goalkeeperDive,
    impact: {
      position: goalPlaneTarget,
      direction: { x: dx / len, y: dy / len, z: dz / len },
      intensity: shotTechnique === 'power' ? 1.75 : shotTechnique === 'panenka' ? 0.85 : 1.35,
      deformsNet: officialOutcome === 'GOAL',
      gloveContact: officialOutcome === 'SAVE',
    },
    timing: {
      approachDurationSec: runMeta.durationSec,
      kickSwingDurationSec: shotTechnique === 'panenka' ? 0.38 : 0.3,
      postImpactHoldSec: 1.25,
    },
  };
}

export const FIXTURE_A_GOAL_REVEAL: AuthorisedRevealPayload = buildDeterministicRevealPayload({
  revealId: 'fixture-a-goal-tr-vs-bl',
  shooterZone: 2,
  goalkeeperZone: 6,
  officialOutcome: 'GOAL',
  dominantFoot: 'right',
  runUpStyle: 'classic',
  shotTechnique: 'placed',
});

export const FIXTURE_B_SAVE_REVEAL: AuthorisedRevealPayload = buildDeterministicRevealPayload({
  revealId: 'fixture-b-save-ml-vs-ml',
  shooterZone: 3,
  goalkeeperZone: 3,
  officialOutcome: 'SAVE',
  dominantFoot: 'right',
  runUpStyle: 'classic',
  shotTechnique: 'power',
});

export function createInitialDemoData(): PenaltyClashData {
  return {
    matchId: 'TRC-ARENA-PC-001',
    roundLabel: 'PENALTY CLASH · ROUND 1',
    shooter: DEMO_SHOOTER,
    goalkeeper: DEMO_GOALKEEPER,
    participantRole: 'shooter',
    localSelectedZone: null,
    shooterLocked: false,
    goalkeeperLocked: false,
    statusBannerText: 'SELECT TARGET ZONE',
    countdownSeconds: 15,
    environment: { timeOfDay: 'night', season: 'summer' },
    ballSkin: 'black_white',
    scoreSummary: null,
    ceremony: null,
    revealAuthorised: false,
    reveal: null,
    replay: {
      replayTriggerId: 0,
      playbackRate: 1.0,
      requestedCamera: null,
    },
  };
}
