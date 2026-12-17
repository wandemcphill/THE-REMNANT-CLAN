#!/usr/bin/env node
/**
 * Builds src/lib/stickers/studio-stickers.json from:
 *   - src/lib/stickers/studio-collection-manifest.source.json (Godot sticker studio manifest)
 *   - existing TRC sticker metadata (for phrases that already exist in the catalogue)
 * Run once after importing assets; the JSON is then the source of truth for the TS seed
 * and for scripts/studio/gen-studio-sticker-migration.mjs.
 *
 *   node --experimental-strip-types scripts/studio/gen-studio-sticker-data.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "src/lib/stickers/studio-collection-manifest.source.json"), "utf8"),
);
const seed = await import(pathToFileURL(path.join(root, "src/lib/stickers/catalog-seed.ts")).href);
const existing = new Map(seed.STICKER_ITEMS_SEED.map((s) => [s.slug, s]));

const PACKS = {
  "trc-hype-praise": {
    slug: "trc-studio-hype-praise",
    title: "TRC Hype & Praise (3D Animated)",
    categorySlug: "respect-and-hype",
    description: "3D cinematic crowns, aura, soft life and championship praise. Animated in full broadcast mode.",
  },
  "trc-banter-shock": {
    slug: "trc-studio-banter-shock",
    title: "TRC Banter & Shock (3D Animated)",
    categorySlug: "wahala-collection",
    description: "3D expressive Nigerian reactions for banter, shock and dramatic moments.",
  },
  "trc-football-gaming": {
    slug: "trc-studio-football-gaming",
    title: "TRC Football & Gaming (3D Animated)",
    categorySlug: "football-banter",
    description: "3D matchday and Arena stickers: top bins, clean sheets, clutch legends and hot-seat kings.",
  },
};
const PACK_PRICE_TRC = 350; // placeholder, owner-adjustable before applying the migration

const NEW_STICKERS = {
  "odogwu-aura": {
    phrase: "Odogwu / Aura",
    language: "Igbo / Nigerian Slang (pending native review)",
    meaning:
      "'Odogwu' is a respected, formidable champion; 'aura' is the commanding presence that comes with it (pending native verification).",
    exampleUsage: "Back-to-back wins in the Arena: pure odogwu aura.",
    variantSpellings: ["Odogwu", "Aura"],
    searchTags: ["igbo", "respect", "champion", "pending-review"],
    culturalVerificationStatus: "pending_native_review",
    categorySlug: "respect-and-hype",
  },
  "carry-go-o-por": {
    phrase: "Carry Go / O Por",
    language: "Nigerian Pidgin / Yoruba (pending native review)",
    meaning:
      "'Carry go' means keep going or take it all; 'o por' means it is plentiful (pending native verification).",
    exampleUsage: "Streak intact, carry go, o por!",
    variantSpellings: ["Carry go", "O por"],
    searchTags: ["pidgin", "yoruba", "hype", "pending-review"],
    culturalVerificationStatus: "pending_native_review",
    categorySlug: "respect-and-hype",
  },
  "clutch-legend": {
    phrase: "Clutch Legend",
    language: "English / Nigerian Football Banter",
    meaning: "Someone who delivers when the pressure is highest.",
    exampleUsage: "Last-second answer to win it: clutch legend!",
    variantSpellings: ["Clutch"],
    searchTags: ["clutch", "football", "gaming", "hype"],
    culturalVerificationStatus: "editorial_verified",
    categorySlug: "football-banter",
  },
  "hot-seat-king": {
    phrase: "Hot Seat King",
    language: "English / TRC Arena",
    meaning: "A player who holds their nerve in the Chase hot seat.",
    exampleUsage: "Three correct in the hot seat: hot seat king!",
    variantSpellings: ["Hot seat"],
    searchTags: ["chase", "hot seat", "king", "gaming"],
    culturalVerificationStatus: "editorial_verified",
    categorySlug: "football-banter",
  },
  "grand-champion": {
    phrase: "Grand Champion",
    language: "English / Nigerian Football Banter",
    meaning: "The winner of the whole tournament.",
    exampleUsage: "Final whistle: grand champion!",
    variantSpellings: [],
    searchTags: ["champion", "winner", "tournament", "trophy"],
    culturalVerificationStatus: "editorial_verified",
    categorySlug: "football-banter",
  },
  "unbeaten-streak": {
    phrase: "Unbeaten Streak",
    language: "English / Nigerian Football Banter",
    meaning: "A run of matches without a loss.",
    exampleUsage: "Ten wins and counting: unbeaten streak!",
    variantSpellings: [],
    searchTags: ["streak", "unbeaten", "football", "gaming"],
    culturalVerificationStatus: "editorial_verified",
    categorySlug: "football-banter",
  },
};

const out = { packs: [], stickers: [] };
for (const col of manifest.collections) {
  const p = PACKS[col.collection_id];
  out.packs.push({
    slug: p.slug,
    title: p.title,
    description: p.description,
    categorySlug: p.categorySlug,
    priceTrc: PACK_PRICE_TRC,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: `/stickers/studio/packs/${col.collection_id}_thumb.webp`,
    collectionId: col.collection_id,
    catalogueProductId: col.trc_catalogue_product_id,
    entitlementScope: col.entitlement_scope,
    accentHex: col.accent_color,
  });
}
for (const st of manifest.stickers) {
  const col = manifest.collections.find((c) => c.collection_id === st.collection_id);
  const pack = PACKS[col.collection_id];
  const base = st.slug;
  const meta = existing.get(base) ?? NEW_STICKERS[base];
  if (!meta) throw new Error(`No metadata for ${base}`);
  out.stickers.push({
    slug: `studio-${base}`,
    baseSlug: base,
    packSlug: pack.slug,
    categorySlug: meta.categorySlug,
    phrase: meta.phrase,
    meaning: meta.meaning,
    exampleUsage: meta.exampleUsage,
    language: meta.language,
    regionalOrigin: meta.regionalOrigin ?? null,
    variantSpellings: meta.variantSpellings ?? [],
    searchTags: [...new Set([...(meta.searchTags ?? []), "3d", "animated"])],
    moderationClass: meta.moderationClass ?? "all_ages",
    culturalVerificationStatus: meta.culturalVerificationStatus,
    assetUrl: `/stickers/studio/static/${base}.webp`,
    animatedAssetUrl: `/stickers/studio/animated/${base}.webp`,
    sourceNotes: `3D studio edition. ${st.description}`,
    accentHex: col.accent_color,
  });
}

const dest = path.join(root, "src/lib/stickers/studio-stickers.json");
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
console.log(`packs=${out.packs.length} stickers=${out.stickers.length} -> ${path.relative(root, dest)}`);
