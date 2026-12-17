import * as THREE from 'three';
import { PHASE2_INTERACTION_IDS } from '@/lib/japa/phase2/hostAdapter';
import { PHASE3_INTERACTION_IDS } from '@/lib/japa/phase3/hostAdapter';
import { PHASE4_INTERACTION_IDS } from '@/lib/japa/phase4/hostAdapter';
import { PHASE5_INTERACTION_IDS } from '@/lib/japa/phase5/hostAdapter';
import { PHASE7_INTERACTION_IDS } from '@/lib/japa/phase7/hostAdapter';
import { PHASE8_INTERACTION_IDS } from '@/lib/japa/phase8/hostAdapter';
import { PHASE9_INTERACTION_IDS } from '@/lib/japa/phase9/hostAdapter';
import {
  AABB2D,
  AraVehicleSpec,
  BuildingDoorConfig,
  CityConfig,
  InteractablePoint,
  WorldCharacterConfig,
} from '../contracts/types';
import { makeBuildingAABB } from '../sim/collision';
import { createVehicleState, VehicleRuntimeState } from '../sim/vehiclePhysics';
import {
  JAPA_GLB_ASSETS,
  ModelFitSpec,
  UpgradeableAssetSlot,
} from './assetModelLoader';
import { exteriorForEnterable, LAGOS_HERITAGE } from './heritageMeshes';
import { ArticulatedHumanRig, createArticulatedHuman } from './humanCharacter';
import { createStorefrontSignTexture, ProceduralTexturePack } from './textures';
import { createVehicleRig, VehicleVisualRig } from './vehicles';

export interface ActiveWorldNpc {
  config: WorldCharacterConfig;
  rig: ArticulatedHumanRig;
  x: number;
  z: number;
  heading: number;
  waypointIndex: number;
  pauseTimer: number;
  greetWaveTimer: number;
}

export interface ActiveVehicleInstance {
  configIndex: number;
  vehicleId: string;
  assetId: string;
  displayName: string;
  profileId: string;
  araVehicle?: AraVehicleSpec;
  state: VehicleRuntimeState;
  rig: VehicleVisualRig;
}

export interface BuiltCityDistrict {
  city: CityConfig;
  group: THREE.Group;
  colliders: AABB2D[];
  staticInteractables: InteractablePoint[];
  vehicles: ActiveVehicleInstance[];
  npcs: ActiveWorldNpc[];
  nightLampMats: THREE.MeshStandardMaterial[];
  windowGlowMats: THREE.MeshStandardMaterial[];
  nightPointLights: THREE.PointLight[];
  roadMaterial: THREE.MeshStandardMaterial;
  upgradeSlots: UpgradeableAssetSlot[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  dispose: () => void;
}

function createRegionalTree(
  style: CityConfig['treeStyle'],
  trunkMat: THREE.Material,
  foliageMat: THREE.Material,
  accentFoliageMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const tree = new THREE.Group();

  if (style === 'royal_palm') {
    // Segmented tall tropical palm with curved crown & 6 radiating fronds
    const trunkLower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 3.0, 9), trunkMat);
    trunkLower.position.y = 1.5;
    trunkLower.castShadow = true;
    const trunkUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 2.8, 9), trunkMat);
    trunkUpper.position.set(0.12, 4.3, 0);
    trunkUpper.rotation.z = -0.06;
    trunkUpper.castShadow = true;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.75, 8), accentFoliageMat);
    crown.position.set(0.2, 5.85, 0);
    tree.add(trunkLower, trunkUpper, crown);

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const frondGroup = new THREE.Group();
      frondGroup.position.set(0.2, 6.1, 0);
      frondGroup.rotation.y = angle;
      const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 1.55), foliageMat);
      blade1.position.set(0, 0.22, 0.75);
      blade1.rotation.x = -0.25;
      const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 1.35), accentFoliageMat);
      blade2.position.set(0, -0.02, 1.95);
      blade2.rotation.x = 0.42;
      frondGroup.add(blade1, blade2);
      tree.add(frondGroup);
    }
  } else if (style === 'london_plane') {
    // Broad urban deciduous London plane tree with mottled bark & layered canopy
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 3.2, 10), trunkMat);
    trunk.position.y = 1.6;
    trunk.castShadow = true;
    const branchL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 1.8, 8), trunkMat);
    branchL.position.set(-0.55, 3.4, 0.2);
    branchL.rotation.z = 0.55;
    const branchR = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 1.8, 8), trunkMat);
    branchR.position.set(0.55, 3.5, -0.2);
    branchR.rotation.z = -0.5;
    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.7, 1), foliageMat);
    c1.position.set(0, 4.9, 0);
    c1.scale.set(1.15, 0.92, 1.1);
    c1.castShadow = true;
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 1), accentFoliageMat);
    c2.position.set(-0.95, 4.35, 0.55);
    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 1), foliageMat);
    c3.position.set(0.95, 4.45, -0.45);
    tree.add(trunk, branchL, branchR, c1, c2, c3);
  } else {
    // Southern Oak: wide spreading canopy with sturdy trunk
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.7, 10), trunkMat);
    trunk.position.y = 1.35;
    trunk.castShadow = true;
    const cMain = new THREE.Mesh(new THREE.DodecahedronGeometry(2.05, 1), foliageMat);
    cMain.position.set(0, 4.3, 0);
    cMain.scale.set(1.3, 0.82, 1.25);
    cMain.castShadow = true;
    const cSideA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 1), accentFoliageMat);
    cSideA.position.set(1.2, 3.85, 0.65);
    const cSideB = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), foliageMat);
    cSideB.position.set(-1.15, 3.9, -0.55);
    tree.add(trunk, cMain, cSideA, cSideB);
  }

  tree.scale.setScalar(scale);
  return tree;
}

function buildEnterableBuilding(
  city: CityConfig,
  b: BuildingDoorConfig,
  textures: ProceduralTexturePack,
  windowGlowMat: THREE.MeshStandardMaterial,
  disposableTex: THREE.Texture[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = b.buildingId;
  const { x, z, width, depth, height, floors } = b.footprint;
  group.position.set(x, 0, z);

  // Facing direction toward main boulevard (x = 0)
  const facingDir = x < 0 ? 1 : -1;

  const useBrick = city.architectureStyle === 'georgian_brick' || (city.architectureStyle === 'piedmont_midrise' && b.interiorType === 'residence');
  const wallMat = new THREE.MeshStandardMaterial({
    color: b.facadeColor,
    map: useBrick ? textures.brickMap : textures.stuccoMap,
    ...(useBrick ? { bumpMap: textures.brickBump, bumpScale: 0.04 } : {}),
    roughness: useBrick ? 0.82 : 0.72,
    metalness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: b.trimColor,
    roughness: 0.52,
    metalness: 0.18,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: city.architectureStyle === 'georgian_brick' ? 0x353940 : 0x5c5b58,
    roughness: 0.85,
  });

  // Ground-floor stone plinth + main volume
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.25, 0.55, depth + 0.25), trimMat);
  plinth.position.y = 0.275;
  plinth.receiveShadow = true;

  const mainMass = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wallMat);
  mainMass.position.y = height / 2;
  mainMass.castShadow = true;
  mainMass.receiveShadow = true;
  group.add(plinth, mainMass);

  // Architectural cornice & rooftop parapet + HVAC/water-tank silhouette details
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.45, depth + 0.5), trimMat);
  cornice.position.y = height + 0.2;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.65, depth - 0.3), roofMat);
  parapet.position.y = height + 0.42;
  const hvac = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.28, 0.95, depth * 0.24),
    new THREE.MeshStandardMaterial({ color: 0x6b727a, roughness: 0.6, metalness: 0.4 }),
  );
  hvac.position.set(-facingDir * width * 0.16, height + 1.15, -depth * 0.15);
  group.add(cornice, parapet, hvac);

  // Horizontal floor bands + recessed window bays on street-facing facade
  const faceX = facingDir * (width / 2 + 0.06);
  const floorHeight = height / floors;
  const cols = 3;
  const colSpacing = depth / (cols + 0.6);

  for (let f = 1; f < floors; f++) {
    const bandY = f * floorHeight;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, depth + 0.22), trimMat);
    band.position.set(facingDir * (width / 2), bandY, 0);
    group.add(band);

    for (let c = 0; c < cols; c++) {
      const wz = (c - (cols - 1) / 2) * colSpacing;
      const wy = bandY + floorHeight * 0.52;
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 1.35), trimMat);
      winFrame.position.set(faceX, wy, wz);
      const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.32, 1.12), windowGlowMat);
      winPane.position.set(faceX + facingDir * 0.02, wy, wz);
      group.add(winFrame, winPane);

      // Balconies for Lagos tropical modern or Georgian window sills
      if (city.architectureStyle === 'tropical_modern' && b.interiorType === 'residence') {
        const balcSlab = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 1.7), trimMat);
        balcSlab.position.set(faceX + facingDir * 0.35, wy - 0.78, wz);
        const balcRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 1.68), trimMat);
        balcRail.position.set(faceX + facingDir * 0.68, wy - 0.42, wz);
        group.add(balcSlab, balcRail);
      }
    }
  }

  // Ground-floor framed entrance doorway + awning + readable storefront sign
  const doorSurround = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.85, 2.3), trimMat);
  doorSurround.position.set(faceX, 1.48, 0);
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 2.55, 1.75),
    new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.48, metalness: 0.15 }),
  );
  doorLeaf.position.set(faceX + facingDir * 0.02, 1.32, 0);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.65, 1.1), windowGlowMat);
  doorGlass.position.set(faceX + facingDir * 0.03, 1.55, 0);

  // Subtle warm porch entrance threshold step + welcoming awning
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 2.4), trimMat);
  step.position.set(faceX + facingDir * 0.42, 0.08, 0);
  const awningMat = new THREE.MeshStandardMaterial({
    color: b.awningColor ?? b.trimColor,
    roughness: 0.72,
  });
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.22, 3.8), awningMat);
  awning.position.set(faceX + facingDir * 0.62, 3.12, 0);
  awning.rotation.z = facingDir * -0.18;

  // Storefront / building name plaque
  const subtitle =
    b.interiorType === 'residence'
      ? 'ENTERABLE RESIDENCE · PRESS E'
      : b.interiorType === 'cafe_shop'
        ? 'CAFÉ & MARKET · PRESS E'
        : 'OFFICE SUITE · PRESS E';
  const signTex = createStorefrontSignTexture(b.name, subtitle, '#191d24', '#f4ede0');
  disposableTex.push(signTex);
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.05),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 }),
  );
  signMesh.position.set(faceX + facingDir * 0.18, 3.9, 0);
  signMesh.rotation.y = facingDir > 0 ? Math.PI / 2 : -Math.PI / 2;

  // Ground-floor display windows flanking the entrance
  [-3.2, 3.2].forEach((wz) => {
    const gFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.15, 2.2), trimMat);
    gFrame.position.set(faceX, 1.55, wz);
    const gPane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.9, 1.95), windowGlowMat);
    gPane.position.set(faceX + facingDir * 0.02, 1.55, wz);
    group.add(gFrame, gPane);
  });

  group.add(doorSurround, doorLeaf, doorGlass, step, awning, signMesh);
  const fallback = new THREE.Group();
  fallback.name = 'exterior-fallback';
  while (group.children.length > 0) fallback.add(group.children[0]);
  group.add(fallback);
  return group;
}

export function buildCityDistrict(
  city: CityConfig,
  textures: ProceduralTexturePack,
): BuiltCityDistrict {
  const group = new THREE.Group();
  group.name = `district:${city.districtId}`;

  const colliders: AABB2D[] = [];
  const staticInteractables: InteractablePoint[] = [];
  const nightLampMats: THREE.MeshStandardMaterial[] = [];
  const windowGlowMats: THREE.MeshStandardMaterial[] = [];
  const nightPointLights: THREE.PointLight[] = [];
  const disposableTex: THREE.Texture[] = [];
  const upgradeSlots: UpgradeableAssetSlot[] = [];

  const registerUpgradeSlot = (
    id: string,
    hostGroup: THREE.Group,
    fallbackGroup: THREE.Group,
    spec: ModelFitSpec,
  ) => {
    upgradeSlots.push({ id, hostGroup, fallbackGroup, spec });
  };

  // Shared emissive materials modulated by time-of-day
  const sharedWindowGlow = new THREE.MeshStandardMaterial({
    color: 0x3b5369,
    emissive: 0xffd79a,
    emissiveIntensity: 0.15,
    roughness: 0.16,
    metalness: 0.55,
  });
  windowGlowMats.push(sharedWindowGlow);

  const sharedLampGlow = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: city.lighting.streetLampColor,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  nightLampMats.push(sharedLampGlow);

  // 1. Extended natural ground plane (320m x 320m blending into horizon fog)
  const groundMat = new THREE.MeshStandardMaterial({
    color: city.groundColor,
    roughness: 0.94,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Connected Road Network (North-South Main Boulevard + East-West Cross Street + Junction)
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.02,
    roughness: 0.84,
    metalness: 0.04,
  });

  const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 160), roadMat);
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.y = 0.02;
  mainRoad.receiveShadow = true;
  group.add(mainRoad);

  const crossRoad = new THREE.Mesh(new THREE.PlaneGeometry(160, 12.5), roadMat);
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.position.set(0, 0.025, -30);
  crossRoad.receiveShadow = true;
  group.add(crossRoad);

  // Real road meshes over the asphalt. Lagos uses the Surulere kit. The other cities use the Downtown kit.
  // Pieces sit on the surface only. Driving collision stays the existing road, so a kerb or decal cannot stop a vehicle.
  const roadUrl = city.cityId === 'lagos' ? LAGOS_HERITAGE.road2Lane : JAPA_GLB_ASSETS.qStreet2Lane;
  const roadWidth = 12.8;
  const placeRoadTile = (
    id: string,
    x: number,
    z: number,
    rotationY: number,
    url: string = roadUrl,
    width = roadWidth,
    y = 0.03,
  ) => {
    const host = new THREE.Group();
    host.position.set(x, y, z);
    const fallback = new THREE.Group();
    host.add(fallback);
    group.add(host);
    registerUpgradeSlot(id, host, fallback, {
      url,
      fitMode: 'width',
      targetWidth: width,
      rotationY,
      yOffset: 0.02,
    });
  };
  [-12, 4, 20].forEach((z, i) => placeRoadTile(`road_ns_${i}`, 0, z, 0));
  if (city.cityId === 'lagos') {
    placeRoadTile('road_ns_faded', 0, 36, 0, LAGOS_HERITAGE.roadFaded, roadWidth);
    [-24, -8, 8, 24].forEach((x, i) =>
      placeRoadTile(`road_ew_${i}`, x, -30, Math.PI / 2, LAGOS_HERITAGE.roadResidential, roadWidth),
    );
    placeRoadTile('road_junction_pad', 0, -30, 0, LAGOS_HERITAGE.junction, 16, 0.04);
    [
      { id: 'road_corner_nw', x: -8.6, z: -21.4, rot: 0 },
      { id: 'road_corner_ne', x: 8.6, z: -21.4, rot: -Math.PI / 2 },
      { id: 'road_corner_sw', x: -8.6, z: -38.6, rot: Math.PI / 2 },
      { id: 'road_corner_se', x: 8.6, z: -38.6, rot: Math.PI },
    ].forEach((corner) => placeRoadTile(corner.id, corner.x, corner.z, corner.rot, LAGOS_HERITAGE.corner, 7));
    [-22, 22].forEach((z, i) => placeRoadTile(`road_zebra_${i}`, 0, z, 0, LAGOS_HERITAGE.zebra, 10, 0.045));
    [-6, 10, 26].forEach((z, i) =>
      placeRoadTile(`road_divider_${i}`, 0, z, 0, LAGOS_HERITAGE.paintedDivider, 0.42, 0.05),
    );
    [4, 16, 32].forEach((z, i) => placeRoadTile(`road_drain_${i}`, 6.85, z, 0, LAGOS_HERITAGE.drain, 1.15));
    [-8, 8, 24].forEach((z, i) => placeRoadTile(`road_curb_${i}`, -6.85, z, Math.PI, LAGOS_HERITAGE.curb, 1.15));
    placeRoadTile('road_kerb_east', 6.7, -6, 0, LAGOS_HERITAGE.kerb, 1.15);
    placeRoadTile('road_gutter_west', -6.7, 14, Math.PI, LAGOS_HERITAGE.gutter, 1.15);
    placeRoadTile('road_shoulder', -5.6, 30, 0, LAGOS_HERITAGE.shoulder, 2.8);
    placeRoadTile('road_bus_pull', 7.4, -15.5, 0, LAGOS_HERITAGE.busPull, 3.2);
    placeRoadTile('road_bus_bay', 7.6, -6, 0, LAGOS_HERITAGE.busBay, 3.6);
    placeRoadTile('road_parking', -8.1, 11, Math.PI / 2, LAGOS_HERITAGE.parkingBay, 2.6);
    placeRoadTile('road_pothole', 3.5, 7, 0.4, LAGOS_HERITAGE.pothole, 1.7, 0.05);
    placeRoadTile('road_sand', -3.6, 19, 0.2, LAGOS_HERITAGE.sandPatch, 2.4, 0.05);
    const placeDetail = (id: string, x: number, z: number, spec: ModelFitSpec) => {
      const host = new THREE.Group();
      host.position.set(x, 0.14, z);
      const fallback = new THREE.Group();
      host.add(fallback);
      group.add(host);
      registerUpgradeSlot(id, host, fallback, spec);
    };
    [
      { id: 'road_bollard_w1', x: -7.55, z: -24 },
      { id: 'road_bollard_w2', x: -7.55, z: 18 },
      { id: 'road_bollard_e1', x: 7.55, z: -24 },
      { id: 'road_bollard_e2', x: 7.55, z: 30 },
    ].forEach((bollard) =>
      placeDetail(bollard.id, bollard.x, bollard.z, {
        url: LAGOS_HERITAGE.bollard,
        fitMode: 'contain',
        targetWidth: 0.42,
        targetHeight: 0.9,
        targetDepth: 0.42,
      }),
    );
    placeDetail('road_sign', -8.3, -26, {
      url: LAGOS_HERITAGE.streetSign,
      fitMode: 'contain',
      targetWidth: 0.8,
      targetHeight: 2.3,
      targetDepth: 0.35,
      rotationY: Math.PI / 2,
    });
    placeDetail('road_shrub', 9.1, 5, {
      url: LAGOS_HERITAGE.shrub,
      fitMode: 'contain',
      targetWidth: 1.2,
      targetHeight: 0.75,
      targetDepth: 1.2,
    });
  } else {
    [-24, -8, 8, 24].forEach((x, i) => placeRoadTile(`road_ew_${i}`, x, -30, Math.PI / 2));
    const junction = new THREE.Group();
    junction.position.set(0, 0.035, -30);
    const junctionFallback = new THREE.Group();
    junction.add(junctionFallback);
    group.add(junction);
    registerUpgradeSlot('road_junction', junction, junctionFallback, {
      url: JAPA_GLB_ASSETS.qStreet4Way,
      fitMode: 'width',
      targetWidth: 18,
      yOffset: 0.02,
    });
  }

  // City-specific road markings (y = 0.048, zero Z-fighting)
  const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.65 });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xe3b338, roughness: 0.65 });

  if (city.roadMarkingStyle === 'us_double_yellow') {
    [-0.14, 0.14].forEach((lx) => {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 72), yellowLineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(lx, 0.048, 12);
      group.add(line);
    });
  } else {
    for (let z = -20; z <= 42; z += 5.5) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.6), whiteLineMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.048, z);
      group.add(dash);
    }
  }

  // Pedestrian zebra crosswalk at z = -22 and z = 22
  [-22, 22].forEach((cz) => {
    for (let sx = -5.2; sx <= 5.2; sx += 1.3) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 2.8), whiteLineMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(sx, 0.05, cz);
      group.add(stripe);
    }
  });

  // 3. Elevated Sidewalks with Curbs flanking the boulevard
  const swMat = new THREE.MeshStandardMaterial({
    color: city.sidewalkColor,
    map: textures.sidewalkMap,
    roughness: 0.88,
    metalness: 0.03,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8d8981, roughness: 0.85 });

  // West & East sidewalks south of crossroad (z = -23.5 to +48)
  [-9.75, 9.75].forEach((sx) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.14, 72), swMat);
    sw.position.set(sx, 0.07, 12.5);
    sw.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 72), curbMat);
    curb.position.set(sx > 0 ? 6.85 : -6.85, 0.08, 12.5);
    group.add(sw, curb);
  });

  // North sidewalks past crossroad
  [-9.75, 9.75].forEach((sx) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.14, 42), swMat);
    sw.position.set(sx, 0.07, -57.5);
    sw.receiveShadow = true;
    group.add(sw);
  });

  // 4. Enterable Buildings (with doorway interactions + collision footprints)
  for (const b of city.buildings) {
    const bMesh = buildEnterableBuilding(city, b, textures, sharedWindowGlow, disposableTex);
    group.add(bMesh);
    const exteriorFallback = bMesh.getObjectByName('exterior-fallback');
    if (exteriorFallback) {
      registerUpgradeSlot(`${b.buildingId}_shell`, bMesh, exteriorFallback as THREE.Group, exteriorForEnterable(city.cityId, b.interiorType, b.footprint));
    }
    colliders.push(makeBuildingAABB(b.buildingId, b.footprint.x, b.footprint.z, b.footprint.width, b.footprint.depth, b.footprint.height));

    staticInteractables.push({
      interactionId: `japa:${city.cityId}:${b.buildingId}:door_enter`,
      type: 'enter_building',
      label: b.name,
      actionVerb: 'Enter',
      position: b.exteriorDoorPos,
      radius: 2.8,
      targetId: b.buildingId,
    });
  }

  // 5. Contextual Urban Backdrop Buildings (Quaternius CC0 multi-story architecture + instant fallbacks)
  const backdropSpecs = [
    { x: 19, z: -13, w: 12, d: 12, h: 15, c: city.architectureStyle === 'georgian_brick' ? 0x7a4236 : 0xb8c0c8 },
    { x: -19, z: 24, w: 12, d: 11, h: 10.5, c: city.architectureStyle === 'tropical_modern' ? 0xdec8a4 : 0x9c8f82 },
    { x: 19, z: 25, w: 12, d: 11, h: 13.5, c: city.architectureStyle === 'piedmont_midrise' ? 0x9e5e48 : 0xc2b8a8 },
    { x: -20, z: -48, w: 14, d: 13, h: 24, c: 0x8998a8 },
    { x: 20, z: -48, w: 15, d: 13, h: 28, c: 0x9fa8b2 },
    { x: 0, z: -64, w: 22, d: 14, h: 34, c: city.architectureStyle === 'tropical_modern' ? 0x7c9cb8 : 0x7d848d },
    { x: -42, z: -18, w: 16, d: 16, h: 21, c: 0x8f8a82 },
    { x: 42, z: -12, w: 16, d: 16, h: 19, c: 0x9a9186 },
  ];

  const cityBackdropUrls: string[] =
    city.cityId === 'london'
      ? [
          JAPA_GLB_ASSETS.q4StoryWide,
          JAPA_GLB_ASSETS.q2StorySign,
          JAPA_GLB_ASSETS.q3StoryBalcony,
          JAPA_GLB_ASSETS.qBuilding4,
          JAPA_GLB_ASSETS.q4StoryCenter,
          JAPA_GLB_ASSETS.q6StoryStack,
          JAPA_GLB_ASSETS.qBuilding1Large,
          JAPA_GLB_ASSETS.qBuilding2Large,
        ]
      : city.cityId === 'atlanta'
        ? [
            JAPA_GLB_ASSETS.qBuilding3Big,
            JAPA_GLB_ASSETS.q3StoryBalcony,
            JAPA_GLB_ASSETS.q4StoryWide,
            JAPA_GLB_ASSETS.qBuilding1Large,
            JAPA_GLB_ASSETS.q6StoryStack,
            JAPA_GLB_ASSETS.qBuilding2Large,
            JAPA_GLB_ASSETS.q4StoryCenter,
            JAPA_GLB_ASSETS.qBuilding4,
          ]
        : [
            JAPA_GLB_ASSETS.q3StoryBalcony,
            JAPA_GLB_ASSETS.q2StoryBalcony,
            JAPA_GLB_ASSETS.q4StoryCenter,
            JAPA_GLB_ASSETS.q6StoryStack,
            JAPA_GLB_ASSETS.qBuilding2Large,
            JAPA_GLB_ASSETS.qBuilding1Large,
            JAPA_GLB_ASSETS.q4StoryWide,
            JAPA_GLB_ASSETS.qBuilding3Big,
          ];

  backdropSpecs.forEach((bs, idx) => {
    const bMat = new THREE.MeshStandardMaterial({
      color: bs.c,
      map: textures.towerFacadeMap,
      emissive: 0xffe4b3,
      emissiveMap: textures.towerEmissiveMap,
      emissiveIntensity: 0.12,
      roughness: 0.56,
      metalness: 0.22,
    });
    windowGlowMats.push(bMat);
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.52, metalness: 0.25 });

    const host = new THREE.Group();
    host.position.set(bs.x, 0, bs.z);
    const fallback = new THREE.Group();

    const body = new THREE.Mesh(new THREE.BoxGeometry(bs.w, bs.h, bs.d), bMat);
    body.position.set(0, bs.h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(bs.w + 0.5, 0.6, bs.d + 0.5), trimMat);
    crown.position.set(0, bs.h + 0.3, 0);
    const roofPenthouse = new THREE.Mesh(new THREE.BoxGeometry(bs.w * 0.55, 1.8, bs.d * 0.55), trimMat);
    roofPenthouse.position.set(0, bs.h + 1.2, 0);
    fallback.add(body, crown, roofPenthouse);
    host.add(fallback);
    group.add(host);
    colliders.push(makeBuildingAABB(`backdrop_${idx}`, bs.x, bs.z, bs.w, bs.d, bs.h));

    const rotY = bs.x < -10 ? Math.PI / 2 : bs.x > 10 ? -Math.PI / 2 : 0;
    const rotated90 = Math.abs(rotY) > 0.1;
    // The three far towers use the approved Downtown City MegaKit and keep their
    // real proportions. Nearer blocks stay on the lighter modular kit.
    const downtownUrl =
      idx === 3
        ? JAPA_GLB_ASSETS.qDowntownSmall
        : idx === 4
          ? JAPA_GLB_ASSETS.qDowntownMedium
          : idx === 5
            ? JAPA_GLB_ASSETS.qDowntownLarge
            : null;
    registerUpgradeSlot(`backdrop_${idx}`, host, fallback, downtownUrl
      ? {
          url: downtownUrl,
          fitMode: 'height',
          targetHeight: bs.h,
          rotationY: rotY,
        }
      : {
          url: cityBackdropUrls[idx % cityBackdropUrls.length],
          fitMode: 'footprint',
          targetWidth: rotated90 ? bs.d : bs.w,
          targetHeight: bs.h,
          targetDepth: rotated90 ? bs.w : bs.d,
          rotationY: rotY,
        });
  });

  // 6. Streetlamps, Benches, Planters, Regional Trees & Urban Street Landmarks
  const poleMat = new THREE.MeshStandardMaterial({
    color: city.architectureStyle === 'georgian_brick' ? 0x1b2024 : 0x4b535c,
    roughness: 0.42,
    metalness: 0.68,
  });
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.68 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x624d3b, roughness: 0.9 });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: city.treeStyle === 'royal_palm' ? 0x3b7a3e : city.treeStyle === 'london_plane' ? 0x4d7341 : 0x3f6b3c,
    roughness: 0.82,
  });
  const accentFoliageMat = new THREE.MeshStandardMaterial({
    color: city.treeStyle === 'royal_palm' ? 0x4e9146 : 0x5d854a,
    roughness: 0.85,
  });

  const lampZCoords = [-18, -4, 10, 24];
  lampZCoords.forEach((lz, i) => {
    [-7.35, 7.35].forEach((lx) => {
      const lampGroup = new THREE.Group();
      lampGroup.position.set(lx, 0.14, lz);
      const lampFallback = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.7, 8), poleMat);
      base.position.y = 0.35;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.6, 8), poleMat);
      shaft.position.y = 2.6;
      const armDir = lx < 0 ? 1 : -1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), poleMat);
      arm.position.set(armDir * 0.5, 4.85, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), sharedLampGlow);
      head.position.set(armDir * 0.95, 4.76, 0);
      lampFallback.add(base, shaft, arm, head);
      lampGroup.add(lampFallback);
      group.add(lampGroup);
      colliders.push(makeBuildingAABB(`lamp_${lx}_${lz}`, lx, lz, 0.45, 0.45));

      registerUpgradeSlot(`lamp_${lx}_${lz}`, lampGroup, lampFallback, {
        url:
          city.architectureStyle === 'georgian_brick'
            ? JAPA_GLB_ASSETS.mStreetLamp
            : JAPA_GLB_ASSETS.qStreetlightSingle,
        fitMode: 'height',
        targetHeight: 5.15,
        rotationY: lx < 0 ? Math.PI / 2 : -Math.PI / 2,
      });

      // Budget: 4 unshadowed night point lights illuminating both sides of the boulevard
      if (i === 1 || i === 2) {
        const pt = new THREE.PointLight(city.lighting.streetLampColor, 0, 28, 1.5);
        pt.position.set(lx + armDir * 0.95, 4.55, lz);
        group.add(pt);
        nightPointLights.push(pt);
      }
    });
  });

  // Regional Trees & Concrete Street Planters (Mint 3D + Quaternius CC0)
  const treeCoords = [
    { x: -11.4, z: -3, s: 1.05 },
    { x: -11.4, z: 16, s: 0.96 },
    { x: 11.4, z: -2, s: 1.08 },
    { x: 11.4, z: 18, s: 0.94 },
    { x: -11.6, z: -24, s: 1.0 },
    { x: 11.6, z: -24, s: 1.02 },
  ];
  treeCoords.forEach((tc, idx) => {
    const planter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 1.5), curbMat);
    planter.position.set(tc.x, 0.25, tc.z);
    group.add(planter);

    const treeHost = new THREE.Group();
    treeHost.position.set(tc.x, 0.32, tc.z);
    const treeFallback = createRegionalTree(city.treeStyle, trunkMat, foliageMat, accentFoliageMat, tc.s);
    treeHost.add(treeFallback);
    group.add(treeHost);

    const treeSpec: ModelFitSpec =
      city.treeStyle === 'royal_palm'
        ? idx % 2 === 0
          ? { url: JAPA_GLB_ASSETS.mRoyalPalm, fitMode: 'height', targetHeight: 7.4 * tc.s, rotationY: idx * 1.15 }
          : { url: JAPA_GLB_ASSETS.qPalmTree, fitMode: 'height', targetHeight: 6.8 * tc.s, rotationY: idx * 1.15 }
        : city.treeStyle === 'london_plane'
          ? idx % 2 === 0
            ? { url: JAPA_GLB_ASSETS.mAlderTree, fitMode: 'height', targetHeight: 6.4 * tc.s, rotationY: idx * 1.15 }
            : { url: JAPA_GLB_ASSETS.qBirchTree, fitMode: 'height', targetHeight: 6.4 * tc.s, rotationY: idx * 1.15 }
          : idx % 2 === 0
            ? { url: JAPA_GLB_ASSETS.mOakTree, fitMode: 'height', targetHeight: 6.5 * tc.s, rotationY: idx * 1.15 }
            : { url: JAPA_GLB_ASSETS.qCommonTree, fitMode: 'height', targetHeight: 6.6 * tc.s, rotationY: idx * 1.15 };

    registerUpgradeSlot(`tree_${idx}`, treeHost, treeFallback, treeSpec);
    colliders.push(makeBuildingAABB(`tree_${idx}`, tc.x, tc.z, 1.35, 1.35));
  });

  // Sidewalk Benches (Mint 3D slatted park benches, sittable public furniture)
  const benchSpecs = [
    { id: 'bench_west_01', x: -11.2, z: 1.5, rotY: Math.PI / 2 },
    { id: 'bench_east_01', x: 11.2, z: 2.5, rotY: -Math.PI / 2 },
  ];
  benchSpecs.forEach((bs) => {
    const bench = new THREE.Group();
    bench.position.set(bs.x, 0.14, bs.z);
    bench.rotation.y = bs.rotY;
    const benchFallback = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.52), benchWoodMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 0.08), benchWoodMat);
    back.position.set(0, 0.72, -0.22);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.46), poleMat);
    legL.position.set(-0.72, 0.23, 0);
    const legR = legL.clone();
    legR.position.x = 0.72;
    benchFallback.add(seat, back, legL, legR);
    bench.add(benchFallback);
    group.add(bench);

    registerUpgradeSlot(bs.id, bench, benchFallback, {
      url: JAPA_GLB_ASSETS.mParkBench,
      fitMode: 'contain',
      targetWidth: 1.85,
      targetHeight: 1.0,
      targetDepth: 0.78,
    });

    colliders.push(makeBuildingAABB(bs.id, bs.x, bs.z, 0.75, 1.75));
    staticInteractables.push({
      interactionId: `japa:${city.cityId}:${bs.id}:sit`,
      type: 'sit',
      label: 'Street Bench',
      actionVerb: 'Sit',
      position: { x: bs.x + (bs.x < 0 ? 0.9 : -0.9), y: 0, z: bs.z },
      radius: 1.9,
      facingAngle: bs.rotY,
      seatOffset: { x: bs.x, y: 0.14, z: bs.z },
    });
  });

  // 6b. Urban Street Landmarks (Bus Stop Shelter, Traffic Lights, Signs, Trash Bins, Bushes & City Icons)
  // Placed outside pedestrian lanes (|x| ∈ [8.15, 10.35]) so sidewalks remain unobstructed.
  const addStreetPropSlot = (
    id: string,
    x: number,
    z: number,
    spec: ModelFitSpec,
    colliderSize?: [number, number],
  ) => {
    const host = new THREE.Group();
    host.position.set(x, 0.14, z);
    const fallback = new THREE.Group();
    host.add(fallback);
    group.add(host);
    registerUpgradeSlot(id, host, fallback, spec);
    if (colliderSize) {
      colliders.push(makeBuildingAABB(id, x, z, colliderSize[0], colliderSize[1]));
    }
  };

  // Bus Stop Shelter along east sidewalk edge
  addStreetPropSlot(
    'bus_stop_shelter_01',
    11.45,
    -15.5,
    {
      url: JAPA_GLB_ASSETS.mBusStopShelter,
      fitMode: 'contain',
      targetWidth: 3.4,
      targetHeight: 2.65,
      targetDepth: 1.65,
      rotationY: -Math.PI / 2,
    },
    [1.55, 3.2],
  );

  // Intersection Traffic Lights at north crosswalk
  const trafficUrl =
    city.cityId === 'atlanta' ? JAPA_GLB_ASSETS.mTrafficLight : JAPA_GLB_ASSETS.qTrafficLight;
  addStreetPropSlot(
    'traffic_light_west',
    -7.35,
    -22.8,
    { url: trafficUrl, fitMode: 'height', targetHeight: 4.8, rotationY: 0 },
    [0.5, 0.5],
  );
  addStreetPropSlot(
    'traffic_light_east',
    7.35,
    -22.8,
    { url: trafficUrl, fitMode: 'height', targetHeight: 4.8, rotationY: Math.PI },
    [0.5, 0.5],
  );

  // Street Signage (Stop & No Parking)
  addStreetPropSlot(
    'sign_stop_east',
    7.35,
    -20.2,
    { url: JAPA_GLB_ASSETS.qSignStop, fitMode: 'height', targetHeight: 2.55, rotationY: 0 },
    [0.35, 0.35],
  );
  addStreetPropSlot(
    'sign_noparking_west',
    -7.35,
    14.2,
    { url: JAPA_GLB_ASSETS.qSignNoParking, fitMode: 'height', targetHeight: 2.55, rotationY: Math.PI },
    [0.35, 0.35],
  );

  // Sidewalk Metal Trash Cans
  addStreetPropSlot(
    'trash_west_01',
    -7.35,
    4.5,
    { url: JAPA_GLB_ASSETS.mTrashCan, fitMode: 'height', targetHeight: 1.05 },
    [0.55, 0.55],
  );
  addStreetPropSlot(
    'trash_east_01',
    7.35,
    -8.5,
    { url: JAPA_GLB_ASSETS.mTrashCan, fitMode: 'height', targetHeight: 1.05 },
    [0.55, 0.55],
  );

  // Ornamental Flowering Bushes & Standalone Mint Concrete Planters framing building edges
  [
    { id: 'bush_w1', x: -11.8, z: 11.4, url: JAPA_GLB_ASSETS.qBushBerries, rot: 0.4 },
    { id: 'bush_e1', x: 11.8, z: 13.6, url: JAPA_GLB_ASSETS.qBushGreen, rot: 1.9 },
    { id: 'bush_w2', x: -11.8, z: -9.2, url: JAPA_GLB_ASSETS.qBushGreen, rot: 2.5 },
    { id: 'bush_e2', x: 11.8, z: -7.8, url: JAPA_GLB_ASSETS.qBushBerries, rot: 0.9 },
  ].forEach((b) => {
    addStreetPropSlot(b.id, b.x, b.z, {
      url: b.url,
      fitMode: 'height',
      targetHeight: 0.92,
      rotationY: b.rot,
    });
  });

  // Standalone Mint Concrete Planters near building entrances
  addStreetPropSlot('planter_west_door', -11.9, 4.2, {
    url: JAPA_GLB_ASSETS.mStreetPlanter,
    fitMode: 'height',
    targetHeight: 0.95,
  });
  addStreetPropSlot('planter_east_door', 11.9, 5.8, {
    url: JAPA_GLB_ASSETS.mStreetPlanter,
    fitMode: 'height',
    targetHeight: 0.95,
  });

  // City-Iconic Street Props positioned prominently ahead of player spawn (z = 11.5, never behind camera)
  if (city.cityId === 'london') {
    addStreetPropSlot(
      'london_postbox_01',
      -7.35,
      11.5,
      { url: JAPA_GLB_ASSETS.mPostBox, fitMode: 'height', targetHeight: 1.55, rotationY: Math.PI / 2 },
      [0.65, 0.65],
    );
  } else if (city.cityId === 'atlanta') {
    addStreetPropSlot(
      'atlanta_hydrant_01',
      -7.35,
      11.5,
      { url: JAPA_GLB_ASSETS.mFireHydrant, fitMode: 'height', targetHeight: 0.88, rotationY: Math.PI / 2 },
      [0.5, 0.5],
    );
  } else {
    // Lagos sidewalk planter accent along opposite curb
    addStreetPropSlot(
      'lagos_plaza_planter',
      7.35,
      11.5,
      { url: JAPA_GLB_ASSETS.mStreetPlanter, fitMode: 'height', targetHeight: 1.05 },
      [0.9, 0.9],
    );
  }

  // 6c. Phase 2 City-Specific Outdoor Fitness & Park Circuit Station (x = -11.6, z = -6.4, clear of pedestrian lane)
  const fitnessGroup = new THREE.Group();
  fitnessGroup.position.set(-11.6, 0.14, -6.4);
  const gymSteelMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.35, metalness: 0.78 });
  const gymPadMat = new THREE.MeshStandardMaterial({
    color: city.cityId === 'atlanta' ? 0x8e4a38 : city.cityId === 'london' ? 0x6b5842 : 0x2b3632,
    roughness: 0.88,
  });
  const pad = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.04, 3.1), gymPadMat);
  pad.position.y = 0.02;
  pad.receiveShadow = true;
  fitnessGroup.add(pad);

  // Architectural pocket-park courtyard wall & greenery hedge framing the outdoor station
  const wallColor = city.cityId === 'london' ? 0x6f4b3e : city.cityId === 'atlanta' ? 0x7c5a4a : 0xd4c3a3;
  const courtWallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.88 });
  const courtWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.85, 5.4), courtWallMat);
  courtWall.position.set(-1.28, 1.425, 0);
  courtWall.receiveShadow = true;
  const courtCoping = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 5.5), curbMat);
  courtCoping.position.set(-1.28, 2.88, 0);
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 5.1), foliageMat);
  hedge.position.set(-1.02, 0.34, 0);
  fitnessGroup.add(courtWall, courtCoping, hedge);
  colliders.push(makeBuildingAABB('fitness_court_wall', -12.88, -6.4, 0.45, 5.5));

  if (city.cityId === 'atlanta') {
    // Atlanta Peachtree Park Basketball Half-Court Stanchion & Hoop
    const courtLine = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 2.75), whiteLineMat);
    courtLine.rotation.x = -Math.PI / 2;
    courtLine.position.y = 0.045;
    const innerCourt = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 2.55), gymPadMat);
    innerCourt.rotation.x = -Math.PI / 2;
    innerCourt.position.y = 0.048;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 3.3, 10), gymSteelMat);
    pole.position.set(-0.75, 1.65, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.09, 0.09), gymSteelMat);
    arm.position.set(-0.45, 3.15, 0);
    const backboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.95, 1.45),
      new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.18, metalness: 0.1 }),
    );
    backboard.position.set(-0.14, 3.15, 0);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.022, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xd94b27, roughness: 0.35, metalness: 0.6 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0.14, 2.88, 0);
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xc95b24, roughness: 0.72 }),
    );
    ball.position.set(0.35, 0.18, 0.72);
    fitnessGroup.add(courtLine, innerCourt, pole, arm, backboard, rim, ball);
    colliders.push(makeBuildingAABB('park_circuit_pole', -12.35, -6.4, 0.55, 0.55));
    staticInteractables.push({
      interactionId: PHASE2_INTERACTION_IDS.parkCircuit(city.cityId, city.districtId),
      type: 'park_circuit',
      label: 'Peachtree Park Basketball Circuit',
      actionVerb: 'Play & Train',
      position: { x: -10.3, y: 0, z: -6.4 },
      radius: 2.35,
      facingAngle: -Math.PI / 2,
    });
  } else if (city.cityId === 'london') {
    // London Redchurch Courtyard Fitness & Yoga Deck
    const matMat = new THREE.MeshStandardMaterial({ color: 0x3b6359, roughness: 0.85 });
    const yogaMatA = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.025, 1.85), matMat);
    yogaMatA.position.set(0.25, 0.055, -0.35);
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.35, 8), gymSteelMat);
    postL.position.set(-0.68, 1.18, -0.95);
    const postR = postL.clone();
    postR.position.z = 0.95;
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.95, 8), gymSteelMat);
    topBar.rotation.x = Math.PI / 2;
    topBar.position.set(-0.68, 2.32, 0);
    const kb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), gymSteelMat);
    kb.position.set(0.25, 0.17, 1.02);
    fitnessGroup.add(yogaMatA, postL, postR, topBar, kb);
    colliders.push(makeBuildingAABB('gym_station_frame', -12.28, -6.4, 0.55, 2.1));
    staticInteractables.push({
      interactionId: PHASE2_INTERACTION_IDS.gymStation(city.cityId, city.districtId),
      type: 'gym_station',
      label: 'Redchurch Fitness & Yoga Deck',
      actionVerb: 'Train',
      position: { x: -10.3, y: 0, z: -6.4 },
      radius: 2.35,
      facingAngle: -Math.PI / 2,
    });
  } else {
    // Lagos Victoria Island Heavy-Bag Boxing & Calisthenics Frame
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x8f2820, roughness: 0.52, metalness: 0.08 });
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.55, 8), gymSteelMat);
    postL.position.set(-0.65, 1.28, -1.0);
    const postR = postL.clone();
    postR.position.z = 1.0;
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 2.1), gymSteelMat);
    crossBeam.position.set(-0.65, 2.52, 0);
    const bagArm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), gymSteelMat);
    bagArm.position.set(-0.28, 2.5, 0);
    const bagChain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 6), gymSteelMat);
    bagChain.position.set(0.05, 2.32, 0);
    const heavyBag = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.12, 12), bagMat);
    heavyBag.position.set(0.05, 1.58, 0);
    heavyBag.castShadow = true;
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.15), gymSteelMat);
    benchSeat.position.set(0.32, 0.45, -0.85);
    fitnessGroup.add(postL, postR, crossBeam, bagArm, bagChain, heavyBag, benchSeat);
    colliders.push(makeBuildingAABB('gym_station_frame', -12.25, -6.4, 0.65, 2.15));
    staticInteractables.push({
      interactionId: PHASE2_INTERACTION_IDS.gymStation(city.cityId, city.districtId),
      type: 'gym_station',
      label: 'VI Boxing & Fitness Station',
      actionVerb: 'Train',
      position: { x: -10.3, y: 0, z: -6.4 },
      radius: 2.35,
      facingAngle: -Math.PI / 2,
    });
  }
  group.add(fitnessGroup);

  // 6d. Phase 3 Civic Campus Board & Accredited Exam Hall Kiosk (East sidewalk pocket x = 11.6, z = -6.4)
  const campusGroup = new THREE.Group();
  campusGroup.position.set(11.6, 0.14, -6.4);
  const campusPad = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.04, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.84 }),
  );
  campusPad.position.y = 0.02;
  campusPad.receiveShadow = true;
  const campusWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.85, 5.4), courtWallMat);
  campusWall.position.set(1.28, 1.425, 0);
  campusWall.receiveShadow = true;
  const campusCoping = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 5.5), curbMat);
  campusCoping.position.set(1.28, 2.88, 0);
  const campusHedge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.65, 5.1), foliageMat);
  campusHedge.position.set(1.02, 0.34, 0);

  // School Course Enrollment Noticeboard (north half of kiosk)
  const boardTitle =
    city.cityId === 'london'
      ? 'SHOREDITCH GUILD'
      : city.cityId === 'atlanta'
        ? 'PEACHTREE POLY'
        : 'VI SCHOOL OF COMMERCE';
  const boardTex = createStorefrontSignTexture(
    boardTitle,
    'COURSES · EXAMS · CREDENTIALS',
    '#141a24',
    '#e8be72',
  );
  disposableTex.push(boardTex);
  const boardPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.25, 8), gymSteelMat);
  boardPostL.position.set(0.32, 1.12, 0.05);
  const boardPostR = boardPostL.clone();
  boardPostR.position.z = 1.75;
  const boardCase = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.12, 1.82), gymSteelMat);
  boardCase.position.set(0.32, 1.62, 0.9);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.68, 0.96),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.35 }),
  );
  boardFace.rotation.y = -Math.PI / 2;
  boardFace.position.set(0.24, 1.62, 0.9);

  // Accredited Exam Podium & Terminal (south half of kiosk)
  const examPodium = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.05, 1.05), benchWoodMat);
  examPodium.position.set(0.22, 0.54, -1.05);
  const examScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.42, 0.62),
    new THREE.MeshStandardMaterial({
      color: 0x162436,
      emissive: 0x4580b5,
      emissiveIntensity: 0.72,
      roughness: 0.2,
    }),
  );
  examScreen.position.set(0.32, 1.28, -1.05);
  examScreen.rotation.z = 0.22;
  campusGroup.add(
    campusPad,
    campusWall,
    campusCoping,
    campusHedge,
    boardPostL,
    boardPostR,
    boardCase,
    boardFace,
    examPodium,
    examScreen,
  );
  group.add(campusGroup);
  colliders.push(makeBuildingAABB('campus_wall', 12.88, -6.4, 0.45, 5.5));
  colliders.push(makeBuildingAABB('campus_kiosk_props', 11.9, -6.4, 0.75, 3.3));

  staticInteractables.push({
    interactionId: PHASE3_INTERACTION_IDS.schoolBoard(city.cityId, city.districtId),
    type: 'school_board',
    label: `${boardTitle} Course Board`,
    actionVerb: 'Enroll & Study',
    position: { x: 10.35, y: 0, z: -5.5 },
    radius: 2.35,
    facingAngle: Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE3_INTERACTION_IDS.examHall(city.cityId, city.districtId),
    type: 'exam_hall',
    label: 'Accredited Exam Terminal',
    actionVerb: 'Sit Exam',
    position: { x: 10.35, y: 0, z: -7.45 },
    radius: 2.35,
    facingAngle: Math.PI / 2,
  });

  // 6e. Phase 3 Street Dispatch Stand (East sidewalk near transit corridor x = 11.3, z = 12.2)
  const dispatchGroup = new THREE.Group();
  dispatchGroup.position.set(11.3, 0.14, 12.2);
  const lockerBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 1.65, 1.55),
    new THREE.MeshStandardMaterial({ color: 0x263847, roughness: 0.45, metalness: 0.45 }),
  );
  lockerBody.position.y = 0.825;
  const dispatchTex = createStorefrontSignTexture(
    'CIVIC DISPATCH',
    'COURIER · PARCEL SHIFT HUB',
    '#19222d',
    '#e8ae54',
  );
  disposableTex.push(dispatchTex);
  const dispatchSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 0.42),
    new THREE.MeshStandardMaterial({ map: dispatchTex, roughness: 0.35 }),
  );
  dispatchSign.rotation.y = -Math.PI / 2;
  dispatchSign.position.set(-0.34, 1.32, 0);
  dispatchGroup.add(lockerBody, dispatchSign);
  group.add(dispatchGroup);
  colliders.push(makeBuildingAABB('street_dispatch_locker', 11.3, 12.2, 0.72, 1.6));
  staticInteractables.push({
    interactionId: PHASE3_INTERACTION_IDS.streetDispatch(city.cityId, city.districtId),
    type: 'street_dispatch',
    label: 'Civic Express Dispatch Stand',
    actionVerb: 'Work Dispatch Shift',
    position: { x: 10.25, y: 0, z: 12.2 },
    radius: 2.2,
    facingAngle: Math.PI / 2,
  });

  // 6f. Phase 4–6 District Plaza Social Board & Presence Lobby Node (West promenade x = -11.45, z = 14.8)
  const plazaGroup = new THREE.Group();
  plazaGroup.position.set(-11.45, 0.14, 14.8);
  const plazaPad = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.04, 3.8),
    new THREE.MeshStandardMaterial({ color: 0x353b44, roughness: 0.84 }),
  );
  plazaPad.position.y = 0.02;
  plazaPad.receiveShadow = true;

  const plazaTitle =
    city.cityId === 'london'
      ? 'REDCHURCH PLAZA'
      : city.cityId === 'atlanta'
        ? 'PEACHTREE PLAZA'
        : 'VI CRESCENT PLAZA';
  const plazaTex = createStorefrontSignTexture(
    plazaTitle,
    'SOCIAL BOARD · LOBBY · EVENTS',
    '#141a24',
    '#e8be72',
  );
  disposableTex.push(plazaTex);

  const plazaPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.3, 8), gymSteelMat);
  plazaPostL.position.set(-0.25, 1.15, -0.95);
  const plazaPostR = plazaPostL.clone();
  plazaPostR.position.z = 0.75;
  const plazaCase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.14, 1.85), gymSteelMat);
  plazaCase.position.set(-0.25, 1.65, -0.1);
  const plazaFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.98),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.34 }),
  );
  plazaFace.rotation.y = Math.PI / 2;
  plazaFace.position.set(-0.16, 1.65, -0.1);

  // Presence Lobby Node Beacon Pillar (south end of plaza pad)
  const nodeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.92, 12),
    new THREE.MeshStandardMaterial({ color: 0x1d232d, roughness: 0.36, metalness: 0.65 }),
  );
  nodeBase.position.set(-0.2, 0.48, 1.35);
  const nodeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.032, 8, 18),
    new THREE.MeshStandardMaterial({
      color: 0xd99b43,
      emissive: 0xd99b43,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.4,
    }),
  );
  nodeRing.rotation.x = Math.PI / 2;
  nodeRing.position.set(-0.2, 0.96, 1.35);
  const nodeScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.44, 0.56),
    new THREE.MeshStandardMaterial({
      color: 0x172434,
      emissive: 0x4e8bc2,
      emissiveIntensity: 0.68,
      roughness: 0.2,
    }),
  );
  nodeScreen.position.set(-0.18, 1.24, 1.35);
  nodeScreen.rotation.z = -0.2;

  plazaGroup.add(plazaPad, plazaPostL, plazaPostR, plazaCase, plazaFace, nodeBase, nodeRing, nodeScreen);
  group.add(plazaGroup);
  colliders.push(makeBuildingAABB('plaza_social_board', -11.7, 14.8, 0.75, 3.6));

  staticInteractables.push({
    interactionId: PHASE5_INTERACTION_IDS.plazaBoard(city.cityId, city.districtId),
    type: 'plaza_board',
    label: `${plazaTitle} Social Board`,
    actionVerb: 'Browse Discover & Events',
    position: { x: -10.2, y: 0, z: 14.6 },
    radius: 2.35,
    facingAngle: -Math.PI / 2,
    metadata: { venueId: 'venue.global.plaza_promenade' },
  });
  staticInteractables.push({
    interactionId: PHASE5_INTERACTION_IDS.lobbyNode(city.cityId, city.districtId),
    type: 'lobby_node',
    label: `${plazaTitle} Presence Lobby Node`,
    actionVerb: 'Check In at Lobby Node',
    position: { x: -10.2, y: 0, z: 16.25 },
    radius: 2.15,
    facingAngle: -Math.PI / 2,
    metadata: { nodeLabel: `${plazaTitle} Node` },
  });
  staticInteractables.push({
    interactionId: PHASE4_INTERACTION_IDS.plazaSocialBench(city.cityId, city.districtId),
    type: 'social_venue',
    label: 'Promenade Social Gathering Spot',
    actionVerb: 'Meet & Socialize',
    position: { x: -10.2, y: 0, z: 12.8 },
    radius: 2.1,
    facingAngle: -Math.PI / 2,
    metadata: { venueId: 'venue.global.plaza_promenade' },
  });

  // 6g. Phase 7 Property Board, Venture Counter & Travel Terminal (East promenade x = 11.45, z = 22.0)
  const ventureGroup = new THREE.Group();
  ventureGroup.position.set(11.45, 0.14, 22.0);
  const venturePad = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.04, 4.1),
    new THREE.MeshStandardMaterial({ color: 0x333a42, roughness: 0.84 }),
  );
  venturePad.position.y = 0.02;
  venturePad.receiveShadow = true;

  const ventureTex = createStorefrontSignTexture(
    `${city.displayName.toUpperCase()} VENTURES`,
    'PROPERTY · ENTERPRISE · TRAVEL',
    '#141a24',
    '#e8be72',
  );
  disposableTex.push(ventureTex);

  const vPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.3, 8), gymSteelMat);
  vPostL.position.set(0.24, 1.15, -1.05);
  const vPostR = vPostL.clone();
  vPostR.position.z = 0.75;
  const vBoard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.12, 1.9), gymSteelMat);
  vBoard.position.set(0.24, 1.66, -0.15);
  const vFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.74, 0.96),
    new THREE.MeshStandardMaterial({ map: ventureTex, roughness: 0.34 }),
  );
  vFace.rotation.y = -Math.PI / 2;
  vFace.position.set(0.15, 1.66, -0.15);

  const travelDesk = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.02, 1.05), benchWoodMat);
  travelDesk.position.set(0.18, 0.52, 1.25);
  const travelScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.44, 0.62),
    new THREE.MeshStandardMaterial({
      color: 0x162436,
      emissive: 0xd99b43,
      emissiveIntensity: 0.65,
      roughness: 0.22,
    }),
  );
  travelScreen.position.set(0.24, 1.26, 1.25);
  travelScreen.rotation.z = 0.22;

  ventureGroup.add(venturePad, vPostL, vPostR, vBoard, vFace, travelDesk, travelScreen);
  group.add(ventureGroup);
  colliders.push(makeBuildingAABB('phase7_venture_terminal', 11.65, 22.0, 0.8, 3.8));

  staticInteractables.push({
    interactionId: PHASE7_INTERACTION_IDS.propertyBoard(city.cityId, city.districtId),
    type: 'property_board',
    label: `${city.displayName} Property Board`,
    actionVerb: 'Browse Properties',
    position: { x: 10.2, y: 0, z: 20.9 },
    radius: 2.25,
    facingAngle: Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE7_INTERACTION_IDS.ventureCounter(city.cityId, city.districtId),
    type: 'venture_counter',
    label: `${city.displayName} Venture Counter`,
    actionVerb: 'Manage Ventures',
    position: { x: 10.2, y: 0, z: 22.0 },
    radius: 2.25,
    facingAngle: Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE7_INTERACTION_IDS.travelTerminal(city.cityId, city.districtId),
    type: 'travel_terminal',
    label: 'Migration & Travel Terminal',
    actionVerb: 'Permits & Remittances',
    position: { x: 10.2, y: 0, z: 23.25 },
    radius: 2.25,
    facingAngle: Math.PI / 2,
  });

  // 6h. Phase 8 Civic Desk, Safety Kiosk & Legacy Pavilion (West promenade x = -11.45, z = 22.0)
  const civicGroup = new THREE.Group();
  civicGroup.position.set(-11.45, 0.14, 22.0);
  const civicPad = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.04, 4.1),
    new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.84 }),
  );
  civicPad.position.y = 0.02;
  civicPad.receiveShadow = true;

  const civicTex = createStorefrontSignTexture(
    'CIVIC & LEGACY DESK',
    'HEARINGS · SAFETY · SUCCESSION',
    '#151c26',
    '#d99b43',
  );
  disposableTex.push(civicTex);

  const cPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.3, 8), gymSteelMat);
  cPostL.position.set(-0.24, 1.15, -1.05);
  const cPostR = cPostL.clone();
  cPostR.position.z = 0.75;
  const cBoard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.12, 1.9), gymSteelMat);
  cBoard.position.set(-0.24, 1.66, -0.15);
  const cFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.74, 0.96),
    new THREE.MeshStandardMaterial({ map: civicTex, roughness: 0.34 }),
  );
  cFace.rotation.y = Math.PI / 2;
  cFace.position.set(-0.15, 1.66, -0.15);

  const legacyPodium = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.02, 1.05), benchWoodMat);
  legacyPodium.position.set(-0.18, 0.52, 1.25);
  const safetyBeacon = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.44, 0.62),
    new THREE.MeshStandardMaterial({
      color: 0x162436,
      emissive: 0x4ca186,
      emissiveIntensity: 0.65,
      roughness: 0.22,
    }),
  );
  safetyBeacon.position.set(-0.24, 1.26, 1.25);
  safetyBeacon.rotation.z = -0.22;

  civicGroup.add(civicPad, cPostL, cPostR, cBoard, cFace, legacyPodium, safetyBeacon);
  group.add(civicGroup);
  colliders.push(makeBuildingAABB('phase8_civic_pavilion', -11.65, 22.0, 0.8, 3.8));

  staticInteractables.push({
    interactionId: PHASE8_INTERACTION_IDS.civicDesk(city.cityId, city.districtId),
    type: 'civic_desk',
    label: 'District Civic & Hearing Desk',
    actionVerb: 'Open Civic Desk',
    position: { x: -10.2, y: 0, z: 20.9 },
    radius: 2.25,
    facingAngle: -Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE8_INTERACTION_IDS.safetyKiosk(city.cityId, city.districtId),
    type: 'safety_kiosk',
    label: 'Preparedness & Safety Kiosk',
    actionVerb: 'Safety Workshops',
    position: { x: -10.2, y: 0, z: 22.0 },
    radius: 2.25,
    facingAngle: -Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE8_INTERACTION_IDS.legacyDesk(city.cityId, city.districtId),
    type: 'legacy_desk',
    label: 'Life-Stage & Legacy Desk',
    actionVerb: 'Plan Legacy',
    position: { x: -10.2, y: 0, z: 23.25 },
    radius: 2.25,
    facingAngle: -Math.PI / 2,
  });

  // 6i. Phase 9 District Notice Board & Feedback Kiosk (East promenade x = 11.45, z = 26.8)
  const noticeGroup = new THREE.Group();
  noticeGroup.position.set(11.45, 0.14, 26.8);
  const noticeTex = createStorefrontSignTexture(
    'NOTICES & FEEDBACK',
    'WORLD DIRECTORY · LAUNCH STATUS',
    '#141a24',
    '#8ec4e8',
  );
  disposableTex.push(noticeTex);
  const nBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 1.82, 1.85),
    new THREE.MeshStandardMaterial({ color: 0x222a34, roughness: 0.44, metalness: 0.48 }),
  );
  nBody.position.y = 0.92;
  const nSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.66, 0.72),
    new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.34 }),
  );
  nSign.rotation.y = -Math.PI / 2;
  nSign.position.set(-0.27, 1.32, 0);
  noticeGroup.add(nBody, nSign);
  group.add(noticeGroup);
  colliders.push(makeBuildingAABB('phase9_notice_kiosk', 11.45, 26.8, 0.7, 2.0));

  staticInteractables.push({
    interactionId: PHASE9_INTERACTION_IDS.noticeBoard(city.cityId, city.districtId),
    type: 'notice_board',
    label: `${city.displayName} Notice Board`,
    actionVerb: 'Read Notices',
    position: { x: 10.2, y: 0, z: 26.2 },
    radius: 2.25,
    facingAngle: Math.PI / 2,
  });
  staticInteractables.push({
    interactionId: PHASE9_INTERACTION_IDS.feedbackKiosk(city.cityId, city.districtId),
    type: 'feedback_kiosk',
    label: 'District Feedback Kiosk',
    actionVerb: 'Leave Feedback',
    position: { x: 10.2, y: 0, z: 27.4 },
    radius: 2.25,
    facingAngle: Math.PI / 2,
  });

  // 7. Drivable Vehicles
  const vehicles: ActiveVehicleInstance[] = city.vehicles.map((vc, idx) => {
    const rig = createVehicleRig(vc, textures.contactShadowMap);
    rig.root.position.set(vc.position.x, 0.02, vc.position.z);
    rig.root.rotation.y = vc.heading;
    group.add(rig.root);

    return {
      configIndex: idx,
      vehicleId: vc.vehicleId,
      assetId: vc.assetId,
      displayName: vc.displayName,
      profileId: vc.profileId,
      araVehicle: vc.araVehicle,
      state: createVehicleState(vc.vehicleId, vc.position.x, vc.position.z, vc.heading),
      rig,
    };
  });

  // 8. World Characters (pedestrians with schedules)
  const npcs: ActiveWorldNpc[] = city.worldCharacters.map((wc) => {
    const rig = createArticulatedHuman(
      {
        skinTone: wc.skinTone,
        hairColor: wc.hairColor,
        hairStyle: wc.hairStyle,
        topColor: wc.topColor,
        bottomColor: wc.bottomColor,
      },
      textures.contactShadowMap,
    );
    const start = wc.waypoints[0] ?? { x: 8.5, y: 0, z: 0 };
    rig.root.position.set(start.x, 0.14, start.z);
    group.add(rig.root);
    return {
      config: wc,
      rig,
      x: start.x,
      z: start.z,
      heading: 0,
      waypointIndex: 1 % Math.max(1, wc.waypoints.length),
      pauseTimer: 0,
      greetWaveTimer: 0,
    };
  });

  return {
    city,
    group,
    colliders,
    staticInteractables,
    vehicles,
    npcs,
    nightLampMats,
    windowGlowMats,
    nightPointLights,
    roadMaterial: roadMat,
    upgradeSlots,
    bounds: { minX: -34, maxX: 34, minZ: -38, maxZ: 38 },
    dispose: () => {
      for (const npc of npcs) {
        if (npc.rig.araController) {
          npc.rig.araController.dispose();
          npc.rig.araController = null;
        }
      }
      for (const veh of vehicles) {
        if (veh.rig.araVehicle) {
          veh.rig.araVehicle.dispose();
          veh.rig.araVehicle = null;
        }
      }
      disposableTex.forEach((t) => t.dispose());
      group.traverse((obj) => {
        if (obj.userData?.sharedAssetMesh) return;
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
    },
  };
}
