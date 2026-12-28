#!/usr/bin/env node
/**
 * Inspect the real alternative boxer GLB's skin joints and vertex weights.
 * This is diagnostic only: it does not modify the source GLB or production assets.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const GLB_PATH = path.join(ROOT, "public/assets/boxing/characters/boxer-rigged.glb");
const REPORT_PATH = path.join(ROOT, "artifacts/boxer-rig-skinning-report.json");

const COMPONENTS = {
  5120: { bytes: 1, read: (view, offset) => view.getInt8(offset), signed: true },
  5121: { bytes: 1, read: (view, offset) => view.getUint8(offset), signed: false },
  5122: { bytes: 2, read: (view, offset) => view.getInt16(offset, true), signed: true },
  5123: { bytes: 2, read: (view, offset) => view.getUint16(offset, true), signed: false },
  5125: { bytes: 4, read: (view, offset) => view.getUint32(offset, true), signed: false },
  5126: { bytes: 4, read: (view, offset) => view.getFloat32(offset, true), float: true },
};
const TYPE_COMPONENTS = {
  SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4,
  MAT2: 4, MAT3: 9, MAT4: 16,
};
const FINGER_BONE_PATTERN = /(thumb|index|middle|ring|pinky|little|finger|phalange|metacarp)/i;
const HAND_BONE_PATTERN = /(hand|wrist)/i;

function parseGlb(buffer) {
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== 0x46546c67) {
    throw new Error("Alternative asset is not a valid GLB file.");
  }
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  if (version !== 2 || declaredLength !== buffer.length) {
    throw new Error("Unsupported GLB version or mismatched declared file length.");
  }

  let cursor = 12;
  let json = null;
  let binary = null;
  while (cursor + 8 <= buffer.length) {
    const chunkLength = buffer.readUInt32LE(cursor);
    const chunkType = buffer.readUInt32LE(cursor + 4);
    const start = cursor + 8;
    const end = start + chunkLength;
    if (end > buffer.length) throw new Error("GLB chunk exceeds file length.");
    const chunk = buffer.subarray(start, end);
    if (chunkType === 0x4e4f534a) json = JSON.parse(chunk.toString("utf8").replace(/[\u0000\s]+$/g, ""));
    if (chunkType === 0x004e4942) binary = chunk;
    cursor = end;
  }
  if (!json || !binary) throw new Error("GLB must contain JSON and BIN chunks.");
  return { json, binary, version, bytes: buffer.length };
}

function makeAccessorReader(gltf, binary, accessorIndex) {
  const accessor = gltf.accessors?.[accessorIndex];
  if (!accessor) throw new Error("Missing glTF accessor " + accessorIndex + ".");
  if (accessor.sparse) throw new Error("Sparse accessors are not supported in this diagnostic.");
  const viewInfo = gltf.bufferViews?.[accessor.bufferView];
  if (!viewInfo) throw new Error("Missing bufferView for accessor " + accessorIndex + ".");
  if (viewInfo.buffer !== 0 && viewInfo.buffer !== undefined) {
    throw new Error("Only the first embedded GLB buffer is supported.");
  }
  const component = COMPONENTS[accessor.componentType];
  const components = TYPE_COMPONENTS[accessor.type];
  if (!component || !components) throw new Error("Unsupported accessor layout at index " + accessorIndex + ".");

  const base = (viewInfo.byteOffset || 0) + (accessor.byteOffset || 0);
  const stride = viewInfo.byteStride || component.bytes * components;
  const dataView = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const decode = (value) => {
    if (!accessor.normalized || component.float) return value;
    if (component.signed) return Math.max(-1, value / (2 ** (component.bytes * 8 - 1) - 1));
    return value / (2 ** (component.bytes * 8) - 1);
  };

  return {
    count: accessor.count,
    components,
    componentType: accessor.componentType,
    normalized: Boolean(accessor.normalized),
    read(vertex, componentIndex = 0) {
      if (vertex < 0 || vertex >= accessor.count || componentIndex < 0 || componentIndex >= components) {
        throw new Error("Accessor read outside declared bounds.");
      }
      const offset = base + vertex * stride + componentIndex * component.bytes;
      return decode(component.read(dataView, offset));
    },
  };
}

function addVector(total, value, weight) {
  total[0] += value[0] * weight;
  total[1] += value[1] * weight;
  total[2] += value[2] * weight;
}

const source = fs.readFileSync(GLB_PATH);
const parsed = parseGlb(source);
const gltf = parsed.json;
const parents = Array.from({ length: gltf.nodes?.length || 0 }, () => []);
for (const [parentIndex, node] of (gltf.nodes || []).entries()) {
  for (const childIndex of node.children || []) parents[childIndex]?.push(parentIndex);
}

const skins = (gltf.skins || []).map((skin, skinIndex) => ({
  skinIndex,
  name: skin.name || "skin-" + skinIndex,
  skeletonRoot: skin.skeleton === undefined ? null : (gltf.nodes[skin.skeleton]?.name || "node-" + skin.skeleton),
  joints: (skin.joints || []).map((nodeIndex, jointIndex) => ({
    jointIndex,
    nodeIndex,
    name: gltf.nodes[nodeIndex]?.name || "node-" + nodeIndex,
    parent: (parents[nodeIndex] || []).map(parentIndex => gltf.nodes[parentIndex]?.name || "node-" + parentIndex),
  })),
}));
const fingerBones = skins.flatMap(skin => skin.joints.filter(joint => FINGER_BONE_PATTERN.test(joint.name)));
const handBones = skins.flatMap(skin => skin.joints.filter(joint => HAND_BONE_PATTERN.test(joint.name)));
const skinnedNodes = (gltf.nodes || []).map((node, nodeIndex) => ({ node, nodeIndex }))
  .filter(entry => entry.node.mesh !== undefined && entry.node.skin !== undefined);

const jointStats = new Map();
const primitiveReports = [];
let allWeightedVertices = 0;
let verticesWithNearUnitWeight = 0;
let verticesOutsideUnitWeight = 0;
let minimumWeightSum = Infinity;
let maximumWeightSum = 0;
let maximumInfluencesPerVertex = 0;
let badJointIndices = 0;

function getJointStat(skinIndex, jointIndex, jointName) {
  const key = skinIndex + ":" + jointIndex;
  if (!jointStats.has(key)) {
    jointStats.set(key, {
      skinIndex, jointIndex, jointName,
      influenceSlots: 0, weightedVertexKeys: new Set(), totalWeight: 0,
      maxSingleVertexWeight: 0, weightedPositionSum: [0, 0, 0],
      positionWeight: 0,
    });
  }
  return jointStats.get(key);
}

for (const { node, nodeIndex } of skinnedNodes) {
  const skin = gltf.skins[node.skin];
  const mesh = gltf.meshes[node.mesh];
  if (!skin || !mesh) throw new Error("Skinned node " + nodeIndex + " references missing mesh or skin.");
  const jointNames = skin.joints.map(index => gltf.nodes[index]?.name || "node-" + index);

  for (const [primitiveIndex, primitive] of (mesh.primitives || []).entries()) {
    const attributes = primitive.attributes || {};
    if (attributes.POSITION === undefined) continue;
    const positions = makeAccessorReader(gltf, parsed.binary, attributes.POSITION);
    const jointSets = [];
    for (let set = 0; set < 4; set += 1) {
      const jointsAccessor = attributes["JOINTS_" + set];
      const weightsAccessor = attributes["WEIGHTS_" + set];
      if (jointsAccessor === undefined && weightsAccessor === undefined) continue;
      if (jointsAccessor === undefined || weightsAccessor === undefined) {
        throw new Error("Unpaired JOINTS/WEIGHTS attributes on " + (node.name || nodeIndex) + ".");
      }
      const joints = makeAccessorReader(gltf, parsed.binary, jointsAccessor);
      const weights = makeAccessorReader(gltf, parsed.binary, weightsAccessor);
      if (joints.count !== positions.count || weights.count !== positions.count || joints.components !== weights.components) {
        throw new Error("Mismatched skin-weight attribute lengths on " + (node.name || nodeIndex) + ".");
      }
      jointSets.push({ set, joints, weights });
    }
    if (jointSets.length === 0) continue;

    const vertexContributionKeys = new Set();
    for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
      const position = [positions.read(vertexIndex, 0), positions.read(vertexIndex, 1), positions.read(vertexIndex, 2)];
      let vertexWeightSum = 0;
      let vertexInfluences = 0;
      for (const { joints, weights } of jointSets) {
        for (let lane = 0; lane < joints.components; lane += 1) {
          const weight = weights.read(vertexIndex, lane);
          if (!Number.isFinite(weight) || weight <= 0.00001) continue;
          const jointIndex = joints.read(vertexIndex, lane);
          vertexWeightSum += weight;
          vertexInfluences += 1;
          if (!Number.isInteger(jointIndex) || jointIndex < 0 || jointIndex >= jointNames.length) {
            badJointIndices += 1;
            continue;
          }
          const stat = getJointStat(node.skin, jointIndex, jointNames[jointIndex]);
          stat.influenceSlots += 1;
          stat.weightedVertexKeys.add(nodeIndex + ":" + primitiveIndex + ":" + vertexIndex);
          stat.totalWeight += weight;
          stat.maxSingleVertexWeight = Math.max(stat.maxSingleVertexWeight, weight);
          addVector(stat.weightedPositionSum, position, weight);
          stat.positionWeight += weight;
          vertexContributionKeys.add(jointIndex + ":" + vertexIndex);
        }
      }
      if (vertexInfluences > 0) {
        allWeightedVertices += 1;
        minimumWeightSum = Math.min(minimumWeightSum, vertexWeightSum);
        maximumWeightSum = Math.max(maximumWeightSum, vertexWeightSum);
        if (vertexWeightSum >= 0.98 && vertexWeightSum <= 1.02) verticesWithNearUnitWeight += 1;
        else verticesOutsideUnitWeight += 1;
        maximumInfluencesPerVertex = Math.max(maximumInfluencesPerVertex, vertexInfluences);
      }
    }

    const positionBounds = {
      min: [0, 1, 2].map(axis => positions.read(0, axis)),
      max: [0, 1, 2].map(axis => positions.read(0, axis)),
    };
    for (let vertexIndex = 1; vertexIndex < positions.count; vertexIndex += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = positions.read(vertexIndex, axis);
        positionBounds.min[axis] = Math.min(positionBounds.min[axis], value);
        positionBounds.max[axis] = Math.max(positionBounds.max[axis], value);
      }
    }
    primitiveReports.push({
      node: node.name || "node-" + nodeIndex,
      mesh: mesh.name || "mesh-" + node.mesh,
      primitiveIndex,
      vertices: positions.count,
      skinIndex: node.skin,
      jointAttributeSets: jointSets.map(entry => entry.set),
      maxJointSlotsPerVertex: Math.max(...jointSets.map(entry => entry.joints.components)),
      localPositionBounds: positionBounds,
    });
  }
}

const reportJoints = [...jointStats.values()].map(stat => ({
  skinIndex: stat.skinIndex,
  jointIndex: stat.jointIndex,
  name: stat.jointName,
  influenceSlots: stat.influenceSlots,
  weightedVertexCount: stat.weightedVertexKeys.size,
  totalWeight: Number(stat.totalWeight.toFixed(3)),
  maxSingleVertexWeight: Number(stat.maxSingleVertexWeight.toFixed(3)),
  weightedLocalPositionCentre: stat.positionWeight > 0
    ? stat.weightedPositionSum.map(value => Number((value / stat.positionWeight).toFixed(4)))
    : null,
})).sort((a, b) => b.totalWeight - a.totalWeight);

const report = {
  asset: {
    path: path.relative(ROOT, GLB_PATH),
    bytes: parsed.bytes,
    gltfVersion: parsed.json.asset?.version || "unknown",
    generator: parsed.json.asset?.generator || "unknown",
  },
  skeletons: skins.map(skin => ({
    skinIndex: skin.skinIndex,
    name: skin.name,
    skeletonRoot: skin.skeletonRoot,
    jointCount: skin.joints.length,
    joints: skin.joints,
  })),
  rigCoverage: {
    fingerJointCount: fingerBones.length,
    fingerJoints: fingerBones.map(joint => joint.name),
    handJointCount: handBones.length,
    handJoints: handBones.map(joint => joint.name),
    skinnedNodeCount: skinnedNodes.length,
    skinnedNodeNames: skinnedNodes.map(entry => entry.node.name || "node-" + entry.nodeIndex),
    primitiveCount: primitiveReports.length,
    weightedVertices: allWeightedVertices,
    verticesWithNearUnitWeight,
    verticesOutsideUnitWeight,
    minimumVertexWeightSum: Number((Number.isFinite(minimumWeightSum) ? minimumWeightSum : 0).toFixed(4)),
    maximumVertexWeightSum: Number(maximumWeightSum.toFixed(4)),
    maximumInfluencesPerVertex,
    invalidJointIndexWeights: badJointIndices,
  },
  jointInfluenceSummary: reportJoints,
  primitives: primitiveReports,
  safetyNotes: [
    "Diagnostic only: the source GLB is never rewritten.",
    "Joint position centres are expressed in each skinned primitive's local vertex space; they are not world-space anatomical landmarks.",
    fingerBones.length === 0
      ? "No finger-specific joints are present. Any new finger rig would need new joints plus newly assigned vertex weights and visual validation."
      : "Finger-named joints exist; confirm their weights are nonzero on the hand geometry before extending the rig.",
  ],
};

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  reportPath: path.relative(ROOT, REPORT_PATH),
  asset: report.asset,
  rigCoverage: report.rigCoverage,
  joints: report.skeletons.map(skin => skin.joints.map(joint => joint.name)),
  influenceSummary: reportJoints,
}, null, 2));

if (badJointIndices > 0) throw new Error("The alternative GLB contains invalid joint indices.");
if (verticesOutsideUnitWeight > 0) {
  throw new Error("The alternative GLB contains vertices whose skin weights do not sum to approximately 1.");
}
