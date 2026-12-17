'use client';

import * as THREE from 'three';
import type { MachineGeometryConfig } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CoinDropBoardAssembly {
  group: THREE.Group;
  flashPeg: (pegPos: { x: number; y: number }) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

/**
 * Builds the tall vertical upper coin-drop board:
 * - Illuminated dark metallic backboard with recessed structural guide rails
 * - Individual lathed metallic pegs with royal-gold collar rings & chrome caps
 * - Angled machined side deflectors
 * - Curved lower transition chute connecting physically to the lower coin shelf
 * - Transparent protective front glass with brushed mounting brackets
 */
export function createCoinDropBoard(
  machine: MachineGeometryConfig,
  textures: ProceduralTextureRegistry,
  isSoftwareGl: boolean,
  lowData: boolean,
): CoinDropBoardAssembly {
  const group = new THREE.Group();
  group.name = 'CoinDropBoard';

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

  const innerW = machine.shelfHalfWidth * 2;
  const boardH = machine.upperBoardTopY - machine.upperBoardBottomY + 0.35;
  const boardCenterY = (machine.upperBoardTopY + machine.upperBoardBottomY) / 2;

  // Dark metallic pegboard backing panel
  const backboardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0c111d,
      metalness: 0.65,
      roughness: 0.42,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.006,
    }),
  );

  const backboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(innerW + 0.12, boardH, 0.14)),
    backboardMat,
  );
  backboard.position.set(0, boardCenterY, machine.upperBoardZ - 0.22);
  backboard.receiveShadow = true;
  group.add(backboard);

  // Subtle architectural vertical guide ribs etched along backboard
  const ribMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b253a,
      metalness: 0.78,
      roughness: 0.32,
    }),
  );
  const ledTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 1.15,
      roughness: 0.2,
    }),
  );

  for (let i = -3; i <= 3; i++) {
    const ribX = i * 0.58;
    const rib = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.032, boardH - 0.2, 0.025)),
      ribMat,
    );
    rib.position.set(ribX, boardCenterY, machine.upperBoardZ - 0.145);
    group.add(rib);
  }

  // Perimeter inner glowing strips framing the drop board
  for (const sign of [-1, 1]) {
    const sideLed = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.028, boardH - 0.14, 0.028)),
      ledTrimMat,
    );
    sideLed.position.set(
      sign * (machine.shelfHalfWidth - 0.01),
      boardCenterY,
      machine.upperBoardZ - 0.06,
    );
    group.add(sideLed);
  }

  // =========================================================================
  // INDIVIDUAL 3D METALLIC PEGS (Composite 3-part: chrome shaft, gold collar, cap)
  // =========================================================================
  const pegShaftMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.14,
    }),
  );
  const pegGoldRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.94,
      roughness: 0.18,
    }),
  );
  const pegCapBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
      metalness: 0.5,
      roughness: 0.22,
    }),
  );

  // Lathe profile for machined peg shaft with rounded front nose
  const pegLathePts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.064, 0),
    new THREE.Vector2(0.064, 0.035),
    new THREE.Vector2(0.048, 0.045),
    new THREE.Vector2(0.048, 0.24),
    new THREE.Vector2(0.04, 0.265),
    new THREE.Vector2(0.001, 0.275),
  ];
  const pegLatheGeo = trackGeo(new THREE.LatheGeometry(pegLathePts, lowData ? 12 : 20));
  pegLatheGeo.rotateX(Math.PI / 2);

  const collarGeo = trackGeo(new THREE.TorusGeometry(0.056, 0.012, 8, lowData ? 12 : 18));
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.018, lowData ? 10 : 16));
  capGeo.rotateX(Math.PI / 2);

  interface PegVisual {
    x: number;
    y: number;
    capMat: THREE.MeshStandardMaterial;
    flash: number;
  }
  const pegVisuals: PegVisual[] = [];

  for (const peg of machine.pegs) {
    const pegGroup = new THREE.Group();
    pegGroup.position.set(peg.x, peg.y, machine.upperBoardZ - 0.15);

    const shaft = new THREE.Mesh(pegLatheGeo, pegShaftMat);
    shaft.castShadow = !lowData;
    pegGroup.add(shaft);

    const collar = new THREE.Mesh(collarGeo, pegGoldRingMat);
    collar.position.z = 0.04;
    pegGroup.add(collar);

    const capMat = trackMat(pegCapBaseMat.clone());
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.z = 0.272;
    pegGroup.add(cap);

    group.add(pegGroup);
    pegVisuals.push({ x: peg.x, y: peg.y, capMat, flash: 0 });
  }

  // =========================================================================
  // ANGLED MACHINED SIDE DEFLECTORS
  // =========================================================================
  const deflectorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.92,
      roughness: 0.22,
    }),
  );
  const defMountMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.8,
      roughness: 0.35,
    }),
  );

  for (const def of machine.deflectors) {
    const defGroup = new THREE.Group();
    defGroup.position.set(def.x, def.y, machine.upperBoardZ);
    defGroup.rotation.z = def.angleZ;

    const blade = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(def.width, def.height, def.depth)),
      deflectorMat,
    );
    defGroup.add(blade);

    const mount = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(def.width * 0.7, def.height * 0.55, def.depth + 0.04)),
      defMountMat,
    );
    mount.position.y = -0.025;
    defGroup.add(mount);

    group.add(defGroup);
  }

  // =========================================================================
  // CURVED LOWER EXIT CHUTE (Physical connection from upper board -> lower shelf)
  // =========================================================================
  const chuteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2434,
      metalness: 0.85,
      roughness: 0.26,
      side: THREE.DoubleSide,
    }),
  );
  // Swept curved ramp guiding coins smoothly forward onto the pusher/lower shelf
  const chuteShape = new THREE.Shape();
  chuteShape.moveTo(0, 0);
  chuteShape.quadraticCurveTo(0.06, -0.34, 0.52, -0.44);
  chuteShape.lineTo(0.52, -0.48);
  chuteShape.quadraticCurveTo(0.02, -0.38, -0.04, 0);
  chuteShape.closePath();

  const chuteGeo = trackGeo(
    new THREE.ExtrudeGeometry(chuteShape, {
      depth: innerW - 0.06,
      bevelEnabled: false,
      curveSegments: 10,
    }),
  );
  // Rotate so extrusion runs along X, curve sweeps along +Z and -Y
  chuteGeo.rotateY(Math.PI / 2);
  const chuteMesh = new THREE.Mesh(chuteGeo, chuteMat);
  chuteMesh.position.set(-(innerW - 0.06) / 2, machine.upperBoardBottomY + 0.36, machine.upperBoardZ - 0.14);
  chuteMesh.receiveShadow = true;
  group.add(chuteMesh);

  // =========================================================================
  // PROTECTIVE TRANSPARENT FRONT GLASS & CORNER MOUNTING CLIPS
  // =========================================================================
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0.05,
      roughness: 0.06,
      transparent: true,
      opacity: isSoftwareGl || lowData ? 0.16 : 0.14,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    }),
  );

  const frontGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(innerW + 0.04, boardH - 0.18)),
    glassMat,
  );
  frontGlass.position.set(0, boardCenterY + 0.05, machine.upperBoardZ + 0.24);
  frontGlass.renderOrder = 10;
  group.add(frontGlass);

  // Brushed gold corner glass standoff bolts
  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12));
  boltGeo.rotateX(Math.PI / 2);
  const boltCoords: Array<[number, number]> = [
    [-machine.shelfHalfWidth + 0.12, machine.upperBoardTopY - 0.12],
    [machine.shelfHalfWidth - 0.12, machine.upperBoardTopY - 0.12],
    [-machine.shelfHalfWidth + 0.12, machine.upperBoardBottomY + 0.22],
    [machine.shelfHalfWidth - 0.12, machine.upperBoardBottomY + 0.22],
  ];
  for (const [bx, by] of boltCoords) {
    const bolt = new THREE.Mesh(boltGeo, pegGoldRingMat);
    bolt.position.set(bx, by, machine.upperBoardZ + 0.25);
    group.add(bolt);
  }

  return {
    group,
    flashPeg: (pegPos) => {
      let closest: PegVisual | null = null;
      let bestDist = Infinity;
      for (const pv of pegVisuals) {
        const d = Math.hypot(pv.x - pegPos.x, pv.y - pegPos.y);
        if (d < bestDist) {
          bestDist = d;
          closest = pv;
        }
      }
      if (closest && bestDist < 0.65) {
        closest.flash = 1.0;
      }
    },
    update: (dt: number) => {
      for (const pv of pegVisuals) {
        if (pv.flash > 0.001) {
          pv.flash = Math.max(0, pv.flash - dt * 3.2);
          pv.capMat.emissive.setHex(pv.flash > 0.35 ? 0xf5d061 : 0x0284c7);
          pv.capMat.emissiveIntensity = 0.6 + pv.flash * 2.8;
        }
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
