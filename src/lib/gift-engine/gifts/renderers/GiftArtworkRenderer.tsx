'use client';

import { useEffect, useRef, useState } from 'react';
import type { GiftCatalogItem } from '../events/types';
import { drawProcedural3DGift } from './procedural3DGiftCanvas';

export interface GiftArtworkRendererProps {
  gift: GiftCatalogItem;
  sizePx?: number;
  animate?: boolean;
  lowData?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

const keyedImageCache = new Map<string, string>();
const keyingInFlight = new Map<string, Promise<string>>();

/**
 * Strips the outer solid-black studio backdrop from studio-rendered 3D gift JPEGs
 * using an edge-seeded BFS flood-fill + 1px luminance feathering, preserving interior
 * dark shadows (royal velvet, cast-iron pot interior, drum lacing) while producing
 * true alpha transparency with zero dark circular halo on any background.
 */
function keyOutStudioBackdrop(src: string): Promise<string> {
  const cached = keyedImageCache.get(src);
  if (cached) return Promise.resolve(cached);

  const pending = keyingInFlight.get(src);
  if (pending) return pending;

  const task = new Promise<string>((resolve) => {
    if (typeof document === 'undefined') {
      resolve(src);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const target = Math.min(384, Math.max(img.naturalWidth, img.naturalHeight) || 384);
        const canvas = document.createElement('canvas');
        canvas.width = target;
        canvas.height = target;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(src);
          return;
        }

        ctx.drawImage(img, 0, 0, target, target);
        const imageData = ctx.getImageData(0, 0, target, target);
        const data = imageData.data;
        const total = target * target;
        const visited = new Uint8Array(total);
        const isBackdrop = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const DARK_THRESHOLD = 36;

        const trySeed = (idx: number) => {
          if (visited[idx]) return;
          const off = idx * 4;
          const maxC = Math.max(data[off], data[off + 1], data[off + 2]);
          if (maxC <= DARK_THRESHOLD) {
            visited[idx] = 1;
            isBackdrop[idx] = 1;
            queue[tail++] = idx;
          }
        };

        for (let x = 0; x < target; x++) {
          trySeed(x);
          trySeed((target - 1) * target + x);
        }
        for (let y = 1; y < target - 1; y++) {
          trySeed(y * target);
          trySeed(y * target + (target - 1));
        }

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % target;
          const cy = (cur - cx) / target;

          if (cx > 0) trySeed(cur - 1);
          if (cx < target - 1) trySeed(cur + 1);
          if (cy > 0) trySeed(cur - target);
          if (cy < target - 1) trySeed(cur + target);
        }

        // Clear confirmed outer backdrop pixels
        for (let i = 0; i < total; i++) {
          if (isBackdrop[i]) {
            data[i * 4 + 3] = 0;
          }
        }

        // Soft 1-2px anti-aliased edge feathering on boundary pixels touching backdrop
        for (let y = 1; y < target - 1; y++) {
          for (let x = 1; x < target - 1; x++) {
            const idx = y * target + x;
            if (isBackdrop[idx]) continue;
            const touchesBg =
              isBackdrop[idx - 1] ||
              isBackdrop[idx + 1] ||
              isBackdrop[idx - target] ||
              isBackdrop[idx + target];
            if (touchesBg) {
              const off = idx * 4;
              const maxC = Math.max(data[off], data[off + 1], data[off + 2]);
              if (maxC < 72) {
                const factor = Math.max(0, Math.min(1, (maxC - 16) / 56));
                data[off + 3] = Math.round(data[off + 3] * factor);
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        const resultUrl = canvas.toDataURL('image/png');
        keyedImageCache.set(src, resultUrl);
        resolve(resultUrl);
      } catch {
        resolve(src);
      } finally {
        keyingInFlight.delete(src);
      }
    };
    img.onerror = () => {
      keyingInFlight.delete(src);
      resolve(src);
    };
    img.src = src;
  });

  keyingInFlight.set(src, task);
  return task;
}

/**
 * Universal 3D Non-SVG Gift Artwork Renderer.
 * - Studio-rendered 3D raster gifts (/src/assets/images/gift_*.jpg) undergo cached
 *   edge flood-fill black keying so they float with true transparent 3D silhouettes
 *   over any live stage or game screen without opaque backgrounds or black halos.
 * - Procedural 3D gifts (canvas://*) render live Phong-shaded 3D geometry on HTML5 Canvas.
 */
export function GiftArtworkRenderer({
  gift,
  sizePx = 164,
  animate = true,
  lowData = false,
  reducedMotion = false,
  className = '',
}: GiftArtworkRendererProps) {
  const isProceduralCanvas = gift.assetPath.startsWith('canvas://');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    isProceduralCanvas ? '' : keyedImageCache.get(gift.assetPath) ?? gift.assetPath
  );
  const [isKeyed, setIsKeyed] = useState<boolean>(() =>
    !isProceduralCanvas && keyedImageCache.has(gift.assetPath)
  );
  const shouldAnimate = animate && !reducedMotion;
  const auraType = gift.presentation.stageAura;

  useEffect(() => {
    if (isProceduralCanvas) return;
    const cached = keyedImageCache.get(gift.assetPath);
    if (cached) {
      setResolvedSrc(cached);
      setIsKeyed(true);
      return;
    }
    let cancelled = false;
    setResolvedSrc(gift.assetPath);
    setIsKeyed(false);
    keyOutStudioBackdrop(gift.assetPath).then((url) => {
      if (!cancelled) {
        setResolvedSrc(url);
        setIsKeyed(url !== gift.assetPath);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isProceduralCanvas, gift.assetPath]);

  useEffect(() => {
    if (!isProceduralCanvas) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, lowData ? 1 : 2);
    canvas.width = Math.round(sizePx * dpr);
    canvas.height = Math.round(sizePx * dpr);

    let rafId: number | null = null;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = shouldAnimate ? (now - startTime) / 1000 : 0.4;
      drawProcedural3DGift(ctx, gift.id, sizePx, t);
      ctx.restore();

      if (shouldAnimate) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(startTime);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isProceduralCanvas, gift.id, sizePx, shouldAnimate, lowData]);

  const secondaryAnimName = shouldAnimate ? gift.presentation.cssAnimationClass : undefined;
  const secondaryDuration = `${gift.durationMs}ms`;

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none bg-transparent ${className}`}
      style={{ width: sizePx, height: sizePx }}
    >
      {/* TikTok-style volumetric stage lighting & acoustic rings (scaled down in Low-Data) */}
      {!lowData && shouldAnimate && (
        <>
          {(auraType === 'halo' || auraType === 'ember' || auraType === 'steam') && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-full opacity-60 blur-2xl"
              style={{
                background: `radial-gradient(circle, ${gift.presentation.accentHex}77 0%, ${gift.presentation.secondaryHex}28 52%, transparent 74%)`,
              }}
            />
          )}

          {(auraType === 'ripple' || auraType === 'soundwave') && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 rounded-full border-2"
                style={{
                  borderColor: `${gift.presentation.accentHex}CC`,
                  animation: 'trc-ring-expand 1.2s cubic-bezier(0.16, 1, 0.3, 1) infinite',
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-4 rounded-full border-2"
                style={{
                  borderColor: `${gift.presentation.secondaryHex}99`,
                  animation: 'trc-ring-expand 1.2s cubic-bezier(0.16, 1, 0.3, 1) 0.4s infinite',
                }}
              />
            </>
          )}

          {(auraType === 'spotlight' || auraType === 'royal-rays' || auraType === 'beam') && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-12 overflow-visible opacity-75"
            >
              <div
                className="mx-auto h-full w-20 origin-bottom"
                style={{
                  background: `linear-gradient(to top, ${gift.presentation.accentHex}66, transparent)`,
                  animation: 'trc-beam-sweep 2.1s ease-in-out infinite',
                }}
              />
            </div>
          )}

          {auraType === 'net-flash' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-3xl border-2"
              style={{
                borderColor: `${gift.presentation.secondaryHex}DD`,
                boxShadow: `0 0 36px ${gift.presentation.accentHex}AA inset, 0 0 24px ${gift.presentation.secondaryHex}66`,
                animation: 'trc-net-flash 1s ease-out 0.25s 1 both',
              }}
            />
          )}
        </>
      )}

      {isProceduralCanvas ? (
        <canvas
          ref={canvasRef}
          aria-label={`${gift.name} — ${gift.subtitle}`}
          role="img"
          className="relative z-10 h-full w-full bg-transparent"
          style={{
            animation: secondaryAnimName
              ? `${secondaryAnimName} ${secondaryDuration} cubic-bezier(0.16, 1, 0.3, 1) both`
              : undefined,
          }}
        />
      ) : (
        <img
          src={resolvedSrc}
          alt={`${gift.name} — ${gift.subtitle}`}
          width={sizePx}
          height={sizePx}
          draggable={false}
          referrerPolicy="no-referrer"
          className="relative z-10 h-full w-full object-contain bg-transparent"
          style={{
            mixBlendMode: isKeyed ? 'normal' : 'screen',
            animation: secondaryAnimName
              ? `${secondaryAnimName} ${secondaryDuration} cubic-bezier(0.16, 1, 0.3, 1) both`
              : undefined,
            filter:
              lowData || reducedMotion
                ? 'contrast(1.06) saturate(1.08)'
                : `contrast(1.08) saturate(1.12) drop-shadow(0 12px 24px ${gift.presentation.accentHex}66)`,
          }}
        />
      )}
    </div>
  );
}


