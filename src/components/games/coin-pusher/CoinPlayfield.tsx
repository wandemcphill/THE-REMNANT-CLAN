'use client';

import * as THREE from 'three';
import type { MachineGeometryConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CoinPlayfieldAssembly {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds the broad horizontal 3D lower coin-playing shelf:
 * - Brushed gunmetal steel playing deck
 * - Machined royal-gold front collection lip edge
 * - Thick dark metallic & transparent side containment walls
 * - Subtle illuminated boundary lines separating playfield from collection pit
 */
export function createCoinPlayfield(
  machine: MachineGeometryConfig,
  textures: ProceduralTextureRegistry,
): CoinPlayfieldAssembly {
  const group = new THREE.Group();
  group.name = 'CoinPlayfield';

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

  const shelfW = machine.shelfHalfWidth * 2;
  const shelfDepth = machine.shelfFrontLipZ - machine.shelfBackZ;
  const shelfCenterZ = (machine.shelfFrontLipZ + machine.shelfBackZ) / 2;
  const deckThickness = 0.14;

  // Main brushed dark steel horizontal playing deck
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2232,
      metalness: 0.76,
      roughness: 0.34,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.008,
    }),
  );

  const deck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(shelfW, deckThickness, shelfDepth)),
    deckMat,
  );
  deck.position.set(0, machine.shelfSurfaceY - deckThickness / 2, shelfCenterZ);
  deck.receiveShadow = true;
  group.add(deck);

  // Front collection edge lip (machined brushed royal-gold rail flush with shelfFrontLipZ)
  const goldLipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.18,
    }),
  );
  const frontLip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(shelfW + 0.06, 0.09, 0.065)),
    goldLipMat,
  );
  frontLip.position.set(0, machine.shelfSurfaceY - 0.045, machine.shelfFrontLipZ + 0.01);
  frontLip.receiveShadow = true;
  group.add(frontLip);

  // Subtle illuminated danger/tipping line inset slightly before front lip (offset Y +0.003 to prevent Z-fight)
  const lipGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5d061,
      emissive: 0xd4af37,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const lipLine = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(shelfW - 0.14, 0.008, 0.025)),
    lipGlowMat,
  );
  lipLine.position.set(0, machine.shelfSurfaceY + 0.002, machine.shelfFrontLipZ - 0.055);
  group.add(lipLine);

  // Side inner retaining metal rails preventing coins from escaping sideways
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263147,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );
  for (const sign of [-1, 1]) {
    const retainer = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.42, shelfDepth + 0.1)),
      railMat,
    );
    retainer.position.set(
      sign * (machine.shelfHalfWidth + 0.04),
      machine.shelfSurfaceY + 0.17,
      shelfCenterZ,
    );
    retainer.receiveShadow = true;
    group.add(retainer);
  }

  return {
    group,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
