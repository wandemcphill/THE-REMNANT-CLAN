import * as THREE from 'three';
import {
  AABB2D,
  CharacterPose,
  CityId,
  InteractablePoint,
  WeatherMode,
} from '../contracts/types';
import {
  CrowdVehicleObstacle,
  PedestrianAgent,
  PedestrianCrowdState,
  seedInitialCrowd,
  stepPedestrianCrowd,
} from '../sim/pedestrianCrowd';
import { loadAraCharacter } from './araCharacterBridge';
import { reportAssetHealth } from '@/lib/assets/runtimeAssetHealth';
import {
  animateHumanRig,
  ArticulatedHumanRig,
  attachAraController,
  createArticulatedHuman,
  disposeHumanRig,
} from './humanCharacter';

const _lookScratch = new THREE.Vector3();

interface VisualPedestrian {
  agent: PedestrianAgent;
  rig: ArticulatedHumanRig;
}

export interface PedestrianManagerUpdateInput {
  timeOfDay: number;
  weather: WeatherMode;
  playerX: number;
  playerY: number;
  playerZ: number;
  isPlayingOutdoors: boolean;
  colliders: AABB2D[];
  vehicles: CrowdVehicleObstacle[];
  elapsed: number;
  dt: number;
}

/**
 * Manages the 3D articulated rigs, progressive Ara 3D upgrades, and dynamic
 * spawn/despawn lifecycle for wandering sidewalk pedestrians in a city district.
 */
export class PedestrianCrowdManager {
  public readonly group = new THREE.Group();
  private readonly cityId: CityId;
  private readonly contactShadowMap: THREE.Texture;
  private readonly state: PedestrianCrowdState;
  private readonly visuals = new Map<string, VisualPedestrian>();
  private disposed = false;
  private araBudget = 0;
  private araUpgraded = 0;
  private araSoftwareGl = false;
  private araPumping = false;
  private readonly araFailed = new Set<string>();
  private araCancel: () => boolean = () => true;

  constructor(
    cityId: CityId,
    timeOfDay: number,
    weather: WeatherMode,
    colliders: AABB2D[],
    playerX: number,
    playerZ: number,
    contactShadowMap: THREE.Texture,
  ) {
    this.cityId = cityId;
    this.contactShadowMap = contactShadowMap;
    this.group.name = `crowd:${cityId}`;

    this.state = seedInitialCrowd(cityId, timeOfDay, weather, colliders, playerX, playerZ);
    for (const agent of this.state.agents) {
      this.mountAgentVisual(agent);
    }
  }

  public get activeCount(): number {
    return this.state.agents.length;
  }

  public get targetCount(): number {
    return this.state.targetCount;
  }

  public getAgents(): readonly PedestrianAgent[] {
    return this.state.agents;
  }

  public getHydrationStats(): { loaded: number; total: number } {
    let loaded = 0;
    for (const entry of this.visuals.values()) {
      if (entry.rig.araController) loaded += 1;
    }
    return { loaded, total: this.visuals.size };
  }

  private mountAgentVisual(agent: PedestrianAgent): void {
    const rig = createArticulatedHuman(
      {
        skinTone: agent.appearance.skinTone,
        hairColor: agent.appearance.hairColor,
        hairStyle: agent.appearance.hairStyle,
        topColor: agent.appearance.topColor,
        bottomColor: agent.appearance.bottomColor,
        shoeColor: agent.appearance.shoeColor,
      },
      this.contactShadowMap,
    );
    rig.root.name = agent.id;
    rig.root.position.set(agent.x, agent.y, agent.z);
    rig.root.rotation.y = agent.heading;
    const s = agent.appearance.heightScale * Math.max(0.05, agent.visibilityBlend);
    rig.root.scale.setScalar(s);
    this.group.add(rig.root);
    this.visuals.set(agent.id, { agent, rig });
  }

  private unmountAgentVisual(agentId: string): void {
    const entry = this.visuals.get(agentId);
    if (!entry) return;
    if (entry.rig.araController) this.araUpgraded = Math.max(0, this.araUpgraded - 1);
    if (entry.rig.root.parent) {
      entry.rig.root.parent.remove(entry.rig.root);
    }
    disposeHumanRig(entry.rig);
    this.visuals.delete(agentId);
  }

  public update(input: PedestrianManagerUpdateInput): void {
    if (this.disposed) return;

    const { spawned, despawnedIds } = stepPedestrianCrowd(
      this.state,
      {
        cityId: this.cityId,
        timeOfDay: input.timeOfDay,
        weather: input.weather,
        playerX: input.playerX,
        playerZ: input.playerZ,
        colliders: input.colliders,
        vehicles: input.vehicles,
      },
      input.dt,
    );

    for (const id of despawnedIds) {
      this.unmountAgentVisual(id);
    }
    for (const agent of spawned) {
      this.mountAgentVisual(agent);
    }
    if ((spawned.length > 0 || despawnedIds.length > 0) && this.araBudget > 0) {
      void this.pumpAra();
    }

    for (const agent of this.state.agents) {
      const entry = this.visuals.get(agent.id);
      if (!entry) continue;
      const { rig } = entry;

      rig.root.position.set(agent.x, agent.y, agent.z);
      rig.root.rotation.y = agent.heading;

      // Smooth fade/scale at boulevard spawn/despawn edges
      const blendScale =
        agent.visibilityBlend < 0.99
          ? 0.25 + 0.75 * agent.visibilityBlend
          : 1.0;
      rig.root.scale.setScalar(agent.appearance.heightScale * blendScale);

      const distToPlayer = Math.hypot(input.playerX - agent.x, input.playerZ - agent.z);
      const lookTarget =
        input.isPlayingOutdoors && distToPlayer < 4.2
          ? _lookScratch.set(input.playerX, input.playerY + 1.55, input.playerZ)
          : null;

      let pose: CharacterPose = 'idle';
      if (agent.greetWaveTimer > 0) {
        pose = 'wave';
      } else if (agent.speed > 0.22) {
        pose = 'walk';
      } else if (agent.aiState === 'pausing') {
        pose = 'idle';
      }

      animateHumanRig(rig, pose, agent.speed, input.elapsed, input.dt, lookTarget);
    }
  }

  /**
   * Builds greetable interaction points for nearby wandering pedestrians so
   * the player can press [E] to exchange greetings with anyone on the street.
   */
  public getInteractables(): InteractablePoint[] {
    return this.state.agents.map((agent) => ({
      interactionId: `japa:${this.cityId}:${agent.id}:greet`,
      type: 'greet_npc' as const,
      label: `${agent.displayName} (Passerby)`,
      actionVerb: 'Greet',
      position: { x: agent.x, y: agent.y, z: agent.z },
      radius: 2.35,
      targetId: agent.id,
      metadata: {
        greetingLine: agent.greetingLine,
      },
    }));
  }

  public triggerGreet(agentId: string): boolean {
    const agent = this.state.agents.find((a) => a.id === agentId);
    if (!agent) return false;
    agent.greetWaveTimer = 2.4;
    return true;
  }

  /**
   * Upgrades ALL visible sidewalk pedestrians to git-tracked, PBR-textured,
   * SkeletonUtils-cloned local Nigerian/Ara3D rigged GLBs (zero CDN latency,
   * no software-WebGL primitive downgrade).
   */
  public requestAraCrowd(isSoftwareGl: boolean, budget: number, isCancelled: () => boolean): void {
    this.araSoftwareGl = isSoftwareGl;
    this.araBudget = Math.max(budget, this.state.agents.length);
    this.araCancel = isCancelled;
    void this.pumpAra();
  }

  private async pumpAra(): Promise<void> {
    if (this.araPumping || this.disposed) return;
    this.araPumping = true;
    try {
      while (!this.disposed && !this.araCancel() && this.araUpgraded < Math.max(this.araBudget, this.state.agents.length)) {
        const candidates = this.state.agents.filter((candidate) => {
          const entry = this.visuals.get(candidate.id);
          return (
            entry &&
            !entry.rig.araController &&
            entry.rig.root.userData.araPending !== true &&
            !this.araFailed.has(candidate.id)
          );
        });
        if (candidates.length === 0) break;

        // Upgrade in small parallel batches using cached local rigged GLBs (SkeletonUtils.clone)
        const batch = candidates.slice(0, this.araSoftwareGl ? 3 : 6);
        await Promise.all(
          batch.map(async (agent) => {
            const entry = this.visuals.get(agent.id);
            if (!entry) return;
            const preset = agent.appearance.araPreset || agent.displayName;
            entry.rig.root.userData.araPending = true;
            try {
              const controller = await loadAraCharacter(preset, {
                role: 'npc',
                isSoftwareGl: this.araSoftwareGl,
                preferLocal: true,
                seed: `${this.cityId}:${agent.id}:${preset}`,
              });
              const stillHere = this.visuals.get(agent.id);
              if (this.disposed || this.araCancel() || !stillHere || stillHere.rig !== entry.rig) {
                controller.dispose();
                // Do NOT abort the entire loop when one pedestrian despawns mid-build!
                return;
              }
              attachAraController(entry.rig, controller);
              this.araUpgraded += 1;
            } catch (err) {
              this.araFailed.add(agent.id);
              reportAssetHealth({
                game: 'japa',
                scene: 'pedestrians',
                assetId: `pedestrian:${agent.id}`,
                expectedUrl: `local_character:${preset}`,
                actualUrl: null,
                status: 'failed',
                loaderType: 'GLTFLoader',
                meshCount: 0,
                vertexCount: 0,
                skinnedMeshCount: 0,
                boneCount: 0,
                animationClips: [],
                materialCount: 0,
                textureCount: 0,
                boundingBox: null,
                fallbackUsed: 'primitive_rig_error',
                errorReason: err instanceof Error ? err.message : String(err),
                httpStatus: null,
                required: true,
              });
            } finally {
              const current = this.visuals.get(agent.id);
              if (current) current.rig.root.userData.araPending = false;
            }
          }),
        );
      }
    } finally {
      this.araPumping = false;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const id of [...this.visuals.keys()]) {
      this.unmountAgentVisual(id);
    }
    this.visuals.clear();
  }
}
