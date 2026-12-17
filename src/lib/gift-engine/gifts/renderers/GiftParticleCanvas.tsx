'use client';

import { useEffect, useRef } from 'react';
import {
  GiftParticleEngine,
  type ParticlePreset,
} from '../../shared/particles/particleEngine';
import type { AnimationQuality } from '../../shared/types';

export interface GiftParticleCanvasProps {
  eventId: string;
  preset: ParticlePreset;
  durationMs: number;
  lowData?: boolean;
  reducedMotion?: boolean;
  quality?: AnimationQuality;
  compact?: boolean;
  comboLevel?: number;
}

/**
 * Isolated HTML5 Canvas particle host.
 * Automatically resizes, pauses when hidden, and disposes cleanly on unmount or event change.
 */
export function GiftParticleCanvas({
  eventId,
  preset,
  durationMs,
  lowData = false,
  reducedMotion = false,
  quality = 'high',
  compact = false,
  comboLevel = 1,
}: GiftParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new GiftParticleEngine(canvas, {
      preset,
      durationMs,
      lowData,
      reducedMotion,
      quality,
      compact,
      comboLevel,
    });
    engine.start();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        engine.resize();
      });
      observer.observe(canvas);
    }

    return () => {
      observer?.disconnect();
      engine.dispose();
    };
  }, [eventId, preset, durationMs, lowData, reducedMotion, quality, compact, comboLevel]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="trc-gift-particle-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full bg-transparent"
    />
  );
}

