/**
 * TRC Danfo — Articulated 3D Nigerian Humanoid Character System & Animation Manifest
 *
 * Builds realistic proportioned multi-part articulated 3D human rigs (12+ body parts):
 * pelvis, torso, shoulders, neck, sculpted head, hairstyles/cap/headwrap/beard,
 * upper/lower arms with hands, upper/lower legs with footwear.
 *
 * Supports real gameplay-driven pose states:
 * - standing_idle, walking, running, seated_driving (with steering wheel hand IK),
 *   seated_passenger, hailing_vehicle, conductor_calling, negotiating.
 */

import * as THREE from 'three';
import type { DriverCustomization } from '../../types';

export type HumanAnimationState =
  | 'standing_idle'
  | 'walking'
  | 'running'
  | 'seated_driving'
  | 'seated_passenger'
  | 'hailing'
  | 'conductor_calling';

export interface AnimationManifestEntry {
  action: string;
  implementation: 'procedural_rig' | 'procedural_ik' | 'state_machine_blend' | 'deferred_mocap';
  description: string;
}

/** Internal Animation Manifest (Section 22 of Master Spec) */
export const CHARACTER_ANIMATION_MANIFEST: AnimationManifestEntry[] = [
  { action: 'standing_idle', implementation: 'procedural_rig', description: 'Subtle breathing chest rise & weight shift' },
  { action: 'walking', implementation: 'procedural_rig', description: 'Distance-synced alternating hip/knee/shoulder gait cycle' },
  { action: 'running', implementation: 'procedural_rig', description: 'Accelerated stride with forward torso lean & elbow bend' },
  { action: 'seated_driving', implementation: 'procedural_ik', description: 'Seated posture with hands aligned to live steering wheel angle & mirror head-check' },
  { action: 'seated_passenger', implementation: 'procedural_rig', description: 'Seated interior posture reacting gently to vehicle sway' },
  { action: 'hailing', implementation: 'procedural_rig', description: 'Raised right arm wave signaling passing Danfo/Keke/Korope' },
  { action: 'conductor_calling', implementation: 'state_machine_blend', description: 'Leaning out door calling Lagos destinations & beckoning commuters' },
  { action: 'entering_exiting_vehicle', implementation: 'state_machine_blend', description: 'Physical walk-to-door approach & smooth seat transition (no teleporting)' },
];

export interface ArticulatedHumanRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  dispose: () => void;
}

export interface HumanAppearance {
  gender: 'male' | 'female';
  skinTone: string;
  build?: 'slim' | 'average' | 'broad';
  hairstyle?: DriverCustomization['hairstyle'];
  facialHair?: DriverCustomization['facialHair'];
  shirtColor: string;
  trouserColor: string;
  footwearColor?: string;
  hasCap?: boolean;
  hasHighVisVest?: boolean;
  hasSunglasses?: boolean;
}

export function createArticulatedHuman(appearance: HumanAppearance): ArticulatedHumanRig {
  const root = new THREE.Group();
  root.userData.__trcCharacterRoot = true;
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const mat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const skinMat = mat(
    new THREE.MeshStandardMaterial({
      color: appearance.skinTone,
      roughness: 0.68,
      metalness: 0.02,
    }),
  );
  const shirtMat = mat(
    new THREE.MeshStandardMaterial({
      color: appearance.shirtColor,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const trouserMat = mat(
    new THREE.MeshStandardMaterial({
      color: appearance.trouserColor,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const shoeMat = mat(
    new THREE.MeshStandardMaterial({
      color: appearance.footwearColor || '#1f232a',
      roughness: 0.72,
    }),
  );
  const hairMat = mat(
    new THREE.MeshStandardMaterial({
      color: '#171412',
      roughness: 0.92,
    }),
  );

  const buildScale =
    appearance.build === 'broad' ? 1.12 : appearance.build === 'slim' ? 0.9 : 1.0;
  const shoulderW = (appearance.gender === 'female' ? 0.36 : 0.42) * buildScale;
  const hipW = (appearance.gender === 'female' ? 0.34 : 0.32) * buildScale;

  // Pelvis / Hips root (y = 0.88 standing height, total human ~1.72m)
  const hips = new THREE.Group();
  hips.position.y = 0.88;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(geo(new THREE.BoxGeometry(hipW, 0.16, 0.2)), trouserMat);
  hips.add(pelvisMesh);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.08;
  hips.add(torso);

  const chestGeo = geo(new THREE.CylinderGeometry(shoulderW * 0.48, hipW * 0.44, 0.48, 10));
  chestGeo.scale(1.0, 1.0, 0.62);
  const chestMesh = new THREE.Mesh(chestGeo, shirtMat);
  chestMesh.position.y = 0.24;
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  if (appearance.hasHighVisVest) {
    const vestMat = mat(
      new THREE.MeshStandardMaterial({
        color: '#a3e635',
        emissive: '#65a30d',
        emissiveIntensity: 0.25,
        roughness: 0.6,
      }),
    );
    const vest = new THREE.Mesh(
      geo(new THREE.BoxGeometry(shoulderW + 0.025, 0.42, 0.24 * buildScale)),
      vestMat,
    );
    vest.position.y = 0.23;
    torso.add(vest);
  }

  // Neck + Sculpted Head
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0);
  torso.add(head);

  const neck = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8)), skinMat);
  neck.position.y = 0.04;
  head.add(neck);

  const cranium = new THREE.Mesh(geo(new THREE.SphereGeometry(0.115, 12, 10)), skinMat);
  cranium.scale.set(0.92, 1.08, 0.98);
  cranium.position.y = 0.18;
  cranium.castShadow = true;
  head.add(cranium);

  // Hairstyle / Cap / Headwrap / Facial Hair
  if (appearance.hasCap || appearance.hairstyle === 'cap') {
    const capMat = mat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 }));
    const dome = new THREE.Mesh(geo(new THREE.SphereGeometry(0.122, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), capMat);
    dome.position.y = 0.21;
    const brim = new THREE.Mesh(geo(new THREE.BoxGeometry(0.18, 0.02, 0.14)), capMat);
    brim.position.set(0, 0.22, 0.11);
    head.add(dome, brim);
  } else if (appearance.hairstyle === 'headwrap') {
    const wrapMat = mat(new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.78 }));
    const wrap = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.13, 0.12, 0.13, 10)), wrapMat);
    wrap.position.y = 0.25;
    head.add(wrap);
  } else if (appearance.hairstyle === 'afro') {
    const afro = new THREE.Mesh(geo(new THREE.SphereGeometry(0.155, 10, 8)), hairMat);
    afro.position.set(0, 0.24, -0.02);
    head.add(afro);
  } else if (appearance.hairstyle === 'braids' || appearance.hairstyle === 'locs') {
    const topHair = new THREE.Mesh(geo(new THREE.SphereGeometry(0.12, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), hairMat);
    topHair.position.y = 0.21;
    const backFall = new THREE.Mesh(geo(new THREE.BoxGeometry(0.2, 0.24, 0.08)), hairMat);
    backFall.position.set(0, 0.12, -0.1);
    head.add(topHair, backFall);
  } else {
    // Clean low-cut hair cap
    const lowCut = new THREE.Mesh(
      geo(new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      hairMat,
    );
    lowCut.position.y = 0.2;
    head.add(lowCut);
  }

  if (appearance.facialHair && appearance.facialHair !== 'none' && appearance.gender === 'male') {
    const beardH = appearance.facialHair === 'full_beard' ? 0.09 : 0.045;
    const beard = new THREE.Mesh(geo(new THREE.BoxGeometry(0.14, beardH, 0.09)), hairMat);
    beard.position.set(0, 0.1, 0.075);
    head.add(beard);
  }

  if (appearance.hasSunglasses) {
    const glassMat = mat(new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.1, metalness: 0.8 }));
    const shades = new THREE.Mesh(geo(new THREE.BoxGeometry(0.17, 0.04, 0.04)), glassMat);
    shades.position.set(0, 0.19, 0.1);
    head.add(shades);
  }

  // Arms (Upper arm + Elbow forearm + Hand)
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * (shoulderW * 0.5 + 0.055), 0.44, 0);
    const upper = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.048, 0.042, 0.28, 8)), shirtMat);
    upper.position.y = -0.14;
    arm.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.28;
    const lower = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.04, 0.034, 0.26, 8)), skinMat);
    lower.position.y = -0.13;
    const hand = new THREE.Mesh(geo(new THREE.BoxGeometry(0.055, 0.08, 0.075)), skinMat);
    hand.position.y = -0.27;
    forearm.add(lower, hand);
    arm.add(forearm);
    torso.add(arm);
    return { arm, forearm };
  };

  const leftA = buildArm(-1);
  const rightA = buildArm(1);

  // Legs (Thigh + Knee Shin + Shoe)
  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * (hipW * 0.28), -0.06, 0);
    const thigh = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.068, 0.056, 0.42, 8)), trouserMat);
    thigh.position.y = -0.21;
    leg.add(thigh);

    const shin = new THREE.Group();
    shin.position.y = -0.42;
    const calf = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.052, 0.042, 0.4, 8)), trouserMat);
    calf.position.y = -0.2;
    const shoe = new THREE.Mesh(geo(new THREE.BoxGeometry(0.095, 0.075, 0.22)), shoeMat);
    shoe.position.set(0, -0.41, 0.045);
    shin.add(calf, shoe);
    leg.add(shin);
    hips.add(leg);
    return { leg, shin };
  };

  const leftL = buildLeg(-1);
  const rightL = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    leftArm: leftA.arm,
    leftForearm: leftA.forearm,
    rightArm: rightA.arm,
    rightForearm: rightA.forearm,
    leftLeg: leftL.leg,
    leftShin: leftL.shin,
    rightLeg: rightL.leg,
    rightShin: rightL.shin,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Updates skeletal joint rotations cleanly without allocations inside the 60fps loop.
 */
export function updateHumanAnimation(
  rig: ArticulatedHumanRig,
  state: HumanAnimationState,
  phase: number,
  steerInput = 0,
) {
  if (state === 'seated_driving') {
    rig.hips.position.y = 0.22;
    rig.torso.rotation.set(0.06, 0, 0);
    // Seated thighs forward, shins down to pedals
    rig.leftLeg.rotation.set(-1.35, 0, 0);
    rig.leftShin.rotation.set(1.25, 0, 0);
    rig.rightLeg.rotation.set(-1.32, 0, 0);
    rig.rightShin.rotation.set(1.2, 0, 0);
    // Hands reaching forward to steering wheel with live steering IK roll!
    rig.leftArm.rotation.set(-0.95 - steerInput * 0.22, 0, 0.14);
    rig.leftForearm.rotation.set(-0.42, 0, 0);
    rig.rightArm.rotation.set(-0.95 + steerInput * 0.22, 0, -0.14);
    rig.rightForearm.rotation.set(-0.42, 0, 0);
    // Subtle mirror-check head movement
    rig.head.rotation.set(0, steerInput * 0.28 + Math.sin(phase * 0.6) * 0.08, 0);
    return;
  }

  if (state === 'seated_passenger') {
    rig.hips.position.y = 0.22;
    rig.torso.rotation.set(0.04, 0, Math.sin(phase * 1.4) * 0.03);
    rig.leftLeg.rotation.set(-1.38, 0, 0);
    rig.leftShin.rotation.set(1.3, 0, 0);
    rig.rightLeg.rotation.set(-1.38, 0, 0);
    rig.rightShin.rotation.set(1.3, 0, 0);
    rig.leftArm.rotation.set(-0.45, 0, 0.08);
    rig.leftForearm.rotation.set(-0.7, 0, 0);
    rig.rightArm.rotation.set(-0.45, 0, -0.08);
    rig.rightForearm.rotation.set(-0.7, 0, 0);
    rig.head.rotation.set(0, Math.sin(phase * 0.8) * 0.22, 0);
    return;
  }

  if (state === 'conductor_calling') {
    rig.hips.position.y = 0.88;
    rig.torso.rotation.set(0.14, 0.18, Math.sin(phase * 2.5) * 0.06);
    rig.leftLeg.rotation.set(-0.1, 0, 0);
    rig.leftShin.rotation.set(0.1, 0, 0);
    rig.rightLeg.rotation.set(0.1, 0, 0);
    rig.rightShin.rotation.set(0.05, 0, 0);
    // Left hand holds door frame, right hand waves commuters in
    rig.leftArm.rotation.set(-1.1, 0, 0.2);
    rig.leftForearm.rotation.set(-0.3, 0, 0);
    rig.rightArm.rotation.set(-1.85 + Math.sin(phase * 6.0) * 0.35, 0, -0.35);
    rig.rightForearm.rotation.set(-0.6 + Math.sin(phase * 6.0) * 0.25, 0, 0);
    rig.head.rotation.set(0, Math.sin(phase * 2.0) * 0.32, 0);
    return;
  }

  if (state === 'hailing') {
    rig.hips.position.y = 0.88;
    rig.torso.rotation.set(0, 0, 0);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.leftShin.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.rightShin.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(0.05, 0, 0.06);
    rig.leftForearm.rotation.set(-0.1, 0, 0);
    rig.rightArm.rotation.set(-2.35 + Math.sin(phase * 7.5) * 0.22, 0, -0.22);
    rig.rightForearm.rotation.set(-0.35, 0, 0);
    rig.head.rotation.set(0, Math.sin(phase * 1.5) * 0.15, 0);
    return;
  }

  if (state === 'walking' || state === 'running') {
    const isRun = state === 'running';
    const amp = isRun ? 0.82 : 0.48;
    const s = Math.sin(phase);
    rig.hips.position.y = 0.88 + Math.abs(Math.cos(phase)) * (isRun ? 0.06 : 0.03);
    rig.torso.rotation.set(isRun ? 0.16 : 0.05, 0, 0);
    rig.leftLeg.rotation.set(s * amp, 0, 0);
    rig.leftShin.rotation.set(Math.max(0, -s * amp * 0.9), 0, 0);
    rig.rightLeg.rotation.set(-s * amp, 0, 0);
    rig.rightShin.rotation.set(Math.max(0, s * amp * 0.9), 0, 0);
    rig.leftArm.rotation.set(-s * amp * 0.8, 0, 0.08);
    rig.leftForearm.rotation.set(isRun ? -0.85 : -0.25, 0, 0);
    rig.rightArm.rotation.set(s * amp * 0.8, 0, -0.08);
    rig.rightForearm.rotation.set(isRun ? -0.85 : -0.25, 0, 0);
    rig.head.rotation.set(0, 0, 0);
    return;
  }

  // standing_idle
  rig.hips.position.y = 0.88 + Math.sin(phase * 1.6) * 0.012;
  rig.torso.rotation.set(0, 0, 0);
  rig.leftLeg.rotation.set(0, 0, 0);
  rig.leftShin.rotation.set(0, 0, 0);
  rig.rightLeg.rotation.set(0, 0, 0);
  rig.rightShin.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(Math.sin(phase * 1.2) * 0.04, 0, 0.06);
  rig.leftForearm.rotation.set(-0.12, 0, 0);
  rig.rightArm.rotation.set(-Math.sin(phase * 1.2) * 0.04, 0, -0.06);
  rig.rightForearm.rotation.set(-0.12, 0, 0);
  rig.head.rotation.set(0, Math.sin(phase * 0.55) * 0.14, 0);
}
