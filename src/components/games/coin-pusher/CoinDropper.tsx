'use client';

import * as THREE from 'three';
import type { CoinState, DropControlMode, MachineGeometryConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CoinDropperAssembly {
  group: THREE.Group;
  setTargetPosition: (normalizedX: number, isReady: boolean, showPreviewCoin: boolean) => void;
  setControlMode: (mode: DropControlMode, slotCount: number) => void;
  setPreviewCoin: (coin: CoinState) => void;
  dispose: () => void;
}

/**
 * Builds the upper motorized coin-release gantry, dual chrome guide rails,
 * moving targeting carriage with illuminated drop chevron, configurable
 * fixed-slot illuminated gates, and live embossed preview of the queued coin.
 */
export function createCoinDropper(
  machine: MachineGeometryConfig,
  textures: ProceduralTextureRegistry,
): CoinDropperAssembly {
  const group = new THREE.Group();
  group.name = 'CoinDropper';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const railLen = machine.shelfHalfWidth * 2 - 0.1;
  const railY = machine.dropOriginY + 0.16;
  const railZ = machine.upperBoardZ;

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.14,
    }),
  );
  const carriageBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141b29,
      metalness: 0.78,
      roughness: 0.3,
    }),
  );
  const goldAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.92,
      roughness: 0.2,
    }),
  );
  const indicatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.0,
      roughness: 0.15,
    }),
  );
  const guideBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );

  // Dual chrome horizontal linear rails
  const railGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, railLen, 12));
  railGeo.rotateZ(Math.PI / 2);

  const upperRail = new THREE.Mesh(railGeo, chromeMat);
  upperRail.position.set(0, railY + 0.07, railZ);
  group.add(upperRail);

  const lowerRail = new THREE.Mesh(railGeo, chromeMat);
  lowerRail.position.set(0, railY - 0.07, railZ);
  group.add(lowerRail);

  // Moving motorized carriage
  const carriage = new THREE.Group();
  carriage.position.set(0, railY, railZ);

  const body = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.26, 0.30)),
    carriageBodyMat,
  );
  carriage.add(body);

  // Gold release jaws flanking the queued coin
  const jawGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.16, 0.22));
  const leftJaw = new THREE.Mesh(jawGeo, goldAccentMat);
  leftJaw.position.set(-0.16, -0.14, 0);
  carriage.add(leftJaw);

  const rightJaw = new THREE.Mesh(jawGeo, goldAccentMat);
  rightJaw.position.set(0.16, -0.14, 0);
  carriage.add(rightJaw);

  // Illuminated downward targeting chevron on carriage front
  const chevronGeo = trackGeo(new THREE.ConeGeometry(0.095, 0.14, 4));
  chevronGeo.rotateX(Math.PI);
  const chevron = new THREE.Mesh(chevronGeo, indicatorMat);
  chevron.position.set(0, 0.02, 0.18);
  carriage.add(chevron);

  // Subtle vertical targeting guide beam down top of board
  const guideBeam = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.055, 1.35)),
    guideBeamMat,
  );
  guideBeam.position.set(0, -0.84, 0.02);
  carriage.add(guideBeam);

  // Embossed preview coin poised inside jaws before release (matches actual coin face texture)
  const previewRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.78,
      roughness: 0.38,
      envMapIntensity: 0.75,
    }),
  );
  const previewFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.52,
      roughness: 0.42,
      envMapIntensity: 0.75,
    }),
  );
  const previewCoinGeo = trackGeo(new THREE.CylinderGeometry(0.205, 0.205, 0.056, 24));
  previewCoinGeo.rotateX(Math.PI / 2);
  const previewCoin = new THREE.Mesh(previewCoinGeo, [
    previewRimMat,
    previewFaceMat,
    previewFaceMat,
  ]);
  previewCoin.position.set(0, -0.16, 0);
  carriage.add(previewCoin);

  group.add(carriage);

  // Configurable fixed-slot markers group (shown in fixed_slots mode)
  const slotsGroup = new THREE.Group();
  group.add(slotsGroup);

  const slotMarkerGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.08));
  const slotMarkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      emissive: 0xd4af37,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );

  let lastPreviewKey = '';

  const rebuildSlots = (mode: DropControlMode, slotCount: number) => {
    while (slotsGroup.children.length > 0) {
      slotsGroup.remove(slotsGroup.children[0]);
    }
    if (mode !== 'fixed_slots') return;
    const count = Math.max(2, slotCount);
    for (let i = 0; i < count; i++) {
      const norm = count === 1 ? 0 : -1 + (2 * i) / (count - 1);
      const marker = new THREE.Mesh(slotMarkerGeo, slotMarkerMat);
      marker.position.set(norm * machine.dropRailHalfWidth, railY + 0.17, railZ + 0.12);
      slotsGroup.add(marker);
    }
  };

  return {
    group,
    setTargetPosition: (normalizedX, isReady, showPreviewCoin) => {
      const clamped = Math.max(-1, Math.min(1, normalizedX));
      carriage.position.x = clamped * machine.dropRailHalfWidth;
      indicatorMat.color.setHex(isReady ? 0x38bdf8 : 0xf5d061);
      indicatorMat.emissive.setHex(isReady ? 0x2563eb : 0xd4af37);
      indicatorMat.emissiveIntensity = isReady ? 2.1 : 1.0;
      guideBeam.visible = isReady;
      previewCoin.visible = showPreviewCoin;
      // Slightly open jaws when releasing
      const jawSpread = showPreviewCoin ? 0.155 : 0.22;
      leftJaw.position.x = -jawSpread;
      rightJaw.position.x = jawSpread;
    },
    setControlMode: (mode, slotCount) => {
      rebuildSlots(mode, slotCount);
    },
    setPreviewCoin: (coin) => {
      const denom = coin.denominationText ?? String(coin.pointValue);
      const key = `${denom}-${coin.visualTier}-${coin.material?.primaryColor ?? ''}`;
      if (key === lastPreviewKey) return;
      lastPreviewKey = key;
      previewRimMat.color.set(coin.material?.rimColor ?? '#CBD5E1');
      const { map, bumpMap } = textures.getCoinFaceTexture(
        coin.visualTier,
        denom,
        coin.material,
      );
      previewFaceMat.map = map;
      previewFaceMat.bumpMap = bumpMap;
      previewFaceMat.bumpScale = 0.015;
      previewFaceMat.needsUpdate = true;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
