import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3098").replace(/\/$/, "");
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

const out = { desktopHigh: null, desktopLow: null, pageErrors: [], consoleErrors: [], asset4xx5xx: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => out.pageErrors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") out.consoleErrors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && /\/assets\/boxing\//.test(r.url())) out.asset4xx5xx.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 60000 });
  await page.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 20000 }).catch(() => {});
  out.desktopHigh = await page.evaluate(() => window.__TRC_BOXING_PERF__ || null);

  await page.screenshot({ path: path.resolve("docs/visual-evidence/trc-boxing/after/after_batched_verify.png") });

  await page.evaluate(() => { window.__TRC_BOXING_PERF__ = undefined; });
  await page.locator('[data-testid="quality-btn-low"]').click({ noWaitAfter: true });
  await page.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 60000 });
  await page.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 20000 }).catch(() => {});
  out.desktopLow = await page.evaluate(() => window.__TRC_BOXING_PERF__ || null);
  await ctx.close();

  fs.writeFileSync(path.resolve("docs/visual-evidence/trc-boxing/after/perf_telemetry.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} finally {
  await browser.close();
}
