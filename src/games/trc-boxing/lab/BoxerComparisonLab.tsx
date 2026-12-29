"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  FACE_CLIP_NAMES,
  HAND_POSE_CLIP_NAMES,
  buildBodyOnlyRetargetProfile,
  extractTrackBoneName,
  isFacialBoneName,
  isFingerBoneName,
  shouldKeepTrackForFace,
  shouldKeepTrackForHandSide,
  type FaceClipName,
  type HandOverlaySide,
  type HandPoseClipName,
} from "./BoxerRetargetProfile";

const FACE_CLIP_LABELS: Readonly<Record<FaceClipName, string>> = {
  face_neutral: "Neutral face",
  face_jaw_open: "Jaw open (shout / breathe)",
  face_jaw_clench: "Jaw clench",
  face_eyes_left_right: "Eyes left ↔ right",
  face_eyes_up_down: "Eyes up ↕ down",
};

const ARA_MODEL_URL = "/assets/boxing/characters/boxer_male_ara.glb";
const ALTERNATIVE_MODEL_URL = "/assets/boxing/lab/boxer-rigged-fingers-runtime.glb";
const BOXING_GLOVES_URL = "/assets/boxing/cosmetics/gloves_pack.glb";
const FITTED_ALT_GLOVES_URL = "/assets/boxing/lab/gloves_fitted_alt.glb";
const MMA_ALT_GLOVES_URL = "/assets/boxing/lab/gloves_mma_alt.glb";
const MIXAMO_PREFIX = "trc-boxing-mixamo/";
const DISPLAY_HEIGHT_METRES = 1.82;
const TARGET_GLOVE_WORLD_DIMENSION_METRES = 0.19;
const ANIMATION_CROSSFADE_SECONDS = 0.22;
const HAND_POSE_CROSSFADE_SECONDS = 0.18;

const HAND_POSE_LABELS: Readonly<Record<HandPoseClipName, string>> = {
  pose_open_hand: "Open hand",
  pose_relaxed_natural: "Relaxed natural",
  pose_partial_curl: "Partial curl",
  pose_closed_fist: "Closed fist",
  pose_thumb_opposition: "Thumb opposition",
  pose_thumb_touch_index: "Thumb touch index",
  pose_index_extended: "Index extended",
  pose_indep_middle_ring_pinky_curls: "Independent curls (M/R/P)",
  pose_wide_spread: "Wide spread",
  pose_boxing_guard_closed_fists: "Guard (closed fists)",
};

type CameraPresetId = "full" | "guard" | "face" | "left_hand" | "right_hand";
type GloveStyleId = "boxing" | "mma" | "none";

const CAMERA_PRESETS: Readonly<Record<CameraPresetId, { label: string }>> = {
  full: { label: "Full body" },
  guard: { label: "Guard & hands" },
  face: { label: "Head & face" },
  left_hand: { label: "Left hand" },
  right_hand: { label: "Right hand" },
};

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
  handPoseClips: string[];
  faceClips: string[];
  bodyClips: string[];
}

interface LabRuntime {
  play: (clipId: ClipId) => void;
  setHandPose: (side: HandOverlaySide, pose: HandPoseClipName) => void;
  setFaceClip: (clip: FaceClipName) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  pause: (paused: boolean) => void;
  reset: () => void;
  setGloveStyle: (style: GloveStyleId) => void;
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
  if (matches.length === 0) throw new Error("The GLB does not contain a skinned mesh.");
  // Return the primary body mesh (largest vertex count) when facial sub-meshes
  // such as char1_eyes / char1_mouth share the same Armature skeleton.
  return matches.reduce((best, candidate) => {
    const bestCount = best.geometry.getAttribute("position")?.count ?? 0;
    const candCount = candidate.geometry.getAttribute("position")?.count ?? 0;
    return candCount > bestCount ? candidate : best;
  });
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

function attachFittedAlternativeGloves(
  fittedPack: THREE.Object3D,
  targetMesh: THREE.SkinnedMesh,
  groupPrefix = "alternative-glove",
  initialVisible = true,
): number {
  const targetBones = targetMesh.skeleton.bones;
  const targetIndexByName = new Map(targetBones.map((bone, index) => [bone.name, index]));
  const parentObj = targetMesh.parent;
  if (!parentObj) {
    throw new Error("Alternative boxer SkinnedMesh is missing its Armature parent.");
  }

  // Locate ALL exported finger-skinned glove primitives per hand (GLTFLoader
  // splits a multi-material Blender mesh into a Group of SkinnedMesh children:
  // glove_leather, glove_cuff, glove_trim) and rebind every primitive directly
  // onto targetMesh's live 57-joint skeleton with bone-name-remapped skinIndex.
  const leftSources: THREE.SkinnedMesh[] = [];
  const rightSources: THREE.SkinnedMesh[] = [];
  const resolveSide = (object: THREE.Object3D): "left" | "right" | null => {
    let cursor: THREE.Object3D | null = object;
    while (cursor) {
      const lower = cursor.name.toLowerCase();
      if (lower.includes("left")) return "left";
      if (lower.includes("right")) return "right";
      cursor = cursor.parent;
    }
    return null;
  };
  fittedPack.traverse((object) => {
    if (!(object as THREE.SkinnedMesh).isSkinnedMesh) return;
    const mesh = object as THREE.SkinnedMesh;
    const side = resolveSide(mesh);
    if (side === "left") leftSources.push(mesh);
    else if (side === "right") rightSources.push(mesh);
  });
  if (leftSources.length === 0 || rightSources.length === 0) {
    throw new Error("Skinned glove GLB is missing left/right SkinnedMesh nodes.");
  }

  const bindGroup = (sources: THREE.SkinnedMesh[], groupName: string) => {
    const group = new THREE.Group();
    group.name = groupName;
    group.visible = initialVisible;
    group.userData.trcGloveFitMode = "skinned_57_joint";
    parentObj.add(group);
    for (const source of sources) {
      const geom = source.geometry.clone();
      const skinIdxAttr = geom.getAttribute("skinIndex");
      if (skinIdxAttr && source.skeleton) {
        const remapped = new Uint16Array(skinIdxAttr.count * 4);
        const srcBones = source.skeleton.bones;
        for (let i = 0; i < skinIdxAttr.count; i += 1) {
          for (let k = 0; k < 4; k += 1) {
            const oldIdx = skinIdxAttr.array[i * 4 + k] ?? 0;
            const bname = srcBones[oldIdx]?.name;
            remapped[i * 4 + k] = bname !== undefined ? (targetIndexByName.get(bname) ?? 0) : 0;
          }
        }
        geom.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(remapped, 4));
      }
      const mat = Array.isArray(source.material)
        ? source.material.map((m) => m.clone())
        : source.material.clone();
      const glove = new THREE.SkinnedMesh(geom, mat);
      glove.name = source.name;
      glove.position.copy(targetMesh.position);
      glove.quaternion.copy(targetMesh.quaternion);
      glove.scale.copy(targetMesh.scale);
      glove.castShadow = targetMesh.castShadow;
      glove.receiveShadow = targetMesh.receiveShadow;
      glove.frustumCulled = false;
      glove.userData.trcGloveFitMode = "skinned_57_joint";
      group.add(glove);
      glove.bind(targetMesh.skeleton, targetMesh.bindMatrix.clone());
      glove.updateMatrixWorld(true);
    }
    group.updateMatrixWorld(true);
  };

  bindGroup(leftSources, `${groupPrefix}-left`);
  bindGroup(rightSources, `${groupPrefix}-right`);
  return 2;
}

function filterClipToSide(
  sourceClip: THREE.AnimationClip,
  side: HandOverlaySide,
  includeBodyTracks = false,
): THREE.AnimationClip {
  const tracks = sourceClip.tracks.filter((track) =>
    shouldKeepTrackForHandSide(track.name, side, includeBodyTracks),
  );
  return new THREE.AnimationClip(
    `${sourceClip.name}__${side}`,
    Math.max(0.05, sourceClip.duration),
    tracks,
    sourceClip.blendMode,
  );
}

function stripFingerTracks(clip: THREE.AnimationClip): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    const boneName = extractTrackBoneName(track.name);
    return !boneName || (!isFingerBoneName(boneName) && !isFacialBoneName(boneName));
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}

function filterClipToFace(sourceClip: THREE.AnimationClip): THREE.AnimationClip {
  const tracks = sourceClip.tracks.filter((track) => shouldKeepTrackForFace(track.name));
  return new THREE.AnimationClip(
    `${sourceClip.name}__face`,
    Math.max(0.05, sourceClip.duration),
    tracks,
    sourceClip.blendMode,
  );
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
  const cameraPresetRef = useRef<CameraPresetId>("full");
  const demoTimerRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedClip, setSelectedClip] = useState<ClipId>("fighting_idle");
  const [leftHandPose, setLeftHandPose] = useState<HandPoseClipName>("pose_closed_fist");
  const [rightHandPose, setRightHandPose] = useState<HandPoseClipName>("pose_closed_fist");
  const [faceClip, setFaceClip] = useState<FaceClipName>("face_neutral");
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>("full");
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoStepLabel, setDemoStepLabel] = useState("");
  const [paused, setPaused] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [gloveStyle, setGloveStyle] = useState<GloveStyleId>("boxing");
  const [status, setStatus] = useState("Loading the Ara3D baseline and 57-joint alternative rig…");
  const [retargetStatus, setRetargetStatus] = useState("Waiting for models");
  const [diagnostics, setDiagnostics] = useState<LabDiagnostics | null>(null);
  const [renderProfile, setRenderProfile] = useState<RenderProfile | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
    runtimeRef.current?.setCameraPreset(cameraPreset);
    if (cameraPreset !== "full") {
      setAutoRotate(false);
    }
  }, [cameraPreset]);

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
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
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
    let leftHandMixer: THREE.AnimationMixer | null = null;
    let rightHandMixer: THREE.AnimationMixer | null = null;
    let faceMixer: THREE.AnimationMixer | null = null;
    let activeAraAction: THREE.AnimationAction | null = null;
    let activeAlternativeAction: THREE.AnimationAction | null = null;
    let activeLeftHandAction: THREE.AnimationAction | null = null;
    let activeRightHandAction: THREE.AnimationAction | null = null;
    let activeFaceAction: THREE.AnimationAction | null = null;
    const pendingActionStops: Array<{ action: THREE.AnimationAction; remaining: number }> = [];
    let araRoot: THREE.Object3D | null = null;
    let alternativeRoot: THREE.Object3D | null = null;
    let araMesh: THREE.SkinnedMesh | null = null;
    let alternativeMesh: THREE.SkinnedMesh | null = null;
    let araGltf: GLTF | null = null;
    let alternativeGltf: GLTF | null = null;
    let profile: ReturnType<typeof buildBodyOnlyRetargetProfile> | null = null;
    const desiredCamPos = new THREE.Vector3(0, 1.28, 5.15);
    const desiredCamTarget = new THREE.Vector3(0, 0.96, 0);
    const currentCamTarget = new THREE.Vector3(0, 0.96, 0);
    const tempBonePos = new THREE.Vector3();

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
      loader.loadAsync(FITTED_ALT_GLOVES_URL),
      loader.loadAsync(MMA_ALT_GLOVES_URL),
    ])
      .then(([loadedAra, loadedAlternative, loadedGloves, loadedFittedGloves, loadedMmaGloves]) => {
        if (disposed) return;

        araGltf = loadedAra;
        alternativeGltf = loadedAlternative;
        araRoot = SkeletonUtils.clone(loadedAra.scene);
        alternativeRoot = SkeletonUtils.clone(loadedAlternative.scene);
        araMesh = findSkinnedMesh(araRoot);
        alternativeMesh = findSkinnedMesh(alternativeRoot);

        // The completed 57-joint runtime GLB exports directly in metre space
        // (unit scale). Guard against legacy 0.01 parents just in case.
        const armatureRoot = alternativeMesh.parent;
        if (armatureRoot && armatureRoot.scale.x < 0.1) {
          armatureRoot.scale.set(1, 1, 1);
          alternativeMesh.bindMatrix.identity();
          alternativeMesh.bindMode = THREE.AttachedBindMode;
          alternativeMesh.skeleton.pose();
          alternativeRoot.updateMatrixWorld(true);
        }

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
        const alternativeGloveAttachments = attachFittedAlternativeGloves(loadedFittedGloves.scene, alternativeMesh, "alternative-glove", true);
        attachFittedAlternativeGloves(loadedMmaGloves.scene, alternativeMesh, "alternative-mma-glove", false);
        araRoot.updateMatrixWorld(true);
        alternativeRoot.updateMatrixWorld(true);

        araMixer = new THREE.AnimationMixer(araRoot);
        // Body retargeting uses .bones[Name] tracks rooted on SkinnedMesh and
        // explicitly excludes all 30 finger bones. Independent Left/Right hand
        // overlay mixers target the Bone nodes under alternativeRoot directly!
        alternativeMixer = new THREE.AnimationMixer(alternativeMesh);
        leftHandMixer = new THREE.AnimationMixer(alternativeRoot);
        rightHandMixer = new THREE.AnimationMixer(alternativeRoot);
        faceMixer = new THREE.AnimationMixer(alternativeRoot);

        profile = buildBodyOnlyRetargetProfile(
          alternativeMesh.skeleton.bones.map((bone) => bone.name),
          araMesh.skeleton.bones.map((bone) => bone.name),
        );

        // Compute rest-pose bone-roll offsets once at rotation.y = 0, lifting the
        // alternative boxer's A-pose arm/forearm chains into Ara3D's T-pose reference
        // so hips, knees, spine, and guard arms all track Ara3D accurately.
        araMesh.skeleton.pose();
        alternativeMesh.skeleton.pose();
        araRoot.updateMatrixWorld(true);
        alternativeRoot.updateMatrixWorld(true);
        const bodyLocalOffsets: Record<string, THREE.Matrix4> = {};
        const qSrcRest = new THREE.Quaternion();
        const qTgtRest = new THREE.Quaternion();
        const armChildMap: Record<string, string> = {
          LeftArm: "LeftForeArm",
          LeftForeArm: "LeftHand",
          RightArm: "RightForeArm",
          RightForeArm: "RightHand",
        };
        const pSrcA = new THREE.Vector3();
        const pSrcB = new THREE.Vector3();
        const pTgtA = new THREE.Vector3();
        const pTgtB = new THREE.Vector3();
        for (const [targetName, sourceName] of Object.entries(profile.names)) {
          const targetBone = alternativeMesh.skeleton.bones.find((bone) => bone.name === targetName);
          const sourceBone = araMesh.skeleton.bones.find((bone) => bone.name === sourceName);
          if (!targetBone || !sourceBone) continue;
          sourceBone.getWorldQuaternion(qSrcRest);
          targetBone.getWorldQuaternion(qTgtRest);
          const qTgtAligned = qTgtRest.clone();
          const childName = armChildMap[targetName];
          if (childName) {
            const tgtChild = alternativeMesh.skeleton.bones.find((bone) => bone.name === childName);
            const srcChild = araMesh.skeleton.bones.find((bone) => bone.name === childName);
            if (tgtChild && srcChild) {
              sourceBone.getWorldPosition(pSrcA);
              srcChild.getWorldPosition(pSrcB);
              targetBone.getWorldPosition(pTgtA);
              tgtChild.getWorldPosition(pTgtB);
              const srcDir = pSrcB.sub(pSrcA).normalize();
              const tgtDir = pTgtB.sub(pTgtA).normalize();
              const qPoseAlign = new THREE.Quaternion().setFromUnitVectors(tgtDir, srcDir);
              qTgtAligned.premultiply(qPoseAlign);
            }
          }
          bodyLocalOffsets[targetName] = new THREE.Matrix4().makeRotationFromQuaternion(
            qSrcRest.clone().invert().multiply(qTgtAligned),
          );
        }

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
        alternativeStats.gloveFitMetres = 0.32;

        const targetBoneNames = alternativeMesh.skeleton.bones.map((bone) => bone.name);
        const handJoints = targetBoneNames.filter((name) => /^(Left|Right)Hand$/i.test(name));
        const fingerJoints = targetBoneNames.filter((name) =>
          /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[1-3]$/.test(name),
        );
        const facialJoints = targetBoneNames.filter((name) => isFacialBoneName(name));
        const handPoseClips = loadedAlternative.animations
          .map((clip) => clip.name)
          .filter((name) => name.startsWith("pose_"));
        const faceClips = loadedAlternative.animations
          .map((clip) => clip.name)
          .filter((name) => name.startsWith("face_"));
        const bodyClips = loadedAlternative.animations
          .map((clip) => clip.name)
          .filter((name) => !name.startsWith("pose_") && !name.startsWith("face_"));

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
          gloveSkinnedMeshes: countSkinnedMeshes(loadedFittedGloves.scene),
          handPoseClips,
          faceClips,
          bodyClips,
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
                localOffsets: bodyLocalOffsets,
                preserveBoneMatrix: true,
                useFirstFramePosition: false,
              } as Parameters<typeof SkeletonUtils.retargetClip>[3] & {
                localOffsets: Record<string, THREE.Matrix4>;
              },
            );
            araMesh.skeleton.pose();
            alternativeMesh.skeleton.pose();
            const alternativeHips = alternativeMesh.skeleton.bones.find((bone) => bone.name === "Hips");
            if (!alternativeHips) {
              throw new Error("The alternative rig is missing its Hips root bone.");
            }
            retargetedClip = stripFingerTracks(keepRetargetedFighterAnchored(rawRetargetedClip, alternativeHips));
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

        const setHandPose = (side: HandOverlaySide, poseName: HandPoseClipName) => {
          if (!alternativeGltf || !leftHandMixer || !rightHandMixer) return;
          const sourceClip = alternativeGltf.animations.find((clip) => clip.name === poseName);
          if (!sourceClip) {
            setStatus("Hand pose clip missing: " + poseName);
            return;
          }
          const applyOne = (targetSide: "left" | "right") => {
            const mixer = targetSide === "left" ? leftHandMixer : rightHandMixer;
            if (!mixer) return;
            const filtered = filterClipToSide(sourceClip, targetSide, false);
            if (filtered.tracks.length === 0) return;
            const nextAction = mixer.clipAction(filtered);
            nextAction.reset();
            nextAction.enabled = true;
            nextAction.setLoop(THREE.LoopRepeat, Infinity);
            nextAction.clampWhenFinished = false;
            nextAction.timeScale = 1;
            nextAction.play();
            const prevAction = targetSide === "left" ? activeLeftHandAction : activeRightHandAction;
            if (prevAction && prevAction !== nextAction) {
              nextAction.crossFadeFrom(prevAction, HAND_POSE_CROSSFADE_SECONDS, false);
              pendingActionStops.push({ action: prevAction, remaining: HAND_POSE_CROSSFADE_SECONDS + 0.04 });
            } else {
              nextAction.fadeIn(0.10);
            }
            if (targetSide === "left") activeLeftHandAction = nextAction;
            else activeRightHandAction = nextAction;
          };
          if (side === "left" || side === "both") applyOne("left");
          if (side === "right" || side === "both") applyOne("right");
        };

        const setFaceClipImpl = (clipName: FaceClipName) => {
          if (!alternativeGltf || !faceMixer) return;
          const sourceClip = alternativeGltf.animations.find((clip) => clip.name === clipName);
          if (!sourceClip) {
            setStatus("Facial clip missing: " + clipName);
            return;
          }
          const filtered = filterClipToFace(sourceClip);
          if (filtered.tracks.length === 0) return;
          const nextAction = faceMixer.clipAction(filtered);
          nextAction.reset();
          nextAction.enabled = true;
          nextAction.setLoop(THREE.LoopRepeat, Infinity);
          nextAction.play();
          if (activeFaceAction && activeFaceAction !== nextAction) {
            nextAction.crossFadeFrom(activeFaceAction, 0.16, false);
            pendingActionStops.push({ action: activeFaceAction, remaining: 0.22 });
          } else {
            nextAction.fadeIn(0.10);
          }
          activeFaceAction = nextAction;
        };

        const setCameraPreset = (preset: CameraPresetId) => {
          if (preset === "full") {
            desiredCamPos.set(0, 1.28, 5.15);
            desiredCamTarget.set(0, 0.96, 0);
          } else if (preset === "guard") {
            desiredCamPos.set(1.12, 1.48, 1.45);
            desiredCamTarget.set(1.12, 1.38, 0.08);
          } else if (preset === "face" && alternativeMesh) {
            const headBone = alternativeMesh.skeleton.bones.find((b) => b.name === "Head");
            if (headBone) {
              headBone.getWorldPosition(tempBonePos);
              desiredCamTarget.set(tempBonePos.x, tempBonePos.y + 0.06, tempBonePos.z + 0.05);
              desiredCamPos.set(tempBonePos.x + 0.08, tempBonePos.y + 0.08, tempBonePos.z + 0.62);
            }
          } else if (preset === "left_hand" && alternativeMesh) {
            const bone = alternativeMesh.skeleton.bones.find((b) => b.name === "LeftHand");
            if (bone) {
              bone.getWorldPosition(tempBonePos);
              desiredCamTarget.copy(tempBonePos);
              desiredCamPos.set(tempBonePos.x + 0.34, tempBonePos.y + 0.04, tempBonePos.z + 0.56);
            }
          } else if (preset === "right_hand" && alternativeMesh) {
            const bone = alternativeMesh.skeleton.bones.find((b) => b.name === "RightHand");
            if (bone) {
              bone.getWorldPosition(tempBonePos);
              desiredCamTarget.copy(tempBonePos);
              desiredCamPos.set(tempBonePos.x - 0.34, tempBonePos.y + 0.04, tempBonePos.z + 0.56);
            }
          }
        };

        const reset = () => {
          araMixer?.stopAllAction();
          alternativeMixer?.stopAllAction();
          leftHandMixer?.stopAllAction();
          rightHandMixer?.stopAllAction();
          faceMixer?.stopAllAction();
          pendingActionStops.length = 0;
          activeAraAction = null;
          activeAlternativeAction = null;
          activeLeftHandAction = null;
          activeRightHandAction = null;
          activeFaceAction = null;
          araMesh?.skeleton.pose();
          alternativeMesh?.skeleton.pose();
          setRetargetStatus("Reset to bind poses.");
          setStatus("Both models reset.");
        };

        runtimeRef.current = {
          play,
          setHandPose,
          setFaceClip: setFaceClipImpl,
          setCameraPreset,
          pause(value) {
            const scale = value ? 0 : 1;
            if (araMixer) araMixer.timeScale = scale;
            if (alternativeMixer) alternativeMixer.timeScale = scale;
            if (leftHandMixer) leftHandMixer.timeScale = scale;
            if (rightHandMixer) rightHandMixer.timeScale = scale;
            if (faceMixer) faceMixer.timeScale = scale;
          },
          reset,
          setGloveStyle(style) {
            araRoot?.traverse((object) => {
              if (object.name === "ara3d-glove-left" || object.name === "ara3d-glove-right") {
                object.visible = style !== "none";
              }
            });
            alternativeRoot?.traverse((object) => {
              if (object.name === "alternative-glove-left" || object.name === "alternative-glove-right") {
                object.visible = style === "boxing";
              } else if (object.name === "alternative-mma-glove-left" || object.name === "alternative-mma-glove-right") {
                object.visible = style === "mma";
              }
            });
          },
          dispose() {
            araMixer?.stopAllAction();
            alternativeMixer?.stopAllAction();
            leftHandMixer?.stopAllAction();
            rightHandMixer?.stopAllAction();
            faceMixer?.stopAllAction();
          },
        };

        setHandPose("both", "pose_closed_fist");
        setFaceClipImpl("face_neutral");
        setError("");
        setLoading(false);
        setStatus("Both models loaded. Use hand-pose overlays, camera presets, or the combat demo.");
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
      leftHandMixer?.update(delta);
      rightHandMixer?.update(delta);
      faceMixer?.update(delta);

      // Smoothly track camera presets (including live hand & face close-ups!)
      if (!isCompactViewport) {
        if (cameraPresetRef.current === "face" && alternativeMesh) {
          const headBone = alternativeMesh.skeleton.bones.find((b) => b.name === "Head");
          if (headBone) {
            headBone.getWorldPosition(tempBonePos);
            desiredCamTarget.set(tempBonePos.x, tempBonePos.y + 0.08, tempBonePos.z + 0.05);
            desiredCamPos.set(tempBonePos.x + 0.08, tempBonePos.y + 0.09, tempBonePos.z + 0.62);
          }
        } else if (cameraPresetRef.current === "left_hand" && alternativeMesh) {
          const bone = alternativeMesh.skeleton.bones.find((b) => b.name === "LeftHand");
          if (bone) {
            bone.getWorldPosition(tempBonePos);
            desiredCamTarget.copy(tempBonePos);
            desiredCamPos.set(tempBonePos.x + 0.34, tempBonePos.y + 0.06, tempBonePos.z + 0.56);
          }
        } else if (cameraPresetRef.current === "right_hand" && alternativeMesh) {
          const bone = alternativeMesh.skeleton.bones.find((b) => b.name === "RightHand");
          if (bone) {
            bone.getWorldPosition(tempBonePos);
            desiredCamTarget.copy(tempBonePos);
            desiredCamPos.set(tempBonePos.x - 0.34, tempBonePos.y + 0.06, tempBonePos.z + 0.56);
          }
        } else if (cameraPresetRef.current === "guard" && alternativeMesh) {
          const lh = alternativeMesh.skeleton.bones.find((b) => b.name === "LeftHand");
          const rh = alternativeMesh.skeleton.bones.find((b) => b.name === "RightHand");
          if (lh && rh) {
            lh.getWorldPosition(tempBonePos);
            const rPos = rh.getWorldPosition(new THREE.Vector3());
            desiredCamTarget.copy(tempBonePos).add(rPos).multiplyScalar(0.5);
            desiredCamPos.set(desiredCamTarget.x, desiredCamTarget.y + 0.14, desiredCamTarget.z + 1.05);
          }
        }
        const lerpAlpha = 1 - Math.exp(-delta * 6);
        camera.position.lerp(desiredCamPos, lerpAlpha);
        currentCamTarget.lerp(desiredCamTarget, lerpAlpha);
        camera.lookAt(currentCamTarget);
      }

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
      if (demoTimerRef.current !== null) {
        window.clearTimeout(demoTimerRef.current);
        demoTimerRef.current = null;
      }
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
    if (!loading && !error) {
      runtimeRef.current?.setHandPose("left", leftHandPose);
    }
  }, [leftHandPose, loading, error]);

  useEffect(() => {
    if (!loading && !error) {
      runtimeRef.current?.setHandPose("right", rightHandPose);
    }
  }, [rightHandPose, loading, error]);

  useEffect(() => {
    if (!loading && !error) {
      runtimeRef.current?.setFaceClip(faceClip);
    }
  }, [faceClip, loading, error]);

  useEffect(() => {
    runtimeRef.current?.pause(paused);
  }, [paused]);

  useEffect(() => {
    runtimeRef.current?.setGloveStyle(gloveStyle);
  }, [gloveStyle]);

  const stopDemo = () => {
    if (demoTimerRef.current !== null) {
      window.clearTimeout(demoTimerRef.current);
      demoTimerRef.current = null;
    }
    setDemoRunning(false);
    setDemoStepLabel("");
  };

  const runCombatDemo = () => {
    stopDemo();
    setDemoRunning(true);
    setCameraPreset("guard");
    const steps: Array<{ label: string; clip: ClipId; left: HandPoseClipName; right: HandPoseClipName; ms: number }> = [
      { label: "1/5 · Guard (closed fists)", clip: "bouncing_fight_idle_with_guard_up", left: "pose_closed_fist", right: "pose_closed_fist", ms: 1600 },
      { label: "2/5 · Left lead jab", clip: "long_head_jab", left: "pose_closed_fist", right: "pose_closed_fist", ms: 1500 },
      { label: "3/5 · Right cross / jab-cross", clip: "jab_cross_long", left: "pose_closed_fist", right: "pose_closed_fist", ms: 1800 },
      { label: "4/5 · Alternating hook combo", clip: "mid_hook_punch_to_the_head", left: "pose_closed_fist", right: "pose_closed_fist", ms: 1700 },
      { label: "5/5 · Return to guard", clip: "bouncing_fight_idle_with_guard_up", left: "pose_closed_fist", right: "pose_closed_fist", ms: 1400 },
    ];
    let idx = 0;
    const advance = () => {
      const step = steps[idx];
      if (!step) {
        setDemoRunning(false);
        setDemoStepLabel("Complete — returned cleanly to guard.");
        demoTimerRef.current = null;
        return;
      }
      setDemoStepLabel(step.label);
      setSelectedClip(step.clip);
      setLeftHandPose(step.left);
      setRightHandPose(step.right);
      idx += 1;
      demoTimerRef.current = window.setTimeout(advance, step.ms);
    };
    advance();
  };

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
              <span>Gloves:</span>
              <select
                value={gloveStyle}
                disabled={loading || Boolean(error)}
                onChange={(event) => setGloveStyle(event.target.value as GloveStyleId)}
                className="rounded-md border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-white"
              >
                <option value="boxing">14oz Boxing (skinned)</option>
                <option value="mma">Open-finger MMA (skinned)</option>
                <option value="none">Bare hands</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={gloveStyle !== "none"}
                disabled={loading || Boolean(error)}
                onChange={(event) => setGloveStyle(event.target.checked ? "boxing" : "none")}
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
            BOXER-RIGGED · 57 JOINTS (30 FINGERS · 3 FACE)
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-950/60 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-300">Camera:</span>
          {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((presetId) => (
            <button
              key={presetId}
              type="button"
              onClick={() => setCameraPreset(presetId)}
              disabled={loading || Boolean(error)}
              className={
                "rounded-lg border px-2.5 py-1 font-semibold transition " +
                (cameraPreset === presetId
                  ? "border-amber-400 bg-amber-400/20 text-amber-200"
                  : "border-slate-700 text-slate-300 hover:border-slate-500")
              }
            >
              {CAMERA_PRESETS[presetId].label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={demoRunning ? stopDemo : runCombatDemo}
          disabled={loading || Boolean(error)}
          className="rounded-lg bg-amber-400 px-3 py-1.5 font-black text-slate-950 disabled:opacity-40"
        >
          {demoRunning ? "Stop demo" : "Run guard → L/R punch demo"}
        </button>
      </div>
      {demoStepLabel && (
        <p className="text-xs font-semibold text-amber-200" role="status">Combat sequence: {demoStepLabel}</p>
      )}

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

        <div className="mt-4 rounded-xl border border-amber-400/25 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-amber-200">Independent 30-bone hand-pose overlay</h3>
              <p className="text-xs text-slate-400">
                Runs on dedicated Left/Right mixers over body-only retargeting so full-body punches never overwrite finger articulation.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                type="button"
                disabled={loading || Boolean(error)}
                onClick={() => { setLeftHandPose("pose_closed_fist"); setRightHandPose("pose_closed_fist"); }}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-200 hover:border-amber-400"
              >
                Both fists
              </button>
              <button
                type="button"
                disabled={loading || Boolean(error)}
                onClick={() => { setLeftHandPose("pose_open_hand"); setRightHandPose("pose_closed_fist"); setGloveStyle("mma"); }}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-200 hover:border-amber-400"
              >
                L open / R fist
              </button>
              <button
                type="button"
                disabled={loading || Boolean(error)}
                onClick={() => { setLeftHandPose("pose_index_extended"); setRightHandPose("pose_thumb_opposition"); setGloveStyle("mma"); }}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-200 hover:border-amber-400"
              >
                L point / R thumb opp
              </button>
              <button
                type="button"
                disabled={loading || Boolean(error)}
                onClick={() => { setLeftHandPose("pose_wide_spread"); setRightHandPose("pose_relaxed_natural"); setGloveStyle("mma"); }}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-slate-200 hover:border-amber-400"
              >
                L spread / R relaxed
              </button>
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-300">
              Left hand (15 finger joints)
              <select
                value={leftHandPose}
                onChange={(event) => setLeftHandPose(event.target.value as HandPoseClipName)}
                disabled={loading || Boolean(error)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 text-sm text-white"
              >
                {HAND_POSE_CLIP_NAMES.map((pose) => (
                  <option key={pose} value={pose}>{HAND_POSE_LABELS[pose]} ({pose})</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-300">
              Right hand (15 finger joints)
              <select
                value={rightHandPose}
                onChange={(event) => setRightHandPose(event.target.value as HandPoseClipName)}
                disabled={loading || Boolean(error)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 text-sm text-white"
              >
                {HAND_POSE_CLIP_NAMES.map((pose) => (
                  <option key={pose} value={pose}>{HAND_POSE_LABELS[pose]} ({pose})</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-300 sm:col-span-2">
              Facial expression (Jaw, LeftEye, RightEye)
              <select
                value={faceClip}
                onChange={(event) => setFaceClip(event.target.value as FaceClipName)}
                disabled={loading || Boolean(error)}
                className="mt-1 min-h-10 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 text-sm text-white"
              >
                {FACE_CLIP_NAMES.map((clip) => (
                  <option key={clip} value={clip}>{FACE_CLIP_LABELS[clip]} ({clip})</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {diagnostics && (
          <div className="mt-4 grid gap-3 border-t border-slate-700 pt-4 text-sm sm:grid-cols-3">
            <div>
              <p className="font-bold text-white">Retarget profile</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.mappedBones} of {diagnostics.targetBones - diagnostics.fingerJoints.length - diagnostics.facialJoints.length} body bones mapped from Ara3D; 30 finger bones and 3 facial bones driven by overlay mixers.
              </p>
              <p className="mt-1 text-slate-400">
                Embedded runtime clips: {diagnostics.handPoseClips.length} hand poses, {diagnostics.faceClips.length} facial clips, {diagnostics.bodyClips.length} body clips ({diagnostics.bodyClips.join(", ") || "none"}).
              </p>
            </div>
            <div>
              <p className="font-bold text-white">Hand and face articulation</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.handJoints.length} hand anchors · {diagnostics.fingerJoints.length} independent finger joints · {diagnostics.facialJoints.length} facial joints ({diagnostics.facialJoints.join(", ")}).
              </p>
              <p className="mt-1 text-slate-400">
                Both hands animate independently across all 10 poses. Smoothed almond eye sockets hold glossy dark-hazel eyeball spheres (±0.32 rad yaw / ±0.22 rad pitch), and the split lip crease opens onto thick mucosa walls, sealed oral cavity, upper & lower teeth, and tongue (0.24 rad shout).
              </p>
            </div>
            <div>
              <p className="font-bold text-white">Glove rigging</p>
              <p className="mt-1 text-slate-300">
                {diagnostics.gloveSkinnedMeshes === 0 ? "Fitted rigid gloves" : "14oz Boxing + Open-finger MMA skinned gloves (" + diagnostics.gloveSkinnedMeshes + " material primitives/pair)"}.
              </p>
              <p className="mt-1 text-slate-400">
                Both pairs bind directly to the live 57-joint skeleton: 14oz Boxing uses 0.42 dome / 0.50 thumb flexion; Open-finger MMA gives each finger its own stall for full spread, pointing, and thumb opposition with gloves ON.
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
