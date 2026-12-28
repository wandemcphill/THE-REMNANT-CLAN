import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3099").replace(/\/$/, "");
const OUT_DIR = path.resolve("docs/visual-evidence/trc-boxing/lr-ref-verify");
fs.mkdirSync(OUT_DIR, { recursive: true });

const EDGE_PATH = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && fs.existsSync(p));

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 700));
  }
  throw new Error(`Server unreachable: ${url}`);
}

await waitForServer(`${BASE}/games/boxing/exhibition`);

const browser = await chromium.launch({
  ...(EDGE_PATH ? { executablePath: EDGE_PATH } : {}),
  headless: true,
  args: ["--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox", "--use-gl=angle", "--use-angle=d3d11"],
});

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${BASE}/games/boxing/exhibition`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: 60000 });
  await page.waitForFunction(() => !document.body.innerText.includes("Loading fighters"), undefined, { timeout: 60000 });

  await page.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(600);

  const shell = page.locator('[data-testid="boxing-game-shell"]');
  await shell.scrollIntoViewIfNeeded().catch(() => {});

  const snap = async (name) => {
    await shell.screenshot({ path: path.join(OUT_DIR, name) });
    console.log("CAPTURED:", name);
  };

  await snap("01_ara3d_referee_and_symmetric_guard.png");

  // Capture every single LEFT and RIGHT punch at its FK peak!
  const shots = [
    ["KeyJ", 160, "02_left_jab.png"],
    ["KeyK", 185, "03_right_cross.png"],
    ["KeyL", 190, "04_left_hook.png"],
    ["KeyI", 190, "05_right_hook.png"],
    ["KeyY", 240, "06_left_uppercut.png"],
    ["KeyU", 240, "07_right_uppercut.png"],
    ["KeyB", 165, "08_left_body.png"],
    ["KeyN", 165, "09_right_body.png"],
  ];

  // Focus canvas viewport so keyboard works reliably
  await page.locator('[data-testid="boxing-webgl-canvas"]').focus().catch(() => {});
  for (const [key, delay, file] of shots) {
    await page.waitForTimeout(500);
    await page.keyboard.press(key);
    await page.waitForTimeout(delay);
    await snap(file);
  }

  // Close-up of the Ara3D referee
  const camSelect = page.locator('select[aria-label="Broadcast Camera Angle"]');
  await camSelect.selectOption("referee_cam");
  await page.waitForTimeout(700);
  await snap("10_referee_cam_closeup.png");

  console.log("ERRORS:", JSON.stringify(errors));
} finally {
  await browser.close();
}
