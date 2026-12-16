import * as THREE from 'three';
import { PHASE2_INTERACTION_IDS } from '@/lib/japa/phase2/hostAdapter';
import { PHASE3_INTERACTION_IDS } from '@/lib/japa/phase3/hostAdapter';
import { PHASE4_INTERACTION_IDS } from '@/lib/japa/phase4/hostAdapter';
import { AABB2D, BuildingDoorConfig, CityId, InteractablePoint, Vec3 } from '../contracts/types';
import { makeBuildingAABB } from '../sim/collision';
import {
  JAPA_GLB_ASSETS,
  ModelFitSpec,
  UpgradeableAssetSlot,
} from './assetModelLoader';
import { createStorefrontSignTexture, ProceduralTexturePack } from './textures';

export interface BuiltInteriorScene {
  buildingId: string;
  group: THREE.Group;
  spawnPos: Vec3;
  spawnHeading: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  colliders: AABB2D[];
  interactables: InteractablePoint[];
  upgradeSlots: UpgradeableAssetSlot[];
  ambientColor: number;
  ambientIntensity: number;
  dispose: () => void;
}

export function buildFurnishedInterior(
  cityId: CityId,
  building: BuildingDoorConfig,
  textures: ProceduralTexturePack,
): BuiltInteriorScene {
  const group = new THREE.Group();
  group.name = `interior:${building.buildingId}`;

  const colliders: AABB2D[] = [];
  const interactables: InteractablePoint[] = [];
  const upgradeSlots: UpgradeableAssetSlot[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const registerSlot = (
    id: string,
    hostGroup: THREE.Group,
    fallbackGroup: THREE.Group,
    spec: ModelFitSpec,
  ) => {
    upgradeSlots.push({ id, hostGroup, fallbackGroup, spec });
  };

  const addDecorSlot = (
    id: string,
    x: number,
    z: number,
    spec: ModelFitSpec,
    colliderSize?: [number, number],
  ) => {
    const host = new THREE.Group();
    host.position.set(x, 0, z);
    const fallback = new THREE.Group();
    host.add(fallback);
    group.add(host);
    registerSlot(id, host, fallback, spec);
    if (colliderSize) {
      colliders.push(makeBuildingAABB(id, x, z, colliderSize[0], colliderSize[1]));
    }
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  const roomW = 13.5;
  const roomD = 11.2;
  const roomH = 3.9;

  // Floor texture matched to building type
  const floorTex =
    building.interiorType === 'residence'
      ? textures.woodFloorMap
      : building.interiorType === 'cafe_shop'
        ? textures.cafeTileMap
        : textures.officeSlateMap;

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: building.interiorType === 'office' ? 0.35 : 0.62,
      metalness: 0.06,
    }),
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(roomW, roomD)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Ceiling
  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: building.interiorType === 'office' ? 0xe7ecf0 : 0xf4f0e8,
      roughness: 0.9,
    }),
  );
  const ceiling = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(roomW, roomD)), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = roomH;
  group.add(ceiling);

  // Walls with baseboard trim
  const wallColor =
    building.interiorType === 'residence'
      ? 0xe9e2d6
      : building.interiorType === 'cafe_shop'
        ? 0xdccbb5
        : 0xdbe2e8;
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 }));
  const baseboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b352f, roughness: 0.55 }));

  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(roomW, roomH, 0.25)), wallMat);
  backWall.position.set(0, roomH / 2, -roomD / 2);
  backWall.receiveShadow = true;

  const leftWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, roomH, roomD)), wallMat);
  leftWall.position.set(-roomW / 2, roomH / 2, 0);
  leftWall.receiveShadow = true;

  const rightWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.25, roomH, roomD)), wallMat);
  rightWall.position.set(roomW / 2, roomH / 2, 0);
  rightWall.receiveShadow = true;

  // Front wall split around framed exit doorway
  const frontLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.55, roomH, 0.25)), wallMat);
  frontLeft.position.set(-3.975, roomH / 2, roomD / 2);
  const frontRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.55, roomH, 0.25)), wallMat);
  frontRight.position.set(3.975, roomH / 2, roomD / 2);
  const frontHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.4, 0.25)), wallMat);
  frontHeader.position.set(0, roomH - 0.7, roomD / 2);

  // Framed wall art on left wall + potted indoor plant in back-left corner
  const artFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 1.15, 1.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2c241d, roughness: 0.45 })),
  );
  artFrame.position.set(-roomW / 2 + 0.16, 2.05, -0.8);
  const artCanvas = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.1, 0.96, 1.42)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xc27b48, roughness: 0.75 })),
  );
  artCanvas.position.set(-roomW / 2 + 0.17, 2.05, -0.8);
  const plantHost = new THREE.Group();
  plantHost.position.set(-roomW / 2 + 0.95, 0, -roomD / 2 + 0.95);
  const plantFallback = new THREE.Group();
  const pot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 12)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xa65f3c, roughness: 0.8 })),
  );
  pot.position.y = 0.21;
  const plantLeaf = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.42, 1)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x3b6e44, roughness: 0.75 })),
  );
  plantLeaf.position.y = 0.74;
  plantFallback.add(pot, plantLeaf);
  plantHost.add(plantFallback);
  group.add(artFrame, artCanvas, plantHost);
  registerSlot('indoor_palm_corner', plantHost, plantFallback, {
    url: JAPA_GLB_ASSETS.mIndoorPalm,
    fitMode: 'height',
    targetHeight: 1.75,
  });

  // Exit door leaf & frame
  const doorFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.5 }));
  const doorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x61402a, roughness: 0.55 }));
  const doorLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 2.4, 0.1)), doorMat);
  doorLeaf.position.set(0, 1.2, roomD / 2 - 0.05);
  const doorHandle = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.05, 8, 8)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xd6b066, metalness: 0.85, roughness: 0.2 })),
  );
  doorHandle.position.set(0.55, 1.1, roomD / 2 - 0.14);
  const jambL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.5, 0.3)), doorFrameMat);
  jambL.position.set(-0.82, 1.25, roomD / 2);
  const jambR = jambL.clone();
  jambR.position.x = 0.82;
  group.add(backWall, leftWall, rightWall, frontLeft, frontRight, frontHeader, doorLeaf, doorHandle, jambL, jambR);

  // Baseboards
  const bbBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(roomW, 0.14, 0.06)), baseboardMat);
  bbBack.position.set(0, 0.07, -roomD / 2 + 0.14);
  group.add(bbBack);

  // Illuminated daylight window panel on back wall
  const winFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 1.65, 0.12)), doorFrameMat);
  winFrame.position.set(0, 2.0, -roomD / 2 + 0.14);
  const winGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.3, 1.4)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc8dff2,
        emissive: 0x8bb6db,
        emissiveIntensity: 0.55,
        roughness: 0.1,
      }),
    ),
  );
  winGlass.position.set(0, 2.0, -roomD / 2 + 0.21);
  group.add(winFrame, winGlass);

  // Exit interaction
  interactables.push({
    interactionId: `japa:${cityId}:${building.buildingId}:door_exit`,
    type: 'exit_building',
    label: `Exit to ${building.name} Street`,
    actionVerb: 'Exit',
    position: { x: 0, y: 0, z: roomD / 2 - 0.9 },
    radius: 2.1,
    targetId: building.buildingId,
  });

  // Overhead warm or crisp interior lighting (2 unshadowed point lights within budget)
  const lightColor = building.interiorType === 'office' ? 0xf2f7ff : 0xffe4bd;
  const pLight1 = new THREE.PointLight(lightColor, 18, 18, 1.5);
  pLight1.position.set(-2.4, 3.15, -1.0);
  const pLight2 = new THREE.PointLight(lightColor, 18, 18, 1.5);
  pLight2.position.set(2.4, 3.15, 1.0);
  group.add(pLight1, pLight2);

  // Ceiling pendant fixtures
  const lampShadeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.4, metalness: 0.5 }));
  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: lightColor, emissiveIntensity: 1.4 }),
  );
  [
    [-2.4, -1.0],
    [2.4, 1.0],
  ].forEach(([lx, lz]) => {
    const rod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 8)), lampShadeMat);
    rod.position.set(lx, 3.38, lz);
    const shade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.2, 14)), lampShadeMat);
    shade.position.set(lx, 3.15, lz);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 10, 10)), lampBulbMat);
    bulb.position.set(lx, 3.06, lz);
    group.add(rod, shade, bulb);
  });

  // Common furniture materials
  const oakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7d5536, roughness: 0.58 }));
  const fabricMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3d5466, roughness: 0.88 }));
  const cushionMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc28a52, roughness: 0.85 }));
  const metalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.32, metalness: 0.78 }));
  const linenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.88 }));
  const blanketMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2c5c50, roughness: 0.84 }));

  if (building.interiorType === 'residence') {
    // Living area rug
    const rug = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(4.2, 3.0)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x8f4e37, roughness: 0.94 })),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-2.6, 0.02, 0.2);
    group.add(rug);

    // 1. Multi-part Sofa -> Mint 3D Beige Three-Seat Sofa (sittable!)
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(-3.2, 0, -1.3);
    const sofaFallback = new THREE.Group();
    const sofaBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.42, 0.95)), fabricMat);
    sofaBase.position.y = 0.28;
    const sofaBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.55, 0.22)), fabricMat);
    sofaBack.position.set(0, 0.72, -0.38);
    const armL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.36, 0.95)), fabricMat);
    armL.position.set(-1.16, 0.54, 0);
    const armR = armL.clone();
    armR.position.x = 1.16;
    const throwPillow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.34, 0.16)), cushionMat);
    throwPillow.position.set(-0.78, 0.62, -0.18);
    throwPillow.rotation.z = 0.18;
    sofaFallback.add(sofaBase, sofaBack, armL, armR, throwPillow);
    sofaGroup.add(sofaFallback);
    group.add(sofaGroup);
    registerSlot('res_sofa_01', sofaGroup, sofaFallback, {
      url: JAPA_GLB_ASSETS.mSofa,
      fitMode: 'contain',
      targetWidth: 2.55,
      targetHeight: 1.05,
      targetDepth: 1.08,
    });
    colliders.push(makeBuildingAABB('sofa_01', -3.2, -1.3, 2.5, 1.0));
    interactables.push({
      interactionId: `japa:${cityId}:${building.buildingId}:sofa_01:sit`,
      type: 'sit',
      label: 'Living Room Sofa',
      actionVerb: 'Sit',
      position: { x: -3.2, y: 0, z: -0.55 },
      radius: 2.1,
      facingAngle: 0,
      seatOffset: { x: -3.2, y: 0, z: -1.15 },
    });

    // Coffee table
    const cTableTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.08, 0.75)), oakMat);
    cTableTop.position.set(-3.2, 0.44, 0.3);
    const cLegGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.44, 8));
    [
      [-0.6, -0.28],
      [0.6, -0.28],
      [-0.6, 0.28],
      [0.6, 0.28],
    ].forEach(([dx, dz]) => {
      const leg = new THREE.Mesh(cLegGeo, metalMat);
      leg.position.set(-3.2 + dx, 0.22, 0.3 + dz);
      group.add(leg);
    });
    group.add(cTableTop);
    colliders.push(makeBuildingAABB('coffee_table', -3.2, 0.3, 1.4, 0.75));

    // 2. Queen Bed -> Mint 3D Double Bed with Headboard (sleepable!)
    const bedGroup = new THREE.Group();
    bedGroup.position.set(3.4, 0, -2.6);
    const bedFallback = new THREE.Group();
    const bedFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.32, 2.35)), oakMat);
    bedFrame.position.y = 0.2;
    const mattress = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.96, 0.26, 2.2)), linenMat);
    mattress.position.y = 0.48;
    const duvet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 0.28, 1.55)), blanketMat);
    duvet.position.set(0, 0.5, 0.32);
    const headboard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 1.15, 0.14)), oakMat);
    headboard.position.set(0, 0.65, -1.15);
    const pillowL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.16, 0.44)), linenMat);
    pillowL.position.set(-0.46, 0.66, -0.82);
    const pillowR = pillowL.clone();
    pillowR.position.x = 0.46;
    bedFallback.add(bedFrame, mattress, duvet, headboard, pillowL, pillowR);
    bedGroup.add(bedFallback);
    group.add(bedGroup);
    registerSlot('res_bed_01', bedGroup, bedFallback, {
      url: JAPA_GLB_ASSETS.mBed,
      fitMode: 'contain',
      targetWidth: 2.2,
      targetHeight: 1.25,
      targetDepth: 2.35,
    });
    colliders.push(makeBuildingAABB('bed_01', 3.4, -2.6, 2.15, 2.35));
    interactables.push({
      interactionId: `japa:${cityId}:${building.buildingId}:bed_01:sleep`,
      type: 'sleep',
      label: 'Queen Bed',
      actionVerb: 'Rest',
      position: { x: 2.0, y: 0, z: -2.2 },
      radius: 2.3,
      facingAngle: 0,
      seatOffset: { x: 3.4, y: 0, z: -2.8 },
    });

    // 3. Kitchenette Counter & Stove Appliance
    const kitchenBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.9, 0.8)), oakMat);
    kitchenBase.position.set(3.7, 0.45, 2.1);
    const counterTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.26, 0.08, 0.86)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.25 })),
    );
    counterTop.position.set(3.7, 0.94, 2.1);
    const stovePlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.04, 0.58)), metalMat);
    stovePlate.position.set(3.0, 1.0, 2.1);
    const kettle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.2, 10)), metalMat);
    kettle.position.set(3.15, 1.12, 2.1);
    group.add(kitchenBase, counterTop, stovePlate, kettle);
    colliders.push(makeBuildingAABB('kitchen_01', 3.7, 2.1, 3.26, 0.86));
    interactables.push({
      interactionId: `japa:${cityId}:${building.buildingId}:kitchen_stove:use`,
      type: 'use_appliance',
      label: 'Kitchenette & Kettle',
      actionVerb: 'Prepare Meal',
      position: { x: 3.3, y: 0, z: 1.2 },
      radius: 2.0,
    });

    // 4. Quaternius Fridge (interactive!) & Bookshelf enriching the residence
    addDecorSlot(
      'res_fridge_01',
      5.85,
      2.05,
      { url: JAPA_GLB_ASSETS.qFridge, fitMode: 'height', targetHeight: 1.95, rotationY: -Math.PI / 2 },
      [0.85, 0.85],
    );
    interactables.push({
      interactionId: PHASE2_INTERACTION_IDS.fridgeTake(cityId, building.buildingId),
      type: 'fridge_take',
      label: 'Refrigerator',
      actionVerb: 'Open Fridge',
      position: { x: 5.05, y: 0, z: 1.2 },
      radius: 1.9,
    });
    addDecorSlot(
      'res_bookshelf_01',
      -3.2,
      -5.05,
      { url: JAPA_GLB_ASSETS.qBookshelf, fitMode: 'height', targetHeight: 2.05, rotationY: 0 },
      [1.3, 0.55],
    );

    // 5. Phase 2 Walk-in Bathroom Shower & Wash Corner (back-right corner, clear of Queen Bed)
    const showerGroup = new THREE.Group();
    showerGroup.position.set(5.8, 0, -4.65);
    const tileMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcad3d8, roughness: 0.35, metalness: 0.08 }));
    const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc7cdd4, roughness: 0.2, metalness: 0.88 }));
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8ecf5,
        transparent: true,
        opacity: 0.32,
        roughness: 0.12,
        metalness: 0.15,
      }),
    );
    const tray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.08, 1.5)), linenMat);
    tray.position.y = 0.04;
    const tileBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 2.45, 0.06)), tileMat);
    tileBack.position.set(0, 1.25, -0.72);
    const tileRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 2.45, 1.48)), tileMat);
    tileRight.position.set(0.72, 1.25, 0);
    const glassPartition = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 2.25, 1.42)), glassMat);
    glassPartition.position.set(-0.72, 1.16, 0);
    const riserPipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.85, 8)), chromeMat);
    riserPipe.position.set(0.1, 1.35, -0.64);
    const showerHead = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.1, 0.05, 12)), chromeMat);
    showerHead.position.set(0.1, 2.25, -0.4);
    const mixer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.08, 0.08)), chromeMat);
    mixer.position.set(0.1, 1.15, -0.62);
    showerGroup.add(tray, tileBack, tileRight, glassPartition, riserPipe, showerHead, mixer);
    group.add(showerGroup);
    colliders.push(makeBuildingAABB('bathroom_shower', 5.8, -4.65, 1.5, 1.5));
    interactables.push({
      interactionId: PHASE2_INTERACTION_IDS.bathroomShower(cityId, building.buildingId),
      type: 'hygiene_shower',
      label: 'Walk-in Shower',
      actionVerb: 'Take Shower',
      position: { x: 4.85, y: 0, z: -3.65 },
      radius: 2.1,
    });

    // 6. Phase 2 Home Exercise Mat & Dumbbells (front-left open space)
    const matGroup = new THREE.Group();
    matGroup.position.set(-3.6, 0, 3.15);
    const yogaMat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.9, 0.025, 0.82)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x3b6359, roughness: 0.85 })),
    );
    yogaMat.position.y = 0.015;
    const yogaRoll = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.82, 12)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x2f5048, roughness: 0.85 })),
    );
    yogaRoll.rotation.x = Math.PI / 2;
    yogaRoll.position.set(-0.92, 0.08, 0);
    // Pair of home dumbbells next to the mat
    const dbBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 8)), chromeMat);
    dbBar.rotation.z = Math.PI / 2;
    dbBar.position.set(0.75, 0.09, -0.58);
    const dbPlateL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10)), metalMat);
    dbPlateL.rotation.z = Math.PI / 2;
    dbPlateL.position.set(0.62, 0.09, -0.58);
    const dbPlateR = dbPlateL.clone();
    dbPlateR.position.x = 0.88;
    matGroup.add(yogaMat, yogaRoll, dbBar, dbPlateL, dbPlateR);
    group.add(matGroup);
    interactables.push({
      interactionId: PHASE2_INTERACTION_IDS.homeMat(cityId, building.buildingId),
      type: 'home_exercise',
      label: 'Home Exercise Mat',
      actionVerb: 'Work Out',
      position: { x: -3.6, y: 0, z: 3.15 },
      radius: 1.9,
      facingAngle: 0,
    });

    // 7. Phase 3 Home Study Desk & Laptop Corner (left wall, clear of sofa & yoga mat)
    const studyDeskGroup = new THREE.Group();
    studyDeskGroup.position.set(-5.7, 0, 1.25);
    const studyTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.06, 1.38)), oakMat);
    studyTop.position.y = 0.75;
    const studyLegA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.72, 0.06)), metalMat);
    studyLegA.position.set(0, 0.36, -0.62);
    const studyLegB = studyLegA.clone();
    studyLegB.position.z = 0.62;
    const laptopBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.02, 0.42)), metalMat);
    laptopBase.position.set(0.05, 0.79, 0);
    const laptopScreen = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.28, 0.4)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x192535, emissive: 0x4580b5, emissiveIntensity: 0.65 })),
    );
    laptopScreen.position.set(-0.1, 0.93, 0);
    laptopScreen.rotation.z = -0.18;
    const bookStack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.1, 0.32)), blanketMat);
    bookStack.position.set(-0.04, 0.83, -0.44);
    studyDeskGroup.add(studyTop, studyLegA, studyLegB, laptopBase, laptopScreen, bookStack);
    group.add(studyDeskGroup);
    colliders.push(makeBuildingAABB('res_study_desk', -5.7, 1.25, 0.8, 1.4));
    interactables.push({
      interactionId: PHASE3_INTERACTION_IDS.schoolDesk(cityId, building.buildingId),
      type: 'school_desk',
      label: 'Home Study Desk',
      actionVerb: 'Study Course',
      position: { x: -4.8, y: 0, z: 1.25 },
      radius: 1.85,
      facingAngle: -Math.PI / 2,
    });
    interactables.push({
      interactionId: PHASE4_INTERACTION_IDS.residenceLounge(cityId, building.buildingId),
      type: 'social_venue',
      label: 'Residence Sitting Lounge',
      actionVerb: 'Host Friend or Partner',
      position: { x: 0.4, y: 0, z: 0.4 },
      radius: 2.0,
      facingAngle: Math.PI,
      metadata: { venueId: 'venue.global.residence_lounge' },
    });
  } else if (building.interiorType === 'cafe_shop') {
    // 1. Espresso & Pastry Service Counter
    const counterBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 1.02, 0.95)), oakMat);
    counterBody.position.set(0, 0.51, -2.5);
    const counterSlab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(5.3, 0.08, 1.05)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xede8dc, roughness: 0.22 })),
    );
    counterSlab.position.set(0, 1.06, -2.5);
    const espressoMachine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.48, 0.46)), metalMat);
    espressoMachine.position.set(-1.3, 1.34, -2.55);
    const pastryCase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.4, 0.44, 0.54)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd6e6ee, transparent: true, opacity: 0.55, roughness: 0.1 })),
    );
    pastryCase.position.set(1.1, 1.32, -2.45);

    const menuTex = createStorefrontSignTexture(building.name, 'ESPRESSO · PASTRIES · LOCAL PLATES', '#1f2328', '#f5e7c6');
    disposableTex.push(menuTex);
    const menuBoard = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(3.4, 0.95)),
      trackMat(new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.4 })),
    );
    menuBoard.position.set(0, 2.35, -roomD / 2 + 0.24);
    group.add(counterBody, counterSlab, espressoMachine, pastryCase, menuBoard);
    colliders.push(makeBuildingAABB('cafe_counter', 0, -2.5, 5.3, 1.05));
    interactables.push({
      interactionId: `japa:${cityId}:${building.buildingId}:shop_counter:order`,
      type: 'shop_counter',
      label: `${building.name} Counter`,
      actionVerb: 'Order at Counter',
      position: { x: 0.5, y: 0, z: -1.45 },
      radius: 2.1,
    });
    interactables.push({
      interactionId: PHASE3_INTERACTION_IDS.cafeShift(cityId, building.buildingId),
      type: 'cafe_shift',
      label: `${building.name} Barista Station`,
      actionVerb: 'Work Café Shift',
      position: { x: -2.25, y: 0, z: -1.45 },
      radius: 1.9,
    });

    // 2. Two Café Tables -> Mint 3D Bistro Tables + Quaternius Chairs
    const tablePositions = [
      { id: 'table_a', x: -3.2, z: 1.0 },
      { id: 'table_b', x: 3.2, z: 1.0 },
    ];
    for (const tp of tablePositions) {
      const tableHost = new THREE.Group();
      tableHost.position.set(tp.x, 0, tp.z);
      const tableFallback = new THREE.Group();
      const top = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 16)), oakMat);
      top.position.y = 0.76;
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.12, 0.74, 10)), metalMat);
      post.position.y = 0.37;
      tableFallback.add(top, post);
      tableHost.add(tableFallback);
      group.add(tableHost);
      registerSlot(`cafe_${tp.id}`, tableHost, tableFallback, {
        url: JAPA_GLB_ASSETS.mCafeBistroTable,
        fitMode: 'contain',
        targetWidth: 1.32,
        targetHeight: 0.82,
        targetDepth: 1.32,
      });

      const chairHost = new THREE.Group();
      chairHost.position.set(tp.x, 0, tp.z + 0.92);
      const chairFallback = new THREE.Group();
      const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.08, 0.48)), fabricMat);
      seat.position.y = 0.46;
      const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.46, 0.07)), fabricMat);
      back.position.set(0, 0.72, 0.22);
      chairFallback.add(seat, back);
      chairHost.add(chairFallback);
      group.add(chairHost);
      registerSlot(`cafe_chair_${tp.id}`, chairHost, chairFallback, {
        url: JAPA_GLB_ASSETS.qChair,
        fitMode: 'height',
        targetHeight: 0.92,
        rotationY: Math.PI,
      });

      colliders.push(makeBuildingAABB(tp.id, tp.x, tp.z, 1.25, 1.25));
      interactables.push({
        interactionId: `japa:${cityId}:${building.buildingId}:${tp.id}:sit`,
        type: 'sit',
        label: 'Café Table Seat',
        actionVerb: 'Sit',
        position: { x: tp.x, y: 0, z: tp.z + 1.3 },
        radius: 1.9,
        facingAngle: Math.PI,
        seatOffset: { x: tp.x, y: 0, z: tp.z + 0.88 },
      });
    }

    const cafeVenueId =
      cityId === 'london'
        ? 'venue.london.thames_roastery'
        : cityId === 'atlanta'
          ? 'venue.atlanta.peachtree_provisions'
          : 'venue.lagos.buka_espresso';
    interactables.push({
      interactionId: PHASE4_INTERACTION_IDS.cafeSocialTable(cityId, building.buildingId),
      type: 'social_venue',
      label: `${building.name} Social Table`,
      actionVerb: 'Socialize at Table',
      position: { x: 0, y: 0, z: 1.2 },
      radius: 2.1,
      facingAngle: Math.PI,
      metadata: { venueId: cafeVenueId },
    });

    addDecorSlot('cafe_plant_right', roomW / 2 - 0.95, -roomD / 2 + 0.95, {
      url: JAPA_GLB_ASSETS.qHouseplant1,
      fitMode: 'height',
      targetHeight: 1.45,
    });
  } else {
    // Office / Studio interior
    const deskPositions = [
      { id: 'desk_01', x: -3.1, z: -1.6 },
      { id: 'desk_02', x: 3.1, z: -1.6 },
    ];
    const screenMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x162230, emissive: 0x3b76a8, emissiveIntensity: 0.65, roughness: 0.2 }),
    );
    for (const dp of deskPositions) {
      const deskHost = new THREE.Group();
      deskHost.position.set(dp.x, 0, dp.z);
      const deskFallback = new THREE.Group();
      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.08, 0.95)), oakMat);
      top.position.y = 0.76;
      const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.74, 0.88)), metalMat);
      sideL.position.set(-0.98, 0.37, 0);
      const sideR = sideL.clone();
      sideR.position.x = 0.98;
      const monitor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.4, 0.05)), screenMat);
      monitor.position.set(0, 1.06, -0.22);
      deskFallback.add(top, sideL, sideR, monitor);
      deskHost.add(deskFallback);
      group.add(deskHost);
      registerSlot(`office_${dp.id}`, deskHost, deskFallback, {
        url: JAPA_GLB_ASSETS.mOfficeDesk,
        fitMode: 'contain',
        targetWidth: 2.15,
        targetHeight: 0.95,
        targetDepth: 1.05,
      });

      const chairHost = new THREE.Group();
      chairHost.position.set(dp.x, 0, dp.z + 0.82);
      const chairFallback = new THREE.Group();
      const chairSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.09, 0.54)), fabricMat);
      chairSeat.position.y = 0.48;
      const chairBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.56, 0.08)), fabricMat);
      chairBack.position.set(0, 0.8, 0.24);
      chairFallback.add(chairSeat, chairBack);
      chairHost.add(chairFallback);
      group.add(chairHost);
      registerSlot(`office_chair_${dp.id}`, chairHost, chairFallback, {
        url: JAPA_GLB_ASSETS.mOfficeChair,
        fitMode: 'contain',
        targetWidth: 0.78,
        targetHeight: 1.15,
        targetDepth: 0.78,
        rotationY: Math.PI,
      });

      colliders.push(makeBuildingAABB(dp.id, dp.x, dp.z, 2.1, 0.95));
      const isStudioDesk = dp.id === 'desk_02';
      interactables.push({
        interactionId: isStudioDesk
          ? PHASE3_INTERACTION_IDS.studioDesk(cityId, building.buildingId)
          : PHASE3_INTERACTION_IDS.officeDesk(cityId, building.buildingId),
        type: isStudioDesk ? 'studio_desk' : 'office_desk',
        label: isStudioDesk ? 'Creative & Studio Workstation' : 'Operations Workstation Desk',
        actionVerb: isStudioDesk ? 'Work Studio Shift' : 'Work Office Shift',
        position: { x: dp.x, y: 0, z: dp.z + 1.35 },
        radius: 2.0,
        facingAngle: Math.PI,
        seatOffset: { x: dp.x, y: 0, z: dp.z + 0.78 },
      });
    }

    // Reception / conference table with Phase 3 Office Training & Study Terminal
    const confTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.09, 1.25)), oakMat);
    confTop.position.set(0, 0.76, 1.6);
    const confBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.72, 0.45)), metalMat);
    confBase.position.set(0, 0.36, 1.6);
    const trainLaptopBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.025, 0.32)), metalMat);
    trainLaptopBase.position.set(0, 0.82, 1.75);
    const trainLaptopScreen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.28, 0.03)), screenMat);
    trainLaptopScreen.position.set(0, 0.96, 1.58);
    trainLaptopScreen.rotation.x = -0.18;
    group.add(confTop, confBase, trainLaptopBase, trainLaptopScreen);
    colliders.push(makeBuildingAABB('conf_table', 0, 1.6, 2.8, 1.25));
    interactables.push({
      interactionId: PHASE3_INTERACTION_IDS.officeTraining(cityId, building.buildingId),
      type: 'office_training',
      label: 'Office Training Terminal',
      actionVerb: 'Study Course',
      position: { x: 0, y: 0, z: 2.55 },
      radius: 2.0,
      facingAngle: Math.PI,
    });

    addDecorSlot(
      'office_bookshelf',
      5.1,
      -4.85,
      { url: JAPA_GLB_ASSETS.qBookshelf, fitMode: 'height', targetHeight: 2.1, rotationY: 0 },
      [1.3, 0.55],
    );
    addDecorSlot('office_plant_right', roomW / 2 - 0.95, 3.6, {
      url: JAPA_GLB_ASSETS.qHouseplant2,
      fitMode: 'height',
      targetHeight: 1.45,
    });
  }

  return {
    buildingId: building.buildingId,
    group,
    spawnPos: { x: 0, y: 0, z: roomD / 2 - 1.45 },
    spawnHeading: Math.PI,
    bounds: {
      minX: -roomW / 2 + 0.45,
      maxX: roomW / 2 - 0.45,
      minZ: -roomD / 2 + 0.45,
      maxZ: roomD / 2 - 0.45,
    },
    colliders,
    interactables,
    upgradeSlots,
    ambientColor: lightColor,
    ambientIntensity: building.interiorType === 'office' ? 0.95 : 0.78,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    },
  };
}
