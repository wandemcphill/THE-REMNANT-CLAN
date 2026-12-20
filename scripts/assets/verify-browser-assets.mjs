#!/usr/bin/env node
/**
 * TRC Automated Browser Asset & Public Discovery Verifier (`npm run assets:verify-browser`).
 *
 * Uses Playwright (Microsoft Edge / Chromium with headless SwiftShader WebGL) against
 * a running TRC server (`TRC_BASE_URL`, default http://127.0.0.1:3099) to verify:
 *  1. Logged-out public browsing across `/connections` (+ all 7 sections),
 *     `/danfo`, `/japa`, `/penalty-clash`, `/ludo/computer`, `/games/whot-arena`,
 *     `/quizzes`, `/raffle`, `/live/stage`, `/chase`, `/arena/drop-zone`,
 *     `/property-tycoon`, `/games/scrabble`, `/games/checkers`.
 *  2. Zero login/DOB gate walls on public discovery and preserved `?next=` links.
 *  3. When `TRC_E2E_PASSWORD` + `TRC_E2E_USERNAME` (or `TRC_E2E_EMAIL`) are set,
 *     captures live runtime frames & `window.__TRC_ASSET_HEALTH__` telemetry from
 *     Danfo (Korope, Danfo, Keke, rigged pedestrians), Penalty Clash (shooter, keeper,
 *     stadium), JAPA (respecting age/suspension gates), Quiz Game Show 3D, Drop Zone 3D,
 *     Chase, and Admin Asset/Age Desks.
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

function logStep(msg) {
  process.stderr.write(`[verify-browser] ${msg}\n`);
}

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

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3099").replace(/\/$/, "");
const SCREENSHOT_DIR = process.env.TRC_SCREENSHOT_DIR ? path.resolve(process.env.TRC_SCREENSHOT_DIR) : null;
const PHASE_MODE = (process.env.TRC_VERIFY_PHASE || "all").toLowerCase();
if (SCREENSHOT_DIR) fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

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

const report = {
  baseUrl: BASE,
  timestamp: new Date().toISOString(),
  publicDiscovery: [],
  runtimeAssets: [],
  failures: [],
};

async function snap(page, name) {
  if (!SCREENSHOT_DIR) return null;
  const outPath = path.join(SCREENSHOT_DIR, `${name}.png`);
  await page.screenshot({ path: outPath, fullPage: false, animations: "disabled", timeout: 20_000 }).catch(() => {});
  return outPath;
}

async function safeClose(closable, timeoutMs = 1500) {
  if (!closable) return;
  await Promise.race([
    closable.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

async function attachErrorCollectors(page, tracker) {
  page.on("pageerror", (err) => tracker.pageErrors.push(err.message));
  page.on("response", (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 500 && status !== 503 && !url.includes("favicon")) {
      tracker.http5xx.push(`${status} ${url}`);
    }
    if (/\.(glb|fbx|gltf|pck|wasm)(\?|$)/i.test(url) && status >= 400) {
      tracker.assetErrors.push(`${status} ${url}`);
    }
  });
}

// ── PHASE A: Logged-out Public Discovery & Guest Playable Checks ───────────────
if (PHASE_MODE === "all" || PHASE_MODE === "public") {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const tracker = { pageErrors: [], http5xx: [], assetErrors: [] };
  await attachErrorCollectors(page, tracker);

  const publicRoutes = [
    { path: "/connections", testId: "connections-preview-home", shot: "01-connections-home-guest" },
    { path: "/connections/love", testId: "connections-preview-love", shot: null },
    { path: "/connections/friends", testId: "connections-preview-friends", shot: null },
    { path: "/connections/requests", testId: "connections-preview-requests", shot: null },
    { path: "/connections/events", testId: "connections-preview-events", shot: "02-connections-events-guest" },
    { path: "/connections/nikah", testId: "connections-preview-nikah", shot: null },
    { path: "/connections/introductions", testId: "connections-preview-introductions", shot: null },
    { path: "/connections/blueprint", testId: "connections-preview-blueprint", shot: null },
    { path: "/danfo", textCheck: "TRC Danfo", shot: "03-danfo-public-preview" },
    { path: "/japa", textCheck: "JAPA", shot: "04-japa-public-preview" },
    { path: "/penalty-clash", textCheck: "Penalty Clash", shot: "05-penalty-clash-public-preview" },
    { path: "/property-tycoon", textCheck: "Lagos Property Tycoon", shot: "06-property-tycoon-public" },
    { path: "/ludo/computer", canvasOrIframe: true, waitMs: 9000, shot: "07-ludo-3d-computer" },
    { path: "/games/whot-arena", canvasOrIframe: true, waitMs: 4000, shot: "08-whot-arena-guest" },
    { path: "/quizzes", textCheck: "Quiz", shot: "09-quiz-show-guest" },
    { path: "/raffle", textCheck: "Raffle", shot: "10-raffle-public" },
    { path: "/live/stage", textCheck: "Broadcast Wheel", shot: "10b-live-stage-wheel" },
    { path: "/chase", textCheck: "Chase", shot: "11-chase-public" },
    { path: "/arena/drop-zone", textCheck: "Drop Zone", shot: "12-drop-zone-public" },
    { path: "/games/scrabble", textCheck: "Scrabble", shot: "13-scrabble-guest" },
    { path: "/games/checkers", textCheck: "Checkers", shot: "14-checkers-guest" },
  ];

  for (const r of publicRoutes) {
    logStep(`Public route: ${r.path}`);
    const routePage = r.canvasOrIframe ? await ctx.newPage() : page;
    if (r.canvasOrIframe) await attachErrorCollectors(routePage, tracker);
    try {
      await routePage.goto(`${BASE}${r.path}`, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await routePage.waitForTimeout(r.waitMs ?? (r.canvasOrIframe ? 3500 : 700));
      const curUrl = routePage.url();
      const redirectedToAuth = curUrl.includes("/auth");
      let ok = !redirectedToAuth;

      if (r.testId) {
        const count = await routePage.getByTestId(r.testId).count();
        ok = ok && count > 0;
        if (ok) {
          const ctaHref = await routePage
            .getByTestId("participation-cta")
            .locator('a[href*="/auth"]')
            .first()
            .getAttribute("href")
            .catch(() => null);
          if (ctaHref && !ctaHref.includes(`next=${encodeURIComponent(r.path)}`)) {
            ok = false;
            report.failures.push(`${r.path}: CTA lost ?next parameter (${ctaHref})`);
          }
        }
      }
      if (r.textCheck) {
        const bodyText = await routePage.locator("body").innerText().catch(() => "");
        ok = ok && bodyText.toLowerCase().includes(r.textCheck.toLowerCase());
      }
      if (r.canvasOrIframe) {
        if (r.path === "/games/whot-arena") {
          const btn = routePage.getByRole("button", { name: /Practise vs Computer|Play Offline|Start/i }).first();
          if (await btn.isVisible().catch(() => false)) {
            await btn.click().catch(() => {});
            await routePage.waitForTimeout(4500);
          }
        }
        const visuals = await routePage.locator("canvas, iframe").count();
        ok = ok && visuals > 0;
      }

      const shotPath = r.shot ? await snap(routePage, r.shot) : null;
      report.publicDiscovery.push({ path: r.path, ok, redirectedToAuth, shotPath });
      if (!ok) report.failures.push(`Public discovery failed at ${r.path} (url=${curUrl})`);
    } catch (err) {
      report.failures.push(`Error visiting ${r.path}: ${err instanceof Error ? err.message : String(err)}`);
      report.publicDiscovery.push({ path: r.path, ok: false, error: String(err) });
    } finally {
      if (r.canvasOrIframe) await safeClose(routePage, 1500);
    }
  }

  if (tracker.http5xx.length > 0 || tracker.assetErrors.length > 0) {
    report.failures.push(
      ...tracker.http5xx.map((x) => `HTTP 5xx: ${x}`),
      ...tracker.assetErrors.map((x) => `Asset 4xx/5xx: ${x}`),
    );
  }
  await safeClose(ctx, 2000);
}

// ── PHASE B: Authenticated Runtime 3D Visual & Health Telemetry Verification ────
const username = (process.env.TRC_E2E_USERNAME || process.env.DANFO_E2E_USERNAME || "").trim().replace(/^@/, "");
const email =
  process.env.TRC_E2E_EMAIL ||
  process.env.DANFO_E2E_EMAIL ||
  (username ? `${username.toLowerCase()}@members.theremnantclan.local` : "");
const password = process.env.TRC_E2E_PASSWORD || process.env.DANFO_E2E_PASSWORD || "";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

if ((PHASE_MODE === "all" || PHASE_MODE.startsWith("auth")) && email && password && supabaseUrl && anonKey) {
  const wantDanfo = PHASE_MODE === "all" || PHASE_MODE === "auth" || PHASE_MODE === "auth-danfo";
  const wantArena = PHASE_MODE === "all" || PHASE_MODE === "auth" || PHASE_MODE === "auth-arena";
  const wantRest = PHASE_MODE === "all" || PHASE_MODE === "auth" || PHASE_MODE === "auth-rest";
  logStep(`Signing in E2E account (${username || email})...`);
  const sb = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authErr } = await sb.auth.signInWithPassword({ email, password });
  if (authErr || !auth.session) {
    report.failures.push(`Supabase E2E sign-in failed: ${authErr?.message || "no session"}`);
  } else {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    const storageKey = `sb-${projectRef}-auth-token`;
    const encoded = `base64-${stringToBase64URL(JSON.stringify(auth.session))}`;
    const chunks = createChunksEncoded(storageKey, encoded);
    const domain = new URL(BASE).hostname;

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies(
      chunks.map((chunk) => ({
        name: chunk.name,
        value: chunk.value,
        domain,
        path: "/",
        httpOnly: false,
        secure: false,
        sameSite: "Lax",
      })),
    );
    const tracker = { pageErrors: [], http5xx: [], assetErrors: [] };

    const withIsolatedPage = async (fn) => {
      const p = await ctx.newPage();
      await attachErrorCollectors(p, tracker);
      try {
        await fn(p);
      } finally {
        await safeClose(p, 1500);
      }
    };

    // 1) TRC Danfo runtime scene (?autostart=1 into live Lagos street + Dealership Showroom Korope/Danfo)
    if (wantDanfo) {
      logStep("Auth 1/6: TRC Danfo 3D runtime...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/danfo`, { waitUntil: "domcontentloaded", timeout: 60_000 });
          logStep("Auth 1a: waiting for Danfo Title or Start CTA...");
          await page
            .waitForFunction(() => Boolean(document.querySelector(".trc-danfo-root")), { timeout: 25_000 })
            .catch(() => {});

          const careerBtn = page.getByRole("button", { name: /^(Continue Career|Start Career)$/i }).first();
          const spectateBtn = page.getByRole("button", { name: /^Spectate Lagos$/i }).first();
          const buyKekeBtn = page.getByRole("button", { name: /Enter Lagos & Buy First Keke/i }).first();

          for (let attempt = 0; attempt < 8; attempt += 1) {
            const curPhase = await page
              .evaluate(() => document.querySelector(".trc-danfo-root")?.getAttribute("data-phase") ?? "")
              .catch(() => "");
            if (curPhase === "playing") break;
            if (curPhase === "character_setup" && (await buyKekeBtn.isVisible().catch(() => false))) {
              await buyKekeBtn.click({ force: true }).catch(() => {});
            } else if (await careerBtn.isVisible().catch(() => false)) {
              await careerBtn.click({ force: true }).catch(() => {});
            } else if (attempt >= 5 && (await spectateBtn.isVisible().catch(() => false))) {
              await spectateBtn.click({ force: true }).catch(() => {});
            }
            await page.waitForTimeout(1200);
          }

          await page
            .waitForFunction(
              () => {
                const ph = document.querySelector(".trc-danfo-root")?.getAttribute("data-phase");
                return ph === "playing" || ph === "spectating";
              },
              { timeout: 15_000 },
            )
            .catch(() => {});

          // Close Operations Hub modal if Start Career auto-opened it, so street view is unobstructed
          const closeHubBtn = page.getByRole("button", { name: /^Close Operations Hub$/i }).first();
          await closeHubBtn.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
          if (await closeHubBtn.isVisible().catch(() => false)) {
            await closeHubBtn.click().catch(() => {});
            await page.waitForTimeout(600);
          } else {
            await page.keyboard.press("Escape").catch(() => {});
          }

          await page
            .waitForFunction(
              () => {
                const list = window.__TRC_ASSET_HEALTH__?.getForGame("trc-danfo") ?? [];
                const hasKorope = list.some((r) => r.assetId.includes("korope") && r.status === "loaded");
                const hasDanfo = list.some((r) => r.assetId.includes("danfo") && r.status === "loaded");
                const hasRig = list.some((r) => (r.skinnedMeshCount > 0 || r.boneCount >= 20) && r.status === "loaded");
                return hasKorope && hasDanfo && hasRig;
              },
              { timeout: 45_000 },
            )
            .catch(() => {});
          await page.waitForTimeout(2500);
          logStep("Auth 1b: capturing 16a street...");
          const streetShot = await snap(page, "16a-danfo-street-runtime");

          // Open Automobile Shop [G] and visit Ojota dealership lot to frame Yellow Danfo + White Korope pedestals + pedestrians
          await page.keyboard.press("KeyG").catch(() => {});
          await page.waitForTimeout(1200);
          const visitBtn = page.getByRole("button", { name: /Visit Lot/i }).first();
          let lotShot = null;
          if (await visitBtn.isVisible().catch(() => false)) {
            await visitBtn.click().catch(() => {});
            await page.waitForTimeout(4500);
            logStep("Auth 1c: capturing 16b Korope/Danfo showroom lot...");
            lotShot = await snap(page, "16b-danfo-korope-showroom");
          }

          const danfoHealth = await page
            .evaluate(() => window.__TRC_ASSET_HEALTH__?.getForGame("trc-danfo") ?? [])
            .catch(() => []);
          const failedMandatory = danfoHealth.filter((r) => r.required && r.status === "failed");
          report.runtimeAssets.push({
            game: "trc-danfo",
            totalTelemetry: danfoHealth.length,
            loaded: danfoHealth.filter((r) => r.status === "loaded").length,
            failedMandatory: failedMandatory.length,
            hasKorope: danfoHealth.some((r) => r.assetId.includes("korope") && r.status === "loaded"),
            hasDanfo: danfoHealth.some((r) => r.assetId.includes("danfo") && r.status === "loaded"),
            hasKeke: danfoHealth.some((r) => r.assetId.includes("keke") && r.status === "loaded"),
            hasRiggedPeds: danfoHealth.some((r) => (r.skinnedMeshCount > 0 || r.boneCount >= 20) && r.status === "loaded"),
            metricsSample: danfoHealth.slice(0, 20).map((r) => ({
              id: r.assetId,
              status: r.status,
              url: r.actualUrl || r.expectedUrl,
              meshes: r.meshCount,
              skinned: r.skinnedMeshCount,
              bones: r.boneCount,
              bounds: r.boundingBox,
              fallback: r.fallbackUsed,
            })),
            streetShot,
            lotShot,
          });
          if (failedMandatory.length > 0) {
            report.failures.push(`trc-danfo mandatory asset failures: ${JSON.stringify(failedMandatory)}`);
          }
        } catch (err) {
          report.failures.push(`Danfo runtime error: ${String(err)}`);
        }
      });
    }

    // 2) Penalty Clash 3D shootout, Drop Zone 3D, and Chase practice stage (live matches under dev rehearsal or seeded arena storage)
    if (wantArena) {
      logStep("Auth 2/6: Penalty Clash 3D via /penalty-clash -> match room...");
      await withIsolatedPage(async (page) => {
        try {
          const pcConsole = [];
          const pcAssetHttp = [];
          page.on("console", (m) => {
            if (m.type() === "error" || m.text().includes("Penalty") || m.text().includes("AssetHealth") || m.text().includes("FBX")) {
              pcConsole.push(`[${m.type()}] ${m.text().slice(0, 200)}`);
            }
          });
          page.on("response", (res) => {
            if (res.url().includes("/assets/")) {
              pcAssetHttp.push(`${res.status()} ${new URL(res.url()).pathname}`);
            }
          });
          await page.goto(`${BASE}/penalty-clash`, { waitUntil: "domcontentloaded", timeout: 60_000 });
          const kickOffBtn = page.getByRole("button", { name: /^Kick off$/i }).first();
          await kickOffBtn.waitFor({ state: "visible", timeout: 45_000 });
          await page.waitForTimeout(800);
          await kickOffBtn.click();
          await page.waitForURL(/\/penalty-clash\/matches\//i, { waitUntil: "commit", timeout: 60_000 });
          await page.waitForSelector(".pcg-penalty-clash-root", { timeout: 60_000 }).catch(() => {});
          logStep("Auth 2a: waiting for 3D Shooter, Goalkeeper & Stadium to mount...");
          await page
            .waitForFunction(
              () => {
                const root = document.querySelector(".pcg-penalty-clash-root");
                return (
                  root?.getAttribute("data-characters-loaded") === "true" ||
                  root?.getAttribute("data-character-load-failed") === "true"
                );
              },
              { timeout: 90_000 },
            )
            .catch(() => {});
          await page.waitForTimeout(3000);
          await page.evaluate(() => document.querySelector(".pcg-penalty-clash-root")?.scrollIntoView({ block: "center" })).catch(() => {});
          await page.waitForTimeout(500);
          logStep("Auth 2b: capturing 17-penalty-clash-3d-runtime...");
          const loadedAttr = await page
            .locator(".pcg-penalty-clash-root")
            .getAttribute("data-characters-loaded")
            .catch(() => null);
          const pcHealth = await page
            .evaluate(() => window.__TRC_ASSET_HEALTH__?.getForGame("trc-penalty-clash") ?? [])
            .catch(() => []);
          const allHealthSummary = await page
            .evaluate(() => window.__TRC_ASSET_HEALTH__?.getSummary?.() ?? null)
            .catch(() => null);
          const shotPath = await snap(page, "17-penalty-clash-3d-runtime");
          const failedMandatory = pcHealth.filter((r) => r.required && r.status === "failed");
          report.runtimeAssets.push({
            game: "trc-penalty-clash",
            url: page.url(),
            charactersLoadedAttr: loadedAttr,
            totalTelemetry: pcHealth.length,
            loaded: pcHealth.filter((r) => r.status === "loaded").length,
            failedMandatory: failedMandatory.length,
            allHealthSummary,
            assetHttpCount: pcAssetHttp.length,
            assetHttpSample: pcAssetHttp.slice(0, 15),
            consoleErrors: pcConsole.slice(0, 10),
            metricsSample: pcHealth.map((r) => ({
              id: r.assetId,
              status: r.status,
              meshes: r.meshCount,
              skinned: r.skinnedMeshCount,
              bones: r.boneCount,
              clips: r.animationClips?.length ?? 0,
            })),
            shotPath,
          });
          if (failedMandatory.length > 0) {
            report.failures.push(`trc-penalty-clash mandatory asset failures: ${JSON.stringify(failedMandatory)}`);
          }
        } catch (err) {
          report.failures.push(`Penalty Clash runtime error: ${String(err)}`);
        }
      });

      // 4) Drop Zone 3D via /arena/drop-zone -> Play against computer
      logStep("Auth 4/6: Drop Zone 3D via /arena/drop-zone...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/arena/drop-zone`, { waitUntil: "domcontentloaded", timeout: 60_000 });
          const dzBtn = page.getByRole("button", { name: /Play against computer/i }).first();
          await dzBtn.waitFor({ state: "visible", timeout: 45_000 });
          await page.waitForTimeout(800);
          await dzBtn.click();
          await page.waitForURL(/\/arena\/[0-9a-f-]{8,}/i, { waitUntil: "commit", timeout: 60_000 });
          await page
            .waitForFunction(
              () => document.querySelectorAll(".animate-pulse").length === 0 && document.querySelectorAll("canvas").length > 0,
              { timeout: 55_000 },
            )
            .catch(() => {});
          await page.waitForTimeout(3500);
          await page.evaluate(() => document.querySelector("canvas")?.scrollIntoView({ block: "center" })).catch(() => {});
          await page.waitForTimeout(500);
          logStep("Auth 4b: capturing 20-drop-zone-3d-stage...");
          const dzShot = await snap(page, "20-drop-zone-3d-stage");
          report.runtimeAssets.push({ game: "drop-zone", url: page.url(), shotPath: dzShot });
        } catch (err) {
          report.failures.push(`Drop Zone runtime error: ${String(err)}`);
        }
      });

      // 5) Chase Stage via /chase -> Unranked Solo Practice
      logStep("Auth 5b/6: Chase practice stage via /chase...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/chase`, { waitUntil: "domcontentloaded", timeout: 60_000 });
          const chaseBtn = page.getByRole("button", { name: /Unranked Solo Practice/i }).first();
          await chaseBtn.waitFor({ state: "visible", timeout: 45_000 });
          await page.waitForTimeout(800);
          await chaseBtn.click();
          await page.waitForURL(/\/arena\/[0-9a-f-]{8,}/i, { waitUntil: "commit", timeout: 60_000 });
          await page
            .waitForFunction(() => document.querySelectorAll(".animate-pulse").length === 0, { timeout: 55_000 })
            .catch(() => {});
          await page.waitForTimeout(3500);
          logStep("Auth 5c: capturing 21-chase-practice-stage...");
          const chaseShot = await snap(page, "21-chase-practice-stage");
          report.runtimeAssets.push({ game: "trc-chase", url: page.url(), shotPath: chaseShot });
        } catch (err) {
          report.failures.push(`Chase runtime error: ${String(err)}`);
        }
      });
    }

    // 3, 5, 6) JAPA + Chase + Admin Desks + Connections + Ludo 3D canvas finish
    if (wantRest) {
      logStep("Auth 3/6: JAPA (18+ gate or 3D world)...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/japa`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          await page.waitForTimeout(5000);
          const ageGateVisible = await page.getByText(/18\+|Confirm your date of birth/i).first().isVisible().catch(() => false);
          if (!ageGateVisible) {
            await page
              .waitForFunction(
                () => (window.__TRC_ASSET_HEALTH__?.getForGame("japa") ?? []).length >= 3,
                { timeout: 25_000 },
              )
              .catch(() => {});
            await page.waitForTimeout(4000);
          }
          const japaHealth = await page
            .evaluate(() => window.__TRC_ASSET_HEALTH__?.getForGame("japa") ?? [])
            .catch(() => []);
          const shotPath = await snap(page, "18-japa-auth-or-runtime");
          report.runtimeAssets.push({
            game: "japa",
            ageGateEnforced: ageGateVisible,
            totalTelemetry: japaHealth.length,
            loaded: japaHealth.filter((r) => r.status === "loaded").length,
            failedMandatory: japaHealth.filter((r) => r.required && r.status === "failed").length,
            metricsSample: japaHealth.slice(0, 15).map((r) => ({
              id: r.assetId,
              status: r.status,
              url: r.actualUrl || r.expectedUrl,
              meshes: r.meshCount,
              skinned: r.skinnedMeshCount,
              bones: r.boneCount,
            })),
            shotPath,
          });
        } catch (err) {
          report.failures.push(`JAPA runtime error: ${String(err)}`);
        }
      });

      logStep("Auth 5/6: Ludo 3D Godot, Chase & Admin Desks...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/ludo/computer`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          await page
            .waitForFunction(() => !document.body.innerText.includes("Loading TRC Ludo 3D"), { timeout: 80_000 })
            .catch(() => {});
          await page.waitForTimeout(5000);
          const ludoShot = await snap(page, "07b-ludo-3d-board");
          report.runtimeAssets.push({ game: "trc-ludo-3d", url: page.url(), shotPath: ludoShot });
        } catch (err) {
          logStep(`Ludo note: ${String(err)}`);
        }
      });

      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/admin/asset-health`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          await page.waitForTimeout(2000);
          await snap(page, "22-admin-asset-health");

          await page.goto(`${BASE}/admin/age-attestation`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          await page.waitForTimeout(2000);
          await snap(page, "23-admin-age-attestation");
        } catch (err) {
          logStep(`Admin desk note: ${String(err)}`);
        }
      });

      logStep("Auth 6/6: Connections signed-in...");
      await withIsolatedPage(async (page) => {
        try {
          await page.goto(`${BASE}/connections`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          await page
            .waitForFunction(
              () =>
                document.querySelectorAll(".animate-pulse").length === 0 &&
                /Love|Friends|Nikah|Complete|Blueprint|Public preview|not open yet/i.test(document.body.innerText),
              { timeout: 30_000 },
            )
            .catch(() => {});
          await page.waitForTimeout(1500);
          const connShot = await snap(page, "24-connections-authenticated");
          const hasOnboardingDob = await page.locator('input[type="date"]').isVisible().catch(() => false);
          report.runtimeAssets.push({
            game: "connections",
            url: page.url(),
            hasOnboardingDobPrompt: hasOnboardingDob,
            shotPath: connShot,
          });
        } catch {
          // non-fatal
        }
      });
    }

    if (tracker.http5xx.length > 0 || tracker.assetErrors.length > 0) {
      report.failures.push(
        ...tracker.http5xx.map((x) => `Auth HTTP 5xx: ${x}`),
        ...tracker.assetErrors.map((x) => `Auth Asset 4xx/5xx: ${x}`),
      );
    }
    await safeClose(ctx, 2000);
  }
}

await Promise.race([
  browser.close().catch(() => {}),
  new Promise((resolve) => setTimeout(resolve, 3500)),
]);
logStep("Completed browser verification.");

if (SCREENSHOT_DIR) {
  fs.writeFileSync(
    path.join(SCREENSHOT_DIR, `browser-verification-${PHASE_MODE}.json`),
    JSON.stringify(report, null, 2),
  );
}
console.log(JSON.stringify(report, null, 2));
process.exit(report.failures.length > 0 ? 1 : 0);
