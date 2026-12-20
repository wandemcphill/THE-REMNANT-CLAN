/**
 * TRC Runtime Asset Health & Telemetry Store.
 *
 * Tracks real runtime loading, geometry/skeleton/clip validation, fallback usage,
 * and errors across all TRC asset-backed games. Exposed for automated browser
 * audits and admin diagnostics ONLY — never rendered to ordinary players in
 * production UI.
 */

import * as THREE from 'three';

export type RuntimeAssetLoadStatus = 'loading' | 'loaded' | 'fallback' | 'failed';

export type RuntimeAssetLoaderType =
  | 'GLTFLoader'
  | 'FBXLoader'
  | 'Ara3DRuntime'
  | 'Image'
  | 'Audio'
  | 'GodotPCK'
  | 'Procedural';

export interface RuntimeObject3DMetrics {
  meshCount: number;
  vertexCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  materialCount: number;
  textureCount: number;
  animationClips: string[];
  boundingBox: { x: number; y: number; z: number } | null;
  isDegenerate: boolean;
}

export interface RuntimeAssetHealthRecord {
  game: string;
  scene: string;
  assetId: string;
  expectedUrl: string;
  actualUrl: string | null;
  status: RuntimeAssetLoadStatus;
  loaderType: RuntimeAssetLoaderType;
  meshCount: number;
  vertexCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  animationClips: string[];
  materialCount: number;
  textureCount: number;
  boundingBox: { x: number; y: number; z: number } | null;
  fallbackUsed: string | null;
  errorReason: string | null;
  httpStatus: number | null;
  required: boolean;
  updatedAt: string;
}

const records = new Map<string, RuntimeAssetHealthRecord>();

function recordKey(game: string, scene: string, assetId: string): string {
  return `${game}::${scene}::${assetId}`;
}

export function inspectObject3DAssetMetrics(
  root: THREE.Object3D,
  clips: readonly THREE.AnimationClip[] = [],
): RuntimeObject3DMetrics {
  let meshCount = 0;
  let vertexCount = 0;
  let skinnedMeshCount = 0;
  const boneIds = new Set<string>();
  const materialIds = new Set<string>();
  const textureIds = new Set<string>();

  const textureFields = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'alphaMap',
  ] as const;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneIds.add(obj.uuid);
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    const pos = mesh.geometry?.attributes?.position;
    if (pos) vertexCount += pos.count;

    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount += 1;
      const skel = (mesh as THREE.SkinnedMesh).skeleton;
      if (skel) {
        for (const b of skel.bones) boneIds.add(b.uuid);
      }
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      materialIds.add(m.uuid);
      const rec = m as unknown as Record<string, unknown>;
      for (const field of textureFields) {
        const tex = rec[field] as THREE.Texture | undefined;
        if (tex && tex.isTexture) textureIds.add(tex.uuid);
      }
    }
  });

  let boundingBox: { x: number; y: number; z: number } | null = null;
  try {
    const box = new THREE.Box3().setFromObject(root);
    if (
      Number.isFinite(box.min.x) &&
      Number.isFinite(box.max.x) &&
      Number.isFinite(box.min.y) &&
      Number.isFinite(box.max.y) &&
      Number.isFinite(box.min.z) &&
      Number.isFinite(box.max.z)
    ) {
      const size = box.getSize(new THREE.Vector3());
      boundingBox = {
        x: +size.x.toFixed(3),
        y: +size.y.toFixed(3),
        z: +size.z.toFixed(3),
      };
    }
  } catch {
    boundingBox = null;
  }

  const maxDim = boundingBox ? Math.max(boundingBox.x, boundingBox.y, boundingBox.z) : 0;
  const isDegenerate = meshCount === 0 || vertexCount === 0 || maxDim < 0.001;

  return {
    meshCount,
    vertexCount,
    skinnedMeshCount,
    boneCount: boneIds.size,
    materialCount: materialIds.size,
    textureCount: textureIds.size,
    animationClips: clips.map((c) => c.name),
    boundingBox,
    isDegenerate,
  };
}

export function extractHttpStatusFromError(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as Record<string, unknown>;
  if (typeof e.status === 'number') return e.status;
  if (e.target && typeof e.target === 'object') {
    const t = e.target as Record<string, unknown>;
    if (typeof t.status === 'number' && t.status > 0) return t.status;
  }
  const msg = e instanceof Error ? e.message : String(err);
  const match = msg.match(/\b(404|403|401|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

export function reportAssetHealth(
  input: Omit<RuntimeAssetHealthRecord, 'updatedAt'> & { updatedAt?: string },
): RuntimeAssetHealthRecord {
  const rec: RuntimeAssetHealthRecord = {
    ...input,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  };
  records.set(recordKey(rec.game, rec.scene, rec.assetId), rec);

  if (rec.status === 'failed' || (rec.status === 'fallback' && rec.required)) {
    console.warn(
      `[TRC AssetHealth] ${rec.game}/${rec.scene} ${rec.assetId} (${rec.status}): expected=${rec.expectedUrl} actual=${rec.actualUrl ?? 'none'} fallback=${rec.fallbackUsed ?? 'none'} error=${rec.errorReason ?? 'none'}`,
    );
  }

  syncWindowDiagnosticHook();
  return rec;
}

export function getAssetHealthSnapshot(): RuntimeAssetHealthRecord[] {
  return Array.from(records.values());
}

export function getAssetHealthForGame(game: string): RuntimeAssetHealthRecord[] {
  return Array.from(records.values()).filter((r) => r.game === game);
}

export function clearAssetHealth(game?: string): void {
  if (!game) {
    records.clear();
  } else {
    for (const [k, v] of records.entries()) {
      if (v.game === game) records.delete(k);
    }
  }
  syncWindowDiagnosticHook();
}

export interface TrcRuntimeHealthApi {
  getSnapshot: () => RuntimeAssetHealthRecord[];
  getForGame: (game: string) => RuntimeAssetHealthRecord[];
  getSummary: () => {
    total: number;
    loaded: number;
    fallback: number;
    failed: number;
    loading: number;
  };
}

function syncWindowDiagnosticHook(): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as { __TRC_ASSET_HEALTH__?: TrcRuntimeHealthApi };
  if (!win.__TRC_ASSET_HEALTH__) {
    win.__TRC_ASSET_HEALTH__ = {
      getSnapshot: () => getAssetHealthSnapshot(),
      getForGame: (game: string) => getAssetHealthForGame(game),
      getSummary: () => {
        const all = getAssetHealthSnapshot();
        return {
          total: all.length,
          loaded: all.filter((r) => r.status === 'loaded').length,
          fallback: all.filter((r) => r.status === 'fallback').length,
          failed: all.filter((r) => r.status === 'failed').length,
          loading: all.filter((r) => r.status === 'loading').length,
        };
      },
    };
  }
}

if (typeof window !== 'undefined') {
  syncWindowDiagnosticHook();
}
