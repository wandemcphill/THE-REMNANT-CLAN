import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const STICKER_OUT = join(ROOT, "public", "stickers", "trc");
const GIFT_OUT = join(ROOT, "public", "gifts", "trc");

function escXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapLines(text, maxLen = 14) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxLen) {
      cur += " " + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function buildStickerSvg({ phrase, accentHex, glyph, categorySlug }) {
  const lines = wrapLines(phrase, 13);
  const lineStartY = lines.length === 1 ? 156 : lines.length === 2 ? 144 : 132;
  const textEls = lines
    .map(
      (line, idx) =>
        `<text x="128" y="${lineStartY + idx * 24}" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-weight="900" font-size="${
          lines.length >= 3 ? 18 : 21
        }" fill="#ffffff">${escXml(line)}</text>`,
    )
    .join("");

  const emblem = categorySlug.includes("roast") || categorySlug.includes("wahala")
    ? `<polygon points="128,22 146,56 184,60 154,84 162,118 128,100 94,118 102,84 72,60 110,56" fill="${accentHex}" opacity="0.28" stroke="${accentHex}" stroke-width="3"/>`
    : `<circle cx="128" cy="70" r="42" fill="${accentHex}" opacity="0.22" stroke="${accentHex}" stroke-width="3"/>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 220" width="256" height="220" fill="none">
  <rect x="14" y="14" width="228" height="192" rx="34" fill="#121216" fill-opacity="0.92" stroke="${accentHex}" stroke-width="4"/>
  <rect x="22" y="22" width="212" height="176" rx="28" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5"/>
  ${emblem}
  <text x="128" y="81" text-anchor="middle" font-family="system-ui,Segoe UI Emoji,sans-serif" font-weight="900" font-size="34" fill="${accentHex}">${escXml(glyph)}</text>
  ${textEls}
  <rect x="78" y="182" width="100" height="16" rx="8" fill="${accentHex}" fill-opacity="0.2"/>
  <text x="128" y="193" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="9" letter-spacing="1.8" fill="${accentHex}">TRC SLANG</text>
</svg>
`;
}

function buildGiftSvg({ title, accentHex, glyph, priceTrc }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200" fill="none">
  <rect x="12" y="12" width="176" height="176" rx="36" fill="#141418" fill-opacity="0.95" stroke="${accentHex}" stroke-width="4"/>
  <circle cx="100" cy="82" r="46" fill="${accentHex}" fill-opacity="0.18" stroke="${accentHex}" stroke-width="2.5"/>
  <text x="100" y="96" text-anchor="middle" font-family="system-ui,Segoe UI Emoji,sans-serif" font-size="44" fill="${accentHex}">${escXml(glyph)}</text>
  <text x="100" y="148" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="14" fill="#ffffff">${escXml(title)}</text>
  <text x="100" y="168" text-anchor="middle" font-family="ui-monospace,monospace" font-weight="700" font-size="12" fill="${accentHex}">${escXml(String(priceTrc))} TRC</text>
</svg>
`;
}

// Parse catalog-seed RAW arrays directly so asset generation stays 100% synced without needing TS loader
const seedSrc = readFileSync(join(ROOT, "src", "lib", "stickers", "catalog-seed.ts"), "utf8");

mkdirSync(STICKER_OUT, { recursive: true });
mkdirSync(GIFT_OUT, { recursive: true });

let stickerCount = 0;
for (const rawLine of seedSrc.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line.startsWith('["')) continue;
  const tuple = JSON.parse(line.replace(/,\s*$/, ""));
  const [slug, phrase, , categorySlug, , , , , , , accentHex, glyph] = tuple;
  writeFileSync(
    join(STICKER_OUT, `${slug}.svg`),
    buildStickerSvg({ phrase, categorySlug, accentHex, glyph }),
    "utf8",
  );
  stickerCount += 1;
}

let m;
const giftRe = /\{\s*slug:\s*"([^"]+)",\s*title:\s*"([^"]+)",\s*description:[^,]+,\s*priceTrc:\s*(\d+),[^,]+,[^,]+,\s*accentHex:\s*"(#[0-9a-fA-F]{6})",\s*glyph:\s*"([^"]+)"/g;
let giftCount = 0;
while ((m = giftRe.exec(seedSrc)) !== null) {
  const [, slug, title, priceTrc, accentHex, glyph] = m;
  writeFileSync(
    join(GIFT_OUT, `${slug}.svg`),
    buildGiftSvg({ title, priceTrc: Number(priceTrc), accentHex, glyph }),
    "utf8",
  );
  giftCount += 1;
}

console.log(`Generated ${stickerCount} sticker SVGs and ${giftCount} gift SVGs.`);
if (stickerCount < 55 || giftCount !== 12) {
  throw new Error(`Expected >=55 stickers and 12 gifts, generated ${stickerCount} stickers & ${giftCount} gifts`);
}
