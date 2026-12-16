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
   * Progressively upgrades a few active crowd pedestrians with Ara 3D Gen models
   * in the background after the hero NPCs & vehicles have finished loading.
   */
  public async hydrateFeaturedCrowdAra(
    isSoftwareGl: boolean,
    isCancelled: () => boolean,
    maxUpgradeCount = 3,
  ): Promise<void> {
    let upgraded = 0;
    const candidates = this.state.agents.slice(0, maxUpgradeCount + 2);
    for (const agent of candidates) {
      if (this.disposed || isCancelled() || upgraded >= maxUpgradeCount) return;
      const entry = this.visuals.get(agent.id);
      if (!entry || entry.rig.araController || !agent.appearance.araPreset) continue;

      try {
        const controller = await loadAraCharacter(agent.appearance.araPreset, {
          role: 'npc',
          isSoftwareGl,
        });
        if (this.disposed || isCancelled() || !this.visuals.has(agent.id)) {
          controller.dispose();
          return;
        }
        attachAraController(entry.rig, controller);
        upgraded++;
      } catch {
        // Keep instant articulated human rig if Ara worker/CDN is busy
      }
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
