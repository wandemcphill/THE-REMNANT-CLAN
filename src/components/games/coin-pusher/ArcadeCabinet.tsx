'use client';

import * as THREE from 'three';
import type { MachineGeometryConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface ArcadeCabinetAssembly {
  group: THREE.Group;
  studioAccentLights: THREE.MeshStandardMaterial[];
  update: (elapsed: number, excitement: number) => void;
  dispose: () => void;
}

/**
 * Builds the composite 3D TRC Arena — Drop Zone arcade cabinet chassis,
 * royal-gold & electric-blue illuminated crown marquee, structural pillars,
 * heavy studio pedestal, and surrounding television game-show studio stage.
 */
export function createArcadeCabinet(
  machine: MachineGeometryConfig,
  textures: ProceduralTextureRegistry,
  lowData: boolean,
): ArcadeCabinetAssembly {
  const group = new THREE.Group();
  group.name = 'ArcadeCabinetAndStudio';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const studioAccentLights: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Materials (varied roughness/metalness across adjacent structural parts)
  const darkAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111622,
      metalness: 0.72,
      roughness: 0.36,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.008,
    }),
  );

  const matteChassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0a0d14,
      metalness: 0.35,
      roughness: 0.68,
    }),
  );

  const royalGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.2,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.004,
    }),
  );

  const electricBlueLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x2563eb,
      emissiveIntensity: 1.85,
      roughness: 0.15,
      metalness: 0.1,
    }),
  );
  studioAccentLights.push(electricBlueLedMat);

  const goldLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xd4af37,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.2,
    }),
  );
  studioAccentLights.push(goldLedMat);

  const emeraldAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.15,
    }),
  );

  const marqueeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.marqueeMap,
      emissive: 0xffffff,
      emissiveMap: textures.marqueeMap,
      emissiveIntensity: 0.52,
      roughness: 0.28,
      metalness: 0.35,
    }),
  );

  // =========================================================================
  // 1. TELEVISION GAME-SHOW STUDIO STAGE FLOOR & ARCHITECTURAL TRUSSES
  // =========================================================================
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stageFloorMap,
      roughness: 0.42,
      metalness: 0.45,
    }),
  );
  const stageFloor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(16, 16.5, 0.24, lowData ? 28 : 56)),
    floorMat,
  );
  stageFloor.position.set(0, -0.12, 0.5);
  stageFloor.receiveShadow = true;
  group.add(stageFloor);

  // Raised center machine dais (2-step broadcast plinth)
  const daisLower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.6, 4.95, 0.14, lowData ? 24 : 48)),
    matteChassisMat,
  );
  daisLower.position.set(0, 0.07, 0.25);
  daisLower.receiveShadow = true;
  group.add(daisLower);

  const daisRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.64, 0.032, 10, lowData ? 32 : 64)),
    electricBlueLedMat,
  );
  daisRing.rotation.x = Math.PI / 2;
  daisRing.position.set(0, 0.145, 0.25);
  group.add(daisRing);

  // Contact shadow disc directly beneath cabinet pedestal
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );
  const cabinetShadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 5.8)), shadowMat);
  cabinetShadow.rotation.x = -Math.PI / 2;
  cabinetShadow.position.set(0, 0.146, 0.22);
  group.add(cabinetShadow);

  // Studio curved backdrop light ribs & vertical broadcast columns behind machine
  const backdropGroup = new THREE.Group();
  const columnCount = 7;
  for (let i = 0; i < columnCount; i++) {
    const angle = -0.95 + (i / (columnCount - 1)) * 1.9;
    const radius = 9.4;
    const cx = Math.sin(angle) * radius;
    const cz = -Math.cos(angle) * radius + 1.2;

    const pillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 8.8, 0.36)),
      matteChassisMat,
    );
    pillar.position.set(cx, 4.4, cz);
    pillar.lookAt(0, 4.4, 1.2);
    backdropGroup.add(pillar);

    // Vertical illuminated blue/gold studio light rib on pillar face
    const strip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 7.6, 0.06)),
      i % 2 === 0 ? electricBlueLedMat : goldLedMat,
    );
    strip.position.set(cx * 0.96, 4.4, cz * 0.96 + 0.05);
    strip.lookAt(0, 4.4, 1.2);
    backdropGroup.add(strip);
  }

  // Overhead curved studio lighting truss arch
  const archRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(6.8, 0.11, 10, lowData ? 24 : 44, Math.PI)),
    darkAnodizedMat,
  );
  archRing.position.set(0, 3.2, -2.9);
  backdropGroup.add(archRing);

  const archGlow = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(6.62, 0.032, 8, lowData ? 24 : 44, Math.PI)),
    electricBlueLedMat,
  );
  archGlow.position.set(0, 3.2, -2.85);
  backdropGroup.add(archGlow);

  group.add(backdropGroup);

  // =========================================================================
  // 2. ARCADE CABINET LOWER PEDESTAL & MAIN STRUCTURAL FRAME
  // =========================================================================
  const innerW = machine.shelfHalfWidth * 2; // 4.24m
  const cabW = innerW + 0.64; // 4.88m outer width

  // Rear heavy pedestal core (supporting lower playfield and upper drop board)
  const pedestalCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW, 1.56, 3.45)),
    darkAnodizedMat,
  );
  pedestalCore.position.set(0, 0.92, -0.15);
  pedestalCore.castShadow = true;
  pedestalCore.receiveShadow = true;
  group.add(pedestalCore);

  // Pedestal base plinth with royal gold foot molding
  const basePlinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW + 0.24, 0.22, 4.35)),
    matteChassisMat,
  );
  basePlinth.position.set(0, 0.25, 0.3);
  basePlinth.receiveShadow = true;
  group.add(basePlinth);

  const baseGoldTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW + 0.28, 0.045, 4.39)),
    royalGoldMat,
  );
  baseGoldTrim.position.set(0, 0.37, 0.3);
  group.add(baseGoldTrim);

  // Front lower skirt below collection pit (emerald studio floor glow accent)
  const frontSkirt = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW - 0.12, 0.56, 0.95)),
    darkAnodizedMat,
  );
  frontSkirt.position.set(0, 0.64, 1.92);
  frontSkirt.receiveShadow = true;
  group.add(frontSkirt);

  const frontSkirtTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(innerW - 0.1, 0.04, 0.04)),
    emeraldAccentMat,
  );
  frontSkirtTrim.position.set(0, 0.72, 2.41);
  group.add(frontSkirtTrim);

  // =========================================================================
  // 3. TALL VERTICAL SIDE PILLARS & UPPER MARQUEE CROWN
  // =========================================================================
  const pillarHeight = 4.45;
  const pillarCenterY = 1.65 + pillarHeight / 2;

  for (const sign of [-1, 1]) {
    const px = sign * (machine.shelfHalfWidth + 0.22);

    // Rear main structural tower pillar
    const mainPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, pillarHeight, 0.92)),
      darkAnodizedMat,
    );
    mainPillar.position.set(px, pillarCenterY, machine.upperBoardZ - 0.06);
    mainPillar.castShadow = true;
    mainPillar.receiveShadow = true;
    group.add(mainPillar);

    // Beveled royal gold outer flange on pillar
    const goldFlange = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, pillarHeight + 0.08, 0.98)),
      royalGoldMat,
    );
    goldFlange.position.set(px + sign * 0.19, pillarCenterY, machine.upperBoardZ - 0.06);
    group.add(goldFlange);

    // Recessed electric-blue vertical LED light channel facing audience
    const ledChannel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.055, pillarHeight - 0.3, 0.05)),
      electricBlueLedMat,
    );
    ledChannel.position.set(px, pillarCenterY, machine.upperBoardZ + 0.42);
    group.add(ledChannel);

    // Lower forward-swept side arm enclosing the coin shelf & pit sides
    const lowerSideWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.34, 0.76, 3.35)),
      darkAnodizedMat,
    );
    lowerSideWall.position.set(px, 1.88, 0.72);
    lowerSideWall.castShadow = true;
    lowerSideWall.receiveShadow = true;
    group.add(lowerSideWall);

    const armGoldCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.055, 3.38)),
      royalGoldMat,
    );
    armGoldCap.position.set(px, 2.28, 0.72);
    group.add(armGoldCap);
  }

  // Heavy Top Marquee Crown Housing above the upper drop board
  const crownY = machine.upperBoardTopY + 0.56;
  const crownHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW + 0.32, 0.96, 1.16)),
    darkAnodizedMat,
  );
  crownHousing.position.set(0, crownY, machine.upperBoardZ + 0.04);
  crownHousing.castShadow = true;
  group.add(crownHousing);

  // Top royal-gold stepped cornice
  const crownCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabW + 0.48, 0.12, 1.28)),
    royalGoldMat,
  );
  crownCap.position.set(0, crownY + 0.52, machine.upperBoardZ + 0.04);
  group.add(crownCap);

  // Illuminated TRC ARENA — DROP ZONE front marquee plate
  const marqueePanel = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(cabW - 0.12, 0.78)),
    marqueeMat,
  );
  marqueePanel.position.set(0, crownY, machine.upperBoardZ + 0.635);
  group.add(marqueePanel);

  // Subtle gold LED rim below marquee illuminating the upper pegboard
  const upperLightBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(innerW - 0.1, 0.045, 0.08)),
    goldLedMat,
  );
  upperLightBar.position.set(0, machine.upperBoardTopY + 0.06, machine.upperBoardZ + 0.25);
  group.add(upperLightBar);

  return {
    group,
    studioAccentLights,
    update: (elapsed: number, excitement: number) => {
      const shimmer = 1.65 + Math.sin(elapsed * 2.2) * 0.2 + excitement * 1.1;
      electricBlueLedMat.emissiveIntensity = shimmer;
      goldLedMat.emissiveIntensity = 1.2 + Math.cos(elapsed * 1.8) * 0.16 + excitement * 0.9;
      emeraldAccentMat.emissiveIntensity = 1.1 + excitement * 1.4;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
