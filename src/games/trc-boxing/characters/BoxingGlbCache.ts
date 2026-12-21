import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * One GLTF decode/cache for character geometry and animation clips.
 * The Mixamo-retargeted male boxer GLB contains both the mesh and its clips;
 * sharing this cache prevents the model and clip library downloading/decoding it twice.
 */
const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

export function loadBoxingGlb(url: string): Promise<GLTF> {
  let pending = cache.get(url);
  if (!pending) {
    pending = loader.loadAsync(url).catch((error) => {
      cache.delete(url);
      throw error;
    });
    cache.set(url, pending);
  }
  return pending;
}
