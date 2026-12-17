'use client';

import { useEffect, useRef } from 'react';
import { applyApexSceneMotion } from './apexMotion';
import { buildApexSceneNode, isApexGift } from './apexScene';
import './apex.css';

export interface ApexGiftSceneProps {
  giftId: string;
  durationMs: number;
  sizePx: number;
  accentHex: string;
  lowData?: boolean;
  /** Reduced motion renders one static showcase pose instead of the choreography. */
  reducedMotion?: boolean;
}

/**
 * Tier 4 apex gift scene: layered habitat portal + animal cutout driven by the studio choreography.
 * Pure presentation. The rAF loop is cancelled and the DOM node removed on unmount or gift change.
 */
export function ApexGiftScene({
  giftId,
  durationMs,
  sizePx,
  accentHex,
  lowData = false,
  reducedMotion = false,
}: ApexGiftSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !isApexGift(giftId)) return;
    const scene = buildApexSceneNode(giftId);
    if (!scene) return;
    host.appendChild(scene);

    if (reducedMotion) {
      applyApexSceneMotion(scene, giftId, 0.62, true);
      return () => {
        scene.remove();
      };
    }

    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / durationMs));
      applyApexSceneMotion(scene, giftId, p, lowData);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    applyApexSceneMotion(scene, giftId, 0, lowData);
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      scene.remove();
    };
  }, [giftId, durationMs, lowData, reducedMotion]);

  return (
    <div
      ref={hostRef}
      data-testid="trc-apex-scene"
      data-gift-id={giftId}
      className="relative"
      style={
        {
          width: sizePx,
          height: sizePx,
          '--gift-primary': accentHex,
        } as React.CSSProperties
      }
    />
  );
}
