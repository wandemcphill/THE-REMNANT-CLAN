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

let browser = await chromium.launch({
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
  mobileGlContext: null,
  mobileCanvasMetrics: null,
  mobileControlDockMetrics: null,
  mobileAssetRequests: [],
  pageErrors: [],
  mobileConsoleErrors: [],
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
  // In software-WebGL CI, Playwright's pointer stability check can stall on
  // the continuously rendered arena even though the tier control is usable.
  // Dispatch the real DOM click handler directly, as in live-combat acceptance.
  await dPage.locator('[data-testid="quality-btn-low"]').evaluate((button) => button.click());
  await dPage.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 90000 });
  await dPage.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 30000 }).catch(() => {});
  result.desktopPerfByTier.low = await dPage.evaluate(() => window.__TRC_BOXING_PERF__ || null);
  await dCtx.close();

  // Start a fresh browser process for the mobile run so desktop ARA model/GPU
  // resources cannot leak into the phone-memory stability measurement.
  await browser.close();
  browser = await chromium.launch({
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

  // 2. Android phone profile: 412 CSS px x 915 portrait at high device DPR.
  // This stresses mobile pixel-ratio handling without requiring a physical handset.
  const mCtx = await browser.newContext({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 3.5,
    hasTouch: true,
    isMobile: true,
  });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => result.pageErrors.push(`mobile: ${e.message}`));
  mPage.on("crash", () => result.pageErrors.push("mobile: browser page process crashed"));
  mPage.on("console", (msg) => {
    if (msg.type() === "error") result.mobileConsoleErrors.push(msg.text());
  });
  mPage.on("request", (request) => {
    const url = request.url();
    if (/\/assets\/(boxing|avatars)\/.*\.(glb|ktx2|wasm)(?:$|\?)/i.test(url)) {
      result.mobileAssetRequests.push(new URL(url).pathname);
    }
  });
  mPage.on("response", (res) => {
    if (res.status() >= 400 && /\/assets\/boxing\//.test(res.url())) {
      result.asset4xx5xx.push(`mobile ${res.status()} ${res.url()}`);
    }
  });
  await mPage.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await mPage.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 90000 });
  await mPage.evaluate(() => {
    const canvas = document.querySelector('[data-testid="boxing-webgl-canvas"]');
    if (!canvas) throw new Error("Mobile Boxing canvas was not mounted.");
    window.__TRC_MOBILE_GL_CONTEXT__ = { lost: 0, restored: 0 };
    canvas.addEventListener("webglcontextlost", () => { window.__TRC_MOBILE_GL_CONTEXT__.lost += 1; });
    canvas.addEventListener("webglcontextrestored", () => { window.__TRC_MOBILE_GL_CONTEXT__.restored += 1; });
  });
  await mPage.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 90000 });
  await mPage.waitForTimeout(1200);
  await mPage.getByRole("button", { name: /Touch Gloves/i }).tap({ timeout: 5000 });
  // The walk-in finishes in at most 1.65 seconds; wait for the bell before attacking.
  await mPage.waitForTimeout(1900);
  await mPage.locator('[data-testid="boxing-attack-jab"]').tap({ timeout: 5000 });
  // Keep the mobile arena live through a short combat soak, not just its first frame.
  await mPage.waitForTimeout(8000);

  // Exercise the layout in the real scroll position where the arena reaches
  // the bottom of the phone viewport and the fixed seven-item navigation dock
  // is visible. The complete punch panel must remain above that dock.
  await mPage.locator('[data-testid="boxing-gesture-viewport"]').evaluate((node) => {
    node.scrollIntoView({ block: "end", inline: "nearest", behavior: "instant" });
  });
  await mPage.waitForTimeout(250);
  result.mobileControlDockMetrics = await mPage.evaluate(() => {
    const arena = document.querySelector('[data-testid="boxing-gesture-viewport"]');
    const controls = document.querySelector('[data-testid="boxing-hybrid-controls"]');
    const dock = document.querySelector('nav[aria-label="Mobile Primary Navigation"]');
    const finalPunch = document.querySelector('[data-testid="boxing-attack-body-right"]');
    if (!(arena instanceof HTMLElement) || !(controls instanceof HTMLElement) ||
        !(dock instanceof HTMLElement) || !(finalPunch instanceof HTMLElement)) return null;
    const a = arena.getBoundingClientRect();
    const c = controls.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    const p = finalPunch.getBoundingClientRect();
    return {
      arenaTop: a.top,
      arenaBottom: a.bottom,
      controlsTop: c.top,
      controlsBottom: c.bottom,
      dockTop: d.top,
      finalPunchTop: p.top,
      finalPunchBottom: p.bottom,
      clearancePx: Number((d.top - c.bottom).toFixed(1)),
      controlsInsideArena: c.top >= a.top && c.bottom <= a.bottom,
      finalPunchAboveDock: p.bottom <= d.top - 8,
      dockVisible: d.top < window.innerHeight && d.bottom > 0,
    };
  });
  if (!result.mobileControlDockMetrics) {
    throw new Error("Mobile Boxing could not measure its controls against the fixed navigation dock.");
  }
  if (
    !result.mobileControlDockMetrics.dockVisible ||
    !result.mobileControlDockMetrics.controlsInsideArena ||
    !result.mobileControlDockMetrics.finalPunchAboveDock ||
    result.mobileControlDockMetrics.clearancePx < 8
  ) {
    throw new Error(`Mobile Boxing controls overlap the fixed navigation dock: ${JSON.stringify(result.mobileControlDockMetrics)}`);
  }

  const mobPath = path.join(OUT_DIR, "after_05_mobile_portrait.png");
  await mPage.screenshot({ path: mobPath });
  await mPage.waitForFunction(() => Boolean(window.__TRC_BOXING_PERF__), undefined, { timeout: 30000 });
  result.mobilePerf = await mPage.evaluate(() => window.__TRC_BOXING_PERF__ || null);
  result.mobileGlContext = await mPage.evaluate(() => window.__TRC_MOBILE_GL_CONTEXT__ || null);
  result.mobileCanvasMetrics = await mPage.evaluate(() => {
    const canvas = document.querySelector('[data-testid="boxing-webgl-canvas"]');
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    return {
      drawingWidth: canvas.width,
      drawingHeight: canvas.height,
      cssWidth: canvas.clientWidth,
      cssHeight: canvas.clientHeight,
      devicePixelRatio: window.devicePixelRatio,
      effectivePixelRatio: canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : null,
    };
  });

  if (!result.mobilePerf) throw new Error("Mobile Boxing did not publish performance telemetry.");
  if (
    !result.mobileCanvasMetrics ||
    result.mobileCanvasMetrics.effectivePixelRatio === null ||
    result.mobileCanvasMetrics.effectivePixelRatio > 0.9
  ) {
    throw new Error(`Mobile Boxing exceeded its safe pixel-ratio cap: ${JSON.stringify(result.mobileCanvasMetrics)}`);
  }
  if (result.mobilePerf.tier !== "low") {
    throw new Error(`Mobile Boxing did not select the safe Low tier (got ${result.mobilePerf.tier}).`);
  }
  if (result.mobilePerf.crowdCount > 48) {
    throw new Error(`Mobile Boxing exceeded the low-tier crowd budget (${result.mobilePerf.crowdCount}).`);
  }
  if (!result.mobileGlContext || result.mobileGlContext.lost > 0) {
    throw new Error(`Mobile Boxing lost its WebGL context: ${JSON.stringify(result.mobileGlContext)}`);
  }
  const mobilePaths = new Set(result.mobileAssetRequests);
  if (!mobilePaths.has("/assets/boxing/characters/boxer_male_base.glb")) {
    throw new Error("Mobile Boxing did not select the compact compatible male fighter asset.");
  }
  if (mobilePaths.has("/assets/boxing/characters/boxer_male_ara.glb")) {
    throw new Error("Mobile Boxing downloaded the 25 MB desktop Ara model/animation container.");
  }
  if (!mobilePaths.has("/assets/boxing/characters/referee_rig.glb")) {
    throw new Error("Mobile Boxing did not select the lightweight procedural referee rig.");
  }
  if (mobilePaths.has("/assets/avatars/glb/modern_male_mature.glb")) {
    throw new Error("Mobile Boxing downloaded the 4.9 MB full-detail referee avatar.");
  }
  if (!mobilePaths.has("/assets/boxing/animations/boxing_core_clips.glb")) {
    throw new Error("Mobile Boxing did not load the native core combat animation pack.");
  }
  if (result.pageErrors.some((error) => error.startsWith("mobile:"))) {
    throw new Error(`Mobile Boxing runtime error: ${result.pageErrors.join("; ")}`);
  }
  if (result.asset4xx5xx.some((error) => error.startsWith("mobile "))) {
    throw new Error(`Mobile Boxing asset request failed: ${result.asset4xx5xx.join("; ")}`);
  }
  await mCtx.close();

  fs.writeFileSync(path.join(OUT_DIR, "after_summary.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
