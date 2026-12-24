"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { TrcLocalCharacterInstance } from "@/lib/assets/trcLocalCharacterLibrary";
import {
  FEATURED_GAME_STORYBOARDS,
  FEATURED_STORY_SCENE_SECONDS,
  getFeaturedStorySceneIndex,
  type FeaturedStoryGameId,
} from "@/components/games/featured-game-storyboard";

const ASSET_URLS = {
  japa: {
    building: "/japa/models/quaternius/Building4.glb",
    secondaryBuilding: "/japa/models/quaternius/2Story_Balcony_Mat.glb",
    streetlight: "/japa/models/quaternius/Streetlight_Single.glb",
    taxi: "/japa/runtime/global/automobile/quaternius_taxi.glb",
    palm: "/japa/models/quaternius/PalmTree_1.glb",
  },
  danfo: {
    bus: "/assets/vehicles/lagos-danfo-bus.glb",
  },
} as const;

type LocalCharacterRole =
  | "commuter_male"
  | "commuter_female"
  | "conductor"
  | "pedestrian_female";

interface PreviewActor {
  instance: TrcLocalCharacterInstance;
  home: THREE.Vector3;
}

const modelLoader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group>>();

function loadModelTemplate(url: string): Promise<THREE.Group> {
  let pending = modelCache.get(url);
  if (!pending) {
    pending = modelLoader.loadAsync(url).then((gltf) => gltf.scene);
    pending.catch(() => modelCache.delete(url));
    modelCache.set(url, pending);
  }
  return pending;
}

function addFittedModel(
  template: THREE.Group,
  parent: THREE.Object3D,
  targetLength: number,
  position: THREE.Vector3,
  rotationY = 0,
): THREE.Group {
  const model = template.clone(true);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.z, 0.001);
  const scale = targetLength / extent;
  model.scale.setScalar(scale);
  model.position.set(
    position.x - ((bounds.min.x + bounds.max.x) * 0.5) * scale,
    position.y - bounds.min.y * scale,
    position.z - ((bounds.min.z + bounds.max.z) * 0.5) * scale,
  );
  model.rotation.y = rotationY;
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
    }
  });
  parent.add(model);
  return model;
}

function makeBox(
  width: number,
  height: number,
  depth: number,
  color: string,
  position: [number, number, number],
  parent: THREE.Object3D,
  ownedGeometries: THREE.BufferGeometry[],
  ownedMaterials: THREE.Material[],
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.88,
    metalness: 0.02,
  });
  ownedGeometries.push(geometry);
  ownedMaterials.push(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function makePlane(
  width: number,
  depth: number,
  color: string,
  y: number,
  z: number,
  parent: THREE.Object3D,
  ownedGeometries: THREE.BufferGeometry[],
  ownedMaterials: THREE.Material[],
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, depth);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.94,
    metalness: 0,
  });
  ownedGeometries.push(geometry);
  ownedMaterials.push(material);
  const plane = new THREE.Mesh(geometry, material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, y, z);
  parent.add(plane);
  return plane;
}

function makeBusStopSign(
  parent: THREE.Object3D,
  ownedGeometries: THREE.BufferGeometry[],
  ownedMaterials: THREE.Material[],
  ownedTextures: THREE.Texture[],
): void {
  makeBox(
    0.08, 1.75, 0.08, "#d8dee9", [-3.9, 0.88, -0.4],
    parent, ownedGeometries, ownedMaterials,
  );

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#F5C542";
    context.fillRect(0, 0, 512, 256);
    context.fillStyle = "#111827";
    context.fillRect(10, 10, 492, 236);
    context.fillStyle = "#F5C542";
    context.font = "900 66px Arial";
    context.textAlign = "center";
    context.fillText("LAGOS", 256, 100);
    context.font = "900 54px Arial";
    context.fillText("BUS STOP", 256, 174);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  ownedTextures.push(texture);
  const material = new THREE.MeshBasicMaterial({ map: texture });
  ownedMaterials.push(material);
  const geometry = new THREE.PlaneGeometry(1.5, 0.75);
  ownedGeometries.push(geometry);
  const board = new THREE.Mesh(geometry, material);
  board.position.set(-3.9, 2.0, -0.34);
  parent.add(board);
}

function configureBackdrop(
  gameId: FeaturedStoryGameId,
  scene: THREE.Scene,
  ownedGeometries: THREE.BufferGeometry[],
  ownedMaterials: THREE.Material[],
  ownedTextures: THREE.Texture[],
): void {
  makePlane(
    28, 22, gameId === "japa" ? "#263D3D" : "#30343C", -0.08, 0,
    scene, ownedGeometries, ownedMaterials,
  );
  makePlane(
    26, 6.4, "#292E39", -0.045, 2.3,
    scene, ownedGeometries, ownedMaterials,
  );
  makeBox(
    26, 0.1, 0.08, "#F5C542", [0, 0.018, 0.2],
    scene, ownedGeometries, ownedMaterials,
  );
  makeBox(
    26, 0.1, 0.08, "#F5C542", [0, 0.018, 4.45],
    scene, ownedGeometries, ownedMaterials,
  );

  if (gameId === "japa") {
    makeBox(
      3.8, 4.6, 2.2, "#5B6474", [-7.4, 2.3, -4.7],
      scene, ownedGeometries, ownedMaterials,
    );
    makeBox(
      4.2, 5.4, 2.2, "#6A5367", [7.2, 2.7, -5.2],
      scene, ownedGeometries, ownedMaterials,
    );
  } else {
    makeBox(
      4.2, 4.6, 2.4, "#555B61", [-7.6, 2.3, -5.3],
      scene, ownedGeometries, ownedMaterials,
    );
    makeBox(
      4.4, 5.2, 2.4, "#6A5C4B", [7.4, 2.6, -5.5],
      scene, ownedGeometries, ownedMaterials,
    );
    makeBusStopSign(scene, ownedGeometries, ownedMaterials, ownedTextures);
  }
}

function lookAtActor(actor: THREE.Object3D, target: THREE.Vector3): void {
  const dx = target.x - actor.position.x;
  const dz = target.z - actor.position.z;
  actor.rotation.y = Math.atan2(dx, dz);
}

export function FeaturedGameStoryPreview({
  gameId,
}: {
  gameId: FeaturedStoryGameId;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [sceneIndex, setSceneIndex] = useState(0);
  const scenes = FEATURED_GAME_STORYBOARDS[gameId];
  const activeScene = scenes[sceneIndex] ?? scenes[0];

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let isVisible = false;
    let isReady = false;
    let setupStarted = false;
    let frameId = 0;
    let elapsedSeconds = 0;
    let previousFrame = 0;
    let activeSceneIndex = -1;
    let renderer: THREE.WebGLRenderer | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let actorA: PreviewActor | null = null;
    let actorB: PreviewActor | null = null;
    let taxi: THREE.Group | null = null;
    let danfo: THREE.Group | null = null;
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];
    const ownedTextures: THREE.Texture[] = [];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(gameId === "japa" ? "#17213A" : "#1C2833");
    scene.fog = new THREE.Fog(gameId === "japa" ? "#17213A" : "#1C2833", 15, 34);

    const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 80);
    camera.position.set(0.2, 3.65, 10.8);
    camera.lookAt(0, 1.05, 0);

    scene.add(new THREE.HemisphereLight("#E8F2FF", "#263345", 2.0));
    const keyLight = new THREE.DirectionalLight("#FFF0D0", 2.5);
    keyLight.position.set(-4, 8, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight("#7EA8FF", 1.1);
    rimLight.position.set(5, 4, -5);
    scene.add(rimLight);

    configureBackdrop(gameId, scene, ownedGeometries, ownedMaterials, ownedTextures);

    const resize = () => {
      if (!renderer || !host) return;
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };

    const stopLoop = () => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
    };

    const disposePreviewResources = () => {
      actorA?.instance.dispose();
      actorA = null;
      actorB?.instance.dispose();
      actorB = null;
      renderer?.domElement.remove();
      renderer?.dispose();
      renderer = null;
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
      ownedGeometries.length = 0;
      ownedMaterials.length = 0;
      ownedTextures.length = 0;
      scene.clear();
    };

    const applyScene = (index: number) => {
      if (!actorA || !actorB || index === activeSceneIndex) return;
      activeSceneIndex = index;
      const first = actorA.instance.root;
      const second = actorB.instance.root;
      first.position.copy(actorA.home);
      second.position.copy(actorB.home);

      const story = FEATURED_GAME_STORYBOARDS[gameId][index];
      if (gameId === "japa") {
        if (index === 0) {
          first.position.set(-1.05, 0, 0.55);
          second.position.set(1.05, 0, 0.55);
        } else if (index === 1) {
          first.position.set(-1.55, 0, 1.1);
          second.position.set(1.3, 0, 0.9);
        } else {
          first.position.set(-0.85, 0, 0.65);
          second.position.set(1.15, 0, 0.65);
        }
        actorA.instance.setAction(story.firstAction, index === 1 ? 0.88 : 1.0);
        actorB.instance.setAction(story.secondAction, 0.94);
        lookAtActor(first, second.position);
        lookAtActor(second, first.position);
      } else {
        if (index === 0) {
          first.position.set(-2.05, 0, 0.75);
          second.position.set(2.25, 0, 0.8);
        } else if (index === 1) {
          first.position.set(-1.35, 0, 0.7);
          second.position.set(1.25, 0, 0.7);
        } else {
          first.position.set(-0.3, 0, -1.0);
          second.position.set(2.3, 0, 0.85);
        }
        actorA.instance.setAction(story.firstAction, 1.0);
        actorB.instance.setAction(story.secondAction, 0.94);
        lookAtActor(first, new THREE.Vector3(0, 0, 0));
        lookAtActor(second, new THREE.Vector3(0, 0, -1));
      }
      setSceneIndex(index);
    };

    const animate = (now: number, reducedMotion: boolean) => {
      if (disposed || !isVisible || !renderer) return;
      const dt = previousFrame > 0
        ? Math.min(0.05, Math.max(0, (now - previousFrame) / 1000))
        : 1 / 30;
      previousFrame = now;
      if (!reducedMotion) elapsedSeconds += dt;

      const nextIndex = reducedMotion
        ? 0
        : getFeaturedStorySceneIndex(gameId, elapsedSeconds);
      if (nextIndex !== activeSceneIndex) applyScene(nextIndex);

      const sceneTime = elapsedSeconds % FEATURED_STORY_SCENE_SECONDS;
      if (gameId === "japa" && taxi) {
        const isCommuteScene = activeSceneIndex === 1;
        taxi.visible = isCommuteScene;
        taxi.position.x = isCommuteScene
          ? -4.4 + (sceneTime / FEATURED_STORY_SCENE_SECONDS) * 8.8
          : 4.2;
        taxi.position.y = 0;
        taxi.position.z = -0.9;
      }
      if (gameId === "danfo" && danfo) {
        const isDrivingScene = activeSceneIndex === 2;
        danfo.position.x = isDrivingScene
          ? -4.3 + (sceneTime / FEATURED_STORY_SCENE_SECONDS) * 8.6
          : 0.9;
        danfo.position.y = 0;
      }

      if (!reducedMotion) {
        actorA?.instance.update(dt);
        actorB?.instance.update(dt);
      }
      renderer.render(scene, camera);
      if (!reducedMotion) frameId = requestAnimationFrame((nextNow) => animate(nextNow, false));
      else frameId = 0;
    };

    const startLoop = () => {
      if (!isReady || !isVisible || frameId || !renderer) return;
      previousFrame = 0;
      frameId = requestAnimationFrame((now) => animate(now, reducedMotion));
    };

    const initialize = async () => {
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
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
        renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.setAttribute("aria-hidden", "true");
        host.appendChild(renderer.domElement);
        resize();

        const localCharacters = await import("@/lib/assets/trcLocalCharacterLibrary");
        const roles: [LocalCharacterRole, LocalCharacterRole] =
          gameId === "japa"
            ? ["commuter_male", "commuter_female"]
            : ["conductor", "pedestrian_female"];
        const [specA, specB] = [
          localCharacters.selectLocalCharacterSpec(roles[0], `homepage-${gameId}-a`),
          localCharacters.selectLocalCharacterSpec(roles[1], `homepage-${gameId}-b`),
        ];
        const characterOptions = {
          targetHeightM: 1.72,
          castShadow: false,
          game: gameId === "japa" ? "japa" : "trc-danfo",
          scene: "homepage_promo",
        };
        const [firstResult, secondResult] = await Promise.allSettled([
          localCharacters.createLocalCharacterInstance(specA, characterOptions),
          localCharacters.createLocalCharacterInstance(specB, characterOptions),
        ]);

        if (firstResult.status === "rejected") {
          if (secondResult.status === "fulfilled") secondResult.value.dispose();
          throw firstResult.reason;
        }
        if (secondResult.status === "rejected") {
          firstResult.value.dispose();
          throw secondResult.reason;
        }

        const first = firstResult.value;
        const second = secondResult.value;
        if (disposed) {
          first.dispose();
          second.dispose();
          disposePreviewResources();
          return;
        }

        actorA = { instance: first, home: new THREE.Vector3(-1.1, 0, 0.6) };
        actorB = { instance: second, home: new THREE.Vector3(1.1, 0, 0.6) };
        scene.add(first.root, second.root);

        if (gameId === "japa") {
          const optionalModels = await Promise.allSettled([
            loadModelTemplate(ASSET_URLS.japa.building),
            loadModelTemplate(ASSET_URLS.japa.secondaryBuilding),
            loadModelTemplate(ASSET_URLS.japa.streetlight),
            loadModelTemplate(ASSET_URLS.japa.taxi),
            loadModelTemplate(ASSET_URLS.japa.palm),
          ]);
          if (disposed) {
            disposePreviewResources();
            return;
          }
          const [building, secondary, streetlight, taxiTemplate, palm] = optionalModels;
          if (building.status === "fulfilled") {
            addFittedModel(building.value, scene, 5.4, new THREE.Vector3(-6.1, 0, -4.3));
          }
          if (secondary.status === "fulfilled") {
            addFittedModel(secondary.value, scene, 4.2, new THREE.Vector3(6.7, 0, -4.8));
          }
          if (streetlight.status === "fulfilled") {
            addFittedModel(streetlight.value, scene, 3.6, new THREE.Vector3(4.6, 0, -1.8));
          }
          if (palm.status === "fulfilled") {
            addFittedModel(palm.value, scene, 3.3, new THREE.Vector3(-7.1, 0, 0.2));
          }
          if (taxiTemplate.status === "fulfilled") {
            taxi = addFittedModel(
              taxiTemplate.value,
              scene,
              3.8,
              new THREE.Vector3(4.2, 0, -0.9),
              Math.PI,
            );
          }
        } else {
          const busTemplate = await loadModelTemplate(ASSET_URLS.danfo.bus);
          if (disposed) {
            disposePreviewResources();
            return;
          }
          danfo = addFittedModel(busTemplate, scene, 5.4, new THREE.Vector3(0.9, 0, -1.8));
          makeBox(3.2, 2.5, 1.4, "#8B653C", [-6.0, 1.25, -4.2], scene, ownedGeometries, ownedMaterials);
          makeBox(3.4, 0.22, 1.55, "#F5C542", [-6.0, 2.55, -4.2], scene, ownedGeometries, ownedMaterials);
          makeBox(2.2, 0.12, 0.8, "#3E5960", [6.2, 0.06, -3.3], scene, ownedGeometries, ownedMaterials);
        }

        applyScene(0);
        actorA?.instance.update(1 / 30);
        actorB?.instance.update(1 / 30);
        isReady = true;
        if (isVisible) startLoop();
      } catch {
        // Keep the artwork fallback visible and release any partially initialized preview.
        isReady = false;
        disposePreviewResources();
      }
    };

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
          isVisible = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.15);
          if (isVisible) {
            if (!setupStarted) void initialize();
            else if (isReady) {
              if (reducedMotion) animate(performance.now(), true);
              else startLoop();
            }
          } else {
            stopLoop();
          }
        },
        { threshold: [0, 0.15, 0.5] },
      );
      intersectionObserver.observe(host);
    } else {
      isVisible = true;
      void initialize();
    }

    return () => {
      disposed = true;
      stopLoop();
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", resize);
      disposePreviewResources();
    };
  }, [gameId]);

  return (
    <div className="absolute inset-0 overflow-hidden" aria-label={`${gameId.toUpperCase()} animated game scenes`}>
      <div
        ref={hostRef}
        className="absolute inset-0 [&>canvas]:block"
        data-testid={`${gameId}-scene-preview`}
      />
      <div
        role="group"
        className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2"
        aria-label={`${activeScene.firstSpeaker}: ${activeScene.firstLine}. ${activeScene.secondSpeaker}: ${activeScene.secondLine}`}
      >
        <div className="max-w-[48%] rounded-2xl rounded-tl-sm border border-[#2CEAA3]/40 bg-[#071B1A]/90 px-2.5 py-1.5 shadow-lg backdrop-blur-sm">
          <p className="text-[8px] font-black uppercase tracking-wider text-[#7DF2C2]">
            {activeScene.firstSpeaker}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-white sm:text-[11px]">
            {activeScene.firstLine}
          </p>
        </div>
        <div className="max-w-[48%] rounded-2xl rounded-tr-sm border border-[#F5C542]/40 bg-[#21182A]/92 px-2.5 py-1.5 text-right shadow-lg backdrop-blur-sm">
          <p className="text-[8px] font-black uppercase tracking-wider text-[#FDE68A]">
            {activeScene.secondSpeaker}
          </p>
          <p className="mt-0.5 text-[10px] leading-snug text-white sm:text-[11px]">
            {activeScene.secondLine}
          </p>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#050A18]/95 via-[#050A18]/35 to-transparent px-3 pb-3 pt-12">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#FF5A36]/40 bg-[#15101C]/85 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-[#FFB09D]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF5A36] animate-pulse" />
            Animated scenes
          </span>
          <span className="text-[9px] font-extrabold uppercase tracking-wider text-white/75">
            Scene {sceneIndex + 1} / {scenes.length}
          </span>
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {scenes.map((item, index) => (
            <span
              key={item.title}
              className={`h-1 flex-1 rounded-full transition-colors ${
                index === sceneIndex ? "bg-[#FF5A36]" : "bg-white/35"
              }`}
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
