"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Sparkles,
  Trophy,
  Swords,
  Gift,
  Plus,
  RotateCcw,
  Crown,
  Radio,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { BoxApplication, BoxEvent, Giveaway, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";
import { giveawayDrawMessage } from "@/lib/giveaways/result";
import {
  canOfferOfficialServerDraw,
  canSpinEntertainmentWheel,
  computeTargetWheelAngle,
  resolveStageWheelSlices,
  sliceIndexAtPointer,
  stageWheelProductDisclaimer,
} from "@/lib/live/stage-wheel";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { BroadcastWheelWarmup } from "@/components/live/BroadcastWheelWarmup";

export interface StageGiveawayEntrant {
  giveawayId: string;
  userId: string;
  label: string;
  handle: string;
  isWinner: boolean;
}

interface LiveStageClientProps {
  currentUser: Profile | null;
  giveaways: Giveaway[];
  entrants: StageGiveawayEntrant[];
  subscriberWheels: { userId: string; label: string; handle: string }[];
  battles: BoxEvent[];
  tiktokStats: MumcyTikTokStats;
  registeredCount: number;
}

const SLICE_PALETTE = [
  { bg: "#17130a", accent: "#f5c542", text: "#fef08a" },
  { bg: "#2b0b14", accent: "#fb7185", text: "#ffe4e6" },
  { bg: "#092219", accent: "#34d399", text: "#d1fae5" },
  { bg: "#1d1630", accent: "#c084fc", text: "#f3e8ff" },
  { bg: "#261b07", accent: "#fbbf24", text: "#ffffff" },
  { bg: "#0d1f2d", accent: "#38bdf8", text: "#e0f2fe" },
];

export function LiveStageClient({
  currentUser,
  giveaways,
  entrants,
  subscriberWheels,
  battles: initialBattles,
  tiktokStats,
  registeredCount,
}: LiveStageClientProps) {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const spinRafRef = useRef<number | null>(null);
  const rotationRef = useRef<number>(0);
  const pointerDeflectionRef = useRef<number>(0);

  const [tab, setTab] = useState<"wheel" | "scoreboard" | "soundboard">("wheel");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Wheel State
  const [wheelSource, setWheelSource] = useState<string>(
    giveaways[0]?.id || "__subscribers__"
  );
  const [customEntries, setCustomEntries] = useState<
    { userId?: string; label: string; handle: string }[]
  >([]);
  const [newHandleInput, setNewHandleInput] = useState("");
  const [rotationRad, setRotationRad] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [spinMode, setSpinMode] = useState<"entertainment" | "official">(
    "entertainment"
  );
  const [celebrateBurst, setCelebrateBurst] = useState(false);
  const [winnerSlot, setWinnerSlot] = useState<{
    userId?: string;
    label: string;
    handle: string;
  } | null>(null);
  const [awardingStatus, setAwardingStatus] = useState<string | null>(null);

  // Scoreboard State
  const [battles, setBattles] = useState<BoxEvent[]>(initialBattles);
  const [selectedBattleId, setSelectedBattleId] = useState<string>(
    initialBattles[0]?.id || ""
  );
  const [spotlightLeader, setSpotlightLeader] = useState(false);

  // Lower-third broadcast ticker
  const [tickerText, setTickerText] = useState(
    "LIVE ON @mumcyimisiioluwa · REGISTER FREE ON TRC HQ TO ENTER SPIN DRAWS, VOTE IN BOX BATTLES & CLAIM RECHARGE PINS!"
  );

  const wheelPool = useMemo(
    () =>
      resolveStageWheelSlices({
        wheelSource,
        entrants,
        subscriberWheels,
        customEntries,
      }),
    [wheelSource, customEntries, subscriberWheels, entrants]
  );
  const activeSlices = wheelPool.slices;
  const isAdmin = isClanAdmin(currentUser?.role);
  const offerServerDraw = canOfferOfficialServerDraw({
    kind: wheelPool.kind,
    isAdmin,
    remainingEntrantCount: activeSlices.length,
  });

  function getAudio(): AudioContext | null {
    if (!soundEnabled || typeof window === "undefined") return null;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }

  const playTick = useCallback(() => {
    const ctx = getAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(720, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(260, ctx.currentTime + 0.035);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundEnabled]);

  const playSoundCue = useCallback(
    (cue: "fanfare" | "drumroll" | "airhorn" | "countdown") => {
      const ctx = getAudio();
      if (!ctx) return;
      const now = ctx.currentTime;

      if (cue === "fanfare") {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, now + idx * 0.11);
          gain.gain.setValueAtTime(0.12, now + idx * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.55);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.11);
          osc.stop(now + idx * 0.11 + 0.58);
        });
      } else if (cue === "airhorn") {
        [390, 466.16, 587.33].forEach((freq) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq * 0.94, now);
          osc.frequency.linearRampToValueAtTime(freq, now + 0.06);
          gain.gain.setValueAtTime(0.11, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.68);
        });
      } else if (cue === "drumroll") {
        for (let i = 0; i < 18; i++) {
          const t = now + i * 0.075;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(150 + (i % 2) * 25, t);
          gain.gain.setValueAtTime(0.14, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.065);
        }
      } else if (cue === "countdown") {
        [0, 0.5, 1.0, 1.5].forEach((offset, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(idx === 3 ? 987.77 : 493.88, now + offset);
          gain.gain.setValueAtTime(0.15, now + offset);
          gain.gain.exponentialRampToValueAtTime(
            0.001,
            now + offset + (idx === 3 ? 0.5 : 0.2)
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + (idx === 3 ? 0.55 : 0.22));
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [soundEnabled]
  );

  // Draw Broadcast Wheel Canvas (metallic bezel, chasing LEDs, pegs, spring flapper)
  const drawWheel = useCallback(
    (angle: number) => {
      const canvas = wheelCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const size = 680;
      canvas.width = size;
      canvas.height = size;
      const cx = size / 2;
      const cy = size / 2;
      const r = size / 2 - 30;

      ctx.clearRect(0, 0, size, size);

      // Ambient studio backlight halo
      const haloGrad = ctx.createRadialGradient(cx, cy, r * 0.45, cx, cy, r + 26);
      haloGrad.addColorStop(0, "rgba(245, 197, 66, 0.14)");
      haloGrad.addColorStop(0.85, "rgba(251, 113, 133, 0.10)");
      haloGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.beginPath();
      ctx.arc(cx, cy, r + 26, 0, Math.PI * 2);
      ctx.fillStyle = haloGrad;
      ctx.fill();

      // Outer Royal Metallic Bezel
      const rimGrad = ctx.createLinearGradient(0, 0, size, size);
      rimGrad.addColorStop(0, "#fef3c7");
      rimGrad.addColorStop(0.35, "#f59e0b");
      rimGrad.addColorStop(0.7, "#b45309");
      rimGrad.addColorStop(1, "#fef08a");
      ctx.beginPath();
      ctx.arc(cx, cy, r + 18, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = "#09090d";
      ctx.fill();

      const count = Math.max(1, activeSlices.length);
      const arc = (Math.PI * 2) / count;
      const emptyWheel = activeSlices.length === 0;

      for (let i = 0; i < count; i++) {
        const start = angle + i * arc;
        const end = start + arc;
        const pal = SLICE_PALETTE[i % SLICE_PALETTE.length];

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, start, end);
        ctx.closePath();

        const sliceGrad = ctx.createRadialGradient(cx, cy, 48, cx, cy, r);
        sliceGrad.addColorStop(0, pal.bg);
        sliceGrad.addColorStop(1, pal.bg);
        ctx.fillStyle = sliceGrad;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "rgba(245,197,66,0.5)";
        ctx.stroke();

        // Inner slice accent arc
        ctx.beginPath();
        ctx.arc(cx, cy, r - 6, start + 0.02, end - 0.02);
        ctx.lineWidth = 3;
        ctx.strokeStyle = pal.accent;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Label along slice radius
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + arc / 2);
        ctx.textAlign = "right";
        ctx.fillStyle = pal.text;
        ctx.font = count > 12 ? "800 16px system-ui" : "800 20px system-ui";
        const text = emptyWheel
          ? "No entrants"
          : activeSlices[i]?.handle || activeSlices[i]?.label || "";
        ctx.fillText(text.slice(0, 18), r - 24, 7);
        ctx.restore();
      }

      // Chrome Divider Pegs around rim (collide visually with flapper needle)
      for (let i = 0; i < count; i++) {
        const pegAngle = angle + i * arc;
        const px = cx + Math.cos(pegAngle) * (r - 2);
        const py = cy + Math.sin(pegAngle) * (r - 2);
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = "#fef9c3";
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#78350f";
        ctx.stroke();
      }

      // Speed-reactive Chasing LED Rim Bulbs
      const ledStep = Math.floor(Math.abs(angle) * 4);
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI * 2) / 24;
        const activeBulb = (i + ledStep) % 3 === 0;
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(a) * (r + 11),
          cy + Math.sin(a) * (r + 11),
          activeBulb ? 4.8 : 3.6,
          0,
          Math.PI * 2
        );
        ctx.fillStyle = activeBulb
          ? i % 2 === 0
            ? "#ffffff"
            : "#fb7185"
          : "rgba(254, 240, 138, 0.55)";
        ctx.fill();
      }

      // Center Royal Crest Medallion
      ctx.beginPath();
      ctx.arc(cx, cy, 62, 0, Math.PI * 2);
      ctx.fillStyle = "#09090d";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#f5c542";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 50, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(245,197,66,0.45)";
      ctx.stroke();

      ctx.fillStyle = "#f5c542";
      ctx.textAlign = "center";
      ctx.font = "900 22px system-ui";
      ctx.fillText("TRC", cx, cy + 5);
      ctx.font = "800 9px system-ui";
      ctx.fillStyle = "#fde68a";
      ctx.fillText("LIVE STAGE", cx, cy + 21);

      // Spring-Deflecting Top Pointer Flapper (anchored at top bezel)
      ctx.save();
      ctx.translate(cx, 12);
      ctx.rotate(pointerDeflectionRef.current);
      ctx.beginPath();
      ctx.moveTo(-18, -4);
      ctx.lineTo(18, -4);
      ctx.lineTo(4, 42);
      ctx.lineTo(0, 48);
      ctx.lineTo(-4, 42);
      ctx.closePath();
      ctx.fillStyle = "#fb7185";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 2, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#fef08a";
      ctx.fill();
      ctx.restore();
    },
    [activeSlices]
  );

  useEffect(() => {
    drawWheel(rotationRad);
  }, [drawWheel, rotationRad]);

  // Realtime Box Battle Vote Listener
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-stage-live-votes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "box_applications" },
        (payload) => {
          const updated = payload.new as BoxApplication | undefined;
          if (!updated?.id) return;
          setBattles((prev) =>
            prev.map((ev) => {
              if (ev.id !== updated.event_id) return ev;
              const apps = ev.applications || [];
              const exists = apps.some((a) => a.id === updated.id);
              const nextApps = exists
                ? apps.map((a) => (a.id === updated.id ? { ...a, ...updated } : a))
                : [...apps, updated];
              return { ...ev, applications: nextApps };
            })
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  function animateWheelToTarget(input: {
    targetAngle: number;
    mode: "entertainment" | "official";
    slicesSnapshot: typeof activeSlices;
    onLanded?: (chosen: (typeof activeSlices)[number]) => void;
  }) {
    if (spinRafRef.current !== null) {
      cancelAnimationFrame(spinRafRef.current);
      spinRafRef.current = null;
    }
    const { targetAngle, mode, slicesSnapshot, onLanded } = input;
    if (slicesSnapshot.length === 0) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    setSpinning(true);
    setSpinMode(mode);
    setWinnerSlot(null);
    setCelebrateBurst(false);

    if (prefersReducedMotion) {
      rotationRef.current = targetAngle;
      pointerDeflectionRef.current = 0;
      setRotationRad(targetAngle);
      setSpinning(false);
      const chosen =
        slicesSnapshot[sliceIndexAtPointer(targetAngle, slicesSnapshot.length)];
      setWinnerSlot(chosen);
      setCelebrateBurst(true);
      playSoundCue("fanfare");
      onLanded?.(chosen);
      return;
    }

    const startAngle = rotationRef.current;
    const duration = mode === "official" ? 6000 : 5200;
    const startTime = performance.now();
    let lastTickIndex = -1;

    function animate(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Studio deceleration curve with smooth tail settle
      const eased = 1 - Math.pow(1 - t, 3.8);
      const current = startAngle + (targetAngle - startAngle) * eased;
      rotationRef.current = current;

      const sliceIdx = sliceIndexAtPointer(current, slicesSnapshot.length);
      if (sliceIdx !== lastTickIndex) {
        lastTickIndex = sliceIdx;
        pointerDeflectionRef.current = -0.34 * Math.max(0.22, 1 - t);
        playTick();
      } else {
        pointerDeflectionRef.current *= 0.84;
      }
      setRotationRad(current);

      if (t < 1) {
        spinRafRef.current = requestAnimationFrame(animate);
      } else {
        spinRafRef.current = null;
        pointerDeflectionRef.current = 0;
        rotationRef.current = targetAngle;
        setRotationRad(targetAngle);
        setSpinning(false);
        const chosen = slicesSnapshot[sliceIdx];
        setWinnerSlot(chosen);
        setCelebrateBurst(true);
        playSoundCue("fanfare");
        onLanded?.(chosen);
      }
    }

    spinRafRef.current = requestAnimationFrame(animate);
  }

  function spinWheel() {
    // Client Math.random() is entertainment-only — never prize authority.
    if (spinning || !canSpinEntertainmentWheel(activeSlices.length)) return;
    setAwardingStatus(null);
    const startAngle = rotationRef.current;
    const extraSpins = (6 + Math.random() * 4) * Math.PI * 2;
    const targetAngle = startAngle + extraSpins;
    animateWheelToTarget({
      targetAngle,
      mode: "entertainment",
      slicesSnapshot: activeSlices,
    });
  }

  // Cancel wheel animation cleanly on unmount or tab switch so audio ticks never leak
  useEffect(() => {
    return () => {
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
    };
  }, [tab]);

  // Keep fullscreen button synced when user exits fullscreen via Esc key
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function handleOfficialServerDraw(spinAfterDraw = false) {
    if (!offerServerDraw || !wheelSource || wheelSource.startsWith("__") || spinning) return;
    setAwardingStatus("Running official server draw (not the TV spin)...");
    const slicesSnapshot = [...activeSlices];
    const supabase = createClient();
    const { data, error } = await supabase.rpc("draw_giveaway_winners", {
      p_giveaway_id: wheelSource,
    });
    if (error) {
      setAwardingStatus(`Error: ${error.message}`);
      return;
    }

    const parsed = data as { winners_selected?: number; replayed?: boolean } | null;
    const statusText = giveawayDrawMessage(parsed);

    if (spinAfterDraw && !parsed?.replayed && slicesSnapshot.length > 0) {
      const { data: crownedRows } = await supabase
        .from("giveaway_entries")
        .select("user_id")
        .eq("giveaway_id", wheelSource)
        .eq("is_winner", true);
      const winnerIds = new Set(
        ((crownedRows as Array<{ user_id: string }> | null) ?? []).map((r) => r.user_id)
      );
      const winnerSliceIdx = slicesSnapshot.findIndex(
        (s) => s.userId && winnerIds.has(s.userId)
      );

      if (winnerSliceIdx >= 0) {
        playSoundCue("drumroll");
        const targetAngle = computeTargetWheelAngle({
          startAngle: rotationRef.current,
          targetIndex: winnerSliceIdx,
          sliceCount: slicesSnapshot.length,
          extraTurns: 8,
          jitterRatio: (Math.random() - 0.5) * 0.5,
        });
        setAwardingStatus("Official winner selected by server — spinning TV reveal...");
        animateWheelToTarget({
          targetAngle,
          mode: "official",
          slicesSnapshot,
          onLanded: () => {
            setAwardingStatus(statusText);
            router.refresh();
          },
        });
        return;
      }
    }

    setAwardingStatus(statusText);
    router.refresh();
  }

  function addCustomSlice(e: React.FormEvent) {
    e.preventDefault();
    const raw = newHandleInput.trim();
    if (!raw) return;
    const clean = raw.startsWith("@") ? raw : `@${raw}`;
    setCustomEntries((prev) => [...prev, { label: clean, handle: clean }]);
    setWheelSource("__custom__");
    setNewHandleInput("");
  }

  async function toggleFullscreen() {
    if (!document.fullscreenElement) {
      await stageRef.current?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  }

  const activeBattle =
    battles.find((b) => b.id === selectedBattleId) || battles[0] || null;
  const sortedContestants = useMemo(() => {
    if (!activeBattle?.applications) return [];
    return [...activeBattle.applications]
      .filter((a) => ["approved", "finalist", "winner"].includes(a.status))
      .sort((a, b) => b.votes_count - a.votes_count);
  }, [activeBattle]);

  const totalBattleVotes = sortedContestants.reduce(
    (sum, a) => sum + (a.votes_count || 0),
    0
  );

  return (
    <div
      ref={stageRef}
      className="trc-sheet trc-texture-studio rounded-2xl p-6 sm:p-8 space-y-6 relative overflow-hidden"
    >
      {/* Top Broadcast Control Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--trc-border)] pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/live"
            className="trc-btn-quiet"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> LIVE Hub
          </Link>
          <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/50 bg-rose-600/20 px-3.5 py-1 text-xs font-black uppercase tracking-wider text-rose-300">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 live-dot-ring" />
            TV STAGE · {tiktokStats.handle}
          </span>
          <span className="rounded-full border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/12 px-3 py-1 text-[11px] font-extrabold text-[var(--trc-flame)] tabular-nums">
            {formatTikTokCompact(tiktokStats.followerCount)} Followers ·{" "}
            {formatTikTokCompact(tiktokStats.heartCount)} Likes ·{" "}
            {registeredCount.toLocaleString()} TRC Accounts
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="trc-btn-quiet cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <VolumeX className="h-4 w-4 text-zinc-400" />
            )}
            <span>{soundEnabled ? "SFX On" : "Muted"}</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
            <span>{isFullscreen ? "Exit Fullscreen" : "Full-Screen TV Mode"}</span>
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="trc-chip-row">
        {(
          [
            { id: "wheel", label: "TV Spin Wheel", icon: Gift },
            { id: "scoreboard", label: "Live Battle Scoreboard", icon: Swords },
            { id: "soundboard", label: "Studio Soundboard & Ticker", icon: Radio },
          ] as const
        ).map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setTab(m.id)}
              className={`flex items-center justify-center gap-2 rounded-xl border py-3 px-3 text-xs sm:text-sm font-black transition cursor-pointer ${
                tab === m.id
                  ? "border-[var(--trc-flame)] bg-[var(--trc-flame)]/15 text-[var(--trc-flame)] shadow-sm"
                  : "trc-btn-quiet"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANIMATED GOLD CLAN SPIN-THE-WHEEL */}
      {tab === "wheel" && (
        <div className="trc-fade-in grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="relative w-full max-w-[440px] aspect-square flex items-center justify-center">
              <canvas
                ref={wheelCanvasRef}
                className="h-full w-full object-contain drop-shadow-[0_18px_40px_rgba(0,0,0,0.65)]"
              />
              {celebrateBurst && winnerSlot ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                >
                  {[
                    { left: "16%", top: "14%", bg: "#f5c542", delay: "0ms" },
                    { left: "82%", top: "16%", bg: "#fb7185", delay: "70ms" },
                    { left: "24%", top: "78%", bg: "#34d399", delay: "140ms" },
                    { left: "78%", top: "74%", bg: "#38bdf8", delay: "100ms" },
                    { left: "48%", top: "8%", bg: "#fef08a", delay: "40ms" },
                    { left: "10%", top: "48%", bg: "#c084fc", delay: "120ms" },
                    { left: "88%", top: "48%", bg: "#f59e0b", delay: "90ms" },
                  ].map((dot, idx) => (
                    <span
                      key={idx}
                      style={{
                        left: dot.left,
                        top: dot.top,
                        backgroundColor: dot.bg,
                        animationDelay: dot.delay,
                      }}
                      className="absolute h-3 w-3 rounded-full animate-ping motion-reduce:animate-none opacity-80"
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              {offerServerDraw ? (
                <button
                  type="button"
                  disabled={spinning}
                  onClick={() => void handleOfficialServerDraw(true)}
                  className="trc-gold-btn inline-flex items-center gap-2 rounded-2xl px-6 py-4 text-sm sm:text-base font-black shadow-2xl disabled:opacity-60 cursor-pointer"
                >
                  <Crown className="h-5 w-5" />
                  <span>
                    {spinning && spinMode === "official"
                      ? "REVEALING OFFICIAL WINNER..."
                      : "OFFICIAL DRAW & SPIN WHEEL"}
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={spinning || !canSpinEntertainmentWheel(activeSlices.length)}
                onClick={spinWheel}
                className={`${
                  offerServerDraw
                    ? "trc-btn-quiet !rounded-2xl !px-5 !py-3.5 text-xs sm:text-sm font-extrabold"
                    : "trc-gold-btn inline-flex items-center gap-2 rounded-2xl px-8 py-4 text-sm sm:text-base font-black shadow-2xl"
                } disabled:opacity-60 cursor-pointer`}
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {spinning && spinMode === "entertainment"
                    ? "SPINNING WHEEL..."
                    : activeSlices.length === 0
                      ? "ADD REAL ENTRANTS TO SPIN"
                      : offerServerDraw
                        ? "Entertainment Warm-Up Spin"
                        : "SPIN TV WHEEL (ENTERTAINMENT)"}
                </span>
              </button>
              {winnerSlot && (
                <button
                  type="button"
                  onClick={() => {
                    setWinnerSlot(null);
                    setCelebrateBurst(false);
                    setAwardingStatus(null);
                  }}
                  className="trc-btn-quiet cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" /> Clear
                </button>
              )}
            </div>
            <p className="mt-3 max-w-md text-center text-[11px] leading-relaxed text-zinc-400">
              {stageWheelProductDisclaimer()}{" "}
              <Link href="/raffle" className="text-amber-300 underline-offset-2 hover:underline">
                Open paid TRC raffle
              </Link>
              {" · "}
              <Link href="/giveaways" className="text-amber-300 underline-offset-2 hover:underline">
                Legacy giveaways
              </Link>
            </p>
            <BroadcastWheelWarmup
              slices={activeSlices}
              poolLabel={
                wheelPool.kind === "subscribers"
                  ? "Verified subscribers"
                  : wheelPool.kind === "custom"
                    ? "Custom chat handles"
                    : "Giveaway entrants"
              }
              soundEnabled={soundEnabled}
              busy={spinning}
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            {winnerSlot ? (
              <div
                className={`rounded-3xl border-2 p-6 text-center space-y-3 shadow-2xl ${
                  spinMode === "official"
                    ? "border-emerald-400 bg-gradient-to-br from-emerald-500/20 via-black to-amber-500/15"
                    : "border-amber-400 bg-gradient-to-br from-amber-500/20 via-black to-rose-500/15"
                }`}
              >
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-black uppercase text-white ${
                    spinMode === "official"
                      ? "bg-emerald-600"
                      : "bg-[var(--trc-flame)]"
                  }`}
                >
                  <Crown className="h-4 w-4" />{" "}
                  {spinMode === "official"
                    ? "OFFICIAL SERVER WINNER"
                    : "TV SPIN RESULT (NOT PRIZE AUTHORITY)"}
                </div>
                <div className="text-3xl sm:text-4xl font-black text-white break-all">
                  {winnerSlot.handle}
                </div>
                <div className="text-sm font-bold text-amber-200">
                  {winnerSlot.label}
                </div>
                <p className="text-[11px] text-zinc-300">
                  {spinMode === "official"
                    ? "Selected first by the official Postgres server draw, then revealed on the wheel."
                    : "This highlight comes from a client entertainment spin. Valuable prizes settle only through the official server draw below (or the paid raffle board)."}
                </p>
                {offerServerDraw && (
                  <div className="pt-2 space-y-2">
                    {spinMode !== "official" ? (
                      <button
                        type="button"
                        disabled={spinning}
                        onClick={() => void handleOfficialServerDraw(false)}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400 bg-emerald-500/25 py-3 px-4 text-xs font-black text-emerald-200 hover:bg-emerald-500/35 cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Run Official Server Draw (ignores TV spin)</span>
                      </button>
                    ) : null}
                    {awardingStatus ? (
                      <StatusBanner
                        tone={
                          awardingStatus.startsWith("Error:") ? "error" : "success"
                        }
                        message={awardingStatus.replace(/^Error:\s*/, "")}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            ) : (
              <div className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
                <h3 className="trc-eyebrow">
                  1. Choose Entrant Pool ({activeSlices.length} on Wheel)
                </h3>
                <select
                  value={wheelSource}
                  onChange={(e) => {
                    setWheelSource(e.target.value);
                    setWinnerSlot(null);
                    setCelebrateBurst(false);
                    setAwardingStatus(null);
                  }}
                  className="trc-field font-bold"
                >
                  {giveaways.map((g) => (
                    <option key={g.id} value={g.id}>
                      Legacy giveaway: {g.title} ({g.prize_summary})
                    </option>
                  ))}
                  <option value="__subscribers__">
                    Entertainment: Verified subscribers ({subscriberWheels.length})
                  </option>
                  <option value="__custom__">
                    Entertainment: Custom live chat @handles ({customEntries.length})
                  </option>
                </select>

                {wheelPool.emptyReason ? (
                  <StatusBanner tone="warning" message={wheelPool.emptyReason} />
                ) : null}

                {offerServerDraw && (
                  <button
                    type="button"
                    disabled={spinning}
                    onClick={() => void handleOfficialServerDraw(false)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 py-2.5 px-3 text-xs font-black text-[var(--trc-mint)] cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Run Official Server Draw (instant settle)
                  </button>
                )}
                {awardingStatus && !winnerSlot ? (
                  <StatusBanner
                    tone={
                      awardingStatus.startsWith("Error:") ? "error" : "info"
                    }
                    message={awardingStatus.replace(/^Error:\s*/, "")}
                  />
                ) : null}

                <form onSubmit={addCustomSlice} className="pt-2 space-y-2">
                  <label className="block text-[11px] font-bold text-[var(--trc-ink-muted)]">
                    Quick-Add Live TikTok Viewer @Handle (entertainment pool only)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newHandleInput}
                      onChange={(e) => setNewHandleInput(e.target.value)}
                      placeholder="@viewer_handle"
                      className="trc-field flex-1"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3.5 py-2 text-xs font-extrabold text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/20 cursor-pointer transition"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                </form>

                {wheelSource === "__custom__" && customEntries.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {customEntries.map((c, idx) => (
                      <span
                        key={`${c.handle}-${idx}`}
                        className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-xs text-[var(--trc-ink-muted)]"
                      >
                        {c.handle}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCustomEntries([])}
                      className="text-[11px] font-bold text-rose-400 underline ml-1 cursor-pointer"
                    >
                      Clear list
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE BOX BATTLE TV SCOREBOARD */}
      {tab === "scoreboard" && (
        <div className="trc-fade-in space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[240px]">
              <select
                value={selectedBattleId}
                onChange={(e) => setSelectedBattleId(e.target.value)}
                className="trc-field font-bold"
              >
                {battles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.category?.name}: {b.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-black text-emerald-300 tabular-nums">
                {totalBattleVotes.toLocaleString()} Total Live Votes
              </span>
              <button
                type="button"
                onClick={() => {
                  setSpotlightLeader(!spotlightLeader);
                  if (!spotlightLeader) playSoundCue("fanfare");
                }}
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                <Trophy className="h-4 w-4" />
                <span>{spotlightLeader ? "Hide Spotlight" : "Crown Leader Overlay"}</span>
              </button>
            </div>
          </div>

          {activeBattle && (
            <div className="trc-sheet trc-texture-studio rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="trc-eyebrow">
                    {activeBattle.category?.name}
                  </span>
                  <h2 className="text-xl sm:text-3xl font-display font-bold text-[var(--trc-ink)]">
                    {activeBattle.title}
                  </h2>
                </div>
                {activeBattle.prize_pool && (
                  <span className="rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3.5 py-1.5 text-xs font-bold text-[var(--trc-flame)]">
                    {activeBattle.prize_pool}
                  </span>
                )}
              </div>

              {spotlightLeader && sortedContestants[0] && (
                <div className="rounded-2xl border border-[var(--trc-flame)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--trc-flame)_18%,transparent),color-mix(in_srgb,var(--trc-mint)_10%,transparent))] p-5 text-center">
                  <div className="trc-eyebrow">
                    CURRENT ARENA LEADER
                  </div>
                  <div className="mt-1 text-3xl sm:text-4xl font-black text-[var(--trc-ink)]">
                    {sortedContestants[0].representing_group ||
                      sortedContestants[0].tiktok_handle}
                  </div>
                  <div className="text-sm font-bold text-[var(--trc-flame)]">
                    {sortedContestants[0].tiktok_handle} ·{" "}
                    {sortedContestants[0].votes_count.toLocaleString()} Verified TRC Votes
                  </div>
                </div>
              )}

              {sortedContestants.length === 0 ? (
                <EmptyState
                  variant="inline"
                  eyebrow="Battle"
                  title="No approved finalists yet"
                  description="Approve applicants in the Box Games arena to display live vote bars on stage."
                  actionLabel="Open Box Games"
                  actionHref="/battles"
                />
              ) : (
                <div className="trc-hairline-list pt-1">
                  {sortedContestants.map((c, idx) => {
                    const pct =
                      totalBattleVotes > 0
                        ? Math.round((c.votes_count / totalBattleVotes) * 100)
                        : 0;
                    const isFirst = idx === 0;
                    return (
                      <div
                        key={c.id}
                        className={
                          isFirst
                            ? "trc-hairline-item rounded-xl border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/8 px-3.5 py-3.5"
                            : "trc-hairline-item px-1 py-3.5"
                        }
                      >
                        <div className="flex items-center justify-between gap-3 mb-2">
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-black ${
                                isFirst
                                  ? "bg-[var(--trc-flame)] text-white"
                                  : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <div>
                              <div className="text-base sm:text-lg font-black text-[var(--trc-ink)]">
                                {c.representing_group || c.tiktok_handle}
                              </div>
                              <div className="text-xs text-[var(--trc-ink-muted)]">
                                {c.tiktok_handle}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xl sm:text-2xl font-black text-[var(--trc-flame)] tabular-nums">
                              {c.votes_count.toLocaleString()}{" "}
                              <span className="text-xs font-bold text-[var(--trc-ink-muted)]">
                                ({pct}%)
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="h-3 w-full rounded-full bg-[var(--trc-canvas)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${
                              isFirst
                                ? "bg-gradient-to-r from-[var(--trc-flame)] to-[var(--trc-mint)]"
                                : "bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)]"
                            }`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STUDIO SOUNDBOARD & LOWER-THIRD TICKER */}
      {tab === "soundboard" && (
        <div className="trc-fade-in grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="trc-eyebrow">
              Instant Live Show Sound Effects
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  { id: "drumroll", label: "Suspense Drumroll" },
                  { id: "fanfare", label: "Champion Fanfare" },
                  { id: "airhorn", label: "Arena Hype Horn" },
                  { id: "countdown", label: "Final Countdown" },
                ] as const
              ).map((pad) => (
                <button
                  key={pad.id}
                  type="button"
                  onClick={() => playSoundCue(pad.id)}
                  className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] py-4 px-3 text-xs sm:text-sm font-bold text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/50 hover:bg-[var(--trc-flame)]/12 active:scale-95 transition cursor-pointer"
                >
                  {pad.label}
                </button>
              ))}
            </div>
          </div>

          <div className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="trc-eyebrow">
              On-Screen Broadcast Lower-Third Banner
            </h3>
            <textarea
              rows={3}
              value={tickerText}
              onChange={(e) => setTickerText(e.target.value)}
              className="trc-field"
            />
            <div className="flex flex-wrap gap-2">
              {[
                "DROP YOUR STATE OR CHURCH IN THE CHAT NOW!",
                "DOUBLE-TAP THE SCREEN TO HIT 100K LIKES!",
                "REGISTER ON TRC HQ FOR TODAY'S RECHARGE CARD SPIN!",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTickerText(preset)}
                  className="trc-btn-quiet !min-h-0 !rounded-lg !px-2.5 !py-1 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Persistent TV Lower-Third Ticker */}
      <div
        data-surface="dark"
        className="rounded-xl border border-[var(--trc-flame)]/35 bg-[var(--trc-canvas-elevated)] px-4 py-3 flex items-center gap-3 text-[var(--trc-ink)]"
      >
        <span className="shrink-0 rounded-lg bg-[var(--trc-flame)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
          LIVE STAGE
        </span>
        <div className="text-xs sm:text-sm font-extrabold text-[var(--trc-ink)] truncate">
          {tickerText}
        </div>
      </div>
    </div>
  );
}
