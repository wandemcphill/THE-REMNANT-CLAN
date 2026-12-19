import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mirrorClipForSouthpaw } from "./AnimationCatalogue";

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
  }

  async ensureShowcaseLoaded(): Promise<void> {
    if (this.showcaseLoaded) return;
    if (!this.showcaseLoading) {
      this.showcaseLoading = loadPack("/assets/boxing/animations/boxing_showcase_clips.glb").then(
        (gltf) => {
          for (const clip of gltf.animations) {
            this.baseClips.set(clip.name, clip);
          }
          this.showcaseLoaded = true;
        },
      );
    }
    return this.showcaseLoading;
  }

  getClip(clipName: string, mirrorForSouthpaw: boolean): THREE.AnimationClip | null {
    const base =
      this.baseClips.get(clipName) ??
      this.baseClips.get("ara_fight_idle") ??
      this.baseClips.values().next().value;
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
