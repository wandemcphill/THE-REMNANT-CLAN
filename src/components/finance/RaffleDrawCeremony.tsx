"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Play,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  BroadcastWheel,
  type BroadcastWheelHandle,
} from "@/components/broadcast-wheel/BroadcastWheel";
import { formatTrcCoin } from "@/lib/finance/money";
import { buildOfficialWheelSpin } from "@/lib/finance/raffle-wheel-presentation";
import {
  buildCeremonyReelLabels,
  formatLagosCountdown,
} from "@/lib/finance/raffle-ceremony";

const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface CeremonyDrawInfo {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null;
  draw_at?: string | null;
  seed_commit?: string | null;
  seed_reveal?: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  sponsorship_pool?: number | string | null;
}

export interface CeremonyWinnerInfo {
  draw_id: string;
  rank: number;
  payout_amount: number | string;
  winner_user_id: string;
  winner_label?: string | null;
}

function shortDigest(v: string | null | undefined) {
  if (!v) return "Pending";
  return v.length > 16 ? `${v.slice(0, 10)}…${v.slice(-6)}` : v;
}

export function RaffleBroadcastSpotlight({
  draw,
  winnersCount,
  nowMs,
  onWatchCeremony,
}: {
  draw: CeremonyDrawInfo;
  winnersCount: number;
  nowMs: number;
  onWatchCeremony?: (draw: CeremonyDrawInfo) => void;
}) {
  const isSettled = draw.status === "settled";
  const isCancelled = draw.status === "cancelled_refunded";
  const closeCountdown = formatLagosCountdown(draw.sales_close_at, nowMs);
  const drawCountdown = formatLagosCountdown(draw.draw_at, nowMs);

  let statusHeading = "Next Weekly Draw";
  let timerText = `Draws at ${draw.draw_time_local} WAT`;
  if (isSettled) {
    statusHeading = "Latest Official Result";
    timerText =
      winnersCount > 0
        ? `${winnersCount} official winner${winnersCount === 1 ? "" : "s"} locked`
        : "Draw settled";
  } else if (isCancelled) {
    statusHeading = "Draw Refunded";
    timerText = "Cancelled and refunded";
  } else if (closeCountdown && !closeCountdown.expired) {
    statusHeading = "Live Ticket Window";
    timerText = `Sales close in ${closeCountdown.label}`;
  } else if (drawCountdown && !drawCountdown.expired) {
    statusHeading = "Sales Closed · Drawing Soon";
    timerText = `Official draw in ${drawCountdown.label}`;
  } else {
    statusHeading = "Settlement Window Open";
    timerText = "Awaiting automated commit-reveal draw";
  }

  return (
    <section
      data-surface="dark"
      aria-label="Live raffle broadcast spotlight"
      className="trc-texture-studio mt-4 rounded-2xl border border-amber-400/35 bg-[#111318] p-4 sm:p-5 text-white shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
              <Flame className="h-3 w-3 text-amber-300" />
              {statusHeading}
            </span>
            <span className="text-xs font-bold text-zinc-300">
              {WEEKDAYS[draw.weekday]} Board · {draw.draw_time_local} WAT
            </span>
          </div>
          <p className="font-display text-lg sm:text-xl font-bold text-white tabular-nums flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-300 shrink-0" />
            <span>{timerText}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Prize Pot
            </div>
            <div className="text-base sm:text-lg font-black text-amber-300 tabular-nums">
              {formatTrcCoin(draw.prize_pool)} TRC
            </div>
          </div>
          {isSettled && winnersCount > 0 && onWatchCeremony ? (
            <button
              type="button"
              onClick={() => onWatchCeremony(draw)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Watch Draw Reveal</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{draw.seed_commit ? "Commit Published" : "Pending Commit"}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function RaffleCeremonyModal({
  open,
  draw,
  winners,
  currentUserId,
  onClose,
}: {
  open: boolean;
  draw: CeremonyDrawInfo | null;
  winners: CeremonyWinnerInfo[];
  currentUserId?: string | null;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<"verifying" | "spinning" | "revealed">("verifying");
  const [revealedCount, setRevealedCount] = useState(0);
  const [reelIndex, setReelIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  // Studio broadcast wheel (presentation only). Falls back to the drum reel without canvas/WebAudio.
  const wheelRef = useRef<BroadcastWheelHandle>(null);
  const wheelFailedRef = useRef(false);
  const skippedRef = useRef(false);
  const [wheelFailed, setWheelFailed] = useState(false);

  const sortedWinners = useMemo(
    () => [...winners].sort((a, b) => a.rank - b.rank),
    [winners]
  );

  const reelFrames = useMemo(() => {
    const primary = sortedWinners[0];
    const primaryLabel =
      primary?.winner_label || (primary ? primary.winner_user_id.slice(0, 8) : "Verified Winner");
    const allLabels = sortedWinners.map(
      (w) => w.winner_label || w.winner_user_id.slice(0, 8)
    );
    return buildCeremonyReelLabels(primaryLabel, allLabels);
  }, [sortedWinners]);

  const playTone = (freq: number, dur = 0.05, gainVal = 0.08) => {
    if (muted || typeof window === "undefined") return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioRef.current) audioRef.current = new Ctx();
      if (audioRef.current.state === "suspended") {
        void audioRef.current.resume().catch(() => {});
      }
      const ctx = audioRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur + 0.01);
    } catch {
      // Ignore WebAudio restrictions in browsers/jsdom
    }
  };

  useEffect(() => {
    if (!open || !draw) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reduced || sortedWinners.length === 0) {
      setPhase("revealed");
      setRevealedCount(sortedWinners.length);
      setReelIndex(Math.max(0, reelFrames.length - 1));
      return;
    }

    setPhase("verifying");
    setRevealedCount(0);
    setReelIndex(0);
    skippedRef.current = false;

    const timers: number[] = [];
    let cancelled = false;

    const revealWinners = (delayMs: number) => {
      timers.push(
        window.setTimeout(() => {
          if (cancelled || skippedRef.current) return;
          setPhase("revealed");
          sortedWinners.forEach((_, idx) => {
            timers.push(
              window.setTimeout(() => {
                setRevealedCount(idx + 1);
                playTone(idx === 0 ? 880 : 660, 0.18, 0.1);
              }, idx * 350)
            );
          });
        }, delayMs)
      );
    };

    const runDrumReel = () => {
      for (let step = 0; step < reelFrames.length; step++) {
        timers.push(
          window.setTimeout(() => {
            setReelIndex(step);
            playTone(460 + step * 24, 0.04, 0.07);
          }, step * 115)
        );
      }
      revealWinners(reelFrames.length * 115 + 150);
    };

    timers.push(
      window.setTimeout(() => {
        setPhase("spinning");
        const spin = buildOfficialWheelSpin(draw, sortedWinners);
        const wheel = wheelRef.current;
        if (spin && wheel && !wheelFailedRef.current) {
          // Official outcome is already settled on the server; the wheel only presents it.
          wheel
            .spinToSliceIndex(spin.index, spin.options)
            .then(() => {
              if (!cancelled) revealWinners(250);
            })
            .catch(() => {
              if (!cancelled) {
                wheelFailedRef.current = true;
                setWheelFailed(true);
                runDrumReel();
              }
            });
        } else {
          runDrumReel();
        }
      }, 650)
    );

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draw?.id]);

  if (!open || !draw) return null;

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const showWheel = !prefersReducedMotion && !wheelFailed && sortedWinners.length > 0;

  const currentUserWon =
    Boolean(currentUserId) &&
    sortedWinners.some((w) => w.winner_user_id === currentUserId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${WEEKDAYS[draw.weekday]} official raffle draw reveal`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        data-surface="dark"
        className="w-full max-w-lg rounded-3xl border border-amber-400/40 bg-[#0d0f14] p-5 sm:p-6 text-white shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
              Official Server Draw Reveal
            </p>
            <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-white">
              {WEEKDAYS[draw.weekday]} · {formatTrcCoin(draw.prize_pool)} TRC Prize Pot
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? "Unmute ceremony audio" : "Mute ceremony audio"}
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white cursor-pointer"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close raffle reveal"
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {showWheel ? (
          <div className="relative mx-auto aspect-square w-full max-w-[360px] overflow-hidden rounded-2xl border border-amber-400/35">
            <BroadcastWheel
              ref={wheelRef}
              className="bw-fill"
              compact
              showHud={false}
              muted={muted}
              reducedMotion={false}
              onUnavailable={() => {
                wheelFailedRef.current = true;
                setWheelFailed(true);
              }}
            />
          </div>
        ) : null}

        {/* Animated Drum Slot Stage (status + fallback reel when the studio wheel is unavailable) */}
        <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-b from-amber-500/15 via-black to-black p-5 text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200">
            {phase === "verifying" ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" /> Checking Commit &amp; Snapshot…
              </>
            ) : phase === "spinning" ? (
              <>
                <Sparkles className="h-3.5 w-3.5 animate-spin" /> Drawing Verified Ticket…
              </>
            ) : (
              <>
                <Crown className="h-3.5 w-3.5 text-amber-300" /> Official Winners Verified
              </>
            )}
          </div>
          {showWheel ? null : (
            <div className="py-3 font-display text-2xl sm:text-3xl font-black tracking-tight text-amber-300">
              {phase === "verifying"
                ? "SHA-256 Seed Ready"
                : reelFrames[reelIndex] ?? "Verified"}
            </div>
          )}
          {phase !== "revealed" ? (
            <button
              type="button"
              onClick={() => {
                skippedRef.current = true;
                wheelRef.current?.completeNow();
                setPhase("revealed");
                setRevealedCount(sortedWinners.length);
                setReelIndex(Math.max(0, reelFrames.length - 1));
              }}
              className="text-xs font-bold text-zinc-400 underline hover:text-white cursor-pointer"
            >
              Skip to official winners
            </button>
          ) : null}
        </div>

        {/* Settled Winners Standings */}
        <div className="space-y-2">
          {sortedWinners.slice(0, phase === "revealed" ? revealedCount : 0).map((w) => {
            const isMe = Boolean(currentUserId) && w.winner_user_id === currentUserId;
            return (
              <div
                key={`${w.draw_id}-${w.rank}`}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                  isMe
                    ? "border-emerald-400 bg-emerald-500/20"
                    : "border-white/10 bg-white/5"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-xs font-black text-black">
                    #{w.rank}
                  </span>
                  <span className="truncate font-bold text-sm text-white">
                    {w.winner_label || w.winner_user_id.slice(0, 8)}
                    {isMe ? " (You!)" : ""}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-sm font-black text-amber-300 tabular-nums">
                  {formatTrcCoin(w.payout_amount)} TRC
                </span>
              </div>
            );
          })}
        </div>

        {phase === "revealed" && currentUserWon ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Congratulations! Your prize TRC is credited in your withdrawable wallet.</span>
          </div>
        ) : null}

        {/* Commit / Reveal Transparency */}
        <div className="rounded-xl border border-white/10 bg-black/50 p-3 text-[11px] font-mono text-zinc-400 space-y-1">
          <div className="flex justify-between gap-2">
            <span>seed_commit:</span>
            <span className="text-zinc-200">{shortDigest(draw.seed_commit)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>seed_reveal:</span>
            <span className="text-emerald-300">{shortDigest(draw.seed_reveal)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
