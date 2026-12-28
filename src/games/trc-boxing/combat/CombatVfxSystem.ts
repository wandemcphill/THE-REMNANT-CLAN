import * as THREE from "three";

export type ImpactVfxKind = "light" | "heavy" | "counter" | "blocked" | "body" | "knockdown";

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  gravity: number;
  color: THREE.Color;
}

interface RingFlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  maxScale: number;
}

/**
 * Zero-GC pooled Three.js combat VFX system:
 *  - Sweat & moisture droplets spraying along punch impact trajectory
 *  - Directional shock rings & flash sparks (white/gold/crimson/cyan-guard)
 *  - Canvas dust puffs on footwork pivots & knockdowns
 *  - Subtle glove motion trail on explosive strikes
 */
export class CombatVfxSystem {
  readonly group = new THREE.Group();
  private readonly maxParticles: number;
  private readonly particles: ParticleSlot[] = [];
  private readonly instancedMesh: THREE.InstancedMesh;
  private readonly geo: THREE.IcosahedronGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly flashes: RingFlash[] = [];
  private readonly flashGeo: THREE.RingGeometry;
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;

  constructor(maxParticles = 84) {
    this.group.name = "boxing_combat_vfx";
    this.maxParticles = Math.max(16, maxParticles);

    this.geo = new THREE.IcosahedronGeometry(0.013, 0);
    this.mat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.instancedMesh = new THREE.InstancedMesh(this.geo, this.mat, this.maxParticles);
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.instancedMesh.frustumCulled = false;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -50, 0),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.4,
        size: 1,
        gravity: 9.2,
        color: new THREE.Color("#ffffff"),
      });
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.instancedMesh.setMatrixAt(i, this.dummy.matrix);
      this.instancedMesh.setColorAt(i, new THREE.Color("#ffffff"));
    }
    this.instancedMesh.instanceMatrix.needsUpdate = true;
    if (this.instancedMesh.instanceColor) this.instancedMesh.instanceColor.needsUpdate = true;
    this.group.add(this.instancedMesh);

    this.flashGeo = new THREE.RingGeometry(0.06, 0.14, 18);
  }

  private allocParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    life: number,
    size: number,
    gravity: number,
    hex: string,
  ): void {
    const slot = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxParticles;
    slot.active = true;
    slot.pos.copy(origin);
    slot.vel.copy(vel);
    slot.age = 0;
    slot.life = life;
    slot.size = size;
    slot.gravity = gravity;
    slot.color.set(hex);
    this.instancedMesh.setColorAt(
      (this.cursor - 1 + this.maxParticles) % this.maxParticles,
      slot.color,
    );
    if (this.instancedMesh.instanceColor) this.instancedMesh.instanceColor.needsUpdate = true;
  }

  spawnImpact(
    kind: ImpactVfxKind,
    worldPos: THREE.Vector3,
    punchDir: THREE.Vector3,
    cameraPos: THREE.Vector3,
  ): void {
    const dir = punchDir.clone().normalize();
    const count =
      kind === "knockdown"
        ? 26
        : kind === "counter" || kind === "heavy"
          ? 18
          : kind === "blocked"
            ? 10
            : 11;

    const palette =
      kind === "counter"
        ? ["#fef08a", "#facc15", "#ffffff"]
        : kind === "knockdown"
          ? ["#ef4444", "#f59e0b", "#fef9c3", "#e2e8f0"]
          : kind === "heavy"
            ? ["#f8fafc", "#e0f2fe", "#fbbf24"]
            : kind === "blocked"
              ? ["#93c5fd", "#e0f2fe", "#ffffff"]
              : ["#e0f2fe", "#f8fafc", "#bae6fd"];

    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const spread = kind === "blocked" ? 1.8 : 1.35;
      const spd = (kind === "heavy" || kind === "knockdown" ? 2.6 : 1.7) + Math.random() * 2.1;
      v.set(
        dir.x * spd + (Math.random() - 0.5) * spread * 2.0,
        0.75 + Math.random() * 1.9,
        dir.z * spd + (Math.random() - 0.5) * spread * 2.0,
      );
      this.allocParticle(
        worldPos,
        v,
        0.24 + Math.random() * 0.28,
        kind === "knockdown" ? 1.25 : kind === "blocked" ? 0.85 : 0.7 + Math.random() * 0.65,
        kind === "blocked" ? 3.5 : 8.5,
        palette[i % palette.length],
      );
    }

    // Expanding impact shock-ring facing camera
    if (this.flashes.length < 6) {
      const flashColor =
        kind === "counter"
          ? "#facc15"
          : kind === "knockdown"
            ? "#ef4444"
            : kind === "heavy"
              ? "#fbbf24"
              : kind === "blocked"
                ? "#60a5fa"
                : "#f8fafc";
      const mat = new THREE.MeshBasicMaterial({
        color: flashColor,
        transparent: true,
        opacity: kind === "blocked" ? 0.55 : 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.flashGeo, mat);
      mesh.position.copy(worldPos);
      mesh.lookAt(cameraPos);
      mesh.scale.setScalar(0.35);
      this.group.add(mesh);
      this.flashes.push({
        mesh,
        mat,
        age: 0,
        life: kind === "knockdown" ? 0.36 : 0.2,
        maxScale: kind === "knockdown" ? 4.2 : kind === "heavy" || kind === "counter" ? 2.9 : 1.9,
      });
    }
  }

  spawnCanvasDust(worldPos: THREE.Vector3, intensity = 1.0): void {
    const count = Math.round(5 + intensity * 6);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = (0.45 + Math.random() * 0.85) * intensity;
      v.set(Math.cos(ang) * spd, 0.35 + Math.random() * 0.45, Math.sin(ang) * spd);
      this.allocParticle(worldPos, v, 0.32 + Math.random() * 0.22, 1.35, 1.8, "#cbd5e1");
    }
  }

  spawnGloveTrail(worldPos: THREE.Vector3, hex: string): void {
    this.allocParticle(
      worldPos,
      new THREE.Vector3(0, 0.08, 0),
      0.13,
      1.65,
      0.0,
      hex,
    );
  }

  update(dt: number, cameraPos: THREE.Vector3): void {
    let dirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.instancedMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const frac = 1 - p.age / p.life;
      this.dummy.position.copy(p.pos);
      if (p.vel.lengthSq() > 0.05) {
        // Stretch droplets lightly along flight direction so impacts look crisp instead of boxy confetti
        const sBase = Math.max(0.08, p.size * frac);
        const dirLen = Math.min(2.3, 1 + p.vel.length() * 0.25);
        this.dummy.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
        this.dummy.scale.set(sBase * 0.72, sBase * 0.72, sBase * dirLen);
      } else {
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(Math.max(0.08, p.size * frac));
      }
      this.dummy.updateMatrix();
      this.instancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) {
      this.instancedMesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      if (f.age >= f.life) {
        this.group.remove(f.mesh);
        f.mat.dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const u = f.age / f.life;
      f.mesh.scale.setScalar(0.35 + u * f.maxScale);
      f.mesh.lookAt(cameraPos);
      f.mat.opacity = (1 - u) * 0.8;
    }
  }

  dispose(): void {
    for (const f of this.flashes) {
      this.group.remove(f.mesh);
      f.mat.dispose();
    }
    this.flashes.length = 0;
    this.geo.dispose();
    this.mat.dispose();
    this.flashGeo.dispose();
  }
}
