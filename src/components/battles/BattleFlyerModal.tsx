"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Share2, Upload, X, Sparkles, Trophy, Swords } from "lucide-react";

export type FlyerStyleMode = "contestant" | "event" | "champion";

export interface BattleFlyerPreset {
  mode: FlyerStyleMode;
  categoryName: string;
  eventTitle: string;
  contestantHandle?: string;
  representingGroup?: string;
  prizePool?: string | null;
  startsAt?: string;
  referralUsername?: string;
}

interface BattleFlyerModalProps {
  preset: BattleFlyerPreset | null;
  onClose: () => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export function BattleFlyerModal({ preset, onClose }: BattleFlyerModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<FlyerStyleMode>(preset?.mode || "contestant");
  const [handle, setHandle] = useState(preset?.contestantHandle || "@yourtiktok");
  const [groupTag, setGroupTag] = useState(
    preset?.representingGroup || "Team / State / Church"
  );
  const [headlineNote, setHeadlineNote] = useState(
    preset?.mode === "champion"
      ? "OFFICIAL CROWNED CHAMPION"
      : preset?.mode === "event"
      ? "DON'T MISS THIS CLASH LIVE!"
      : "COME VOTE & SUPPORT ME LIVE!"
  );
  const [portraitImg, setPortraitImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!preset) return;
    setMode(preset.mode);
    setHandle(preset.contestantHandle || "@mumcyimisiioluwa");
    setGroupTag(preset.representingGroup || preset.categoryName);
    setHeadlineNote(
      preset.mode === "champion"
        ? "OFFICIAL CROWNED CHAMPION"
        : preset.mode === "event"
        ? "JOIN THE ARENA & VOTE LIVE!"
        : "VOTE & RALLY BEHIND ME LIVE!"
    );
    setPortraitImg(null);
  }, [preset]);

  const drawPoster = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preset) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1080;
    const H = 1920;
    canvas.width = W;
    canvas.height = H;

    // 1. Rich Royal Stage Gradient Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    if (mode === "champion") {
      bg.addColorStop(0, "#140f04");
      bg.addColorStop(0.5, "#0b090e");
      bg.addColorStop(1, "#1b1205");
    } else {
      bg.addColorStop(0, "#09070d");
      bg.addColorStop(0.45, "#160911");
      bg.addColorStop(1, "#08080c");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle Radial Spotlight
    const radial = ctx.createRadialGradient(W / 2, 680, 60, W / 2, 680, 680);
    radial.addColorStop(
      0,
      mode === "champion" ? "rgba(245,197,66,0.28)" : "rgba(225,29,72,0.22)"
    );
    radial.addColorStop(0.6, "rgba(245,158,11,0.08)");
    radial.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, W, H);

    // 2. Guilloché Security Rosette Rings
    ctx.save();
    ctx.translate(W / 2, 680);
    ctx.strokeStyle = "rgba(245, 197, 66, 0.12)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 36; i++) {
      ctx.rotate((Math.PI * 2) / 36);
      ctx.beginPath();
      ctx.ellipse(0, 0, 390, 175, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Double Metallic Gold Frame
    ctx.strokeStyle = "#f5c542";
    ctx.lineWidth = 5;
    ctx.strokeRect(46, 46, W - 92, H - 92);
    ctx.strokeStyle = "rgba(245, 197, 66, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 64, W - 128, H - 128);

    // 4. Top Header Crest
    ctx.textAlign = "center";
    ctx.fillStyle = "#f5c542";
    ctx.font = "900 30px system-ui, -apple-system, sans-serif";
    ctx.fillText("THE REMNANT CLAN (TRC)", W / 2, 145);

    ctx.fillStyle = "#e4e4e7";
    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.fillText("MUMCY IMISI OFFICIAL BOX BATTLE ARENA", W / 2, 185);

    // Mode Pill
    const pillText =
      mode === "champion"
        ? "🏆 HALL OF CHAMPIONS · OFFICIAL WINNER"
        : mode === "event"
        ? "⚔️ OFFICIAL TIKTOK LIVE BOX BATTLE"
        : "🔥 CONTESTANT CALL-OUT · VOTE FOR ME";
    ctx.fillStyle =
      mode === "champion" ? "rgba(245,197,66,0.2)" : "rgba(225,29,72,0.28)";
    ctx.beginPath();
    ctx.roundRect(W / 2 - 330, 225, 660, 64, 32);
    ctx.fill();
    ctx.strokeStyle = mode === "champion" ? "#f5c542" : "#fb7185";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = mode === "champion" ? "#fde68a" : "#fecdd3";
    ctx.font = "800 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(pillText, W / 2, 266);

    // 5. Center Portrait / Emblem Medallion
    const cx = W / 2;
    const cy = 600;
    const radius = 215;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 14, 0, Math.PI * 2);
    const ringGrad = ctx.createLinearGradient(
      cx - radius,
      cy - radius,
      cx + radius,
      cy + radius
    );
    ringGrad.addColorStop(0, "#fef08a");
    ringGrad.addColorStop(0.5, "#f59e0b");
    ringGrad.addColorStop(1, "#b45309");
    ctx.fillStyle = ringGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (portraitImg) {
      const scale = Math.max(
        (radius * 2) / portraitImg.width,
        (radius * 2) / portraitImg.height
      );
      const dw = portraitImg.width * scale;
      const dh = portraitImg.height * scale;
      ctx.drawImage(portraitImg, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      const innerGrad = ctx.createRadialGradient(cx, cy - 40, 20, cx, cy, radius);
      innerGrad.addColorStop(0, "#27201a");
      innerGrad.addColorStop(1, "#09090d");
      ctx.fillStyle = innerGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

      ctx.fillStyle = "#f5c542";
      ctx.font = "900 110px system-ui, -apple-system, sans-serif";
      const initials = handle.replace(/^@/, "").slice(0, 2).toUpperCase() || "TRC";
      ctx.fillText(initials, cx, cy + 38);
    }
    ctx.restore();

    // Representing Group Ribbon below medallion
    if (groupTag.trim()) {
      ctx.fillStyle = "#f5c542";
      ctx.beginPath();
      ctx.roundRect(W / 2 - 270, cy + radius - 22, 540, 68, 34);
      ctx.fill();
      ctx.fillStyle = "#09090b";
      ctx.font = "900 28px system-ui, -apple-system, sans-serif";
      ctx.fillText(groupTag.trim().toUpperCase().slice(0, 28), W / 2, cy + radius + 22);
    }

    // 6. Contestant Handle & Battle Title
    const cleanHandle = handle.trim().startsWith("@")
      ? handle.trim()
      : `@${handle.trim()}`;
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 62px system-ui, -apple-system, sans-serif";
    ctx.fillText(cleanHandle.slice(0, 24), W / 2, 955);

    ctx.fillStyle = "#fbbf24";
    ctx.font = "800 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(headlineNote.toUpperCase().slice(0, 38), W / 2, 1010);

    // Event Box
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.strokeStyle = "rgba(245,197,66,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(95, 1065, W - 190, 360, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f5c542";
    ctx.font = "800 25px system-ui, -apple-system, sans-serif";
    ctx.fillText(preset.categoryName.toUpperCase(), W / 2, 1125);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px system-ui, -apple-system, sans-serif";
    const titleLines = wrapCanvasText(ctx, preset.eventTitle, W - 260);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, 1190 + idx * 54);
    });

    const bottomMetaY = 1375;
    const dateStr = preset.startsAt
      ? new Date(preset.startsAt).toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "LIVE Daily @ 2PM & 8PM";
    ctx.fillStyle = "#34d399";
    ctx.font = "800 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      preset.prizePool ? `🏆 PRIZE: ${preset.prizePool}  ·  📅 ${dateStr}` : `📅 ${dateStr}`,
      W / 2,
      bottomMetaY
    );

    // 7. Bottom Call-To-Action & Host Seal
    ctx.fillStyle = "rgba(245,197,66,0.12)";
    ctx.strokeStyle = "#f5c542";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(95, 1485, W - 190, 295, 32);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fde68a";
    ctx.font = "900 32px system-ui, -apple-system, sans-serif";
    ctx.fillText("WATCH LIVE ON TIKTOK: @mumcyimisiioluwa", W / 2, 1555);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      "Vote, Enter Recharge Card Drops & Join the Clan:",
      W / 2,
      1615
    );

    const shareLink = preset.referralUsername
      ? `${window.location.host}/auth?ref=${preset.referralUsername}`
      : `${window.location.host}/battles`;

    ctx.fillStyle = "#f5c542";
    ctx.font = "900 32px monospace";
    ctx.fillText(shareLink, W / 2, 1675);

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "600 21px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      "81.5K+ TikTok Followers · 1.1M+ Likes · Verified TRC Official Flyer",
      W / 2,
      1738
    );
  }, [preset, mode, handle, groupTag, headlineNote, portraitImg]);

  useEffect(() => {
    drawPoster();
  }, [drawPoster]);

  if (!preset) return null;

  function handleUploadPortrait(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setPortraitImg(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    const slug = handle.replace(/[^a-zA-Z0-9]/g, "") || "trc";
    link.download = `TRC-Battle-Flyer-${slug}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function handleSharePoster() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], "TRC-Battle-Flyer.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: preset?.eventTitle || "TRC Box Battle Flyer",
            text: `Join & vote in ${preset?.eventTitle} on @mumcyimisiioluwa LIVE!`,
            files: [file],
          });
          return;
        } catch {
          // User cancelled
        }
      }
      handleDownload();
    }, "image/png");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto">
      <div className="trc-card-glow relative w-full max-w-4xl rounded-3xl p-5 sm:p-7 my-auto">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-2 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Live 9:16 Preview */}
          <div className="md:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[260px] aspect-[9/16] rounded-2xl overflow-hidden border-2 border-amber-400/50 shadow-2xl bg-black">
              <canvas
                ref={canvasRef}
                className="h-full w-full object-contain"
              />
            </div>
            <span className="mt-2 text-[11px] text-zinc-400">
              HD 1080×1920 (`9:16`) · Ready for TikTok Story &amp; WhatsApp Status
            </span>
          </div>

          {/* Controls */}
          <div className="md:col-span-7 space-y-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
                <Sparkles className="h-3.5 w-3.5" /> Viral 9:16 Flyer Studio
              </span>
              <h3 className="text-xl font-black text-white mt-0.5">
                Customize &amp; Share Battle Poster
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Post on your TikTok Story or WhatsApp Status to rally your State, Church, or Clan supporters!
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "contestant", label: "Contestant", icon: Swords },
                  { id: "event", label: "Event Hype", icon: Sparkles },
                  { id: "champion", label: "Champion", icon: Trophy },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMode(t.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold cursor-pointer transition ${
                      mode === t.id
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Featured TikTok @Handle
                </label>
                <input
                  type="text"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Representing (State / Church / Team)
                </label>
                <input
                  type="text"
                  value={groupTag}
                  onChange={(e) => setGroupTag(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Call-Out Headline
              </label>
              <input
                type="text"
                value={headlineNote}
                onChange={(e) => setHeadlineNote(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-200 hover:border-amber-400/45 cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-amber-300" />
                <span>
                  {portraitImg ? "Change Portrait Photo ✓" : "Upload Contestant Photo (Optional)"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadPortrait}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleDownload}
                className="trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 px-4 text-xs cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>Download 9:16 HD Flyer</span>
              </button>
              <button
                type="button"
                onClick={handleSharePoster}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 py-3 px-4 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer transition"
              >
                <Share2 className="h-4 w-4" />
                <span>Share to Status / Story</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
