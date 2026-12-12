"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, ShieldCheck, Copy, Check, Upload, Sparkles, Lock } from "lucide-react";
import type { Profile } from "@/types/database";
import { ROLE_META, canUseTransferableSeal } from "@/lib/clan-config";

interface AntiCopySealStudioProps {
  profile: Profile;
}

export function AntiCopySealStudio({ profile }: AntiCopySealStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const watermarkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [customPhoto, setCustomPhoto] = useState<string | null>(profile.avatar_url);
  const [copiedHandleTag, setCopiedHandleTag] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setCustomPhoto(profile.avatar_url);
  }, [profile.avatar_url]);

  const eligible = canUseTransferableSeal(profile.role, profile.is_subscriber);
  const meta = ROLE_META[profile.role];
  const cleanHandle = (profile.tiktok_handle || `@${profile.username}`).startsWith("@")
    ? profile.tiktok_handle || `@${profile.username}`
    : `@${profile.tiktok_handle || profile.username}`;

  const protectedHandleSignature = `⟦TRC✦${profile.seal_serial_code}⟧ ${cleanHandle}`;

  useEffect(() => {
    if (!eligible) return;
    renderAvatarSeal();
    renderTransparentBadge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customPhoto, profile.seal_serial_code, profile.role, eligible]);

  function drawGuillocheRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    baseRadius: number,
    strokeStyle: string
  ) {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    const steps = 720;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      // High-frequency security rosette wave difficult to clean-crop from low-res screenshots
      const r =
        baseRadius +
        Math.sin(t * 28) * 5.5 +
        Math.cos(t * 14) * 3.2 +
        Math.sin(t * 56) * 1.4;
      const x = cx + r * Math.cos(t);
      const y = cy + r * Math.sin(t);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawCurvedText(
    ctx: CanvasRenderingContext2D,
    str: string,
    cx: number,
    cy: number,
    radius: number,
    startAngle: number,
    clockwise = true
  ) {
    ctx.save();
    ctx.font = "bold 17px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = meta.sealTheme.primary;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const charAngle = 0.055 * (clockwise ? 1 : -1);
    const totalAngle = charAngle * (str.length - 1);
    let angle = startAngle - totalAngle / 2;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      ctx.rotate(angle + (clockwise ? Math.PI / 2 : -Math.PI / 2));
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      angle += charAngle;
    }
    ctx.restore();
  }

  function renderAvatarSeal() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 640;
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Outer Obsidian + Metallic Seal Backdrop
    const bgGrad = ctx.createRadialGradient(cx, cy, 80, cx, cy, 315);
    bgGrad.addColorStop(0, meta.sealTheme.ringBg);
    bgGrad.addColorStop(1, "#050507");

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 312, 0, Math.PI * 2);
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = meta.sealTheme.primary;
    ctx.stroke();
    ctx.restore();

    // Intricate Anti-Copy Guilloche Filigree Rings
    drawGuillocheRing(ctx, cx, cy, 290, `${meta.sealTheme.primary}66`);
    drawGuillocheRing(ctx, cx, cy, 250, `${meta.sealTheme.secondary}88`);

    // Inner metallic border
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = meta.sealTheme.primary;
    ctx.stroke();

    // Top & Bottom Curved Identity Text (Bakes exact @handle + Serial Code into the ring!)
    const topBanner = `★ THE REMNANT CLAN · ${meta.sealTheme.title} ★`;
    const bottomBanner = `${cleanHandle.toUpperCase()} · ID:${profile.seal_serial_code}`;
    drawCurvedText(ctx, topBanner, cx, cy, 268, -Math.PI / 2, true);
    drawCurvedText(ctx, bottomBanner, cx, cy, 268, Math.PI / 2, false);

    const drawForegroundCrestAndMicroWatermark = () => {
      // Subtle diagonal anti-screenshot micro-watermark over portrait edge
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI / 7);
      ctx.font = "600 11px monospace";
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.textAlign = "center";
      for (let y = -160; y <= 160; y += 64) {
        ctx.fillText(
          `TRC VERIFIED ${profile.seal_serial_code} ${cleanHandle} · DO NOT COPY`,
          0,
          y
        );
      }
      ctx.restore();

      // Bottom Crown Pill Seal
      ctx.save();
      ctx.fillStyle = "#08080C";
      ctx.strokeStyle = meta.sealTheme.primary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx - 98, cy + 178, 196, 44, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.sealTheme.primary;
      ctx.font = "900 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`TRC · ${profile.seal_serial_code}`, cx, cy + 200);
      ctx.restore();
    };

    if (customPhoto) {
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 218, 0, Math.PI * 2);
        ctx.clip();
        const scale = Math.max(436 / img.width, 436 / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
        ctx.restore();
        drawForegroundCrestAndMicroWatermark();
      };
      img.onerror = () => {
        drawInitialsCenter(ctx, cx, cy);
        drawForegroundCrestAndMicroWatermark();
      };
      img.src = customPhoto;
    } else {
      drawInitialsCenter(ctx, cx, cy);
      drawForegroundCrestAndMicroWatermark();
    }
  }

  function drawInitialsCenter(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 218, 0, Math.PI * 2);
    ctx.fillStyle = "#111119";
    ctx.fill();
    ctx.fillStyle = meta.sealTheme.primary;
    ctx.font = "900 96px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRC", cx, cy - 12);
    ctx.font = "600 22px system-ui, sans-serif";
    ctx.fillStyle = "#E4E4E7";
    ctx.fillText(cleanHandle, cx, cy + 56);
    ctx.restore();
  }

  function renderTransparentBadge() {
    const canvas = watermarkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 520;
    const h = 160;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "rgba(7, 7, 10, 0.9)";
    ctx.strokeStyle = meta.sealTheme.primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(10, 14, w - 20, h - 28, 28);
    ctx.fill();
    ctx.stroke();

    drawGuillocheRing(ctx, 84, h / 2, 46, meta.sealTheme.primary);
    ctx.fillStyle = meta.sealTheme.primary;
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRC", 84, h / 2);

    ctx.textAlign = "left";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(`THE REMNANT CLAN · ${meta.shortBadge}`, 152, 56);

    ctx.font = "700 17px monospace";
    ctx.fillStyle = meta.sealTheme.primary;
    ctx.fillText(`${cleanHandle}  |  ${profile.seal_serial_code}`, 152, 90);

    ctx.font = "500 12px system-ui, sans-serif";
    ctx.fillStyle = "#A1A1AA";
    ctx.fillText("AUTHENTICATED CLAN HANDLE SEAL · VERIFY ON TRC", 152, 118);
  }

  function handleLocalPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCustomPhoto(reader.result as string);
    reader.readAsDataURL(file);
  }

  function downloadCanvas(canvas: HTMLCanvasElement | null, filename: string) {
    if (!canvas) return;
    setExportError(null);
    try {
      const link = document.createElement("a");
      link.download = filename;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {
      setExportError(
        "Your remote avatar blocked cross-origin PNG export. Click 'Use Custom Portrait' to load a local photo first, then download."
      );
    }
  }

  if (!eligible) {
    return (
      <div className="trc-sheet rounded-2xl p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-[var(--trc-blue)]/10 p-2.5 text-[var(--trc-blue)] border border-[var(--trc-blue)]/30">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--trc-ink)]">
              Transferable TikTok Anti-Copy Clan Seal
            </h3>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)] leading-relaxed">
              The serialized TRC TikTok Avatar Crest &amp; Handle Seal is reserved for{" "}
              <strong className="text-[var(--trc-blue)]">
                Mumcy Imisi&apos;s Verified Subscribers, Moderators, Chief Moderators, Gifters, Partners, and Affiliate Hosts
              </strong>{" "}
              so impersonators cannot copy it. Subscribe to Mumcy Imisi on TikTok and request Subscriber verification to unlock yours!
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Anti-Copy Brand Protection Studio
          </div>
          <h3 className="trc-editorial-title text-lg font-extrabold text-[var(--trc-ink)] mt-0.5">
            Your Transferable TRC TikTok Avatar &amp; Handle Seal
          </h3>
          <p className="text-xs text-[var(--trc-ink-muted)] mt-0.5">
            Guilloché micro-filigree + curved <code className="font-mono text-[var(--trc-blue)]">{cleanHandle}</code> + serial{" "}
            <code className="font-mono text-[var(--trc-blue)]">{profile.seal_serial_code}</code> baked directly into the artwork.
          </p>
        </div>

        <Link
          href={`/verify/${profile.seal_serial_code}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--trc-mint)]/40 bg-emerald-500/12 px-3.5 py-1.5 text-xs font-semibold text-[var(--trc-mint)] hover:bg-emerald-500/20"
        >
          <ShieldCheck className="h-4 w-4" />
          Verify Serial: {profile.seal_serial_code}
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
        <div className="flex flex-col items-center">
          <canvas
            ref={canvasRef}
            width={640}
            height={640}
            className="w-64 h-64 sm:w-72 sm:h-72 rounded-full shadow-[0_12px_36px_rgba(37,99,235,0.22)]"
          />
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <label className="trc-btn-quiet cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
              <span>Use Custom Portrait</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleLocalPhotoSelect}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                downloadCanvas(
                  canvasRef.current,
                  `TRC-TikTok-Avatar-${profile.username}-${profile.seal_serial_code}.png`
                )
              }
              className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download TikTok PFP
            </button>
          </div>
          {exportError ? (
            <p className="mt-3 max-w-xs text-center text-xs font-semibold text-rose-400">
              {exportError}
            </p>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4">
            <div className="text-xs font-bold text-[var(--trc-ink)] mb-2">
              Transferable Video / Bio Banner Watermark
            </div>
            <canvas
              ref={watermarkCanvasRef}
              width={520}
              height={160}
              className="w-full max-w-sm rounded-xl border border-[var(--trc-border)]"
            />
            <button
              type="button"
              onClick={() =>
                downloadCanvas(
                  watermarkCanvasRef.current,
                  `TRC-Handle-Seal-${profile.seal_serial_code}.png`
                )
              }
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download Transparent Seal PNG
            </button>
          </div>

          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4">
            <div className="text-xs font-bold text-[var(--trc-ink)] mb-1">
              TikTok Bio / Handle Verification Signature
            </div>
            <p className="text-[11px] text-[var(--trc-ink-muted)] mb-2.5">
              Paste this in your TikTok bio so viewers can verify your official Clan serial ID on TRC:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2 text-xs font-mono text-[var(--trc-blue)]">
                {protectedHandleSignature}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(protectedHandleSignature)
                    .then(() => {
                      setCopiedHandleTag(true);
                      setTimeout(() => setCopiedHandleTag(false), 2000);
                    })
                    .catch(() => {});
                }}
                className="trc-btn-quiet cursor-pointer"
              >
                {copiedHandleTag ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--trc-mint)]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
