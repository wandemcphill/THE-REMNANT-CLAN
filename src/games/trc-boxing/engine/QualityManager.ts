import * as THREE from "three";

export type QualityTier = "low" | "medium" | "high";

export interface QualityPreset {
  tier: QualityTier;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  maxLights: number;
  crowdCount: number;
  usePbrEnv: boolean;
  antialias: boolean;
  postFence: boolean;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  low: {
    tier: "low",
    maxDpr: 1.0,
    shadows: false,
    shadowMapSize: 0,
    maxLights: 3,
    crowdCount: 96,
    usePbrEnv: false,
    antialias: false,
    postFence: false,
  },
  medium: {
    tier: "medium",
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 512,
    maxLights: 4,
    crowdCount: 240,
    usePbrEnv: true,
    antialias: true,
    postFence: true,
  },
  high: {
    tier: "high",
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 1024,
    maxLights: 4,
    crowdCount: 420,
    usePbrEnv: true,
    antialias: true,
    postFence: true,
  },
};

export function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "").toLowerCase();
    return (
      renderer.includes("swiftshader") ||
      renderer.includes("llvmpipe") ||
      renderer.includes("microsoft basic render driver") ||
      renderer.includes("software")
    );
  } catch {
    return false;
  }
}

export function pickRecommendedQualityTier(viewportWidth: number, isSoftware: boolean): QualityTier {
  if (isSoftware) return "low";
  if (viewportWidth <= 480) return "medium";
  if (typeof navigator !== "undefined" && (navigator.hardwareConcurrency ?? 4) <= 4) {
    return "medium";
  }
  return "high";
}

export function applyRendererQuality(
  renderer: THREE.WebGLRenderer,
  preset: QualityPreset,
): void {
  const deviceDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  renderer.setPixelRatio(Math.min(deviceDpr, preset.maxDpr));
  renderer.shadowMap.enabled = preset.shadows;
  renderer.shadowMap.type = preset.shadows ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = preset.tier === "low" ? 1.15 : 1.08;
}

export function fenceGpuFrame(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) {
      gl.flush();
      gl.deleteSync(sync);
    }
  }
}

/**
 * Full GPU resource disposal preventing WebGL memory leaks on mobile route transitions or context reset.
 */
export function disposeObject3DTree(root: THREE.Object3D): void {
  const seenMats = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mats = mesh.material;
    if (Array.isArray(mats)) {
      for (const m of mats) if (m) seenMats.add(m);
    } else if (mats) {
      seenMats.add(mats);
    }
  });

  for (const mat of seenMats) {
    const std = mat as THREE.MeshStandardMaterial;
    for (const tex of [std.map, std.normalMap, std.roughnessMap, std.emissiveMap, std.alphaMap]) {
      if (tex) seenTextures.add(tex);
    }
    mat.dispose();
  }

  for (const tex of seenTextures) {
    tex.dispose();
  }
}
