'use client';

import * as THREE from 'three';
import type { MachineGeometryConfig, PusherConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CoinPusherAssembly {
  group: THREE.Group;
  setFrontFaceZ: (zPosition: number, isRunning: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the composite 3D reciprocating mechanical pusher:
 * - Heavy beveled brushed-steel pusher plate with contact face strip
 * - Dual polished chrome structural support rails
 * - Mechanical side guide shoes
 * - Rear ribbed motor housing & telescoping hydraulic/linear actuator rods
 */
export function createCoinPusher(
  machine: MachineGeometryConfig,
  pusherConfig: PusherConfig,
  textures: ProceduralTextureRegistry,
): CoinPusherAssembly {
  const group = new THREE.Group();
  group.name = 'CoinPusher';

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

  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.24,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.008,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.12,
    }),
  );

  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.18,
    }),
  );

  const motorHousingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.6,
      roughness: 0.48,
    }),
  );

  const statusStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x2563eb,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );

  // =========================================================================
  // 1. STATIC SUPPORT RAILS & REAR MOTOR HOUSING
  // =========================================================================
  const railLength = pusherConfig.maxZ - pusherConfig.minZ + 1.1;
  const railGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, railLength, 14));
  railGeo.rotateX(Math.PI / 2);

  for (const xOff of [-1.85, 1.85]) {
    const supportRail = new THREE.Mesh(railGeo, chromeMat);
    supportRail.position.set(
      xOff,
      machine.shelfSurfaceY + pusherConfig.plateHeight + 0.03,
      machine.shelfBackZ + 0.62,
    );
    group.add(supportRail);
  }

  // Rear ribbed motor housing block
  const motorBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.1, 0.46, 0.42)),
    motorHousingMat,
  );
  motorBox.position.set(0, machine.shelfSurfaceY + 0.28, machine.shelfBackZ - 0.14);
  group.add(motorBox);

  // =========================================================================
  // 2. MOVING RECIPROCATING PUSHER PLATE ASSEMBLY
  // =========================================================================
  const movingPlate = new THREE.Group();
  const h = pusherConfig.plateHeight;
  const w = pusherConfig.plateWidth;
  const d = pusherConfig.plateDepth;

  // Main heavy pusher deck body (front face sits exactly at local z = 0)
  const deckBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), steelMat);
  deckBody.position.set(0, machine.shelfSurfaceY + h / 2, -d / 2);
  deckBody.castShadow = true;
  deckBody.receiveShadow = true;
  movingPlate.add(deckBody);

  // Beveled gold contact strike bar along bottom front pushing face
  const strikeBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(w - 0.04, 0.075, 0.04)),
    goldTrimMat,
  );
  strikeBar.position.set(0, machine.shelfSurfaceY + 0.045, -0.01);
  movingPlate.add(strikeBar);

  // Illuminated electric-blue motion strip recessed on pusher front face
  const faceLed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(w - 0.24, 0.035, 0.025)),
    statusStripMat,
  );
  faceLed.position.set(0, machine.shelfSurfaceY + h * 0.62, -0.005);
  movingPlate.add(faceLed);

  // Top surface chamfered brushed guide lip
  const topLip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(w, 0.03, 0.09)),
    chromeMat,
  );
  topLip.position.set(0, machine.shelfSurfaceY + h + 0.005, -0.045);
  movingPlate.add(topLip);

  // Mechanical side guide blocks wrapping the support rails
  const guideShoeGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.42));
  for (const xOff of [-1.85, 1.85]) {
    const shoe = new THREE.Mesh(guideShoeGeo, motorHousingMat);
    shoe.position.set(xOff, machine.shelfSurfaceY + h + 0.03, -0.45);
    movingPlate.add(shoe);
  }

  // Dual telescoping chrome actuator pistons attached to rear of pusher
  const pistonGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 1.1, 12));
  pistonGeo.rotateX(Math.PI / 2);
  for (const xOff of [-0.62, 0.62]) {
    const piston = new THREE.Mesh(pistonGeo, chromeMat);
    piston.position.set(xOff, machine.shelfSurfaceY + h * 0.52, -d - 0.3);
    movingPlate.add(piston);
  }

  group.add(movingPlate);

  return {
    group,
    setFrontFaceZ: (zPosition, isRunning) => {
      movingPlate.position.z = zPosition;
      statusStripMat.emissive.setHex(isRunning ? 0x2563eb : 0x64748b);
      statusStripMat.emissiveIntensity = isRunning ? 1.55 : 0.3;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
