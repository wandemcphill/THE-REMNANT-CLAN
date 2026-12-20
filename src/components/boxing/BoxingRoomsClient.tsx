"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Plus, Users } from "lucide-react";
import type { BoxingRoomMode, BoxingRoomRecord, BoxingRoomStatus } from "@/lib/boxing/ecosystem-types";
import type { FighterRecord } from "@/lib/boxing/types";

export function BoxingRoomsClient() {
  const [rooms, setRooms] = useState<BoxingRoomRecord[]>([]);
  const [myFighters, setMyFighters] = useState<FighterRecord[]>([]);
  const [selectedFighterId, setSelectedFighterId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BoxingRoomStatus>("all");
  const [modeFilter, setModeFilter] = useState<"all" | BoxingRoomMode>("all");

  const [newMode, setNewMode] = useState<"practice" | "professional">("professional");
  const [newVisibility, setNewVisibility] = useState<"public" | "private">("public");
  const [newRounds, setNewRounds] = useState(3);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const p = new URLSearchParams();
    if (statusFilter !== "all") p.set("status", statusFilter);
    if (modeFilter !== "all") p.set("roomMode", modeFilter);

    const [rRes, fRes] = await Promise.all([
      fetch(`/api/boxing/rooms?${p.toString()}`, { cache: "no-store" }),
      fetch("/api/boxing/fighters", { cache: "no-store" }),
    ]);
    const [rJ, fJ] = await Promise.all([rRes.json(), fRes.json()]);
    if (Array.isArray(rJ.rooms)) setRooms(rJ.rooms);
    if (Array.isArray(fJ.fighters)) {
      setMyFighters(fJ.fighters);
      setSelectedFighterId((prev) => prev || fJ.fighters[0]?.id || "");
    }
  }, [statusFilter, modeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFighterId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/boxing/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fighterId: selectedFighterId,
          roomMode: newMode,
          visibility: newMode === "professional" ? "public" : newVisibility,
          roundsScheduled: newRounds,
        }),
      });
      const j = await res.json();
      setMsg(res.ok ? `Room created! Share code: ${j.room.id.slice(0, 8)}` : j.error ?? "Failed");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinRoom(roomId: string) {
    if (!selectedFighterId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/boxing/rooms/${roomId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fighterId: selectedFighterId }),
      });
      const j = await res.json();
      setMsg(res.ok ? "Joined blue corner! Bout is now LIVE." : j.error ?? "Could not join.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/games/boxing" className="text-xs font-bold text-amber-400 hover:underline">
            ← Back to TRC Boxing Hub
          </Link>
          <h1 className="mt-1 text-2xl font-black text-white">
            Live & Scheduled Boxing Fight Rooms
          </h1>
          <p className="text-xs text-slate-400">
            Browse waiting, scheduled, live & completed professional bouts, friendly sparring rooms,
            and championship broadcasts.
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <Link href="/boxing/requests" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
            Fight Requests
          </Link>
          <Link href="/boxing/tournaments" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
            Tournaments
          </Link>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <form
          onSubmit={handleCreateRoom}
          className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs lg:col-span-4"
        >
          <h2 className="flex items-center gap-1.5 text-sm font-black text-white">
            <Plus className="h-4 w-4 text-amber-400" /> Open Fight Room
          </h2>
          {myFighters.length > 0 ? (
            <select
              value={selectedFighterId}
              onChange={(e) => setSelectedFighterId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
            >
              {myFighters.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.division})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-slate-400">Create a boxer in the hub first to host a room.</p>
          )}

          <select
            value={newMode}
            onChange={(e) => setNewMode(e.target.value as "practice" | "professional")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          >
            <option value="professional">Professional Ranked Room (Public Broadcast)</option>
            <option value="practice">Practice / Friendly Sparring (Does Not Affect Pro Rank)</option>
          </select>

          {newMode === "practice" && (
            <select
              value={newVisibility}
              onChange={(e) => setNewVisibility(e.target.value as "public" | "private")}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="public">Public Practice Room</option>
              <option value="private">Private Friends-Only Room</option>
            </select>
          )}

          <select
            value={newRounds}
            onChange={(e) => setNewRounds(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          >
            <option value={3}>3 Rounds</option>
            <option value={5}>5 Rounds</option>
            <option value={8}>8 Rounds</option>
          </select>

          <button
            type="submit"
            disabled={busy || !selectedFighterId}
            className="rounded-xl bg-amber-500 py-2 font-black text-slate-950 disabled:opacity-40"
          >
            Create Room
          </button>
        </form>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-8">
          <div className="flex flex-wrap gap-2 text-xs">
            {(["all", "waiting", "scheduled", "live", "completed"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-2.5 py-1 font-bold uppercase ${
                  statusFilter === st ? "bg-amber-500 text-slate-950" : "bg-slate-900 text-slate-300"
                }`}
              >
                {st}
              </button>
            ))}
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as "all" | BoxingRoomMode)}
              className="ml-auto rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
            >
              <option value="all">All Modes</option>
              <option value="professional">Professional</option>
              <option value="practice">Practice / Sparring</option>
              <option value="tournament">Tournament</option>
              <option value="heavyweight_championship">Official Championship</option>
            </select>
          </div>

          {rooms.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No matching boxing rooms right now.
            </p>
          ) : (
            rooms.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 font-black text-white">
                    <span>
                      {r.redSnapshot.name} vs {r.blueSnapshot?.name ?? "Open Challenger Slot"}
                    </span>
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                      {r.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 text-[11px] text-slate-400">
                    <span>{r.roomMode.replace("_", " ").toUpperCase()}</span>
                    <span>{r.division}</span>
                    <span>{r.roundsScheduled} Rounds</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> {r.spectatorsCount} watching
                    </span>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {r.status === "waiting" && selectedFighterId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleJoinRoom(r.id)}
                      className="rounded-lg bg-red-600 px-3 py-1.5 font-black text-white"
                    >
                      Join Corner
                    </button>
                  )}
                  <Link
                    href={`/boxing/rooms/${r.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 font-bold text-amber-300 hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" /> Enter / Spectate
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
