'use client';

import * as THREE from 'three';
import type { CoinState, CoinVisualTier } from '@/lib/games/coin-pusher/types';
import type { ProceduralTextureRegistry } from './textures';

export interface CoinTokenManager {
  group: THREE.Group;
  syncCoins: (coins: CoinState[]) => void;
  updateCoinTransform: (
    coinId: string,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    visible?: boolean,
  ) => void;
  syncPitDisplayCoins: (
    pitCoins: Array<{
      coinId: string;
      coinType: string;
      pointValue: number;
      visualTier: CoinVisualTier;
      position: { x: number; y: number; z: number };
      rotation: { x: number; y: number; z: number };
    }>,
  ) => void;
  spawnSparkBurst: (x: number, y: number, z: number, colorHex: number, count: number) => void;
  updateParticles: (dt: number) => void;
  dispose: () => void;
}

const RIM_COLORS: Record<CoinVisualTier, number> = {
  bronze: 0x9c5a27,
  silver: 0xcbd5e1,
  gold: 0xd4af37,
  emerald: 0xd4af37,
  royal: 0xd4af37,
};

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

/**
 * Manages realistic procedural 3D metallic CoinToken meshes with embossed denomination
 * CanvasTextures, beveled rim collars, shared geometries/materials, plus a zero-GC
 * InstancedMesh metallic spark ring buffer for peg hits & pit cascades.
 */
export function createCoinTokenManager(
  textures: ProceduralTextureRegistry,
  lowData: boolean,
): CoinTokenManager {
  const group = new THREE.Group();
  group.name = 'CoinTokensAndParticles';

  const activeMeshes = new Map<string, THREE.Group>();
  const pitMeshes = new Map<string, THREE.Group>();
  const materialCache = new Map<string, [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial]>();

  // Shared unit-radius coin geometry (scaled per coin's exact dimensions.radius & thickness)
  const segments = lowData ? 18 : 28;
  const unitBodyGeo = new THREE.CylinderGeometry(1, 1, 1, segments, 1, false);
  const unitBevelGeo = new THREE.TorusGeometry(0.95, 0.085, 6, segments);
  unitBevelGeo.rotateX(Math.PI / 2);

  const getMaterialsForCoin = (
    tier: CoinVisualTier,
    pointValue: number,
    denominationText?: string,
    materialCfg?: CoinState['material'],
  ): [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] => {
    const label = denominationText ?? String(pointValue);
    const key = `${tier}:${label}:${materialCfg?.primaryColor ?? ''}`;
    const cached = materialCache.get(key);
    if (cached) return cached;

    const { map, bumpMap } = textures.getCoinFaceTexture(tier, label, materialCfg);

    const faceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      bumpMap,
      bumpScale: 0.018,
      metalness: materialCfg?.metalness ?? (tier === 'gold' ? 0.94 : 0.88),
      roughness: materialCfg?.roughness ?? (tier === 'bronze' ? 0.28 : 0.2),
      emissive: materialCfg?.emissiveColor ? new THREE.Color(materialCfg.emissiveColor) : new THREE.Color(0x000000),
      emissiveIntensity: materialCfg?.emissiveIntensity ?? (tier === 'emerald' ? 0.3 : 0.05),
    });

    const rimMat = new THREE.MeshStandardMaterial({
      color: materialCfg?.rimColor ? new THREE.Color(materialCfg.rimColor) : new THREE.Color(RIM_COLORS[tier] ?? 0xd4af37),
      metalness: 0.94,
      roughness: 0.22,
      bumpMap: textures.brushedMetalBump,
      bumpScale: 0.01,
    });

    const pair: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [faceMat, rimMat];
    materialCache.set(key, pair);
    return pair;
  };

  const buildCoinGroup = (
    tier: CoinVisualTier,
    pointValue: number,
    radius: number,
    thickness: number,
    denominationText?: string,
    materialCfg?: CoinState['material'],
  ): THREE.Group => {
    const [faceMat, rimMat] = getMaterialsForCoin(tier, pointValue, denominationText, materialCfg);
    const coinGroup = new THREE.Group();

    // Multi-material cylinder: [side=rim, top=embossed face, bottom=embossed face]
    const body = new THREE.Mesh(unitBodyGeo, [rimMat, faceMat, faceMat]);
    body.scale.set(radius, thickness, radius);
    body.castShadow = !lowData;
    body.receiveShadow = true;
    coinGroup.add(body);

    // Top & bottom beveled rim collars for crisp metallic silhouette highlights
    const topRim = new THREE.Mesh(unitBevelGeo, rimMat);
    topRim.scale.set(radius, thickness * 1.4, radius);
    topRim.position.y = thickness * 0.44;
    coinGroup.add(topRim);

    if (!lowData) {
      const botRim = new THREE.Mesh(unitBevelGeo, rimMat);
      botRim.scale.set(radius, thickness * 1.4, radius);
      botRim.position.y = -thickness * 0.44;
      coinGroup.add(botRim);
    }

    return coinGroup;
  };

  // =========================================================================
  // ZERO-GC POOLED METALLIC SPARK PARTICLE RING BUFFER (InstancedMesh)
  // =========================================================================
  const maxParticles = lowData ? 24 : 72;
  const particleGeo = new THREE.OctahedronGeometry(0.032, 0);
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, maxParticles);
  particleMesh.frustumCulled = false;
  group.add(particleMesh);

  const pool: ParticleSlot[] = [];
  const _mat4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _color = new THREE.Color();

  for (let i = 0; i < maxParticles; i++) {
    pool.push({
      active: false,
      life: 0,
      maxLife: 0.4,
      px: 0,
      py: -20,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0,
    });
    _mat4.makeScale(0, 0, 0);
    particleMesh.setMatrixAt(i, _mat4);
    particleMesh.setColorAt(i, _color.setHex(0xfde68a));
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  let particleCursor = 0;

  return {
    group,
    syncCoins: (coins) => {
      const incomingIds = new Set<string>();
      for (const coin of coins) {
        incomingIds.add(coin.coinId);
        let mesh = activeMeshes.get(coin.coinId);
        if (!mesh) {
          mesh = buildCoinGroup(
            coin.visualTier,
            coin.pointValue,
            coin.dimensions.radius,
            coin.dimensions.thickness,
            coin.denominationText,
            coin.material,
          );
          mesh.userData.coinId = coin.coinId;
          activeMeshes.set(coin.coinId, mesh);
          group.add(mesh);
        }
        mesh.position.set(coin.position.x, coin.position.y, coin.position.z);
        mesh.rotation.set(coin.rotation.x, coin.rotation.y, coin.rotation.z);
        mesh.visible = coin.physicsState !== 'queued';
      }

      for (const [id, mesh] of activeMeshes.entries()) {
        if (!incomingIds.has(id)) {
          group.remove(mesh);
          activeMeshes.delete(id);
        }
      }
    },
    updateCoinTransform: (coinId, x, y, z, rx, ry, rz, visible = true) => {
      const mesh = activeMeshes.get(coinId);
      if (!mesh) return;
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.visible = visible;
    },
    syncPitDisplayCoins: (pitCoins) => {
      const incomingIds = new Set<string>();
      for (const pc of pitCoins) {
        incomingIds.add(pc.coinId);
        let mesh = pitMeshes.get(pc.coinId);
        if (!mesh) {
          const rad = pc.visualTier === 'emerald' ? 0.236 : pc.visualTier === 'gold' ? 0.224 : 0.208;
          mesh = buildCoinGroup(pc.visualTier, pc.pointValue, rad, 0.056);
          pitMeshes.set(pc.coinId, mesh);
          group.add(mesh);
        }
        mesh.position.set(pc.position.x, pc.position.y, pc.position.z);
        mesh.rotation.set(pc.rotation.x, pc.rotation.y, pc.rotation.z);
        mesh.visible = true;
      }

      for (const [id, mesh] of pitMeshes.entries()) {
        if (!incomingIds.has(id)) {
          group.remove(mesh);
          pitMeshes.delete(id);
        }
      }
    },
    spawnSparkBurst: (x, y, z, colorHex, count) => {
      const spawnCount = lowData ? Math.min(3, count) : Math.min(14, count);
      _color.setHex(colorHex);
      for (let i = 0; i < spawnCount; i++) {
        const slot = pool[particleCursor];
        particleCursor = (particleCursor + 1) % maxParticles;
        const angle = (i / Math.max(1, spawnCount)) * Math.PI * 2 + (particleCursor % 7) * 0.4;
        const speed = 1.1 + ((i * 37) % 10) * 0.16;
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 0.34 + ((i * 19) % 10) * 0.025;
        slot.px = x;
        slot.py = y;
        slot.pz = z;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = 1.4 + ((i * 13) % 10) * 0.18;
        slot.vz = Math.sin(angle) * speed * 0.8 + 0.45;
        slot.scale = 0.8 + ((i * 23) % 10) * 0.06;
        particleMesh.setColorAt(particleCursor === 0 ? maxParticles - 1 : particleCursor - 1, _color);
      }
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    },
    updateParticles: (dt) => {
      let dirty = false;
      for (let i = 0; i < maxParticles; i++) {
        const p = pool[i];
        if (!p.active) continue;
        dirty = true;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          _mat4.makeScale(0, 0, 0);
          particleMesh.setMatrixAt(i, _mat4);
          continue;
        }
        p.vy -= 7.8 * dt;
        p.px += p.vx * dt;
        p.py += p.vy * dt;
        p.pz += p.vz * dt;
        const remain = 1 - p.life / p.maxLife;
        const s = p.scale * remain;
        _pos.set(p.px, p.py, p.pz);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        particleMesh.setMatrixAt(i, _mat4);
      }
      if (dirty) {
        particleMesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose: () => {
      unitBodyGeo.dispose();
      unitBevelGeo.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      for (const [m1, m2] of materialCache.values()) {
        m1.dispose();
        m2.dispose();
      }
      materialCache.clear();
      activeMeshes.clear();
      pitMeshes.clear();
    },
  };
}
