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
  volumetricBeams: boolean;
  gloveTrails: boolean;
  vfxBudget: number;
  cameraFlashes: number;
}

export const QUALITY_PRESETS: Record<QualityTier, QualityPreset> = {
  low: {
    tier: "low",
    // Low preset is the safe fallback for phones and constrained GPUs.
    maxDpr: 0.85,
    shadows: false,
    shadowMapSize: 0,
    maxLights: 2,
    crowdCount: 48,
    usePbrEnv: false,
    antialias: false,
    postFence: false,
    volumetricBeams: false,
    gloveTrails: false,
    vfxBudget: 14,
    cameraFlashes: 0,
  },
  medium: {
    tier: "medium",
    maxDpr: 1.5,
    shadows: true,
    shadowMapSize: 512,
    maxLights: 4,
    crowdCount: 360,
    usePbrEnv: true,
    antialias: true,
    postFence: false,
    volumetricBeams: true,
    gloveTrails: true,
    vfxBudget: 64,
    cameraFlashes: 18,
  },
  high: {
    tier: "high",
    maxDpr: 2.0,
    shadows: true,
    shadowMapSize: 1024,
    maxLights: 5,
    crowdCount: 560,
    usePbrEnv: true,
    antialias: true,
    postFence: false,
    volumetricBeams: true,
    gloveTrails: true,
    vfxBudget: 110,
    cameraFlashes: 32,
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

export interface BoxingDeviceQualityHints {
  viewportWidth: number;
  isSoftware?: boolean;
  isTouchDevice?: boolean;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
}

/**
 * Caps requested quality on phones and resource-constrained devices.
 * This function is intentionally pure so its device policy can be regression-tested.
 */
export function capQualityTierForDevice(
  requestedTier: QualityTier,
  hints: BoxingDeviceQualityHints,
): QualityTier {
  const lowMemory = typeof hints.deviceMemoryGb === "number" && hints.deviceMemoryGb <= 4;
  const limitedCpu =
    typeof hints.hardwareConcurrency === "number" &&
    hints.hardwareConcurrency > 0 &&
    hints.hardwareConcurrency <= 4;

  if (
    hints.isSoftware ||
    hints.isTouchDevice ||
    hints.viewportWidth <= 640 ||
    lowMemory
  ) {
    return "low";
  }
  if ((limitedCpu || hints.viewportWidth <= 900) && requestedTier === "high") {
    return "medium";
  }
  return requestedTier;
}

export function pickRecommendedQualityTier(viewportWidth: number, isSoftware: boolean): QualityTier {
  const nav = typeof navigator !== "undefined"
    ? (navigator as Navigator & { deviceMemory?: number })
    : undefined;
  return capQualityTierForDevice("high", {
    viewportWidth,
    isSoftware,
    isTouchDevice:
      (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0),
    deviceMemoryGb: nav?.deviceMemory,
    hardwareConcurrency: nav?.hardwareConcurrency,
  });
}

export function applyRendererQuality(
  renderer: THREE.WebGLRenderer,
  preset: QualityPreset,
): void {
  const deviceDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  renderer.setPixelRatio(Math.min(deviceDpr, preset.maxDpr));
  renderer.shadowMap.enabled = preset.shadows;
  renderer.shadowMap.type = preset.shadows ? THREE.PCFShadowMap : THREE.BasicShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = preset.tier === "low" ? 0.98 : 0.92;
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
    if (mesh.userData?.__sharedCache) return;
    const mats = mesh.material;
    if (Array.isArray(mats)) {
      for (const m of mats) if (m) seenMats.add(m);
    } else if (mats) {
      seenMats.add(mats);
    }
  });

  const seenGeos = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.__sharedCache && !obj.userData?.__sharedCache) {
      seenGeos.add(mesh.geometry);
    }
  });
  for (const g of seenGeos) {
    g.dispose();
  }

  for (const mat of seenMats) {
    if (mat.userData?.__sharedCache) continue;
    const std = mat as THREE.MeshStandardMaterial;
    for (const tex of [std.map, std.normalMap, std.roughnessMap, std.emissiveMap, std.alphaMap]) {
      if (tex && !tex.userData?.__sharedCache) seenTextures.add(tex);
    }
    mat.dispose();
  }

  for (const tex of seenTextures) {
    tex.dispose();
  }
}
