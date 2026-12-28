/**
 * TRC Danfo — Living 3D Lagos World Builder
 *
 * Constructs:
 * - Mainland (Ojota, Maryland, Anthony, Ikorodu Rd, Yaba, Oyingbo/Iddo)
 * - Lagos Lagoon with animated water, wooden canoes, and ferry boats
 * - Third Mainland Bridge (elevated viaduct on concrete piers + median + overhead sodium lamps)
 * - Carter Bridge (distinct arched steel-truss bridge with separate waterfront location & identity)
 * - Lagos Island (Marina / CMS & Victoria Island skyline towers + LASTMA checkpoint arch)
 * - 7 distinct 3D branded Fuel Stations (Nigerian Oil -> Summit Petroleum)
 * - 3 distinct 3D Mechanic Workshops
 * - Bus Stops, Motor Parks, Market Stalls, Tropical Palms, Streetlights, Traffic Lights & Rain/Flood Puddles
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';
import type { MaterialLibrary } from '../assets/proceduralMaterials';
import {
  AUTO_DEALERSHIPS,
  AUTO_PARTS_SHOPS,
  FUEL_STATIONS,
  MECHANIC_WORKSHOPS,
} from '../config/gameData';
import {
  getRoadElevationAt,
  LAGOS_ROAD_EDGES,
  LAGOS_ROAD_NODES,
  NODE_MAP,
  pointToSegmentDistance,
} from '../roads/roadGraph';
import type { WorldObstacleBox } from '../vehicles/vehiclePhysics';
import {
  HOUSE_GLB_CATALOG,
  preloadHouseGlbCatalog,
  type HouseGlbId,
} from './houseModelLibrary';
import { upgradeTrafficMeshWithGlb } from '../vehicles/vehicleModelLibrary';
import { mountSuppliedWorldProps } from './suppliedWorldProps';

export interface LagosWorldRuntime {
  obstacles: WorldObstacleBox[];
  roadMeshes: THREE.Mesh[];
  floodPuddles: THREE.Mesh[];
  canoes: { mesh: THREE.Group; baseX: number; baseZ: number; speed: number; range: number; phase: number }[];
  trafficLightHeads: {
    redMat: THREE.MeshStandardMaterial;
    amberMat: THREE.MeshStandardMaterial;
    greenMat: THREE.MeshStandardMaterial;
    phaseOffset: number;
  }[];
  rainPoints: THREE.Points;
  rainPositions: Float32Array;
  update: (params: {
    elapsedSec: number;
    dt: number;
    playerX: number;
    playerZ: number;
    streetlightsIntensity: number;
    isRaining: boolean;
    isHeavyRain: boolean;
    roadRoughness: number;
    quality?: GraphicsQuality;
  }) => void;
  getTrafficSignalGreen: (nodeId: string, elapsedSec: number) => boolean;
  setV5BaseActive: (active: boolean) => void;
  applyMappedRoadClearance: (segments: readonly import('../roads/laneNetwork').RealRoadLaneSegment[]) => void;
  dispose: () => void;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  textHex: string,
  accentHex: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillRect(0, 144, 512, 16);

  ctx.fillStyle = textHex;
  ctx.font = '800 44px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 78);
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = accentHex;
  ctx.fillText(subtitle, 256, 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function isNearAnyRoad(x: number, z: number, minClearance: number): boolean {
  for (const edge of LAGOS_ROAD_EDGES) {
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    if (pointToSegmentDistance(x, z, a.x, a.z, b.x, b.z) < edge.width * 0.5 + minClearance) {
      return true;
    }
  }
  return false;
}

export const SYNTHETIC_HOUSE_PLOT_COORDS: readonly {
  x: number;
  z: number;
  yaw: number;
  houseId: HouseGlbId;
  scale: number;
}[] = [
  // Curated hero residential plots visible right along Ojota, Maryland, Anthony & Yaba roads
  { x: -25, z: -188, yaw: Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
  { x: 25, z: -186, yaw: -Math.PI / 2, houseId: 'kanal_villa', scale: 0.96 },
  { x: 26, z: -164, yaw: -Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.04 },
  { x: -26, z: -96, yaw: Math.PI / 2, houseId: 'kanal_villa', scale: 1.0 },
  { x: 25, z: -88, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 0.98 },
  { x: -26, z: -24, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.02 },
  { x: 26, z: -26, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
  { x: 64, z: -74, yaw: 0, houseId: 'kanal_villa', scale: 1.02 },
  { x: 108, z: -72, yaw: 0, houseId: 'marla_duplex', scale: 0.98 },
  { x: -74, z: 32, yaw: 0, houseId: 'kanal_villa', scale: 1.0 },
  { x: -124, z: 102, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.05 },
  { x: 26, z: 42, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
  { x: 26, z: 98, yaw: -Math.PI / 2, houseId: 'kanal_villa', scale: 0.98 },
  { x: -26, z: 122, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.02 },
  { x: 96, z: 408, yaw: Math.PI, houseId: 'kanal_villa', scale: 1.06 },
  { x: 132, z: 416, yaw: Math.PI, houseId: 'marla_duplex', scale: 1.04 },
];

function isClearForStructure(x: number, z: number, minRoadDist: number): boolean {
  if (isNearAnyRoad(x, z, minRoadDist)) return false;
  if (FUEL_STATIONS.some((s) => Math.hypot(s.x - x, s.z - z) < 20)) return false;
  if (MECHANIC_WORKSHOPS.some((m) => Math.hypot(m.x - x, m.z - z) < 18)) return false;
  if (AUTO_DEALERSHIPS.some((d) => Math.hypot(d.x - x, d.z - z) < 22)) return false;
  if (AUTO_PARTS_SHOPS.some((p) => Math.hypot(p.x - x, p.z - z) < 18)) return false;
  return true;
}

/**
 * Computes the exact deterministic list of static AABB obstacles generated by
 * the legacy synthetic Lagos world (fuel station marts, dealership halls, curated
 * GLB house plots, and 72 seeded procedural buildings) with stable IDs & sources.
 */
export function computeSyntheticWorldObstacles(): WorldObstacleBox[] {
  const result: WorldObstacleBox[] = [];

  for (const st of FUEL_STATIONS) {
    const cos = Math.cos(st.rotationY);
    const sin = Math.sin(st.rotationY);
    const martWx = st.x + sin * -5.8;
    const martWz = st.z + cos * -5.8;
    result.push({
      id: `fuel_mart_${st.id}`,
      source: 'fuel_mart',
      minX: martWx - 4.4,
      maxX: martWx + 4.4,
      minZ: martWz - 2.6,
      maxZ: martWz + 2.6,
    });
  }

  for (const dealer of AUTO_DEALERSHIPS) {
    const cos = Math.cos(dealer.rotationY);
    const sin = Math.sin(dealer.rotationY);
    const hallWx = dealer.x + sin * -3.5;
    const hallWz = dealer.z + cos * -3.5;
    result.push({
      id: `dealership_hall_${dealer.id}`,
      source: 'dealership_hall',
      minX: hallWx - 5.2,
      maxX: hallWx + 5.2,
      minZ: hallWz - 3.4,
      maxZ: hallWz + 3.4,
    });
  }

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const acceptedHouses: { x: number; z: number }[] = [];
  for (let i = 0; i < SYNTHETIC_HOUSE_PLOT_COORDS.length; i++) {
    const p = SYNTHETIC_HOUSE_PLOT_COORDS[i];
    if (!isClearForStructure(p.x, p.z, 11.5)) continue;
    const spec = HOUSE_GLB_CATALOG.find((h) => h.id === p.houseId) || HOUSE_GLB_CATALOG[0];
    const foot = spec.targetFootprintM * p.scale;
    acceptedHouses.push({ x: p.x, z: p.z });
    result.push({
      id: `glb_house_${i}_${p.houseId}`,
      source: 'glb_house',
      minX: p.x - foot * 0.45,
      maxX: p.x + foot * 0.45,
      minZ: p.z - foot * 0.45,
      maxZ: p.z + foot * 0.45,
    });
  }

  const buildingCandidates: { x: number; z: number; isIsland: boolean }[] = [];
  for (let gx = -185; gx <= 190; gx += 26) {
    for (let gz = -220; gz <= 190; gz += 28) {
      const jx = gx + (rand() - 0.5) * 9;
      const jz = gz + (rand() - 0.5) * 9;
      if (!isClearForStructure(jx, jz, 11)) continue;
      if (acceptedHouses.some((h) => Math.hypot(h.x - jx, h.z - jz) < 20)) continue;
      buildingCandidates.push({ x: jx, z: jz, isIsland: false });
    }
  }
  for (let gx = -115; gx <= 195; gx += 30) {
    for (let gz = 355; gz <= 465; gz += 30) {
      const jx = gx + (rand() - 0.5) * 8;
      const jz = gz + (rand() - 0.5) * 8;
      if (!isClearForStructure(jx, jz, 11.5)) continue;
      if (acceptedHouses.some((h) => Math.hypot(h.x - jx, h.z - jz) < 20)) continue;
      buildingCandidates.push({ x: jx, z: jz, isIsland: true });
    }
  }

  const chosen = buildingCandidates.slice(0, 72);
  for (let i = 0; i < chosen.length; i++) {
    const b = chosen[i];
    const w = b.isIsland ? 12 + rand() * 8 : 9 + rand() * 7;
    const d = b.isIsland ? 12 + rand() * 8 : 9 + rand() * 6;
    rand(); // h (keep PRNG parity with buildLagosWorld)
    result.push({
      id: `procedural_building_${i}`,
      source: 'procedural_building',
      minX: b.x - w * 0.5,
      maxX: b.x + w * 0.5,
      minZ: b.z - d * 0.5,
      maxZ: b.z + d * 0.5,
    });
  }

  return result;
}

function buildWoodenCanoe(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.86 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.55, 5.4), hullMat);
  hull.position.y = 0.15;
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.5, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.2, 3.3);
  const stern = bow.clone();
  stern.rotation.x = -Math.PI / 2;
  stern.position.z = -3.3;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 2.0), mats.kekeGreenCanopy);
  canopy.position.set(0, 1.05, -0.3);
  g.add(hull, bow, stern, canopy);
  return g;
}

export function buildLagosWorld(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  isSoftwareGl: boolean,
): LagosWorldRuntime {
  const obstacles: WorldObstacleBox[] = [];
  const roadMeshes: THREE.Mesh[] = [];
  const floodPuddles: THREE.Mesh[] = [];
  const canoes: LagosWorldRuntime['canoes'] = [];
  const trafficLightHeads: LagosWorldRuntime['trafficLightHeads'] = [];
  const extraDisposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  let v5BaseActive = true; // Default true so synthetic Lagos world & suppliedWorldProps stay suppressed behind Oshodi V9
  // Group ALL synthetic Lagos meshes so toggling V9 hides 100% of overlapping bridges, signs, poles, shops & stations in 1 flag!
  const syntheticGroup = new THREE.Group();
  syntheticGroup.name = 'SyntheticLagosFallbackWorld';
  syntheticGroup.visible = !v5BaseActive;
  scene.add(syntheticGroup);
  const addSynthetic = (...objs: THREE.Object3D[]) => {
    for (const o of objs) syntheticGroup.add(o);
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    extraDisposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraDisposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraDisposables.push(t);
    return t;
  };

  // 1. LAND MASSES (Mainland North, Island South, Outer Horizon Terrain + Lagos Lagoon Water)
  const mainlandGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(760, 520)), mats.grassGround);
  mainlandGround.rotation.x = -Math.PI / 2;
  mainlandGround.position.set(0, -0.06, -45); // Covers z from -305 to +215
  mainlandGround.receiveShadow = true;
  addSynthetic(mainlandGround);

  const islandGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(760, 320)), mats.grassGround);
  islandGround.rotation.x = -Math.PI / 2;
  islandGround.position.set(10, -0.06, 495); // Covers z from +335 to +655
  islandGround.receiveShadow = true;
  addSynthetic(islandGround);

  // Lagos Lagoon water plane spanning between mainland waterfront (z=205) and Island shoreline (z=342)
  const lagoonPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1100, 260)), mats.lagoonWater);
  lagoonPlane.rotation.x = -Math.PI / 2;
  lagoonPlane.position.set(20, -1.25, 272);
  addSynthetic(lagoonPlane);

  // Concrete waterfront seawalls on mainland and island edges
  const seawallMainland = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(620, 1.8, 3.2)),
    mats.concreteBridge,
  );
  seawallMainland.position.set(15, -0.7, 212);
  const seawallIsland = seawallMainland.clone();
  seawallIsland.position.z = 336;
  addSynthetic(seawallMainland, seawallIsland);

  // 2. CONNECTED ROAD NETWORK + THIRD MAINLAND BRIDGE + CARTER BRIDGE
  for (const edge of LAGOS_ROAD_EDGES) {
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);

    if (edge.roadType === 'bridge') {
      // Segmented elevated bridge deck so vehicles smoothly climb/descend arch
      const segments = 14;
      for (let i = 0; i < segments; i++) {
        const t0 = i / segments;
        const t1 = (i + 1) / segments;
        const x0 = a.x + dx * t0;
        const z0 = a.z + dz * t0;
        const y0 = getRoadElevationAt(x0, z0);
        const x1 = a.x + dx * t1;
        const z1 = a.z + dz * t1;
        const y1 = getRoadElevationAt(x1, z1);

        const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        const mz = (z0 + z1) * 0.5;
        const pitch = -Math.atan2(y1 - y0, Math.hypot(x1 - x0, z1 - z0));

        const deckGroup = new THREE.Group();
        deckGroup.position.set(mx, my, mz);
        deckGroup.rotation.y = angle;
        deckGroup.rotation.x = pitch;

        const deck = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(edge.width, 0.65, segLen + 0.35)),
          mats.bridgeDeck,
        );
        deck.position.y = -0.32;
        deck.receiveShadow = true;
        deckGroup.add(deck);
        roadMeshes.push(deck);

        // Bridge railings & concrete barriers
        const railMat = edge.bridgeKind === 'carter' ? mats.carterSteel : mats.concreteBridge;
        const railL = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.48, 1.05, segLen + 0.2)),
          railMat,
        );
        railL.position.set(-edge.width * 0.5 + 0.24, 0.5, 0);
        const railR = railL.clone();
        railR.position.x = edge.width * 0.5 - 0.24;
        deckGroup.add(railL, railR);

        // Third Mainland Bridge: center Jersey median & towering overhead twin-arm sodium lamps
        if (edge.bridgeKind === 'third_mainland') {
          const median = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.55, 0.72, segLen + 0.1)),
            mats.concreteBridge,
          );
          median.position.set(0, 0.36, 0);
          deckGroup.add(median);

          if (i % 3 === 1) {
            // Twin concrete lagoon piers extending down into the water
            const pierH = my + 3.2;
            const pierGeo = trackGeo(new THREE.CylinderGeometry(0.85, 1.15, pierH, 10));
            const pierL = new THREE.Mesh(pierGeo, mats.concreteBridge);
            pierL.position.set(mx - edge.width * 0.34, my - pierH * 0.5 - 0.3, mz);
            const pierR = new THREE.Mesh(pierGeo, mats.concreteBridge);
            pierR.position.set(mx + edge.width * 0.34, my - pierH * 0.5 - 0.3, mz);
            addSynthetic(pierL, pierR);

            // Center twin streetlight pole
            const pole = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6)),
              mats.carterSteel,
            );
            pole.position.set(0, 3.2, 0);
            const crossArm = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(3.8, 0.12, 0.14)),
              mats.carterSteel,
            );
            crossArm.position.set(0, 6.1, 0);
            const bulbL = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.55, 0.18, 0.28)),
              mats.streetlightBulb,
            );
            bulbL.position.set(-1.7, 5.98, 0);
            const bulbR = bulbL.clone();
            bulbR.position.x = 1.7;
            deckGroup.add(pole, crossArm, bulbL, bulbR);
          }
        }

        // Carter Bridge: DISTINCT steel truss arches & waterfront steel piers
        if (edge.bridgeKind === 'carter') {
          if (i % 2 === 0) {
            // Distinct overhead steel girder portal arch framing Carter Bridge!
            const colH = 5.4;
            const colGeo = trackGeo(new THREE.BoxGeometry(0.45, colH, 0.45));
            const colL = new THREE.Mesh(colGeo, mats.carterSteel);
            colL.position.set(-edge.width * 0.48, colH * 0.5, 0);
            const colR = colL.clone();
            colR.position.x = edge.width * 0.48;
            const topBeam = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(edge.width, 0.48, 0.48)),
              mats.carterSteel,
            );
            topBeam.position.set(0, colH, 0);
            // Diagonal cross struts
            const diagL = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.22, 4.2, 0.22)),
              mats.carterSteel,
            );
            diagL.position.set(-edge.width * 0.48, 2.7, segLen * 0.45);
            diagL.rotation.x = 0.55;
            const diagR = diagL.clone();
            diagR.position.x = edge.width * 0.48;
            deckGroup.add(colL, colR, topBeam, diagL, diagR);

            // Box-caisson waterfront piers
            const pierH = my + 2.8;
            const caisson = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(edge.width * 0.72, pierH, 1.4)),
              mats.concreteBridge,
            );
            caisson.position.set(mx, my - pierH * 0.5 - 0.3, mz);
            addSynthetic(caisson);
          }
        }

        addSynthetic(deckGroup);
      }
    } else {
      // Ground-level asphalt road segment + sidewalks + drainage gutters
      const roadGeo = trackGeo(new THREE.PlaneGeometry(edge.width, len + 2));
      const roadMesh = new THREE.Mesh(roadGeo, mats.asphalt);
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.rotation.z = -angle;
      roadMesh.position.set((a.x + b.x) * 0.5, 0.02, (a.z + b.z) * 0.5);
      roadMesh.receiveShadow = true;
      addSynthetic(roadMesh);
      roadMeshes.push(roadMesh);

      // Raised concrete curbs/sidewalks on both sides
      const swGroup = new THREE.Group();
      swGroup.position.set((a.x + b.x) * 0.5, 0.08, (a.z + b.z) * 0.5);
      swGroup.rotation.y = angle;
      const curbGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.16, len - 6));
      const swL = new THREE.Mesh(curbGeo, mats.sidewalk);
      swL.position.x = -(edge.width * 0.5 + 1.3);
      const swR = new THREE.Mesh(curbGeo, mats.sidewalk);
      swR.position.x = edge.width * 0.5 + 1.3;
      swGroup.add(swL, swR);
      addSynthetic(swGroup);

      // Flood puddle overlays on flood-prone mainland corridors (hidden when dry, rise in heavy rain)
      if (edge.floodProne) {
        const puddle = new THREE.Mesh(
          trackGeo(new THREE.PlaneGeometry(edge.width * 0.92, len * 0.55)),
          mats.floodWater,
        );
        puddle.rotation.x = -Math.PI / 2;
        puddle.rotation.z = -angle;
        puddle.position.set((a.x + b.x) * 0.5, -0.15, (a.z + b.z) * 0.5);
        puddle.visible = false;
        addSynthetic(puddle);
        floodPuddles.push(puddle);
      }
    }
  }

  // Junction asphalt pads + Bus Stop Shelters + Traffic Lights + Island Enforcement Gantries
  for (let idx = 0; idx < LAGOS_ROAD_NODES.length; idx++) {
    const node = LAGOS_ROAD_NODES[idx];
    if (node.y === 0) {
      const pad = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(12.2, 16)), mats.asphalt);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(node.x, 0.025, node.z);
      pad.receiveShadow = true;
      addSynthetic(pad);
      roadMeshes.push(pad);
    }

    // Bus Stop shelter + route board + bank deposit kiosk at parks
    if (node.isBusStop) {
      const stopGroup = new THREE.Group();
      const offsetX = node.x >= 80 ? -13.5 : 13.5;
      stopGroup.position.set(node.x + offsetX, 0, node.z);

      const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.18, 9.2)), mats.sidewalk);
      slab.position.y = 0.09;
      stopGroup.add(slab);

      const roof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.4, 0.16, 7.6)),
        node.isIslandRestricted ? mats.transitBlue : mats.danfoYellow,
      );
      roof.position.set(0, 2.85, 0);
      roof.castShadow = true;
      stopGroup.add(roof);

      const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6));
      for (const pz of [-3.2, 0, 3.2]) {
        const post = new THREE.Mesh(postGeo, mats.darkChassis);
        post.position.set(offsetX > 0 ? 1.2 : -1.2, 1.4, pz);
        stopGroup.add(post);
      }

      const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.45, 5.4)), mats.carterSteel);
      bench.position.set(offsetX > 0 ? 0.65 : -0.65, 0.36, 0);
      stopGroup.add(bench);

      // Authentic Lagos bus stop signboard
      const signTex = trackTex(
        makeSignTexture(
          node.name.toUpperCase(),
          node.isIslandRestricted ? 'ISLAND CORRIDOR · NO YELLOW DANFO' : 'LAGOS COMMERCIAL BUS STOP',
          '#111827',
          '#ffffff',
          node.isIslandRestricted ? '#38bdf8' : '#f4b806',
        ),
      );
      const signMat = trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 }));
      const signMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.9, 4.4)), signMat);
      signMesh.position.set(offsetX > 0 ? -1.4 : 1.4, 3.2, 0);
      stopGroup.add(signMesh);

      addSynthetic(stopGroup);
    }

    // Functioning 3-aspect Traffic Lights
    if (node.hasTrafficLight) {
      const tlGroup = new THREE.Group();
      tlGroup.position.set(node.x - 10.5, 0, node.z - 9.5);
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.15, 5.4, 6)), mats.darkChassis);
      pole.position.y = 2.7;
      const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.14, 0.14)), mats.darkChassis);
      arm.position.set(2.0, 5.2, 0);
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 1.45, 0.42)), mats.darkChassis);
      box.position.set(3.6, 4.8, 0);

      const redMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b0a0a, emissive: 0xff1e1e, emissiveIntensity: 0.1 }));
      const amberMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2a08, emissive: 0xf59e0b, emissiveIntensity: 0.1 }));
      const greenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0a3b18, emissive: 0x22c55e, emissiveIntensity: 1.8 }));

      const bulbGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
      const rMesh = new THREE.Mesh(bulbGeo, redMat);
      rMesh.position.set(3.6, 5.2, 0.22);
      const aMesh = new THREE.Mesh(bulbGeo, amberMat);
      aMesh.position.set(3.6, 4.8, 0.22);
      const gMesh = new THREE.Mesh(bulbGeo, greenMat);
      gMesh.position.set(3.6, 4.4, 0.22);

      tlGroup.add(pole, arm, box, rMesh, aMesh, gMesh);
      addSynthetic(tlGroup);
      trafficLightHeads.push({ redMat, amberMat, greenMat, phaseOffset: idx * 7 });
    }

    // LASTMA Yellow Danfo Island Restriction Checkpoint Arch
    if (node.hasEnforcementCheckpoint) {
      const arch = new THREE.Group();
      arch.position.set(node.x, 0, node.z - 8);
      const legGeo = trackGeo(new THREE.BoxGeometry(0.8, 6.2, 0.8));
      const legL = new THREE.Mesh(legGeo, mats.danfoYellow);
      legL.position.set(-9.5, 3.1, 0);
      const legR = legL.clone();
      legR.position.x = 9.5;
      const signTex = trackTex(
        makeSignTexture(
          'LASTMA CHECKPOINT — ISLAND ZONE',
          'NO YELLOW DANFO / NO KEKE BEYOND THIS POINT',
          '#7f1d1d',
          '#ffffff',
          '#facc15',
        ),
      );
      const board = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(19.6, 1.8, 0.5)),
        trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 })),
      );
      board.position.set(0, 5.9, 0);
      arch.add(legL, legR, board);
      addSynthetic(arch);
    }
  }

  // 3. SEVEN DISTINCT BRANDED 3D FUEL STATIONS
  for (const st of FUEL_STATIONS) {
    const group = new THREE.Group();
    group.position.set(st.x, 0, st.z);
    group.rotation.y = st.rotationY;

    const brandMat = trackMat(
      new THREE.MeshStandardMaterial({ color: st.accentColor, roughness: 0.42, metalness: 0.18 }),
    );
    const secMat = trackMat(
      new THREE.MeshStandardMaterial({ color: st.secondaryColor, roughness: 0.5, metalness: 0.12 }),
    );

    // Concrete forecourt pad
    const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14, 0.14, 10)), mats.sidewalk);
    apron.position.y = 0.07;
    group.add(apron);

    // Branded canopy roof
    const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.6, 0.85, 8.2)), brandMat);
    canopy.position.y = 4.6;
    canopy.castShadow = true;
    group.add(canopy);

    const fascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.8, 0.28, 8.4)), secMat);
    fascia.position.y = 4.22;
    group.add(fascia);

    // 4 Support pillars + 2 fuel pump islands
    const pillarGeo = trackGeo(new THREE.BoxGeometry(0.45, 4.4, 0.45));
    for (const px of [-4.6, 4.6]) {
      for (const pz of [-2.8, 2.8]) {
        const p = new THREE.Mesh(pillarGeo, secMat);
        p.position.set(px, 2.2, pz);
        group.add(p);
      }
    }

    for (const ix of [-2.2, 2.2]) {
      const pump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 1.75, 0.55)), brandMat);
      pump.position.set(ix, 0.98, 0);
      group.add(pump);
    }

    // Back station mart building
    const mart = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 3.6, 3.4)), mats.koropeWhite);
    mart.position.set(0, 1.8, -5.8);
    mart.castShadow = true;
    group.add(mart);

    // Price & brand totem
    const totemTex = trackTex(
      makeSignTexture(
        st.brand.toUpperCase(),
        `PMS ₦${st.basePricePerLiter}/L · RANK #${st.priceRank}`,
        st.accentColor,
        '#ffffff',
        st.secondaryColor,
      ),
    );
    const totem = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.6, 1.6, 0.3)),
      trackMat(new THREE.MeshStandardMaterial({ map: totemTex, roughness: 0.38 })),
    );
    totem.position.set(0, 4.65, 4.25);
    group.add(totem);

    addSynthetic(group);
    // Register collision only for the back mart building so players can drive cleanly under the canopy to refuel!
    const cos = Math.cos(st.rotationY);
    const sin = Math.sin(st.rotationY);
    const martWx = st.x + sin * -5.8;
    const martWz = st.z + cos * -5.8;
    obstacles.push({
      id: `fuel_mart_${st.id}`,
      source: 'fuel_mart',
      minX: martWx - 4.4,
      maxX: martWx + 4.4,
      minZ: martWz - 2.6,
      maxZ: martWz + 2.6,
    });
  }

  // 4. ROADSIDE MECHANIC SERVICING STATIONS (5 Bays across Mainland & Island)
  const safetyAmberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.42, metalness: 0.12 }),
  );
  const rampSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.52, metalness: 0.65 }),
  );
  const oilDrumRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45, metalness: 0.35 }),
  );
  const oilDrumBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.45, metalness: 0.35 }),
  );
  const beaconGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#f59e0b',
      emissiveIntensity: 1.15,
      roughness: 0.25,
    }),
  );

  for (const mech of MECHANIC_WORKSHOPS) {
    const g = new THREE.Group();
    g.position.set(mech.x, 0, mech.z);
    g.rotation.y = mech.rotationY;

    const bayPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.6, 0.14, 9.6)), mats.sidewalk);
    bayPad.position.y = 0.07;

    // Grounded amber service-bay guide curbs on left and right edges
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.22, 6.2)), safetyAmberMat);
      curb.position.set(side * 3.1, 0.18, 1.3);
      g.add(curb);
    }

    // Dual low-profile steel drive-in inspection ramps (flat enough to roll over smoothly)
    for (const rx of [-0.95, 0.95]) {
      const rampTrack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.08, 4.4)), rampSteelMat);
      rampTrack.position.set(rx, 0.16, 1.2);
      g.add(rampTrack);
    }

    // Rear workshop shed & corrugated awning canopy
    const shed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.2, 3.6, 4.2)), mats.concreteBridge);
    shed.position.set(0, 1.8, -3.5);
    const shedRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.2, 0.25, 6.8)), mats.corrugatedRoof);
    shedRoof.position.set(0, 3.8, -2.2);
    shedRoof.rotation.x = 0.1;

    // Support steel pillars for open service canopy
    for (const px of [-4.9, 4.9]) {
      const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 3.6, 0.26)), rampSteelMat);
      pillar.position.set(px, 1.85, 0.6);
      g.add(pillar);
    }

    // Stacked vulcanizer spare tyres on left side
    for (let t = 0; t < 4; t++) {
      const tyre = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12)), mats.rubberTyre);
      tyre.position.set(-4.5, 0.28 + t * 0.28, 2.5);
      g.add(tyre);
    }

    // 200L Engine Oil Drums & Red Rolling Tool Chest on right side
    const drum1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 12)), oilDrumRedMat);
    drum1.position.set(4.5, 0.6, 1.8);
    const drum2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.92, 12)), oilDrumBlueMat);
    drum2.position.set(4.6, 0.6, 2.65);
    const toolChest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.95, 0.6)), oilDrumRedMat);
    toolChest.position.set(3.9, 0.62, -0.8);
    g.add(drum1, drum2, toolChest);

    // Overhead signboard + illuminated amber servicing beacon bar
    const signTex = trackTex(
      makeSignTexture(
        mech.name.toUpperCase(),
        `SERVICE BAY · ${mech.mechanicName} · ${mech.specialty}`,
        '#171c26',
        '#ffffff',
        '#f59e0b',
      ),
    );
    const sign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8.2, 1.45, 0.28)),
      trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 })),
    );
    sign.position.set(0, 4.65, -0.8);

    const beaconBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.2, 0.16, 0.34)), beaconGlowMat);
    beaconBar.position.set(0, 5.45, -0.8);

    g.add(bayPad, shed, shedRoof, sign, beaconBar);
    addSynthetic(g);
  }

  // 4b. PHYSICAL 3D AUTOMOBILE DEALERSHIP SHOPS (2 Commercial Showrooms)
  const glassShowroomMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      roughness: 0.14,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const showroomWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 0.45, metalness: 0.1 }),
  );
  const showroomGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.35, metalness: 0.25 }),
  );
  const showroomPedestalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.25 }),
  );

  for (const dealer of AUTO_DEALERSHIPS) {
    const g = new THREE.Group();
    g.position.set(dealer.x, 0, dealer.z);
    g.rotation.y = dealer.rotationY;

    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: dealer.accentColor,
        emissive: dealer.accentColor,
        emissiveIntensity: 0.25,
        roughness: 0.32,
      }),
    );

    // Wide paved dealership forecourt
    const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.5, 0.16, 12.5)), mats.sidewalk);
    apron.position.y = 0.08;
    // Glass-fronted commercial showroom hall
    const hallBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.2, 4.4, 5.2)), showroomWhiteMat);
    hallBack.position.set(0, 2.2, -3.2);
    const glassFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 3.6, 0.2)), glassShowroomMat);
    glassFront.position.set(0, 2.0, -0.55);
    const fascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.2, 0.7, 6.2)), accentMat);
    fascia.position.set(0, 4.65, -2.8);

    // Two elevated forecourt display pedestals showcasing real Lagos Danfo & Korope GLB models
    for (const [idx, px] of [-3.6, 3.6].entries()) {
      const ped = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.28, 5.2)), showroomPedestalMat);
      ped.position.set(px, 0.24, 2.6);
      const displayGroup = new THREE.Group();
      displayGroup.name = idx === 0 ? 'dealership_showcase_danfo' : 'dealership_showcase_korope';
      displayGroup.position.set(px, 0.38, 2.6);
      const modelId = idx === 0 ? 'lagos_danfo_bus' : 'korope_bus';
      void upgradeTrafficMeshWithGlb(displayGroup, modelId, () => worldDisposed);
      g.add(ped, displayGroup);
    }

    const signTex = trackTex(
      makeSignTexture(
        dealer.name.toUpperCase(),
        `AUTOMOBILE SHOP · ${dealer.dealerName} · BUY / TRADE-IN`,
        '#0f172a',
        '#ffffff',
        dealer.accentColor,
      ),
    );
    const sign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(10.8, 1.55, 0.3)),
      trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 })),
    );
    sign.position.set(0, 5.6, -0.1);

    g.add(apron, hallBack, glassFront, fascia, sign);
    addSynthetic(g);

    // Collide only against rear showroom hall so forecourt is drivable
    const cos = Math.cos(dealer.rotationY);
    const sin = Math.sin(dealer.rotationY);
    const hallWx = dealer.x + sin * -3.5;
    const hallWz = dealer.z + cos * -3.5;
    obstacles.push({
      id: `dealership_hall_${dealer.id}`,
      source: 'dealership_hall',
      minX: hallWx - 5.2,
      maxX: hallWx + 5.2,
      minZ: hallWz - 3.4,
      maxZ: hallWz + 3.4,
    });
  }

  // 4c. PHYSICAL 3D AUTOMOBILE SPARE PARTS SHOPS (3 Ladipo-Style Parts Depots)
  const partsCrateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.72 }),
  );
  const partsShelfMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.55, metalness: 0.35 }),
  );

  for (const pShop of AUTO_PARTS_SHOPS) {
    const g = new THREE.Group();
    g.position.set(pShop.x, 0, pShop.z);
    g.rotation.y = pShop.rotationY;

    const shopAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: pShop.accentColor,
        emissive: pShop.accentColor,
        emissiveIntensity: 0.32,
        roughness: 0.38,
      }),
    );

    const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 0.14, 8.6)), mats.sidewalk);
    pad.position.y = 0.07;
    const building = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 3.6, 4.4)), mats.concreteBridge);
    building.position.set(0, 1.8, -2.4);
    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.2, 0.3, 2.8)), shopAccentMat);
    awning.position.set(0, 3.25, 0.65);
    awning.rotation.x = 0.18;

    // Exterior spare-parts display racks, boxed parts crates & stacked commercial tyres
    for (let cx = -3.4; cx <= 3.4; cx += 2.2) {
      const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.78, 0.85)), partsCrateMat);
      crate.position.set(cx, 0.53, 0.9);
      g.add(crate);
    }
    const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.6, 0.6)), partsShelfMat);
    shelf.position.set(-3.3, 0.94, 0.25);
    for (let t = 0; t < 3; t++) {
      const tyre = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 12)), mats.rubberTyre);
      tyre.position.set(3.8, 0.27 + t * 0.26, 1.6);
      g.add(tyre);
    }

    const signTex = trackTex(
      makeSignTexture(
        pShop.name.toUpperCase(),
        `AUTO PARTS SHOP · ${pShop.ownerName} · PARTS & UPGRADES`,
        '#0c1a14',
        '#ffffff',
        pShop.accentColor,
      ),
    );
    const sign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8.6, 1.4, 0.28)),
      trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })),
    );
    sign.position.set(0, 4.45, -0.35);

    g.add(pad, building, awning, shelf, sign);
    addSynthetic(g);
  }

  // 5. DIVERSE LAGOS BUILDINGS (Bundled 3D GLB Houses + Mainland Commercial + Island Towers)
  // Deterministic seeded pseudo-random for stable Lagos city layout
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  interface GlbHousePlot {
    x: number;
    z: number;
    yaw: number;
    scale: number;
    houseId: HouseGlbId;
    placeholder: THREE.Group;
  }

  const glbHousePlots: GlbHousePlot[] = [];
  const glbHouseIds: HouseGlbId[] = ['marla_duplex', 'kanal_villa', 'townhouse_30x40'];
  const housePlotCoords: { x: number; z: number; yaw: number; houseId: HouseGlbId; scale: number }[] = [
    // Curated hero residential plots visible right along Ojota, Maryland, Anthony & Yaba roads
    { x: -25, z: -188, yaw: Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
    { x: 25, z: -186, yaw: -Math.PI / 2, houseId: 'kanal_villa', scale: 0.96 },
    { x: 26, z: -164, yaw: -Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.04 },
    { x: -26, z: -96, yaw: Math.PI / 2, houseId: 'kanal_villa', scale: 1.0 },
    { x: 25, z: -88, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 0.98 },
    { x: -26, z: -24, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.02 },
    { x: 26, z: -26, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
    { x: 64, z: -74, yaw: 0, houseId: 'kanal_villa', scale: 1.02 },
    { x: 108, z: -72, yaw: 0, houseId: 'marla_duplex', scale: 0.98 },
    { x: -74, z: 32, yaw: 0, houseId: 'kanal_villa', scale: 1.0 },
    { x: -124, z: 102, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.05 },
    { x: 26, z: 42, yaw: -Math.PI / 2, houseId: 'marla_duplex', scale: 1.0 },
    { x: 26, z: 98, yaw: -Math.PI / 2, houseId: 'kanal_villa', scale: 0.98 },
    { x: -26, z: 122, yaw: Math.PI / 2, houseId: 'townhouse_30x40', scale: 1.02 },
    { x: 96, z: 408, yaw: Math.PI, houseId: 'kanal_villa', scale: 1.06 },
    { x: 132, z: 416, yaw: Math.PI, houseId: 'marla_duplex', scale: 1.04 },
  ];

  const isClearForStructure = (x: number, z: number, minRoadDist: number): boolean => {
    if (isNearAnyRoad(x, z, minRoadDist)) return false;
    if (FUEL_STATIONS.some((s) => Math.hypot(s.x - x, s.z - z) < 20)) return false;
    if (MECHANIC_WORKSHOPS.some((m) => Math.hypot(m.x - x, m.z - z) < 18)) return false;
    if (AUTO_DEALERSHIPS.some((d) => Math.hypot(d.x - x, d.z - z) < 22)) return false;
    if (AUTO_PARTS_SHOPS.some((p) => Math.hypot(p.x - x, p.z - z) < 18)) return false;
    return true;
  };

  // Register curated GLB house plots first (with lightweight fallback shells replaced once GLBs resolve)
  for (let i = 0; i < housePlotCoords.length; i++) {
    const p = housePlotCoords[i];
    if (!isClearForStructure(p.x, p.z, 11.5)) continue;
    const spec = HOUSE_GLB_CATALOG.find((h) => h.id === p.houseId) || HOUSE_GLB_CATALOG[0];
    const foot = spec.targetFootprintM * p.scale;

    const placeholder = new THREE.Group();
    placeholder.position.set(p.x, 0, p.z);
    placeholder.rotation.y = p.yaw;
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(foot * 0.82, 7.6, foot * 0.82)),
      mats.buildingFacades[i % mats.buildingFacades.length],
    );
    body.position.y = 3.8;
    placeholder.add(body);
    addSynthetic(placeholder);

    glbHousePlots.push({ ...p, placeholder });
    obstacles.push({
      id: `glb_house_${i}_${p.houseId}`,
      source: 'glb_house',
      minX: p.x - foot * 0.45,
      maxX: p.x + foot * 0.45,
      minZ: p.z - foot * 0.45,
      maxZ: p.z + foot * 0.45,
    });
  }

  const buildingCandidates: { x: number; z: number; isIsland: boolean }[] = [];
  // Mainland blocks
  for (let gx = -185; gx <= 190; gx += 26) {
    for (let gz = -220; gz <= 190; gz += 28) {
      const jx = gx + (rand() - 0.5) * 9;
      const jz = gz + (rand() - 0.5) * 9;
      if (!isClearForStructure(jx, jz, 11)) continue;
      if (glbHousePlots.some((h) => Math.hypot(h.x - jx, h.z - jz) < 20)) continue;
      buildingCandidates.push({ x: jx, z: jz, isIsland: false });
    }
  }
  // Lagos Island & Victoria Island skyline towers
  for (let gx = -115; gx <= 195; gx += 30) {
    for (let gz = 355; gz <= 465; gz += 30) {
      const jx = gx + (rand() - 0.5) * 8;
      const jz = gz + (rand() - 0.5) * 8;
      if (!isClearForStructure(jx, jz, 11.5)) continue;
      if (glbHousePlots.some((h) => Math.hypot(h.x - jx, h.z - jz) < 20)) continue;
      buildingCandidates.push({ x: jx, z: jz, isIsland: true });
    }
  }

  const chosenBuildings = buildingCandidates.slice(0, 72);
  const buildingGroups: THREE.Group[] = [];

  for (let i = 0; i < chosenBuildings.length; i++) {
    const b = chosenBuildings[i];

    const w = b.isIsland ? 12 + rand() * 8 : 9 + rand() * 7;
    const d = b.isIsland ? 12 + rand() * 8 : 9 + rand() * 6;
    const h = b.isIsland ? 24 + rand() * 34 : 7.5 + rand() * 11;

    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);

    const facadeMat = b.isIsland
      ? i % 3 === 0
        ? mats.islandGlassTower
        : mats.buildingFacades[i % mats.buildingFacades.length]
      : mats.buildingFacades[i % mats.buildingFacades.length];

    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), facadeMat);
    tower.position.y = h * 0.5;
    tower.castShadow = !isSoftwareGl && i < 16;
    tower.receiveShadow = true;
    bGroup.add(tower);

    if (b.isIsland) {
      // Rooftop mechanical crown & night aviation light
      const crown = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.65, 2.8, d * 0.65)),
        mats.concreteBridge,
      );
      crown.position.y = h + 1.4;
      bGroup.add(crown);
    } else {
      // Authentic Nigerian pitched corrugated roof + shopfront awning
      const roof = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 2.6, 4)),
        mats.corrugatedRoof,
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = h + 1.3;
      bGroup.add(roof);

      // Colorful roadside shopfront awning
      const awning = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.9, 0.25, 1.8)),
        i % 2 === 0 ? mats.kekeGreenCanopy : mats.danfoYellow,
      );
      awning.position.set(0, 3.1, d * 0.5 + 0.8);
      awning.rotation.x = 0.25;
      bGroup.add(awning);
    }

    // Warm night-lit window strips
    const litStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.08, 0.75, d + 0.08)),
      mats.windowEmissive,
    );
    litStrip.position.y = Math.min(h - 2, 4.6);
    bGroup.add(litStrip);

    addSynthetic(bGroup);
    buildingGroups.push(bGroup);
    obstacles.push({
      id: `procedural_building_${i}`,
      source: 'procedural_building',
      minX: b.x - w * 0.5,
      maxX: b.x + w * 0.5,
      minZ: b.z - d * 0.5,
      maxZ: b.z + d * 0.5,
    });
  }

  // Mount the 3 real GLB house models asynchronously across the curated Lagos residential plots
  // Sharing geometry & material with native Three.js frustum culling so off-screen houses cost zero GPU/CPU
  let worldDisposed = false;
  const houseMeshes: THREE.Mesh[] = [];
  void preloadHouseGlbCatalog().then((assetMap) => {
    if (worldDisposed || assetMap.size === 0) return;

    for (const plot of glbHousePlots) {
      const asset = assetMap.get(plot.houseId);
      if (!asset) continue;
      const mesh = new THREE.Mesh(asset.geometry, asset.material);
      mesh.position.set(plot.x, 0, plot.z);
      mesh.rotation.y = plot.yaw;
      mesh.scale.setScalar(plot.scale);
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      addSynthetic(mesh);
      houseMeshes.push(mesh);
      plot.placeholder.visible = false;
    }
  });

  // 6. TROPICAL PALM & ALMOND TREES (InstancedMesh for crisp performance)
  const treeCoords: [number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const tx = -180 + rand() * 380;
    const tz = rand() < 0.72 ? -210 + rand() * 410 : 345 + rand() * 115;
    if (isNearAnyRoad(tx, tz, 4.5)) continue;
    if (obstacles.some((o) => tx > o.minX - 2 && tx < o.maxX + 2 && tz > o.minZ - 2 && tz < o.maxZ + 2)) {
      continue;
    }
    treeCoords.push([tx, tz]);
  }

  if (treeCoords.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.28, 6.4, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x624a35, roughness: 0.92 }));
    const frondGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.08, 2.75));
    frondGeo.translate(0, 0, 1.25);
    const crownMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2f7539, roughness: 0.78, side: THREE.DoubleSide }),
    );

    const frondsPerTree = 6;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
    const fronds = new THREE.InstancedMesh(frondGeo, crownMat, treeCoords.length * frondsPerTree);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    treeCoords.forEach(([tx, tz], i) => {
      const s = 0.85 + rand() * 0.35;
      const baseYaw = rand() * Math.PI * 2;
      dummy.position.set(tx, 3.2 * s, tz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, baseYaw, 0.04 * (rand() - 0.5));
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < frondsPerTree; f++) {
        const idx = i * frondsPerTree + f;
        const yaw = baseYaw + (f / frondsPerTree) * Math.PI * 2;
        dummy.position.set(tx, 6.25 * s, tz);
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(0.32 + (f % 2) * 0.18, yaw, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        fronds.setMatrixAt(idx, dummy.matrix);

        tint.setHSL(0.31 + (rand() - 0.5) * 0.05, 0.48, 0.26 + rand() * 0.12);
        fronds.setColorAt(idx, tint);
      }
    });
    trunks.computeBoundingSphere();
    fronds.computeBoundingSphere();
    addSynthetic(trunks, fronds);
  }

  // 7. LAGOS LAGOON WOODEN CANOES & FERRY BOATS
  for (let i = 0; i < 7; i++) {
    const canoe = buildWoodenCanoe(mats);
    const baseX = -110 + i * 44;
    const baseZ = 242 + (i % 3) * 26;
    canoe.position.set(baseX, -1.25, baseZ);
    canoe.rotation.y = Math.PI / 2;
    addSynthetic(canoe);
    canoes.push({
      mesh: canoe,
      baseX,
      baseZ,
      speed: 0.22 + (i % 3) * 0.08,
      range: 18 + (i % 2) * 14,
      phase: i * 1.1,
    });
  }

  // 8. 3D RAIN STREAK PARTICLE POOL (follows player camera/vehicle)
  const rainCount = isSoftwareGl ? 320 : 850;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 65;
    rainPositions[i * 3 + 1] = Math.random() * 26;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 65;
  }
  const rainGeo = trackGeo(new THREE.BufferGeometry());
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xc8dcf0,
      size: 0.28,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  rainPoints.frustumCulled = false;
  scene.add(rainPoints);

  const nodeIndexLookup = new Map(LAGOS_ROAD_NODES.map((n, idx) => [n.id, idx]));
  const suppliedProps = mountSuppliedWorldProps(scene);

  return {
    obstacles,
    roadMeshes,
    floodPuddles,
    canoes,
    trafficLightHeads,
    rainPoints,
    rainPositions,
    getTrafficSignalGreen(nodeId: string, elapsedSec: number): boolean {
      const idx = nodeIndexLookup.get(nodeId) ?? 0;
      const cycle = (elapsedSec + idx * 7) % 24;
      return cycle < 13; // 13s green, 3s amber, 8s red
    },
    update({
      elapsedSec,
      dt,
      playerX,
      playerZ,
      streetlightsIntensity,
      isRaining,
      isHeavyRain,
      roadRoughness,
      quality = 'medium',
    }) {
      const propCullM =
        quality === 'ultra_low' ? 75 : quality === 'low' ? 130 : quality === 'medium' ? 200 : 320;
      const bldgCullM = v5BaseActive
        ? 0
        : quality === 'ultra_low'
          ? 130
          : quality === 'low'
            ? 200
            : quality === 'medium'
              ? 280
              : 460;
      const bldgCullSq = bldgCullM * bldgCullM;
      suppliedProps.updateVisibility(playerX, playerZ, propCullM);
      syntheticGroup.visible = !v5BaseActive;
      mainlandGround.visible = !v5BaseActive;
      islandGround.visible = !v5BaseActive;
      lagoonPlane.visible = !v5BaseActive;
      for (const rm of roadMeshes) {
        rm.visible = !v5BaseActive;
      }
      for (const bg of buildingGroups) {
        if (v5BaseActive) {
          bg.visible = false;
          continue;
        }
        const dx = bg.position.x - playerX;
        const dz = bg.position.z - playerZ;
        bg.visible = dx * dx + dz * dz <= bldgCullSq;
      }
      for (const hm of houseMeshes) {
        if (v5BaseActive) {
          hm.visible = false;
          continue;
        }
        const dx = hm.position.x - playerX;
        const dz = hm.position.z - playerZ;
        hm.visible = dx * dx + dz * dz <= bldgCullSq;
      }
      // Animate lagoon water ripples & gliding wooden canoes
      if (mats.lagoonWater.map) {
        mats.lagoonWater.map.offset.x = (elapsedSec * 0.025) % 1;
        mats.lagoonWater.map.offset.y = Math.sin(elapsedSec * 0.4) * 0.04;
      }
      for (const c of canoes) {
        c.mesh.position.x = c.baseX + Math.sin(elapsedSec * c.speed + c.phase) * c.range;
        c.mesh.position.y = -1.2 + Math.sin(elapsedSec * 2.1 + c.phase) * 0.08;
        c.mesh.rotation.z = Math.sin(elapsedSec * 1.8 + c.phase) * 0.04;
      }

      // Update streetlight bulbs & building night windows from world clock
      mats.streetlightBulb.emissiveIntensity = 0.15 + streetlightsIntensity * 2.4;
      mats.windowEmissive.emissiveIntensity = 0.02 + streetlightsIntensity * 1.45;

      // Wet road specular reflection adjustment
      mats.asphalt.roughness = roadRoughness;
      mats.bridgeDeck.roughness = Math.max(0.22, roadRoughness - 0.04);

      // Dynamic Lagos flood puddles rise during heavy rain
      for (const p of floodPuddles) {
        p.visible = isRaining;
        if (isRaining) {
          const targetY = isHeavyRain ? 0.09 : 0.04;
          p.position.y += (targetY - p.position.y) * Math.min(1, dt * 1.5);
        }
      }

      // Cycle traffic lights
      for (const tl of trafficLightHeads) {
        const cycle = (elapsedSec + tl.phaseOffset) % 24;
        tl.greenMat.emissiveIntensity = cycle < 13 ? 2.2 : 0.08;
        tl.amberMat.emissiveIntensity = cycle >= 13 && cycle < 16 ? 2.2 : 0.08;
        tl.redMat.emissiveIntensity = cycle >= 16 ? 2.2 : 0.08;
      }

      // Rain particles
      rainPoints.visible = isRaining;
      if (isRaining) {
        const fallSpeed = isHeavyRain ? 28 : 17;
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = rainPositions[i * 3 + 1] - fallSpeed * dt;
          if (y < 0) y = 26;
          rainPositions[i * 3 + 1] = y;
        }
        posAttr.needsUpdate = true;
        rainPoints.position.set(playerX, 0, playerZ);
      }
    },
    applyMappedRoadClearance(segments) {
      suppliedProps.applyRoadClearance(segments);
    },
    setV5BaseActive(active: boolean) {
      v5BaseActive = active;
      syntheticGroup.visible = !active;
      mainlandGround.visible = !active;
      islandGround.visible = !active;
      lagoonPlane.visible = !active;
      for (const rm of roadMeshes) rm.visible = !active;
      if (active) {
        for (const bg of buildingGroups) bg.visible = false;
        for (const hm of houseMeshes) hm.visible = false;
      }
    },
    dispose() {
      worldDisposed = true;
      suppliedProps.dispose();
      for (const m of houseMeshes) {
        scene.remove(m);
      }
      extraDisposables.forEach((d) => d.dispose());
    },
  };
}
