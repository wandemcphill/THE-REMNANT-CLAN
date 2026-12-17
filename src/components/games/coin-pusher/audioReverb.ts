'use client';

/**
 * Pure deterministic DSP & mechanical transition helpers for TRC Arena — Drop Zone Web Audio.
 * Generates stereo arcade glass-cabinet early reflections + studio stage reverb impulse
 * responses, cached metallic noise transients, spatial panning, and pusher stroke clank triggers.
 */

export type PusherStrokeStopType = 'forward_stop' | 'rear_stop';
export type PusherDirectionState = 'forward' | 'retracting' | 'paused';

export interface ArcadeReverbOptions {
  /** Total impulse tail length in seconds (default 1.35s) */
  durationSec?: number;
  /** Exponential decay rate for studio hall tail (default 3.2) */
  decayRate?: number;
  /** Strength of glass-cabinet metallic early reflections 0..1 (default 0.68) */
  earlyReflectionMix?: number;
  /** Deterministic PRNG seed (default 0x54524301) */
  seed?: number;
}

export interface StereoImpulseData {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  length: number;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a realistic two-stage stereo impulse response:
 * 1. Early reflections (7ms–49ms): Crisp alternating L/R taps modeling the tempered glass
 *    upper pegboard enclosure and brushed aluminum lower deck of a real arcade coin pusher.
 * 2. Diffuse studio stage tail (35ms–durationSec): Smoothly damped stereo hall tail where
 *    higher frequencies roll off organically faster than warm cabinet body resonance.
 */
export function generateArcadeReverbChannels(
  sampleRate: number,
  options: ArcadeReverbOptions = {},
): StereoImpulseData {
  const safeRate = Math.max(8000, Math.min(192000, Math.floor(sampleRate)));
  const durationSec = Math.max(0.25, Math.min(4.0, options.durationSec ?? 1.35));
  const decayRate = Math.max(0.8, Math.min(10.0, options.decayRate ?? 3.15));
  const earlyMix = Math.max(0, Math.min(1, options.earlyReflectionMix ?? 0.68));
  const seed = options.seed ?? 0x54524301;

  const length = Math.max(64, Math.floor(safeRate * durationSec));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rand = createMulberry32(seed);

  // Stage 1: Cabinet glass-box & metal-deck discrete early reflection taps
  const earlyTaps: Array<{ ms: number; gainL: number; gainR: number }> = [
    { ms: 7.5, gainL: 0.72, gainR: 0.28 },
    { ms: 13.2, gainL: 0.24, gainR: 0.66 },
    { ms: 19.8, gainL: 0.56, gainR: 0.34 },
    { ms: 27.4, gainL: 0.28, gainR: 0.52 },
    { ms: 36.5, gainL: 0.42, gainR: 0.38 },
    { ms: 47.0, gainL: 0.31, gainR: 0.36 },
  ];

  for (const tap of earlyTaps) {
    const idx = Math.floor((tap.ms / 1000) * safeRate);
    if (idx >= 0 && idx < length) {
      // Spread each reflection slightly over 3 samples for realistic glass/metal surface dispersion
      const spread = [0.62, 1.0, 0.44];
      for (let k = 0; k < spread.length; k++) {
        const pos = idx + k;
        if (pos < length) {
          const sign = k === 1 ? 1 : -0.65;
          left[pos] += tap.gainL * earlyMix * spread[k] * sign;
          right[pos] += tap.gainR * earlyMix * spread[k] * -sign;
        }
      }
    }
  }

  // Stage 2: Smoothly low-pass damped stereo diffuse studio hall tail
  const preDelaySamples = Math.floor(0.022 * safeRate);
  let lpL = 0;
  let lpR = 0;

  for (let i = preDelaySamples; i < length; i++) {
    const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
    // Smooth fade-in over first 18ms so early reflections stay crisp
    const fadeIn = Math.min(1, (i - preDelaySamples) / Math.max(1, safeRate * 0.018));
    const envelope = fadeIn * Math.pow(1 - progress, decayRate);

    // Progressive low-pass coefficient: starts bright inside cabinet, warms over time
    const alpha = Math.max(0.08, 0.52 - progress * 0.4);
    const whiteL = rand() * 2 - 1;
    const whiteR = rand() * 2 - 1;

    lpL += alpha * (whiteL - lpL);
    lpR += alpha * (whiteR - lpR);

    left[i] += lpL * envelope * 0.62;
    right[i] += lpR * envelope * 0.62;
  }

  // Peak-normalize safely to <= 0.85 to guarantee clean headroom in ConvolverNode
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  if (peak > 0.85) {
    const scale = 0.85 / peak;
    for (let i = 0; i < length; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }

  return { left, right, sampleRate: safeRate, length };
}

/**
 * Generates deterministic band-rich metallic noise samples for mechanical clanks,
 * solenoid latches, and coin-on-steel rail scrapes.
 */
export function generateNoiseBurstSamples(
  sampleRate: number,
  durationSec = 0.25,
  seed = 0x7a11c0de,
): Float32Array {
  const safeRate = Math.max(8000, Math.min(192000, Math.floor(sampleRate)));
  const len = Math.max(32, Math.floor(safeRate * Math.max(0.02, durationSec)));
  const out = new Float32Array(len);
  const rand = createMulberry32(seed);
  for (let i = 0; i < len; i++) {
    out[i] = rand() * 2 - 1;
  }
  return out;
}

/**
 * Detects mechanical pusher stroke dead-center reversals while the pusher is running.
 * - forward -> retracting => 'forward_stop' (heavy front cam bumper clank)
 * - retracting -> forward => 'rear_stop' (rear steel rail latch clank)
 */
export function detectPusherStrokeEvent(
  prevDirection: PusherDirectionState | null,
  nextDirection: PusherDirectionState,
  pusherRunning: boolean,
): PusherStrokeStopType | null {
  if (!pusherRunning || !prevDirection || prevDirection === nextDirection) {
    return null;
  }
  if (prevDirection === 'forward' && nextDirection === 'retracting') {
    return 'forward_stop';
  }
  if (prevDirection === 'retracting' && nextDirection === 'forward') {
    return 'rear_stop';
  }
  return null;
}

/**
 * Maps a coin's 3D cabinet world X position into subtle stereo panning [-0.75, 0.75].
 */
export function computeSpatialPan(worldX: number, shelfHalfWidth = 2.15): number {
  if (!Number.isFinite(worldX) || shelfHalfWidth <= 0) return 0;
  const normalized = worldX / shelfHalfWidth;
  return Math.max(-0.75, Math.min(0.75, normalized * 0.75));
}
