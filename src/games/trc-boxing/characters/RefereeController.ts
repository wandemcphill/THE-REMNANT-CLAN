import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

export type RefereeActionMode = "officiate" | "count" | "wave_off" | "raise_winner";

export interface RefereeHandle {
  group: THREE.Group;
  update: (params: {
    dt: number;
    timeSec: number;
    playerPos: THREE.Vector3;
    cpuPos: THREE.Vector3;
    cameraPos: THREE.Vector3;
    ringSurfaceY: number;
    mode: RefereeActionMode;
    countNumber: number;
    focusPos?: THREE.Vector3;
  }) => void;
  dispose: () => void;
}

const ARA3D_REFEREE_URL = "/assets/avatars/glb/modern_male_mature.glb";
const FALLBACK_REFEREE_URL = "/assets/boxing/characters/referee_rig.glb";

const refLoader = new GLTFLoader();
let cachedRefGltf: Promise<{ gltf: GLTF; isAra3D: boolean }> | null = null;
let cachedFallbackRefGltf: Promise<{ gltf: GLTF; isAra3D: boolean }> | null = null;

function loadRefereeGlb(preferLightweight = false): Promise<{ gltf: GLTF; isAra3D: boolean }> {
  if (preferLightweight) {
    if (!cachedFallbackRefGltf) {
      cachedFallbackRefGltf = refLoader
        .loadAsync(FALLBACK_REFEREE_URL)
        .then((gltf) => ({ gltf, isAra3D: false }))
        .catch((err) => {
          cachedFallbackRefGltf = null;
          throw err;
        });
    }
    return cachedFallbackRefGltf;
  }

  if (!cachedRefGltf) {
    cachedRefGltf = refLoader
      .loadAsync(ARA3D_REFEREE_URL)
      .then((gltf) => ({ gltf, isAra3D: true }))
      .catch(() =>
        refLoader.loadAsync(FALLBACK_REFEREE_URL).then((gltf) => ({ gltf, isAra3D: false })),
      )
      .catch((err) => {
        cachedRefGltf = null;
        throw err;
      });
  }
  return cachedRefGltf;
}

function createRefereeStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#0f172a";
    for (let x = 0; x < 256; x += 32) {
      ctx.fillRect(x, 0, 14, 256);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Animated Championship Ring Referee powered by TRC's rigged Ara3D character
 * (`modern_male_mature.glb` — Babatunde_Alabi, 29 joints + 10 native skeletal animations),
 * restyled into a classic pro boxing official (striped/crisp referee shirt, black slacks,
 * black shoes) with automatic fallback to `referee_rig.glb` if unavailable.
 * Intelligently circles outside the exchange line on the far side of the broadcast camera
 * and keeps clear lateral separation from downed fighters during counts.
 */
export async function buildBoxingReferee(
  ringSurfaceY: number,
  castShadow: boolean,
  options: { mobileSafe?: boolean } = {},
): Promise<RefereeHandle> {
  const group = new THREE.Group();
  group.name = "boxing_ring_referee";
  group.position.set(0, ringSurfaceY, -1.9);

  let isAra3D = false;
  let mixer: THREE.AnimationMixer | null = null;
  const clipActions = new Map<string, THREE.AnimationAction>();
  let activeClipName = "";
  let activeAction: THREE.AnimationAction | null = null;

  // Fallback Blender rig limb handles
  let armL: THREE.Object3D | null = null;
  let armR: THREE.Object3D | null = null;
  let forearmR: THREE.Object3D | null = null;
  let legL: THREE.Object3D | null = null;
  let legR: THREE.Object3D | null = null;
  let torso: THREE.Object3D | null = null;
  let head: THREE.Object3D | null = null;

  // Ara3D bone handles for subtle live officiating overlays
  let araArmL: THREE.Object3D | null = null;
  let araArmR: THREE.Object3D | null = null;
  let araSpine1: THREE.Object3D | null = null;

  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  try {
    const loaded = await loadRefereeGlb(options.mobileSafe);
    isAra3D = loaded.isAra3D;
    const model = isAra3D ? SkeletonUtils.clone(loaded.gltf.scene) : loaded.gltf.scene.clone(true);
    const stripeTex = createRefereeStripeTexture();
    ownedTexs.push(stripeTex);

    if (isAra3D) {
      // Scale ~1.835m Ara3D character slightly to 1.78m pro referee proportion
      model.scale.setScalar(0.97);
    }

    model.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        if (m.geometry) m.geometry.userData.__sharedCache = true;
        m.castShadow = castShadow;
        m.receiveShadow = false;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
          m.frustumCulled = false;
        }
        const src = Array.isArray(m.material) ? m.material : [m.material];
        const next = src.map((sm) => {
          if (!sm) return sm;
          if (isAra3D) {
            // Restyle Ara3D attire into crisp championship boxing referee uniform!
            if (
              sm.name === "Tunic" ||
              sm.name === "Trousers" ||
              sm.name === "Loafer leather" ||
              sm.name === "Loafer sole" ||
              sm.name === "Horsebit"
            ) {
              const cm = (sm as THREE.MeshStandardMaterial).clone();
              if (sm.name === "Tunic") {
                cm.map = stripeTex;
                cm.color.set("#f1f5f9");
                cm.roughness = 0.72;
                cm.metalness = 0.02;
              } else if (sm.name === "Trousers") {
                cm.map = null;
                cm.color.set("#111827");
                cm.roughness = 0.82;
                cm.metalness = 0.02;
              } else if (sm.name === "Loafer leather" || sm.name === "Loafer sole") {
                cm.map = null;
                cm.color.set("#0a0e17");
                cm.roughness = 0.48;
                cm.metalness = 0.08;
              } else if (sm.name === "Horsebit") {
                cm.color.set("#1e293b");
              }
              cm.needsUpdate = true;
              ownedMats.push(cm);
              return cm;
            }
            if (sm.name === "Skin" || sm.name === "Skin details") {
              const cm = (sm as THREE.MeshStandardMaterial).clone();
              cm.roughness = 0.58;
              cm.metalness = 0.02;
              cm.needsUpdate = true;
              ownedMats.push(cm);
              return cm;
            }
            sm.userData.__sharedCache = true;
            return sm;
          }

          if (sm.name === "ref_shirt") {
            if (m.geometry && !m.geometry.attributes.uv && m.geometry.attributes.position) {
              const posAttr = m.geometry.attributes.position;
              const uvs = new Float32Array(posAttr.count * 2);
              for (let i = 0; i < posAttr.count; i++) {
                const vx = posAttr.getX(i);
                const vy = posAttr.getY(i);
                const vz = posAttr.getZ(i);
                uvs[i * 2] = Math.atan2(vx, vz) / (Math.PI * 2) + 0.5;
                uvs[i * 2 + 1] = vy * 2.0;
              }
              m.geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
            }
            const cm = (sm as THREE.MeshStandardMaterial).clone();
            cm.map = stripeTex;
            cm.color.set("#f8fafc");
            cm.roughness = 0.72;
            cm.needsUpdate = true;
            ownedMats.push(cm);
            return cm;
          }
          sm.userData.__sharedCache = true;
          return sm;
        });
        m.material = Array.isArray(m.material) ? next : next[0];
      }

      if (isAra3D) {
        if (obj.name === "LeftArm") araArmL = obj;
        if (obj.name === "RightArm") araArmR = obj;
        if (obj.name === "Spine1") araSpine1 = obj;
      } else {
        if (obj.name === "ref_arm_l") armL = obj;
        if (obj.name === "ref_arm_r") armR = obj;
        if (obj.name === "ref_forearm_r") forearmR = obj;
        if (obj.name === "ref_leg_l") legL = obj;
        if (obj.name === "ref_leg_r") legR = obj;
        if (obj.name === "ref_torso") torso = obj;
        if (obj.name === "ref_head") head = obj;
      }
    });

    if (isAra3D && loaded.gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      for (const clip of loaded.gltf.animations) {
        const action = mixer.clipAction(clip);
        action.enabled = true;
        clipActions.set(clip.name, action);
      }
      const initial = clipActions.get("Idle") ?? clipActions.values().next().value;
      if (initial) {
        initial.setLoop(THREE.LoopRepeat, Infinity).play();
        activeAction = initial;
        activeClipName = initial.getClip().name;
      }
    }

    group.add(model);
  } catch {
    // Graceful no-op if GLB unavailable
  }

  function playAraClip(name: string, fadeSec = 0.22, timeScale = 1.0): void {
    if (!mixer || activeClipName === name) return;
    const next = clipActions.get(name);
    if (!next) return;
    next.reset();
    next.enabled = true;
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.timeScale = timeScale;
    if (activeAction && activeAction !== next) {
      activeAction.crossFadeTo(next, fadeSec, false);
    }
    next.play();
    activeAction = next;
    activeClipName = name;
  }

  const desiredPos = new THREE.Vector3(0, ringSurfaceY, -1.9);
  const mid = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const moveDelta = new THREE.Vector3();

  return {
    group,
    update({ dt, timeSec, playerPos, cpuPos, cameraPos, ringSurfaceY: surfaceY, mode, countNumber, focusPos }) {
      mid.addVectors(playerPos, cpuPos).multiplyScalar(0.5);
      mid.y = surfaceY;

      const targetLook = focusPos ?? mid;

      if (mode === "count" && focusPos) {
        // Stand laterally clear of the downed boxer's outstretched head-to-feet line & opponent
        const standingPos = focusPos.distanceToSquared(playerPos) < 0.05 ? cpuPos : playerPos;
        const bodyAxis = new THREE.Vector3().subVectors(standingPos, focusPos).setY(0);
        if (bodyAxis.lengthSq() < 0.01) bodyAxis.set(1, 0, 0);
        bodyAxis.normalize();
        const perp = new THREE.Vector3(-bodyAxis.z, 0, bodyAxis.x);
        toCam.subVectors(cameraPos, focusPos).setY(0);
        const sideSign = perp.dot(toCam) > 0 ? -1 : 1;
        desiredPos.copy(focusPos).addScaledVector(perp, sideSign * 1.55);
        desiredPos.x = THREE.MathUtils.clamp(desiredPos.x, -2.35, 2.35);
        desiredPos.z = THREE.MathUtils.clamp(desiredPos.z, -2.35, 2.35);
        const dDown = desiredPos.distanceTo(focusPos);
        if (dDown < 1.35) {
          desiredPos.copy(focusPos).addScaledVector(bodyAxis, 1.45);
          desiredPos.x = THREE.MathUtils.clamp(desiredPos.x, -2.35, 2.35);
          desiredPos.z = THREE.MathUtils.clamp(desiredPos.z, -2.35, 2.35);
        }
        desiredPos.y = surfaceY;
      } else if (mode === "raise_winner" && focusPos) {
        desiredPos.set(focusPos.x + 0.65, surfaceY, focusPos.z - 0.55);
        desiredPos.x = THREE.MathUtils.clamp(desiredPos.x, -2.35, 2.35);
        desiredPos.z = THREE.MathUtils.clamp(desiredPos.z, -2.35, 2.35);
      } else {
        // Stay ~1.95m behind the midpoint relative to the active camera so fighters are never occluded!
        toCam.subVectors(cameraPos, mid).setY(0);
        if (toCam.lengthSq() < 0.01) toCam.set(0, 0, 1);
        toCam.normalize();
        const lateral = Math.sin(timeSec * 0.55) * 0.65;
        desiredPos.set(
          mid.x - toCam.x * 1.95 - toCam.z * lateral,
          surfaceY,
          mid.z - toCam.z * 1.95 + toCam.x * lateral,
        );
        desiredPos.x = THREE.MathUtils.clamp(desiredPos.x, -2.4, 2.4);
        desiredPos.z = THREE.MathUtils.clamp(desiredPos.z, -2.4, 2.4);
      }

      moveDelta.subVectors(desiredPos, group.position);
      const speed = moveDelta.length();
      const lerpAlpha = 1 - Math.exp(-Math.min(0.1, dt) * 3.4);
      group.position.lerp(desiredPos, lerpAlpha);

      // Face the action smoothly
      const targetYaw = Math.atan2(targetLook.x - group.position.x, targetLook.z - group.position.z);
      const dyaw = Math.atan2(Math.sin(targetYaw - group.rotation.y), Math.cos(targetYaw - group.rotation.y));
      group.rotation.y += dyaw * Math.min(1, dt * 6);

      if (isAra3D && mixer) {
        // Drive native Ara3D skeletal animations!
        if (mode === "count") {
          playAraClip("Point", 0.16, 1.35);
        } else if (mode === "raise_winner") {
          playAraClip("Cheer", 0.2, 1.0);
        } else if (mode === "wave_off") {
          playAraClip("Talk with gestures", 0.15, 1.6);
        } else if (speed > 0.22) {
          playAraClip("Walk", 0.18, Math.min(1.5, 0.85 + speed * 0.5));
        } else {
          playAraClip("Look around", 0.28, 0.9);
        }
        mixer.update(Math.min(0.05, dt));

        // Subtle authoritative additive sweeps on knockdown count / winner raise
        if (mode === "count" && araArmR && araSpine1) {
          const sweep = Math.sin(timeSec * 6.8 + countNumber) * 0.45;
          araArmR.rotation.x += sweep;
          araSpine1.rotation.x += 0.12;
        } else if (mode === "raise_winner" && araArmL) {
          araArmL.rotation.x -= 0.45;
        }
        return;
      }

      // Fallback procedural Blender referee articulation
      const walkCycle = Math.min(1, speed * 1.8);
      const stride = Math.sin(timeSec * 6.5) * 0.34 * walkCycle;
      if (legL) legL.rotation.x = stride;
      if (legR) legR.rotation.x = -stride;

      if (mode === "count") {
        const sweep = Math.sin(timeSec * 6.8 + countNumber) * 0.65;
        if (armR) {
          armR.rotation.x = -1.35 + sweep;
          armR.rotation.z = -0.25;
        }
        if (forearmR) forearmR.rotation.x = -0.35;
        if (armL) {
          armL.rotation.x = -0.55;
          armL.rotation.z = 0.22;
        }
        if (torso) torso.rotation.x = 0.24;
      } else if (mode === "wave_off") {
        const wave = Math.sin(timeSec * 10) * 0.45;
        if (armL) {
          armL.rotation.x = -1.1;
          armL.rotation.z = 0.35 + wave;
        }
        if (armR) {
          armR.rotation.x = -1.1;
          armR.rotation.z = -0.35 - wave;
        }
        if (torso) torso.rotation.x = 0.1;
      } else if (mode === "raise_winner") {
        if (armL) {
          armL.rotation.x = -2.45;
          armL.rotation.z = 0.25;
        }
        if (armR) {
          armR.rotation.x = -0.35;
          armR.rotation.z = -0.15;
        }
        if (torso) torso.rotation.x = -0.05;
      } else {
        if (armL) {
          armL.rotation.x = -0.38 - stride * 0.5;
          armL.rotation.z = 0.14;
        }
        if (armR) {
          armR.rotation.x = -0.38 + stride * 0.5;
          armR.rotation.z = -0.14;
        }
        if (forearmR) forearmR.rotation.x = -0.55;
        if (torso) torso.rotation.x = 0.08;
        if (head) head.rotation.y = Math.sin(timeSec * 1.4) * 0.12;
      }
    },
    dispose() {
      mixer?.stopAllAction();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) t.dispose();
    },
  };
}
