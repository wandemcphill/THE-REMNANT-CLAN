import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3098").replace(/\/$/, "");
const OUT_DIR = path.resolve("docs/visual-evidence/trc-boxing/after");
fs.mkdirSync(OUT_DIR, { recursive: true });

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);
const executablePath = EDGE_CANDIDATES.find((p) => fs.existsSync(p));

const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: [
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--no-sandbox",
  ],
});

const result = {
  capturedAt: new Date().toISOString(),
  desktopPerfByTier: {},
  mobilePerf: null,
  pageErrors: [],
  asset4xx5xx: [],
};

try {
  // 1. Desktop perf telemetry across HIGH & LOW tiers
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => result.pageErrors.push(`desktop: ${e.message}`));
  dPage.on("response", (res) => {
    if (res.status() >= 400 && /\/assets\/boxing\//.test(res.url())) {
      result.asset4xx5xx.push(`${res.status()} ${res.url()}`);
    }
  });
  await dPage.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await dPage.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 90000 });
  await dPage.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 90000 });
  await dPage.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 30000 }).catch(() => {});
  result.desktopPerfByTier.high = await dPage.evaluate(() => window.__TRC_BOXING_PERF__ || null);

  await dPage.evaluate(() => { window.__TRC_BOXING_PERF__ = undefined; });
  await dPage.locator('[data-testid="quality-btn-low"]').click({ noWaitAfter: true });
  await dPage.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 90000 });
  await dPage.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 30000 }).catch(() => {});
  result.desktopPerfByTier.low = await dPage.evaluate(() => window.__TRC_BOXING_PERF__ || null);
  await dCtx.close();

  // 2. Mobile Portrait 390x844 screenshot + perf + hybrid gesture test
  const mCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => result.pageErrors.push(`mobile: ${e.message}`));
  await mPage.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await mPage.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 90000 });
  await mPage.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 90000 });
  await mPage.waitForTimeout(1200);
  await mPage.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2500 }).catch(() => {});
  await mPage.waitForTimeout(700);
  await mPage.locator('[data-testid="control-jab"]').click({ noWaitAfter: true }).catch(() => {});
  await mPage.waitForTimeout(260);

  const mobPath = path.join(OUT_DIR, "after_05_mobile_portrait.png");
  await mPage.screenshot({ path: mobPath });
  await mPage.waitForTimeout(1100);
  result.mobilePerf = await mPage.evaluate(() => window.__TRC_BOXING_PERF__ || null);
  await mCtx.close();

  fs.writeFileSync(path.join(OUT_DIR, "after_summary.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
