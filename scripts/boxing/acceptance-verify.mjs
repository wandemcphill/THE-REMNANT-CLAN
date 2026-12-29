/**
 * TRC Boxing — Comprehensive Production Acceptance, Performance & Visual Audit Harness
 *
 * Runs against the actual production Next.js server (`next start -p 3099`) using real
 * Microsoft Edge WebGL (attempts hardware ANGLE D3D11 first; records exact UNMASKED_RENDERER_WEBGL
 * and falls back honestly only if hardware GPU initialization fails).
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.TRC_BASE_URL || "http://127.0.0.1:3099").replace(/\/$/, "");
const OUT_DIR = path.resolve(process.env.TRC_ACCEPT_DIR || "docs/visual-evidence/trc-boxing/acceptance");
const MODE = process.env.TRC_ACCEPT_MODE || "all"; // all | gpu_check | perf | anims | cams | mobile | tier_switch | combat
const BOXING_URL = `${BASE}/games/boxing/exhibition${MODE === "combat" ? "?trc_accept=1" : ""}`;
fs.mkdirSync(OUT_DIR, { recursive: true });

const EDGE_PATH = [
  process.env.EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].find((p) => p && fs.existsSync(p));

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error(`Server not reachable at ${url}`);
}

async function launchBrowser(forceSoftware = false) {
  const baseArgs = ["--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"];
  const args = forceSoftware
    ? [...baseArgs, "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    : [...baseArgs, "--use-gl=angle", "--use-angle=d3d11", "--enable-gpu-rasterization"];
  return chromium.launch({
    ...(EDGE_PATH ? { executablePath: EDGE_PATH } : {}),
    headless: true,
    args,
  });
}

async function getGpuInfo(page) {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid="boxing-webgl-canvas"]');
    if (!c) return { found: false };
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return { found: true, gl: null };
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      found: true,
      version: gl.getParameter(gl.VERSION),
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      canvasW: c.width,
      canvasH: c.height,
      clientW: c.clientWidth,
      clientH: c.clientHeight,
      dpr: window.devicePixelRatio,
    };
  });
}

async function waitLoaded(page, timeoutMs = 60000) {
  await page.waitForSelector('[data-testid="boxing-webgl-canvas"]', { timeout: timeoutMs });
  await page.waitForFunction(
    () => !document.body.innerText.includes("Loading fighters"),
    undefined,
    { timeout: timeoutMs },
  );
}

/**
 * Sample frame timings directly via requestAnimationFrame over `durationMs`
 * while driving an active boxing workload (movement + punches + slips + guard).
 */
async function sampleWorkload(page, { durationMs = 7000, startCombat = true }) {
  if (startCombat) {
    await page.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2000 }).catch(() => {});
  }
  await page.evaluate(() => {
    const w = window;
    w.__ACCEPT_FRAMES__ = [];
    w.__ACCEPT_STOP__ = false;
    let last = performance.now();
    const tick = (now) => {
      if (w.__ACCEPT_STOP__) return;
      const dt = now - last;
      last = now;
      if (dt > 0 && dt < 2000) w.__ACCEPT_FRAMES__.push(dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  // Drive identical repeatable gameplay workload
  const steps = Math.max(1, Math.floor(durationMs / 450));
  const keys = ["KeyJ", "KeyK", "KeyL", "KeyI", "KeyU", "KeyB", "KeyQ", "KeyE", "ShiftLeft"];
  for (let i = 0; i < steps; i++) {
    if (i % 4 === 0) await page.keyboard.down("KeyW").catch(() => {});
    if (i % 4 === 1) {
      await page.keyboard.up("KeyW").catch(() => {});
      await page.keyboard.down("KeyD").catch(() => {});
    }
    if (i % 4 === 2) {
      await page.keyboard.up("KeyD").catch(() => {});
      await page.keyboard.down("KeyA").catch(() => {});
    }
    if (i % 4 === 3) {
      await page.keyboard.up("KeyA").catch(() => {});
    }
    await page.keyboard.press(keys[i % keys.length]).catch(() => {});
    await page.waitForTimeout(450);
  }
  for (const k of ["KeyW", "KeyA", "KeyS", "KeyD", "Space"]) {
    await page.keyboard.up(k).catch(() => {});
  }

  return page.evaluate(() => {
    const w = window;
    w.__ACCEPT_STOP__ = true;
    const raw = w.__ACCEPT_FRAMES__ || [];
    // Skip first 2 warmup frames if any
    const frames = raw.length > 5 ? raw.slice(2) : raw;
    const sum = frames.reduce((a, b) => a + b, 0);
    const sorted = [...frames].sort((a, b) => a - b);
    const avgMs = frames.length ? sum / frames.length : 0;
    const p95Ms = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0;
    const p99Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] : 0;
    const maxMs = sorted.length ? sorted[sorted.length - 1] : 0;
    const mem = performance && performance.memory
      ? {
          usedHeapMb: +(performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1),
          totalHeapMb: +(performance.memory.totalJSHeapSize / (1024 * 1024)).toFixed(1),
          heapLimitMb: +(performance.memory.jsHeapSizeLimit / (1024 * 1024)).toFixed(1),
        }
      : null;
    return {
      frameSamples: frames.length,
      totalSampledMs: +sum.toFixed(0),
      avgFps: avgMs > 0 ? +(1000 / avgMs).toFixed(1) : 0,
      minFps: maxMs > 0 ? +(1000 / maxMs).toFixed(1) : 0,
      onePercentLowFps: p99Ms > 0 ? +(1000 / p99Ms).toFixed(1) : 0,
      avgFrameTimeMs: +avgMs.toFixed(2),
      p95FrameTimeMs: +p95Ms.toFixed(2),
      maxFrameTimeMs: +maxMs.toFixed(2),
      enginePerf: w.__TRC_BOXING_PERF__ || null,
      memory: mem,
    };
  });
}

await waitForServer(BOXING_URL);

const forceSoftwareAtLaunch = process.env.TRC_ACCEPT_FORCE_SOFTWARE === "1";
let browser = await launchBrowser(forceSoftwareAtLaunch);
let usedSoftware = forceSoftwareAtLaunch;

try {
  // Probe whether hardware D3D11 WebGL initialized properly
  const probeCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const probePage = await probeCtx.newPage();
  await probePage.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  try {
    await waitLoaded(probePage, 45000);
  } catch {
    await browser.close();
    browser = await launchBrowser(true);
    usedSoftware = true;
  }
  let gpuInfo = null;
  if (!usedSoftware) {
    gpuInfo = await getGpuInfo(probePage);
    if (!gpuInfo.found || !gpuInfo.renderer) {
      await browser.close();
      browser = await launchBrowser(true);
      usedSoftware = true;
    }
  }
  await probeCtx.close();

  const report = {
    capturedAt: new Date().toISOString(),
    baseUrl: BASE,
    browserVersion: browser.version(),
    usedSoftwareFallback: usedSoftware,
    gpuInfo,
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    assetErrors: [],
    perfByTier: {},
    tierSwitchCheck: {},
    mobile: {},
    gestures: {},
    screenshots: [],
    combat: null,
  };

  if (MODE === "all" || MODE === "gpu_check") {
    console.log("GPU_PROBE:", JSON.stringify({ browserVersion: report.browserVersion, usedSoftware, gpuInfo }));
  }

  // ── Live engine acceptance: actual keyboard input, glove contact, CPU reactions ──
  if (MODE === "combat") {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") report.consoleErrors.push(`[combat] ${m.text()}`);
    });
    page.on("pageerror", (e) => report.pageErrors.push(`[combat] ${e.message}`));
    page.on("response", (r) => {
      if (r.status() >= 400 && /\/assets\/boxing\//.test(r.url())) {
        report.assetErrors.push(`${r.status()} ${r.url()}`);
      }
    });

    await page.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitLoaded(page, 60000);
    const readSnapshot = () =>
      page.evaluate(() => window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.() ?? null);
    try {
      await page.waitForFunction(
        () => window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.cpu?.fightingStyle === "slugger",
        undefined,
        { timeout: 60000 },
      );
    } catch {
      const bootState = await page.evaluate(() => ({
        bridgeInstalled: typeof window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot === "function",
        renderState: window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null,
        bodyText: document.body.innerText.slice(0, 2400),
        visibility: document.visibilityState,
        hasFocus: document.hasFocus(),
      }));
      throw new Error(`Exhibition engine did not become ready for live combat acceptance: ${JSON.stringify(bootState)}`);
    }
    const initial = await readSnapshot();
    if (!initial) throw new Error("Live combat diagnostic bridge returned no engine snapshot after ready wait");

    const startButton = page.getByRole("button", { name: /Touch Gloves/i });
    // Trigger the same React button handler without Playwright's pointer/stability
    // checks. In SwiftShader, an animated WebGL surface can stall hit-testing
    // even while the button remains visible and enabled.
    await startButton.evaluate((button) => button.click());
    try {
      await page.waitForFunction(
        () => window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.phase === "fighting",
        undefined,
        { timeout: 8000 },
      );
    } catch {
      const bootState = await page.evaluate(() => ({
        snapshot: window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.() ?? null,
        renderState: window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null,
        visibility: document.visibilityState,
        hasFocus: document.hasFocus(),
        now: performance.now(),
      }));
      throw new Error(`Exhibition did not enter fighting phase after Touch Gloves click: ${JSON.stringify(bootState)}`);
    }
    await page.waitForTimeout(1600);
    const afterCpuApproach = await readSnapshot();

    // Close to practical glove range using the same forward control a player
    // uses, then keep advancing through the punch sequence so both hands get
    // an honest chance to make contact against the moving opponent.
    await page.keyboard.down("KeyW");
    try {
      await page.waitForFunction(
        () => {
          const snapshot = window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.();
          return Boolean(snapshot && snapshot.fighterDistance <= 0.98);
        },
        undefined,
        { timeout: 7000, polling: 120 },
      );
    } catch {
      throw new Error(
        `Player could not close to glove range for the hand-contact test: ${JSON.stringify(await readSnapshot())}`,
      );
    }

    const playerActions = [
      { key: "KeyN", action: "body_hook_right", state: "attack_body_right", hand: "right", targetZone: "ribs_right" },
      { key: "KeyJ", action: "jab", state: "attack_jab", hand: "left", targetZone: "face_left" },
      { key: "KeyK", action: "cross", state: "attack_cross", hand: "right", targetZone: "face_right" },
      { key: "KeyL", action: "hook_left", state: "attack_hook_left", hand: "left", targetZone: "face_left" },
      { key: "KeyI", action: "hook_right", state: "attack_hook_right", hand: "right", targetZone: "face_right" },
      { key: "KeyY", action: "uppercut_left", state: "attack_uppercut_left", hand: "left", targetZone: "face_left" },
      { key: "KeyU", action: "uppercut_right", state: "attack_uppercut_right", hand: "right", targetZone: "solar_plexus" },
      { key: "KeyB", action: "body_hook_left", state: "attack_body_left", hand: "left", targetZone: "ribs_left" },
    ];
    const playerActionResults = [];

    for (const step of playerActions) {
      // The production UI lets fighters choose an anatomical target. Mirror
      // that real action here: rear cross/hooks target the opposite side, and
      // the imported right uppercut is authored for the body.
      await page.evaluate((zone) => {
        window.__TRC_BOXING_ACCEPTANCE__?.setTargetZone(zone);
      }, step.targetZone);
      try {
        await page.waitForFunction(
          () => window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.player?.inputReady === true,
          undefined,
          { timeout: 20000, polling: 350 },
        );
      } catch {
        const recoverySnapshot = await readSnapshot();
        throw new Error(
          `Player did not return to an input-ready recovery state before ${step.action}; ` +
          `snapshot=${JSON.stringify(recoverySnapshot)}, ` +
          `renderState=${JSON.stringify(await page.evaluate(() => window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null))}`,
        );
      }
      const snapshot = await readSnapshot();
      const cursor = Math.max(0, ...snapshot.events.map((event) => event.id));
      let started = null;
      for (let attempt = 0; attempt < 2 && !started; attempt++) {
        await page.keyboard.press(step.key);
        try {
          const handle = await page.waitForFunction(
            ({ cursor, action }) => {
              const events = window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.events ?? [];
              return events.find((event) =>
                event.id > cursor &&
                event.type === "strike_started" &&
                event.actorSide === "player" &&
                event.action === action,
              ) ?? false;
            },
            { cursor, action: step.action },
            { timeout: 2600 },
          );
          started = await handle.jsonValue();
        } catch {
          await page.waitForTimeout(420);
        }
      }
      if (!started) {
        throw new Error(`Live keyboard input ${step.key} did not start player action ${step.action}`);
      }

      let terminalEvent = null;
      try {
        const handle = await page.waitForFunction(
          ({ startId, attackState }) => {
            const events = window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.events ?? [];
            return events.find((event) =>
              event.id > startId &&
              event.actorSide === "player" &&
              event.attackState === attackState &&
              (event.type === "strike_resolved" || event.type === "strike_interrupted"),
            ) ?? false;
          },
          { startId: started.id, attackState: step.state },
          // The software-only WebGL runner advances the 3D simulation
          // slower than wall-clock time; leave enough margin for the impact tick.
          { timeout: 25000, polling: 350 },
        );
        terminalEvent = await handle.jsonValue();
      } catch {
        const latest = await readSnapshot();
        throw new Error(
          `Player ${step.action} started but no terminal strike event was recorded; ` +
          `phase=${latest.phase}, simTime=${latest.simTimeSec}, updateTicks=${latest.updateTickCount}, hitStop=${latest.hitStopRemainingSec}, ` +
          `renderState=${JSON.stringify(await page.evaluate(() => window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null))}, ` +
          `visibility=${JSON.stringify(await page.evaluate(() => ({ state: document.visibilityState, hasFocus: document.hasFocus(), now: performance.now() })))}, ` +
          `player=${JSON.stringify(latest.player)}, cpu=${JSON.stringify(latest.cpu)}, ` +
          `pending=${JSON.stringify(latest.pendingStrikes)}, recentEvents=${JSON.stringify(latest.events.slice(-20))}, ` +
          `pageErrors=${JSON.stringify(report.pageErrors.slice(-8))}, consoleErrors=${JSON.stringify(report.consoleErrors.slice(-8))}`,
        );
      }

      if (started.physicalArm !== step.hand) {
        throw new Error(
          `Player ${step.action} used ${started.physicalArm}; expected ${step.hand} glove`,
        );
      }
      playerActionResults.push({
        action: step.action,
        physicalArm: started.physicalArm,
        clipName: started.clipName,
        resolution: terminalEvent.type === "strike_interrupted" ? "interrupted" : terminalEvent.result,
        interruptionReason: terminalEvent.interruptionReason ?? null,
        interruptedBySide: terminalEvent.interruptedBySide ?? null,
        contactDistance: terminalEvent.contactDistance ?? null,
        fighterDistance: terminalEvent.fighterDistance ?? null,
      });
      await page.waitForTimeout(180);
    }
    await page.keyboard.up("KeyW");

    // Space is face guard; C is body guard. C must not also invoke
    // lean-back, because an evasion would make the CPU punch miss instead
    // of proving that the held guard absorbed it.
    await page.waitForTimeout(350);
    const beforeGuardEvents = await readSnapshot();
    const guardCursor = Math.max(0, ...beforeGuardEvents.events.map((event) => event.id));
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyC");
    // Move forward using the same W control a player uses while guarding.
    // The fight has ranged to roughly 1.1m after the eight-punch sequence;
    // advancing during the held guard brings the gloves into actual collider
    // range without replacing the face/body defence input.
    await page.keyboard.down("KeyW");
    // Wait on the actual combat outcome, not a fixed wall-clock delay. Under
    // SwiftShader the render loop may advance game time much more slowly than
    // the Playwright runner's timer, so a short fixed delay can end before the
    // already-pending CPU strike reaches impact.
    try {
      await page.waitForFunction(
        ({ cursor }) => {
          const events = window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.events ?? [];
          return events.some((event) =>
            event.id > cursor &&
            event.type === "strike_resolved" &&
            event.actorSide === "cpu" &&
            event.result === "blocked",
          );
        },
        { cursor: guardCursor },
        // SwiftShader can advance only a fraction of a game-second per
        // several wall-clock seconds. Keep both guards held until the actual
        // CPU strike resolves; do not release while a valid incoming punch is
        // still pending just because the browser render loop is slow.
        { timeout: 45000, polling: 350 },
      );
    } catch {
      // Keep the keys held and capture the state below; the failure report will
      // distinguish an unregistered guard from a stalled/slow simulation.
    }
    const heldGuardSnapshot = await readSnapshot();
    await page.keyboard.up("KeyW");
    await page.keyboard.up("Space");
    await page.keyboard.up("KeyC");
    // Release every input through the engine as well as the browser keys. This
    // also asserts the body-guard zones did not latch through key-up/focus changes.
    await page.evaluate(() => {
      const acceptance = window.__TRC_BOXING_ACCEPTANCE__;
      acceptance?.clearInputState();
      acceptance?.setDefenseAssist(false);
      // Keep the post-guard target stationary so this phase measures CPU
      // range closing and real glove contact, not the player's optional
      // automatic spacing/strafe assistance moving them away.
      acceptance?.setMovementAssist(false);
    });
    const afterGuard = await readSnapshot();
    if (
      afterGuard.player.headGuardHeld ||
      afterGuard.player.guardZones.length > 0 ||
      afterGuard.player.skillGuardZone !== null ||
      afterGuard.player.skillGuardActive
    ) {
      throw new Error(
        "Player guard/parry remained active after explicit input reset: " +
        JSON.stringify({ player: afterGuard.player, renderState: await page.evaluate(
          () => window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null,
        ) }),
      );
    }
    const postGuardCursor = Math.max(0, ...afterGuard.events.map((event) => event.id));

    // With both manual guards released, the CPU must demonstrate an actual
    // unblocked scoring contact, not merely animate attacks or block the player.
    let cpuLandedAfterGuard = false;
    try {
      await page.waitForFunction(
        ({ cursor }) => {
          const events = window.__TRC_BOXING_ACCEPTANCE__?.getSnapshot?.()?.events ?? [];
          return events.some((event) =>
            event.id > cursor &&
            event.type === "strike_resolved" &&
            event.actorSide === "cpu" &&
            (event.result === "hit" || event.result === "knockdown"),
          );
        },
        { cursor: postGuardCursor },
        // Software WebGL throttles the live simulation substantially. Allow
        // enough wall-clock time for CPU recovery, repositioning, a fresh
        // decision and an actual scoring contact after the guard-reset cursor.
        { timeout: 45000, polling: 250 },
      );
      cpuLandedAfterGuard = true;
    } catch {
      // Capture the complete live state below so a failed offensive acceptance
      // explains whether the CPU was out of range, evaded, blocked or stalled.
    }
    const finalSnapshot = await readSnapshot();

    const allEvents = finalSnapshot.events;
    const playerStarts = allEvents.filter((event) =>
      event.type === "strike_started" && event.actorSide === "player",
    );
    const cpuStarts = allEvents.filter((event) =>
      event.type === "strike_started" && event.actorSide === "cpu",
    );
    const cpuDefense = allEvents.filter((event) => event.type === "cpu_defense");
    const resolutions = allEvents.filter((event) => event.type === "strike_resolved");
    const blockedAfterGuard = resolutions.filter((event) =>
      event.id > guardCursor && event.result === "blocked",
    );
    const actualContacts = resolutions.filter((event) =>
      event.result === "hit" || event.result === "blocked" || event.result === "knockdown",
    );
    const playerHands = [...new Set(playerStarts.map((event) => event.physicalArm))];
    const cpuHands = [...new Set(cpuStarts.map((event) => event.physicalArm))];
    const playerContactHands = [...new Set(resolutions
      .filter((event) => event.actorSide === "player" &&
        (event.result === "hit" || event.result === "blocked" || event.result === "knockdown"))
      .map((event) => event.physicalArm))];
    const cpuHitsAfterGuard = resolutions.filter((event) =>
      event.id > postGuardCursor &&
      event.actorSide === "cpu" &&
      (event.result === "hit" || event.result === "knockdown"),
    );
    const cpuMovement = Math.hypot(
      finalSnapshot.cpu.position[0] - initial.cpu.position[0],
      finalSnapshot.cpu.position[2] - initial.cpu.position[2],
    );

    const combat = {
      initial: {
        phase: initial.phase,
        distance: initial.fighterDistance,
        playerPosition: initial.player.position,
        cpuPosition: initial.cpu.position,
      },
      afterCpuApproach: {
        distance: afterCpuApproach.fighterDistance,
        cpuPosition: afterCpuApproach.cpu.position,
        cpuFootworkIntent: afterCpuApproach.cpu.lastFootworkIntent,
      },
      playerActions: playerActionResults,
      playerHands,
      playerContactHands,
      cpuHitsAfterGuard,
      cpuActions: cpuStarts.map((event) => ({
        action: event.action,
        physicalArm: event.physicalArm,
        clipName: event.clipName,
      })),
      cpuHands,
      cpuDefence: cpuDefense.map((event) => ({
        action: event.action,
        incomingAttackState: event.incomingAttackState,
        targetZone: event.targetZone,
      })),
      resolutions: resolutions.map((event) => ({
        actorSide: event.actorSide,
        attackState: event.attackState,
        physicalArm: event.physicalArm,
        targetZone: event.targetZone,
        result: event.result,
        contactDistance: event.contactDistance ?? null,
      })),
      blockedAfterGuard,
      guardStateWhileHeld: {
        playerHeadGuardHeld: heldGuardSnapshot.player.headGuardHeld,
        playerBodyGuardZones: heldGuardSnapshot.player.guardZones,
        playerDistanceToCpu: heldGuardSnapshot.fighterDistance,
        pendingIncomingCpuStrikes: heldGuardSnapshot.pendingStrikes.filter((strike) => strike.attackerSide === "cpu"),
      },
      guardEventsAfterHold: afterGuard.events.filter((event) => event.id > guardCursor),
      actualContactCount: actualContacts.length,
      cpuMovementDistance: Number(cpuMovement.toFixed(3)),
      final: {
        phase: finalSnapshot.phase,
        simTimeSec: finalSnapshot.simTimeSec,
        updateTickCount: finalSnapshot.updateTickCount,
        fighterDistance: finalSnapshot.fighterDistance,
        playerGuardZones: finalSnapshot.player.guardZones,
        playerHeadGuardHeld: finalSnapshot.player.headGuardHeld,
        cpuPosition: finalSnapshot.cpu.position,
        playerPosition: finalSnapshot.player.position,
        playerHp: finalSnapshot.player.hp,
        cpuHp: finalSnapshot.cpu.hp,
        cpuFootworkIntent: finalSnapshot.cpu.lastFootworkIntent,
        cpuDecisionSequence: finalSnapshot.cpu.aiDecisionSequence,
        playerThrown: finalSnapshot.player.thrown,
        playerLanded: finalSnapshot.player.landed,
        cpuThrown: finalSnapshot.cpu.thrown,
        cpuLanded: finalSnapshot.cpu.landed,
        cpuLandedAfterGuard,
        playerDefenseAssistDisabledForScoringPhase: true,
      playerGuardResetVerified: true,
      },
      allEvents,
    };

    if (!playerHands.includes("left") || !playerHands.includes("right")) {
      throw new Error("Live combat did not demonstrate both player gloves");
    }
    if (!cpuHands.includes("left") || !cpuHands.includes("right")) {
      throw new Error("Live combat did not demonstrate both CPU gloves");
    }
    if (!playerContactHands.includes("left") || !playerContactHands.includes("right")) {
      throw new Error(
        "Both player gloves did not make confirmed hit/block contact: " +
        JSON.stringify({ playerContactHands, playerActions: playerActionResults, resolutions: combat.resolutions }),
      );
    }
    if (!cpuLandedAfterGuard || cpuHitsAfterGuard.length === 0) {
      throw new Error(
        "CPU did not land an unblocked scoring punch after the player released both guards: " +
        JSON.stringify({
          cpuActions: combat.cpuActions,
          cpuHitsAfterGuard,
          postGuardCursor,
          postGuardEvents: allEvents.filter((event) => event.id > postGuardCursor),
          final: combat.final,
          recentEvents: allEvents.slice(-32),
        }),
      );
    }
    if (cpuDefense.length === 0) {
      throw new Error("CPU did not record a defensive reaction to the player's real incoming strikes");
    }
    if (!finalSnapshot.cpu.lastFootworkIntent || cpuMovement < 0.08) {
      throw new Error("CPU did not demonstrate ring-aware repositioning during the live bout");
    }
    if (blockedAfterGuard.length === 0) {
      throw new Error(
        "Held face/body guard did not produce a registered blocked strike; " +
        JSON.stringify({
          guardInputWhileHeld: {
            headGuardHeld: heldGuardSnapshot.player.headGuardHeld,
            bodyGuardZones: heldGuardSnapshot.player.guardZones,
            phase: heldGuardSnapshot.phase,
            simTimeSec: heldGuardSnapshot.simTimeSec,
            updateTickCount: heldGuardSnapshot.updateTickCount,
          },
          renderState: await page.evaluate(() => window.__TRC_BOXING_ACCEPTANCE__?.getRenderState?.() ?? null),
          visibility: await page.evaluate(() => ({ state: document.visibilityState, hasFocus: document.hasFocus(), now: performance.now() })),
          pendingCpuStrikesWhileHeld: heldGuardSnapshot.pendingStrikes.filter((strike) => strike.attackerSide === "cpu"),
          eventsAfterGuardStarted: afterGuard.events.filter((event) => event.id > guardCursor),
          afterGuard: { phase: afterGuard.phase, simTimeSec: afterGuard.simTimeSec, updateTickCount: afterGuard.updateTickCount },
          recentEvents: finalSnapshot.events.slice(-20),
          playerHp: finalSnapshot.player.hp,
          cpuHp: finalSnapshot.cpu.hp,
        }),
      );
    }
    if (actualContacts.length === 0) {
      throw new Error("Live bout produced no confirmed glove-to-anatomy hit or block contacts");
    }

    report.combat = combat;
    const combatShot = path.join(OUT_DIR, "accept_live_combat.png");
    await page.locator('[data-testid="boxing-game-shell"]').screenshot({ path: combatShot });
    report.screenshots.push(combatShot);
    console.log("LIVE_COMBAT_ACCEPTANCE:", JSON.stringify(combat, null, 2));
    await ctx.close();
  }

  // ── 1. Desktop Performance across HIGH, MEDIUM, LOW (1280x720) ─────────────
  if (MODE === "all" || MODE === "perf") {
    for (const tier of ["low", "medium", "high"]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      page.on("console", (m) => {
        if (m.type() === "error") report.consoleErrors.push(`[perf:${tier}] ${m.text()}`);
        if (m.type() === "warning" && m.text().toLowerCase().includes("three")) {
          report.consoleWarnings.push(`[perf:${tier}] ${m.text()}`);
        }
      });
      page.on("pageerror", (e) => report.pageErrors.push(`[perf:${tier}] ${e.message}`));
      page.on("response", (r) => {
        if (r.status() >= 400 && /\/assets\/boxing\//.test(r.url())) {
          report.assetErrors.push(`${r.status()} ${r.url()}`);
        }
      });

      const navStart = Date.now();
      await page.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
      await waitLoaded(page, 60000);
      const initialLoadMs = Date.now() - navStart;

      // Switch to target tier and wait for reload
      const targetBtn = page.locator(`[data-testid="quality-btn-${tier}"]`);
      const switchStart = Date.now();
      await targetBtn.click();
      await page.waitForTimeout(300);
      await waitLoaded(page, 60000);
      const tierLoadMs = Date.now() - switchStart;

      // Let 1.2s settle so shader compile completes, then sample intro + active combat
      await page.waitForTimeout(1200);
      const gpu = await getGpuInfo(page);
      const introPerf = await page.evaluate(() => window.__TRC_BOXING_PERF__ || null);
      const workload = await sampleWorkload(page, { durationMs: 6500, startCombat: true });

      report.perfByTier[tier] = {
        initialNavLoadMs: initialLoadMs,
        tierSwitchLoadMs: tierLoadMs,
        gpuRenderer: gpu.renderer,
        canvasResolution: `${gpu.canvasW}x${gpu.canvasH}`,
        introPerf,
        activeCombatWorkload: workload,
      };
      console.log(`PERF_${tier.toUpperCase()}:`, JSON.stringify(report.perfByTier[tier]));
      await ctx.close();
    }
  }

  // ── 2. Camera Rigs + All Major Fighter Animations + Tier-Switch Integrity ─
  if (MODE === "all" || MODE === "anims" || MODE === "cams" || MODE === "tier_switch") {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") report.consoleErrors.push(`[visual] ${m.text()}`);
    });
    page.on("pageerror", (e) => report.pageErrors.push(`[visual] ${e.message}`));
    page.on("response", (r) => {
      if (r.status() >= 400 && /\/assets\/boxing\//.test(r.url())) {
        report.assetErrors.push(`${r.status()} ${r.url()}`);
      }
    });

    await page.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitLoaded(page, 60000);
    await page.waitForTimeout(150);

    // Screenshot helper (viewport-only clipped to game shell so every pixel is boxing!)
    const snapShell = async (filename) => {
      const shell = page.locator('[data-testid="boxing-game-shell"]');
      const fullPath = path.join(OUT_DIR, filename);
      await shell.scrollIntoViewIfNeeded().catch(() => {});
      await shell.screenshot({ path: fullPath });
      report.screenshots.push(fullPath);
      return fullPath;
    };

    if (MODE === "all" || MODE === "anims") {
      // Intro with robe (captured right after load before 2.4s intro timer finishes!)
      await snapShell("accept_01_intro_robe.png");
      await page.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2500 }).catch(() => {});
      await page.waitForTimeout(450);
      await snapShell("accept_02_idle_guard_stance.png");

      // High guard held
      await page.keyboard.down("Space");
      await page.waitForTimeout(300);
      await snapShell("accept_03_high_guard.png");
      await page.keyboard.up("Space");

      // Step into punching range
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(400);
      await page.keyboard.up("KeyW");

      await page.keyboard.press("KeyJ");
      await page.waitForTimeout(170);
      await snapShell("accept_04_punch_jab.png");
      await page.waitForTimeout(380);

      await page.keyboard.press("KeyK");
      await page.waitForTimeout(185);
      await snapShell("accept_05_punch_cross.png");
      await page.waitForTimeout(400);

      await page.keyboard.press("KeyL");
      await page.waitForTimeout(200);
      await snapShell("accept_06_punch_hook_left.png");
      await page.waitForTimeout(400);

      await page.keyboard.press("KeyU");
      await page.waitForTimeout(210);
      await snapShell("accept_07_punch_uppercut.png");
      await page.waitForTimeout(400);

      await page.keyboard.press("KeyB");
      await page.waitForTimeout(200);
      await snapShell("accept_08_punch_body_hook.png");
      await page.waitForTimeout(400);

      await page.keyboard.press("KeyQ");
      await page.waitForTimeout(150);
      await snapShell("accept_09_defense_slip_left.png");
      await page.waitForTimeout(360);

      await page.keyboard.press("ShiftLeft");
      await page.waitForTimeout(170);
      await snapShell("accept_10_defense_weave.png");
      await page.waitForTimeout(360);

      await page.keyboard.press("KeyC");
      await page.waitForTimeout(150);
      await snapShell("accept_11_defense_lean_back.png");
      await page.waitForTimeout(360);

      await page.keyboard.press("KeyI");
      await page.waitForTimeout(210);
      await snapShell("accept_12_punch_hook_right.png");
      await page.waitForTimeout(300);
    }

    if (MODE === "all" || MODE === "cams") {
      await page.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2000 }).catch(() => {});
      const camSelect = page.locator('select[aria-label="Broadcast Camera Angle"]');
      const rigs = [
        "elevated_broadcast",
        "ringside_left",
        "ringside_right",
        "overhead_tactical",
        "fighter_closeup",
        "corner_cam",
        "entrance_cam",
        "referee_cam",
        "knockdown_cam",
        "victory_cam",
      ];
      for (const rig of rigs) {
        await camSelect.selectOption(rig);
        await page.waitForTimeout(850);
        await snapShell(`accept_cam_${rig}.png`);
      }
      await camSelect.selectOption("auto");
    }

    if (MODE === "all" || MODE === "tier_switch") {
      // Stress test switching High -> Low -> Med -> High (catches disposed-shared-cache bugs!)
      for (const t of ["low", "medium", "high"]) {
        await page.locator(`[data-testid="quality-btn-${t}"]`).click();
        await page.waitForTimeout(250);
        await waitLoaded(page, 60000);
        await page.waitForTimeout(600);
        await page.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 1500 }).catch(() => {});
        await page.keyboard.press("KeyJ").catch(() => {});
        await page.waitForTimeout(300);
        const perf = await page.evaluate(() => window.__TRC_BOXING_PERF__ || null);
        report.tierSwitchCheck[t] = { ok: true, perf };
      }
      await snapShell("accept_tier_switch_back_to_high.png");
    }

    await ctx.close();
  }

  // ── 3. Mobile Portrait (390x844) & Landscape (844x390) + Hybrid Gestures ───
  if (MODE === "all" || MODE === "mobile") {
    // Portrait
    const mpCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const mp = await mpCtx.newPage();
    mp.on("pageerror", (e) => report.pageErrors.push(`[mobile_portrait] ${e.message}`));
    mp.on("console", (m) => {
      if (m.type() === "error") report.consoleErrors.push(`[mobile_portrait] ${m.text()}`);
    });
    await mp.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitLoaded(mp, 60000);
    await mp.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2000 }).catch(() => {});
    await mp.waitForTimeout(900);

    // Test hybrid gestures on canvas viewport (fast crisp drags + waitForFunction within 650ms hint window)
    const vp = mp.locator('[data-testid="boxing-gesture-viewport"]');
    const box = await vp.boundingBox();
    if (box) {
      // Tap left -> JAB
      await mp.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.45);
      const hintJab = await mp
        .waitForFunction(() => document.body.innerText.includes("JAB"), undefined, { timeout: 900 })
        .then(() => true)
        .catch(() => false);
      await mp.waitForTimeout(700);
      // Swipe right -> LEFT HOOK
      await mp.mouse.move(box.x + box.width * 0.28, box.y + box.height * 0.4);
      await mp.mouse.down();
      await mp.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.4, { steps: 2 });
      await mp.mouse.up();
      const hintHook = await mp
        .waitForFunction(() => document.body.innerText.includes("LEFT HOOK"), undefined, { timeout: 900 })
        .then(() => true)
        .catch(() => false);
      await mp.waitForTimeout(700);
      // Swipe up -> UPPERCUT
      await mp.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.62);
      await mp.mouse.down();
      await mp.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.2, { steps: 2 });
      await mp.mouse.up();
      const hintUpper = await mp
        .waitForFunction(() => document.body.innerText.includes("UPPERCUT"), undefined, { timeout: 900 })
        .then(() => true)
        .catch(() => false);
      report.gestures = { hintJab, hintHook, hintUpper };
    }

    const mpShell = mp.locator('[data-testid="boxing-game-shell"]');
    await mpShell.scrollIntoViewIfNeeded().catch(() => {});
    const mpPath = path.join(OUT_DIR, "accept_mobile_portrait_shell.png");
    await mpShell.screenshot({ path: mpPath });
    report.screenshots.push(mpPath);
    // Also capture full viewport (showing fixed MobilePillDock clearance!)
    const mpFullPath = path.join(OUT_DIR, "accept_mobile_portrait_viewport.png");
    await mp.screenshot({ path: mpFullPath, fullPage: false });
    report.screenshots.push(mpFullPath);
    const mpGpu = await getGpuInfo(mp);
    const mpWorkload = await sampleWorkload(mp, { durationMs: 4500, startCombat: false });
    report.mobile.portrait = { viewport: "390x844 (DPR 2)", canvas: `${mpGpu.canvasW}x${mpGpu.canvasH}`, workload: mpWorkload };
    await mpCtx.close();

    // Landscape (844x390)
    const mlCtx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const ml = await mlCtx.newPage();
    ml.on("pageerror", (e) => report.pageErrors.push(`[mobile_landscape] ${e.message}`));
    await ml.goto(BOXING_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitLoaded(ml, 60000);
    await ml.getByRole("button", { name: /Touch Gloves/i }).click({ timeout: 2000 }).catch(() => {});
    await ml.waitForTimeout(900);
    const mlShell = ml.locator('[data-testid="boxing-game-shell"]');
    await mlShell.scrollIntoViewIfNeeded().catch(() => {});
    const mlPath = path.join(OUT_DIR, "accept_mobile_landscape_shell.png");
    await mlShell.screenshot({ path: mlPath });
    report.screenshots.push(mlPath);
    const mlGpu = await getGpuInfo(ml);
    const mlWorkload = await sampleWorkload(ml, { durationMs: 4500, startCombat: false });
    report.mobile.landscape = { viewport: "844x390 (DPR 2)", canvas: `${mlGpu.canvasW}x${mlGpu.canvasH}`, workload: mlWorkload };
    await mlCtx.close();
  }

  const outJson = path.join(OUT_DIR, `acceptance_${MODE}_report.json`);
  fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
  console.log("ACCEPTANCE_REPORT_WRITTEN:", outJson);
  console.log(JSON.stringify({
    usedSoftwareFallback: report.usedSoftwareFallback,
    gpuInfo: report.gpuInfo,
    consoleErrors: report.consoleErrors,
    consoleWarnings: report.consoleWarnings,
    pageErrors: report.pageErrors,
    assetErrors: report.assetErrors,
    gestures: report.gestures,
    tierSwitchCheck: report.tierSwitchCheck,
    combat: report.combat
      ? {
          playerHands: report.combat.playerHands,
          cpuHands: report.combat.cpuHands,
          cpuDefenseCount: report.combat.cpuDefence.length,
          blockedAfterGuard: report.combat.blockedAfterGuard.length,
          actualContactCount: report.combat.actualContactCount,
          cpuMovementDistance: report.combat.cpuMovementDistance,
        }
      : null,
  }, null, 2));
} finally {
  await browser.close();
}
