"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Crop, Loader2, X, ZoomIn, ZoomOut } from "lucide-react";

interface AvatarCropModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => Promise<void>;
}

/**
 * Lightweight client-side HTML5 Canvas square avatar cropper.
 * Produces a 512x512 WebP (or PNG fallback) File ready for /api/upload.
 */
export function AvatarCropModal({
  file,
  onCancel,
  onConfirm,
}: AvatarCropModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBusy(false);
    setError(null);
    if (!file) {
      setImageEl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImageEl(img);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setError(null);
    };
    img.onerror = () => {
      setError("Could not decode the selected image file.");
      setImageEl(null);
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!file) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [file, busy, onCancel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageEl) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    const baseScale = Math.max(size / imageEl.width, size / imageEl.height);
    const scale = baseScale * zoom;
    const drawW = imageEl.width * scale;
    const drawH = imageEl.height * scale;
    const maxPanX = Math.max(0, (drawW - size) / 2);
    const maxPanY = Math.max(0, (drawH - size) / 2);
    const dx = (size - drawW) / 2 + (offsetX / 100) * maxPanX;
    const dy = (size - drawH) / 2 + (offsetY / 100) * maxPanY;

    ctx.drawImage(imageEl, dx, dy, drawW, drawH);
  }, [imageEl, zoom, offsetX, offsetY]);

  if (!file) return null;

  async function handleConfirm() {
    if (!imageEl) return;
    setBusy(true);
    setError(null);
    try {
      const out = document.createElement("canvas");
      out.width = 512;
      out.height = 512;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      const size = 512;
      const baseScale = Math.max(size / imageEl.width, size / imageEl.height);
      const scale = baseScale * zoom;
      const drawW = imageEl.width * scale;
      const drawH = imageEl.height * scale;
      const maxPanX = Math.max(0, (drawW - size) / 2);
      const maxPanY = Math.max(0, (drawH - size) / 2);
      const dx = (size - drawW) / 2 + (offsetX / 100) * maxPanX;
      const dy = (size - drawH) / 2 + (offsetY / 100) * maxPanY;

      ctx.drawImage(imageEl, dx, dy, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) => {
        out.toBlob((b) => resolve(b), "image/webp", 0.9);
      });
      if (!blob) throw new Error("Failed to encode cropped photo");

      const croppedFile = new File([blob], "avatar-cropped.webp", {
        type: blob.type || "image/webp",
      });
      await onConfirm(croppedFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not crop image");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Crop profile photo"
    >
      <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-5 text-[var(--trc-ink)] shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-[var(--trc-blue)]" />
            <h3 className="font-display text-base font-bold">Crop Profile Photo</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cancel crop"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--trc-border)] hover:border-[var(--trc-blue)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex justify-center">
          <div className="overflow-hidden rounded-3xl border-2 border-[var(--trc-blue)]/60 bg-black/40">
            <canvas
              ref={canvasRef}
              width={256}
              height={256}
              className="block h-56 w-56 sm:h-64 sm:w-64"
            />
          </div>
        </div>

        {error ? <p className="text-xs text-rose-400">{error}</p> : null}

        <div className="space-y-2.5 text-xs">
          <div className="flex items-center gap-2">
            <ZoomOut className="h-3.5 w-3.5 shrink-0 opacity-70" />
            <input
              type="range"
              aria-label="Zoom"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-full accent-[var(--trc-blue)]"
            />
            <ZoomIn className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block text-[11px] opacity-75">Horizontal</span>
              <input
                type="range"
                min={-100}
                max={100}
                step={2}
                value={offsetX}
                onChange={(e) => setOffsetX(Number(e.target.value))}
                className="w-full accent-[var(--trc-blue)]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] opacity-75">Vertical</span>
              <input
                type="range"
                min={-100}
                max={100}
                step={2}
                value={offsetY}
                onChange={(e) => setOffsetY(Number(e.target.value))}
                className="w-full accent-[var(--trc-blue)]"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="trc-btn-quiet px-4 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || !imageEl}
            className="trc-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{busy ? "Uploading..." : "Use Photo"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
