import * as THREE from "three";

export type BoxingImpactKind = "blocked" | "light" | "heavy" | "knockdown";

export interface BoxingImpactVisualProfile {
  color: number;
  durationSec: number;
  ringScale: number;
  sparkSpeed: number;
}

const IMPACT_VISUAL_PROFILES: Record<BoxingImpactKind, BoxingImpactVisualProfile> = {
  blocked: { color: 0x7dd3fc, durationSec: 0.2, ringScale: 1.35, sparkSpeed: 0.38 },
  light: { color: 0xfef3c7, durationSec: 0.22, ringScale: 1.5, sparkSpeed: 0.48 },
  heavy: { color: 0xfbbf24, durationSec: 0.34, ringScale: 2.15, sparkSpeed: 0.78 },
  knockdown: { color: 0xffd166, durationSec: 0.46, ringScale: 2.8, sparkSpeed: 1.05 },
};

export function resolveImpactVisualProfile(kind: BoxingImpactKind): BoxingImpactVisualProfile {
  return IMPACT_VISUAL_PROFILES[kind];
}

interface ImpactSlot {
  group: THREE.Group;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  flash: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  sparkPositions: Float32Array;
  sparkVelocities: Float32Array;
  ageSec: number;
  durationSec: number;
  profile: BoxingImpactVisualProfile;
  active: boolean;
}

/**
 * Small fixed pool of camera-facing impact bursts. Geometry/materials are
 * allocated once per arena, then reused so repeated punches do not create
 * unbounded scene objects or GPU resources.
 */
export class BoxingImpactEffects {
  private readonly slots: ImpactSlot[] = [];
  private nextSlot = 0;

  constructor(
    private readonly scene: THREE.Scene,
    capacity = 7,
  ) {
    const safeCapacity = Math.max(1, Math.floor(capacity));
    for (let index = 0; index < safeCapacity; index += 1) {
      const group = new THREE.Group();
      group.visible = false;

      const ringMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.12, 24), ringMaterial);
      ring.renderOrder = 30;

      const flashMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const flash = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), flashMaterial);
      flash.renderOrder = 31;

      const sparkPositions = new Float32Array(12 * 3);
      const sparkVelocities = new Float32Array(12 * 3);
      const sparkGeometry = new THREE.BufferGeometry();
      sparkGeometry.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
      const sparkMaterial = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.055,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
      sparks.renderOrder = 32;

      group.add(ring, flash, sparks);
      scene.add(group);
      this.slots.push({
        group,
        ring,
        flash,
        sparks,
        sparkPositions,
        sparkVelocities,
        ageSec: 0,
        durationSec: 0,
        profile: IMPACT_VISUAL_PROFILES.light,
        active: false,
      });
    }
  }

  trigger(position: THREE.Vector3, kind: BoxingImpactKind): void {
    const slot = this.slots[this.nextSlot];
    this.nextSlot = (this.nextSlot + 1) % this.slots.length;
    const profile = resolveImpactVisualProfile(kind);

    slot.profile = profile;
    slot.ageSec = 0;
    slot.durationSec = profile.durationSec;
    slot.active = true;
    slot.group.visible = true;
    slot.group.position.copy(position);

    slot.ring.material.color.setHex(profile.color);
    slot.flash.material.color.setHex(profile.color);
    slot.sparks.material.color.setHex(profile.color);
    slot.ring.material.opacity = 0.88;
    slot.flash.material.opacity = 0.6;
    slot.sparks.material.opacity = 0.95;
    slot.ring.scale.setScalar(0.55);
    slot.flash.scale.setScalar(0.25);

    for (let particle = 0; particle < 12; particle += 1) {
      const offset = particle * 3;
      const angle = (particle / 12) * Math.PI * 2;
      const spread = particle % 3 === 0 ? 1 : 0.78;
      slot.sparkVelocities[offset] = Math.cos(angle) * profile.sparkSpeed * spread;
      slot.sparkVelocities[offset + 1] = Math.sin(angle) * profile.sparkSpeed * spread;
      slot.sparkVelocities[offset + 2] = particle % 2 === 0 ? 0.035 : -0.035;
      slot.sparkPositions[offset] = 0;
      slot.sparkPositions[offset + 1] = 0;
      slot.sparkPositions[offset + 2] = 0;
    }

    const positionAttribute = slot.sparks.geometry.getAttribute("position");
    positionAttribute.needsUpdate = true;
  }

  update(dtSec: number, camera: THREE.Camera): void {
    const dt = Math.max(0, Math.min(0.05, dtSec));
    for (const slot of this.slots) {
      if (!slot.active) continue;

      slot.ageSec += dt;
      const progress = Math.min(1, slot.ageSec / slot.durationSec);
      const eased = progress * (2 - progress);
      const remaining = 1 - progress;

      slot.group.quaternion.copy(camera.quaternion);
      slot.ring.scale.setScalar(0.55 + eased * slot.profile.ringScale);
      slot.ring.material.opacity = Math.pow(remaining, 1.2) * 0.88;

      const flashPulse = Math.sin(progress * Math.PI);
      slot.flash.scale.setScalar(0.25 + flashPulse * 1.15);
      slot.flash.material.opacity = flashPulse * 0.62;

      for (let particle = 0; particle < 12; particle += 1) {
        const offset = particle * 3;
        const travel = progress * 0.42;
        slot.sparkPositions[offset] = slot.sparkVelocities[offset] * travel;
        slot.sparkPositions[offset + 1] = slot.sparkVelocities[offset + 1] * travel;
        slot.sparkPositions[offset + 2] = slot.sparkVelocities[offset + 2] * travel;
      }
      const positionAttribute = slot.sparks.geometry.getAttribute("position");
      positionAttribute.needsUpdate = true;
      slot.sparks.material.opacity = remaining * 0.95;

      if (progress >= 1) {
        slot.active = false;
        slot.group.visible = false;
      }
    }
  }

  dispose(): void {
    for (const slot of this.slots) {
      this.scene.remove(slot.group);
      slot.ring.geometry.dispose();
      slot.ring.material.dispose();
      slot.flash.geometry.dispose();
      slot.flash.material.dispose();
      slot.sparks.geometry.dispose();
      slot.sparks.material.dispose();
    }
    this.slots.length = 0;
  }
}
