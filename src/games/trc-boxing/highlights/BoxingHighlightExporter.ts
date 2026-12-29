import type { MatchTimelineEvent } from "@/lib/boxing/ecosystem-types";
import type { MatchMethod, MatchOutcome } from "@/lib/boxing/types";
import type { MatchHighlightAspectRatio } from "@/lib/boxing/ecosystem-types";

export type BoxingHighlightAspectRatio = MatchHighlightAspectRatio;

export function getHighlightCanvasSize(aspectRatio: BoxingHighlightAspectRatio): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case "9:16": return { width: 720, height: 1280 };
    case "4:5": return { width: 864, height: 1080 };
    case "1:1": return { width: 1080, height: 1080 };
    case "16:9": return { width: 1280, height: 720 };
    default: throw new Error(`Unsupported highlight aspect ratio: ${aspectRatio}`);
  }
}

export interface HighlightExportInput {
  fighterName: string;
  opponentName: string;
  outcome: MatchOutcome;
  method: MatchMethod;
  endedRound: number;
  roundsScheduled: number;
  judgeScores: [string, string, string];
  events: MatchTimelineEvent[];
  aspectRatio: BoxingHighlightAspectRatio;
  durationSec?: number;
  /** Real WebGL 3D replay frames captured during the bout (JPEG data URLs). */
  replayFrames?: string[];
}

export interface GeneratedHighlightBundle {
  videoBlob: Blob | null;
  videoMimeType: string | null;
  fileExtension: "mp4" | "webm" | "png";
  posterBlob: Blob;
  posterDataUrl: string;
  whatsappCaption: string;
}

function selectMimeType(): { mime: string; ext: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    { mime: "video/mp4;codecs=avc1", ext: "mp4" as const },
    { mime: "video/mp4", ext: "mp4" as const },
    { mime: "video/webm;codecs=vp9", ext: "webm" as const },
    { mime: "video/webm;codecs=vp8", ext: "webm" as const },
    { mime: "video/webm", ext: "webm" as const },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) return c;
  }
  return null;
}

function paintHighlightFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  input: HighlightExportInput,
  loadedFrames?: HTMLImageElement[],
): void {
  const isLandscape = input.aspectRatio === "16:9";
  const isVertical = !isLandscape;
  ctx.fillStyle = "#070b14";
  ctx.fillRect(0, 0, w, h);

  // Subtle gold stadium lighting glow
  const rad = ctx.createRadialGradient(w / 2, h * 0.25, 20, w / 2, h * 0.25, w * 0.85);
  rad.addColorStop(0, "rgba(234, 179, 8, 0.28)");
  rad.addColorStop(1, "rgba(7, 11, 20, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Header Badge
  ctx.fillStyle = "#facc15";
  ctx.font = `900 ${isVertical ? 26 : 22}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(
    "THE REMNANT CLAN · TRC BOXING CHAMPIONSHIP",
    w / 2,
    Math.round(h * (isLandscape ? 0.08 : 0.075)),
  );

  // Main Result Title
  ctx.fillStyle = input.outcome === "win" ? "#34d399" : input.outcome === "loss" ? "#fb7185" : "#fde047";
  ctx.font = `900 ${isVertical ? 54 : 46}px system-ui, sans-serif`;
  ctx.fillText(
    `${input.outcome.toUpperCase()} BY ${input.method}`,
    w / 2,
    Math.round(h * (isLandscape ? 0.167 : 0.145)),
  );

  ctx.fillStyle = "#e2e8f0";
  ctx.font = `700 ${isVertical ? 28 : 24}px system-ui, sans-serif`;
  ctx.fillText(
    `${input.fighterName} vs ${input.opponentName}`,
    w / 2,
    Math.round(h * (isLandscape ? 0.229 : 0.195)),
  );

  ctx.fillStyle = "#94a3b8";
  ctx.font = `600 ${isVertical ? 22 : 18}px system-ui, sans-serif`;
  ctx.fillText(
    `Round ${input.endedRound}/${input.roundsScheduled} · Judges: ${input.judgeScores.join(" | ")}`,
    w / 2,
    Math.round(h * (isLandscape ? 0.278 : 0.235)),
  );

  // Header & Result Summary Banner
  // Center Viewport: Real 3D WebGL Replay Frame (or neutral TRC arena card if unavailable)
  const vpTop = Math.round(h * (isLandscape ? 0.303 : 0.26));
  const sideMargin = isLandscape ? 260 : Math.round(w * 0.045);
  const vpW = isLandscape ? 760 : w - sideMargin * 2;
  const idealViewportHeight = isLandscape ? 340 : Math.round(vpW * 0.72);
  const cardGap = isLandscape ? 24 : Math.round(h * 0.028);
  const cardHeight = isLandscape ? 104 : Math.round(h * 0.14);
  const bottomReserve = isLandscape ? 56 : 80;
  const availableViewportHeight = Math.max(
    160,
    h - vpTop - cardGap - cardHeight - bottomReserve,
  );
  const vpH = Math.min(idealViewportHeight, availableViewportHeight);
  const vpX = (w - vpW) / 2;

  ctx.fillStyle = "#090f1d";
  ctx.fillRect(vpX, vpTop, vpW, vpH);

  const activeImg =
    loadedFrames && loadedFrames.length > 0
      ? loadedFrames[Math.min(loadedFrames.length - 1, Math.floor(progress * loadedFrames.length))]
      : null;

  if (activeImg && activeImg.naturalWidth > 0) {
    const scale = Math.max(vpW / activeImg.naturalWidth, vpH / activeImg.naturalHeight);
    const dw = activeImg.naturalWidth * scale;
    const dh = activeImg.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(vpX, vpTop, vpW, vpH);
    ctx.clip();
    ctx.drawImage(activeImg, vpX + (vpW - dw) / 2, vpTop + (vpH - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    ctx.fillStyle = "#111827";
    ctx.fillRect(vpX, vpTop, vpW, vpH);
    ctx.fillStyle = "#eab308";
    ctx.font = `800 ${isVertical ? 26 : 22}px system-ui, sans-serif`;
    ctx.fillText("OFFICIAL TRC SCORECARD REPLAY", w / 2, vpTop + vpH * 0.46);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `600 ${isVertical ? 20 : 18}px system-ui, sans-serif`;
    ctx.fillText(
      `${input.fighterName} vs ${input.opponentName} · Round ${input.endedRound}`,
      w / 2,
      vpTop + vpH * 0.58,
    );
  }

  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 4;
  ctx.strokeRect(vpX, vpTop, vpW, vpH);

  // Subtle TRC Broadcast Replay watermark inside viewport
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillRect(vpX + 14, vpTop + 14, 198, 32);
  ctx.fillStyle = "#fde047";
  ctx.font = "800 15px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    activeImg ? "● 3D MATCH REPLAY" : "● MATCH SUMMARY",
    vpX + 26,
    vpTop + 35,
  );
  ctx.textAlign = "center";

  // Key Moment Ticker Cards
  const events = input.events.length > 0 ? input.events : [
    {
      id: 1,
      roundNumber: input.endedRound,
      timestampSec: 45,
      eventType: input.method === "KO" || input.method === "TKO" ? "knockout" : "combo_exchange",
      actorCorner: "red" as const,
      summary: `${input.fighterName} sealed ${input.method} in Round ${input.endedRound}`,
    },
  ];
  const cardTop = vpTop + vpH + cardGap;
  const activeIdx = Math.min(events.length - 1, Math.floor(progress * events.length));
  const activeEv = events[activeIdx];

  ctx.fillStyle = "#111827";
  ctx.fillRect(48, cardTop, w - 96, cardHeight);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, cardTop, w - 96, cardHeight);

  ctx.fillStyle = "#fbbf24";
  ctx.font = "800 20px system-ui, sans-serif";
  ctx.fillText(
    `HIGHLIGHT · R${activeEv.roundNumber} (${activeEv.timestampSec}s) · ${activeEv.eventType.replace("_", " ").toUpperCase()}`,
    w / 2,
    cardTop + (isVertical ? Math.round(cardHeight * 0.32) : 38),
  );
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 24px system-ui, sans-serif";
  ctx.fillText(
    activeEv.summary.slice(0, 48),
    w / 2,
    cardTop + (isVertical ? Math.round(cardHeight * 0.68) : 76),
  );

  // Progress bar at bottom
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(48, h - 56, w - 96, 12);
  ctx.fillStyle = "#facc15";
  ctx.fillRect(48, h - 56, (w - 96) * Math.min(1, progress), 12);
}

async function decodeReplayFrames(urls: string[] | undefined): Promise<HTMLImageElement[]> {
  if (!urls || urls.length === 0 || typeof Image === "undefined") return [];
  const loaded = await Promise.all(
    urls.map(
      (src) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        }),
    ),
  );
  return loaded.filter((x): x is HTMLImageElement => Boolean(x));
}

/**
 * Generates an actual downloadable video file (9:16 vertical WhatsApp Status format or 16:9 landscape)
 * compositing captured 3D WebGL bout frames with accurate wall-clock duration timing.
 */
export async function generateBoxingHighlightBundle(
  input: HighlightExportInput,
): Promise<GeneratedHighlightBundle> {
  const { width: w, height: h } = getHighlightCanvasSize(input.aspectRatio);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const loadedFrames = await decodeReplayFrames(input.replayFrames);
  paintHighlightFrame(ctx, w, h, 0.65, input, loadedFrames);
  const posterDataUrl = canvas.toDataURL("image/png");
  const posterBlob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b ?? new Blob()), "image/png"),
  );

  const whatsappCaption = `${input.fighterName} ${input.outcome === "win" ? "defeated" : "battled"} ${input.opponentName} (${input.method}, Round ${input.endedRound}) in TRC Boxing Championship!`;

  const recSpec = selectMimeType();
  if (!recSpec || typeof canvas.captureStream !== "function") {
    return {
      videoBlob: null,
      videoMimeType: null,
      fileExtension: "png",
      posterBlob,
      posterDataUrl,
      whatsappCaption,
    };
  }

  const stream = canvas.captureStream(24);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType: recSpec.mime,
    videoBitsPerSecond: 2_000_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  // Accurate wall-clock duration control (3s..12s) fixing approximate frame-count cutoff
  const durationMs = Math.min(12_000, Math.max(3_000, (input.durationSec ?? 6) * 1000));
  const videoBlob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recSpec.mime }));
    };
    recorder.start(250);
    const startMs = performance.now();
    const tick = () => {
      const elapsed = performance.now() - startMs;
      const u = Math.min(1, elapsed / durationMs);
      paintHighlightFrame(ctx, w, h, u, input, loadedFrames);
      if (u >= 1) {
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  return {
    videoBlob,
    videoMimeType: recSpec.mime,
    fileExtension: recSpec.ext,
    posterBlob,
    posterDataUrl,
    whatsappCaption,
  };
}
