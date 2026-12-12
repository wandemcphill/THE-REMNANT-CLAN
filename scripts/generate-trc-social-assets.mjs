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

/**
 * Original handcrafted SVG vector illustrations (zero OS-dependent Unicode emoji glyphs).
 * Every emblem is drawn inside a normalized 80x80 coordinate box centered at (0,0).
 */
function renderVectorMotif(motif, accent) {
  const dark = "#0c0c10";
  const light = "#fef3c7";
  switch (motif) {
    case "crown":
      return `
        <path d="M-28 14 L-32 -12 L-14 0 L0 -22 L14 0 L32 -12 L28 14 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="-26" y="16" width="52" height="8" rx="4" fill="${accent}" stroke="${light}" stroke-width="2"/>
        <circle cx="0" cy="-24" r="4" fill="${light}"/>
        <circle cx="-32" cy="-14" r="3.5" fill="${light}"/>
        <circle cx="32" cy="-14" r="3.5" fill="${light}"/>
        <circle cx="0" cy="4" r="4" fill="${dark}"/>
        <circle cx="-14" cy="6" r="2.8" fill="${dark}"/>
        <circle cx="14" cy="6" r="2.8" fill="${dark}"/>`;
    case "trophy":
      return `
        <path d="M-20 -22 H20 V-2 C20 10 11 18 0 18 C-11 18 -20 10 -20 -2 Z" fill="${accent}" stroke="${light}" stroke-width="2.5"/>
        <path d="M-20 -16 C-33 -16 -33 2 -18 4" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
        <path d="M20 -16 C33 -16 33 2 18 4" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>
        <rect x="-5" y="18" width="10" height="10" fill="${accent}"/>
        <rect x="-18" y="26" width="36" height="7" rx="3.5" fill="${light}"/>
        <polygon points="0,-13 3,-5 11,-5 5,0 7,8 0,3 -7,8 -5,0 -11,-5 -3,-5" fill="${dark}" opacity="0.85"/>`;
    case "fire":
      return `
        <path d="M0 -30 C16 -14 26 -2 22 14 C19 24 10 30 0 30 C-12 30 -23 21 -23 9 C-23 -4 -14 -12 -10 -18 C-8 -10 -4 -8 -2 -12 C-5 -20 -3 -26 0 -30 Z" fill="${accent}" stroke="${light}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M0 -4 C8 4 11 12 8 20 C6 25 3 27 0 27 C-5 27 -10 22 -10 15 C-10 8 -4 2 0 -4 Z" fill="${light}"/>
        <circle cx="-22" cy="-16" r="3" fill="${accent}"/>
        <circle cx="24" cy="-12" r="2.5" fill="${light}"/>`;
    case "star":
      return `
        <polygon points="0,-30 9,-10 31,-7 15,8 19,29 0,19 -19,29 -15,8 -31,-7 -9,-10" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <polygon points="0,-16 4,-5 15,-4 7,4 9,15 0,9 -9,15 -7,4 -15,-4 -4,-5" fill="${light}" opacity="0.85"/>`;
    case "football":
      return `
        <circle cx="0" cy="0" r="27" fill="#f8fafc" stroke="${accent}" stroke-width="3.5"/>
        <polygon points="0,-11 10,-3 6,9 -6,9 -10,-3" fill="${dark}"/>
        <path d="M0,-11 L0,-26 M10,-3 L24,-9 M6,9 L17,20 M-6,9 L-17,20 M-10,-3 L-24,-9" stroke="${dark}" stroke-width="2.4"/>
        <polygon points="0,-27 -7,-22 7,-22" fill="${dark}"/>
        <polygon points="26,-9 20,-1 24,8" fill="${dark}"/>
        <polygon points="-26,-9 -20,-1 -24,8" fill="${dark}"/>`;
    case "suya":
      return `
        <line x1="-28" y1="26" x2="28" y2="-26" stroke="${light}" stroke-width="3.5" stroke-linecap="round"/>
        <rect x="-20" y="6" width="16" height="12" rx="4" transform="rotate(-43 -12 12)" fill="${accent}" stroke="${light}" stroke-width="1.8"/>
        <rect x="-6" y="-8" width="18" height="13" rx="4" transform="rotate(-43 3 -1)" fill="#b91c1c" stroke="${light}" stroke-width="1.8"/>
        <rect x="10" y="-22" width="16" height="12" rx="4" transform="rotate(-43 18 -16)" fill="${accent}" stroke="${light}" stroke-width="1.8"/>
        <circle cx="-18" cy="-14" r="3" fill="#facc15"/>
        <circle cx="18" cy="14" r="3" fill="#facc15"/>
        <circle cx="10" cy="22" r="2.2" fill="${accent}"/>`;
    case "jollof":
      return `
        <path d="M-24 2 Q-24 -16 0 -16 Q24 -16 24 2 Z" fill="${accent}" stroke="${light}" stroke-width="2"/>
        <path d="M-28 2 H28 L23 22 C22 26 16 28 0 28 C-16 28 -22 26 -23 22 Z" fill="#27272a" stroke="${light}" stroke-width="2.5"/>
        <path d="M-32 4 H-26 M26 4 H32" stroke="${light}" stroke-width="4" stroke-linecap="round"/>
        <path d="M-10 -22 C-13 -28 -7 -30 -10 -34 M0 -24 C-3 -30 3 -32 0 -36 M10 -22 C7 -28 13 -30 10 -34" fill="none" stroke="${light}" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="-8" cy="-6" r="2.5" fill="#22c55e"/>
        <circle cx="9" cy="-5" r="2.5" fill="#facc15"/>`;
    case "drum":
      return `
        <path d="M-22 -24 C-8 -10 -8 10 -22 24 L22 24 C8 10 8 -10 22 -24 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <ellipse cx="0" cy="-24" rx="22" ry="6" fill="${light}" stroke="${dark}" stroke-width="2"/>
        <ellipse cx="0" cy="24" rx="22" ry="6" fill="#d97706" stroke="${light}" stroke-width="2"/>
        <path d="M-15 -19 L-11 19 M-6 -18 L-4 18 M6 -18 L4 18 M15 -19 L11 19" stroke="${dark}" stroke-width="2"/>
        <path d="M18 -14 Q34 -22 30 -6" fill="none" stroke="${light}" stroke-width="3.5" stroke-linecap="round"/>`;
    case "handshake":
      return `
        <path d="M-30 -6 L-12 -18 L2 -8 L14 -18 L30 -4 L14 14 L0 22 L-16 12 Z" fill="${accent}" fill-opacity="0.25" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M-26 0 L-8 -12 L8 2 L24 -10" fill="none" stroke="${light}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-12 10 L-2 16 M-4 6 L6 12 M4 2 L14 8" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`;
    case "heart":
      return `
        <path d="M0 26 C-26 10 -32 -12 -18 -22 C-8 -28 0 -18 0 -14 C0 -18 8 -28 18 -22 C32 -12 26 10 0 26 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M-14 -10 C-14 -15 -8 -16 -6 -12" fill="none" stroke="${light}" stroke-width="2.5" stroke-linecap="round"/>`;
    case "medal":
      return `
        <path d="M-14 8 L-20 30 L-4 22 L0 30 L4 22 L20 30 L14 8" fill="${accent}" opacity="0.85" stroke="${light}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="0" cy="-6" r="20" fill="${accent}" stroke="${light}" stroke-width="3"/>
        <polygon points="0,-18 4,-9 14,-8 6,-1 8,8 0,3 -8,8 -6,-1 -14,-8 -4,-9" fill="${dark}"/>`;
    case "celebration":
      return `
        <polygon points="-24,24 -4,-22 22,4" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M-16,6 L8,-10 M-20,16 L14,-4" stroke="${dark}" stroke-width="2.5"/>
        <path d="M4,-24 Q14,-32 22,-22 M16,-14 Q28,-18 30,-6" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round"/>
        <circle cx="-4" cy="-28" r="3.5" fill="${light}"/>
        <circle cx="28" cy="-22" r="3.5" fill="${accent}"/>
        <circle cx="26" cy="8" r="3" fill="${light}"/>`;
    case "megaphone":
      return `
        <path d="M-26 -6 L14 -22 V20 L-26 6 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <rect x="-22" y="6" width="9" height="16" rx="3" fill="${light}"/>
        <path d="M21 -12 Q30 0 21 12 M27 -18 Q38 0 27 18" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round"/>`;
    case "lightning":
      return `
        <polygon points="6,-30 -18,2 -2,2 -10,30 20,-4 3,-4" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>`;
    case "shield":
      return `
        <path d="M0 -28 L24 -18 V2 C24 16 13 24 0 30 C-13 24 -24 16 -24 2 V-18 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M-9 0 L-2 8 L12 -8" fill="none" stroke="${dark}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "target":
      return `
        <circle cx="0" cy="0" r="26" fill="none" stroke="${accent}" stroke-width="3.5"/>
        <circle cx="0" cy="0" r="15" fill="none" stroke="${light}" stroke-width="2.8"/>
        <circle cx="0" cy="0" r="6" fill="${accent}"/>
        <path d="M0,-32 V-20 M0,20 V32 M-32,0 H-20 M20,0 H32" stroke="${light}" stroke-width="3" stroke-linecap="round"/>`;
    case "eye":
      return `
        <path d="M-30 0 Q0 -24 30 0 Q0 24 -30 0 Z" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="3"/>
        <circle cx="0" cy="0" r="11" fill="${accent}" stroke="${light}" stroke-width="2.5"/>
        <circle cx="0" cy="0" r="4.5" fill="${dark}"/>
        <circle cx="-3" cy="-3" r="2" fill="${light}"/>`;
    case "plane":
      return `
        <polygon points="-28,6 28,-20 8,24 -2,8" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>
        <line x1="28" y1="-20" x2="-2" y2="8" stroke="${dark}" stroke-width="2.5"/>
        <path d="M-28 20 Q-16 18 -8 24" fill="none" stroke="${light}" stroke-width="2.5" stroke-dasharray="4 4"/>`;
    case "giftbox":
      return `
        <rect x="-22" y="-6" width="44" height="30" rx="5" fill="${accent}" stroke="${light}" stroke-width="2.5"/>
        <rect x="-26" y="-14" width="52" height="10" rx="4" fill="${light}"/>
        <rect x="-4" y="-14" width="8" height="38" fill="${dark}" opacity="0.8"/>
        <path d="M0 -14 C-16 -28 -22 -14 -4 -14 M0 -14 C16 -28 22 -14 4 -14" fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>`;
    case "goal":
      return `
        <rect x="-28" y="-18" width="56" height="36" rx="4" fill="none" stroke="${light}" stroke-width="3.5"/>
        <path d="M-14,-18 V18 M0,-18 V18 M14,-18 V18 M-28,-6 H28 M-28,6 H28" stroke="${accent}" stroke-width="1.6" opacity="0.7"/>
        <circle cx="18" cy="-10" r="7" fill="${accent}" stroke="${light}" stroke-width="2"/>`;
    case "thumbsup":
      return `
        <rect x="-26" y="-4" width="12" height="24" rx="4" fill="${light}"/>
        <path d="M-12 -2 L-2 -22 C2 -26 8 -22 6 -12 L4 -4 H20 C26 -4 28 2 24 8 L20 18 C18 22 14 22 8 22 H-12 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>`;
    case "thumbsdown":
      return `
        <rect x="-26" y="-20" width="12" height="24" rx="4" fill="${light}"/>
        <path d="M-12 2 L-2 22 C2 26 8 22 6 12 L4 4 H20 C26 4 28 -2 24 -8 L20 -18 C18 -22 14 -22 8 -22 H-12 Z" fill="${accent}" stroke="${light}" stroke-width="2.5" stroke-linejoin="round"/>`;
    case "burst":
      return `
        <polygon points="0,-30 7,-12 26,-20 14,-4 30,6 11,10 18,28 0,16 -18,28 -11,10 -30,6 -14,-4 -26,-20 -7,-12" fill="${accent}" stroke="${light}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="0" cy="-2" r="7" fill="${dark}"/>
        <circle cx="0" cy="-2" r="3" fill="${light}"/>`;
    case "question":
      return `
        <circle cx="0" cy="0" r="26" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="3"/>
        <path d="M-9 -10 C-9 -19 9 -19 9 -9 C9 -2 0 -1 0 6" fill="none" stroke="${light}" stroke-width="5" stroke-linecap="round"/>
        <circle cx="0" cy="16" r="3.5" fill="${accent}"/>`;
    case "spark":
    default:
      return `
        <path d="M0 -30 L7 -7 L30 0 L7 7 L0 30 L-7 7 L-30 0 L-7 -7 Z" fill="${accent}" stroke="${light}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="-18" cy="-18" r="3.5" fill="${light}"/>
        <circle cx="20" cy="18" r="3" fill="${light}"/>`;
  }
}

function chooseStickerMotif(slug, categorySlug) {
  if (slug.includes("thumbs-up")) return "thumbsup";
  if (slug.includes("thumbs-down")) return "thumbsdown";
  if (slug.includes("crown") || slug.includes("oga") || slug.includes("achalugo") || slug.includes("hoh") || slug.includes("hot-seat")) return "crown";
  if (slug.includes("champion") || slug.includes("praise")) return "trophy";
  if (slug.includes("fire") || slug.includes("e-choke") || slug.includes("ginger")) return "fire";
  if (slug.includes("soro-soke")) return "megaphone";
  if (slug.includes("shine-your-eye") || slug.includes("chakam")) return "eye";
  if (slug.includes("caught") || slug.includes("tease") || slug.includes("don-cast")) return "target";
  if (slug.includes("japa")) return "plane";
  if (slug.includes("packaging")) return "giftbox";
  if (slug.includes("top-bins")) return "goal";
  if (slug.includes("clean-sheet") || slug.includes("no-gree") || slug.includes("hustle") || slug.includes("no-wahala")) return "shield";
  if (slug.includes("offside") || slug.includes("woto")) return "football";
  if (slug.includes("eba")) return "jollof";
  if (slug.includes("ggs") || slug.includes("alobam") || slug.includes("sannu")) return "handshake";
  if (slug.includes("clan-family") || slug.includes("mbok") || slug.includes("nagode")) return "heart";
  if (slug.includes("wahala") || slug.includes("yawa") || slug.includes("shock") || slug.includes("laugh") || slug.includes("blurr") || slug.includes("madalla")) return "burst";
  if (slug.includes("vawulence") || slug.includes("gbas") || slug.includes("pressure") || slug.includes("clutch") || slug.includes("streak")) return "lightning";
  if (slug.includes("wetin") || slug.includes("whine")) return "question";
  if (slug.includes("you-too-much") || slug.includes("wagbayi") || slug.includes("aura") || slug.includes("soft-life")) return "star";
  if (slug.includes("sope") || slug.includes("involve")) return "celebration";
  if (categorySlug.includes("football")) return "football";
  if (categorySlug.includes("love")) return "heart";
  if (categorySlug.includes("celebration")) return "celebration";
  if (categorySlug.includes("wahala") || categorySlug.includes("roast")) return "burst";
  if (categorySlug.includes("premium")) return "crown";
  return "spark";
}

const GIFT_MOTIF_BY_SLUG = {
  star: "star",
  fire: "fire",
  handshake: "handshake",
  football: "football",
  suya: "suya",
  jollof: "jollof",
  "talking-drum": "drum",
  friendship: "heart",
  appreciation: "medal",
  celebration: "celebration",
  trophy: "trophy",
  crown: "crown",
};

function buildStickerSvg({ slug, phrase, accentHex, categorySlug }) {
  const lines = wrapLines(phrase, 13);
  const lineStartY = lines.length === 1 ? 156 : lines.length === 2 ? 144 : 132;
  const textEls = lines
    .map(
      (line, idx) =>
        `<text x="128" y="${lineStartY + idx * 23}" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-weight="900" font-size="${
          lines.length >= 3 ? 17 : 20
        }" fill="#ffffff">${escXml(line)}</text>`,
    )
    .join("");

  const motif = chooseStickerMotif(slug, categorySlug);
  const artwork = renderVectorMotif(motif, accentHex);
  const isCollector = categorySlug === "premium-limited-editions";
  const badgeText = isCollector ? "TRC GOLD" : "TRC STICKER";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 220" width="256" height="220" fill="none">
  <defs>
    <radialGradient id="g-${escXml(slug)}" cx="50%" cy="32%" r="65%">
      <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#0d0d12" stop-opacity="0.96"/>
    </radialGradient>
  </defs>
  <rect x="12" y="12" width="232" height="196" rx="34" fill="url(#g-${escXml(slug)})" stroke="${accentHex}" stroke-width="${isCollector ? 4.5 : 3.5}"/>
  <rect x="20" y="20" width="216" height="180" rx="28" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5"/>
  <g transform="translate(128, 74) scale(1.08)">
    ${artwork}
  </g>
  ${textEls}
  <rect x="74" y="182" width="108" height="16" rx="8" fill="${accentHex}" fill-opacity="0.22"/>
  <text x="128" y="193" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="9" letter-spacing="1.6" fill="${accentHex}">${badgeText}</text>
</svg>
`;
}

/**
 * Generates original vector gift card illustrations WITHOUT baking TRC prices into the image
 * so live admin price updates on /admin/stickers never go out of sync with artwork.
 */
function buildGiftSvg({ slug, title, accentHex }) {
  const motif = GIFT_MOTIF_BY_SLUG[slug] || "spark";
  const artwork = renderVectorMotif(motif, accentHex);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200" fill="none">
  <defs>
    <radialGradient id="gift-${escXml(slug)}" cx="50%" cy="38%" r="62%">
      <stop offset="0%" stop-color="${accentHex}" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#111116" stop-opacity="0.97"/>
    </radialGradient>
  </defs>
  <rect x="12" y="12" width="176" height="176" rx="36" fill="url(#gift-${escXml(slug)})" stroke="${accentHex}" stroke-width="4"/>
  <rect x="20" y="20" width="160" height="160" rx="28" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1.5"/>
  <g transform="translate(100, 86) scale(1.22)">
    ${artwork}
  </g>
  <text x="100" y="156" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-weight="800" font-size="14" fill="#ffffff">${escXml(title)}</text>
  <text x="100" y="173" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="9" letter-spacing="1.8" fill="${accentHex}">TRC GIFT</text>
</svg>
`;
}

// Parse catalog-seed arrays directly so asset generation stays 100% synced without needing TS loader
const seedSrc = readFileSync(join(ROOT, "src", "lib", "stickers", "catalog-seed.ts"), "utf8");

mkdirSync(STICKER_OUT, { recursive: true });
mkdirSync(GIFT_OUT, { recursive: true });

let stickerCount = 0;
for (const rawLine of seedSrc.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line.startsWith('["')) continue;
  const tuple = JSON.parse(line.replace(/,\s*$/, ""));
  const [slug, phrase, , categorySlug, , , , , , , accentHex] = tuple;
  writeFileSync(
    join(STICKER_OUT, `${slug}.svg`),
    buildStickerSvg({ slug, phrase, categorySlug, accentHex }),
    "utf8",
  );
  stickerCount += 1;
}

let giftCount = 0;
const giftRegex =
  /\{\s*slug:\s*"([^"]+)",\s*title:\s*"([^"]+)",[^}]*priceTrc:\s*(\d+),[^}]*accentHex:\s*"([^"]+)",\s*glyph:\s*"([^"]+)"\s*\}/g;
let m;
while ((m = giftRegex.exec(seedSrc)) !== null) {
  const [, slug, title, , accentHex] = m;
  writeFileSync(
    join(GIFT_OUT, `${slug}.svg`),
    buildGiftSvg({ slug, title, accentHex }),
    "utf8",
  );
  giftCount += 1;
}

console.log(`Generated ${stickerCount} original vector sticker SVGs and ${giftCount} price-free vector gift SVGs.`);
