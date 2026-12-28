"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Gift, ShieldAlert } from "lucide-react";
import type { AuthoritativeInputCommand } from "@/lib/boxing/combat-authority";
import type { BoxingRoomRecord } from "@/lib/boxing/ecosystem-types";
import type { FighterRecord } from "@/lib/boxing/types";
import { MatchHighlightStudioModal } from "./MatchHighlightStudioModal";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

interface BoxingRoomSpectatorClientProps {
  initialRoom: BoxingRoomRecord;
  myFighters: FighterRecord[];
  isAuthenticated: boolean;
}

export function BoxingRoomSpectatorClient({
  initialRoom,
  myFighters,
  isAuthenticated,
}: BoxingRoomSpectatorClientProps) {
  const [room, setRoom] = useState(initialRoom);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [showHighlightModal, setShowHighlightModal] = useState(false);

  const myIds = new Set(myFighters.map((f) => f.id));
  const actorCorner: "red" | "blue" | null = myIds.has(room.redFighterId)
    ? "red"
    : room.blueFighterId && myIds.has(room.blueFighterId)
      ? "blue"
      : null;
  const isParticipant = actorCorner !== null;
  useLiveGamePresence("boxing", isAuthenticated && isParticipant && room.status === "live");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/boxing/rooms/${room.id}`, { cache: "no-store" });
      if (!res.ok) {
        setReconnecting(true);
        return;
      }
      const j = await res.json();
      if (j.room) setRoom(j.room);
      setReconnecting(false);
    } catch {
      setReconnecting(true);
    }
  }, [room.id]);

  useEffect(() => {
    if (room.status === "completed") return;
    const timer = window.setInterval(refresh, 2500);
    return () => window.clearInterval(timer);
  }, [room.status, refresh]);

  async function sendCommand(command: AuthoritativeInputCommand) {
    if (!isParticipant) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/boxing/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command }),
      });
      const j = await res.json();
      if (!res.ok) setMsg(j.error ?? "Input rejected.");
      else if (j.room) setRoom(j.room);
    } finally {
      setBusy(false);
    }
  }

  async function sendCornerGift(fighterId: string, fighterName: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${fighterId}/gift`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountTrc: 5,
          idempotencyKey: `room_gift_${room.id}_${Date.now()}`,
          roomId: room.id,
        }),
      });
      const j = await res.json();
      setMsg(res.ok ? `Sent 5 TRC Gift to ${fighterName}!` : j.error ?? "Gift failed.");
    } finally {
      setBusy(false);
    }
  }

  const cs = room.combatState;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link href="/boxing/rooms" className="font-bold text-amber-400 hover:underline">
          ← Back to Fight Rooms
        </Link>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 font-bold text-slate-300">
            <Eye className="h-3.5 w-3.5 text-amber-400" /> {room.spectatorsCount} Spectators
          </span>
          <span className="rounded-full bg-amber-500/20 px-3 py-1 font-black text-amber-300">
            {room.roomMode.replace("_", " ").toUpperCase()} · {room.status.toUpperCase()}
          </span>
        </div>
      </div>

      {reconnecting && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
          Connection interrupted — reconnecting to live match authority...
        </div>
      )}

      {msg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          {msg}
        </div>
      )}

      {/* Server-Authoritative Bout Telemetry Board */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex-1">
            <Link
              href={`/boxing/fighters/${room.redFighterId}`}
              className="text-base font-black text-red-400 hover:underline"
            >
              RED: {cs.red.name}
            </Link>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-red-500" style={{ width: `${cs.red.hp}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              HP {Math.round(cs.red.hp)}% · Stam {Math.round(cs.red.stamina)}% · Landed{" "}
              {cs.red.landedTotal}/{cs.red.thrownTotal}
            </p>
          </div>

          <div className="px-4 text-center">
            <div className="text-[11px] font-bold text-amber-400">
              ROUND {cs.round}/{cs.roundsScheduled}
            </div>
            <div className="font-mono text-2xl font-black text-white">
              {Math.floor(cs.clockSec / 60)}:{String(Math.floor(cs.clockSec % 60)).padStart(2, "0")}
            </div>
            <div className="text-[10px] text-slate-500">Tick #{cs.tickSeq} (Server Authority)</div>
          </div>

          <div className="flex-1 text-right">
            {room.blueFighterId ? (
              <Link
                href={`/boxing/fighters/${room.blueFighterId}`}
                className="text-base font-black text-sky-400 hover:underline"
              >
                BLUE: {cs.blue.name}
              </Link>
            ) : (
              <span className="text-base font-black text-slate-500">Awaiting Blue Corner</span>
            )}
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div className="ml-auto h-full bg-sky-500" style={{ width: `${cs.blue.hp}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              HP {Math.round(cs.blue.hp)}% · Stam {Math.round(cs.blue.stamina)}% · Landed{" "}
              {cs.blue.landedTotal}/{cs.blue.thrownTotal}
            </p>
          </div>
        </div>

        {/* Participant Authoritative Inputs vs Spectator Read-Only Lock */}
        {isParticipant && room.status !== "completed" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                [
                  {
                    type: "move",
                    dx: actorCorner === "red" ? 1 : -1,
                    dz: actorCorner === "red" ? -1 : 1,
                    guard: false,
                  },
                  "Step In",
                ],
                [
                  {
                    type: "move",
                    dx: actorCorner === "red" ? -1 : 1,
                    dz: actorCorner === "red" ? 1 : -1,
                    guard: false,
                  },
                  "Step Back",
                ],
                [{ type: "move", dx: 0, dz: 0, guard: true }, "Hold Guard"],
                [{ type: "strike", strikeKind: "jab" }, "Jab"],
                [{ type: "strike", strikeKind: "cross" }, "Cross"],
                [{ type: "strike", strikeKind: "hook" }, "Hook"],
                [{ type: "strike", strikeKind: "uppercut" }, "Uppercut"],
                [{ type: "strike", strikeKind: "body_hook" }, "Body Rip"],
                [{ type: "dodge", dodgeKind: "slip_left" }, "Slip L"],
                [{ type: "dodge", dodgeKind: "shoulder_roll" }, "Shoulder Roll"],
                [{ type: "advance_clock", dtSec: 5 }, "Advance Bout +5s"],
              ] as const
            ).map(([cmd, label]) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                onClick={() => sendCommand(cmd as AuthoritativeInputCommand)}
                className={
                  cmd.type === "move"
                    ? "rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700"
                    : "rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white hover:bg-red-500"
                }
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Spectator Broadcast View — spectators receive verified snapshots only and cannot submit fighter inputs.
            </span>
            {isAuthenticated && room.status !== "waiting" && (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendCornerGift(room.redFighterId, cs.red.name)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-bold text-amber-300"
                >
                  <Gift className="h-3.5 w-3.5" /> Gift {cs.red.name} (5 TRC)
                </button>
                {room.blueFighterId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => sendCornerGift(room.blueFighterId!, cs.blue.name)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-bold text-amber-300"
                  >
                    <Gift className="h-3.5 w-3.5" /> Gift {cs.blue.name} (5 TRC)
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {cs.outcome && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3 text-center text-xs">
            <p className="font-black text-emerald-300">
              OFFICIAL RESULT: {cs.outcome.winnerCorner.toUpperCase()} ({cs.outcome.method}) · Judges:{" "}
              {cs.outcome.judgeScores.join(" | ")}
            </p>
            <button
              type="button"
              onClick={() => setShowHighlightModal(true)}
              className="mt-2 rounded-lg bg-amber-500 px-3 py-1.5 font-black text-slate-950"
            >
              Export 9:16 WhatsApp Highlight Video
            </button>
          </div>
        )}
      </div>

      {/* Live Timeline Events */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs">
        <h2 className="font-black text-white">Verified Match Telemetry Events</h2>
        {cs.events.length === 0 ? (
          <p className="mt-2 text-slate-400">No significant exchange events logged yet.</p>
        ) : (
          <div className="mt-2 flex flex-col gap-1.5">
            {cs.events.map((ev) => (
              <div key={ev.id} className="rounded-lg bg-slate-900 px-3 py-1.5 text-slate-300">
                <strong className="text-amber-300">
                  R{ev.roundNumber} · {ev.timestampSec}s:
                </strong>{" "}
                {ev.summary}
              </div>
            ))}
          </div>
        )}
      </div>

      {cs.outcome && (
        <MatchHighlightStudioModal
          isOpen={showHighlightModal}
          onClose={() => setShowHighlightModal(false)}
          fighterId={room.redFighterId}
          fighterName={cs.red.name}
          opponentName={cs.blue.name}
          outcome={cs.outcome.outcomeForRed}
          method={cs.outcome.method}
          endedRound={cs.round}
          roundsScheduled={cs.roundsScheduled}
          judgeScores={cs.outcome.judgeScores}
          events={cs.events}
          roomId={room.id}
        />
      )}
    </div>
  );
}
