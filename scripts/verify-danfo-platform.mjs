/**
 * Live platform probe for TRC Danfo embed.
 * Pre-migration: health 503, wallet/career/rankings 401 unsigned, gifts catalog 200, assets 200.
 * Post-migration (host must apply SQL + sign in): health 200 READY; signed-in career/wallet/rankings 200.
 *
 * Usage: node scripts/verify-danfo-platform.mjs [baseUrl]
 * Default base: http://localhost:3001
 */
const base = (process.argv[2] || "http://localhost:3001").replace(/\/$/, "");

async function probe(path, { method = "GET", maxRedirs = 5 } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    redirect: maxRedirs === 0 ? "manual" : "follow",
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* HTML or binary */
  }
  return {
    status: response.status,
    json,
    text,
    snippet: text.slice(0, 240),
    location: response.headers.get("location"),
  };
}

const assets = [
  "/assets/vehicles/keke-napep.glb",
  "/assets/vehicles/korope-bus.glb",
  "/assets/vehicles/beige-sedan-car.glb",
  "/assets/vehicles/black-city-taxi.glb",
  "/assets/characters/static/nigerian-man-in-agbada.glb",
];

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}

const health = await probe("/api/danfo/health");
const healthReady = health.status === 200 && health.json?.ok === true && health.json?.code === "READY";
const healthMigration =
  health.status === 503 && health.json?.code === "MIGRATION_REQUIRED";
record(
  "health",
  healthReady || healthMigration,
  healthReady
    ? "READY"
    : healthMigration
      ? `MIGRATION_REQUIRED (${health.json?.migration || "20261307_trc_danfo_career.sql"})`
      : `unexpected ${health.status} ${JSON.stringify(health.json)}`,
);

const danfo = await probe("/danfo", { maxRedirs: 0 });
const danfoAuthGate =
  Boolean(danfo.location && /auth.*login|\/danfo/.test(danfo.location)) ||
  danfo.status === 307 ||
  danfo.status === 303 ||
  danfo.status === 302 ||
  (danfo.status === 200 && /NEXT_REDIRECT|auth\?mode=login|\/auth\?/.test(danfo.text));
record(
  "unsigned /danfo auth gate",
  danfoAuthGate,
  `status=${danfo.status}${danfo.location ? ` loc=${danfo.location}` : ""}${danfoAuthGate ? "" : " (no redirect marker)"}`,
);

const wallet = await probe("/api/danfo/wallet");
record("unsigned wallet", wallet.status === 401, `status=${wallet.status}`);

const career = await probe("/api/danfo/career");
record("unsigned career", career.status === 401, `status=${career.status}`);

const rankings = await probe("/api/danfo/rankings");
record("unsigned rankings", rankings.status === 401, `status=${rankings.status}`);

const catalog = await probe("/api/gifts/catalog");
const giftCount = Array.isArray(catalog.json?.items) ? catalog.json.items.length : 0;
record("gift catalog", catalog.status === 200 && giftCount > 0, `status=${catalog.status} items=${giftCount}`);

for (const path of assets) {
  const res = await probe(path);
  record(`asset ${path}`, res.status === 200, `status=${res.status}`);
}

const failed = results.filter((r) => !r.ok);
console.log("");
console.log(
  healthReady
    ? "Cloud tables present (READY). For signed-in proof run: node --env-file=.env.local scripts/smoke-danfo-signed-in.mjs"
    : "Host gate: apply TRC/supabase/migrations/20261307_trc_danfo_career.sql (see scripts/apply-danfo-career-migration.md), then re-run this script until health is READY.",
);
console.log(`Summary: ${results.length - failed.length}/${results.length} checks ok`);
process.exit(failed.length ? 1 : 0);
