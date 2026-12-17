import * as THREE from 'three';
import { AABB2D, AraVehicleSpec, CityId, VehicleSpawnConfig, WeatherMode } from '../contracts/types';
import { CrowdVehicleObstacle } from '../sim/pedestrianCrowd';
import {
  resolveTrafficAraVehicleSpec,
  resolveVehicleHandlingProfileId,
} from '../sim/trafficAraSpecs';
import {
  CrossingPedestrianRef,
  getTrafficVehicleAABBs,
  seedTrafficCirculation,
  stepTrafficCirculation,
  TrafficCirculationState,
  TrafficObstacle,
  TrafficSignalPhase,
  TrafficVehicleAgent,
} from '../sim/trafficCirculation';
import { loadAraVehicleProp } from './araVehicleBridge';
import { createNormalizedModelInstance } from './assetModelLoader';
import { transitBodyForAsset } from './heritageMeshes';
import { attachAraVehicleToRig, attachStaticBodyMesh, createVehicleRig, VehicleVisualRig } from './vehicles';

interface VisualTrafficVehicle {
  agent: TrafficVehicleAgent;
  rig: VehicleVisualRig;
}

export interface TrafficManagerUpdateInput {
  timeOfDay: number;
  weather: WeatherMode;
  isNightOrDusk: boolean;
  playerX: number;
  playerZ: number;
  isPlayerOutdoors: boolean;
  playerVehicles: TrafficObstacle[];
  pedestrians: CrossingPedestrianRef[];
  dt: number;
}

/**
 * Disposes procedural meshes inside a traffic visual subtree while strictly
 * skipping cached Ara / GLB meshes tagged with `userData.sharedAssetMesh = true`.
 */
export function disposeTrafficSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj.userData?.sharedAssetMesh) return;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') {
          m.dispose();
        }
      }
    }
  });
}

/**
 * Manages 3D circulating ambient city traffic and synchronized north-intersection
 * signal lens indicators for Lagos, London, and Atlanta districts.
 *
 * Vehicles mount immediately with procedural fallback rigs for zero-latency
 * appearance and seamlessly upgrade to cached, cloned Ara 3D vehicle models.
 */
export class TrafficCirculationManager {
  public readonly group = new THREE.Group();
  private readonly cityId: CityId;
  private readonly contactShadowMap: THREE.Texture;
  private readonly isSoftwareGl: boolean;
  private readonly state: TrafficCirculationState;
  private readonly visuals = new Map<string, VisualTrafficVehicle>();
  private readonly nsSignalMats: {
    red: THREE.MeshStandardMaterial;
    amber: THREE.MeshStandardMaterial;
    green: THREE.MeshStandardMaterial;
  };
  private readonly ewSignalMats: {
    red: THREE.MeshStandardMaterial;
    amber: THREE.MeshStandardMaterial;
    green: THREE.MeshStandardMaterial;
  };
  private readonly signalGroup = new THREE.Group();
  private disposed = false;

  constructor(
    cityId: CityId,
    timeOfDay: number,
    weather: WeatherMode,
    contactShadowMap: THREE.Texture,
    isSoftwareGl = false,
  ) {
    this.cityId = cityId;
    this.contactShadowMap = contactShadowMap;
    this.isSoftwareGl = isSoftwareGl;
    this.group.name = `traffic:${cityId}`;

    this.nsSignalMats = {
      red: new THREE.MeshStandardMaterial({ color: 0x3a1010, emissive: 0xff2b2b, emissiveIntensity: 0.08, roughness: 0.25 }),
      amber: new THREE.MeshStandardMaterial({ color: 0x3b2c0a, emissive: 0xffb82e, emissiveIntensity: 0.08, roughness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: 0x0e3a1c, emissive: 0x22e368, emissiveIntensity: 1.6, roughness: 0.25 }),
    };
    this.ewSignalMats = {
      red: new THREE.MeshStandardMaterial({ color: 0x3a1010, emissive: 0xff2b2b, emissiveIntensity: 1.6, roughness: 0.25 }),
      amber: new THREE.MeshStandardMaterial({ color: 0x3b2c0a, emissive: 0xffb82e, emissiveIntensity: 0.08, roughness: 0.25 }),
      green: new THREE.MeshStandardMaterial({ color: 0x0e3a1c, emissive: 0x22e368, emissiveIntensity: 0.08, roughness: 0.25 }),
    };

    this.buildIntersectionSignalBeacons();
    this.group.add(this.signalGroup);

    this.state = seedTrafficCirculation(cityId, timeOfDay, weather);
    for (const agent of this.state.vehicles) {
      this.mountVehicleVisual(agent);
    }
    this.syncSignalLenses(this.state.signalPhase);
  }

  public get activeCount(): number {
    return this.state.vehicles.length;
  }

  public get hydratedAraCount(): number {
    let count = 0;
    for (const entry of this.visuals.values()) {
      if (entry.rig.hasAraModel) count++;
    }
    return count;
  }

  public get signalPhase(): TrafficSignalPhase {
    return this.state.signalPhase;
  }

  public getVehicles(): readonly TrafficVehicleAgent[] {
    return this.state.vehicles;
  }

  /**
   * Returns obstacle descriptors compatible with PedestrianCrowdManager so
   * crossing pedestrians yield cleanly to circulating city traffic.
   */
  public getCrowdObstacles(): CrowdVehicleObstacle[] {
    return this.state.vehicles.map((v) => ({
      x: v.x,
      z: v.z,
      heading: v.heading,
      speed: v.speed,
    }));
  }

  /**
   * Returns bounding boxes for player walking/driving collision avoidance.
   */
  public getCollisionAABBs(): AABB2D[] {
    return getTrafficVehicleAABBs(this.state.vehicles);
  }

  private buildIntersectionSignalBeacons(): void {
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x1b2028,
      roughness: 0.55,
      metalness: 0.45,
    });
    const lensGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const housingGeo = new THREE.BoxGeometry(0.32, 0.92, 0.26);

    const mountSignalHead = (
      x: number,
      z: number,
      rotY: number,
      mats: { red: THREE.MeshStandardMaterial; amber: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial },
    ) => {
      const head = new THREE.Group();
      head.position.set(x, 4.15, z);
      head.rotation.y = rotY;
      const box = new THREE.Mesh(housingGeo, housingMat);
      head.add(box);

      const redLens = new THREE.Mesh(lensGeo, mats.red);
      redLens.position.set(0, 0.28, 0.12);
      const amberLens = new THREE.Mesh(lensGeo, mats.amber);
      amberLens.position.set(0, 0, 0.12);
      const greenLens = new THREE.Mesh(lensGeo, mats.green);
      greenLens.position.set(0, -0.28, 0.12);

      head.add(redLens, amberLens, greenLens);
      this.signalGroup.add(head);
    };

    // North-south boulevard signal beacons facing southbound & northbound drivers
    mountSignalHead(-7.35, -23.4, 0, this.nsSignalMats);
    mountSignalHead(7.35, -23.4, 0, this.nsSignalMats);
    // East-west crossroad beacons facing crossroad traffic
    mountSignalHead(-7.35, -23.4, -Math.PI / 2, this.ewSignalMats);
    mountSignalHead(7.35, -23.4, Math.PI / 2, this.ewSignalMats);
  }

  private syncSignalLenses(phase: TrafficSignalPhase): void {
    const nsGreen = phase === 'ns_green';
    const nsYellow = phase === 'ns_yellow';
    const nsRed = !nsGreen && !nsYellow;

    const ewGreen = phase === 'ew_green';
    const ewYellow = phase === 'ew_yellow';
    const ewRed = !ewGreen && !ewYellow;

    this.nsSignalMats.green.emissiveIntensity = nsGreen ? 1.8 : 0.06;
    this.nsSignalMats.amber.emissiveIntensity = nsYellow ? 1.8 : 0.06;
    this.nsSignalMats.red.emissiveIntensity = nsRed ? 1.8 : 0.06;

    this.ewSignalMats.green.emissiveIntensity = ewGreen ? 1.8 : 0.06;
    this.ewSignalMats.amber.emissiveIntensity = ewYellow ? 1.8 : 0.06;
    this.ewSignalMats.red.emissiveIntensity = ewRed ? 1.8 : 0.06;
  }

  private mountVehicleVisual(agent: TrafficVehicleAgent): void {
    const araVehicle = resolveTrafficAraVehicleSpec(agent);
    const spawnConfig: VehicleSpawnConfig = {
      vehicleId: agent.id,
      assetId: agent.assetId,
      profileId: resolveVehicleHandlingProfileId(agent.assetId),
      displayName: agent.displayName,
      colorHex: agent.colorHex,
      accentHex: agent.accentHex,
      position: { x: agent.x, y: 0, z: agent.z },
      heading: agent.heading,
      ownershipStatus: 'city_transit',
      araVehicle,
    };

    // Mount procedural rig immediately as the zero-latency fallback
    const rig = createVehicleRig(spawnConfig, this.contactShadowMap);
    rig.root.position.set(agent.x, 0, agent.z);
    rig.root.rotation.y = agent.heading;
    const scale = 0.25 + 0.75 * agent.visibilityBlend;
    rig.root.scale.setScalar(scale);
    this.group.add(rig.root);

    const entry: VisualTrafficVehicle = { agent, rig };
    this.visuals.set(agent.id, entry);

    const transitBody = transitBodyForAsset(agent.assetId);
    if (transitBody) {
      void this.hydrateVehicleMesh(agent.id, entry, transitBody);
    } else {
      void this.hydrateVehicleAra(agent.id, entry, araVehicle);
    }
  }

  private async hydrateVehicleMesh(
    agentId: string,
    entry: VisualTrafficVehicle,
    spec: Parameters<typeof createNormalizedModelInstance>[0],
  ): Promise<void> {
    try {
      const mesh = await createNormalizedModelInstance(spec, this.isSoftwareGl);
      if (this.disposed || this.visuals.get(agentId) !== entry) return;
      attachStaticBodyMesh(entry.rig, mesh);
    } catch {
      // Keep the block chassis if the Lagos model fails to load.
    }
  }

  private async hydrateVehicleAra(
    agentId: string,
    entry: VisualTrafficVehicle,
    araSpec: AraVehicleSpec,
  ): Promise<void> {
    try {
      const loadedVeh = await loadAraVehicleProp(araSpec, this.isSoftwareGl);
      if (this.disposed || this.visuals.get(agentId) !== entry) {
        loadedVeh.dispose();
        return;
      }
      attachAraVehicleToRig(entry.rig, loadedVeh);
    } catch {
      // Keep the procedural fallback rig visible if Ara worker/CDN fails
    }
  }

  private unmountVehicleVisual(id: string): void {
    const entry = this.visuals.get(id);
    if (!entry) return;
    // Detach any cached Ara clone first without disposing shared prototype GPU buffers
    if (entry.rig.araVehicle) {
      entry.rig.araVehicle.dispose();
      entry.rig.araVehicle = null;
      entry.rig.hasAraModel = false;
    }
    if (entry.rig.root.parent) {
      entry.rig.root.parent.remove(entry.rig.root);
    }
    disposeTrafficSubtree(entry.rig.root);
    this.visuals.delete(id);
  }

  public update(input: TrafficManagerUpdateInput): void {
    if (this.disposed) return;

    const { spawned, despawnedIds, signalPhase } = stepTrafficCirculation(
      this.state,
      {
        cityId: this.cityId,
        timeOfDay: input.timeOfDay,
        weather: input.weather,
        playerX: input.playerX,
        playerZ: input.playerZ,
        isPlayerOutdoors: input.isPlayerOutdoors,
        playerVehicles: input.playerVehicles,
        pedestrians: input.pedestrians,
      },
      input.dt,
    );

    for (const id of despawnedIds) {
      this.unmountVehicleVisual(id);
    }
    for (const agent of spawned) {
      this.mountVehicleVisual(agent);
    }

    this.syncSignalLenses(signalPhase);

    const headlightIntensity = input.isNightOrDusk || input.weather === 'rain' ? 2.4 : 0.42;

    for (const agent of this.state.vehicles) {
      const entry = this.visuals.get(agent.id);
      if (!entry) continue;
      const { rig } = entry;

      rig.root.position.set(agent.x, 0, agent.z);
      rig.root.rotation.y = agent.heading;

      const scale = agent.visibilityBlend < 0.99 ? 0.2 + 0.8 * agent.visibilityBlend : 1.0;
      rig.root.scale.setScalar(scale);

      for (const w of rig.wheelSpinMeshes) {
        w.rotation.x = agent.wheelSpin;
      }

      rig.headlightMat.emissiveIntensity = headlightIntensity;
      rig.taillightMat.emissiveIntensity = agent.isBraking
        ? 2.6
        : input.isNightOrDusk
          ? 1.15
          : 0.35;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of [...this.visuals.keys()]) {
      this.unmountVehicleVisual(id);
    }
    this.visuals.clear();
    disposeTrafficSubtree(this.signalGroup);
    if (this.signalGroup.parent) {
      this.signalGroup.parent.remove(this.signalGroup);
    }
  }
}
