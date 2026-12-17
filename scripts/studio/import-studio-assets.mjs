#!/usr/bin/env node
/**
 * One-off, repeatable importer for the TRC studio zip assets.
 *
 * Usage:
 *   node scripts/studio/import-studio-assets.mjs <extractedZipsRoot>
 *
 * <extractedZipsRoot> must contain the extracted zips as sub-folders:
 *   live/      remnant-clan-live      (gift animations)
 *   stickers/  remnant-clan-studio    (Godot sticker studio exports)
 *   show/      trc-arena-quiz-show    (Eko Prime Arena)
 *   wheel/     clan-broadcast-wheel
 *
 * Large PNG/JPG art is re-encoded to WebP with sharp; audio is copied as-is.
 * See docs/design/studio-asset-manifest.md.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = path.resolve(process.argv[2] ?? "");
if (!process.argv[2]) {
  console.error("Usage: node scripts/studio/import-studio-assets.mjs <extractedZipsRoot>");
  process.exit(1);
}

const pub = (...p) => path.join(root, "public", ...p);
let written = 0;
let bytes = 0;

async function ensureDir(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
}

async function copy(from, to) {
  await ensureDir(to);
  await fs.copyFile(from, to);
  const st = await fs.stat(to);
  written += 1;
  bytes += st.size;
}

async function toWebp(from, to, { width, quality = 82, animated = false } = {}) {
  await ensureDir(to);
  let img = sharp(from, { animated });
  if (width) img = img.resize({ width, withoutEnlargement: true });
  await img.webp({ quality, effort: 5 }).toFile(to);
  const st = await fs.stat(to);
  written += 1;
  bytes += st.size;
}

async function list(dir, ext) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await list(p, ext)));
    else if (!ext || ext.includes(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

// 1. Gift stage ------------------------------------------------------------
{
  const gifts = path.join(src, "live", "assets", "gifts");
  for (const f of await list(gifts, [".png"])) {
    const rel = path.relative(gifts, f).replace(/\\/g, "/").replace(/\.png$/, ".webp");
    const isEnv = rel.endsWith("-env.webp");
    await toWebp(f, pub("gift-stage", "gifts", rel), {
      width: isEnv ? 1024 : 512,
      quality: isEnv ? 74 : 86,
    });
  }
  const audio = path.join(src, "live", "assets", "audio");
  for (const f of await list(audio, [".mp3"])) {
    // broadcast_ambience.mp3 is intentionally not imported (looping bed would clash with game studios).
    if (path.basename(f) === "broadcast_ambience.mp3") continue;
    await copy(f, pub("gift-stage", "audio", path.basename(f)));
  }
}

// 2. Studio stickers -------------------------------------------------------
{
  const wa = path.join(src, "stickers", "assets", "exports", "whatsapp");
  for (const f of await list(path.join(wa, "static_webp"), [".webp"])) {
    await copy(f, pub("stickers", "studio", "static", path.basename(f)));
  }
  for (const f of await list(path.join(wa, "animated_webp"), [".webp"])) {
    await copy(f, pub("stickers", "studio", "animated", path.basename(f)));
  }
  const packs = path.join(src, "stickers", "assets", "exports", "packs");
  for (const f of await list(packs, [".png"])) {
    await toWebp(f, pub("stickers", "studio", "packs", path.basename(f).replace(/\.png$/, ".webp")), {
      width: 384,
      quality: 84,
    });
  }
  await copy(
    path.join(src, "stickers", "assets", "manifests", "collection_manifest.json"),
    path.join(root, "src", "lib", "stickers", "studio-collection-manifest.source.json"),
  );
}

// 3. Quiz show -------------------------------------------------------------
{
  const show = path.join(src, "show", "assets");
  await toWebp(path.join(show, "studio_backdrop.jpg"), pub("quiz-show", "studio_backdrop.webp"), {
    width: 1376,
    quality: 78,
  });
  for (const f of await list(path.join(show, "avatars"), [".jpg"])) {
    await toWebp(f, pub("quiz-show", "avatars", path.basename(f).replace(/\.jpg$/, ".webp")), {
      width: 256,
      quality: 82,
    });
  }
  await copy(path.join(show, "audio", "studio_theme.mp3"), pub("quiz-show", "studio_theme.mp3"));
}

// 4. Broadcast wheel -------------------------------------------------------
{
  const wheel = path.join(src, "wheel", "assets");
  await toWebp(path.join(wheel, "backgrounds", "studio_stage.png"), pub("broadcast-wheel", "studio_stage.webp"), {
    width: 1920,
    quality: 76,
  });
  await toWebp(path.join(wheel, "sprites", "trc_crest.png"), pub("broadcast-wheel", "trc_crest.webp"), {
    width: 512,
    quality: 88,
  });
  await copy(path.join(wheel, "audio", "studio_theme.mp3"), pub("broadcast-wheel", "studio_theme.mp3"));
}

console.log(`Wrote ${written} files, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
