'use client';

import * as THREE from 'three';
import type { MachineGeometryConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CollectionPitAssembly {
  group: THREE.Group;
  triggerCollectionFlash: (intensity: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Builds the deep 3D recessed collection pit directly underneath the front edge
 * of the lower coin shelf:
 * - Deep dark metallic catch tray with angled floor
 * - Restrained emerald perimeter illumination that flares on coin collection
 * - Clear front viewing glass with brushed gold corner brackets
 * - Single unified main collection pit (never seven multiplier buckets)
 */
export function createCollectionPit(
  machine: MachineGeometryConfig,
  textures: ProceduralTextureRegistry,
  isSoftwareGl: boolean,
  lowData: boolean,
): CollectionPitAssembly {
  const group = new THREE.Group();
  group.name = 'CollectionPit';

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

  const pitW = machine.shelfHalfWidth * 2 + 0.04;
  const pitDepth = machine.pitFrontZ - machine.shelfFrontLipZ + 0.08;
  const pitCenterZ = (machine.pitFrontZ + machine.shelfFrontLipZ) / 2;
  const pitHeight = machine.shelfSurfaceY - machine.pitFloorY;

  const pitInteriorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0a101a,
      metalness: 0.72,
      roughness: 0.42,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.008,
    }),
  );

  const goldBracketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.2,
    }),
  );

  const emeraldStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    }),
  );

  // Recessed pit catch floor
  const pitFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pitW, 0.08, pitDepth)),
    pitInteriorMat,
  );
  pitFloor.position.set(0, machine.pitFloorY - 0.04, pitCenterZ);
  pitFloor.receiveShadow = true;
  group.add(pitFloor);

  // Pit back drop wall directly under front collection lip
  const backWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pitW, pitHeight, 0.08)),
    pitInteriorMat,
  );
  backWall.position.set(0, machine.pitFloorY + pitHeight / 2, machine.shelfFrontLipZ - 0.02);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Pit left & right containment cheeks
  for (const sign of [-1, 1]) {
    const cheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.1, pitHeight + 0.14, pitDepth + 0.06)),
      pitInteriorMat,
    );
    cheek.position.set(
      sign * (machine.shelfHalfWidth + 0.05),
      machine.pitFloorY + pitHeight / 2 + 0.04,
      pitCenterZ,
    );
    group.add(cheek);
  }

  // Restrained emerald LED accent strip lining the interior pit rim
  const rearEmeraldBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pitW - 0.2, 0.036, 0.036)),
    emeraldStripMat,
  );
  rearEmeraldBar.position.set(0, machine.pitFloorY + 0.08, machine.shelfFrontLipZ + 0.04);
  group.add(rearEmeraldBar);

  const frontEmeraldBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pitW - 0.2, 0.032, 0.032)),
    emeraldStripMat,
  );
  frontEmeraldBar.position.set(0, machine.pitFloorY + 0.08, machine.pitFrontZ - 0.04);
  group.add(frontEmeraldBar);

  // Clear front viewing glass enclosing the collection pit so viewers see falling coins clearly
  const pitGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd1fae5,
      metalness: 0.05,
      roughness: 0.06,
      transparent: true,
      opacity: isSoftwareGl || lowData ? 0.2 : 0.18,
      clearcoat: 1.0,
      depthWrite: false,
    }),
  );

  const frontGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(pitW - 0.04, pitHeight * 0.88)),
    pitGlassMat,
  );
  frontGlass.position.set(0, machine.pitFloorY + pitHeight * 0.44, machine.pitFrontZ + 0.01);
  frontGlass.renderOrder = 11;
  group.add(frontGlass);

  // Royal gold front top guard rail over the pit glass
  const guardRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(pitW + 0.12, 0.055, 0.07)),
    goldBracketMat,
  );
  guardRail.position.set(0, machine.pitFloorY + pitHeight * 0.9, machine.pitFrontZ + 0.015);
  group.add(guardRail);

  let flashEnergy = 0;

  return {
    group,
    triggerCollectionFlash: (intensity) => {
      flashEnergy = Math.min(1.5, flashEnergy + 0.55 + intensity * 0.6);
    },
    update: (dt) => {
      if (flashEnergy > 0.001) {
        flashEnergy = Math.max(0, flashEnergy - dt * 2.2);
      }
      emeraldStripMat.emissiveIntensity = 1.15 + flashEnergy * 2.6;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
