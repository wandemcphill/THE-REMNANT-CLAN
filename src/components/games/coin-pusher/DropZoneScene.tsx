'use client';

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AnimationPhase,
  BroadcastCameraShot,
  CoinSimulationEvent,
  DropZoneVisualData,
} from '@/lib/games/coin-pusher/types';
import { createArcadeCabinet } from './ArcadeCabinet';
import { createCoinDropBoard } from './CoinDropBoard';
import { createCoinDropper } from './CoinDropper';
import { createCoinPlayfield } from './CoinPlayfield';
import { createCoinPusher } from './CoinPusher';
import { createCollectionPit } from './CollectionPit';
import { createCoinTokenManager } from './CoinToken';
import { createPlayerPodiums } from './PlayerPodiums';
import { DropZoneCameraController } from './DropZoneCamera';
import { CoinPhysicsVisualBridge } from './CoinPhysics';
import { createProceduralTextureRegistry } from './textures';
import {
  detectPusherStrokeEvent,
  type PusherDirectionState,
  type PusherStrokeStopType,
} from './audioReverb';

export interface DropZoneSceneCallbacks {
  onCoinEvent?: (event: CoinSimulationEvent) => void;
  onPusherStroke?: (stopType: PusherStrokeStopType, intensity: number) => void;
  onPlaybackComplete?: (simulationId: string) => void;
  onAnimationPhaseChange?: (phase: AnimationPhase) => void;
  onIndicatorMove?: (normalizedPosition: number) => void;
  onWebGLContextError?: (message: string) => void;
}

export interface DropZoneSceneOptions {
  container: HTMLElement;
  initialData: DropZoneVisualData;
  lowData: boolean;
  showPodiums: boolean;
  isTitleScreen: boolean;
  callbacks: DropZoneSceneCallbacks;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Full-bleed Three.js studio scene engine for TRC Arena — Drop Zone.
 * Mounted once inside an isolated React container ref; immune to React HUD re-renders,
 * software-WebGL paced via afterDraw(), and cleanly disposes all GPU resources.
 */
export class DropZoneSceneEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraCtrl: DropZoneCameraController;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly isSoftwareGl: boolean;
  private readonly reducedMotion: boolean;

  private readonly textures: ReturnType<typeof createProceduralTextureRegistry>;
  private readonly cabinet: ReturnType<typeof createArcadeCabinet>;
  private readonly dropBoard: ReturnType<typeof createCoinDropBoard>;
  private readonly dropper: ReturnType<typeof createCoinDropper>;
  private readonly playfield: ReturnType<typeof createCoinPlayfield>;
  private readonly pusher: ReturnType<typeof createCoinPusher>;
  private readonly pit: ReturnType<typeof createCollectionPit>;
  private readonly coinManager: ReturnType<typeof createCoinTokenManager>;
  private readonly podiums: ReturnType<typeof createPlayerPodiums>;
  private readonly physicsBridge: CoinPhysicsVisualBridge;

  private callbacks: DropZoneSceneCallbacks;
  private currentData: DropZoneVisualData;
  private paused = false;
  private isTitleScreen: boolean;
  private disposed = false;
  private frameId = 0;
  private lastNow = performance.now();
  private elapsed = 0;
  private excitement = 0;
  private lastPhase: AnimationPhase = 'idle';
  private lastPusherDirection: PusherDirectionState | null = null;
  private indicatorPhase = 0;
  private currentNormalizedDropPos = 0;
  private externalTargetPosition: number | null = null;
  private carriageArmed = false;
  private lastIndicatorNotify = 0;
  private resizeObserver: ResizeObserver | null = null;
  private handleContextLost: (e: Event) => void;
  private handleContextRestored: () => void;

  constructor(options: DropZoneSceneOptions) {
    this.container = options.container;
    this.currentData = options.initialData;
    this.callbacks = options.callbacks;
    this.isTitleScreen = options.isTitleScreen;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    // 1. Modern WebGLRenderer with ACES Filmic tone mapping & software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !options.lowData,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl || options.lowData ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !options.lowData;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('data-testid', 'dropzone-webgl-canvas');
    this.container.appendChild(canvas);

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      if (this.disposed) return;
      this.callbacks.onWebGLContextError?.('WebGL context lost — attempting automatic recovery.');
    };
    this.handleContextRestored = () => {
      this.callbacks.onWebGLContextError?.('');
    };
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // 2. Scene, Horizon-Matched Fog & Studio RoomEnvironment Reflections
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090e);
    this.scene.fog = new THREE.FogExp2(0x07090e, 0.036);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // 3. Balanced TV Studio Lighting Rig (warm golden key + cool studio fill + electric blue rim)
    const hemi = new THREE.HemisphereLight(0x7cb8ff, 0x1e1810, 0.72);
    hemi.position.set(0, 14, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
    keyLight.position.set(4.8, 9.8, 6.2);
    keyLight.castShadow = !this.isSoftwareGl && !options.lowData;
    keyLight.shadow.mapSize.width = options.lowData ? 512 : 1024;
    keyLight.shadow.mapSize.height = options.lowData ? 512 : 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    const d = 5.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    // Cool electric-blue studio rim light from rear-left
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-6.5, 6.5, -5.5);
    this.scene.add(rimLight);

    // Local warm cabinet spotlight illuminating the coin shelf & embossed denominations
    const shelfSpot = new THREE.PointLight(0xffe7b3, 3.8, 10, 1.5);
    shelfSpot.position.set(0, 3.35, 1.15);
    this.scene.add(shelfSpot);

    // Restrained emerald pit under-glow
    const pitLight = new THREE.PointLight(0x10b981, 1.6, 4.8, 1.8);
    pitLight.position.set(0, 1.38, 1.85);
    this.scene.add(pitLight);

    // 4. Procedural PBR Textures & All Composite 3D Assemblies
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureRegistry(maxAniso, options.lowData);

    const mc = options.initialData.machineConfig;
    const pc = options.initialData.pusherConfig;

    this.cabinet = createArcadeCabinet(mc, this.textures, options.lowData);
    this.dropBoard = createCoinDropBoard(mc, this.textures, this.isSoftwareGl, options.lowData);
    this.dropper = createCoinDropper(mc, this.textures);
    this.playfield = createCoinPlayfield(mc, this.textures);
    this.pusher = createCoinPusher(mc, pc, this.textures);
    this.pit = createCollectionPit(mc, this.textures, this.isSoftwareGl, options.lowData);
    this.coinManager = createCoinTokenManager(this.textures, options.lowData);
    this.podiums = createPlayerPodiums(this.textures, options.lowData);
    this.podiums.setVisible(options.showPodiums);

    this.scene.add(
      this.cabinet.group,
      this.dropBoard.group,
      this.dropper.group,
      this.playfield.group,
      this.pusher.group,
      this.pit.group,
      this.coinManager.group,
      this.podiums.group,
    );

    // 5. Camera & Physics Visual Bridge
    this.cameraCtrl = new DropZoneCameraController(width / height);
    this.cameraCtrl.setTitleMode(this.isTitleScreen);
    this.physicsBridge = new CoinPhysicsVisualBridge(options.initialData);

    // Initial board & player sync
    this.applyVisualData(options.initialData);

    // Pre-warm shaders on GPU devices (skip on software WebGL per threejs skill)
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraCtrl.camera);
    }

    // Responsive ResizeObserver
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }

    this.lastNow = performance.now();
    this.startLoop();
  }

  public setCallbacks(callbacks: DropZoneSceneCallbacks): void {
    this.callbacks = callbacks;
  }

  public setTitleMode(isTitle: boolean): void {
    this.isTitleScreen = isTitle;
    this.cameraCtrl.setTitleMode(isTitle);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setCameraPreset(preset: BroadcastCameraShot, focusPlayerIndex?: number): void {
    this.cameraCtrl.setPreset(preset, focusPlayerIndex);
  }

  public triggerPodiumBuzzer(playerId: string): void {
    this.podiums.triggerBuzzerPress(playerId);
  }

  public setExternalTargetPosition(normX: number | null): void {
    this.externalTargetPosition = normX;
  }

  public setCarriageArmed(armed: boolean): void {
    this.carriageArmed = armed;
  }

  public setShowPodiums(visible: boolean): void {
    this.podiums.setVisible(visible);
  }

  public getCurrentDropPosition(): number {
    return this.currentNormalizedDropPos;
  }

  public applyVisualData(data: DropZoneVisualData): void {
    this.currentData = data;
    const { startedNewSimulation } = this.physicsBridge.syncData(data);

    // Sync coin meshes from active boardState (+ coinToDrop when starting simulation)
    if (startedNewSimulation) {
      const coinsForPlayback = [...data.initialBoardState.coins];
      if (data.coinToDrop && !coinsForPlayback.some((c) => c.coinId === data.coinToDrop.coinId)) {
        coinsForPlayback.push({ ...data.coinToDrop, physicsState: 'upper_drop' });
      }
      this.coinManager.syncCoins(coinsForPlayback);
      this.coinManager.syncPitDisplayCoins(data.initialBoardState.pitDisplayCoins);
    } else if (!this.physicsBridge.isAnimatingDrop()) {
      this.coinManager.syncCoins(data.boardState.coins);
      this.coinManager.syncPitDisplayCoins(data.boardState.pitDisplayCoins);
    }

    this.dropper.setControlMode(
      data.dropControlMode,
      data.fixedSlotCount ?? data.machineConfig.fixedDropSlots,
    );
    if (data.coinToDrop) {
      this.dropper.setPreviewCoin(data.coinToDrop);
    }

    this.podiums.syncPlayers(data.players, data.activePlayer.playerId);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.cameraCtrl.resize(w, h);
    this.renderer.setSize(w, h);
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      if (this.disposed) return;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        let polls = 0;
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          polls += 1;
          // Some software renderers never signal the fence. Stop waiting so the pusher keeps moving.
          if (state === gl.UNSIGNALED && polls < 6) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(cb, 85);
      }
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastNow) / 1000;
      this.lastNow = now;
      // Clamped dt for visual damping/particles, and real-time playbackDt for precomputed
      // keyframe interpolation so software WebGL (4–8 FPS) stays at true 1.0x speed.
      const dt = Math.min(Math.max(rawDt, 0.001), 0.08);
      const playbackDt = Math.min(Math.max(rawDt, 0.001), 0.35);

      if (!this.paused) {
        this.elapsed += playbackDt;
        this.excitement = Math.max(0, this.excitement - playbackDt * 1.15);
      }

      // 1. Update upper targeting carriage position
      const isAnim = this.physicsBridge.isAnimatingDrop();
      const isReady =
        this.carriageArmed &&
        !this.isTitleScreen &&
        !this.paused &&
        !isAnim &&
        this.currentData.dropsRemaining > 0 &&
        this.currentData.dropPhase === 'ready';

      if (this.externalTargetPosition !== null && !isAnim && !this.paused && !this.isTitleScreen) {
        // Smoothly glide 3D gantry carriage toward computer's selected drop position
        const lerpAlpha = 1 - Math.exp(-7.5 * dt);
        this.currentNormalizedDropPos +=
          (this.externalTargetPosition - this.currentNormalizedDropPos) * lerpAlpha;
        if (now - this.lastIndicatorNotify > 50) {
          this.lastIndicatorNotify = now;
          this.callbacks.onIndicatorMove?.(this.currentNormalizedDropPos);
        }
      } else if (
        this.carriageArmed &&
        this.currentData.dropControlMode === 'moving_indicator' &&
        !isAnim &&
        !this.paused &&
        !this.isTitleScreen
      ) {
        this.indicatorPhase += playbackDt * 1.15;
        this.currentNormalizedDropPos = Math.sin(this.indicatorPhase) * 0.92;
        if (now - this.lastIndicatorNotify > 65) {
          this.lastIndicatorNotify = now;
          this.callbacks.onIndicatorMove?.(this.currentNormalizedDropPos);
        }
      } else if (this.currentData.dropControlMode === 'fixed_slots') {
        this.currentNormalizedDropPos = this.currentData.dropPosition;
      }

      this.dropper.setTargetPosition(
        isAnim ? this.currentData.dropPosition : this.currentNormalizedDropPos,
        isReady,
        this.carriageArmed && !isAnim && this.currentData.dropsRemaining > 0,
      );

      // 2. Step physics playback or continuous idle pusher at real-time speed
      const phys = this.physicsBridge.step(playbackDt, this.paused);
      this.pusher.setFrontFaceZ(phys.pusherZ, phys.pusherRunning);

      if (!this.paused && !this.isTitleScreen) {
        const strokeStop = detectPusherStrokeEvent(
          this.lastPusherDirection,
          phys.pusherDirection,
          phys.pusherRunning,
        );
        if (strokeStop) {
          const strokeIntensity = isAnim ? 0.72 : 0.42;
          this.callbacks.onPusherStroke?.(strokeStop, strokeIntensity);
        }
      }
      this.lastPusherDirection = phys.pusherRunning ? phys.pusherDirection : 'paused';

      if (phys.frameCoins) {
        for (let i = 0; i < phys.frameCoins.length; i++) {
          const fc = phys.frameCoins[i];
          this.coinManager.updateCoinTransform(
            fc.coinId,
            fc.x,
            fc.y,
            fc.z,
            fc.rx,
            fc.ry,
            fc.rz,
            fc.state !== 'queued',
          );
        }
      }

      // 3. Dispatch timed coin simulation events (peg flash, particles, pit flare, audio, score popup)
      for (let i = 0; i < phys.firedEvents.length; i++) {
        const ev = phys.firedEvents[i];
        if (ev.type === 'peg_hit') {
          this.dropBoard.flashPeg(ev.position);
          this.coinManager.spawnSparkBurst(ev.position.x, ev.position.y, ev.position.z + 0.08, 0x38bdf8, 4);
        } else if (ev.type === 'shelf_land') {
          this.coinManager.spawnSparkBurst(ev.position.x, ev.position.y + 0.05, ev.position.z, 0xfde68a, 6);
        } else if (ev.type === 'pit_collect') {
          this.pit.triggerCollectionFlash(ev.intensity);
          this.excitement = Math.min(1.4, this.excitement + 0.55);
          this.cameraCtrl.addTrauma(0.22 + ev.intensity * 0.18);
          const sparkColor =
            ev.visualTier === 'emerald'
              ? 0x34d399
              : ev.visualTier === 'gold'
                ? 0xfde68a
                : 0x38bdf8;
          this.coinManager.spawnSparkBurst(ev.position.x, ev.position.y + 0.2, ev.position.z, sparkColor, 10);
        }
        this.callbacks.onCoinEvent?.(ev);
      }

      if (phys.animationPhase !== this.lastPhase) {
        this.lastPhase = phys.animationPhase;
        this.callbacks.onAnimationPhaseChange?.(phys.animationPhase);
      }

      if (phys.completedSimulationId) {
        this.coinManager.syncCoins(this.currentData.finalBoardState.coins);
        this.coinManager.syncPitDisplayCoins(this.currentData.finalBoardState.pitDisplayCoins);
        this.callbacks.onPlaybackComplete?.(phys.completedSimulationId);
      }

      // 4. Update visual accents, particles & damped camera
      this.cabinet.update(this.elapsed, this.excitement);
      this.dropBoard.update(dt);
      this.pit.update(dt);
      this.podiums.update(this.elapsed);
      this.coinManager.updateParticles(dt);
      this.cameraCtrl.update(
        dt,
        this.elapsed,
        phys.animationPhase,
        phys.trackedCoinPos,
        this.reducedMotion,
      );

      // 5. Render frame
      this.renderer.render(this.scene, this.cameraCtrl.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.cabinet.dispose();
    this.dropBoard.dispose();
    this.dropper.dispose();
    this.playfield.dispose();
    this.pusher.dispose();
    this.pit.dispose();
    this.coinManager.dispose();
    this.podiums.dispose();
    this.textures.dispose();
    this.envRenderTarget.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
