"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { TECHNIQUE_CATALOG } from "@/lib/boxing/rules";
import { BoxingClipLibrary } from "./animations/ClipLibraryLoader";
import { buildBoxerRig, type LoadedFighterRig } from "./characters/FighterRigBuilder";
import {
  BoxingMatchEngine,
  type AttackActionKey,
  type HudSnapshot,
  type UpperBodyZone,
} from "./combat/BoxingMatchEngine";
import { BoxingSoundEngine } from "./combat/BoxingSoundEngine";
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
import { buildBoxingVenue, type BoxingVenueHandle } from "./venue/BoxingVenueBuilder";
import { HybridTouchControls } from "./controls/HybridTouchControls";
import { BoxingImpactEffects } from "./engine/BoxingImpactEffects";

export function TrcBoxingGame({ setup, bridge }: TrcBoxingGameModuleProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BoxingMatchEngine | null>(null);
  const camRef = useRef<BoxingCameraController | null>(null);
  const soundRef = useRef<BoxingSoundEngine | null>(null);
  const submittedRef = useRef(false);
  const replayFramesRef = useRef<string[]>([]);

  const [qualityTier, setQualityTier] = useState<QualityTier>(setup.qualityTier);
  const [cameraRig, setCameraRig] = useState<BroadcastCameraRig>("auto");
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [sceneEpoch, setSceneEpoch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fpsDisplay, setFpsDisplay] = useState(60);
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
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let pmremTarget: THREE.WebGLRenderTarget | null = null;
    let venue: BoxingVenueHandle | null = null;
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
    let activeTier: QualityTier = qualityTier;
    const preset = QUALITY_PRESETS[activeTier];

    renderer = new THREE.WebGLRenderer({
      antialias: preset.antialias,
      powerPreference: activeTier === "low" ? "low-power" : "high-performance",
      alpha: false,
    });
    const gl = renderer.getContext();
    const isSoftware = detectSoftwareWebGL(gl);
    if (isSoftware && activeTier !== "low") {
      activeTier = "low";
    }
    const effectivePreset = QUALITY_PRESETS[activeTier];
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
      e.preventDefault();
      setContextLost(true);
      bridge.onWebglStateChange?.({ contextLost: true, fps: 0, tier: activeTier });
    };
    const onContextRestored = () => {
      setContextLost(false);
      setSceneEpoch((n) => n + 1);
      bridge.onWebglStateChange?.({ contextLost: false, fps: 60, tier: activeTier });
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    scene = new THREE.Scene();
    impactEffects = new BoxingImpactEffects(scene);
    scene.background = new THREE.Color("#070b14");
    scene.fog = new THREE.FogExp2("#070b14", 0.022);

    if (effectivePreset.usePbrEnv) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      pmremTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = pmremTarget.texture;
      scene.environmentIntensity = 0.65;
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

    (async () => {
      try {
        setLoading(true);
        setLoadError(null);
        const [loadedVenue, pRig, cRig] = await Promise.all([
          buildBoxingVenue(effectivePreset, renderer!, setup.ringId ?? "trc_championship"),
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
          pRig.dispose();
          cRig.dispose();
          return;
        }

        venue = loadedVenue;
        playerRig = pRig;
        cpuRig = cRig;
        scene.add(venue.group, pRig.root, cRig.root);

        const matchEngine = new BoxingMatchEngine({
          setup,
          playerRig: pRig,
          cpuRig: cRig,
          clips,
          sound: sound!,
          ringSurfaceY: venue.ringSurfaceY,
          onCameraShake: (strength) => camCtrl.triggerImpactShake(strength),
          onImpact: (position, kind) => impactEffects?.trigger(position, kind),
        });
        engineRef.current = matchEngine;
        setLoading(false);

        let prevMs = performance.now();
        let hudSyncAccum = 0;
        let sbAccum = 0;
        let replayAccum = 0;
        replayFramesRef.current = [];
        let fpsFrames = 0;
        let fpsElapsed = 0;
        let elapsedTotal = 0;

        const frame = (nowMs: number) => {
          if (disposed) return;
          rafId = requestAnimationFrame(frame);

          const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
          prevMs = nowMs;
          elapsedTotal += dt;
          fpsFrames += 1;
          fpsElapsed += dt;

          const { excitement } = matchEngine.update(dt);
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

          camCtrl.update({
            dt,
            playerPos: matchEngine.player.pos,
            opponentPos: matchEngine.cpu.pos,
            ringSurfaceY: venue?.ringSurfaceY ?? 1.05,
            phase: camPhase,
          });
          impactEffects?.update(dt, camCtrl.camera);

          if (renderer && scene) {
            renderer.render(scene, camCtrl.camera);
            replayAccum += dt;
            if (
              replayAccum >= 0.28 &&
              (matchEngine.phase === "fighting" || matchEngine.phase === "knockdown")
            ) {
              replayAccum = 0;
              try {
                const frameUrl = renderer.domElement.toDataURL("image/jpeg", 0.58);
                replayFramesRef.current.push(frameUrl);
                if (replayFramesRef.current.length > 28) {
                  replayFramesRef.current.shift();
                }
              } catch {
                // Ignore tainted canvas readback errors gracefully
              }
            }
            if (effectivePreset.postFence) fenceGpuFrame(gl);
          }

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

          if (fpsElapsed >= 1.0) {
            const fps = Math.round(fpsFrames / fpsElapsed);
            setFpsDisplay(fps);
            bridge.onWebglStateChange?.({ contextLost: false, fps, tier: activeTier });
            fpsFrames = 0;
            fpsElapsed = 0;
          }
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
      engineRef.current = null;
      sound?.dispose();
      soundRef.current = null;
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

  // Desktop keyboard bindings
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      downKeys.add(e.code);
      syncMove();
      const eng = engineRef.current;
      if (!eng) return;
      const map: Record<string, AttackActionKey> = {
        KeyJ: "jab",
        KeyK: "cross",
        KeyL: "hook_left",
        KeyP: "hook_right",
        KeyY: "uppercut_left",
        KeyU: "uppercut_right",
        KeyB: "body_hook_left",
        KeyN: "body_hook_right",
        KeyH: "power_punch",
        KeyQ: "slip_left",
        KeyE: "slip_right",
        ShiftLeft: "bob_weave",
        Digit1: "technique_0",
        Digit2: "technique_1",
        Digit3: "technique_2",
      };
      if (e.code === "Space" || e.code === "KeyC" || map[e.code]) e.preventDefault();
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
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const triggerAction = useCallback((action: AttackActionKey) => {
    engineRef.current?.triggerPlayerAction(action);
  }, []);

  const setMoveDir = useCallback((x: number, z: number) => {
    if (!engineRef.current) return;
    engineRef.current.moveInputX = x;
    engineRef.current.moveInputZ = z;
  }, []);

  const setGuard = useCallback((held: boolean) => {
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
          <span className="text-[10px] text-slate-400">{fpsDisplay} FPS</span>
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

        {/* Quality Tier + Audio + Exit Controls */}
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

      {/* 3D WebGL Arena Viewport (responsive height across 360x800 portrait & 800x360 mobile landscape) */}
      <div className="relative h-[46vh] min-h-[180px] sm:min-h-[260px] max-h-[540px] w-full bg-slate-950">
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
          {hud.lastCallout && hud.phase === "fighting" && (
            <div className="rounded bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
              {hud.lastCallout}
            </div>
          )}
        </div>

        {hud.phase === "intro" && !loading && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2">
            <button
              type="button"
              onClick={() => engineRef.current?.skipIntro()}
              className="rounded-full bg-amber-500 px-4 py-1.5 text-xs font-black text-slate-950 shadow-lg hover:bg-amber-400"
            >
              Touch Gloves & Start Bell
            </button>
          </div>
        )}

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
            <p className="mt-2 text-xs font-semibold text-slate-300">
              Loading fighters, CC0 combat clips & TRC Championship Ring...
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

        {/* Post-Fight Decision Modal */}
        {hud.phase === "finished" && hud.outcome && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/88 p-4 backdrop-blur-sm"
            data-testid="boxing-match-summary"
          >
            <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-slate-900 p-4 text-center shadow-2xl">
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
                  Export 9:16 WhatsApp Status Video Highlight
                </button>
                <button
                  type="button"
                  onClick={bridge.onExitBout}
                  className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
                >
                  Save Record & Return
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

      {/* Touch-Friendly Mobile + Desktop Control Deck */}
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
        {/* Left: Footwork Pad + Guard / Slip */}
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
              className="h-10 w-10 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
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
              className="h-10 w-10 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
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
              className="h-10 w-10 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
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
              className="h-10 w-10 rounded-lg bg-slate-800 text-xs font-bold active:bg-amber-500 active:text-slate-950"
            >
              R
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-center text-[9px] font-bold text-slate-400">
              SPACE = HEAD GUARD · C = BODY GUARD
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => triggerAction("slip_left")}
                className="flex-1 rounded-lg bg-slate-800 px-2 py-2 text-[11px] font-bold hover:bg-slate-700"
              >
                Slip L
              </button>
              <button
                type="button"
                onClick={() => triggerAction("bob_weave")}
                className="flex-1 rounded-lg bg-slate-800 px-2 py-2 text-[11px] font-bold hover:bg-slate-700"
              >
                Weave
              </button>
              <button
                type="button"
                onClick={() => triggerAction("slip_right")}
                className="flex-1 rounded-lg bg-slate-800 px-2 py-2 text-[11px] font-bold hover:bg-slate-700"
              >
                Slip R
              </button>
            </div>
          </div>
        </div>

        {/* Right: Punches + Equipped Specialized Techniques */}
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ["jab", "LEAD JAB · J"],
                ["cross", "REAR STRAIGHT · K"],
                ["hook_left", "LEAD HOOK · L"],
                ["hook_right", "REAR HOOK · P"],
                ["uppercut_left", "LEAD UPPERCUT · Y"],
                ["uppercut_right", "REAR UPPERCUT · U"],
                ["body_hook_left", "LEAD BODY · B"],
                ["body_hook_right", "REAR BODY · N"],
              ] as const
            ).map(([act, label]) => (
              <button
                key={act}
                type="button"
                onClick={() => triggerAction(act)}
                data-testid={`control-${act}`}
                className="min-h-12 rounded-xl bg-gradient-to-b from-red-600 to-red-800 px-1 py-2 text-[9px] font-black leading-tight text-white shadow active:scale-95"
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
                  onClick={() => triggerAction(`technique_${idx}` as AttackActionKey)}
                  className="flex-1 rounded-lg border border-amber-500/40 bg-amber-950/50 px-2 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-900/60"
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
