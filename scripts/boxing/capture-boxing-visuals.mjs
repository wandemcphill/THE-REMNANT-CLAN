import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3098").replace(/\/$/, "");
const OUT_DIR = path.resolve(process.env.TRC_BOXING_OUT_DIR || "docs/visual-evidence/trc-boxing/before");
const PHASE_TAG = process.env.TRC_BOXING_TAG || "before";
fs.mkdirSync(OUT_DIR, { recursive: true });

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);
const executablePath = EDGE_CANDIDATES.find((p) => fs.existsSync(p));

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 750));
  }
  throw new Error(`Server at ${url} did not respond within ${timeoutMs}ms`);
}

await waitForServer(`${BASE}/games/boxing/exhibition`);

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

const summary = {
  tag: PHASE_TAG,
  capturedAt: new Date().toISOString(),
  consoleErrors: [],
  pageErrors: [],
  asset4xx5xx: [],
  perf: null,
  screenshots: [],
};

try {
  // 1. Desktop 1280x820 capture
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      summary.consoleErrors.push(msg.text());
      console.error("[console.error]", msg.text());
    }
  });
  page.on("pageerror", (err) => {
    summary.pageErrors.push(err.message);
    console.error("[pageerror]", err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && /\/assets\/boxing\//.test(res.url())) {
      summary.asset4xx5xx.push(`${res.status()} ${res.url()}`);
    }
  });

  console.error("[capture] goto /games/boxing/exhibition ...");
  await page.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 120000 });
  console.error("[capture] landed on:", page.url());
  try {
    await page.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 60000 });
  } catch (err) {
    const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 600));
    console.error("[capture] canvas missing! body:", bodyText);
    await page.screenshot({ path: path.join(OUT_DIR, `${PHASE_TAG}_debug_fail.png`) });
    throw err;
  }
  // Wait for loading spinner to clear
  await page.waitForFunction(
    () => !document.body.innerText.includes("Loading fighters"),
    undefined,
    { timeout: 90000 },
  );
  await page.waitForTimeout(900);

  // Capture Intro / Establishing Arena View (Exhibition defaults to HIGH quality)
  await page.waitForTimeout(600);
  const introPath = path.join(OUT_DIR, `${PHASE_TAG}_01_desktop_intro.png`);
  await page.screenshot({ path: introPath });
  summary.screenshots.push(introPath);

  // Touch Gloves & Start Bell (intro may auto-finish into fighting phase!)
  const skipBtn = page.getByRole("button", { name: /Touch Gloves/i });
  await skipBtn.click({ timeout: 2500 }).catch(() => {});
  await page.keyboard.press("KeyJ").catch(() => {});
  await page.waitForTimeout(900);

  // Throw jab + cross + hook to capture live combat exchange & VFX
  await page.keyboard.press("KeyJ");
  await page.waitForTimeout(240);
  const combat1Path = path.join(OUT_DIR, `${PHASE_TAG}_02_desktop_combat.png`);
  await page.screenshot({ path: combat1Path });
  summary.screenshots.push(combat1Path);

  await page.keyboard.press("KeyK");
  await page.waitForTimeout(340);
  await page.keyboard.press("KeyL");
  await page.waitForTimeout(450);

  // Switch camera to Overhead / Wide Arena if available to see full venue + crowd
  const camSelect = page.locator('select[aria-label="Broadcast Camera Angle"]');
  if (await camSelect.count()) {
    await camSelect.selectOption("ringside_left");
    await page.waitForTimeout(950);
    const ringsidePath = path.join(OUT_DIR, `${PHASE_TAG}_03_desktop_ringside.png`);
    await page.screenshot({ path: ringsidePath });
    summary.screenshots.push(ringsidePath);

    await camSelect.selectOption("overhead_tactical");
    await page.waitForTimeout(950);
    const overheadPath = path.join(OUT_DIR, `${PHASE_TAG}_04_desktop_overhead.png`);
    await page.screenshot({ path: overheadPath });
    summary.screenshots.push(overheadPath);

    await camSelect.selectOption("auto");
    await page.waitForTimeout(700);
  }

  // Read perf telemetry if exposed
  summary.perf = await page.evaluate(() => {
    const w = window;
    return w.__TRC_BOXING_PERF__ || null;
  });

  await ctx.close();

  // 2. Mobile Portrait 390x844 capture
  const mobCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const mobPage = await mobCtx.newPage();
  mobPage.on("pageerror", (err) => summary.pageErrors.push(`mobile: ${err.message}`));
  await mobPage.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await mobPage.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 45000 });
  await mobPage.waitForFunction(
    () => !document.body.innerText.includes("Loading fighters"),
    undefined,
    { timeout: 90000 },
  );
  await mobPage.waitForTimeout(900);
  const mobSkip = mobPage.getByRole("button", { name: /Touch Gloves/i });
  await mobSkip.click({ timeout: 2500 }).catch(() => {});
  await mobPage.waitForTimeout(800);
  const jabBtn = mobPage.locator('[data-testid="control-jab"]');
  if (await jabBtn.count()) await jabBtn.click();
  await mobPage.waitForTimeout(300);

  const mobPath = path.join(OUT_DIR, `${PHASE_TAG}_05_mobile_portrait.png`);
  await mobPage.screenshot({ path: mobPath });
  summary.screenshots.push(mobPath);
  await mobCtx.close();

  fs.writeFileSync(path.join(OUT_DIR, `${PHASE_TAG}_summary.json`), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
}
