import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  CLIP_CATALOGUE,
  MIXAMO_EXPECTED_CLIP_COUNT,
  MIXAMO_PACK_ID,
  mixamoMappedClipNames,
  mirrorClipForSouthpaw,
  shouldMirrorClipForPunchHand,
  type PhysicalPunchHand,
} from "./AnimationCatalogue";
import { loadBoxingGlb } from "../characters/BoxingGlbCache";
import { TECHNIQUE_CATALOG } from "@/lib/boxing/rules";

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

    // The generated Ara male GLB doubles as the Mixamo clip container. It is
    // shared with FighterRigBuilder, so the mesh/texture is fetched and decoded once.
    const mixamoGltf = await loadBoxingGlb("/assets/boxing/characters/boxer_male_ara.glb");
    const mixamoClips = mixamoGltf.animations.filter((clip) => clip.name.startsWith(`${MIXAMO_PACK_ID}/`));
    if (mixamoClips.length > 0) {
      if (mixamoClips.length !== MIXAMO_EXPECTED_CLIP_COUNT) {
        throw new Error(
          `Ara Mixamo production pack is incomplete: expected ${MIXAMO_EXPECTED_CLIP_COUNT} clips (97 boxing + 7 celebrations), found ${mixamoClips.length}.`,
        );
      }
      for (const clip of mixamoClips) this.baseClips.set(clip.name, clip);
      const requiredMixamo = [
        ...mixamoMappedClipNames(),
        ...Object.values(TECHNIQUE_CATALOG)
          .map((technique) => technique.mixamoClipName)
          .filter((name): name is string => Boolean(name)),
      ];
      const missingMixamo = [...new Set(requiredMixamo)].filter((name) => !this.baseClips.has(name));
      if (missingMixamo.length > 0) {
        throw new Error(`Ara Mixamo boxing import is incomplete; missing mapped clips: ${missingMixamo.join(", ")}`);
      }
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

  getClip(
    clipName: string,
    mirrorForSouthpaw: boolean,
    preferredClipName?: string,
    expectedHand?: PhysicalPunchHand | "both" | null,
  ): THREE.AnimationClip | null {
    const base =
      (preferredClipName ? this.baseClips.get(preferredClipName) : undefined) ??
      this.baseClips.get(clipName);
    if (!base) return null;

    // Some imported takes are authored on the opposite arm from the runtime
    // catalogue label. Correct that at clip resolution so the animated glove,
    // strike role and collision hand cannot silently disagree.
    const shouldMirror = shouldMirrorClipForPunchHand(
      base,
      expectedHand ?? null,
      mirrorForSouthpaw,
    );
    if (!shouldMirror) return base;

    const cacheKey = `${base.name}__mirrored`;
    let mirrored = this.southpawCache.get(cacheKey);
    if (!mirrored) {
      mirrored = mirrorClipForSouthpaw(base);
      this.southpawCache.set(cacheKey, mirrored);
    }
    return mirrored;
  }
}
