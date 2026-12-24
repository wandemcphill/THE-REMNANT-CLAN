"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { FighterAppearance } from "@/lib/boxing/types";
import {
  resolveFighterClip,
  type CombatStateName,
  type FighterAnimationProfile,
} from "@/games/trc-boxing/animations/AnimationResolver";
import { mirrorClipForSouthpaw } from "@/games/trc-boxing/animations/AnimationCatalogue";
import { loadBoxingGlb } from "@/games/trc-boxing/characters/BoxingGlbCache";
import {
  buildBoxerRig,
  type LoadedFighterRig,
} from "@/games/trc-boxing/characters/FighterRigBuilder";
import { BoxingImpactEffects } from "@/games/trc-boxing/engine/BoxingImpactEffects";
import { disposeObject3DTree } from "@/games/trc-boxing/engine/QualityManager";
import { buildInstancedBoxingCrowd, type CrowdHandle } from "@/games/trc-boxing/venue/BoxingCrowdBuilder";
import { resolveBoxingRingAsset } from "@/games/trc-boxing/venue/BoxingRingCatalog";
import {
  FEATURED_BOXING_STORYBOARD,
  FEATURED_STORY_SCENE_SECONDS,
  getFeaturedBoxingSceneIndex,
} from "@/components/games/featured-game-storyboard";

const RED_APPEARANCE: FighterAppearance = {
  skinToneId: "warm_brown",
  skinHex: "#754631",
  facePreset: "sculpted",
  hairId: "cornrows",
  hairColor: "#16120F",
  facialHair: "short_beard",
  shortsColor: "#991B1B",
  shortsAccent: "#F5C542",
  glovesColor: "#C62828",
  glovesTrim: "#FDE68A",
  bootsColor: "#151923",
  tattooId: "none",
  entranceOutfit: "none",
};

const BLUE_APPEARANCE: FighterAppearance = {
  skinToneId: "deep_brown",
  skinHex: "#75452F",
  facePreset: "sharp",
  hairId: "afro",
  hairColor: "#17110F",
  facialHair: "none",
  shortsColor: "#172554",
  shortsAccent: "#CBD5E1",
  glovesColor: "#2563EB",
  glovesTrim: "#DBEAFE",
  bootsColor: "#111827",
  tattooId: "none",
  entranceOutfit: "none",
};

const RED_PROFILE: FighterAnimationProfile = {
  fightingStyle: "out_boxer",
  stance: "orthodox",
  equippedTechniques: [],
};

const BLUE_PROFILE: FighterAnimationProfile = {
  fightingStyle: "slugger",
  stance: "southpaw",
  equippedTechniques: [],
};

const southpawClipCache = new Map<string, THREE.AnimationClip>();

function playFighterState(
  rig: LoadedFighterRig,
  profile: FighterAnimationProfile,
  state: CombatStateName,
  clips: Map<string, THREE.AnimationClip>,
): void {
  const cue = resolveFighterClip(profile, state);
  const sourceClip =
    clips.get(cue.descriptor.clipName) ??
    (cue.descriptor.mixamoClipName
      ? clips.get(cue.descriptor.mixamoClipName)
      : undefined);

  if (!sourceClip) return;

  let clip = sourceClip;
  if (cue.mirrorForSouthpaw) {
    const cacheKey = sourceClip.name + "__southpaw";
    let mirroredClip = southpawClipCache.get(cacheKey);
    if (!mirroredClip) {
      mirroredClip = mirrorClipForSouthpaw(sourceClip);
      southpawClipCache.set(cacheKey, mirroredClip);
    }
    clip = mirroredClip;
  }

  rig.mixer.stopAllAction();
  const action = rig.mixer.clipAction(clip);
  action.reset();
  action.enabled = true;
  action.setEffectiveWeight(1);
  action.setEffectiveTimeScale(cue.descriptor.timeScale * cue.handSpeedScalar);
  action.setLoop(
    cue.descriptor.loop ? THREE.LoopRepeat : THREE.LoopOnce,
    cue.descriptor.loop ? Infinity : 1,
  );
  action.clampWhenFinished = !cue.descriptor.loop;
  action.fadeIn(Math.max(0.025, cue.descriptor.fadeSeconds));
  action.play();
}

function faceOpponent(actor: THREE.Object3D, opponent: THREE.Object3D): void {
  actor.rotation.y = Math.atan2(
    opponent.position.x - actor.position.x,
    opponent.position.z - actor.position.z,
  );
}

export function FeaturedBoxingStoryPreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [sceneIndex, setSceneIndex] = useState(0);
  const activeScene = FEATURED_BOXING_STORYBOARD[sceneIndex] ?? FEATURED_BOXING_STORYBOARD[0];

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let visible = false;
    let ready = false;
    let setupStarted = false;
    let frameId = 0;
    let elapsedSeconds = 0;
    let previousFrame = 0;
    let activeSceneIndex = -1;
    let impactSceneIndex = -1;
    let victoryBeatPlayed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let ktx2Loader: KTX2Loader | null = null;
    let redRig: LoadedFighterRig | null = null;
    let blueRig: LoadedFighterRig | null = null;
    let crowd: CrowdHandle | null = null;
    let impacts: BoxingImpactEffects | null = null;
    let stageScene: THREE.Object3D | null = null;
    let ringScene: THREE.Object3D | null = null;
    let ringSurfaceY = 1.05;
    let spectatorGroundY = 0;
    let animationClips = new Map<string, THREE.AnimationClip>();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090E1D");
    scene.fog = new THREE.Fog("#090E1D", 22, 46);

    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 90);
    camera.position.set(0.25, 7.4, 13.2);
    camera.lookAt(0, 1.8, 0);

    scene.add(new THREE.HemisphereLight("#DCEBFF", "#191A2B", 1.8));
    const keyLight = new THREE.DirectionalLight("#FFF0D4", 2.35);
    keyLight.position.set(-3.5, 9, 6);
    scene.add(keyLight);
    const redRim = new THREE.PointLight("#EF4444", 16, 18);
    redRim.position.set(-5, 4.8, -3.5);
    scene.add(redRim);
    const blueRim = new THREE.PointLight("#3B82F6", 16, 18);
    blueRim.position.set(5, 4.8, -3.5);
    scene.add(blueRim);

    const resize = () => {
      if (!renderer || !host) return;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };

    const disposeLoadedAssets = () => {
      impacts?.dispose();
      impacts = null;
      crowd?.dispose();
      crowd = null;
      redRig?.dispose();
      redRig = null;
      blueRig?.dispose();
      blueRig = null;
      if (stageScene) disposeObject3DTree(stageScene);
      if (ringScene) disposeObject3DTree(ringScene);
      stageScene = null;
      ringScene = null;
      animationClips.clear();
      scene.clear();
    };

    const stopLoop = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
    };

    const applyScene = (index: number) => {
      if (!redRig || !blueRig || index === activeSceneIndex) return;
      activeSceneIndex = index;
      impactSceneIndex = -1;
      victoryBeatPlayed = false;

      const red = redRig.root;
      const blue = blueRig.root;
      red.position.set(-1.38, ringSurfaceY, 0.38);
      blue.position.set(1.38, ringSurfaceY, -0.28);
      faceOpponent(red, blue);
      faceOpponent(blue, red);

      const story = FEATURED_BOXING_STORYBOARD[index];
      playFighterState(redRig, RED_PROFILE, story.attackerState, animationClips);
      playFighterState(blueRig, BLUE_PROFILE, story.defenderState, animationClips);
      setSceneIndex(index);
    };

    const animate = (now: number, reducedMotion: boolean) => {
      if (disposed || !visible || !renderer) return;

      const dt = previousFrame > 0
        ? Math.min(0.05, Math.max(0, (now - previousFrame) / 1000))
        : 1 / 30;
      previousFrame = now;

      if (!reducedMotion) elapsedSeconds += dt;
      const nextIndex = reducedMotion
        ? 0
        : getFeaturedBoxingSceneIndex(elapsedSeconds);

      if (nextIndex !== activeSceneIndex) applyScene(nextIndex);

      const sceneTime = elapsedSeconds % FEATURED_STORY_SCENE_SECONDS;

      if (!reducedMotion && activeSceneIndex === 1 && sceneTime >= 0.82 && impactSceneIndex !== 1) {
        impacts?.trigger(
          new THREE.Vector3(0.05, ringSurfaceY + 1.62, 0.08),
          "light",
        );
        impactSceneIndex = 1;
      }

      if (!reducedMotion && activeSceneIndex === 2) {
        if (sceneTime >= 0.9 && impactSceneIndex !== 2) {
          impacts?.trigger(
            new THREE.Vector3(0.32, ringSurfaceY + 1.75, -0.12),
            "heavy",
          );
          impactSceneIndex = 2;
        }
        if (sceneTime >= 1.65 && !victoryBeatPlayed && redRig && blueRig) {
          playFighterState(redRig, RED_PROFILE, "victory", animationClips);
          playFighterState(blueRig, BLUE_PROFILE, "knocked_down", animationClips);
          impacts?.trigger(
            new THREE.Vector3(0.45, ringSurfaceY + 1.25, -0.2),
            "knockdown",
          );
          victoryBeatPlayed = true;
        }
      }

      if (!reducedMotion) {
        redRig?.mixer.update(dt);
        blueRig?.mixer.update(dt);
        crowd?.update(elapsedSeconds, activeSceneIndex > 0 ? 0.82 : 0.28);
        impacts?.update(dt, camera);
        camera.position.x = 0.25 + Math.sin(elapsedSeconds * 0.35) * 0.18;
        camera.lookAt(0, ringSurfaceY + 1.45, 0);
      }

      renderer.render(scene, camera);
      if (!reducedMotion) {
        frameId = requestAnimationFrame((nextNow) => animate(nextNow, false));
      } else {
        frameId = 0;
      }
    };

    const startLoop = () => {
      if (!ready || !visible || frameId || !renderer) return;
      previousFrame = 0;
      if (reducedMotion) {
        animate(performance.now(), true);
      } else {
        frameId = requestAnimationFrame((now) => animate(now, false));
      }
    };

    const initialize = async (reducedMotion: boolean) => {
      if (setupStarted || disposed || !host) return;
      setupStarted = true;

      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: "low-power",
          preserveDrawingBuffer: false,
        });
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
        renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.setAttribute("aria-hidden", "true");
        host.appendChild(renderer.domElement);
        resize();

        ktx2Loader = new KTX2Loader();
        ktx2Loader.setTranscoderPath("/assets/three/basis/");
        ktx2Loader.detectSupport(renderer);

        const venueLoader = new GLTFLoader();
        venueLoader.setMeshoptDecoder(MeshoptDecoder);
        venueLoader.setKTX2Loader(ktx2Loader);

        const ringAsset = resolveBoxingRingAsset("fight_night");
        const [stageGltf, ringGltf, coreClips, showcaseClips] = await Promise.all([
          venueLoader.loadAsync("/assets/boxing/venue/fight-night-stage.glb"),
          venueLoader.loadAsync(ringAsset.url),
          loadBoxingGlb("/assets/boxing/animations/boxing_core_clips.glb"),
          loadBoxingGlb("/assets/boxing/animations/boxing_showcase_clips.glb"),
        ]);

        stageScene = stageGltf.scene;
        ringScene = ringGltf.scene;

        const hiddenStagePrefixes = [
          "001-boxing-ring",
          "003-apron-skirt",
          "004-apron-skirt",
          "005-corner-stool",
          "006-corner-stool",
          "007-crowd-block",
          "008-crowd-block",
          "009-arena-stand-block",
          "012-scoreboard",
          "013-commentary-desk",
        ];
        stageScene.traverse((object) => {
          if (hiddenStagePrefixes.some((prefix) => object.name.startsWith(prefix))) {
            object.visible = false;
          }
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
          }
        });
        stageScene.updateMatrixWorld(true);

        const stageBase = stageScene.getObjectByName("000-platform-stage");
        if (stageBase) {
          const stageBounds = new THREE.Box3().setFromObject(stageBase);
          if (Number.isFinite(stageBounds.max.y)) spectatorGroundY = stageBounds.max.y;
        }

        ringScene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
          }
        });
        ringScene.updateMatrixWorld(true);
        const ringDeck = ringScene.getObjectByName(ringAsset.deckNodeName);
        const ringBounds = new THREE.Box3().setFromObject(ringDeck ?? ringScene);
        if (ringDeck && Number.isFinite(ringBounds.max.y)) {
          ringSurfaceY = ringBounds.max.y;
        }
        scene.add(stageScene, ringScene);

        animationClips = new Map<string, THREE.AnimationClip>();
        for (const clip of [...coreClips.animations, ...showcaseClips.animations]) {
          animationClips.set(clip.name, clip);
        }

        const crowdPromise = buildInstancedBoxingCrowd(36, spectatorGroundY)
          .catch(() => null);
        const [redResult, blueResult, crowdResult] = await Promise.allSettled([
          buildBoxerRig({
            baseModelUrl: "/assets/boxing/characters/boxer_male_base.glb",
            gender: "male",
            heightCm: 219,
            bodyType: "heavyweight_power",
            appearance: RED_APPEARANCE,
            castShadow: false,
            loadEntranceRobe: false,
          }),
          buildBoxerRig({
            gender: "female",
            heightCm: 166,
            bodyType: "middleweight_balanced",
            appearance: BLUE_APPEARANCE,
            castShadow: false,
            loadEntranceRobe: false,
          }),
          crowdPromise,
        ]);

        if (redResult.status === "rejected") {
          if (blueResult.status === "fulfilled") blueResult.value.dispose();
          if (crowdResult.status === "fulfilled") crowdResult.value?.dispose();
          throw redResult.reason;
        }
        if (blueResult.status === "rejected") {
          redResult.value.dispose();
          if (crowdResult.status === "fulfilled") crowdResult.value?.dispose();
          throw blueResult.reason;
        }
        if (crowdResult.status === "rejected") {
          redResult.value.dispose();
          blueResult.value.dispose();
          throw crowdResult.reason;
        }

        const builtRed = redResult.value;
        const builtBlue = blueResult.value;
        const builtCrowd = crowdResult.value;
        if (disposed) {
          builtRed.dispose();
          builtBlue.dispose();
          builtCrowd?.dispose();
          disposeLoadedAssets();
          ktx2Loader?.dispose();
          renderer?.dispose();
          renderer?.domElement.remove();
          return;
        }

        redRig = builtRed;
        blueRig = builtBlue;
        crowd = builtCrowd;
        if (crowd) scene.add(crowd.group);

        redRig.root.position.set(-1.38, ringSurfaceY, 0.38);
        blueRig.root.position.set(1.38, ringSurfaceY, -0.28);
        faceOpponent(redRig.root, blueRig.root);
        faceOpponent(blueRig.root, redRig.root);
        scene.add(redRig.root, blueRig.root);

        impacts = new BoxingImpactEffects(scene, 4);
        applyScene(0);
        redRig.mixer.update(1 / 30);
        blueRig.mixer.update(1 / 30);
        ready = true;
        if (visible) startLoop();
      } catch {
        ready = false;
        stopLoop();
        disposeLoadedAssets();
        ktx2Loader?.dispose();
        ktx2Loader = null;
        renderer?.domElement.remove();
        renderer?.dispose();
        renderer = null;
      }
    };

    const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
    } else {
      window.addEventListener("resize", resize);
    }

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          visible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.15);
          if (visible) {
            if (!setupStarted) void initialize(reducedMotion);
            else if (ready) startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: [0, 0.15, 0.5] },
      );
      intersectionObserver.observe(host);
    } else {
      visible = true;
      void initialize(reducedMotion);
    }

    return () => {
      disposed = true;
      stopLoop();
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", resize);
      disposeLoadedAssets();
      ktx2Loader?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  return (
    <div
      className="absolute inset-0 overflow-hidden"
      aria-label="TRC Boxing animated gameplay preview"
      data-testid="boxing-scene-preview"
    >
      <div ref={hostRef} className="absolute inset-0 [&>canvas]:block" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#050A18]/95 via-[#050A18]/42 to-transparent px-3 pb-3 pt-12">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C542]/45 bg-[#15101C]/85 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-[#FFE39A]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A36] animate-pulse" />
            Animated fight preview
          </span>
          <span className="text-[9px] font-extrabold uppercase tracking-wider text-white/75">
            Scene {sceneIndex + 1} / {FEATURED_BOXING_STORYBOARD.length}
          </span>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {FEATURED_BOXING_STORYBOARD.map((item, index) => (
            <span
              key={item.title}
              className={
                "h-1 flex-1 rounded-full transition-colors " +
                (index === sceneIndex ? "bg-[#F5C542]" : "bg-white/35")
              }
            />
          ))}
        </div>
        <h4 className="mt-2 truncate font-display text-sm font-black text-white sm:text-base">
          {activeScene.title}
        </h4>
        <p className="truncate text-[10px] font-semibold text-white/80">
          {activeScene.caption}
        </p>
      </div>
    </div>
  );
}
