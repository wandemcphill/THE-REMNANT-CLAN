#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import { NodeIO } from "@gltf-transform/core";

const args = process.argv.slice(2);
const [boxingZip, celebrationsZip, rigZip] = args;
for (const file of [boxingZip, celebrationsZip, rigZip]) {
  if (!file || !fs.existsSync(file)) throw new Error(`Missing source archive: ${file ?? "(argument not supplied)"}`);
}
const io = new NodeIO();
async function describeGlb(name, bytes) {
  try {
    const doc = await io.readBinary(new Uint8Array(bytes));
    const root = doc.getRoot();
    const skins = root.listSkins().map((skin) => ({
      name: skin.getName(),
      joints: skin.listJoints().map((joint) => joint.getName()).filter(Boolean),
    }));
    return {
      name,
      bytes: bytes.length,
      meshes: root.listMeshes().map((mesh) => mesh.getName()),
      skinCount: skins.length,
      skins,
      animationCount: root.listAnimations().length,
      animations: root.listAnimations().map((animation) => animation.getName()),
      nodeNames: root.listNodes().map((node) => node.getName()).filter(Boolean),
    };
  } catch (error) {
    return { name, bytes: bytes.length, parseError: error instanceof Error ? error.message : String(error) };
  }
}
async function inspectZip(file, label) {
  const entries = unzipSync(new Uint8Array(fs.readFileSync(file)));
  const names = Object.keys(entries).filter((name) => entries[name]?.length > 0);
  const fbxs = names.filter((name) => /\.fbx$/i.test(name));
  const glbs = names.filter((name) => /\.glb$/i.test(name));
  const gltf = names.filter((name) => /\.gltf$/i.test(name));
  return {
    label,
    archive: path.basename(file),
    fileCount: names.length,
    fbxCount: fbxs.length,
    fbxFiles: fbxs.map((name) => path.basename(name)),
    glbCount: glbs.length,
    gltfCount: gltf.length,
    models: await Promise.all(glbs.map((name) => describeGlb(name, entries[name]))),
    gltfFiles: gltf,
    otherTopLevel: names.filter((name) => !/\.(fbx|glb|gltf)$/i.test(name)).slice(0, 40),
  };
}
const report = {
  generatedAt: new Date().toISOString(),
  archives: await Promise.all([
    inspectZip(boxingZip, "boxing-skills"),
    inspectZip(celebrationsZip, "celebrations"),
    inspectZip(rigZip, "fighter-rig-package"),
  ]),
};
const output = path.join(process.cwd(), "boxing-source-report.json");
fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
for (const archive of report.archives) {
  console.log(`[boxing-source] ${archive.archive}: ${archive.fileCount} files, ${archive.fbxCount} FBX, ${archive.glbCount} GLB, ${archive.gltfCount} glTF`);\n  console.log(`[boxing-source] FBX files: ${archive.fbxFiles.join(" | ") || "none"}`);\n  console.log(`[boxing-source] other files: ${archive.otherTopLevel.join(" | ") || "none"}`);
  for (const model of archive.models) {
    console.log(`[boxing-source] GLB ${model.name}: bytes=${model.bytes}, meshes=${model.meshes?.join(",")}, skins=${model.skinCount}, joints=${model.skins?.map((s) => s.joints.length).join(",") ?? "?"}, animations=${model.animationCount}`);
    console.log(`[boxing-source] joints: ${model.skins?.map((s) => s.joints.join(", ")).join(" | ") ?? model.parseError}`);
  }
}
console.log(`[boxing-source] wrote ${output}`);

// Report each companion FBX and support file to the workflow log for rig selection.

// Inspection source remains authoritative for the imported fighter asset.
