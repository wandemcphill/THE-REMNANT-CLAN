import * as THREE from 'three';
import { AraDriveClipId, CharacterPose } from '../contracts/types';
import type { JapaCharacterController } from './araCharacterBridge';

export interface HumanAppearance {
  skinTone: number;
  hairColor: number;
  hairStyle: 'short' | 'afro' | 'bob' | 'tied';
  topColor: number;
  bottomColor: number;
  shoeColor?: number;
}

export interface ArticulatedHumanRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  forearmL: THREE.Group;
  armR: THREE.Group;
  forearmR: THREE.Group;
  thighL: THREE.Group;
  calfL: THREE.Group;
  thighR: THREE.Group;
  calfR: THREE.Group;
  shadowMesh: THREE.Mesh;
  gaitPhase: number;
  araController: JapaCharacterController | null;
}

export function createArticulatedHuman(
  appearance: HumanAppearance,
  contactShadowMap: THREE.Texture,
): ArticulatedHumanRig {
  const root = new THREE.Group();
  root.name = 'char:human_adult_v1';

  const skinMat = new THREE.MeshStandardMaterial({
    color: appearance.skinTone,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.85,
    metalness: 0.04,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: appearance.topColor,
    roughness: 0.78,
    metalness: 0.04,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf0ece4,
    roughness: 0.7,
    metalness: 0.02,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: appearance.bottomColor,
    roughness: 0.84,
    metalness: 0.03,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: appearance.shoeColor ?? 0x1c1e22,
    roughness: 0.42,
    metalness: 0.12,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.25 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x1d1613, roughness: 0.15 });

  // Soft radial contact shadow flush with floor
  const shadowGeo = new THREE.CircleGeometry(0.46, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.018;
  root.add(shadowMesh);

  // Body pivot centered at hip height (0.92m above ground)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.92;
  root.add(bodyPivot);

  // Pelvis / waist
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.17, 0.21), bottomMat);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  // Belt accent
  const belt = new THREE.Mesh(
    new THREE.BoxGeometry(0.355, 0.045, 0.225),
    new THREE.MeshStandardMaterial({ color: 0x261f1a, roughness: 0.4, metalness: 0.2 }),
  );
  belt.position.y = 0.075;
  bodyPivot.add(belt);

  // Torso group
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  bodyPivot.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.46, 0.23), topMat);
  chest.position.y = 0.24;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Jacket lapel / shirt collar detail
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.07, 12), collarMat);
  collar.position.y = 0.47;
  torso.add(collar);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.09, 10), skinMat);
  neck.position.y = 0.52;
  torso.add(neck);

  // Head group
  const head = new THREE.Group();
  head.position.y = 0.57;
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), skinMat);
  skull.scale.set(0.92, 1.08, 0.96);
  skull.position.y = 0.11;
  skull.castShadow = true;
  head.add(skull);

  // Jawline contour
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.08, 0.14), skinMat);
  jaw.position.set(0, 0.055, 0.02);
  head.add(jaw);

  // Nose & ears for believable close-up read
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.042, 0.032), skinMat);
  nose.position.set(0, 0.105, 0.11);
  head.add(nose);

  const earGeo = new THREE.SphereGeometry(0.026, 8, 8);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.scale.set(0.45, 1, 0.75);
  earL.position.set(0.106, 0.11, 0);
  const earR = earL.clone();
  earR.position.x = -0.106;
  head.add(earL, earR);

  // Eyes & brows (+Z is forward)
  const eyeGeo = new THREE.SphereGeometry(0.017, 8, 8);
  const pupilGeo = new THREE.SphereGeometry(0.01, 8, 8);
  const browGeo = new THREE.BoxGeometry(0.036, 0.009, 0.012);
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(side * 0.042, 0.125, 0.098);
    const pupil = new THREE.Mesh(pupilGeo, irisMat);
    pupil.position.set(side * 0.042, 0.125, 0.111);
    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(side * 0.042, 0.15, 0.103);
    head.add(eye, pupil, brow);
  });

  // Hair styles
  if (appearance.hairStyle === 'afro') {
    const afro = new THREE.Mesh(new THREE.SphereGeometry(0.148, 16, 12), hairMat);
    afro.scale.set(1.06, 0.98, 1.04);
    afro.position.set(0, 0.165, -0.015);
    afro.castShadow = true;
    head.add(afro);
  } else if (appearance.hairStyle === 'bob') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 12), hairMat);
    crown.scale.set(1.02, 0.95, 1.05);
    crown.position.set(0, 0.15, -0.012);
    const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.12), hairMat);
    backHair.position.set(0, 0.08, -0.065);
    head.add(crown, backHair);
  } else if (appearance.hairStyle === 'tied') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 12), hairMat);
    cap.scale.set(0.98, 0.88, 1.0);
    cap.position.set(0, 0.15, -0.01);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), hairMat);
    bun.position.set(0, 0.18, -0.13);
    head.add(cap, bun);
  } else {
    const shortCap = new THREE.Mesh(new THREE.SphereGeometry(0.121, 14, 10), hairMat);
    shortCap.scale.set(0.97, 0.78, 1.0);
    shortCap.position.set(0, 0.155, -0.01);
    head.add(shortCap);
  }

  // Arms helper
  const makeArm = (side: number): [THREE.Group, THREE.Group] => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.25, 0.43, 0);
    torso.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.28, 10), topMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    shoulder.add(upper);

    const forearm = new THREE.Group();
    forearm.position.y = -0.28;
    shoulder.add(forearm);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.035, 0.26, 10), skinMat);
    lower.position.y = -0.13;
    lower.castShadow = true;
    forearm.add(lower);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.085, 0.068), skinMat);
    hand.position.y = -0.28;
    forearm.add(hand);

    return [shoulder, forearm];
  };

  const [armL, forearmL] = makeArm(1);
  const [armR, forearmR] = makeArm(-1);

  // Legs helper
  const makeLeg = (side: number): [THREE.Group, THREE.Group] => {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.1, -0.06, 0);
    bodyPivot.add(thigh);

    const upperLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.44, 10), bottomMat);
    upperLeg.position.y = -0.22;
    upperLeg.castShadow = true;
    thigh.add(upperLeg);

    const calf = new THREE.Group();
    calf.position.y = -0.44;
    thigh.add(calf);

    const lowerLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.4, 10), bottomMat);
    lowerLeg.position.y = -0.2;
    lowerLeg.castShadow = true;
    calf.add(lowerLeg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.075, 0.22), shoeMat);
    shoe.position.set(0, -0.4, 0.045);
    shoe.castShadow = true;
    calf.add(shoe);

    return [thigh, calf];
  };

  const [thighL, calfL] = makeLeg(1);
  const [thighR, calfR] = makeLeg(-1);

  return {
    root,
    bodyPivot,
    torso,
    head,
    armL,
    forearmL,
    armR,
    forearmR,
    thighL,
    calfL,
    thighR,
    calfR,
    shadowMesh,
    gaitPhase: 0,
    araController: null,
  };
}

/**
 * Hot-swaps the visual mesh of an ArticulatedHumanRig to a live Ara 3D Gen character
 * while keeping the contact shadow grounded and the root transform unchanged.
 */
export function attachAraController(
  rig: ArticulatedHumanRig,
  controller: JapaCharacterController,
): void {
  if (rig.araController) {
    rig.araController.dispose();
    rig.araController = null;
  }
  rig.araController = controller;
  rig.bodyPivot.visible = false;
  rig.root.name = `char:ara3d:${controller.displayName}`;
  rig.root.add(controller.scene);
}

/**
 * Disposes any attached Ara 3D Gen character and fallback procedural geometry/materials.
 */
export function disposeHumanRig(rig: ArticulatedHumanRig): void {
  if (rig.araController) {
    rig.araController.dispose();
    rig.araController = null;
  }
  rig.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

export function animateHumanRig(
  rig: ArticulatedHumanRig,
  pose: CharacterPose,
  speed: number,
  elapsed: number,
  dt: number,
  lookTarget?: THREE.Vector3 | null,
  driveClip: AraDriveClipId = 'drive_car',
): void {
  if (rig.araController) {
    rig.araController.update(pose, speed, dt, lookTarget, driveClip);
    rig.shadowMesh.visible = pose !== 'drive' && pose !== 'sleep';
    return;
  }

  const damp = 1 - Math.exp(-12 * Math.min(dt, 0.05));
  const lerp = (cur: number, target: number) => cur + (target - cur) * damp;

  if (pose === 'walk' || pose === 'run') {
    const strideFreq = pose === 'run' ? 2.6 : 2.2;
    rig.gaitPhase += speed * strideFreq * dt;
    const swing = Math.sin(rig.gaitPhase);
    const amp = pose === 'run' ? 0.72 : 0.48;
    const armAmp = pose === 'run' ? 0.78 : 0.42;

    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, 0.92 + Math.abs(Math.cos(rig.gaitPhase)) * (pose === 'run' ? 0.06 : 0.025));
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, 0);
    rig.torso.rotation.x = lerp(rig.torso.rotation.x, pose === 'run' ? 0.14 : 0.05);
    rig.torso.rotation.y = lerp(rig.torso.rotation.y, swing * 0.08);
    rig.head.rotation.y = lerp(rig.head.rotation.y, 0);

    rig.thighL.rotation.x = lerp(rig.thighL.rotation.x, swing * amp);
    rig.thighR.rotation.x = lerp(rig.thighR.rotation.x, -swing * amp);
    rig.calfL.rotation.x = lerp(rig.calfL.rotation.x, Math.max(0, -swing) * 0.65);
    rig.calfR.rotation.x = lerp(rig.calfR.rotation.x, Math.max(0, swing) * 0.65);

    rig.armL.rotation.x = lerp(rig.armL.rotation.x, -swing * armAmp);
    rig.armR.rotation.x = lerp(rig.armR.rotation.x, swing * armAmp);
    rig.armL.rotation.z = lerp(rig.armL.rotation.z, 0.05);
    rig.armR.rotation.z = lerp(rig.armR.rotation.z, -0.05);
    rig.forearmL.rotation.x = lerp(rig.forearmL.rotation.x, pose === 'run' ? -0.9 : -0.25);
    rig.forearmR.rotation.x = lerp(rig.forearmR.rotation.x, pose === 'run' ? -0.9 : -0.25);
    rig.shadowMesh.visible = true;
  } else if (pose === 'sit' || pose === 'drive') {
    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, 0.56);
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, 0);
    rig.torso.rotation.x = lerp(rig.torso.rotation.x, -0.06);
    rig.torso.rotation.y = lerp(rig.torso.rotation.y, 0);
    rig.thighL.rotation.x = lerp(rig.thighL.rotation.x, -1.48);
    rig.thighR.rotation.x = lerp(rig.thighR.rotation.x, -1.48);
    rig.calfL.rotation.x = lerp(rig.calfL.rotation.x, 1.45);
    rig.calfR.rotation.x = lerp(rig.calfR.rotation.x, 1.45);
    const armForward = pose === 'drive' ? -0.95 : -0.45;
    rig.armL.rotation.x = lerp(rig.armL.rotation.x, armForward);
    rig.armR.rotation.x = lerp(rig.armR.rotation.x, armForward);
    rig.armL.rotation.z = lerp(rig.armL.rotation.z, 0.08);
    rig.armR.rotation.z = lerp(rig.armR.rotation.z, -0.08);
    rig.forearmL.rotation.x = lerp(rig.forearmL.rotation.x, pose === 'drive' ? -0.4 : -0.6);
    rig.forearmR.rotation.x = lerp(rig.forearmR.rotation.x, pose === 'drive' ? -0.4 : -0.6);
    rig.shadowMesh.visible = pose !== 'drive';
  } else if (pose === 'sleep') {
    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, 0.72);
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, -Math.PI / 2);
    rig.torso.rotation.x = lerp(rig.torso.rotation.x, 0);
    rig.thighL.rotation.x = lerp(rig.thighL.rotation.x, 0.08);
    rig.thighR.rotation.x = lerp(rig.thighR.rotation.x, -0.05);
    rig.calfL.rotation.x = lerp(rig.calfL.rotation.x, 0.12);
    rig.calfR.rotation.x = lerp(rig.calfR.rotation.x, 0.1);
    rig.armL.rotation.x = lerp(rig.armL.rotation.x, -0.2);
    rig.armR.rotation.x = lerp(rig.armR.rotation.x, -0.2);
    rig.armL.rotation.z = lerp(rig.armL.rotation.z, 0.15);
    rig.armR.rotation.z = lerp(rig.armR.rotation.z, -0.15);
    rig.forearmL.rotation.x = lerp(rig.forearmL.rotation.x, -0.35);
    rig.forearmR.rotation.x = lerp(rig.forearmR.rotation.x, -0.35);
    rig.shadowMesh.visible = false;
  } else if (
    pose === 'wave' ||
    pose === 'handshake' ||
    pose === 'thumbs_up' ||
    pose === 'cheer' ||
    pose === 'dance_groove' ||
    pose === 'phone_call' ||
    pose === 'texting' ||
    pose === 'take_picture' ||
    pose === 'talk_gestures' ||
    pose === 'open_door' ||
    pose === 'use_press'
  ) {
    const waveOsc = Math.sin(elapsed * 8.5) * 0.35;
    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, 0.92);
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, 0);
    rig.torso.rotation.x = lerp(rig.torso.rotation.x, 0);
    rig.thighL.rotation.x = lerp(rig.thighL.rotation.x, 0);
    rig.thighR.rotation.x = lerp(rig.thighR.rotation.x, 0);
    rig.calfL.rotation.x = lerp(rig.calfL.rotation.x, 0);
    rig.calfR.rotation.x = lerp(rig.calfR.rotation.x, 0);
    rig.armL.rotation.x = lerp(rig.armL.rotation.x, 0);
    rig.armR.rotation.x = lerp(rig.armR.rotation.x, -2.5);
    rig.armR.rotation.z = lerp(rig.armR.rotation.z, -0.45 + waveOsc);
    rig.forearmR.rotation.x = lerp(rig.forearmR.rotation.x, -0.5);
    rig.shadowMesh.visible = true;
  } else {
    // Natural breathing idle
    const breathe = Math.sin(elapsed * 2.2) * 0.012;
    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, 0.92 + breathe);
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, 0);
    rig.torso.rotation.x = lerp(rig.torso.rotation.x, 0);
    rig.torso.rotation.y = lerp(rig.torso.rotation.y, Math.sin(elapsed * 0.8) * 0.03);
    rig.head.rotation.y = lerp(rig.head.rotation.y, Math.sin(elapsed * 0.55) * 0.08);
    rig.thighL.rotation.x = lerp(rig.thighL.rotation.x, 0);
    rig.thighR.rotation.x = lerp(rig.thighR.rotation.x, 0);
    rig.calfL.rotation.x = lerp(rig.calfL.rotation.x, 0);
    rig.calfR.rotation.x = lerp(rig.calfR.rotation.x, 0);
    rig.armL.rotation.x = lerp(rig.armL.rotation.x, 0.04);
    rig.armR.rotation.x = lerp(rig.armR.rotation.x, 0.04);
    rig.armL.rotation.z = lerp(rig.armL.rotation.z, 0.06);
    rig.armR.rotation.z = lerp(rig.armR.rotation.z, -0.06);
    rig.forearmL.rotation.x = lerp(rig.forearmL.rotation.x, -0.14);
    rig.forearmR.rotation.x = lerp(rig.forearmR.rotation.x, -0.14);
    rig.shadowMesh.visible = true;
  }
}
