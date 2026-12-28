import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const base = path.resolve("public/assets/boxing");
const files = [
  "characters/boxer_male_base.glb",
  "characters/boxer_female_base.glb",
  "characters/referee_rig.glb",
  "cosmetics/gloves_pack.glb",
  "cosmetics/entrance_robe.glb",
  "venue/boxing_ring.glb",
  "venue/boxing_arena_shell.glb",
  "venue/crowd_spectators.glb",
  "venue/corner_crew.glb",
  "animations/boxing_core_clips.glb",
  "animations/boxing_showcase_clips.glb",
];

const out = {
  generatedAt: new Date().toISOString(),
  blenderVersion: "5.3.1",
  blenderSources: [
    "blender/boxing/trc_boxing_arena.blend",
    "blender/boxing/trc_boxing_audience.blend",
    "blender/boxing/trc_boxing_fighters_props.blend",
    "blender/boxing/trc_boxing_animations.blend",
  ],
  assets: {},
};

for (const rel of files) {
  const abs = path.join(base, rel);
  const doc = await io.read(abs);
  const tris = doc.getRoot().listMeshes().reduce(
    (s, m) =>
      s +
      m.listPrimitives().reduce((ps, p) => {
        const cnt = p.getIndices()?.getCount() ?? p.getAttribute("POSITION")?.getCount() ?? 0;
        return ps + Math.floor(cnt / 3);
      }, 0),
    0,
  );
  out.assets[rel] = {
    bytes: fs.statSync(abs).size,
    meshes: doc.getRoot().listMeshes().length,
    tris,
    materials: doc.getRoot().listMaterials().length,
    animations: doc.getRoot().listAnimations().length,
  };
}

fs.writeFileSync(path.join(base, "asset-optimization-report.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
