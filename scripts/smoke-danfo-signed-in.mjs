/**
 * Signed-in TRC Danfo proof (after career migration).
 *
 * Env:
 *   DANFO_E2E_PASSWORD (required)
 *   DANFO_E2E_USERNAME (preferred) OR DANFO_E2E_EMAIL
 *   DANFO_E2E_BASE (default http://localhost:3001)
 *
 * Usage:
 *   node --env-file=.env.local scripts/smoke-danfo-signed-in.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

function stringToBase64URL(str) {
  return Buffer.from(str, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createChunksEncoded(key, value, chunkSize = 3180) {
  let encodedValue = encodeURIComponent(value);
  if (encodedValue.length <= chunkSize) return [{ name: key, value }];
  const chunks = [];
  let i = 0;
  while (encodedValue.length > 0) {
    let head = encodedValue.slice(0, chunkSize);
    const lastEscapePos = head.lastIndexOf("%");
    if (lastEscapePos > chunkSize - 3) head = head.slice(0, lastEscapePos);
    chunks.push({ name: `${key}.${i}`, value: decodeURIComponent(head) });
    encodedValue = encodedValue.slice(head.length);
    i += 1;
  }
  return chunks;
}

const base = (process.env.DANFO_E2E_BASE || "http://localhost:3001").replace(/\/$/, "");
const username = (process.env.DANFO_E2E_USERNAME || "").trim().replace(/^@/, "");
const password = process.env.DANFO_E2E_PASSWORD;
const email =
  process.env.DANFO_E2E_EMAIL ||
  (username ? `${username.toLowerCase()}@members.theremnantclan.local` : "");

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function fail(msg) {
  console.error("FAIL", msg);
  process.exit(1);
}

if (!password || !email) fail("Set DANFO_E2E_PASSWORD and DANFO_E2E_USERNAME (or EMAIL)");
if (!supabaseUrl || !anonKey) fail("Need NEXT_PUBLIC_SUPABASE_URL and publishable key");

const healthRes = await fetch(`${base}/api/danfo/health`, { signal: AbortSignal.timeout(90000) });
const health = await healthRes.json().catch(() => ({}));
if (health.code !== "READY" || health.ok !== true) fail(`health not READY: ${JSON.stringify(health)}`);
console.log("PASS health READY");

const supabase = createClient(supabaseUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { data: auth, error: authErr } = await supabase.auth.signInWithPassword({ email, password });
if (authErr || !auth.session) fail(`sign-in failed: ${authErr?.message || "no session"}`);
console.log("PASS supabase password sign-in", auth.user.id);

const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const storageKey = `sb-${projectRef}-auth-token`;
const sessionJson = JSON.stringify(auth.session);
const encoded = `base64-${stringToBase64URL(sessionJson)}`;
const chunks = createChunksEncoded(storageKey, encoded);

const edge =
  process.env.EDGE_PATH ||
  "C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe";
const browser = await chromium.launch({ executablePath: edge, headless: true });
const context = await browser.newContext();
await context.addCookies(
  chunks.map((chunk) => ({
    name: chunk.name,
    value: chunk.value,
    domain: "localhost",
    path: "/",
    httpOnly: false,
    secure: false,
    sameSite: "Lax",
  })),
);

const page = await context.newPage();
await page.goto(`${base}/danfo`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.waitForTimeout(3000);

const url = page.url();
if (!url.includes("/danfo") || url.includes("/auth")) {
  const body = await page.locator("body").innerText().catch(() => "");
  await browser.close();
  fail(`did not open signed-in /danfo (url=${url}) body=${body.slice(0, 240)}`);
}
console.log("PASS signed-in /danfo");

const bodyText = await page.locator("body").innerText();
if (/migration 20261307|Cloud career\/rankings need migration/i.test(bodyText)) {
  await browser.close();
  fail("migration banner still visible");
}
console.log("PASS no migration banner");

async function api(path, init = {}) {
  const res = await context.request.fetch(`${base}${path}`, {
    ...init,
    timeout: 180000,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status(), body };
}

const career = await api("/api/danfo/career");
if (career.status !== 200) {
  await browser.close();
  fail(`career ${career.status} ${JSON.stringify(career.body)}`);
}
console.log("PASS /api/danfo/career 200");

const wallet = await api("/api/danfo/wallet");
if (wallet.status !== 200 || typeof wallet.body.trcCoinBalance !== "number") {
  await browser.close();
  fail(`wallet ${wallet.status} ${JSON.stringify(wallet.body)}`);
}
console.log("PASS /api/danfo/wallet 200 balance=", wallet.body.trcCoinBalance);

const rankings = await api("/api/danfo/rankings?season=1");
if (rankings.status !== 200) {
  await browser.close();
  fail(`rankings ${rankings.status} ${JSON.stringify(rankings.body)}`);
}
console.log(
  "PASS /api/danfo/rankings 200 rows=",
  Array.isArray(rankings.body.rows) ? rankings.body.rows.length : 0,
);

const save = {
  playerId: auth.user.id,
  schemaVersion: 1,
  driver: { name: "Tunde Oni" },
  economy: { bankedSavings: 30000, currentDayCash: 0 },
  ownedVehicles: [],
};
const put = await api("/api/danfo/career", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  data: JSON.stringify({ save }),
});
const get = await api("/api/danfo/career");
if (put.status !== 200 || get.status !== 200 || get.body?.save?.playerId !== auth.user.id) {
  await browser.close();
  fail(`career save round-trip failed put=${put.status} get=${JSON.stringify(get)}`);
}
console.log("PASS career cloud save round-trip");

await browser.close();
console.log("Signed-in Danfo platform proof complete.");
