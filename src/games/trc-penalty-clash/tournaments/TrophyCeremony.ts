/**
 * TRC ARENA — PENALTY CLASH
 * Physical 3D TRC Championship Trophy & 5-Stage Victory Ceremony Controller
 * Builds an original lathed gold championship cup with twin curved handles, obsidian marble base,
 * TRC gold plaque, presentation podium, and instanced stadium confetti burst.
 */

import * as THREE from 'three';
import { TRC_PALETTE } from '../types';

export interface BuiltTrophyProp {
  group: THREE.Group;
  trophyMeshGroup: THREE.Group;
  podiumGroup: THREE.Group;
  updateCeremony: (
    dt: number,
    elapsed: number,
    stage: 'dance' | 'pickup' | 'lift',
    handsWorldPos: THREE.Vector3,
  ) => void;
  setActive: (active: boolean) => void;
  dispose: () => void;
}

/**
 * Reusable pure 3D championship cup factory (used in live Stadium Ceremony AND 3D Trophy Cabinet viewer).
 */
export function createChampionshipTrophyMesh(
  variant: 'gold_chalice' | 'obsidian_crown' | 'emerald_shield' = 'gold_chalice',
): { group: THREE.Group; disposables: { dispose: () => void }[] } {
  const group = new THREE.Group();
  group.name = 'TRCChampionshipCup';
  const disposables: { dispose: () => void }[] = [];

  const metalHex =
    variant === 'emerald_shield' ? '#38E5A8' : variant === 'obsidian_crown' ? '#FFD766' : '#F5C542';
  const baseHex = variant === 'obsidian_crown' ? '#101420' : '#0b0c10';

  const goldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(metalHex),
    roughness: 0.2,
    metalness: 0.92,
    emissive: new THREE.Color(metalHex),
    emissiveIntensity: 0.08,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.35,
    metalness: 0.25,
  });
  const plaqueMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(TRC_PALETTE.royalGold),
    roughness: 0.24,
    metalness: 0.88,
  });
  disposables.push(goldMat, baseMat, plaqueMat);

  // Obsidian stepped pedestal base
  const baseGeo = new THREE.CylinderGeometry(0.115, 0.145, 0.13, 24);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.065;
  const ringGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.022, 24);
  const ringMesh = new THREE.Mesh(ringGeo, plaqueMat);
  ringMesh.position.y = 0.135;
  group.add(baseMesh, ringMesh);

  // Lathed metallic chalice silhouette
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.09, 0.145),
    new THREE.Vector2(0.042, 0.22),
    new THREE.Vector2(0.032, 0.29),
    new THREE.Vector2(0.055, 0.34),
    new THREE.Vector2(0.135, 0.44),
    new THREE.Vector2(0.165, 0.56),
    new THREE.Vector2(0.175, 0.63),
    new THREE.Vector2(0.158, 0.63),
    new THREE.Vector2(0.12, 0.44),
    new THREE.Vector2(0.0, 0.36),
  ];
  const cupGeo = new THREE.LatheGeometry(profile, 28);
  const cupMesh = new THREE.Mesh(cupGeo, goldMat);
  group.add(cupMesh);

  // Twin curved sculptural handles
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.155, 0.59, 0),
      new THREE.Vector3(side * 0.245, 0.55, 0),
      new THREE.Vector3(side * 0.23, 0.42, 0),
      new THREE.Vector3(side * 0.105, 0.36, 0),
    ]);
    const handleGeo = new THREE.TubeGeometry(curve, 16, 0.015, 8, false);
    const handle = new THREE.Mesh(handleGeo, goldMat);
    group.add(handle);
    disposables.push(handleGeo);
  }

  // Front gold TRC plaque
  const plaqueGeo = new THREE.BoxGeometry(0.11, 0.055, 0.015);
  const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
  plaque.position.set(0, 0.068, 0.13);
  group.add(plaque);

  disposables.push(baseGeo, ringGeo, cupGeo, plaqueGeo);
  return { group, disposables };
}

export function buildTrophyCeremonyRig(lowData: boolean): BuiltTrophyProp {
  const group = new THREE.Group();
  group.name = 'TRCTrophyCeremonyRig';
  group.visible = false;

  const disposables: { dispose: () => void }[] = [];

  // Presentation Podium standing in front of champion at z = 8.45
  const podiumGroup = new THREE.Group();
  podiumGroup.position.set(0, 0, 8.35);
  const podiumGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.88, 20);
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x0e1118,
    roughness: 0.38,
    metalness: 0.3,
  });
  const podiumMesh = new THREE.Mesh(podiumGeo, podiumMat);
  podiumMesh.position.y = 0.44;
  const trimGeo = new THREE.TorusGeometry(0.43, 0.022, 8, 28);
  trimGeo.rotateX(Math.PI / 2);
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(TRC_PALETTE.royalGold),
    emissive: new THREE.Color(TRC_PALETTE.royalGold),
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.9,
  });
  const topTrim = new THREE.Mesh(trimGeo, trimMat);
  topTrim.position.y = 0.88;
  podiumGroup.add(podiumMesh, topTrim);
  group.add(podiumGroup);
  disposables.push(podiumGeo, podiumMat, trimGeo, trimMat);

  // Physical 3D Championship Trophy
  const { group: trophyMeshGroup, disposables: cupDisposables } = createChampionshipTrophyMesh('gold_chalice');
  trophyMeshGroup.position.set(0, 0.88, 8.35);
  group.add(trophyMeshGroup);
  disposables.push(...cupDisposables);

  // Gold & Emerald Confetti Instanced Burst
  const confettiCount = lowData ? 80 : 200;
  const confGeo = new THREE.PlaneGeometry(0.11, 0.06);
  const confMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  const confInst = new THREE.InstancedMesh(confGeo, confMat, confettiCount);
  confInst.frustumCulled = false;

  const confData: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rot: number }[] = [];
  const palette = [
    new THREE.Color(TRC_PALETTE.royalGold),
    new THREE.Color(TRC_PALETTE.emerald),
    new THREE.Color(TRC_PALETTE.coralFlame),
    new THREE.Color('#FFFFFF'),
  ];
  let seed = 88421;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const dummy = new THREE.Object3D();
  for (let i = 0; i < confettiCount; i++) {
    confData.push({
      x: (rand() - 0.5) * 8.5,
      y: 2.2 + rand() * 5.2,
      z: 7.6 + (rand() - 0.5) * 6.0,
      vx: (rand() - 0.5) * 1.1,
      vy: -(0.7 + rand() * 1.3),
      vz: (rand() - 0.5) * 1.1,
      rot: rand() * Math.PI * 2,
    });
    confInst.setColorAt(i, palette[i % palette.length]);
    dummy.position.set(0, -100, 0);
    dummy.updateMatrix();
    confInst.setMatrixAt(i, dummy.matrix);
  }
  confInst.instanceMatrix.needsUpdate = true;
  if (confInst.instanceColor) confInst.instanceColor.needsUpdate = true;
  group.add(confInst);
  disposables.push(confGeo, confMat);

  return {
    group,
    trophyMeshGroup,
    podiumGroup,
    setActive: (active) => {
      group.visible = active;
      if (active) {
        trophyMeshGroup.position.set(0, 0.88, 8.35);
        trophyMeshGroup.rotation.set(0, 0, 0);
      }
    },
    updateCeremony: (dt, elapsed, stage, handsWorldPos) => {
      if (!group.visible) return;

      if (stage === 'dance') {
        trophyMeshGroup.position.set(0, 0.88, 8.35);
        trophyMeshGroup.rotation.y = elapsed * 0.9;
      } else if (stage === 'pickup') {
        // Trophy transitions cleanly from podium into champion's gripping hands
        trophyMeshGroup.position.lerp(
          new THREE.Vector3(handsWorldPos.x, Math.max(0.88, handsWorldPos.y - 0.25), handsWorldPos.z),
          Math.min(1, dt * 6),
        );
        trophyMeshGroup.rotation.y = 0;
      } else {
        // Physically held firmly between Mixamo hands overhead!
        trophyMeshGroup.position.set(handsWorldPos.x, handsWorldPos.y - 0.14, handsWorldPos.z + 0.04);
        trophyMeshGroup.rotation.set(0, Math.sin(elapsed * 1.8) * 0.22, 0);
      }

      // Animate falling celebration confetti
      for (let i = 0; i < confettiCount; i++) {
        const c = confData[i];
        c.x += Math.sin(elapsed * 2.5 + i) * dt * 0.45 + c.vx * dt * 0.25;
        c.y += c.vy * dt;
        c.z += c.vz * dt * 0.25;
        if (c.y < 0.1) {
          c.y = 5.5 + (i % 7) * 0.35;
        }
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(elapsed * 3.5 + c.rot, elapsed * 2.2 + c.rot, c.rot);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        confInst.setMatrixAt(i, dummy.matrix);
      }
      confInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
