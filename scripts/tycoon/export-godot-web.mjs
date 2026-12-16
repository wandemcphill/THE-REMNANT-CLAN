#!/usr/bin/env node
/**
 * Exports the Lagos Property Tycoon Godot client to a single-threaded Web build under
 * public/games/lagos-property-tycoon/ (served by Next.js as static files; no COOP/COEP needed).
 *
 * Godot cannot run on the Render web service, so the exported artefacts are committed.
 *
 *   GODOT_BIN=/path/to/godot node scripts/tycoon/export-godot-web.mjs
 *
 * Requires Godot 4.3 plus the matching export templates (web_nothreads_release.zip).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const project = join(root, "clients", "lagos-property-tycoon");
const outDir = join(root, "public", "games", "lagos-property-tycoon");
const PRESET = "Web (TRC Browser Embed)";

function findGodot() {
  const candidates = [
    process.env.GODOT_BIN,
    "C:\\Users\\ayomc\\tools\\godot\\Godot_v4.3-stable_win64_console.exe",
    "godot",
    "godot4",
  ].filter(Boolean);
  for (const c of candidates) {
    const r = spawnSync(c, ["--version"], { encoding: "utf8" });
    if (r.status === 0 && /^4\.3/.test(r.stdout.trim())) return { bin: c, version: r.stdout.trim() };
  }
  console.error("Godot 4.3 not found. Set GODOT_BIN to a Godot 4.3 binary.");
  process.exit(2);
}

function run(bin, args) {
  const r = spawnSync(bin, args, { cwd: project, encoding: "utf8" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  // The headless dummy renderer prints this harmless line for procedural meshes.
  const filtered = out.split("\n").filter((l) => !/mesh_get_surface_count|Parameter "m" is null/.test(l)).join("\n");
  return { status: r.status, out: filtered };
}

const { bin, version } = findGodot();
console.log(`Using Godot ${version}`);

const imp = run(bin, ["--headless", "--path", ".", "--import"]);
if (/SCRIPT ERROR|Parse Error/.test(imp.out)) {
  console.error(imp.out);
  console.error("Script errors: fix them before exporting.");
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const exp = run(bin, ["--headless", "--path", ".", "--export-release", PRESET, join(outDir, "index.html")]);
console.log(exp.out.trim());
if (exp.status !== 0 || !existsSync(join(outDir, "index.wasm")) || !existsSync(join(outDir, "index.pck"))) {
  console.error("Export failed (missing index.wasm / index.pck).");
  process.exit(1);
}

const files = readdirSync(outDir).map((name) => {
  const p = join(outDir, name);
  return { name, bytes: statSync(p).size, sha256: createHash("sha256").update(readFileSync(p)).digest("hex") };
});
const manifest = {
  game: "lagos-property-tycoon",
  godot: version,
  threads: false,
  renderer: "gl_compatibility",
  exportedAt: new Date().toISOString(),
  files,
};
writeFileSync(join(outDir, "export-manifest.json"), JSON.stringify(manifest, null, 2));
const total = files.reduce((n, f) => n + f.bytes, 0);
console.log(`Exported ${files.length} files, ${(total / 1048576).toFixed(1)} MB -> public/games/lagos-property-tycoon/`);
