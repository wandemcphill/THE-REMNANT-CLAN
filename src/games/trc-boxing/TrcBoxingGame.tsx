"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TECHNIQUE_CATALOG } from "@/lib/boxing/rules";
import { BoxingClipLibrary } from "./animations/ClipLibraryLoader";
import { buildBoxerRig, type LoadedFighterRig } from "./characters/FighterRigBuilder";
import { buildBoxingReferee, type RefereeHandle } from "./characters/RefereeController";
import {
  BoxingMatchEngine,
  type AttackActionKey,
  type HudSnapshot,
  type UpperBodyZone,
  type BoxingCombatAcceptanceSnapshot,
} from "./combat/BoxingMatchEngine";
import { BoxingSoundEngine } from "./combat/BoxingSoundEngine";
import { CombatVfxSystem } from "./combat/CombatVfxSystem";
import { BoxingCameraController } from "./engine/BoxingCameraController";
import {
  BROADCAST_RIG_LABELS,
  type BroadcastCameraRig,
} from "./engine/BoxingBroadcastDirector";
import { MatchHighlightStudioModal } from "@/components/boxing/MatchHighlightStudioModal";
import {
  QUALITY_PRESETS,
  applyRendererQuality,
  detectSoftwareWebGL,
  disposeObject3DTree,
  fenceGpuFrame,
  type QualityTier,
} from "./engine/QualityManager";
import type { TrcBoxingGameModuleProps } from "./integration/TrcBoxingBridge";
import { trcProductionAssetProvider } from "./integration/BoxingAssetProvider";
import {
  buildBoxingVenue,
  type ArenaLightingPhase,
  type BoxingVenueHandle,
} from "./venue/BoxingVenueBuilder";
import { HybridTouchControls } from "./controls/HybridTouchControls";
import { BoxingImpactEffects } from "./engine/BoxingImpactEffects";

interface BoxingPerfTelemetry {
  fps: number;
  avgFps: number;
  minFps: number;
  onePercentLowFps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  maxFrameTimeMs: number;
  assetLoadMs: number;
  jsHeapMb: number | null;
  gpuRenderer: string;
  isSoftwareWebgl: boolean;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  crowdCount: number;
  tier: QualityTier;
  assetProvider: string;
}

declare global {
  interface Window {
    __TRC_BOXING_PERF__?: BoxingPerfTelemetry;
    __TRC_BOXING_ACCEPTANCE__?: {
      getSnapshot: () => BoxingCombatAcceptanceSnapshot | null;
      setDefenseAssist: (enabled: boolean) => void;
      setMovementAssist: (enabled: boolean) => void;
      setTargetZone: (zone: UpperBodyZone) => void;
      clearInputState: () => void;
      getRenderState: () => {
        frameCount: number;
        lastFrameAtMs: number;
        contextLostCount: number;
        contextRestoredCount: number;
        lastFrameStage: string;
        lastFrameStageAtMs: number;
        sceneEpoch: number;
        activeTier: QualityTier;
        effectDisposed: boolean;
        documentVisibility: DocumentVisibilityState;
        documentHasFocus: boolean;
      };
    };
  }
}

export function TrcBoxingGame({ setup, bridge }: TrcBoxingGameModuleProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BoxingMatchEngine | null>(null);
  const camRef = useRef<BoxingCameraController | null>(null);
  const soundRef = useRef<BoxingSoundEngine | null>(null);
  const submittedRef = useRef(false);
  const replayFramesRef = useRef<string[]>([]);

  // Hybrid touch/pointer gesture tracker on the 3D arena viewport
  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startMs: number;
    guardTimer: number | null;
    guardTriggered: boolean;
    swipeTriggered: boolean;
  } | null>(null);

  const [qualityTier, setQualityTier] = useState<QualityTier>(setup.qualityTier);
  const [cameraRig, setCameraRig] = useState<BroadcastCameraRig>("auto");
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [sceneEpoch, setSceneEpoch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fpsDisplay, setFpsDisplay] = useState<number | null>(null);
  const [gestureHint, setGestureHint] = useState<string | null>(null);
  const [showMouseControlDeck, setShowMouseControlDeck] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setShowMouseControlDeck(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const [hud, setHud] = useState<HudSnapshot>({
    phase: "intro",
    playerTargetZone: "face_left",
    cpuTargetZone: "face_right",
    playerGuardZones: [],
    cpuGuardZones: [],
    movementAssist: true,
    defenseAssist: true,
    playerAutoGuardZone: null,
    playerHeadGuard: false,
    round: 1,
    maxRounds: setup.roundsScheduled,
    clockSec: setup.roundDurationSec,
    playerHp: 100,
    playerStamina: 100,
    playerGuard: 100,
    playerCounterWindow: false,
    playerKnockdowns: 0,
    playerLeftArmFatigue: 0,
    playerRightArmFatigue: 0,
    playerLegFatigue: 0,
    playerHeadDamage: 0,
    playerBodyDamage: 0,
    cpuHp: 100,
    cpuStamina: 100,
    cpuGuard: 100,
    cpuKnockdowns: 0,
    countNumber: 0,
    whoIsDown: null,
    bannerText: "ENTERING TRC ARENA...",
    lastCallout: "",
    timelineEvents: [],
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let renderFrameCount = 0;
    let lastRenderFrameAtMs = 0;
    let contextLostCount = 0;
    let contextRestoredCount = 0;
    let lastFrameStage = "awaiting_frame";
    let lastFrameStageAtMs = 0;
    const markFrameStage = (stage: string) => {
      lastFrameStage = stage;
      lastFrameStageAtMs = performance.now();
    };
    let acceptanceBridge: Window["__TRC_BOXING_ACCEPTANCE__"] | null = null;
    const acceptanceEnabled =
      new URLSearchParams(window.location.search).get("trc_accept") === "1" &&
      (setup.mode === "sparring_drill" || setup.mode === "cpu_bout") &&
      setup.fighter.id === "exhibition_red_corner";
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    let venue: BoxingVenueHandle | null = null;
    let referee: RefereeHandle | null = null;
    let vfx: CombatVfxSystem | null = null;
    let impactEffects: BoxingImpactEffects | null = null;
    let playerRig: LoadedFighterRig | null = null;
    let cpuRig: LoadedFighterRig | null = null;
    let sound: BoxingSoundEngine | null = null;
    let resizeObs: ResizeObserver | null = null;
    submittedRef.current = false;

    const clips = new BoxingClipLibrary();
    sound = new BoxingSoundEngine();
    sound.muted = muted;
    soundRef.current = sound;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    // SwiftShader has no real GPU queue; use the low-cost preset in the
    // isolated live acceptance route so combat timing is not dominated by
    // software shadow/PBR/crowd rendering. Normal player quality selection is unchanged.
    let activeTier: QualityTier = acceptanceEnabled ? "low" : qualityTier;
    if (acceptanceEnabled) {
      acceptanceBridge = {
        getSnapshot: () => engineRef.current?.getAcceptanceSnapshot() ?? null,
        // Only exposed by the explicit acceptance-test query route.
        setDefenseAssist: (enabled) => engineRef.current?.setDefenseAssist(enabled),
        setMovementAssist: (enabled) => engineRef.current?.setMovementAssist(enabled),
        setTargetZone: (zone) => engineRef.current?.setPlayerTargetZone(zone),
        clearInputState: () => engineRef.current?.clearInputState(),
        getRenderState: () => ({
          frameCount: renderFrameCount,
          lastFrameAtMs: Number(lastRenderFrameAtMs.toFixed(1)),
          contextLostCount,
          contextRestoredCount,
          lastFrameStage,
          lastFrameStageAtMs: Number(lastFrameStageAtMs.toFixed(1)),
          sceneEpoch,
          activeTier,
          effectDisposed: disposed,
          documentVisibility: document.visibilityState,
          documentHasFocus: document.hasFocus(),
        }),
      };
      window.__TRC_BOXING_ACCEPTANCE__ = acceptanceBridge;
    }
    const preset = QUALITY_PRESETS[activeTier];

    renderer = new THREE.WebGLRenderer({
      antialias: preset.antialias,
      powerPreference: activeTier === "low" ? "low-power" : "high-performance",
      alpha: false,
    });
    const gl = renderer.getContext();
    const isSoftware = detectSoftwareWebGL(gl);
    if (acceptanceEnabled && isSoftware) {
      // The live CI acceptance runs under SwiftShader. Use the lightest scene
      // preset there so the test measures combat simulation rather than
      // saturating the software renderer with medium-tier crowd/shadow/VFX work.
      activeTier = "low";
    } else if (isSoftware && activeTier === "high") {
      // Keep user-requested tier on manual switch, only downgrade if initial load was software.
      activeTier = setup.qualityTier === qualityTier ? "medium" : qualityTier;
    }
    const effectivePreset = acceptanceEnabled && isSoftware
      ? {
          // Headless SwiftShader is a test renderer, not a gameplay GPU. Keep
          // the live combat simulation light enough to run at stable cadence.
          ...QUALITY_PRESETS.low,
          maxDpr: 0.5,
          crowdCount: 12,
          maxLights: 2,
          vfxBudget: 8,
        }
      : QUALITY_PRESETS[activeTier];
    applyRendererQuality(renderer, effectivePreset);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    renderer.domElement.dataset.testid = "boxing-webgl-canvas";
    renderer.domElement.dataset.assetProvider = trcProductionAssetProvider.providerName;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      contextLostCount += 1;
      e.preventDefault();
      setContextLost(true);
      bridge.onWebglStateChange?.({ contextLost: true, fps: 0, tier: activeTier });
    };
    const onContextRestored = () => {
      contextRestoredCount += 1;
      setContextLost(false);
      setSceneEpoch((n) => n + 1);
      bridge.onWebglStateChange?.({ contextLost: false, fps: 60, tier: activeTier });
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    scene = new THREE.Scene();
    impactEffects = new BoxingImpactEffects(scene);
    scene.background = new THREE.Color("#060a14");
    scene.fog = new THREE.FogExp2("#080d1a", 0.014);

    if (effectivePreset.usePbrEnv) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      pmremTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = pmremTarget.texture;
      scene.environmentIntensity = 0.34;
      roomEnv.dispose();
      pmrem.dispose();
    }

    const camCtrl = new BoxingCameraController(width / height);
    camCtrl.selectedRig = cameraRig;
    camRef.current = camCtrl;

    resizeObs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || !renderer) return;
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      renderer.setSize(w, h, false);
      camCtrl.resize(w, h);
    });
    resizeObs.observe(container);

    // Event-driven highlight snapshot capture. Canvas readback is asynchronous:
    // synchronous toDataURL() can stall the combat RAF while the browser drains
    // the WebGL command queue, especially on mobile and software renderers.
    let pendingHighlightSnap = false;
    let captureInProgress = false;
    let lastHighlightSnapSec = -10;
    const captureHighlightFrame = () => {
      const canvas = renderer?.domElement;
      if (!canvas || captureInProgress) return;
      captureInProgress = true;
      const finishCapture = () => {
        captureInProgress = false;
      };
      try {
        canvas.toBlob((blob) => {
          if (!blob || disposed) {
            finishCapture();
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            if (!disposed && typeof reader.result === "string") {
              replayFramesRef.current.push(reader.result);
              // Keep a 12-second rolling window sampled at about 8fps.
              // The exporter renders these real arena frames into social video.
              if (replayFramesRef.current.length > 96) {
                replayFramesRef.current.shift();
              }
            }
            finishCapture();
          };
          reader.onerror = () => {
            // Highlight capture is best-effort and must never affect combat.
            finishCapture();
          };
          reader.readAsDataURL(blob);
        }, "image/jpeg", 0.52);
      } catch {
        finishCapture();
        // Ignore canvas readback restriction gracefully.
      }
    };

    (async () => {
      try {
        setLoading(true);
        setLoadError(null);
        const loadStartMs = performance.now();
        const [loadedVenue, loadedRef, pRig, cRig] = await Promise.all([
          buildBoxingVenue(effectivePreset, renderer!, setup.ringId ?? "trc_championship"),
          buildBoxingReferee(1.05, effectivePreset.shadows),
          buildBoxerRig({
            gender: setup.fighter.gender,
            heightCm: setup.fighter.heightCm,
            bodyType: setup.fighter.bodyType,
            appearance: setup.fighter.appearance,
            castShadow: effectivePreset.shadows,
            loadEntranceRobe: setup.fighter.appearance.entranceOutfit === "royal_robe",
          }),
          buildBoxerRig({
            gender: setup.opponent.gender,
            heightCm: setup.opponent.heightCm,
            bodyType: setup.opponent.bodyType,
            appearance: {
              ...setup.fighter.appearance,
              skinHex: setup.opponent.skinHex,
              hairId: setup.opponent.hairId,
              shortsColor: setup.opponent.shortsColor,
              shortsAccent: "#facc15",
              glovesColor: setup.opponent.glovesColor,
              glovesTrim: "#f8fafc",
              bootsColor: "#111827",
              tattooId: "none",
              entranceOutfit: setup.opponent.entranceOutfit,
            },
            castShadow: effectivePreset.shadows,
            loadEntranceRobe: false,
          }),
          Promise.all([clips.preloadCore(), clips.ensureShowcaseLoaded()]),
        ]);

        if (disposed || !scene || !renderer) {
          loadedVenue.dispose();
          loadedRef.dispose();
          pRig.dispose();
          cRig.dispose();
          return;
        }

        venue = loadedVenue;
        referee = loadedRef;
        playerRig = pRig;
        cpuRig = cRig;
        vfx = new CombatVfxSystem(effectivePreset.vfxBudget);
        scene.add(venue.group, referee.group, vfx.group, pRig.root, cRig.root);

        const matchEngine = new BoxingMatchEngine({
          setup,
          playerRig: pRig,
          cpuRig: cRig,
          clips,
          sound: sound!,
          ringSurfaceY: venue.ringSurfaceY,
          onCameraShake: (strength) => camCtrl.triggerImpactShake(strength),
          onImpact: (position, kind) => impactEffects?.trigger(position, kind),
          onCombatEvent: (ev) => {
            if (ev.type === "impact" && ev.worldPos && ev.direction && ev.impactKind) {
              vfx?.spawnImpact(ev.impactKind, ev.worldPos, ev.direction, camCtrl.camera.position);
              if (ev.impactKind === "heavy" || ev.impactKind === "counter") {
                venue?.setLightingPhase("fighting", 0.9);
                venue?.triggerCrowdEvent("heavy_hit", 2.1);
                pendingHighlightSnap = true;
              } else if (ev.impactKind === "light" || ev.impactKind === "body") {
                venue?.setLightingPhase("fighting", 0.4);
                venue?.triggerCrowdEvent("exchange", 1.5);
              }
            } else if (ev.type === "knockdown") {
              if (ev.worldPos) vfx?.spawnCanvasDust(ev.worldPos, 1.8);
              venue?.setLightingPhase("knockdown", 1.0);
              venue?.triggerCrowdEvent("knockdown", 6.5);
              pendingHighlightSnap = true;
            } else if (ev.type === "victory") {
              venue?.setLightingPhase("celebration", 1.0);
              venue?.triggerCrowdEvent("victory", 12.0);
              pendingHighlightSnap = true;
            } else if (ev.type === "glove_trail" && effectivePreset.gloveTrails && ev.worldPos) {
              vfx?.spawnGloveTrail(ev.worldPos, ev.colorHex ?? "#facc15");
            } else if (ev.type === "canvas_dust" && ev.worldPos) {
              vfx?.spawnCanvasDust(ev.worldPos, ev.intensity ?? 0.5);
            } else if (ev.type === "round_start") {
              venue?.setLightingPhase("fighting", 0.5);
              venue?.triggerCrowdEvent("exchange", 2.2);
            } else if (ev.type === "get_up") {
              venue?.setLightingPhase("fighting", 0.6);
              venue?.triggerCrowdEvent("heavy_hit", 2.5);
            }
          },
        });
        engineRef.current = matchEngine;
        const assetLoadMs = Math.round(performance.now() - loadStartMs);
        const dbgExt = gl.getExtension("WEBGL_debug_renderer_info");
        const gpuRendererStr = dbgExt
          ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) ?? "Unknown")
          : String(gl.getParameter(gl.RENDERER) ?? "Unknown");
        setLoading(false);

        let prevMs = performance.now();
        let hudSyncAccum = 0;
        let sbAccum = 0;
        replayFramesRef.current = [];
        let fpsFrames = 0;
        let fpsElapsed = 0;
        let elapsedTotal = 0;
        const frameTimes: number[] = [];

        const frame = (nowMs: number) => {
          if (disposed) return;
          renderFrameCount += 1;
          lastRenderFrameAtMs = performance.now();
          markFrameStage("frame_start");
          rafId = requestAnimationFrame(frame);

          const rawFrameMs = Math.max(1, nowMs - prevMs);
          const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
          prevMs = nowMs;
          elapsedTotal += dt;
          fpsFrames += 1;
          fpsElapsed += dt;
          frameTimes.push(rawFrameMs);
          if (frameTimes.length > 90) frameTimes.shift();

          markFrameStage("engine_update_start");
          const { excitement } = matchEngine.update(dt);
          markFrameStage("engine_update_end");
          sound?.setCrowdExcitement(excitement);

          const lightPhase: ArenaLightingPhase =
            matchEngine.phase === "intro"
              ? "intro"
              : matchEngine.phase === "finished"
                ? "celebration"
                : matchEngine.phase === "knockdown"
                  ? "knockdown"
                  : matchEngine.phase === "round_break"
                    ? "round_break"
                    : "fighting";
          venue?.setLightingPhase(lightPhase);
          venue?.update(elapsedTotal, excitement, matchEngine.phase === "fighting");

          const camPhase =
            matchEngine.phase === "intro"
              ? "entrance"
              : matchEngine.phase === "finished"
                ? "celebration"
                : matchEngine.phase === "knockdown"
                  ? "knockdown"
                  : matchEngine.phase === "round_break"
                    ? "round_break"
                    : "fighting";

          const winnerSide = matchEngine.getWinnerSide();
          const winnerPos =
            matchEngine.phase === "finished"
              ? winnerSide === "cpu"
                ? matchEngine.cpu.pos
                : matchEngine.player.pos
              : undefined;

          camCtrl.update({
            dt,
            playerPos: matchEngine.player.pos,
            opponentPos: matchEngine.cpu.pos,
            ringSurfaceY: venue?.ringSurfaceY ?? 1.05,
            phase: camPhase,
            winnerPos,
          });
          impactEffects?.update(dt, camCtrl.camera);

          // Update Referee positioning & gestures
          const refMode =
            matchEngine.phase === "knockdown"
              ? "count"
              : matchEngine.phase === "finished"
                ? "raise_winner"
                : "officiate";
          const refFocus =
            matchEngine.phase === "knockdown"
              ? matchEngine.whoIsDown === "player"
                ? matchEngine.player.pos
                : matchEngine.cpu.pos
              : winnerPos;
          referee?.update({
            dt,
            timeSec: elapsedTotal,
            playerPos: matchEngine.player.pos,
            cpuPos: matchEngine.cpu.pos,
            cameraPos: camCtrl.camera.position,
            ringSurfaceY: venue?.ringSurfaceY ?? 1.05,
            mode: refMode,
            countNumber: matchEngine.countNumber,
            focusPos: refFocus,
          });

          vfx?.update(dt, camCtrl.camera.position);
          markFrameStage("before_render");

          if (renderer && scene) {
            markFrameStage("render_start");
            renderer.render(scene, camCtrl.camera);
            markFrameStage("render_end");
            if (
              (pendingHighlightSnap || elapsedTotal - lastHighlightSnapSec >= 0.125) &&
              (matchEngine.phase === "fighting" || matchEngine.phase === "knockdown" || matchEngine.phase === "finished")
            ) {
              pendingHighlightSnap = false;
              lastHighlightSnapSec = elapsedTotal;
              captureHighlightFrame();
            }
            if (effectivePreset.postFence) fenceGpuFrame(gl);
          }

          markFrameStage("hud_sync_start");
          hudSyncAccum += dt;
          if (hudSyncAccum >= 0.08) {
            hudSyncAccum = 0;
            const snap = matchEngine.getHudSnapshot();
            setHud(snap);
            if (snap.phase === "finished" && !submittedRef.current) {
              submittedRef.current = true;
              const sub = matchEngine.toMatchSubmission();
              if (sub) bridge.submitMatchResult(sub).catch(() => {});
            }
          }
          markFrameStage("hud_sync_end");

          markFrameStage("scoreboard_update_start");
          sbAccum += dt;
          if (sbAccum >= 0.25 && venue) {
            sbAccum = 0;
            const snap = matchEngine.getHudSnapshot();
            venue.updateScoreboard({
              redName: setup.fighter.name,
              blueName: setup.opponent.name,
              redHealthPct: snap.playerHp,
              blueHealthPct: snap.cpuHp,
              round: snap.round,
              maxRounds: snap.maxRounds,
              clockSec: snap.clockSec,
              statusText: snap.bannerText,
            });
          }
          markFrameStage("scoreboard_update_end");

          if (fpsElapsed >= 1.0) {
            markFrameStage("fps_telemetry_start");
            const fps = Math.round(fpsFrames / fpsElapsed);
            setFpsDisplay(fps);
            bridge.onWebglStateChange?.({ contextLost: false, fps, tier: activeTier });

            if (renderer && typeof window !== "undefined") {
              const sorted = [...frameTimes].sort((a, b) => a - b);
              const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? rawFrameMs;
              const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] ?? rawFrameMs;
              const maxMs = sorted[sorted.length - 1] ?? rawFrameMs;
              const avg = sorted.reduce((s, v) => s + v, 0) / Math.max(1, sorted.length);
              const perfMem = (
                performance as Performance & { memory?: { usedJSHeapSize: number } }
              ).memory;
              window.__TRC_BOXING_PERF__ = {
                fps,
                avgFps: avg > 0 ? Number((1000 / avg).toFixed(1)) : fps,
                minFps: maxMs > 0 ? Number((1000 / maxMs).toFixed(1)) : fps,
                onePercentLowFps: p99 > 0 ? Number((1000 / p99).toFixed(1)) : fps,
                frameTimeMs: Number(avg.toFixed(1)),
                p95FrameTimeMs: Number(p95.toFixed(1)),
                maxFrameTimeMs: Number(maxMs.toFixed(1)),
                assetLoadMs,
                jsHeapMb: perfMem
                  ? Number((perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1))
                  : null,
                gpuRenderer: gpuRendererStr,
                isSoftwareWebgl: isSoftware,
                drawCalls: renderer.info.render.calls,
                triangles: renderer.info.render.triangles,
                geometries: renderer.info.memory.geometries,
                textures: renderer.info.memory.textures,
                crowdCount: venue?.crowd.spectatorCount ?? 0,
                tier: activeTier,
                assetProvider: trcProductionAssetProvider.providerName,
              };
            }

            fpsFrames = 0;
            fpsElapsed = 0;
            markFrameStage("fps_telemetry_end");
          }
          markFrameStage("frame_complete");
        };

        rafId = requestAnimationFrame(frame);
      } catch (err) {
        if (!disposed) {
          setLoading(false);
          setLoadError(err instanceof Error ? err.message : "Failed loading 3D boxing arena.");
        }
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      if (acceptanceBridge && window.__TRC_BOXING_ACCEPTANCE__ === acceptanceBridge) {
        delete window.__TRC_BOXING_ACCEPTANCE__;
      }
      engineRef.current = null;
      sound?.dispose();
      soundRef.current = null;
      vfx?.dispose();
      referee?.dispose();
      playerRig?.dispose();
      cpuRig?.dispose();
      venue?.dispose();
      impactEffects?.dispose();
      impactEffects = null;
      pmremTarget?.dispose();
      if (scene) disposeObject3DTree(scene);
      if (renderer) {
        renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
        renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [qualityTier, sceneEpoch, setup, bridge]);

  useEffect(() => {
    if (soundRef.current) soundRef.current.muted = muted;
  }, [muted]);

  // Desktop keyboard bindings + safe blur/visibility stuck-input guard
  useEffect(() => {
    const downKeys = new Set<string>();
    const syncMove = () => {
      const eng = engineRef.current;
      if (!eng) return;
      let mx = 0;
      let mz = 0;
      if (downKeys.has("KeyA") || downKeys.has("ArrowLeft")) mx -= 1;
      if (downKeys.has("KeyD") || downKeys.has("ArrowRight")) mx += 1;
      if (downKeys.has("KeyW") || downKeys.has("ArrowUp")) mz -= 1;
      if (downKeys.has("KeyS") || downKeys.has("ArrowDown")) mz += 1;
      eng.moveInputX = mx;
      eng.moveInputZ = mz;
      eng.guardHeld = downKeys.has("Space");
      eng.setPlayerBodyGuard(downKeys.has("KeyC"));
    };

    const clearAll = () => {
      downKeys.clear();
      engineRef.current?.clearInputState();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      soundRef.current?.unlock();
      if (e.repeat) return;
      downKeys.add(e.code);
      syncMove();
      const eng = engineRef.current;
      if (!eng) return;
      const map: Record<string, AttackActionKey> = {
        KeyJ: "jab",
        KeyK: "cross",
        KeyL: "hook_left",
        KeyI: "hook_right",
        KeyP: "hook_right",
        KeyY: "uppercut_left",
        KeyU: "uppercut_right",
        KeyB: "body_hook_left",
        KeyN: "body_hook_right",
        KeyH: "power_punch",
        KeyQ: "slip_left",
        KeyE: "slip_right",
        KeyV: "lean_back",
        ShiftLeft: "bob_weave",
        Digit1: "technique_0",
        Digit2: "technique_1",
        Digit3: "technique_2",
      };
      if (e.code === "Space" || e.code === "KeyC" || e.code === "KeyV" || map[e.code]) e.preventDefault();
      if (map[e.code]) {
        eng.triggerPlayerAction(map[e.code]);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      downKeys.delete(e.code);
      syncMove();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearAll);
    document.addEventListener("visibilitychange", clearAll);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearAll);
      document.removeEventListener("visibilitychange", clearAll);
    };
  }, []);

  const flashHint = useCallback((label: string) => {
    setGestureHint(label);
    window.setTimeout(() => {
      setGestureHint((cur) => (cur === label ? null : cur));
    }, 650);
  }, []);

  const triggerAction = useCallback((action: AttackActionKey) => {
    soundRef.current?.unlock();
    engineRef.current?.triggerPlayerAction(action);
  }, []);

  const setMoveDir = useCallback((x: number, z: number) => {
    soundRef.current?.unlock();
    if (!engineRef.current) return;
    engineRef.current.moveInputX = x;
    engineRef.current.moveInputZ = z;
  }, []);

  const setGuard = useCallback((held: boolean) => {
    soundRef.current?.unlock();
    if (!engineRef.current) return;
    engineRef.current.guardHeld = held;
  }, []);

  const setTargetZone = useCallback((zone: UpperBodyZone) => {
    engineRef.current?.setPlayerTargetZone(zone);
  }, []);

  const setAutoAttackZone = useCallback((zone: UpperBodyZone | null) => {
    engineRef.current?.setPlayerAutoAttackZone(zone);
  }, []);

  const setRegionalGuard = useCallback((zone: UpperBodyZone, guarding: boolean) => {
    engineRef.current?.setPlayerGuardZone(zone, guarding);
  }, []);

  const setMovementAssist = useCallback((enabled: boolean) => {
    engineRef.current?.setMovementAssist(enabled);
    engineRef.current?.setDefenseAssist(enabled);
    setHud((current) => ({
      ...current,
      movementAssist: enabled,
      defenseAssist: enabled,
    }));
  }, []);

  const setBodyGuard = useCallback((held: boolean) => {
    engineRef.current?.setPlayerBodyGuard(held);
  }, []);

  // Hybrid Canvas Gesture Controls (Tap = Jab/Cross, Early-Fire Swipes = Hooks/Uppercut/Body/Slips, Hold = Guard)
  const fireSwipeGesture = useCallback(
    (dx: number, dy: number, relX: number, relY: number) => {
      if (Math.abs(dx) >= Math.abs(dy)) {
        if (relY > 0.68) {
          const slip: AttackActionKey = dx < 0 ? "slip_left" : "slip_right";
          triggerAction(slip);
          flashHint(slip === "slip_left" ? "SLIP LEFT" : "SLIP RIGHT");
        } else {
          const hook: AttackActionKey = dx > 0 ? "hook_left" : "hook_right";
          triggerAction(hook);
          flashHint(hook === "hook_left" ? "LEFT HOOK" : "RIGHT HOOK");
        }
      } else if (dy < 0) {
        triggerAction("uppercut_right");
        flashHint("UPPERCUT");
      } else {
        triggerAction(relX < 0.5 ? "body_hook_left" : "bob_weave");
        flashHint(relX < 0.5 ? "BODY RIP" : "BOB & WEAVE");
      }
    },
    [triggerAction, flashHint],
  );

  const onViewportPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    soundRef.current?.unlock();
    if (gestureRef.current?.guardTimer) {
      window.clearTimeout(gestureRef.current.guardTimer);
    }
    const timer = window.setTimeout(() => {
      if (
        gestureRef.current &&
        gestureRef.current.pointerId === e.pointerId &&
        !gestureRef.current.swipeTriggered
      ) {
        gestureRef.current.guardTriggered = true;
        if (engineRef.current) engineRef.current.guardHeld = true;
        flashHint("HIGH GUARD");
      }
    }, 175);

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startMs: performance.now(),
      guardTimer: timer,
      guardTriggered: false,
      swipeTriggered: false,
    };
  }, [flashHint]);

  const onViewportPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.swipeTriggered || g.guardTriggered) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > 18 && g.guardTimer) {
      window.clearTimeout(g.guardTimer);
      g.guardTimer = null;
    }
    // Fire swipe mid-gesture (~40px) so mobile touch feels instant without waiting for finger lift!
    if (dist >= 40) {
      g.swipeTriggered = true;
      const rect = e.currentTarget.getBoundingClientRect();
      const relY = (g.startY - rect.top) / Math.max(1, rect.height);
      const relX = (g.startX - rect.left) / Math.max(1, rect.width);
      fireSwipeGesture(dx, dy, relX, relY);
    }
  }, [fireSwipeGesture]);

  const onViewportPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.guardTimer) window.clearTimeout(g.guardTimer);
    gestureRef.current = null;

    if (g.guardTriggered) {
      if (engineRef.current) engineRef.current.guardHeld = false;
      return;
    }
    if (g.swipeTriggered) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dist = Math.hypot(dx, dy);
    const relY = (g.startY - rect.top) / Math.max(1, rect.height);
    const relX = (g.startX - rect.left) / Math.max(1, rect.width);

    if (dist < 24) {
      const act: AttackActionKey = relX < 0.5 ? "jab" : "cross";
      triggerAction(act);
      flashHint(act === "jab" ? "JAB" : "CROSS");
      return;
    }

    fireSwipeGesture(dx, dy, relX, relY);
  }, [triggerAction, flashHint, fireSwipeGesture]);

  const onViewportPointerCancel = useCallback(() => {
    const g = gestureRef.current;
    if (g?.guardTimer) window.clearTimeout(g.guardTimer);
    gestureRef.current = null;
    if (engineRef.current) engineRef.current.guardHeld = false;
  }, []);

  const mins = Math.floor(hud.clockSec / 60);
  const secs = String(Math.max(0, Math.floor(hud.clockSec % 60))).padStart(2, "0");

  return (
    <div
      className="relative flex w-full flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 text-white shadow-2xl select-none"
      data-testid="boxing-game-shell"
    >
      {/* Top Broadcast Scoreboard Strip */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-950/90 px-3 py-2 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1 font-bold text-red-400">
              <span className="truncate">{setup.fighter.name}</span>
              <span>{hud.playerHp}%</span>
            </div>
            <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-100"
                style={{ width: `${hud.playerHp}%` }}
              />
            </div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-900">
              <div
                className="h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${hud.playerStamina}%` }}
              />
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[9px] text-slate-400">
              <span>L-ARM {hud.playerLeftArmFatigue}%</span>
              <span>R-ARM {hud.playerRightArmFatigue}%</span>
              <span>BODY {hud.playerBodyDamage}%</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center px-2 text-center">
          <span className="text-[10px] font-bold tracking-wider text-amber-400">
            R{hud.round}/{hud.maxRounds}
          </span>
          <span className="font-mono text-sm font-black text-white">
            {mins}:{secs}
          </span>
          <span className="text-[10px] text-slate-400">
            {fpsDisplay === null ? "-- FPS" : `${fpsDisplay} FPS`}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="min-w-0 flex-1 text-right">
            <div className="flex items-center justify-between gap-1 font-bold text-sky-400">
              <span>{hud.cpuHp}%</span>
              <span className="truncate">{setup.opponent.name}</span>
            </div>
            <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-slate-800">
              <div
                className="ml-auto h-full bg-gradient-to-l from-sky-500 to-blue-400 transition-all duration-100"
                style={{ width: `${hud.cpuHp}%` }}
              />
            </div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-900">
              <div
                className="ml-auto h-full bg-amber-400 transition-all duration-100"
                style={{ width: `${hud.cpuStamina}%` }}
              />
            </div>
          </div>
        </div>

        {/* Quality Tier + Camera + Audio + Exit Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {(["low", "medium", "high"] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => {
                setQualityTier(tier);
                bridge.onQualityChange?.(tier);
              }}
              data-testid={`quality-btn-${tier}`}
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                qualityTier === tier
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {tier === "medium" ? "MED" : tier}
            </button>
          ))}
          <select
            aria-label="Broadcast Camera Angle"
            value={cameraRig}
            onChange={(e) => {
              const next = e.target.value as BroadcastCameraRig;
              setCameraRig(next);
              if (camRef.current) camRef.current.selectedRig = next;
            }}
            className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-200"
          >
            {BROADCAST_RIG_LABELS.map((r) => (
              <option key={r.id} value={r.id}>
                Cam: {r.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
          >
            {muted ? "Muted" : "SFX"}
          </button>
          <button
            type="button"
            onClick={bridge.onExitBout}
            className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-950"
          >
            Exit
          </button>
        </div>
      </div>

      {/* 3D WebGL Arena Viewport with Hybrid Touch/Pointer Gesture Support */}
      <div
        className="relative h-[40vh] sm:h-[58vh] min-h-[220px] sm:min-h-[380px] max-h-[580px] w-full bg-slate-950"
        onPointerDown={onViewportPointerDown}
        onPointerMove={onViewportPointerMove}
        onPointerUp={onViewportPointerEnd}
        onPointerCancel={onViewportPointerCancel}
        data-testid="boxing-gesture-viewport"
      >
        <div ref={containerRef} className="h-full w-full" />
        <HybridTouchControls
          movementAssist={hud.movementAssist && hud.defenseAssist}
          techniqueLabels={setup.fighter.equippedTechniques.map((id) => TECHNIQUE_CATALOG[id]?.name ?? id)}
          onMove={setMoveDir}
          onAction={triggerAction}
          onGuardChange={setGuard}
          onBodyGuardChange={setBodyGuard}
          onDodge={() => triggerAction("bob_weave")}
          onTechnique={(slot) => triggerAction(`technique_${slot}` as AttackActionKey)}
          onToggleAssist={() => setMovementAssist(!(hud.movementAssist && hud.defenseAssist))}
        />

        {/* Live Match Status / Callout Overlay */}
        <div className="pointer-events-none absolute inset-x-0 top-2 flex flex-col items-center gap-1 px-2 text-center">
          {hud.phase !== "fighting" && hud.phase !== "finished" && (
            <div className="rounded-full border border-amber-400/40 bg-slate-950/85 px-3 py-1 text-xs font-extrabold tracking-wide text-amber-300 backdrop-blur">
              {hud.bannerText}
            </div>
          )}
          {hud.phase === "knockdown" && (
            <div className="rounded-xl bg-red-600/90 px-4 py-1 text-2xl font-black text-white shadow-lg">
              COUNT: {hud.countNumber}
            </div>
          )}
          {hud.playerCounterWindow && (
            <div className="rounded-full bg-emerald-500/90 px-3 py-0.5 text-[11px] font-black text-slate-950">
              COUNTER WINDOW!
            </div>
          )}
          {gestureHint && (
            <div className="rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-slate-950">
              {gestureHint}
            </div>
          )}
          {hud.lastCallout && hud.phase === "fighting" && (
            <div className="rounded bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
              {hud.lastCallout}
            </div>
          )}
        </div>

        {/* Subtle Hybrid Gesture Legend */}
        {hud.phase === "fighting" && !loading && (
          <div className="pointer-events-none absolute bottom-1.5 right-2 hidden rounded bg-slate-950/65 px-2 py-0.5 text-[10px] text-slate-300 sm:block">
            Ring Gestures: Tap Jab/Cross · Swipe Hook/Upper/Body · Hold Guard
          </div>
        )}

        {hud.phase === "intro" && !loading && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2">
            <button
              type="button"
              onClick={() => engineRef.current?.skipIntro()}
              className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:bg-amber-400"
            >
              Touch Gloves &amp; Start Bell
            </button>
          </div>
        )}

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
            <p className="mt-2 text-xs font-semibold text-slate-300">
              Loading fighters, Blender arena, crowd &amp; pro boxing animations...
            </p>
          </div>
        )}

        {contextLost && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-4 text-center"
            data-testid="webgl-recovery-overlay"
          >
            <p className="text-sm font-bold text-amber-300">
              Restoring WebGL Arena Context...
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Graphics pipeline paused safely. Recovery activates automatically.
            </p>
          </div>
        )}

        {loadError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-4 text-center">
            <p className="text-sm font-bold text-rose-400">{loadError}</p>
            <button
              type="button"
              onClick={bridge.onExitBout}
              className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold"
            >
              Return to Locker Room
            </button>
          </div>
        )}

        {/* Post-Fight Decision Modal (docked low & semi-transparent so winner celebration remains visible!) */}
        {hud.phase === "finished" && hud.outcome && (
          <div
            className="pointer-events-none absolute inset-0 z-20 flex items-end justify-center bg-gradient-to-t from-slate-950/75 via-transparent to-transparent p-3"
            data-testid="boxing-match-summary"
          >
            <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-500/50 bg-slate-900/90 p-3.5 text-center shadow-2xl backdrop-blur-sm">
              <p className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                Official TRC Scorecard
              </p>
              <h3 className="mt-1 text-xl font-black text-white">
                {hud.outcome.outcome.toUpperCase()} ({hud.outcome.method})
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                Round {hud.outcome.endedRound} · Judges: {hud.outcome.judgeScores.join(" | ")}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-2.5 text-xs">
                <div>
                  <div className="text-slate-400">Knockdowns Scored</div>
                  <div className="font-bold text-emerald-400">{hud.outcome.knockdownsScored}</div>
                </div>
                <div>
                  <div className="text-slate-400">Knockdowns Taken</div>
                  <div className="font-bold text-rose-400">{hud.outcome.knockdownsSuffered}</div>
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setShowHighlightModal(true)}
                  className="w-full rounded-xl border border-emerald-500/40 bg-emerald-950/60 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-900/60"
                >
                  Download / Share Fight Highlight
                </button>
                <button
                  type="button"
                  onClick={bridge.onExitBout}
                  className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
                >
                  Save Record &amp; Return
                </button>
              </div>
            </div>
          </div>
        )}
        {hud.outcome && (
          <MatchHighlightStudioModal
            isOpen={showHighlightModal}
            onClose={() => setShowHighlightModal(false)}
            fighterId={setup.fighter.id}
            fighterName={setup.fighter.name}
            opponentName={setup.opponent.name}
            outcome={hud.outcome.outcome}
            method={hud.outcome.method}
            endedRound={hud.outcome.endedRound}
            roundsScheduled={setup.roundsScheduled}
            judgeScores={hud.outcome.judgeScores}
            events={hud.timelineEvents}
            replayFrames={replayFramesRef.current}
          />
        )}
      </div>

      {/* Touch-Friendly Hybrid Accessible Mobile + Desktop Control Deck */}
      <div
        className={`${showMouseControlDeck ? "grid" : "hidden"} grid-cols-1 gap-2 border-t border-slate-800 bg-slate-900/95 p-2.5 sm:grid-cols-2`}
        data-testid="boxing-mobile-controls"
      >
        <div className="col-span-full rounded-xl border border-amber-500/25 bg-slate-950/80 p-2.5" data-testid="boxing-zone-controls">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">Target and defend · hold to repeat</div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-semibold">
                <span className="text-amber-200">You aim: {hud.playerTargetZone.replaceAll("_", " ")}</span>
                <span className="text-rose-300">Opponent aims: {hud.cpuTargetZone.replaceAll("_", " ")}</span>
                <span className="text-sky-300">Your guard: {hud.playerGuardZones.length ? hud.playerGuardZones.map((z) => z.replaceAll("_", " ")).join(", ") : "open"}</span>
                <span className="text-cyan-300">Opponent guard: {hud.cpuGuardZones.length ? hud.cpuGuardZones.map((z) => z.replaceAll("_", " ")).join(", ") : "open"}</span>
              </div>
            </div>
            <button
              type="button"
              aria-pressed={hud.movementAssist && hud.defenseAssist}
              onClick={() => setMovementAssist(!(hud.movementAssist && hud.defenseAssist))}
              className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-black ${hud.movementAssist && hud.defenseAssist ? "border-emerald-500/50 bg-emerald-950 text-emerald-300" : "border-slate-700 bg-slate-900 text-slate-300"}`}
              data-testid="control-movement-assist"
            >
              SMART ASSIST {hud.movementAssist && hud.defenseAssist ? "ON" : "OFF"}
            </button>
          </div>

          <div className="mx-auto max-w-sm" aria-label="Opponent upper-body target map">
            <div className="grid grid-cols-[1fr_0.72fr_1fr] items-center gap-1">
              <button
                type="button"
                aria-label="Hold attack on left face"
                onPointerDown={() => { setTargetZone("face_left"); setAutoAttackZone("face_left"); }}
                onPointerUp={() => setAutoAttackZone(null)}
                onPointerLeave={() => setAutoAttackZone(null)}
                onPointerCancel={() => setAutoAttackZone(null)}
                onLostPointerCapture={() => setAutoAttackZone(null)}
                className={`touch-none rounded-tl-2xl rounded-bl-md border px-1 py-2 text-[9px] font-black ${hud.playerTargetZone === "face_left" ? "border-amber-400 bg-amber-500 text-slate-950" : "border-rose-500/35 bg-rose-950/50 text-rose-200"}`}
                data-testid="target-face_left"
              >LEFT FACE</button>
              <div className="mx-auto flex h-9 w-10 items-center justify-center rounded-full border border-slate-600 bg-slate-800 text-[8px] font-black text-slate-400">HEAD</div>
              <button
                type="button"
                aria-label="Hold attack on right face"
                onPointerDown={() => { setTargetZone("face_right"); setAutoAttackZone("face_right"); }}
                onPointerUp={() => setAutoAttackZone(null)}
                onPointerLeave={() => setAutoAttackZone(null)}
                onPointerCancel={() => setAutoAttackZone(null)}
                onLostPointerCapture={() => setAutoAttackZone(null)}
                className={`touch-none rounded-tr-2xl rounded-br-md border px-1 py-2 text-[9px] font-black ${hud.playerTargetZone === "face_right" ? "border-amber-400 bg-amber-500 text-slate-950" : "border-rose-500/35 bg-rose-950/50 text-rose-200"}`}
                data-testid="target-face_right"
              >RIGHT FACE</button>
            </div>
            <div className="mx-auto mt-1 grid max-w-[19rem] grid-cols-[1fr_0.72fr_1fr] gap-1 rounded-b-[2rem] rounded-t-xl border border-rose-500/20 bg-gradient-to-b from-slate-800 to-slate-950 p-2">
              {([
                ["ribs_left", "LEFT RIBS"],
                ["solar_plexus", "CENTER BODY"],
                ["ribs_right", "RIGHT RIBS"],
              ] as const).map(([zone, label]) => (
                <button
                  key={zone}
                  type="button"
                  aria-label={`Hold attack on ${label.toLowerCase()}`}
                  onPointerDown={() => { setTargetZone(zone); setAutoAttackZone(zone); }}
                  onPointerUp={() => setAutoAttackZone(null)}
                  onPointerLeave={() => setAutoAttackZone(null)}
                  onPointerCancel={() => setAutoAttackZone(null)}
                  onLostPointerCapture={() => setAutoAttackZone(null)}
                  className={`touch-none min-w-0 rounded-lg border px-1 py-3 text-[8px] font-black ${hud.playerTargetZone === zone ? "border-amber-400 bg-amber-500 text-slate-950" : "border-rose-500/35 bg-rose-950/50 text-rose-200"}`}
                  data-testid={`target-${zone}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={hud.playerHeadGuard}
              onPointerDown={() => setGuard(true)}
              onPointerUp={() => setGuard(false)}
              onPointerLeave={() => setGuard(false)}
              onPointerCancel={() => setGuard(false)}
              onLostPointerCapture={() => setGuard(false)}
              className={`touch-none min-h-12 rounded-xl border px-3 py-2 text-xs font-black ${hud.playerHeadGuard ? "border-sky-300 bg-sky-500 text-slate-950" : "border-sky-500/40 bg-sky-950/70 text-sky-200"}`}
              data-testid="control-head-guard"
            >
              HEAD GUARD · SPACE
            </button>
            <button
              type="button"
              aria-pressed={hud.playerGuardZones.some((zone) => zone.startsWith("ribs") || zone === "solar_plexus")}
              onPointerDown={() => setBodyGuard(true)}
              onPointerUp={() => setBodyGuard(false)}
              onPointerLeave={() => setBodyGuard(false)}
              onPointerCancel={() => setBodyGuard(false)}
              onLostPointerCapture={() => setBodyGuard(false)}
              className={`touch-none min-h-12 rounded-xl border px-3 py-2 text-xs font-black ${hud.playerGuardZones.some((zone) => zone.startsWith("ribs") || zone === "solar_plexus") ? "border-sky-300 bg-sky-500 text-slate-950" : "border-sky-500/40 bg-sky-950/70 text-sky-200"}`}
              data-testid="control-body-guard"
            >
              BODY GUARD · C
            </button>
          </div>
          <details className="mt-2 rounded-lg border border-sky-500/20 bg-slate-900/70 p-2">
            <summary className="cursor-pointer text-[10px] font-bold text-sky-300">Precise guard targeting</summary>
            <div className="mt-2 grid grid-cols-5 gap-1">
              {([
                ["face_left", "L FACE"],
                ["face_right", "R FACE"],
                ["ribs_left", "L RIBS"],
                ["solar_plexus", "CENTRE"],
                ["ribs_right", "R RIBS"],
              ] as const).map(([zone, label]) => (
                <button
                  key={zone}
                  type="button"
                  aria-label={`Hold guard on ${label.toLowerCase()}`}
                  aria-pressed={hud.playerGuardZones.includes(zone) || (zone.startsWith("face") && hud.playerHeadGuard)}
                  onPointerDown={() => setRegionalGuard(zone, true)}
                  onPointerUp={() => setRegionalGuard(zone, false)}
                  onPointerLeave={() => setRegionalGuard(zone, false)}
                  onPointerCancel={() => setRegionalGuard(zone, false)}
                  onLostPointerCapture={() => setRegionalGuard(zone, false)}
                  className={`touch-none rounded-lg border px-1 py-2 text-[8px] font-black ${hud.playerGuardZones.includes(zone) ? "border-sky-300 bg-sky-500 text-slate-950" : "border-sky-500/30 bg-sky-950/40 text-sky-200"}`}
                  data-testid={`guard-${zone}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </details>
          <p className="mt-1.5 text-[9px] text-slate-500">Smart Assist manages spacing and automatically covers an incoming strike when your guard meter allows it. Manual footwork and guards take priority.</p>
        </div>
        {/* Left: Footwork Pad + Guard / Slip / Lean */}
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 gap-1">
            <div />
            <button
              type="button"
              aria-label="Step Forward"
              onPointerDown={() => setMoveDir(0, -1)}
              onPointerUp={() => setMoveDir(0, 0)}
              onPointerLeave={() => setMoveDir(0, 0)}
              onPointerCancel={() => setMoveDir(0, 0)}
              className="h-11 w-11 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
            >
              FWD
            </button>
            <div />
            <button
              type="button"
              aria-label="Circle Left"
              onPointerDown={() => setMoveDir(-1, 0)}
              onPointerUp={() => setMoveDir(0, 0)}
              onPointerLeave={() => setMoveDir(0, 0)}
              onPointerCancel={() => setMoveDir(0, 0)}
              className="h-11 w-11 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
            >
              L
            </button>
            <button
              type="button"
              aria-label="Retreat Back"
              onPointerDown={() => setMoveDir(0, 1)}
              onPointerUp={() => setMoveDir(0, 0)}
              onPointerLeave={() => setMoveDir(0, 0)}
              onPointerCancel={() => setMoveDir(0, 0)}
              className="h-11 w-11 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
            >
              BCK
            </button>
            <button
              type="button"
              aria-label="Circle Right"
              onPointerDown={() => setMoveDir(1, 0)}
              onPointerUp={() => setMoveDir(0, 0)}
              onPointerLeave={() => setMoveDir(0, 0)}
              onPointerCancel={() => setMoveDir(0, 0)}
              className="h-11 w-11 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
            >
              R
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-1.5">
            <button
              type="button"
              onPointerDown={() => setGuard(true)}
              onPointerUp={() => setGuard(false)}
              onPointerLeave={() => setGuard(false)}
              onPointerCancel={() => setGuard(false)}
              data-testid="control-guard"
              className="rounded-xl border border-sky-500/40 bg-sky-950/60 px-3 py-2 text-xs font-black text-sky-300 active:bg-sky-500 active:text-slate-950"
            >
              HOLD GUARD [Space]
            </button>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onPointerDown={(e) => {
                  if (e.button === 0 || e.pointerType !== "mouse") triggerAction("slip_left");
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerAction("slip_left");
                }}
                className="rounded-lg bg-slate-800 px-1.5 py-2 text-[10px] font-bold hover:bg-slate-700 active:bg-slate-600"
              >
                Slip L
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  if (e.button === 0 || e.pointerType !== "mouse") triggerAction("bob_weave");
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerAction("bob_weave");
                }}
                className="rounded-lg bg-slate-800 px-1.5 py-2 text-[10px] font-bold hover:bg-slate-700 active:bg-slate-600"
              >
                Weave
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  if (e.button === 0 || e.pointerType !== "mouse") triggerAction("lean_back");
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerAction("lean_back");
                }}
                className="rounded-lg bg-slate-800 px-1.5 py-2 text-[10px] font-bold hover:bg-slate-700 active:bg-slate-600"
              >
                Lean (V)
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  if (e.button === 0 || e.pointerType !== "mouse") triggerAction("slip_right");
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerAction("slip_right");
                }}
                className="rounded-lg bg-slate-800 px-1.5 py-2 text-[10px] font-bold hover:bg-slate-700 active:bg-slate-600"
              >
                Slip R
              </button>
            </div>
          </div>
        </div>

        {/* Right: Symmetric Left & Right Punches + Equipped Specialized Techniques */}
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ["jab", "L JAB (J)", "from-red-600 to-red-800"],
                ["cross", "R CROSS (K)", "from-orange-600 to-red-800"],
                ["hook_left", "L HOOK (L)", "from-red-600 to-red-800"],
                ["hook_right", "R HOOK (I/P)", "from-orange-600 to-red-800"],
                ["uppercut_left", "L UPPER (Y)", "from-red-700 to-rose-900"],
                ["uppercut_right", "R UPPER (U)", "from-orange-700 to-rose-900"],
                ["body_hook_left", "L BODY (B)", "from-red-700 to-rose-900"],
                ["body_hook_right", "R BODY (N)", "from-orange-700 to-rose-900"],
              ] as const
            ).map(([act, label, grad]) => (
              <button
                key={act}
                type="button"
                onPointerDown={(e) => {
                  if (e.button === 0 || e.pointerType !== "mouse") triggerAction(act);
                }}
                onClick={(e) => {
                  if (e.detail === 0) triggerAction(act);
                }}
                data-testid={`control-${act}`}
                className={`min-h-12 rounded-xl bg-gradient-to-b ${grad} px-1 py-2 text-[9px] font-black leading-tight text-white shadow active:scale-95`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {setup.fighter.equippedTechniques.map((techId, idx) => {
              const def = TECHNIQUE_CATALOG[techId];
              if (!def) return null;
              return (
                <button
                  key={techId}
                  type="button"
                  onPointerDown={(e) => {
                    if (e.button === 0 || e.pointerType !== "mouse") {
                      triggerAction(`technique_${idx}` as AttackActionKey);
                    }
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) {
                      triggerAction(`technique_${idx}` as AttackActionKey);
                    }
                  }}
                  className="flex-1 rounded-lg border border-amber-500/40 bg-amber-950/50 px-2 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-900/60 active:scale-95"
                >
                  [{idx + 1}] {def.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
