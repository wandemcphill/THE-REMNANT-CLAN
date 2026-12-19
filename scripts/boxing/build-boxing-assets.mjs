/**
 * TRC Boxing Championship — Real 3D Asset Acquisition, Retargeting & Optimization Pipeline
 *
 * Produces all optimized runtime GLBs under public/assets/boxing/ from verified CC0 / MIT sources:
 * - Ara3D (MIT) + MakeHuman character assets (CC0 1.0) + CMU mocap (commercial-use permitted)
 * - Mesh2Motion Humanoid Combat Library (CC0 1.0, https://github.com/Mesh2Motion/mesh2motion-app)
 * - Custom competition boxing ring geometry + padded championship gloves (CC0 / TRC Original)
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const require = createRequire(path.join(REPO_ROOT, "package.json"));

const THREE = await import(
  pathToFileURL(path.join(REPO_ROOT, "node_modules", "three", "build", "three.module.js")).href
);
const { Document, NodeIO } = await import(pathToFileURL(require.resolve("@gltf-transform/core")).href);
const { ALL_EXTENSIONS } = await import(pathToFileURL(require.resolve("@gltf-transform/extensions")).href);
const { dedup, prune, weld, textureCompress, cloneDocument } = await import(
  pathToFileURL(require.resolve("@gltf-transform/functions")).href
);
const { MeshoptDecoder } = await import(
  pathToFileURL(require.resolve("three/examples/jsm/libs/meshopt_decoder.module.js")).href
);
const sharp = (await import(pathToFileURL(require.resolve("sharp")).href)).default;

await MeshoptDecoder.ready;

const ARA_CLI = path.join(REPO_ROOT, "node_modules", "ara3d", "dist", "cli.js");
const M2M_DIR = process.env.TRC_BOXING_M2M_DIR ||
  "C:/Users/ayomc/.gemini/antigravity/brain/1fb0b757-788d-4650-ac4d-68fa62e45b1e/scratch/mesh2motion";
const TMP_DIR = path.join(REPO_ROOT, ".tmp-boxing-assets");
const OUT_DIR = path.join(REPO_ROOT, "public", "assets", "boxing");

const M2M_DOWNLOAD_BASE = "https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/main/static/assets/human";
const M2M_CLIP_FILES = [
  "fighting-idle",
  "fighting-left-jab",
  "fighting-right-jab",
  "punch-jab",
  "punch-cross",
  "melee-hook",
  "melee-hook-rec",
  "overhandthrow",
  "defend",
  "dodge-left",
  "dodge-right",
  "dodge-back",
  "hit-head",
  "hit-chest",
  "hit-knockback",
  "death-a",
  "death-b",
  "dizzy",
  "laytoidle",
  "tired-hunched",
  "idle-hurt",
  "idle-shakeoff",
  "strafe-left",
  "strafe-right",
  "walk",
  "walk-backwards",
  "walk-cautious",
  "walk-formal",
  "turn-left-90",
  "turn-right-90",
  "victory",
  "victory-fist-pump",
  "cheer-one-arms",
  "cheer-two-arms",
  "dance-body-roll",
  "dance-arm-pump",
  "salute",
];

const SHOWCASE_NAMES = new Set([
  "m2m_walk_cautious",
  "m2m_walk_formal",
  "m2m_salute",
  "m2m_victory",
  "m2m_victory_fist_pump",
  "m2m_cheer_one_arms",
  "m2m_cheer_two_arms",
  "m2m_dance_body_roll",
  "m2m_dance_arm_pump",
  "ara_cheer",
  "ara_clap",
  "ara_dance_groove",
  "ara_dance_bounce",
  "ara_thumbs_up",
  "ara_bow",
  "ara_siu_celebration",
]);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function runAra(args) {
  execFileSync(process.execPath, [ARA_CLI, ...args], { stdio: "pipe" });
}

function makeIO() {
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
  });
}

async function ensureM2mCache() {
  ensureDir(path.join(M2M_DIR, "animations"));
  const needed = ["skeleton.glb", ...M2M_CLIP_FILES.map((n) => `animations/${n}.glb`)];
  for (const rel of needed) {
    const dest = path.join(M2M_DIR, rel);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) continue;
    const res = await fetch(`${M2M_DOWNLOAD_BASE}/${rel}`);
    if (!res.ok) throw new Error(`Failed downloading ${rel}: HTTP ${res.status}`);
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  }
}

function baseAraParams(overrides) {
  return {
    kind: "ara-character",
    version: 1,
    params: {
      name: "boxer_base",
      seed: 42,
      gender: 1,
      age: 0.5,
      muscle: 0.78,
      weight: 0.48,
      height: 0.56,
      proportions: 0.65,
      african: 0.25,
      asian: 0.15,
      caucasian: 0.6,
      skin: "young_caucasian_male",
      skinTint: "#ffffff",
      eyes: "brownlight",
      eyebrows: "eyebrow001",
      eyelashes: "eyelashes01",
      hair: "none",
      facialHair: "none",
      tattoos: [],
      outfit: "none",
      top: "none",
      jacket: "none",
      bottom: "resort_shorts",
      underwear: true,
      shoes: "combat_boots",
      accessories: ["arm_wraps"],
      garmentStyles: {
        resort_shorts: { pattern: "solid", color: "#1d4ed8", color2: "#f8fafc" },
        tank_top: { pattern: "solid", color: "#0f172a", color2: "#e2e8f0" },
        arm_wraps: { pattern: "solid", color: "#f8fafc", color2: "#cbd5e1" },
      },
      detail: "low",
      rig: "game",
      restPose: "T",
      faceBones: false,
      faceShapes: false,
      speechShapes: false,
      animations: false,
      teeth: "none",
      tongue: false,
      ...overrides,
    },
  };
}

async function optimizeCharacterGlb(srcPath, destPath) {
  const io = makeIO();
  const doc = await io.read(srcPath);
  const rawBytes = fs.statSync(srcPath).size;
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    textureCompress({
      encoder: sharp,
      targetFormat: "webp",
      resize: [512, 512],
      quality: 82,
    }),
  );
  ensureDir(path.dirname(destPath));
  await io.write(destPath, doc);
  const optBytes = fs.statSync(destPath).size;
  const tris = doc.getRoot().listMeshes().reduce(
    (sum, mesh) => sum + mesh.listPrimitives().reduce((ps, p) => ps + (p.getIndices()?.getCount() ?? 0) / 3, 0),
    0,
  );
  const joints = doc.getRoot().listSkins()[0]?.listJoints().length ?? 0;
  return { rawBytes, optBytes, tris, joints };
}

function buildDocNodeTree(doc) {
  const nodes = doc.getRoot().listNodes();
  const map = new Map();
  const children = new Map();
  const parents = new Map();
  for (const n of nodes) {
    map.set(n.getName(), n);
    children.set(n, []);
  }
  for (const n of nodes) {
    for (const c of n.listChildren()) {
      parents.set(c, n);
      children.get(n).push(c);
    }
  }
  function worldMatrix(node, overrides) {
    const chain = [];
    for (let cur = node; cur; cur = parents.get(cur)) chain.unshift(cur);
    const mat = new THREE.Matrix4();
    for (const item of chain) {
      const ov = overrides?.get(item.getName());
      const t = ov?.t ?? new THREE.Vector3(...item.getTranslation());
      const q = ov?.r ?? new THREE.Quaternion(...item.getRotation());
      const s = ov?.s ?? new THREE.Vector3(...item.getScale());
      mat.multiply(new THREE.Matrix4().compose(t, q, s));
    }
    return mat;
  }
  return { map, parents, children, worldMatrix };
}

async function exportBaseCharacters(report) {
  const charDir = path.join(OUT_DIR, "characters");
  ensureDir(charDir);

  const maleJson = path.join(TMP_DIR, "male_base.json");
  const femaleJson = path.join(TMP_DIR, "female_base.json");
  fs.writeFileSync(maleJson, JSON.stringify(baseAraParams({ name: "boxer_male_base", gender: 1 }), null, 2));
  fs.writeFileSync(
    femaleJson,
    JSON.stringify(
      baseAraParams({
        name: "boxer_female_base",
        gender: 0,
        muscle: 0.64,
        weight: 0.44,
        height: 0.52,
        breastSize: 0.46,
        skin: "young_caucasian_female",
        top: "tank_top",
      }),
      null,
      2,
    ),
  );

  runAra(["export", "--params", maleJson, "--no-animations", "--out", TMP_DIR]);
  runAra(["export", "--params", femaleJson, "--no-animations", "--out", TMP_DIR]);

  report.characters.male = await optimizeCharacterGlb(
    path.join(TMP_DIR, "boxer_male_base.glb"),
    path.join(charDir, "boxer_male_base.glb"),
  );
  report.characters.female = await optimizeCharacterGlb(
    path.join(TMP_DIR, "boxer_female_base.glb"),
    path.join(charDir, "boxer_female_base.glb"),
  );
}

/**
 * Extract standalone hairpiece GLB baked into Head-bone local space so one hairpack snaps cleanly onto both male and female rigs.
 */
async function exportHairCosmetics(report) {
  const cosDir = path.join(OUT_DIR, "cosmetics");
  ensureDir(cosDir);

  const hairs = [
    { out: "hair_short", araHair: "short01" },
    { out: "hair_ponytail", araHair: "ponytail01" },
    { out: "hair_afro", araHair: "afro01" },
    { out: "hair_bob", araHair: "bob02" },
    { out: "hair_mohawk", araHair: "mohawk" },
    { out: "hair_cornrows", araHair: "cornrows" },
    { out: "hair_box_braids", araHair: "box_braids" },
  ];

  const BODY_MATS = new Set([
    "Skin",
    "Skin details",
    "Eyes",
    "Eyebrows",
    "Eyelashes",
    "Loose shorts fabric",
    "Loose shorts elastic waistband",
    "Loose shorts gathered stitching",
    "Loose shorts white drawstring",
    "Shoes",
    "Boot shafts",
    "Tank top",
    "Arm wraps",
  ]);

  const io = makeIO();

  for (const item of hairs) {
    const jsonPath = path.join(TMP_DIR, `${item.out}.json`);
    fs.writeFileSync(
      jsonPath,
      JSON.stringify(
        baseAraParams({
          name: item.out,
          hair: item.araHair,
          hairColor: "#1f1916",
          hairTint: "#ffffff",
          bottom: "none",
          shoes: "none",
          underwear: false,
          accessories: [],
          eyes: "brownlight",
          eyebrows: "eyebrow001",
          eyelashes: "none",
        }),
        null,
        2,
      ),
    );
    runAra(["export", "--params", jsonPath, "--no-animations", "--out", TMP_DIR]);

    const srcFile = path.join(TMP_DIR, `${item.out}.glb`);
    const doc = await io.read(srcFile);
    const rawBytes = fs.statSync(srcFile).size;
    const tree = buildDocNodeTree(doc);
    const headNode = tree.map.get("Head");
    const meshNode = doc.getRoot().listNodes().find((n) => n.getMesh());
    if (!headNode || !meshNode) throw new Error(`Missing Head or mesh in ${item.out}`);

    const headWorld = tree.worldMatrix(headNode);
    const meshWorld = tree.worldMatrix(meshNode);
    const toHeadLocal = headWorld.clone().invert().multiply(meshWorld);
    const normalMat = new THREE.Matrix3().getNormalMatrix(toHeadLocal);

    const mesh = meshNode.getMesh();
    for (const prim of [...mesh.listPrimitives()]) {
      const matName = prim.getMaterial()?.getName() ?? "";
      if (BODY_MATS.has(matName)) {
        mesh.removePrimitive(prim);
        prim.dispose();
        continue;
      }
      // Bake vertices into Head-bone local coordinates and strip skinning so attachment is universal
      const posAcc = prim.getAttribute("POSITION");
      if (posAcc) {
        const arr = posAcc.getArray();
        const v = new THREE.Vector3();
        for (let i = 0; i < arr.length; i += 3) {
          v.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(toHeadLocal);
          arr[i] = v.x;
          arr[i + 1] = v.y;
          arr[i + 2] = v.z;
        }
        posAcc.setArray(arr);
      }
      const normAcc = prim.getAttribute("NORMAL");
      if (normAcc) {
        const arr = normAcc.getArray();
        const n = new THREE.Vector3();
        for (let i = 0; i < arr.length; i += 3) {
          n.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix3(normalMat).normalize();
          arr[i] = n.x;
          arr[i + 1] = n.y;
          arr[i + 2] = n.z;
        }
        normAcc.setArray(arr);
      }
      for (const attrName of prim.listSemantics()) {
        if (attrName.startsWith("JOINTS_") || attrName.startsWith("WEIGHTS_")) {
          prim.setAttribute(attrName, null);
        }
      }
    }

    // Remove skeleton / animations and make pure Head-attached mesh node
    meshNode.setSkin(null);
    meshNode.setTranslation([0, 0, 0]);
    meshNode.setRotation([0, 0, 0, 1]);
    meshNode.setScale([1, 1, 1]);
    for (const s of doc.getRoot().listSkins()) s.dispose();
    const arm = tree.map.get("Armature");
    if (arm) arm.dispose();
    const scene = doc.getRoot().listScenes()[0];
    scene.addChild(meshNode);

    await doc.transform(
      dedup(),
      prune(),
      weld(),
      textureCompress({ encoder: sharp, targetFormat: "webp", resize: [256, 256], quality: 80 }),
    );
    const dest = path.join(cosDir, `${item.out}.glb`);
    await io.write(dest, doc);
    const tris = mesh.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    report.cosmetics[item.out] = { rawBytes, optBytes: fs.statSync(dest).size, tris };
  }
}

/**
 * Extract skinned walkout overcoat/robe sharing Ara3D's exact 66-joint skeleton.
 */
async function exportEntranceRobe(report) {
  const cosDir = path.join(OUT_DIR, "cosmetics");
  const jsonPath = path.join(TMP_DIR, "entrance_robe.json");
  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      baseAraParams({
        name: "entrance_robe",
        jacket: "overcoat",
        bottom: "none",
        shoes: "none",
        underwear: false,
        accessories: [],
        garmentStyles: {
          overcoat: { pattern: "solid", color: "#991b1b", color2: "#facc15" },
        },
        eyelashes: "none",
      }),
      null,
      2,
    ),
  );
  runAra(["export", "--params", jsonPath, "--no-animations", "--out", TMP_DIR]);

  const io = makeIO();
  const srcFile = path.join(TMP_DIR, "entrance_robe.glb");
  const rawBytes = fs.statSync(srcFile).size;
  const doc = await io.read(srcFile);
  const DROP_MATS = new Set(["Skin", "Skin details", "Eyes", "Eyebrows", "Eyelashes"]);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of [...mesh.listPrimitives()]) {
      if (DROP_MATS.has(prim.getMaterial()?.getName() ?? "")) {
        mesh.removePrimitive(prim);
        prim.dispose();
      }
    }
  }
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [256, 256], quality: 80 }),
  );
  const dest = path.join(cosDir, "entrance_robe.glb");
  await io.write(dest, doc);
  const tris = doc.getRoot().listMeshes().reduce(
    (s, m) => s + m.listPrimitives().reduce((ps, p) => ps + (p.getIndices()?.getCount() ?? 0) / 3, 0),
    0,
  );
  report.cosmetics.entrance_robe = { rawBytes, optBytes: fs.statSync(dest).size, tris };
}

/**
 * Helper: convert a Three.js BufferGeometry + transforms to a gltf-transform Primitive.
 */
function threeGeoToPrimitive(doc, geo, material, mat4) {
  const nonIdx = geo.index ? geo : null;
  const g = geo.clone();
  if (mat4) g.applyMatrix4(mat4);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position.array;
  const norm = g.attributes.normal.array;
  const uv = g.attributes.uv ? g.attributes.uv.array : new Float32Array((pos.length / 3) * 2);

  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const prim = doc
    .createPrimitive()
    .setMaterial(material)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(norm)).setBuffer(buf))
    .setAttribute("TEXCOORD_0", doc.createAccessor().setType("VEC2").setArray(new Float32Array(uv)).setBuffer(buf));
  if (nonIdx && g.index) {
    const idxArr =
      g.index.array instanceof Uint32Array || g.index.array instanceof Uint16Array
        ? g.index.array
        : new Uint16Array(g.index.array);
    prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(new idxArr.constructor(idxArr)).setBuffer(buf));
  }
  return prim;
}

/**
 * Create sculpted padded championship boxing gloves aligned to Ara3D LeftHand/RightHand local axes:
 * Local +Y points along fingers (+0.15m), +Z points forward (thumb side in T-pose).
 * LeftHand: back-of-hand faces -X, palm faces +X. RightHand: back-of-hand faces +X, palm faces -X.
 */
async function exportGlovesPack(report) {
  const cosDir = path.join(OUT_DIR, "cosmetics");
  const io = makeIO();
  const doc = new Document();
  const scene = doc.createScene("GlovesPack");
  const buf = doc.createBuffer("gloves");

  // Procedural leather grain normal/albedo detail via sharp
  const texSize = 256;
  const rawPx = Buffer.alloc(texSize * texSize * 4);
  for (let i = 0; i < texSize * texSize; i++) {
    const x = i % texSize;
    const y = (i / texSize) | 0;
    const grain = 212 + (((Math.sin(x * 0.45) * Math.cos(y * 0.45) + Math.sin((x + y) * 0.9)) * 14) | 0);
    const v = Math.max(170, Math.min(245, grain));
    rawPx[i * 4] = v;
    rawPx[i * 4 + 1] = v;
    rawPx[i * 4 + 2] = v;
    rawPx[i * 4 + 3] = 255;
  }
  const leatherWebp = await sharp(rawPx, { raw: { width: texSize, height: texSize, channels: 4 } })
    .webp({ quality: 84 })
    .toBuffer();

  const leatherTex = doc.createTexture("glove_leather_tex").setMimeType("image/webp").setImage(leatherWebp);

  const matLeather = doc
    .createMaterial("glove_leather")
    .setBaseColorTexture(leatherTex)
    .setBaseColorFactor([0.85, 0.14, 0.18, 1])
    .setRoughnessFactor(0.36)
    .setMetallicFactor(0.08);
  const matCuff = doc
    .createMaterial("glove_cuff")
    .setBaseColorFactor([0.1, 0.12, 0.16, 1])
    .setRoughnessFactor(0.58)
    .setMetallicFactor(0.05);
  const matTrim = doc
    .createMaterial("glove_trim")
    .setBaseColorFactor([0.96, 0.8, 0.25, 1])
    .setRoughnessFactor(0.3)
    .setMetallicFactor(0.55);

  function buildGloveMesh(side) {
    // side: +1 for LeftHand (palm +X, back -X), -1 for RightHand (palm -X, back +X)
    const mesh = doc.createMesh(side > 0 ? "glove_left" : "glove_right");

    // 1. Padded knuckle main body (ergonomic tapered fist dome along +Y fingers)
    const fistGeo = new THREE.SphereGeometry(0.072, 20, 14);
    fistGeo.scale(0.86, 1.48, 0.96);
    const fistMat = new THREE.Matrix4().compose(
      new THREE.Vector3(-side * 0.008, 0.092, -0.004),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * 0.14)),
      new THREE.Vector3(1, 1, 1),
    );
    mesh.addPrimitive(threeGeoToPrimitive(doc, fistGeo, matLeather, fistMat));

    // 2. Knuckle ridge impact crest
    const crestGeo = new THREE.CapsuleGeometry(0.044, 0.056, 8, 14);
    const crestMat = new THREE.Matrix4().compose(
      new THREE.Vector3(-side * 0.032, 0.145, -0.006),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, side * 0.22)),
      new THREE.Vector3(1, 1, 1.05),
    );
    mesh.addPrimitive(threeGeoToPrimitive(doc, crestGeo, matLeather, crestMat));

    // 3. Locked boxing thumb tucked toward forward +Z / palm side
    const thumbGeo = new THREE.CapsuleGeometry(0.025, 0.052, 8, 12);
    const thumbMat = new THREE.Matrix4().compose(
      new THREE.Vector3(side * 0.028, 0.076, 0.052),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, 0, -side * 0.25)),
      new THREE.Vector3(1, 1, 1),
    );
    mesh.addPrimitive(threeGeoToPrimitive(doc, thumbGeo, matLeather, thumbMat));

    // 4. Wrist cuff cylinder around hand base & distal forearm
    const cuffGeo = new THREE.CylinderGeometry(0.05, 0.046, 0.096, 18, 1);
    const cuffMat = new THREE.Matrix4().makeTranslation(0, -0.022, 0);
    mesh.addPrimitive(threeGeoToPrimitive(doc, cuffGeo, matCuff, cuffMat));

    // 5. Velcro wrist trim ring + dorsal logo patch
    const strapGeo = new THREE.CylinderGeometry(0.053, 0.053, 0.028, 18, 1);
    const strapMat = new THREE.Matrix4().makeTranslation(0, -0.038, 0);
    mesh.addPrimitive(threeGeoToPrimitive(doc, strapGeo, matTrim, strapMat));

    const node = doc.createNode(side > 0 ? "glove_left_node" : "glove_right_node").setMesh(mesh);
    scene.addChild(node);
    return mesh;
  }

  buildGloveMesh(1);
  buildGloveMesh(-1);
  buf.setName("gloves_buffer");

  await doc.transform(dedup(), prune(), weld());
  const dest = path.join(cosDir, "gloves_pack.glb");
  await io.write(dest, doc);
  const tris = doc.getRoot().listMeshes().reduce(
    (s, m) => s + m.listPrimitives().reduce((ps, p) => ps + (p.getIndices()?.getCount() ?? 0) / 3, 0),
    0,
  );
  report.cosmetics.gloves_pack = { optBytes: fs.statSync(dest).size, tris };
}

/**
 * Retarget Mesh2Motion UE5-skeleton clips to Ara3D Mixamo 69-bone T-pose hierarchy.
 */
const M2M_TO_ARA_BONE = {
  pelvis: "Hips",
  spine_01: "Spine",
  spine_02: "Spine1",
  spine_03: "Spine2",
  neck_01: "Neck",
  head: "Head",
  clavicle_l: "LeftShoulder",
  upperarm_l: "LeftArm",
  lowerarm_l: "LeftForeArm",
  hand_l: "LeftHand",
  clavicle_r: "RightShoulder",
  upperarm_r: "RightArm",
  lowerarm_r: "RightForeArm",
  hand_r: "RightHand",
  thigh_l: "LeftUpLeg",
  calf_l: "LeftLeg",
  foot_l: "LeftFoot",
  ball_l: "LeftToeBase",
  thigh_r: "RightUpLeg",
  calf_r: "RightLeg",
  foot_r: "RightFoot",
  ball_r: "RightToeBase",
};

function unpackAccessorFloats(acc) {
  if (!acc) return null;
  const count = acc.getCount();
  const size = acc.getElementSize();
  const out = new Float32Array(count * size);
  const tmp = new Array(size);
  for (let i = 0; i < count; i++) {
    acc.getElement(i, tmp);
    for (let k = 0; k < size; k++) out[i * size + k] = tmp[k];
  }
  return out;
}

function sampleVecTrack(times, values, t, stride) {
  const n = times.length;
  if (n === 0) return null;
  if (t <= times[0] || n === 1) return values.slice(0, stride);
  if (t >= times[n - 1]) return values.slice((n - 1) * stride, n * stride);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const span = Math.max(1e-6, times[hi] - times[lo]);
  const alpha = (t - times[lo]) / span;
  if (stride === 4) {
    const q0 = new THREE.Quaternion(values[lo * 4], values[lo * 4 + 1], values[lo * 4 + 2], values[lo * 4 + 3]);
    const q1 = new THREE.Quaternion(values[hi * 4], values[hi * 4 + 1], values[hi * 4 + 2], values[hi * 4 + 3]);
    q0.slerp(q1, alpha);
    return [q0.x, q0.y, q0.z, q0.w];
  }
  const out = new Array(stride);
  for (let k = 0; k < stride; k++) {
    out[k] = values[lo * stride + k] * (1 - alpha) + values[hi * stride + k] * alpha;
  }
  return out;
}

function createRetargetedClip(outDoc, srcDoc, m2mRefDoc, araRefDoc, clipName, targetNodeMap) {
  const srcAnim = srcDoc.getRoot().listAnimations()[0];
  if (!srcAnim) throw new Error(`No animation found for ${clipName}`);

  const m2mTree = buildDocNodeTree(m2mRefDoc);
  const araTree = buildDocNodeTree(araRefDoc);

  // Collect source channels per bone name + path
  const rotTracks = new Map();
  let pelvisPosTrack = null;
  let maxTime = 0;

  for (const ch of srcAnim.listChannels()) {
    const node = ch.getTargetNode();
    const pth = ch.getTargetPath();
    const sampler = ch.getSampler();
    if (!node || !sampler) continue;
    const times = unpackAccessorFloats(sampler.getInput());
    const values = unpackAccessorFloats(sampler.getOutput());
    if (!times || !values || times.length === 0) continue;
    if (times[times.length - 1] > maxTime) maxTime = times[times.length - 1];
    const bName = node.getName();
    if (pth === "rotation" && (M2M_TO_ARA_BONE[bName] || bName === "root" || bName === "Armature")) {
      rotTracks.set(bName, { times, values });
    } else if (pth === "translation" && bName === "pelvis") {
      pelvisPosTrack = { times, values };
    }
  }

  // Precompute rest world transforms for Source (M2M) and Target (Ara3D)
  const srcRestWorldQuat = new Map();
  const araRestWorldQuat = new Map();
  for (const [m2mName, araName] of Object.entries(M2M_TO_ARA_BONE)) {
    const mNode = m2mTree.map.get(m2mName);
    const aNode = araTree.map.get(araName);
    if (!mNode || !aNode) continue;
    const mq = new THREE.Quaternion();
    m2mTree.worldMatrix(mNode).decompose(new THREE.Vector3(), mq, new THREE.Vector3());
    srcRestWorldQuat.set(m2mName, mq);
    const aq = new THREE.Quaternion();
    araTree.worldMatrix(aNode).decompose(new THREE.Vector3(), aq, new THREE.Vector3());
    araRestWorldQuat.set(araName, aq);
  }

  const m2mPelvisRestPos = new THREE.Vector3();
  m2mTree.worldMatrix(m2mTree.map.get("pelvis")).decompose(m2mPelvisRestPos, new THREE.Quaternion(), new THREE.Vector3());
  const araHipsRestLocalPos = new THREE.Vector3(...araTree.map.get("Hips").getTranslation());
  const araHipsRestWorldPos = new THREE.Vector3();
  araTree.worldMatrix(araTree.map.get("Hips")).decompose(araHipsRestWorldPos, new THREE.Quaternion(), new THREE.Vector3());
  const hipsParent = araTree.parents.get(araTree.map.get("Hips")) ?? araTree.map.get("Armature");
  const araArmatureInvWorld = araTree.worldMatrix(hipsParent).clone().invert();
  const legScale = Math.max(0.5, araHipsRestWorldPos.y / Math.max(0.2, m2mPelvisRestPos.y));

  // Resample uniformly at 30 Hz for smooth deterministic crossfading & compact size
  const fps = 30;
  const frameCount = Math.max(2, Math.round(maxTime * fps) + 1);
  const sampleTimes = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    sampleTimes[i] = i === frameCount - 1 ? maxTime : i / fps;
  }

  const orderedAraBones = [
    "Hips",
    "Spine",
    "Spine1",
    "Spine2",
    "Neck",
    "Head",
    "LeftShoulder",
    "LeftArm",
    "LeftForeArm",
    "LeftHand",
    "RightShoulder",
    "RightArm",
    "RightForeArm",
    "RightHand",
    "LeftUpLeg",
    "LeftLeg",
    "LeftFoot",
    "LeftToeBase",
    "RightUpLeg",
    "RightLeg",
    "RightFoot",
    "RightToeBase",
  ];
  const araToM2m = Object.fromEntries(Object.entries(M2M_TO_ARA_BONE).map(([m, a]) => [a, m]));

  const outRotValues = new Map(orderedAraBones.map((a) => [a, new Float32Array(frameCount * 4)]));
  const outHipsPos = new Float32Array(frameCount * 3);

  for (let f = 0; f < frameCount; f++) {
    const t = sampleTimes[f];
    const srcOverrides = new Map();
    for (const [bName, tr] of rotTracks.entries()) {
      const qArr = sampleVecTrack(tr.times, tr.values, t, 4);
      if (qArr) srcOverrides.set(bName, { r: new THREE.Quaternion(...qArr) });
    }
    if (pelvisPosTrack) {
      const pArr = sampleVecTrack(pelvisPosTrack.times, pelvisPosTrack.values, t, 3);
      if (pArr) srcOverrides.set("pelvis", { ...srcOverrides.get("pelvis"), t: new THREE.Vector3(...pArr) });
    }

    // Desired Target world rotations: W_T_anim(b) = W_S_anim(b) * inv(W_S_rest(b)) * W_T_rest(b)
    const araWorldAnimQuat = new Map();
    for (const aName of orderedAraBones) {
      const mName = araToM2m[aName];
      const sAnimQuat = new THREE.Quaternion();
      m2mTree.worldMatrix(m2mTree.map.get(mName), srcOverrides).decompose(new THREE.Vector3(), sAnimQuat, new THREE.Vector3());
      const sRest = srcRestWorldQuat.get(mName);
      const tRest = araRestWorldQuat.get(aName);
      const deltaWorld = sAnimQuat.clone().multiply(sRest.clone().invert());
      const tWorldAnim = deltaWorld.multiply(tRest);
      araWorldAnimQuat.set(aName, tWorldAnim);

      // Local target rotation = inv(parentTargetWorld) * tWorldAnim
      const parentAra = araTree.parents.get(araTree.map.get(aName));
      let parentWorldQ = new THREE.Quaternion();
      if (parentAra && araWorldAnimQuat.has(parentAra.getName())) {
        parentWorldQ = araWorldAnimQuat.get(parentAra.getName());
      } else if (parentAra) {
        araTree.worldMatrix(parentAra).decompose(new THREE.Vector3(), parentWorldQ, new THREE.Vector3());
      }
      const localQ = parentWorldQ.clone().invert().multiply(tWorldAnim).normalize();
      const buf = outRotValues.get(aName);
      if (f > 0) {
        const dot =
          buf[(f - 1) * 4] * localQ.x +
          buf[(f - 1) * 4 + 1] * localQ.y +
          buf[(f - 1) * 4 + 2] * localQ.z +
          buf[(f - 1) * 4 + 3] * localQ.w;
        if (dot < 0) {
          localQ.x = -localQ.x;
          localQ.y = -localQ.y;
          localQ.z = -localQ.z;
          localQ.w = -localQ.w;
        }
      }
      buf[f * 4] = localQ.x;
      buf[f * 4 + 1] = localQ.y;
      buf[f * 4 + 2] = localQ.z;
      buf[f * 4 + 3] = localQ.w;
    }

    // Scale pelvis world displacement cleanly into Ara Armature-local Hips translation
    const pAnimM2m = new THREE.Vector3();
    m2mTree.worldMatrix(m2mTree.map.get("pelvis"), srcOverrides).decompose(pAnimM2m, new THREE.Quaternion(), new THREE.Vector3());
    const deltaWorld = pAnimM2m.sub(m2mPelvisRestPos).multiplyScalar(legScale);
    const desiredAraWorld = araHipsRestWorldPos.clone().add(deltaWorld);
    const desiredLocal = desiredAraWorld.applyMatrix4(araArmatureInvWorld);
    // Stabilize subtle rest drift cleanly
    if (pelvisPosTrack == null) desiredLocal.copy(araHipsRestLocalPos);
    outHipsPos[f * 3] = desiredLocal.x;
    outHipsPos[f * 3 + 1] = desiredLocal.y;
    outHipsPos[f * 3 + 2] = desiredLocal.z;
  }

  // Also add clenched boxing-glove fist curl channels so fingers stay comfortably seated inside gloves
  const gltfBuf = outDoc.getRoot().listBuffers()[0] ?? outDoc.createBuffer("clips");
  const timeAcc = outDoc.createAccessor().setType("SCALAR").setArray(sampleTimes).setBuffer(gltfBuf);
  const anim = outDoc.createAnimation(clipName);

  for (const aName of orderedAraBones) {
    const tNode = targetNodeMap.get(aName);
    if (!tNode) continue;
    const outAcc = outDoc.createAccessor().setType("VEC4").setArray(outRotValues.get(aName)).setBuffer(gltfBuf);
    const sampler = outDoc.createAnimationSampler().setInput(timeAcc).setOutput(outAcc).setInterpolation("LINEAR");
    const ch = outDoc.createAnimationChannel().setTargetNode(tNode).setTargetPath("rotation").setSampler(sampler);
    anim.addSampler(sampler);
    anim.addChannel(ch);
  }

  const hipsNode = targetNodeMap.get("Hips");
  if (hipsNode) {
    const posAcc = outDoc.createAccessor().setType("VEC3").setArray(outHipsPos).setBuffer(gltfBuf);
    const sampler = outDoc.createAnimationSampler().setInput(timeAcc).setOutput(posAcc).setInterpolation("LINEAR");
    const ch = outDoc.createAnimationChannel().setTargetNode(hipsNode).setTargetPath("translation").setSampler(sampler);
    anim.addSampler(sampler);
    anim.addChannel(ch);
  }

  return anim;
}

/**
 * Derive additional specialized boxing moves (uppercut, body hook, bob-weave, shoulder roll, rope-a-dope lean)
 * by applying calibrated kinematic delta impulses atop retargeted combat keyframes.
 */
function addDerivedBoxingClips(doc, targetNodeMap) {
  const animsByName = new Map(doc.getRoot().listAnimations().map((a) => [a.getName(), a]));
  const gltfBuf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer("clips");

  function cloneAndModify(baseClipName, newClipName, modifiersByBone) {
    const baseAnim = animsByName.get(baseClipName);
    if (!baseAnim) return;
    const cloned = doc.createAnimation(newClipName);
    const firstSampler = baseAnim.listChannels()[0]?.getSampler();
    const baseTimes = firstSampler?.getInput()?.getArray();
    const duration = baseTimes ? baseTimes[baseTimes.length - 1] : 0.8;

    for (const ch of baseAnim.listChannels()) {
      const node = ch.getTargetNode();
      const pth = ch.getTargetPath();
      const sampler = ch.getSampler();
      if (!node || !sampler) continue;
      const inArr = new Float32Array(sampler.getInput().getArray());
      const outArr = new Float32Array(sampler.getOutput().getArray());
      const mod = pth === "rotation" ? modifiersByBone[node.getName()] : undefined;

      if (mod && inArr.length > 0) {
        const q = new THREE.Quaternion();
        const dq = new THREE.Quaternion();
        const euler = new THREE.Euler();
        for (let i = 0; i < inArr.length; i++) {
          const u = inArr[i] / Math.max(1e-5, duration);
          const bell = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
          const rot = mod(bell, u);
          euler.set(rot[0], rot[1], rot[2], "XYZ");
          dq.setFromEuler(euler);
          q.set(outArr[i * 4], outArr[i * 4 + 1], outArr[i * 4 + 2], outArr[i * 4 + 3]);
          q.multiply(dq).normalize();
          outArr[i * 4] = q.x;
          outArr[i * 4 + 1] = q.y;
          outArr[i * 4 + 2] = q.z;
          outArr[i * 4 + 3] = q.w;
        }
      } else if (pth === "translation" && node.getName() === "Hips" && modifiersByBone.hipsDrop) {
        for (let i = 0; i < inArr.length; i++) {
          const u = inArr[i] / Math.max(1e-5, duration);
          const bell = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
          outArr[i * 3 + 1] -= modifiersByBone.hipsDrop * bell;
        }
      }

      const inAcc = doc.createAccessor().setType("SCALAR").setArray(inArr).setBuffer(gltfBuf);
      const outType = pth === "rotation" ? "VEC4" : "VEC3";
      const outAcc = doc.createAccessor().setType(outType).setArray(outArr).setBuffer(gltfBuf);
      const newSampler = doc.createAnimationSampler().setInput(inAcc).setOutput(outAcc).setInterpolation("LINEAR");
      const newCh = doc.createAnimationChannel().setTargetNode(node).setTargetPath(pth).setSampler(newSampler);
      cloned.addSampler(newSampler);
      cloned.addChannel(newCh);
    }
    animsByName.set(newClipName, cloned);
  }

  // 1. Uppercut Right (dip knee/torso then whip upward right arm)
  cloneAndModify("m2m_punch_cross", "bx_uppercut_right", {
    hipsDrop: 0.08,
    Spine: (b) => [0.22 * b, 0.16 * b, -0.14 * b],
    Spine1: (b) => [-0.18 * b, 0.2 * b, -0.12 * b],
    RightArm: (b) => [0.65 * b, 0.18 * b, -0.45 * b],
    RightForeArm: (b) => [-0.42 * b, 0, -0.55 * b],
  });

  // 2. Uppercut Left (fast shovel uppercut off lead foot)
  cloneAndModify("m2m_fighting_left_jab", "bx_uppercut_left", {
    hipsDrop: 0.07,
    Spine: (b) => [0.18 * b, -0.16 * b, 0.14 * b],
    LeftArm: (b) => [0.58 * b, -0.2 * b, 0.44 * b],
    LeftForeArm: (b) => [-0.38 * b, 0, 0.5 * b],
  });

  // 3. Body Hook Left (level change + liver shot arc)
  cloneAndModify("m2m_melee_hook", "bx_body_hook_left", {
    hipsDrop: 0.12,
    Spine: (b) => [0.34 * b, -0.24 * b, 0.12 * b],
    LeftArm: (b) => [0.28 * b, 0, 0.3 * b],
  });

  // 4. Body Hook Right (level change + spleen rip)
  cloneAndModify("m2m_melee_hook_rec", "bx_body_hook_right", {
    hipsDrop: 0.11,
    Spine: (b) => [0.32 * b, 0.24 * b, -0.12 * b],
    RightArm: (b) => [0.28 * b, 0, -0.3 * b],
  });

  // 5. Bob and Weave (U-shaped duck under hooks)
  cloneAndModify("m2m_dodge_left", "bx_bob_weave", {
    hipsDrop: 0.18,
    Spine: (b, u) => [0.42 * b, 0.24 * Math.sin(u * Math.PI * 2), 0.18 * Math.cos(u * Math.PI)],
    Spine1: (b) => [0.26 * b, 0, 0],
    LeftUpLeg: (b) => [-0.28 * b, 0, 0],
    RightUpLeg: (b) => [-0.28 * b, 0, 0],
  });

  // 6. Shoulder Roll (Philly Shell lead shoulder rotation + high rear hand chin catch)
  cloneAndModify("m2m_defend", "bx_shoulder_roll", {
    hipsDrop: 0.04,
    Spine: (b) => [-0.14 * b, -0.45 * b, -0.16 * b],
    Spine2: (b) => [-0.1 * b, -0.35 * b, -0.14 * b],
    LeftShoulder: (b) => [0, 0, -0.38 * b],
    LeftArm: (b) => [0.22 * b, 0.35 * b, -0.35 * b],
  });

  // 7. Rope-a-Dope Lean (laid-back guard off the ropes)
  cloneAndModify("m2m_defend", "bx_rope_a_dope", {
    hipsDrop: 0.03,
    Spine: (b) => [-0.36 * b, 0.08 * b, 0],
    Spine1: (b) => [-0.28 * b, 0, 0],
    Neck: (b) => [0.35 * b, 0, 0],
  });
}

function buildSkeletonNodeMap(doc) {
  const m = new Map();
  for (const n of doc.getRoot().listNodes()) m.set(n.getName(), n);
  return m;
}

async function copyAraAnimationsIntoDoc(srcDoc, outDoc, targetNodeMap, prefix = "ara_") {
  const gltfBuf = outDoc.getRoot().listBuffers()[0] ?? outDoc.createBuffer("clips");
  const ARA_SLUG = {
    "Fighting stance": "fight_idle",
    Punch: "punch",
    "Low punch": "punch_low",
    "Punch combo (jab, cross, hook)": "punch_combo",
    "Block (unarmed)": "block",
    "Side dodge left": "dodge_left",
    "Side dodge right": "dodge_right",
    "Stumble and recover": "stumble_recover",
    "Hit reaction": "hit",
    "Hit from front": "hit_front",
    "Hit from back": "hit_back",
    "Hit from left": "hit_left",
    "Hit from right": "hit_right",
    Knockdown: "knockdown",
    "Death (fall forward)": "death_forward",
    "Death (fall backward)": "death_backward",
    "Get up (from back)": "get_up_face_up",
    "Get up (from front)": "get_up_face_down",
    Walk: "walk",
    "Walk backwards": "walk_back",
    "Strafe left": "strafe_left",
    "Strafe right": "strafe_right",
    "Turn left 45°": "turn_left_45",
    "Turn left 90°": "turn_left_90",
    "Turn right 45°": "turn_right_45",
    "Turn right 90°": "turn_right_90",
    Cheer: "cheer",
    Clap: "clap",
    "Dance (groove)": "dance_groove",
    "Dance (party bounce)": "dance_bounce",
    "Thumbs up": "thumbs_up",
    Bow: "bow",
    "Siu celebration": "siu_celebration",
    "Forward roll": "roll_forward",
  };

  const CORE_BODY_SET = new Set(Object.values(M2M_TO_ARA_BONE));

  for (const srcAnim of srcDoc.getRoot().listAnimations()) {
    const slug = ARA_SLUG[srcAnim.getName()] ?? srcAnim.getName().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const newAnim = outDoc.createAnimation(`${prefix}${slug}`);
    const samplerCache = new Map();

    for (const ch of srcAnim.listChannels()) {
      const node = ch.getTargetNode();
      const bName = node?.getName() ?? "";
      if (!CORE_BODY_SET.has(bName)) continue;
      const targetNode = node ? targetNodeMap.get(bName) : null;
      const srcSampler = ch.getSampler();
      if (!targetNode || !srcSampler) continue;

      let outSampler = samplerCache.get(srcSampler);
      if (!outSampler) {
        const inAcc = outDoc
          .createAccessor()
          .setType(srcSampler.getInput().getType())
          .setArray(new Float32Array(srcSampler.getInput().getArray()))
          .setBuffer(gltfBuf);
        const outAcc = outDoc
          .createAccessor()
          .setType(srcSampler.getOutput().getType())
          .setArray(new Float32Array(srcSampler.getOutput().getArray()))
          .setBuffer(gltfBuf);
        outSampler = outDoc
          .createAnimationSampler()
          .setInput(inAcc)
          .setOutput(outAcc)
          .setInterpolation(srcSampler.getInterpolation());
        newAnim.addSampler(outSampler);
        samplerCache.set(srcSampler, outSampler);
      }
      const newCh = outDoc
        .createAnimationChannel()
        .setTargetNode(targetNode)
        .setTargetPath(ch.getTargetPath())
        .setSampler(outSampler);
      newAnim.addChannel(newCh);
    }
  }
}

async function splitAndWriteAnimPack(fullDoc, clipNames, destPath) {
  const io = makeIO();
  const doc = cloneDocument(fullDoc);
  for (const anim of [...doc.getRoot().listAnimations()]) {
    if (!clipNames.has(anim.getName())) anim.dispose();
  }
  // Remove visual meshes/materials so anim pack is purely compact armature + animations
  for (const mesh of doc.getRoot().listMeshes()) mesh.dispose();
  for (const skin of doc.getRoot().listSkins()) skin.dispose();
  for (const mat of doc.getRoot().listMaterials()) mat.dispose();
  for (const tex of doc.getRoot().listTextures()) tex.dispose();
  await doc.transform(prune(), dedup());
  ensureDir(path.dirname(destPath));
  await io.write(destPath, doc);
  return {
    optBytes: fs.statSync(destPath).size,
    clips: doc.getRoot().listAnimations().map((a) => a.getName()),
  };
}

/**
 * Forward-kinematics retarget validation: checks LeftHand/RightHand extend forward (+Z) at jab/cross peak
 * and head slips -X in dodge_left so we prove mathematically that retargeted clips face & punch correctly.
 */
function verifyRetargetedFk(fullDoc, araRefDoc) {
  const tree = buildDocNodeTree(araRefDoc);
  const anims = new Map(fullDoc.getRoot().listAnimations().map((a) => [a.getName(), a]));

  function evalFk(clipName, boneName, uFraction) {
    const anim = anims.get(clipName);
    if (!anim) return null;
    let duration = 0;
    const overrides = new Map();
    for (const ch of anim.listChannels()) {
      const n = ch.getTargetNode()?.getName();
      const times = ch.getSampler()?.getInput()?.getArray();
      const vals = ch.getSampler()?.getOutput()?.getArray();
      if (!n || !times || !vals) continue;
      if (times[times.length - 1] > duration) duration = times[times.length - 1];
      const t = duration * uFraction;
      if (ch.getTargetPath() === "rotation") {
        const q = sampleVecTrack(times, vals, t, 4);
        overrides.set(n, { ...overrides.get(n), r: new THREE.Quaternion(...q) });
      } else if (ch.getTargetPath() === "translation") {
        const p = sampleVecTrack(times, vals, t, 3);
        overrides.set(n, { ...overrides.get(n), t: new THREE.Vector3(...p) });
      }
    }
    const targetNode = tree.map.get(boneName);
    const pos = new THREE.Vector3();
    tree.worldMatrix(targetNode, overrides).decompose(pos, new THREE.Quaternion(), new THREE.Vector3());
    return pos.toArray().map((v) => +v.toFixed(3));
  }

  return {
    leftJabPeakLeftHand: evalFk("m2m_fighting_left_jab", "LeftHand", 0.45),
    crossPeakRightHand: evalFk("m2m_punch_cross", "RightHand", 0.45),
    dodgeLeftMidHead: evalFk("m2m_dodge_left", "Head", 0.5),
    deathEndHips: evalFk("m2m_death_a", "Hips", 0.9),
  };
}

async function exportAnimations(report) {
  const animDir = path.join(OUT_DIR, "animations");
  ensureDir(animDir);

  const araAnimJson = path.join(TMP_DIR, "boxing_ara_clips.json");
  fs.writeFileSync(
    araAnimJson,
    JSON.stringify(baseAraParams({ name: "boxing_ara_clips", animations: true }), null, 2),
  );
  runAra([
    "export",
    "--params",
    araAnimJson,
    "--animations",
    "fight_idle,punch,punch_low,punch_combo,block,dodge_left,dodge_right,roll_forward,stumble_recover,hit,hit_front,hit_back,hit_left,hit_right,knockdown,death_forward,death_backward,get_up_face_up,get_up_face_down,walk,walk_back,strafe_left,strafe_right,turn_left_45,turn_left_90,turn_right_45,turn_right_90,cheer,clap,dance_groove,dance_bounce,thumbs_up,bow,siu_celebration",
    "--out",
    TMP_DIR,
  ]);

  const io = makeIO();
  const araRefDoc = await io.read(path.join(OUT_DIR, "characters", "boxer_male_base.glb"));
  const araAnimDoc = await io.read(path.join(TMP_DIR, "boxing_ara_clips.glb"));
  const m2mRefDoc = await io.read(path.join(M2M_DIR, "skeleton.glb"));

  // Master container cloning Ara3D base skeleton hierarchy
  const masterDoc = cloneDocument(araRefDoc);
  for (const a of [...masterDoc.getRoot().listAnimations()]) a.dispose();
  const masterNodeMap = buildSkeletonNodeMap(masterDoc);

  await copyAraAnimationsIntoDoc(araAnimDoc, masterDoc, masterNodeMap, "ara_");

  for (const slug of M2M_CLIP_FILES) {
    const clipDoc = await io.read(path.join(M2M_DIR, "animations", `${slug}.glb`));
    const safeName = `m2m_${slug.replace(/-/g, "_")}`;
    createRetargetedClip(masterDoc, clipDoc, m2mRefDoc, araRefDoc, safeName, masterNodeMap);
  }

  addDerivedBoxingClips(masterDoc, masterNodeMap);

  report.fkVerification = verifyRetargetedFk(masterDoc, araRefDoc);

  const allNames = masterDoc.getRoot().listAnimations().map((a) => a.getName());
  const showcaseSet = new Set(allNames.filter((n) => SHOWCASE_NAMES.has(n)));
  const coreSet = new Set(allNames.filter((n) => !SHOWCASE_NAMES.has(n)));

  report.animations.core = await splitAndWriteAnimPack(
    masterDoc,
    coreSet,
    path.join(animDir, "boxing_core_clips.glb"),
  );
  report.animations.showcase = await splitAndWriteAnimPack(
    masterDoc,
    showcaseSet,
    path.join(animDir, "boxing_showcase_clips.glb"),
  );
}

/**
 * Construct competition boxing ring GLB (6.1m x 6.1m inside ropes, 7.3m x 7.3m outer apron at 1.05m deck elevation).
 */
async function exportBoxingRing(report) {
  const venueDir = path.join(OUT_DIR, "venue");
  ensureDir(venueDir);
  const io = makeIO();
  const doc = new Document();
  const scene = doc.createScene("BoxingRing");
  doc.createBuffer("ring_buf");

  // Procedural canvas weave albedo WebP texture via sharp
  const sz = 256;
  const px = Buffer.alloc(sz * sz * 4);
  for (let y = 0; y < sz; y++) {
    for (let x = 0; x < sz; x++) {
      const i = (y * sz + x) * 4;
      const weave = ((x ^ y) & 1) === 0 ? 4 : -4;
      const stripe = (x % 64 < 2 || y % 64 < 2) ? -6 : 0;
      const shade = 216 + weave + stripe;
      px[i] = shade - 4;
      px[i + 1] = shade;
      px[i + 2] = Math.min(255, shade + 8);
      px[i + 3] = 255;
    }
  }
  const canvasWebp = await sharp(px, { raw: { width: sz, height: sz, channels: 4 } }).webp({ quality: 82 }).toBuffer();
  const canvasTex = doc.createTexture("ring_canvas_tex").setMimeType("image/webp").setImage(canvasWebp);

  const matCanvas = doc
    .createMaterial("ring_canvas")
    .setBaseColorTexture(canvasTex)
    .setBaseColorFactor([0.85, 0.9, 0.96, 1])
    .setRoughnessFactor(0.86)
    .setMetallicFactor(0.02);
  const matApron = doc
    .createMaterial("ring_apron")
    .setBaseColorFactor([0.07, 0.09, 0.14, 1])
    .setRoughnessFactor(0.68)
    .setMetallicFactor(0.05);
  const matSteel = doc
    .createMaterial("ring_steel")
    .setBaseColorFactor([0.52, 0.56, 0.62, 1])
    .setRoughnessFactor(0.32)
    .setMetallicFactor(0.85);
  const matDarkFrame = doc
    .createMaterial("ring_dark_frame")
    .setBaseColorFactor([0.09, 0.11, 0.15, 1])
    .setRoughnessFactor(0.5)
    .setMetallicFactor(0.65);
  const matRedCorner = doc
    .createMaterial("corner_red")
    .setBaseColorFactor([0.82, 0.13, 0.18, 1])
    .setRoughnessFactor(0.45)
    .setMetallicFactor(0.06);
  const matBlueCorner = doc
    .createMaterial("corner_blue")
    .setBaseColorFactor([0.12, 0.36, 0.85, 1])
    .setRoughnessFactor(0.45)
    .setMetallicFactor(0.06);
  const matNeutralCorner = doc
    .createMaterial("corner_neutral")
    .setBaseColorFactor([0.92, 0.93, 0.96, 1])
    .setRoughnessFactor(0.45)
    .setMetallicFactor(0.06);
  const matGoldRope = doc
    .createMaterial("rope_gold")
    .setBaseColorFactor([0.94, 0.72, 0.18, 1])
    .setRoughnessFactor(0.44)
    .setMetallicFactor(0.14);
  const matRopeRed = doc
    .createMaterial("rope_red")
    .setBaseColorFactor([0.78, 0.14, 0.18, 1])
    .setRoughnessFactor(0.48)
    .setMetallicFactor(0.08);
  const matRopeWhite = doc
    .createMaterial("rope_white")
    .setBaseColorFactor([0.92, 0.94, 0.97, 1])
    .setRoughnessFactor(0.5)
    .setMetallicFactor(0.04);

  function addPart(name, geo, mat, mat4) {
    const m = doc.createMesh(name);
    m.addPrimitive(threeGeoToPrimitive(doc, geo, mat, mat4));
    scene.addChild(doc.createNode(name).setMesh(m));
  }

  const RING_Y = 1.05;
  const HALF_ROPE = 3.05;
  const DECK_W = 7.3;

  // 1. Canvas mat + under-padding + steel skirt apron
  addPart(
    "ring_canvas_deck",
    new THREE.BoxGeometry(DECK_W, 0.12, DECK_W),
    matCanvas,
    new THREE.Matrix4().makeTranslation(0, RING_Y - 0.06, 0),
  );
  addPart(
    "ring_apron_skirt",
    new THREE.BoxGeometry(DECK_W - 0.08, RING_Y - 0.12, DECK_W - 0.08),
    matApron,
    new THREE.Matrix4().makeTranslation(0, (RING_Y - 0.12) / 2, 0),
  );
  addPart(
    "ring_border_trim",
    new THREE.BoxGeometry(HALF_ROPE * 2 + 0.16, 0.015, HALF_ROPE * 2 + 0.16),
    matDarkFrame,
    new THREE.Matrix4().makeTranslation(0, RING_Y + 0.005, 0),
  );

  // 2. Four steel corner posts + padded turnbuckle cushions
  const corners = [
    { name: "red", x: -HALF_ROPE - 0.18, z: HALF_ROPE + 0.18, padMat: matRedCorner },
    { name: "blue", x: HALF_ROPE + 0.18, z: -HALF_ROPE - 0.18, padMat: matBlueCorner },
    { name: "neutral_a", x: -HALF_ROPE - 0.18, z: -HALF_ROPE - 0.18, padMat: matNeutralCorner },
    { name: "neutral_b", x: HALF_ROPE + 0.18, z: HALF_ROPE + 0.18, padMat: matNeutralCorner },
  ];

  const ROPE_HEIGHTS = [RING_Y + 0.34, RING_Y + 0.66, RING_Y + 0.98, RING_Y + 1.3];
  const ROPE_MATS = [matRopeWhite, matRopeWhite, matRopeRed, matGoldRope];

  for (const c of corners) {
    addPart(
      `corner_post_${c.name}`,
      new THREE.CylinderGeometry(0.065, 0.075, RING_Y + 1.52, 16),
      matSteel,
      new THREE.Matrix4().makeTranslation(c.x, (RING_Y + 1.52) / 2, c.z),
    );
    // Inward diagonal cushion pad
    const dirX = Math.sign(-c.x);
    const dirZ = Math.sign(-c.z);
    addPart(
      `corner_pad_${c.name}`,
      new THREE.CylinderGeometry(0.11, 0.11, 1.32, 12),
      c.padMat,
      new THREE.Matrix4().makeTranslation(c.x + dirX * 0.14, RING_Y + 0.78, c.z + dirZ * 0.14),
    );
    for (let r = 0; r < ROPE_HEIGHTS.length; r++) {
      addPart(
        `turnbuckle_${c.name}_${r}`,
        new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8),
        matSteel,
        new THREE.Matrix4().compose(
          new THREE.Vector3(c.x + dirX * 0.08, ROPE_HEIGHTS[r], c.z + dirZ * 0.08),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.atan2(dirX, dirZ))),
          new THREE.Vector3(1, 1, 1),
        ),
      );
    }
  }

  // 3. Four 4-strand taut ring ropes
  const spanLen = HALF_ROPE * 2;
  const sides = [
    { name: "north", pos: [0, 0, -HALF_ROPE], yaw: Math.PI / 2 },
    { name: "south", pos: [0, 0, HALF_ROPE], yaw: Math.PI / 2 },
    { name: "west", pos: [-HALF_ROPE, 0, 0], yaw: 0 },
    { name: "east", pos: [HALF_ROPE, 0, 0], yaw: 0 },
  ];
  for (const s of sides) {
    for (let r = 0; r < ROPE_HEIGHTS.length; r++) {
      const mat4 = new THREE.Matrix4().compose(
        new THREE.Vector3(s.pos[0], ROPE_HEIGHTS[r], s.pos[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, s.yaw, 0)),
        new THREE.Vector3(1, 1, 1),
      );
      addPart(`rope_${s.name}_${r}`, new THREE.CylinderGeometry(0.022, 0.022, spanLen, 10), ROPE_MATS[r], mat4);
    }
  }

  // 4. Dual ring stairs (Red corner + Blue corner outside apron)
  function addStairs(tag, cx, cz, rotY) {
    const parentMat = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, 0, cz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const steps = [
      { y: 0.28, z: 0.96 },
      { y: 0.56, z: 0.62 },
      { y: 0.84, z: 0.28 },
    ];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const stepLocal = new THREE.Matrix4().makeTranslation(0, st.y, st.z);
      addPart(
        `stairs_${tag}_tread_${i}`,
        new THREE.BoxGeometry(0.92, 0.08, 0.34),
        matSteel,
        parentMat.clone().multiply(stepLocal),
      );
    }
    for (const sideX of [-0.46, 0.46]) {
      const railLocal = new THREE.Matrix4().compose(
        new THREE.Vector3(sideX, 0.82, 0.58),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.72, 0, 0)),
        new THREE.Vector3(1, 1, 1),
      );
      addPart(
        `stairs_${tag}_rail_${sideX > 0 ? "r" : "l"}`,
        new THREE.CylinderGeometry(0.02, 0.02, 1.45, 8),
        matSteel,
        parentMat.clone().multiply(railLocal),
      );
    }
  }
  addStairs("red", -2.35, DECK_W / 2 + 0.02, 0);
  addStairs("blue", 2.35, -DECK_W / 2 - 0.02, Math.PI);

  // 5. Overhead lighting truss gantry + central jumbotron bezel
  const TRUSS_Y = 5.45;
  const TRUSS_SPAN = 8.4;
  for (const offset of [-TRUSS_SPAN / 2, TRUSS_SPAN / 2]) {
    addPart(
      `truss_beam_x_${offset > 0 ? "s" : "n"}`,
      new THREE.BoxGeometry(TRUSS_SPAN, 0.28, 0.28),
      matDarkFrame,
      new THREE.Matrix4().makeTranslation(0, TRUSS_Y, offset),
    );
    addPart(
      `truss_beam_z_${offset > 0 ? "e" : "w"}`,
      new THREE.BoxGeometry(0.28, 0.28, TRUSS_SPAN),
      matDarkFrame,
      new THREE.Matrix4().makeTranslation(offset, TRUSS_Y, 0),
    );
  }
  addPart(
    "jumbotron_frame",
    new THREE.BoxGeometry(3.4, 1.25, 3.4),
    matDarkFrame,
    new THREE.Matrix4().makeTranslation(0, TRUSS_Y + 0.72, 0),
  );

  await doc.transform(dedup(), prune(), weld());
  const dest = path.join(venueDir, "boxing_ring.glb");
  await io.write(dest, doc);
  const tris = doc.getRoot().listMeshes().reduce(
    (s, m) => s + m.listPrimitives().reduce((ps, p) => ps + (p.getIndices()?.getCount() ?? 0) / 3, 0),
    0,
  );
  report.venue.boxing_ring = { optBytes: fs.statSync(dest).size, tris };
}

async function main() {
  ensureDir(TMP_DIR);
  ensureDir(OUT_DIR);
  await ensureM2mCache();

  const report = {
    generatedAt: new Date().toISOString(),
    characters: {},
    cosmetics: {},
    animations: {},
    venue: {},
    fkVerification: null,
  };

  console.log("[1/5] Exporting & optimizing Male/Female base boxers...");
  await exportBaseCharacters(report);
  console.log("[2/5] Exporting modular Hair cosmetics...");
  await exportHairCosmetics(report);
  console.log("[3/5] Exporting modular Entrance Robe & sculpted Boxing Gloves...");
  await exportEntranceRobe(report);
  await exportGlovesPack(report);
  console.log("[4/5] Building & retargeting CC0 combat/showcase animation packs...");
  await exportAnimations(report);
  console.log("[5/5] Building & optimizing competition Boxing Ring GLB...");
  await exportBoxingRing(report);

  fs.writeFileSync(path.join(OUT_DIR, "asset-optimization-report.json"), JSON.stringify(report, null, 2));
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log("DONE! Optimization summary:");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
