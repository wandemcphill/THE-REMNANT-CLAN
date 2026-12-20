import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CLIP_CATALOGUE, mirrorClipForSouthpaw } from "./AnimationCatalogue";

export function missingCatalogueClipNames(
  availableClipNames: readonly string[],
  pack: "core" | "showcase",
): string[] {
  const available = new Set(availableClipNames);
  return [...new Set(
    Object.values(CLIP_CATALOGUE)
      .filter((entry) => entry.pack === pack)
      .map((entry) => entry.clipName),
  )].filter((clipName) => !available.has(clipName));
}

const animPackCache = new Map<string, Promise<GLTF>>();
const animLoader = new GLTFLoader();

function loadPack(url: string): Promise<GLTF> {
  let pending = animPackCache.get(url);
  if (!pending) {
    pending = animLoader.loadAsync(url).catch((err) => {
      animPackCache.delete(url);
      throw err;
    });
    animPackCache.set(url, pending);
  }
  return pending;
}

export class BoxingClipLibrary {
  private baseClips = new Map<string, THREE.AnimationClip>();
  private southpawCache = new Map<string, THREE.AnimationClip>();
  private showcaseLoaded = false;
  private showcaseLoading: Promise<void> | null = null;

  async preloadCore(): Promise<void> {
    const gltf = await loadPack("/assets/boxing/animations/boxing_core_clips.glb");
    for (const clip of gltf.animations) {
      this.baseClips.set(clip.name, clip);
    }
    const missing = missingCatalogueClipNames(gltf.animations.map((clip) => clip.name), "core");
    if (missing.length > 0) {
      throw new Error(`Boxing core animation pack is missing required clips: ${missing.join(", ")}`);
    }
  }

  async ensureShowcaseLoaded(): Promise<void> {
    if (this.showcaseLoaded) return;
    if (!this.showcaseLoading) {
      this.showcaseLoading = loadPack("/assets/boxing/animations/boxing_showcase_clips.glb").then(
        (gltf) => {
          for (const clip of gltf.animations) {
            this.baseClips.set(clip.name, clip);
          }
          const missing = missingCatalogueClipNames(gltf.animations.map((clip) => clip.name), "showcase");
          if (missing.length > 0) {
            throw new Error(`Boxing showcase animation pack is missing required clips: ${missing.join(", ")}`);
          }
          this.showcaseLoaded = true;
        },
      );
    }
    return this.showcaseLoading;
  }

  getClip(clipName: string, mirrorForSouthpaw: boolean): THREE.AnimationClip | null {
    const base = this.baseClips.get(clipName);
    if (!base) return null;
    if (!mirrorForSouthpaw) return base;

    let mirrored = this.southpawCache.get(base.name);
    if (!mirrored) {
      mirrored = mirrorClipForSouthpaw(base);
      this.southpawCache.set(base.name, mirrored);
    }
    return mirrored;
  }
}
