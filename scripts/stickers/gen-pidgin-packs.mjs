#!/usr/bin/env node
/**
 * One-off importer for the "Gift Engine & Sticker System" zip sticker catalogue.
 *
 *   node scripts/stickers/gen-pidgin-packs.mjs <extracted-zip-dir>
 *
 * - Reads <zip>/src/stickers/catalog/generatedStickerData.ts and <zip>/src/stickers/packs/stickerPacks.ts
 * - Copies each image to public/stickers/pidgin/<pack>/ (png, webp, gif only; anything else is skipped)
 * - De-duplicates by normalised phrase against the existing catalogue and the studio packs
 * - Writes src/lib/stickers/pidgin-stickers.json (the committed source of truth)
 * - Writes supabase/migrations/20261333_trc_pidgin_sticker_packs.sql
 *
 * Rights: these assets came from an external bundle described as "locally bundled online" memes and
 * GIFs. Their licences are unknown, so every sticker and pack is seeded as in_review and hidden until
 * an admin confirms the rights in /admin/stickers.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const zipDir = process.argv[2];
if (!zipDir) {
  console.error("usage: node scripts/stickers/gen-pidgin-packs.mjs <extracted-zip-dir>");
  process.exit(1);
}

function readArray(file, marker) {
  const text = fs.readFileSync(file, "utf8");
  const start = text.indexOf("[", text.indexOf(marker) + marker.length);
  const end = text.lastIndexOf("]");
  return JSON.parse(text.slice(start, end + 1));
}

const items = readArray(
  path.join(zipDir, "src/stickers/catalog/generatedStickerData.ts"),
  "GENERATED_STICKER_ITEMS: readonly StickerItem[] =",
);

// Packs are plain object literals; evaluate the array safely by converting to JSON-ish.
const packsSrc = fs.readFileSync(path.join(zipDir, "src/stickers/packs/stickerPacks.ts"), "utf8");
const packBlocks = [...packsSrc.matchAll(/\{\s*id: '([^']+)',\s*name: '([^']+)',\s*shortName: '([^']+)',\s*description:\s*'([^']+)',\s*accentHex: '([^']+)',\s*order: (\d+)/g)];
const packs = packBlocks.map((m) => ({
  id: m[1], name: m[2], shortName: m[3], description: m[4], accentHex: m[5], order: Number(m[6]),
}));
if (packs.length === 0) throw new Error("no packs parsed");

const PACK_META = {
  "naija-pidgin": { category: "pidgin-palace", language: "Nigerian Pidgin", mod: "all_ages" },
  "yoruba-vibes": { category: "yoruba-street-talk", language: "Yoruba", mod: "all_ages" },
  "igbo-banter": { category: "igbo-expressions", language: "Igbo", mod: "all_ages" },
  "hausa-arewa": { category: "hausa-expressions", language: "Hausa", mod: "all_ages" },
  "sapa-urgent2k": { category: "hustle-and-lifestyle", language: "Nigerian Pidgin / English", mod: "all_ages" },
  "nollywood-reactions": { category: "wahala-collection", language: "Nigerian English / Pidgin", mod: "all_ages" },
  "pidgin-memes": { category: "pidgin-palace", language: "Nigerian Pidgin", mod: "mild_banter" },
  "clan-reactions": { category: "respect-and-hype", language: "Nigerian English / Pidgin", mod: "all_ages" },
  "football-gaming": { category: "football-banter", language: "Nigerian Football Banter", mod: "all_ages" },
  "celebration-owambe": { category: "celebration-and-appreciation", language: "Nigerian English / Pidgin", mod: "all_ages" },
};

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Existing phrases (catalogue seed rows + studio packs) used for de-duplication.
const existing = new Set();
const seedSrc = fs.readFileSync(path.join(root, "src/lib/stickers/catalog-seed.ts"), "utf8");
for (const m of seedSrc.matchAll(/^\s*\["[^"]+",\s*"([^"]+)"/gm)) existing.add(norm(m[1]));
const studio = JSON.parse(fs.readFileSync(path.join(root, "src/lib/stickers/studio-stickers.json"), "utf8"));
for (const s of studio.stickers) existing.add(norm(s.phrase));

const ALLOWED_EXT = new Set([".png", ".webp", ".gif"]);
const outRoot = path.join(root, "public/stickers/pidgin");
const seenPhrases = new Set();
const stickers = [];
const skipped = { duplicate: [], badAsset: [], missing: [] };

for (const item of items) {
  const meta = PACK_META[item.packId];
  const rel = item.assetPath.replace(/^\/src\/assets\/stickers\//, "");
  const ext = path.extname(rel).toLowerCase();
  if (!meta || !ALLOWED_EXT.has(ext)) { skipped.badAsset.push(item.id); continue; }
  const src = path.join(zipDir, "src/assets/stickers", rel);
  if (!fs.existsSync(src)) { skipped.missing.push(item.id); continue; }
  const key = norm(item.name);
  if (existing.has(key) || seenPhrases.has(key)) { skipped.duplicate.push(`${item.id} (${item.name})`); continue; }
  seenPhrases.add(key);

  const destDir = path.join(outRoot, item.packId);
  fs.mkdirSync(destDir, { recursive: true });
  const fileName = path.basename(rel).toLowerCase();
  fs.copyFileSync(src, path.join(destDir, fileName));

  stickers.push({
    slug: `pidgin-${item.id}`,
    packSlug: `pidgin-${item.packId}`,
    categorySlug: meta.category,
    phrase: item.name,
    meaning: item.description,
    exampleUsage: item.description,
    language: meta.language,
    searchTags: [...new Set([...(item.tags ?? []), item.category].filter(Boolean))],
    moderationClass: meta.mod,
    animated: ext === ".gif" || Boolean(item.animated),
    assetUrl: `/stickers/pidgin/${item.packId}/${fileName}`,
  });
}

const usedPacks = new Set(stickers.map((s) => s.packSlug));
const packRows = packs
  .filter((p) => usedPacks.has(`pidgin-${p.id}`))
  .map((p) => {
    const first = stickers.find((s) => s.packSlug === `pidgin-${p.id}`);
    return {
      slug: `pidgin-${p.id}`,
      title: p.name,
      description: p.description,
      categorySlug: PACK_META[p.id].category,
      coverAssetUrl: first.assetUrl,
      accentHex: p.accentHex,
      order: p.order,
    };
  });

const data = { source: "gift-engine-and-sticker-system zip", packs: packRows, stickers };
fs.writeFileSync(path.join(root, "src/lib/stickers/pidgin-stickers.json"), JSON.stringify(data, null, 2) + "\n");

const q = (s) => String(s).replace(/'/g, "''");
const packsJson = JSON.stringify(
  packRows.map((p) => ({ slug: p.slug, title: p.title, desc: p.description, cat: p.categorySlug, cover: p.coverAssetUrl })),
);
const stickersJson = JSON.stringify(
  stickers.map((s) => ({
    slug: s.slug, phrase: s.phrase, pack: s.packSlug, cat: s.categorySlug, lang: s.language,
    mean: s.meaning, ex: s.exampleUsage, tags: s.searchTags, mod: s.moderationClass, asset: s.assetUrl, anim: s.animated,
  })),
);

const sql = `-- Pidgin / Nollywood / Naija meme sticker packs (imported from the Gift Engine & Sticker System bundle).
--
-- ${stickers.length} stickers in ${packRows.length} packs, de-duplicated by phrase against the existing catalogue.
-- GENERATED by scripts/stickers/gen-pidgin-packs.mjs from src/lib/stickers/pidgin-stickers.json.
--
-- RIGHTS + REVIEW: the source bundle describes these as memes and GIFs "bundled from online sources", so their
-- licences are unknown. Every pack is inserted as in_review and every sticker as in_review with
-- pending_native_review, so none of them is visible or sendable until an admin confirms the rights and the
-- wording in /admin/stickers (the same rule 20261303 applies to Hausa / Igbo entries).
-- Packs are free (price 0) and not giftable until approved.
-- Idempotent. Does not touch wallet, coin, gift accounting or purchase RPCs.

do $$
declare
  v_packs jsonb := '${q(packsJson)}'::jsonb;
  v_stickers jsonb := '${q(stickersJson)}'::jsonb;
  v_pk record;
  v_st record;
  v_cat_id uuid;
  v_pack_id uuid;
begin
  for v_pk in
    select * from jsonb_to_recordset(v_packs) as p(slug text, title text, "desc" text, cat text, cover text)
  loop
    select id into v_cat_id from public.trc_sticker_categories where slug = v_pk.cat;
    if v_cat_id is null then
      raise exception 'missing sticker category %', v_pk.cat;
    end if;
    insert into public.trc_sticker_packs (
      slug, title, description, category_id, cover_asset_url, price_trc, is_free, is_giftable, is_limited_edition, status
    ) values (
      v_pk.slug, v_pk.title, v_pk."desc", v_cat_id, v_pk.cover, 0, true, false, false, 'in_review'
    )
    on conflict (slug) do nothing;
  end loop;

  for v_st in
    select * from jsonb_to_recordset(v_stickers)
      as s(slug text, phrase text, pack text, cat text, lang text, mean text, ex text, tags text[], mod text, asset text, anim boolean)
  loop
    select id into v_cat_id from public.trc_sticker_categories where slug = v_st.cat;
    select id into v_pack_id from public.trc_sticker_packs where slug = v_st.pack;
    if v_cat_id is null or v_pack_id is null then
      raise exception 'missing category or pack for sticker %', v_st.slug;
    end if;
    insert into public.trc_stickers (
      slug, phrase, asset_url, meaning, example_usage, language, search_tags,
      category_id, pack_id, moderation_class, cultural_verification_status,
      source_notes, licence_info, approval_status
    ) values (
      v_st.slug, v_st.phrase, v_st.asset, v_st.mean, v_st.ex, v_st.lang, coalesce(v_st.tags, '{}'),
      v_cat_id, v_pack_id, v_st.mod, 'pending_native_review',
      case when v_st.anim then 'Animated GIF/WebP meme sticker from the Gift Engine bundle. Wording unreviewed.' else 'Static meme sticker from the Gift Engine bundle. Wording unreviewed.' end,
      'UNVERIFIED third-party meme/GIF art from the Gift Engine bundle. Confirm usage rights before approving.',
      'in_review'
    )
    on conflict (slug) do nothing;
  end loop;
end $$;
`;
fs.writeFileSync(path.join(root, "supabase/migrations/20261333_trc_pidgin_sticker_packs.sql"), sql);

console.log(JSON.stringify({
  zipItems: items.length,
  imported: stickers.length,
  packs: packRows.length,
  skippedDuplicate: skipped.duplicate.length,
  skippedBadAsset: skipped.badAsset.length,
  skippedMissing: skipped.missing.length,
  duplicates: skipped.duplicate,
}, null, 2));

