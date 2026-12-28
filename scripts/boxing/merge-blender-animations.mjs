/**
 * Merges Blender-authored pro boxing animation clips (`blender/boxing/bx_pro_animations.glb`)
 * into `public/assets/boxing/animations/boxing_core_clips.glb` and `boxing_showcase_clips.glb`
 * while preserving 100% of existing clips, skeleton bone names, and compact binary size.
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune } from "@gltf-transform/functions";

const ROOT = process.cwd();
const SRC_BLENDER_GLB = path.join(ROOT, "blender", "boxing", "bx_pro_animations.glb");
const CORE_GLB = path.join(ROOT, "public", "assets", "boxing", "animations", "boxing_core_clips.glb");
const SHOWCASE_GLB = path.join(ROOT, "public", "assets", "boxing", "animations", "boxing_showcase_clips.glb");

const SHOWCASE_CLIPS = new Set(["bx_victory_arms_raise", "bx_defeat_slump"]);

function copyAnimationIntoDoc(srcAnim, targetDoc, targetNodeMap) {
  const name = srcAnim.getName();
  // Remove any previous clip with the same name so re-runs are idempotent
  for (const existing of [...targetDoc.getRoot().listAnimations()]) {
    if (existing.getName() === name) existing.dispose();
  }

  const targetBuf = targetDoc.getRoot().listBuffers()[0] ?? targetDoc.createBuffer();
  const newAnim = targetDoc.createAnimation(name);
  let channelsCopied = 0;

  for (const ch of srcAnim.listChannels()) {
    const srcNode = ch.getTargetNode();
    const sampler = ch.getSampler();
    if (!srcNode || !sampler) continue;
    const nodeName = srcNode.getName();
    const targetNode = targetNodeMap.get(nodeName);
    if (!targetNode) continue;

    const pth = ch.getTargetPath();
    if (pth !== "rotation" && !(pth === "translation" && nodeName === "Hips")) continue;

    const inArr = sampler.getInput()?.getArray();
    const outArr = sampler.getOutput()?.getArray();
    if (!inArr || !outArr) continue;

    const inAcc = targetDoc
      .createAccessor()
      .setType("SCALAR")
      .setArray(new Float32Array(inArr))
      .setBuffer(targetBuf);
    const outAcc = targetDoc
      .createAccessor()
      .setType(pth === "rotation" ? "VEC4" : "VEC3")
      .setArray(new Float32Array(outArr))
      .setBuffer(targetBuf);

    const newSampler = targetDoc
      .createAnimationSampler()
      .setInput(inAcc)
      .setOutput(outAcc)
      .setInterpolation("LINEAR");
    const newCh = targetDoc
      .createAnimationChannel()
      .setTargetNode(targetNode)
      .setTargetPath(pth)
      .setSampler(newSampler);

    newAnim.addSampler(newSampler);
    newAnim.addChannel(newCh);
    channelsCopied += 1;
  }

  return channelsCopied;
}

async function main() {
  if (!fs.existsSync(SRC_BLENDER_GLB)) {
    throw new Error(`Missing Blender animations export: ${SRC_BLENDER_GLB}`);
  }
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const srcDoc = await io.read(SRC_BLENDER_GLB);
  const coreDoc = await io.read(CORE_GLB);
  const showcaseDoc = await io.read(SHOWCASE_GLB);

  const coreNodes = new Map(coreDoc.getRoot().listNodes().map((n) => [n.getName(), n]));
  const showcaseNodes = new Map(showcaseDoc.getRoot().listNodes().map((n) => [n.getName(), n]));

  let coreAdded = 0;
  let showcaseAdded = 0;

  for (const anim of srcDoc.getRoot().listAnimations()) {
    const name = anim.getName();
    if (SHOWCASE_CLIPS.has(name)) {
      const ch = copyAnimationIntoDoc(anim, showcaseDoc, showcaseNodes);
      if (ch > 0) showcaseAdded += 1;
    } else {
      const ch = copyAnimationIntoDoc(anim, coreDoc, coreNodes);
      if (ch > 0) coreAdded += 1;
    }
  }

  await coreDoc.transform(prune(), dedup());
  await showcaseDoc.transform(prune(), dedup());
  await io.write(CORE_GLB, coreDoc);
  await io.write(SHOWCASE_GLB, showcaseDoc);

  console.log(
    JSON.stringify(
      {
        coreAdded,
        coreTotalClips: coreDoc.getRoot().listAnimations().length,
        coreBytes: fs.statSync(CORE_GLB).size,
        showcaseAdded,
        showcaseTotalClips: showcaseDoc.getRoot().listAnimations().length,
        showcaseBytes: fs.statSync(SHOWCASE_GLB).size,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
