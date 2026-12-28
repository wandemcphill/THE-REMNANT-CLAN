import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type {
  BoxerBodyType,
  BoxerGender,
  FighterAppearance,
} from "@/lib/boxing/types";

export interface LoadedFighterRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  headBone: THREE.Bone | null;
  hipsBone: THREE.Bone | null;
  leftHandBone: THREE.Bone | null;
  rightHandBone: THREE.Bone | null;
  robeGroup: THREE.Object3D | null;
  skeleton: THREE.Skeleton | null;
  setRobeVisible: (visible: boolean) => void;
  setGlovesVisible: (visible: boolean) => void;
  setSweatLevel: (level: number) => void;
  getGloveWorldPos: (side: "left" | "right", out: THREE.Vector3) => THREE.Vector3;
  getHeadWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

const BODY_PROPORTION_SCALES: Record<
  BoxerBodyType,
  { torsoXZ: number; armScale: number; legXZ: number; shoulderX: number }
> = {
  lean_flyweight: { torsoXZ: 0.92, armScale: 0.94, legXZ: 0.93, shoulderX: 0.96 },
  welter_athletic: { torsoXZ: 1.0, armScale: 1.0, legXZ: 1.0, shoulderX: 1.0 },
  middleweight_balanced: { torsoXZ: 1.06, armScale: 1.06, legXZ: 1.04, shoulderX: 1.05 },
  heavyweight_power: { torsoXZ: 1.15, armScale: 1.14, legXZ: 1.12, shoulderX: 1.11 },
};

const HAIR_ASSET_PATHS: Record<string, string> = {
  short: "/assets/boxing/cosmetics/hair_short.glb",
  ponytail: "/assets/boxing/cosmetics/hair_ponytail.glb",
  afro: "/assets/boxing/cosmetics/hair_afro.glb",
  bob: "/assets/boxing/cosmetics/hair_bob.glb",
  mohawk: "/assets/boxing/cosmetics/hair_mohawk.glb",
  cornrows: "/assets/boxing/cosmetics/hair_cornrows.glb",
  box_braids: "/assets/boxing/cosmetics/hair_box_braids.glb",
};

/** Shared browser-session cache so reusable base GLBs & cosmetics decode only once. */
const glbCache = new Map<string, Promise<GLTF>>();
const sharedLoader = new GLTFLoader();
let sharedContactShadowTex: THREE.CanvasTexture | null = null;

function loadGlbCached(url: string): Promise<GLTF> {
  let pending = glbCache.get(url);
  if (!pending) {
    pending = sharedLoader.loadAsync(url).catch((err) => {
      glbCache.delete(url);
      throw err;
    });
    glbCache.set(url, pending);
  }
  return pending;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(4, 8, 18, 0.56)");
    g.addColorStop(0.55, "rgba(4, 8, 18, 0.28)");
    g.addColorStop(1, "rgba(4, 8, 18, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  sharedContactShadowTex = new THREE.CanvasTexture(c);
  sharedContactShadowTex.userData.__sharedCache = true;
  return sharedContactShadowTex;
}

/**
 * Composites realistic skin melanin undertone + face character detail + inked tattoos onto base Ara3D skin map
 * using an offscreen Canvas2D texture so one single base GLB supports infinite skin + tattoo permutations.
 */
function buildCompositeSkinTexture(
  baseMap: THREE.Texture | null,
  appearance: FighterAppearance,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Slight warm lift so darker skin tones remain sculptural and expressive under ACES Filmic lighting
  const baseCol = new THREE.Color(appearance.skinHex);
  const hsl = { h: 0, s: 0, l: 0 };
  baseCol.getHSL(hsl);
  if (hsl.l < 0.34) {
    baseCol.setHSL(hsl.h, Math.min(0.65, hsl.s * 1.05), Math.min(0.42, hsl.l + 0.08));
  }

  ctx.fillStyle = `#${baseCol.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  const img = baseMap?.image as CanvasImageSource | undefined;
  if (img && ("width" in img ? Number(img.width) > 0 : true)) {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.78;
    ctx.drawImage(img, 0, 0, size, size);
    ctx.globalAlpha = 1.0;
    ctx.globalCompositeOperation = "source-over";
  }

  // Facial sculpt subtle contouring & stubble warmth
  ctx.fillStyle =
    appearance.facePreset === "veteran"
      ? "rgba(45, 22, 16, 0.14)"
      : appearance.facePreset === "sharp"
        ? "rgba(255, 232, 210, 0.1)"
        : "rgba(90, 50, 35, 0.05)";
  ctx.beginPath();
  ctx.ellipse(size * 0.28, size * 0.22, size * 0.08, size * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();

  if (appearance.facialHair !== "none") {
    ctx.fillStyle = "rgba(20, 16, 14, 0.32)";
    ctx.beginPath();
    ctx.ellipse(
      size * 0.28,
      size * 0.31,
      appearance.facialHair === "short_beard" ? 42 : 28,
      appearance.facialHair === "stubble" ? 18 : 26,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Modular ink overlay stamps (armband / sleeve_ink / chest_crest / back_emblem)
  if (appearance.tattooId !== "none") {
    ctx.save();
    ctx.strokeStyle = "rgba(18, 28, 36, 0.72)";
    ctx.fillStyle = "rgba(18, 28, 36, 0.65)";
    ctx.lineWidth = 4;

    if (appearance.tattooId === "armband") {
      ctx.fillRect(size * 0.56, size * 0.48, size * 0.24, 14);
      ctx.fillRect(size * 0.56, size * 0.52, size * 0.24, 6);
    } else if (appearance.tattooId === "sleeve_ink") {
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(size * 0.66, size * (0.42 + i * 0.06), 18 - i * 1.5, 0, Math.PI * 1.6);
        ctx.stroke();
      }
    } else if (appearance.tattooId === "chest_crest") {
      ctx.beginPath();
      ctx.moveTo(size * 0.22, size * 0.54);
      ctx.lineTo(size * 0.28, size * 0.64);
      ctx.lineTo(size * 0.16, size * 0.64);
      ctx.closePath();
      ctx.stroke();
    } else if (appearance.tattooId === "back_emblem") {
      ctx.beginPath();
      ctx.arc(size * 0.78, size * 0.34, 28, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  const outTex = new THREE.CanvasTexture(canvas);
  outTex.colorSpace = THREE.SRGBColorSpace;
  outTex.flipY = baseMap?.flipY ?? false;
  outTex.needsUpdate = true;
  return outTex;
}

export async function buildBoxerRig(params: {
  gender: BoxerGender;
  heightCm: number;
  bodyType: BoxerBodyType;
  appearance: FighterAppearance;
  castShadow: boolean;
  loadEntranceRobe?: boolean;
}): Promise<LoadedFighterRig> {
  const baseUrl =
    params.gender === "female"
      ? "/assets/boxing/characters/boxer_female_base.glb"
      : "/assets/boxing/characters/boxer_male_base.glb";

  const [baseGltf, glovesGltf] = await Promise.all([
    loadGlbCached(baseUrl),
    loadGlbCached("/assets/boxing/cosmetics/gloves_pack.glb"),
  ]);

  const clonedModel = SkeletonUtils.clone(baseGltf.scene);
  const root = new THREE.Group();
  root.add(clonedModel);

  // Grounded contact shadow disc so fighters always stay visually anchored to the ring canvas
  const shadowGeo = new THREE.PlaneGeometry(1.18, 1.18);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.008;
  root.add(shadowDisc);

  // Height scaling relative to nominal Ara3D T-pose (~186cm male / ~166cm female)
  const nominalCm = params.gender === "female" ? 166 : 186;
  const heightRatio = Math.max(0.84, Math.min(1.16, params.heightCm / nominalCm));
  clonedModel.scale.setScalar(heightRatio);

  let primarySkeleton: THREE.Skeleton | null = null;
  let headBone: THREE.Bone | null = null;
  let hipsBone: THREE.Bone | null = null;
  let leftHandBone: THREE.Bone | null = null;
  let rightHandBone: THREE.Bone | null = null;
  const skinMaterials: THREE.MeshStandardMaterial[] = [];
  const customTexturesToDispose: THREE.Texture[] = [];
  const customMaterialsToDispose: THREE.Material[] = [shadowMat];
  const customGeosToDispose: THREE.BufferGeometry[] = [shadowGeo];

  clonedModel.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = params.castShadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh && !primarySkeleton) {
        primarySkeleton = (mesh as THREE.SkinnedMesh).skeleton;
      }
      if (mesh.geometry) {
        mesh.geometry.userData.__sharedCache = true;
      }

      const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = srcMats.map((m) => {
        if (!m) return m;
        const mat = m.clone() as THREE.MeshStandardMaterial;
        customMaterialsToDispose.push(mat);

        if (mat.name === "Skin" || mat.name === "Skin details") {
          const tex = buildCompositeSkinTexture(mat.map, params.appearance);
          customTexturesToDispose.push(tex);
          mat.map = tex;
          mat.color.set("#ffffff");
          mat.roughness = 0.56;
          mat.metalness = 0.03;
          skinMaterials.push(mat);
        } else if (mat.name === "Loose shorts fabric") {
          mat.map = null;
          mat.color.set(params.appearance.shortsColor);
          mat.roughness = 0.36;
          mat.metalness = 0.22;
        } else if (
          mat.name === "Loose shorts elastic waistband" ||
          mat.name === "Loose shorts gathered stitching" ||
          mat.name === "Loose shorts white drawstring"
        ) {
          mat.map = null;
          mat.color.set(params.appearance.shortsAccent);
          mat.roughness = 0.42;
          mat.metalness = 0.18;
        } else if (mat.name === "Tank top") {
          mat.map = null;
          mat.color.set(params.appearance.shortsColor).lerp(new THREE.Color("#0f172a"), 0.52);
          mat.roughness = 0.58;
        } else if (mat.name === "Shoes" || mat.name === "Boot shafts") {
          mat.map = null;
          mat.color.set(params.appearance.bootsColor);
          mat.roughness = 0.42;
          mat.metalness = 0.14;
        }
        mat.needsUpdate = true;
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    }

    if ((obj as THREE.Bone).isBone) {
      if (obj.name === "Head") headBone = obj as THREE.Bone;
      if (obj.name === "Hips") hipsBone = obj as THREE.Bone;
      if (obj.name === "LeftHand") leftHandBone = obj as THREE.Bone;
      if (obj.name === "RightHand") rightHandBone = obj as THREE.Bone;
      // Tuck Ara3D open finger chains cleanly inside the sculpted leather boxing gloves
      // (confirmed zero finger scale tracks in boxing_core_clips.glb)
      if (/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)1$/.test(obj.name)) {
        obj.scale.setScalar(0.02);
      }
    }
  });

  // Apply non-uniform body-type proportions via rest bone scales
  const bp = BODY_PROPORTION_SCALES[params.bodyType];
  if (hipsBone) {
    (hipsBone as THREE.Bone).scale.set(bp.torsoXZ, 1, bp.torsoXZ);
  }
  const applyBoneScale = (name: string, x: number, y: number, z: number) => {
    const b = clonedModel.getObjectByName(name);
    if (b) b.scale.set(x, y, z);
  };
  applyBoneScale("Spine1", bp.torsoXZ, 1, bp.torsoXZ);
  applyBoneScale("LeftShoulder", bp.shoulderX, 1, bp.shoulderX);
  applyBoneScale("RightShoulder", bp.shoulderX, 1, bp.shoulderX);
  applyBoneScale("LeftArm", bp.armScale, 1, bp.armScale);
  applyBoneScale("RightArm", bp.armScale, 1, bp.armScale);
  applyBoneScale("LeftUpLeg", bp.legXZ, 1, bp.legXZ);
  applyBoneScale("RightUpLeg", bp.legXZ, 1, bp.legXZ);

  // Attach Blender-sculpted 3D leather championship boxing gloves to LeftHand & RightHand bones
  const attachedGloves: THREE.Object3D[] = [];
  const leftGloveSrc = glovesGltf.scene.getObjectByName("glove_left_node");
  const rightGloveSrc = glovesGltf.scene.getObjectByName("glove_right_node");

  const recolorGlove = (clone: THREE.Object3D) => {
    clone.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.geometry) m.geometry.userData.__sharedCache = true;
      m.castShadow = params.castShadow;
      const srcMats = Array.isArray(m.material) ? m.material : [m.material];
      const next = srcMats.map((sm) => {
        const cm = sm.clone() as THREE.MeshStandardMaterial;
        customMaterialsToDispose.push(cm);
        if (cm.name === "glove_leather") {
          cm.color.set(params.appearance.glovesColor);
          cm.roughness = 0.34;
          cm.metalness = 0.08;
        }
        if (cm.name === "glove_trim") {
          cm.color.set(params.appearance.glovesTrim);
          cm.roughness = 0.28;
          cm.metalness = 0.58;
        }
        if (cm.name === "glove_cuff") {
          cm.color.set("#111827");
          cm.roughness = 0.56;
        }
        cm.needsUpdate = true;
        return cm;
      });
      m.material = Array.isArray(m.material) ? next : next[0];
    });
  };

  if (leftHandBone && leftGloveSrc) {
    const lg = leftGloveSrc.clone();
    recolorGlove(lg);
    (leftHandBone as THREE.Bone).add(lg);
    attachedGloves.push(lg);
  }
  if (rightHandBone && rightGloveSrc) {
    const rg = rightGloveSrc.clone();
    recolorGlove(rg);
    (rightHandBone as THREE.Bone).add(rg);
    attachedGloves.push(rg);
  }

  // Lazy-load modular hairpiece locked to Head bone local space
  const hairUrl = HAIR_ASSET_PATHS[params.appearance.hairId];
  if (hairUrl && headBone) {
    try {
      const hairGltf = await loadGlbCached(hairUrl);
      const hairClone = hairGltf.scene.clone();
      hairClone.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.geometry) m.geometry.userData.__sharedCache = true;
        m.castShadow = params.castShadow;
        const src = Array.isArray(m.material) ? m.material : [m.material];
        const next = src.map((sm) => {
          const hm = sm.clone() as THREE.MeshStandardMaterial;
          customMaterialsToDispose.push(hm);
          hm.color.set(params.appearance.hairColor);
          hm.roughness = 0.72;
          hm.needsUpdate = true;
          return hm;
        });
        m.material = Array.isArray(m.material) ? next : next[0];
      });
      if (params.gender === "female") hairClone.scale.set(0.95, 0.96, 0.95);
      (headBone as THREE.Bone).add(hairClone);
    } catch {
      // Hair cosmetic gracefully falls back to clean scalp if offline
    }
  }

  // Optional championship walkout robe rebound directly to active fighter's Skeleton
  let robeGroup: THREE.Object3D | null = null;
  if (params.loadEntranceRobe && params.appearance.entranceOutfit === "royal_robe" && primarySkeleton) {
    try {
      const robeGltf = await loadGlbCached("/assets/boxing/cosmetics/entrance_robe.glb");
      const robeClone = SkeletonUtils.clone(robeGltf.scene);
      robeClone.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh) {
          if (sm.geometry) sm.geometry.userData.__sharedCache = true;
          sm.castShadow = params.castShadow;
          sm.bind(primarySkeleton!, sm.bindMatrix);
          const clonedMat = (sm.material as THREE.MeshStandardMaterial).clone();
          clonedMat.color.set(params.appearance.shortsColor);
          clonedMat.roughness = 0.45;
          clonedMat.metalness = 0.22;
          customMaterialsToDispose.push(clonedMat);
          sm.material = clonedMat;
        }
      });
      robeClone.scale.setScalar(heightRatio);
      root.add(robeClone);
      robeGroup = robeClone;
    } catch {
      robeGroup = null;
    }
  }

  const mixer = new THREE.AnimationMixer(clonedModel);

  return {
    root,
    modelRoot: clonedModel,
    mixer,
    headBone,
    hipsBone,
    leftHandBone,
    rightHandBone,
    robeGroup,
    skeleton: primarySkeleton,
    setRobeVisible(visible: boolean) {
      if (robeGroup) robeGroup.visible = visible;
    },
    setGlovesVisible(visible: boolean) {
      for (const g of attachedGloves) g.visible = visible;
    },
    setSweatLevel(level: number) {
      const clamped = Math.max(0, Math.min(1, level));
      const targetRoughness = 0.56 - clamped * 0.24;
      for (const mat of skinMaterials) {
        mat.roughness = targetRoughness;
      }
    },
    getGloveWorldPos(side: "left" | "right", out: THREE.Vector3) {
      const bone = side === "left" ? leftHandBone : rightHandBone;
      if (bone) {
        bone.getWorldPosition(out);
      } else {
        out.copy(root.position);
        out.y += 1.32;
      }
      return out;
    },
    getHeadWorldPos(out: THREE.Vector3) {
      if (headBone) {
        headBone.getWorldPosition(out);
      } else {
        out.copy(root.position);
        out.y += 1.62;
      }
      return out;
    },
    dispose() {
      mixer.stopAllAction();
      for (const g of customGeosToDispose) g.dispose();
      for (const t of customTexturesToDispose) t.dispose();
      for (const m of customMaterialsToDispose) m.dispose();
    },
  };
}
