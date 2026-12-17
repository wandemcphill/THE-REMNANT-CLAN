"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getModeDisplayLabel, WHEEL_SLICES } from "@/lib/broadcast-wheel/config";
import { SoundEngine } from "@/lib/broadcast-wheel/audio/SoundEngine";
import { CelebrationEffects } from "@/lib/broadcast-wheel/celebration/CelebrationEffects";
import { WinnerController } from "@/lib/broadcast-wheel/controller/WinnerController";
import { PointerPhysics } from "@/lib/broadcast-wheel/physics/PointerPhysics";
import { RotationPhysics } from "@/lib/broadcast-wheel/physics/RotationPhysics";
import type {
  BroadcastSettings,
  SpinMode,
  SpinOptions,
  SpinResult,
  WheelState,
} from "@/lib/broadcast-wheel/types";
import { LEDAnimator } from "@/lib/broadcast-wheel/visuals/LEDAnimator";
import { WheelRenderer } from "@/lib/broadcast-wheel/visuals/WheelRenderer";
import "./broadcast-wheel.css";

export interface BroadcastWheelHandle {
  /**
   * Presentation only: lands on `index` (0..23). The caller owns winner selection
   * (server outcome for official draws). Invalid indices reject; there is no random fallback.
   */
  spinToSliceIndex(index: number, options?: SpinOptions): Promise<SpinResult>;
  replayLastSpin(): Promise<SpinResult | null>;
  dismissCelebration(): void;
  /** Fast-forwards an in-flight spin to its final frame (used by "skip"). */
  completeNow(): void;
  getStatus(): { state: WheelState; mode: SpinMode; pointerIndex: number };
}

export interface BroadcastWheelProps {
  /** Optional display text for the 24 slices. Never influences the outcome. */
  sliceLabels?: string[] | null;
  lowData?: boolean;
  muted?: boolean;
  reducedMotion?: boolean;
  /** Show the TRC Studio brand + mode pill. Default true. */
  showHud?: boolean;
  /** Smaller reserves/padding for modal and panel embeds. */
  compact?: boolean;
  /** Show the Replay button on the winner card. Default false. */
  allowReplay?: boolean;
  className?: string;
  /** Rendered instead of the canvas when 2D canvas is unavailable. */
  fallback?: ReactNode;
  onStateChange?: (state: WheelState, mode: SpinMode) => void;
  onSpinComplete?: (result: SpinResult) => void;
  onWinnerDismissed?: () => void;
  onUnavailable?: () => void;
}

interface Systems {
  controller: WinnerController;
  rotation: RotationPhysics;
  renderer: WheelRenderer;
  celebration: CelebrationEffects;
  sound: SoundEngine;
  dispose(): void;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * TRC Studio broadcast spin wheel (presentation layer).
 * Never picks a winner; callers pass the already-decided slice via the imperative handle.
 */
export const BroadcastWheel = forwardRef<BroadcastWheelHandle, BroadcastWheelProps>(
  function BroadcastWheel(
    {
      sliceLabels = null,
      lowData = false,
      muted = false,
      reducedMotion = false,
      showHud = true,
      compact = false,
      allowReplay = false,
      className = "",
      fallback = null,
      onStateChange,
      onSpinComplete,
      onWinnerDismissed,
      onUnavailable,
    },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    const wheelCanvasRef = useRef<HTMLCanvasElement>(null);
    const confettiCanvasRef = useRef<HTMLCanvasElement>(null);
    const overlayRef = useRef<HTMLDivElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const modeBannerRef = useRef<HTMLDivElement>(null);
    const avatarRef = useRef<HTMLDivElement>(null);
    const sliceTagRef = useRef<HTMLDivElement>(null);
    const nameRef = useRef<HTMLDivElement>(null);
    const subtitleRef = useRef<HTMLDivElement>(null);
    const detailsRef = useRef<HTMLDivElement>(null);
    const systemsRef = useRef<Systems | null>(null);

    const [unavailable, setUnavailable] = useState(false);
    const [mode, setMode] = useState<SpinMode>("warmup");
    const [telemetry, setTelemetry] = useState({ code: "00", color: WHEEL_SLICES[0].theme.midHex });
    const [errorToast, setErrorToast] = useState<string | null>(null);

    // Latest props for the long-lived systems.
    const live = useRef({
      lowData,
      muted,
      reducedMotion,
      sliceLabels,
      compact,
      onStateChange,
      onSpinComplete,
      onWinnerDismissed,
      onUnavailable,
    });
    live.current = {
      lowData,
      muted,
      reducedMotion,
      sliceLabels,
      compact,
      onStateChange,
      onSpinComplete,
      onWinnerDismissed,
      onUnavailable,
    };

    useEffect(() => {
      const wheelCanvas = wheelCanvasRef.current;
      const confettiCanvas = confettiCanvasRef.current;
      const overlayEl = overlayRef.current;
      const cardEl = cardRef.current;
      const modeBannerEl = modeBannerRef.current;
      const avatarEl = avatarRef.current;
      const sliceTagEl = sliceTagRef.current;
      const nameEl = nameRef.current;
      const subtitleEl = subtitleRef.current;
      const detailsGridEl = detailsRef.current;
      if (
        !wheelCanvas ||
        !confettiCanvas ||
        !overlayEl ||
        !cardEl ||
        !modeBannerEl ||
        !avatarEl ||
        !sliceTagEl ||
        !nameEl ||
        !subtitleEl ||
        !detailsGridEl
      ) {
        return;
      }

      let renderer: WheelRenderer;
      let celebration: CelebrationEffects;
      try {
        renderer = new WheelRenderer(wheelCanvas);
        celebration = new CelebrationEffects({
          confettiCanvas,
          overlayEl,
          cardEl,
          modeBannerEl,
          avatarEl,
          sliceTagEl,
          nameEl,
          subtitleEl,
          detailsGridEl,
        });
      } catch {
        // No 2D canvas (very old browser / jsdom): let the host show its own fallback.
        setUnavailable(true);
        live.current.onUnavailable?.();
        return;
      }

      const settings: BroadcastSettings = {
        muted: live.current.muted,
        reducedMotion: live.current.reducedMotion,
        lowData: live.current.lowData,
      };
      const rotation = new RotationPhysics(0);
      const pointer = new PointerPhysics();
      const leds = new LEDAnimator();
      const sound = new SoundEngine();
      const controller = new WinnerController(rotation, pointer, leds, sound, celebration, settings);

      renderer.setLabels(live.current.sliceLabels ?? null);
      renderer.setLayoutReserve(live.current.compact ? { top: 36, bottom: 28 } : null);

      let toastTimer: number | null = null;
      controller.on("stateChange", (state, spinMode) => {
        setMode(spinMode);
        live.current.onStateChange?.(state, spinMode);
      });
      controller.on("spinComplete", (result) => live.current.onSpinComplete?.(result));
      controller.on("error", (message) => {
        setErrorToast(message);
        if (toastTimer !== null) window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => setErrorToast(null), 3600);
      });

      const doResize = () => {
        const s = controller.getSettings();
        renderer.resize(s.lowData);
        celebration.resize(s.lowData);
      };
      doResize();

      let simTime = 0;
      let lastTelemetry = -1;
      const renderFrame = () => {
        const idx = rotation.getSliceIndexAtPointer();
        if (idx !== lastTelemetry) {
          lastTelemetry = idx;
          const slice = WHEEL_SLICES[idx];
          setTelemetry({ code: slice.shortCode, color: slice.theme.midHex });
        }
        renderer.render({
          angle: rotation.getAngle(),
          angularVelocity: rotation.getAngularVelocity(),
          pointerDeflection: pointer.getDeflection(),
          pointerImpactFlash: pointer.getImpactFlash(),
          ledBulbs: leds.getBulbs(),
          state: controller.getState(),
          winningIndex: controller.getWinningIndex(),
          time: simTime,
          settings: controller.getSettings(),
        });
      };
      renderFrame();

      let disposed = false;
      let rafId = 0;
      let last = performance.now();
      const tick = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        simTime += dt;
        controller.step(dt);
        renderFrame();
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);

      void Promise.all([
        loadImage("/broadcast-wheel/studio_stage.webp"),
        loadImage("/broadcast-wheel/trc_crest.webp"),
        document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve(),
      ]).then(([bg, crest]) => {
        if (disposed) return;
        renderer.setAssets(bg, crest);
        renderFrame();
      });

      const unlock = () => sound.unlock();
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock, { passive: true });

      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined" && rootRef.current) {
        ro = new ResizeObserver(() => doResize());
        ro.observe(rootRef.current);
      }

      systemsRef.current = {
        controller,
        rotation,
        renderer,
        celebration,
        sound,
        dispose() {
          disposed = true;
          window.cancelAnimationFrame(rafId);
          window.removeEventListener("pointerdown", unlock);
          window.removeEventListener("keydown", unlock);
          ro?.disconnect();
          if (toastTimer !== null) window.clearTimeout(toastTimer);
          controller.removeAllListeners();
          celebration.hide();
          sound.dispose();
        },
      };

      return () => {
        systemsRef.current?.dispose();
        systemsRef.current = null;
      };
    }, []);

    // Settings / labels pushed into the live systems.
    useEffect(() => {
      const s = systemsRef.current;
      if (!s) return;
      s.controller.setSettings({ muted, reducedMotion, lowData });
      s.renderer.resize(lowData);
      s.celebration.resize(lowData);
    }, [muted, reducedMotion, lowData]);

    useEffect(() => {
      systemsRef.current?.renderer.setLabels(sliceLabels ?? null);
    }, [sliceLabels]);

    useImperativeHandle(
      ref,
      () => ({
        spinToSliceIndex(index, options) {
          const s = systemsRef.current;
          if (!s) return Promise.reject(new Error("Broadcast wheel is unavailable."));
          // The controller validates 0..NUM_SLICES-1 and rejects with a RangeError (no random fallback).
          return s.controller.spinToSliceIndex(index, options);
        },
        replayLastSpin() {
          const s = systemsRef.current;
          return s ? s.controller.replayLastSpin() : Promise.resolve(null);
        },
        dismissCelebration() {
          const s = systemsRef.current;
          if (!s) return;
          s.controller.dismissCelebration();
          live.current.onWinnerDismissed?.();
        },
        completeNow() {
          const s = systemsRef.current;
          if (!s) return;
          for (let i = 0; i < 4000 && s.controller.getState() === "spinning"; i += 1) {
            s.controller.step(1 / 60);
          }
        },
        getStatus() {
          const s = systemsRef.current;
          return {
            state: s ? s.controller.getState() : "idle",
            mode: s ? s.controller.getMode() : "warmup",
            pointerIndex: s ? s.rotation.getSliceIndexAtPointer() : 0,
          };
        },
      }),
      [],
    );

    if (unavailable) {
      return <>{fallback}</>;
    }

    return (
      <div
        ref={rootRef}
        className={`trc-bw ${className}`.trim()}
        data-testid="broadcast-wheel"
        data-mode={mode}
      >
        <div className={`bw-root${compact ? " is-compact" : ""}`}>
          <canvas
            ref={wheelCanvasRef}
            className="bw-wheel-canvas"
            aria-label="TRC Studio broadcast spinning wheel"
          />
          <canvas ref={confettiCanvasRef} className="bw-confetti-canvas" aria-hidden="true" />

          <div className="bw-hud">
            <div className="hud-top">
              {showHud ? (
                <div className="brand-cluster">
                  <div className="brand-monogram">TRC</div>
                  <div className="brand-text">
                    <span className="brand-title">TRC Studio</span>
                    <span className="brand-sub">The Remnant Clan Broadcast</span>
                  </div>
                  <div className="mode-pill" data-mode={mode} role="status" aria-live="polite">
                    <span className="mode-dot" />
                    <span>{getModeDisplayLabel(mode)}</span>
                  </div>
                </div>
              ) : (
                <span />
              )}
            </div>
            <div className="hud-bottom">
              <div className="telemetry-readout" aria-live="off">
                <span className="telemetry-swatch" style={{ backgroundColor: telemetry.color }} />
                <span>SLICE #{telemetry.code}</span>
              </div>
            </div>
          </div>

          {errorToast ? (
            <div className="bw-error-toast" role="alert" style={{ display: "block" }}>
              {errorToast}
            </div>
          ) : null}

          <div
            ref={overlayRef}
            className="bw-winner-overlay"
            role="dialog"
            aria-modal="false"
            aria-label="Draw winner"
          >
            <div className="ticket-printer-frame">
              <div className="printer-slot" />
              <div ref={cardRef} className="winner-card">
                <div ref={modeBannerRef} className="winner-mode-banner" data-mode="official" />
                <div className="winner-identity">
                  <div ref={avatarRef} className="winner-avatar" />
                  <div className="winner-name-block">
                    <div ref={sliceTagRef} className="winner-slice-tag" />
                    <div ref={nameRef} className="winner-name" />
                    <div ref={subtitleRef} className="winner-subtitle" />
                  </div>
                </div>
                <div ref={detailsRef} className="winner-details-grid" />
                <div className="winner-actions">
                  {allowReplay ? (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => void systemsRef.current?.controller.replayLastSpin()}
                    >
                      Replay Spin
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      systemsRef.current?.controller.dismissCelebration();
                      live.current.onWinnerDismissed?.();
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
