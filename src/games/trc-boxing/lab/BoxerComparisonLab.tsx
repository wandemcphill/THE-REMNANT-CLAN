"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildBoxerRetargetProfile } from "./BoxerRetargetProfile";

const ARA_MODEL_URL = "/assets/boxing/characters/boxer_male_ara.glb";
const ALTERNATIVE_MODEL_URL = "/assets/boxing/characters/boxer-rigged.glb";
const BOXING_GLOVES_URL = "/assets/boxing/cosmetics/gloves_pack.glb";
const MIXAMO_PREFIX = "trc-boxing-mixamo/";
const DISPLAY_HEIGHT_METRES = 1.82;
const TARGET_GLOVE_WORLD_DIMENSION_METRES = 0.19;
const ANIMATION_CROSSFADE_SECONDS = 0.22;

const CLIP_OPTIONS = [
  { id: "fighting_idle", label: "Boxing idle / stance", loop: true },
  { id: "bouncing_fight_idle_with_guard_up", label: "Guarded fight bounce", loop: true },
  { id: "long_head_jab", label: "Lead jab", loop: false },
  { id: "jab_cross_long", label: "Jab–cross combo", loop: false },
  { id: "short_jab_cross", label: "Short jab–cross combo", loop: false },
  { id: "medium_jab_cross_to_the_head", label: "Medium jab–cross to head", loop: false },
  { id: "body_jab_cross_long", label: "Body jab–cross combo", loop: false },
  { id: "mid_hook_punch_to_the_head", label: "Head hook", loop: false },
  { id: "long_hook_punch_to_the_head", label: "Long head hook", loop: false },
  { id: "uppercut_to_the_body", label: "Body uppercut", loop: false },
  { id: "hook_to_body", label: "Body hook", loop: false },
  { id: "boxing_dodge_advance", label: "Dodge and advance", loop: false },
  { id: "walking_advancing_forward", label: "Advancing footwork", loop: false },
  { id: "high_center_block", label: "High centre block", loop: false },
  { id: "high_left_block", label: "High left block", loop: false },
  { id: "low_center_block", label: "Low centre block", loop: false },
  { id: "knocked_out_falling_on_back", label: "Knockdown — fall backwards", loop: false },
  { id: "knocked_out_falling_on_stomach", label: "Knockdown — fall forwards", loop: false },
  { id: "getting_up_from_back", label: "Recovery — get up from back", loop: false },
  { id: "getting_up_from_stomach", label: "Recovery — get up from stomach", loop: false },
  { id: "victory_1", label: "Victory", loop: false },
] as const;

type ClipId = (typeof CLIP_OPTIONS)[number]["id"];

interface ModelMetrics {
  joints: number;
  triangles: number;
  materials: number;
  textures: number;
  clips: number;
  height: number;
  scale: number;
  gloves: number;
  gloveFitMetres: number;
}

interface LabDiagnostics {
  ara: ModelMetrics;
  alternative: ModelMetrics;
  mappedBones: number;
  targetBones: number;
  missingTargetBones: string[];
  sourceOnlyBones: number;
  handJoints: string[];
  fingerJoints: string[];
  facialJoints: string[];
  gloveSkinnedMeshes: number;
}

interface LabRuntime {
  play: (clipId: ClipId) => void;
  pause: (paused: boolean) => void;
  reset: () => void;
  setGlovesVisible: (visible: boolean) => void;
  dispose: () => void;
}

interface RenderProfile {
  label: string;
  pixelRatio: number;
  shadows: boolean;
  targetFps: number;
}

function findSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh {
  const matches: THREE.SkinnedMesh[] = [];
  root.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) {
      matches.push(object as THREE.SkinnedMesh);
    }
  });
  const result = matches[0];
  if (!result) throw new Error("The GLB does not contain a skinned mesh.");
  return result;
}

function countSkinnedMeshes(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) count += 1;
  });
  return count;
}

function countTriangles(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    total += mesh.geometry.index ? mesh.geometry.index.count / 3 : position.count / 3;
  });
  return Math.round(total);
}

function countMaterials(root: THREE.Object3D): number {
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material) materials.add(material);
    }
  });
  return materials.size;
}

function countTextures(root: THREE.Object3D): number {
  const textures = new Set<THREE.Texture>();
  const slots = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "alphaMap"] as const;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material) continue;
      const candidate = material as THREE.MeshStandardMaterial;
      for (const slot of slots) {
        const texture = candidate[slot];
        if (texture) textures.add(texture);
      }
    }
  });
  return textures.size;
}

function attachBoxingGloves(
  glovePack: THREE.Object3D,
  targetMesh: THREE.SkinnedMesh,
  fighterLabel: string,
): number {
  const leftHand = targetMesh.skeleton.bones.find((bone) => bone.name === "LeftHand");
  const rightHand = targetMesh.skeleton.bones.find((bone) => bone.name === "RightHand");
  const leftGloveSource = glovePack.getObjectByName("glove_left_node");
  const rightGloveSource = glovePack.getObjectByName("glove_right_node");

  if (!leftHand || !rightHand) {
    throw new Error(fighterLabel + " is missing a LeftHand or RightHand bone for glove attachment.");
  }
  if (!leftGloveSource || !rightGloveSource) {
    throw new Error("The TRC boxing glove pack is missing its left or right glove node.");
  }

  const attach = (source: THREE.Object3D, hand: THREE.Bone, name: string) => {
    const glove = source.clone(true);
    glove.name = name;
    glove.position.set(0, 0, 0);
    glove.quaternion.identity();
    glove.scale.set(1, 1, 1);
    hand.add(glove);
    glove.updateMatrixWorld(true);

    // The two GLBs use different armature/world scales. Fit the glove by its
    // measured world-space longest dimension so each fighter gets the same
    // physical glove size, not the same local Object3D scale.
    const bounds = new THREE.Box3().setFromObject(glove, true);
    const size = bounds.getSize(new THREE.Vector3());
    const longestDimension = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(longestDimension) || longestDimension < 0.001) {
      throw new Error(name + " has invalid world-space glove bounds.");
    }
    glove.scale.multiplyScalar(0.19 / longestDimension);
    glove.updateMatrixWorld(true);
    const worldBounds = new THREE.Box3().setFromObject(glove, true);
    const worldSize = worldBounds.getSize(new THREE.Vector3());
    const longestWorldDimension = Math.max(worldSize.x, worldSize.y, worldSize.z);
    if (!Number.isFinite(longestWorldDimension) || longestWorldDimension < 0.001) {
      throw new Error(name + " has invalid world-space glove bounds.");
    }
    glove.scale.multiplyScalar(TARGET_GLOVE_WORLD_DIMENSION_METRES / longestWorldDimension);
    glove.userData.trcGloveFitLongestWorldDimension = TARGET_GLOVE_WORLD_DIMENSION_METRES;
    glove.updateMatrixWorld(true);
  };

  attach(leftGloveSource, leftHand, fighterLabel + "-glove-left");
  attach(rightGloveSource, rightHand, fighterLabel + "-glove-right");
  return 2;
}

function keepRetargetedFighterAnchored(
  clip: THREE.AnimationClip,
  hips: THREE.Bone,
): THREE.AnimationClip {
  const tracks = clip.tracks.map((track) => {
    if (!track.name.includes("Hips") || !track.name.endsWith(".position") || !(track instanceof THREE.VectorKeyframeTrack)) {
      return track;
    }

    // Root horizontal movement belongs to the authoritative ring movement
    // system. Preserve vertical body bob, but do not let an Ara3D source
    // offset move the alternative boxer onto Ara3D's comparison pedestal.
    const values = Float32Array.from(track.values);
    for (let index = 0; index + 2 < values.length; index += 3) {
      values[index] = hips.position.x;
      values[index + 2] = hips.position.z;
    }
    return new THREE.VectorKeyframeTrack(track.name, track.times, values, track.getInterpolation());
  });

  return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}

function normaliseAndPlace(
  root: THREE.Object3D,
  targetX: number,
): { height: number; scale: number } {
  root.updateMatrixWorld(true);
  const initialBounds = new THREE.Box3().setFromObject(root, true);
  const initialHeight = initialBounds.getSize(new THREE.Vector3()).y;
  if (!Number.isFinite(initialHeight) || initialHeight < 0.001) {
    throw new Error("Could not calculate a valid skinned-model height.");
  }

  // Normalise the two candidates to the same displayed height. This also
  // compensates for the alternative GLB's embedded 0.01 armature scale.
  const scale = DISPLAY_HEIGHT_METRES / initialHeight;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(root, true);
  const centre = bounds.getCenter(new THREE.Vector3());
  root.position.x += targetX - centre.x;
  root.position.y -= bounds.min.y;
  root.position.z -= centre.z;
  root.updateMatrixWorld(true);

  return { height: initialHeight, scale };
}

function modelMetrics(
  root: THREE.Object3D,
  mesh: THREE.SkinnedMesh,
  gltf: GLTF,
  normalisation: { height: number; scale: number },
): ModelMetrics {
  return {
    joints: mesh.skeleton.bones.length,
    triangles: countTriangles(root),
    materials: countMaterials(root),
    textures: countTextures(root),
    clips: gltf.animations.length,
    height: normalisation.height,
    scale: normalisation.scale,
    gloves: 0,
    gloveFitMetres: 0,
  };
}

function disposeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material) continue;
      const candidate = material as THREE.MeshStandardMaterial;
      candidate.map?.dispose();
      candidate.normalMap?.dispose();
      candidate.roughnessMap?.dispose();
      candidate.metalnessMap?.dispose();
      candidate.emissiveMap?.dispose();
      candidate.alphaMap?.dispose();
      material.dispose();
    }
  });
}

export function BoxerComparisonLab() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const runtimeRef = useRef<LabRuntime | null>(null);
  const autoRotateRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedClip, setSelectedClip] = useState<ClipId>("fighting_idle");
  const [paused, setPaused] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [showGloves, setShowGloves] = useState(true);
  const [status, setStatus] = useState("Loading the two committed boxer models…");
  const [retargetStatus, setRetargetStatus] = useState("Waiting for models");
  const [diagnostics, setDiagnostics] = useState<LabDiagnostics | null>(null);
  const [renderProfile, setRenderProfile] = useState<RenderProfile | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frameId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#080e1a");
    const isCompactViewport = window.matchMedia("(max-width: 768px)").matches;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, isCompactViewport ? 1 : 1.25);
    const targetFps = isCompactViewport ? 30 : 60;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isCompactViewport,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(pixelRatio);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = !isCompactViewport;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      setRenderProfile({
        label: isCompactViewport ? "Mobile efficiency · stacked fighters" : "Desktop balanced · side-by-side",
        pixelRatio,
        shadows: !isCompactViewport,
        targetFps,
      });
      renderer.domElement.style.display = "block";
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      host.replaceChildren(renderer.domElement);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "WebGL could not be initialised.");
      setLoading(false);
      return;
    }

    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 40);
    camera.position.set(0, 1.28, 5.15);
    camera.lookAt(0, 0.96, 0);

    scene.add(new THREE.HemisphereLight("#dbeafe", "#172033", 1.8));
    const keyLight = new THREE.DirectionalLight("#fff1dc", 2.7);
    keyLight.position.set(-3.5, 5, 4);
    keyLight.castShadow = !isCompactViewport;
    const shadowMapSize = isCompactViewport ? 512 : 1024;
    keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight("#8eb6ff", 1.1);
    fillLight.position.set(4, 2.5, -2);
    scene.add(fillLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 8),
      new THREE.MeshStandardMaterial({ color: "#111c2e", roughness: 0.86, metalness: 0.08 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.012;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(12, 24, "#34445e", "#202d42");
    grid.position.y = 0.002;
    scene.add(grid);

    const araPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.72, 0.10, 40),
      new THREE.MeshStandardMaterial({ color: "#27364d", metalness: 0.45, roughness: 0.42 }),
    );
    araPedestal.position.set(-1.12, 0.045, 0);
    araPedestal.castShadow = true;
    araPedestal.receiveShadow = true;
    scene.add(araPedestal);

    const alternativePedestal = araPedestal.clone();
    alternativePedestal.material = (araPedestal.material as THREE.MeshStandardMaterial).clone();
    alternativePedestal.position.x = 1.12;
    scene.add(alternativePedestal);

    let araMixer: THREE.AnimationMixer | null = null;
    let alternativeMixer: THREE.AnimationMixer | null = null;
    let activeAraAction: THREE.AnimationAction | null = null;
    let activeAlternativeAction: THREE.AnimationAction | null = null;
    const pendingActionStops: Array<{ action: THREE.AnimationAction; remaining: number }> = [];
    let araRoot: THREE.Object3D | null = null;
    let alternativeRoot: THREE.Object3D | null = null;
    let araMesh: THREE.SkinnedMesh | null = null;
    let alternativeMesh: THREE.SkinnedMesh | null = null;
    let araGltf: GLTF | null = null;
    let profile: ReturnType<typeof buildBoxerRetargetProfile> | null = null;

    const updateSize = () => {
      if (!renderer || !host) return;
      const width = Math.max(320, host.clientWidth);
      const height = Math.max(360, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = isCompactViewport ? width / Math.max(1, height / 2) : width / height;
      camera.updateProjectionMatrix();
    };

    resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(host);
    updateSize();

    const loader = new GLTFLoader();
    Promise.all([
      loader.loadAsync(ARA_MODEL_URL),
      loader.loadAsync(ALTERNATIVE_MODEL_URL),
      loader.loadAsync(BOXING_GLOVES_URL),
    ])
      .then(([loadedAra, loadedAlternative, loadedGloves]) => {
        if (disposed) return;

        araGltf = loadedAra;
        araRoot = SkeletonUtils.clone(loadedAra.scene);
        alternativeRoot = SkeletonUtils.clone(loadedAlternative.scene);
        araMesh = findSkinnedMesh(araRoot);
        alternativeMesh = findSkinnedMesh(alternativeRoot);

        // The GLB armature is 0.01-scaled but its vertices are already metres.
        // Remove only that redundant parent scale in this clone, restore the
        // metre-space bind matrix, and rebuild the rest pose from inverse binds.
        const armatureRoot = alternativeMesh.parent;
        if (!armatureRoot) {
          throw new Error("Alternative boxer mesh is missing its Armature parent.");
        }
        armatureRoot.scale.set(1, 1, 1);
        alternativeMesh.bindMatrix.identity();
        alternativeMesh.bindMode = THREE.AttachedBindMode;
        alternativeMesh.skeleton.pose();
        alternativeRoot.updateMatrixWorld(true);

        const araNormalisation = normaliseAndPlace(araRoot, -1.12);
        const alternativeNormalisation = normaliseAndPlace(alternativeRoot, 1.12);
        alternativeRoot.updateMatrixWorld(true);
        scene.add(araRoot, alternativeRoot);

        araRoot.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = !isCompactViewport;
            mesh.receiveShadow = !isCompactViewport;
          }
        });
        alternativeRoot.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = !isCompactViewport;
            mesh.receiveShadow = !isCompactViewport;
          }
        });

        araMesh.skeleton.pose();
        alternativeMesh.skeleton.pose();
        araRoot.updateMatrixWorld(true);
        alternativeRoot.updateMatrixWorld(true);

        const araGloveAttachments = attachBoxingGloves(loadedGloves.scene, araMesh, "ara3d");
        const alternativeGloveAttachments = attachBoxingGloves(loadedGloves.scene, alternativeMesh, "alternative");
        araRoot.updateMatrixWorld(true);
        alternativeRoot.updateMatrixWorld(true);

        araMixer = new THREE.AnimationMixer(araRoot);
        // SkeletonUtils.retargetClip emits .bones[BoneName] tracks, so the
        // alternative's mixer is rooted at its SkinnedMesh rather than Scene.
        alternativeMixer = new THREE.AnimationMixer(alternativeMesh);

        profile = buildBoxerRetargetProfile(
          alternativeMesh.skeleton.bones.map((bone) => bone.name),
          araMesh.skeleton.bones.map((bone) => bone.name),
        );

        const araStats = modelMetrics(araRoot, araMesh, loadedAra, araNormalisation);
        const alternativeStats = modelMetrics(
          alternativeRoot,
          alternativeMesh,
          loadedAlternative,
          alternativeNormalisation,
        );
        araStats.gloves = araGloveAttachments;
        alternativeStats.gloves = alternativeGloveAttachments;
        araStats.gloveFitMetres = TARGET_GLOVE_WORLD_DIMENSION_METRES;
        alternativeStats.gloveFitMetres = TARGET_GLOVE_WORLD_DIMENSION_METRES;

        const targetBoneNames = alternativeMesh.skeleton.bones.map((bone) => bone.name);
        const handJoints = targetBoneNames.filter((name) => /hand|wrist/i.test(name));
        const fingerJoints = targetBoneNames.filter((name) =>
          /(thumb|index|middle|ring|pinky|little|finger|phalange|metacarp)/i.test(name),
        );
        const facialJoints = targetBoneNames.filter((name) => /(jaw|eye|eyelid|brow)/i.test(name));

        setDiagnostics({
          ara: araStats,
          alternative: alternativeStats,
          mappedBones: profile.mappedTargetBones.length,
          targetBones: alternativeMesh.skeleton.bones.length,
          missingTargetBones: profile.unmappedTargetBones,
          sourceOnlyBones: profile.sourceOnlyBones.length,
          handJoints,
          fingerJoints,
          facialJoints,
          gloveSkinnedMeshes: countSkinnedMeshes(loadedGloves.scene),
        });

        const play = (clipId: ClipId) => {
          if (!araGltf || !araMixer || !alternativeMixer || !araRoot || !alternativeRoot || !araMesh || !alternativeMesh || !profile) return;
          const clipName = MIXAMO_PREFIX + clipId;
          const sourceClip = araGltf.animations.find((clip) => clip.name === clipName);
          const clipSettings = CLIP_OPTIONS.find((clip) => clip.id === clipId);
          if (!sourceClip || !clipSettings) {
            setRetargetStatus("The selected source clip is missing from the Ara GLB.");
            setStatus("Animation unavailable: " + clipName);
            return;
          }

          // Bake from deterministic bind poses, then cross-fade into the new
          // clip instead of stopping both characters abruptly.
          araMesh.skeleton.pose();
          alternativeMesh.skeleton.pose();

          let retargetedClip: THREE.AnimationClip;
          try {
            const rawRetargetedClip = SkeletonUtils.retargetClip(
              alternativeMesh,
              araMesh.skeleton,
              sourceClip,
              {
                names: profile.names,
                hip: "Hips",
                scale: 1,
                preserveBoneMatrix: true,
                useFirstFramePosition: false,
              },
            );
            araMesh.skeleton.pose();
            alternativeMesh.skeleton.pose();
            const alternativeHips = alternativeMesh.skeleton.bones.find((bone) => bone.name === "Hips");
            if (!alternativeHips) {
              throw new Error("The alternative rig is missing its Hips root bone.");
            }
            retargetedClip = keepRetargetedFighterAnchored(rawRetargetedClip, alternativeHips);
            if (retargetedClip.tracks.length === 0) {
              throw new Error("The retargeter produced no target-bone animation tracks.");
            }
          } catch (cause) {
            araMesh.skeleton.pose();
            alternativeMesh.skeleton.pose();
            const araAction = araMixer.clipAction(sourceClip);
            araAction.reset();
            araAction.enabled = true;
            araAction.setLoop(clipSettings.loop ? THREE.LoopRepeat : THREE.LoopOnce, clipSettings.loop ? Infinity : 1);
            araAction.clampWhenFinished = !clipSettings.loop;
            araAction.play();
            if (activeAraAction && activeAraAction !== araAction) {
              araAction.crossFadeFrom(activeAraAction, ANIMATION_CROSSFADE_SECONDS, false);
              pendingActionStops.push({ action: activeAraAction, remaining: ANIMATION_CROSSFADE_SECONDS + 0.04 });
            } else {
              araAction.fadeIn(0.12);
            }
            activeAraAction = araAction;
            if (activeAlternativeAction) {
              activeAlternativeAction.fadeOut(ANIMATION_CROSSFADE_SECONDS);
              pendingActionStops.push({ action: activeAlternativeAction, remaining: ANIMATION_CROSSFADE_SECONDS + 0.04 });
              activeAlternativeAction = null;
            }
            setRetargetStatus("FAILED — " + (cause instanceof Error ? cause.message : String(cause)));
            setStatus("Ara3D is playing; the alternative remains in its bind pose for this clip.");
            return;
          }

          // retargetClip samples the target through every frame and leaves it
          // at the final sampled pose. Restore bind pose before creating actions.
          araMesh.skeleton.pose();
          alternativeMesh.skeleton.pose();
          araRoot.updateMatrixWorld(true);
          alternativeRoot.updateMatrixWorld(true);

          const araAction = araMixer.clipAction(sourceClip);
          const alternativeAction = alternativeMixer.clipAction(retargetedClip);
          const loopMode = clipSettings.loop ? THREE.LoopRepeat : THREE.LoopOnce;
          const repetitions = clipSettings.loop ? Infinity : 1;

          for (const action of [araAction, alternativeAction]) {
            action.reset();
            action.enabled = true;
            action.setLoop(loopMode, repetitions);
            action.clampWhenFinished = !clipSettings.loop;
            action.timeScale = 1;
            action.play();
          }

          if (activeAraAction && activeAraAction !== araAction) {
            araAction.crossFadeFrom(activeAraAction, ANIMATION_CROSSFADE_SECONDS, false);
            pendingActionStops.push({ action: activeAraAction, remaining: ANIMATION_CROSSFADE_SECONDS + 0.04 });
          } else {
            araAction.fadeIn(0.12);
          }
          if (activeAlternativeAction && activeAlternativeAction !== alternativeAction) {
            alternativeAction.crossFadeFrom(activeAlternativeAction, ANIMATION_CROSSFADE_SECONDS, false);
            pendingActionStops.push({ action: activeAlternativeAction, remaining: ANIMATION_CROSSFADE_SECONDS + 0.04 });
          } else {
            alternativeAction.fadeIn(0.12);
          }
          activeAraAction = araAction;
          activeAlternativeAction = alternativeAction;

          setRetargetStatus(
            "PASSED — " + retargetedClip.tracks.length + " tracks retargeted; " +
            profile.mappedTargetBones.length + " of " + alternativeMesh.skeleton.bones.length +
            " target bones mapped; " + profile.unmappedTargetBones.length + " unmapped.",
          );
          setStatus("Playing the same source clip on both models: " + clipSettings.label + ".");
        };

        const reset = () => {
          araMixer?.stopAllAction();
          alternativeMixer?.stopAllAction();
          pendingActionStops.length = 0;
          activeAraAction = null;
          activeAlternativeAction = null;
          araMesh?.skeleton.pose();
          alternativeMesh?.skeleton.pose();
          setRetargetStatus("Reset to bind poses.");
          setStatus("Both models reset.");
        };

        runtimeRef.current = {
          play,
          pause(value) {
            if (araMixer) araMixer.timeScale = value ? 0 : 1;
            if (alternativeMixer) alternativeMixer.timeScale = value ? 0 : 1;
          },
          reset,
          setGlovesVisible(visible) {
            for (const root of [araRoot, alternativeRoot]) {
              root?.traverse((object) => {
                if (object.name.endsWith("-glove-left") || object.name.endsWith("-glove-right")) {
                  object.visible = visible;
                }
              });
            }
          },
          dispose() {
            araMixer?.stopAllAction();
            alternativeMixer?.stopAllAction();
          },
        };

        setError("");
        setLoading(false);
        setStatus("Both models loaded. Select a boxing clip and play the A/B test.");
      })
      .catch((cause) => {
        if (disposed) return;
        setError(cause instanceof Error ? cause.message : "The boxer models could not be loaded.");
        setStatus("Model loading failed.");
        setLoading(false);
      });

    let previous = performance.now();
    let lastRender = previous;
    const renderInterval = 1000 / targetFps;
    const tick = (now: number) => {
      if (disposed || !renderer) return;
      frameId = requestAnimationFrame(tick);
      if (document.hidden) {
        previous = now;
        lastRender = now;
        return;
      }
      const delta = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      araMixer?.update(delta);
      alternativeMixer?.update(delta);

      for (let index = pendingActionStops.length - 1; index >= 0; index -= 1) {
        const pending = pendingActionStops[index];
        pending.remaining -= delta;
        if (pending.remaining <= 0) {
          pending.action.stop();
          pendingActionStops.splice(index, 1);
        }
      }

      if (autoRotateRef.current && !prefersReducedMotion) {
        const yaw = Math.sin(now * 0.00028) * 0.14;
        if (araRoot) araRoot.rotation.y = yaw;
        if (alternativeRoot) alternativeRoot.rotation.y = yaw;
      }

      if (now - lastRender >= renderInterval) {
        if (isCompactViewport && araRoot && alternativeRoot) {
          const renderWidth = renderer.domElement.width;
          const renderHeight = renderer.domElement.height;
          const panelHeight = Math.floor(renderHeight / 2);
          const panelAspect = renderWidth / Math.max(1, panelHeight);
          camera.aspect = panelAspect;
          camera.updateProjectionMatrix();
          renderer.setScissorTest(true);

          // Portrait layout: show one full-size fighter in each panel so the
          // two 1.82 m characters remain legible on a narrow mobile screen.
          alternativeRoot.visible = false;
          alternativePedestal.visible = false;
          araPedestal.visible = true;
          araRoot.visible = true;
          camera.position.set(-1.12, 1.28, 4.6);
          camera.lookAt(-1.12, 0.96, 0);
          renderer.setViewport(0, panelHeight, renderWidth, renderHeight - panelHeight);
          renderer.setScissor(0, panelHeight, renderWidth, renderHeight - panelHeight);
          renderer.render(scene, camera);

          araRoot.visible = false;
          araPedestal.visible = false;
          alternativePedestal.visible = true;
          alternativeRoot.visible = true;
          camera.position.set(1.12, 1.28, 4.6);
          camera.lookAt(1.12, 0.96, 0);
          renderer.setViewport(0, 0, renderWidth, panelHeight);
          renderer.setScissor(0, 0, renderWidth, panelHeight);
          renderer.render(scene, camera);

          araRoot.visible = true;
          alternativeRoot.visible = true;
          araPedestal.visible = true;
          alternativePedestal.visible = true;
          renderer.setScissorTest(false);
        } else {
          renderer.render(scene, camera);
        }
        lastRender = now;
      }
    };
    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      runtimeRef.current?.dispose();
      runtimeRef.current = null;
      disposeScene(scene);
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  useEffect(() => {
    if (!loading && !error) {
      runtimeRef.current?.play(selectedClip);
      setPaused(false);
    }
  }, [selectedClip, loading, error]);

  useEffect(() => {
    runtimeRef.current?.pause(paused);
  }, [paused]);

  useEffect(() => {
    runtimeRef.current?.setGlovesVisible(showGloves);
  }, [showGloves]);

  const selectedLabel = CLIP_OPTIONS.find((clip) => clip.id === selectedClip)?.label ?? selectedClip;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-400">TRC Boxing · Experimental lab</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">Boxer character A/B comparison</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
            Both fighters wear the same TRC left/right glove assets, attached to their own hand bones. The alternative asset's commercial-use licence is approved; the live Boxing character remains unchanged while this prototype is evaluated.
          </p>
        </div>
        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-200">
          NOT PRODUCTION
        </span>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-[#080e1a]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-900/90 px-4 py-3">
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
            <span className="text-sky-300">LEFT · CURRENT ARA3D</span>
            <span className="text-amber-300">RIGHT · ALTERNATIVE RIG</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={(event) => setAutoRotate(event.target.checked)}
                className="accent-amber-400"
              />
              Slow turntable
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={showGloves}
                disabled={loading || Boolean(error)}
                onChange={(event) => setShowGloves(event.target.checked)}
                className="accent-amber-400"
              />
              Show TRC gloves
            </label>
          </div>
        </div>
        <div ref={hostRef} className="relative h-[420px] w-full sm:h-[540px]" data-testid="boxing-character-ab-canvas">
          {loading && (
            <div className="absolute inset-0 z-10 grid place-items-center bg-[#080e1a] text-sm text-slate-300">
              Loading both character models and their skeletons…
            </div>
          )}
          {error && (
            <div className="absolute inset-0 z-20 grid place-items-center bg-[#080e1a]/95 p-6 text-center text-sm text-red-300">
              {error}
            </div>
          )}
          <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-sky-400/30 bg-slate-950/85 px-3 py-2 text-xs font-bold text-sky-200">
            ARA3D · 69 JOINTS
          </div>
          <div className="pointer-events-none absolute right-3 bottom-3 top-auto z-10 rounded-lg border border-amber-400/30 bg-slate-950/85 px-3 py-2 text-xs font-bold text-amber-200 sm:bottom-auto sm:top-3">
            BOXER-RIGGED · 24 JOINTS
          </div>
        </div>
      </div>

      {renderProfile && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-xs text-slate-400">
          <span className="font-bold text-slate-200">Render profile: {renderProfile.label}</span>
          <span>{renderProfile.pixelRatio.toFixed(2)}× pixel ratio</span>
          <span>{renderProfile.shadows ? "Dynamic shadows enabled" : "Dynamic shadows disabled"}</span>
          <span>{renderProfile.targetFps} FPS render target</span>
          <span>Background tab rendering pauses automatically</span>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <ModelMetricsCard title="Current Ara3D fighter" metrics={diagnostics?.ara} accent="sky" />
        <ModelMetricsCard title="Alternative boxer-rigged" metrics={diagnostics?.alternative} accent="amber" />
      </div>

      <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">Animation retarget test</h2>
            <p className="mt-1 text-sm text-slate-400">
              The same Ara3D/Mixamo clip is played on both gloved characters. TRC gloves follow each model's LeftHand and RightHand bones; the right-hand model uses Three.js SkeletonUtils.retargetClip with an explicit bone-name map.
            </p>
          </div>
          <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-300">
            {selectedLabel}
          </span>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <select
            value={selectedClip}
            onChange={(event) => setSelectedClip(event.target.value as ClipId)}
            disabled={loading || Boolean(error)}
            className="min-h-11 flex-1 rounded-xl border border-slate-600 bg-slate-950 px-3 text-sm text-white outline-none focus:border-amber-400"
          >
            {CLIP_OPTIONS.map((clip) => (
              <option key={clip.id} value={clip.id}>{clip.label}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => { runtimeRef.current?.play(selectedClip); setPaused(false); }}
            className="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 disabled:opacity-40"
          >
            Replay both
          </button>
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => setPaused((value) => !value)}
            className="rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40"
          >
            {paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => { runtimeRef.current?.reset(); setPaused(false); }}
            className="rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-bold text-slate-300 disabled:opacity-40"
          >
            Reset pose
          </button>
        </div>
        <p className="mt-3 text-sm text-slate-300" role="status">{status}</p>
        <p className="mt-1 text-sm font-semibold text-amber-200" role="status">{retargetStatus}</p>

        {diagnostics && (
          <div className="mt-4 grid gap-3 border-t border-slate-700 pt-4 text-sm sm:grid-cols-3">
            <div>
              <p className="font-bold text-white">Retarget profile</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.mappedBones} of {diagnostics.targetBones} alternative bones have a source mapping.
              </p>
              <p className="mt-1 text-slate-400">
                Unmapped alternative helper bones: {diagnostics.missingTargetBones.join(", ") || "none"}.
              </p>
            </div>
            <div>
              <p className="font-bold text-white">Hand and face articulation</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.handJoints.length} hand anchors · {diagnostics.fingerJoints.length} finger joints · {diagnostics.facialJoints.length} jaw/eye joints.
              </p>
              <p className="mt-1 text-slate-400">
                The hand surfaces follow the existing hand/arm skin weights; there are no independent finger or facial deformation channels. TRC’s current core boxing clips contain no finger-scale tracks, so this is mainly a future bare-hand/gesture limitation rather than a missing control in the existing gloved punch-and-guard set.
              </p>
            </div>
            <div>
              <p className="font-bold text-white">Glove rigging</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.gloveSkinnedMeshes === 0 ? "Static TRC glove accessories" : diagnostics.gloveSkinnedMeshes + " skinned glove meshes"}.
              </p>
              <p className="mt-1 text-slate-400">
                Use “Show TRC gloves” to compare the underlying hand shape. The glove meshes follow the wrist/hand anchors but do not articulate independently.
              </p>
            </div>
            <div className="sm:col-span-3">
              <p className="font-bold text-white">Bones absent from alternative</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.sourceOnlyBones} Ara3D source bones are not represented by this rig. Their channels are intentionally omitted rather than assigned to invented substitutes.
              </p>
            </div>
          </div>
        )}
      </section>

      <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-xs leading-5 text-slate-400">
        <strong className="text-slate-200">Prototype scope:</strong> equal displayed height is used for visual comparison, not to assert equal real-world scale. Retargeting is still under evaluation and does not yet replace the production rig, collision model, customization, glove attachments, entrance robe or match engine. The alternative asset's commercial-use licence has been approved; remaining work is technical and product validation.
      </div>
    </div>
  );
}

function ModelMetricsCard({
  title,
  metrics,
  accent,
}: {
  title: string;
  metrics?: ModelMetrics;
  accent: "sky" | "amber";
}) {
  const titleColor = accent === "sky" ? "text-sky-200" : "text-amber-200";
  const accentBorder = accent === "sky" ? "border-sky-400/30" : "border-amber-400/30";
  return (
    <section className={"rounded-2xl border bg-slate-900/70 p-4 " + accentBorder}>
      <h3 className={"font-bold " + titleColor}>{title}</h3>
      {!metrics ? (
        <p className="mt-3 text-sm text-slate-500">Reading model data…</p>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <Metric label="Joints" value={metrics.joints.toLocaleString()} />
          <Metric label="Triangles" value={metrics.triangles.toLocaleString()} />
          <Metric label="Materials" value={metrics.materials.toLocaleString()} />
          <Metric label="Texture maps" value={metrics.textures.toLocaleString()} />
          <Metric label="Embedded clips" value={metrics.clips.toLocaleString()} />
          <Metric label="Gloves attached" value={metrics.gloves.toLocaleString()} />
          <Metric label="Glove fit target" value={metrics.gloveFitMetres.toFixed(2) + " m"} />
          <Metric label="Scale to 1.82m" value={metrics.scale.toFixed(3) + "×"} />
        </div>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 font-mono text-base font-bold tabular-nums text-white">{value}</p>
    </div>
  );
}
