"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { TycoonApi } from "@/lib/property-tycoon/client/api";
import type { PublicRoomView } from "@/lib/property-tycoon/types";

const api = new TycoonApi();

/** Pre-match lobby: seats, ready, host start. The match itself runs in the Godot frame on /property-tycoon/[matchId]. */
export function RoomLobbyClient({ roomId, viewerId }: { roomId: string; viewerId: string | null }) {
  const router = useRouter();
  const [room, setRoom] = useState<PublicRoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.getRoom(roomId);
    if (!r.ok) {
      if (r.status === 404) setGone(true);
      else setError(r.error);
      return;
    }
    setRoom(r.room);
  }, [roomId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(t);
  }, [load]);

  const mine = room?.seats.find((s) => s.userId === viewerId) ?? null;
  const isHost = Boolean(room && viewerId && room.hostUserId === viewerId);

  useEffect(() => {
    if (room?.status === "in_progress" && room.matchId && mine) router.replace(`/property-tycoon/${encodeURIComponent(room.matchId)}`);
  }, [room, mine, router]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "That did not work.");
      else after?.();
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (gone) {
    return (
      <section className="trc-sheet space-y-3 rounded-2xl p-5">
        <h2 className="text-lg font-bold">Room not found</h2>
        <p className="text-sm text-[var(--trc-ink-muted)]">It may have been cancelled, or it is private.</p>
        <Link href="/property-tycoon" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
          Back to lobby
        </Link>
      </section>
    );
  }
  if (!room) return <p className="py-10 text-center text-sm text-[var(--trc-ink-muted)]">Loading room...</p>;

  const seated = room.seats.length;
  const allReady = seated >= room.minPlayers && room.seats.every((s) => s.ready || s.userId === room.hostUserId);

  return (
    <section className="trc-sheet space-y-4 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">
            Room {room.code ?? "(hidden)"} · {room.status === "lobby" ? "Lobby" : room.status.replace("_", " ")}
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            {room.mode.replace("_", " ")} · {room.objective.replace(/_/g, " ").toLowerCase()} · {room.minPlayers}-{room.maxPlayers} players ·{" "}
            {room.entryTrc > 0 ? `entry ${room.entryTrc} TRC` : "no stake"}
          </p>
        </div>
        {room.matchId && room.status === "in_progress" ? (
          <Link href={`/property-tycoon/${encodeURIComponent(room.matchId)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
            {mine ? "Open match" : "Watch match"}
          </Link>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      <ul className="space-y-2">
        {room.seats.map((s) => (
          <li key={s.userId} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
            <span className="font-semibold">
              Seat {s.seat} · {s.displayName}
              {s.userId === room.hostUserId ? " (host)" : ""}
              {s.userId === viewerId ? " (you)" : ""}
            </span>
            <span className={s.ready ? "text-emerald-300" : "text-[var(--trc-ink-muted)]"}>{s.ready ? "Ready" : "Not ready"}</span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, room.maxPlayers - seated) }).map((_, i) => (
          <li key={`empty-${i}`} className="rounded-xl border border-dashed border-white/10 p-3 text-sm text-[var(--trc-ink-muted)]">
            Open seat
          </li>
        ))}
      </ul>

      {room.status === "lobby" ? (
        <div className="flex flex-wrap gap-2">
          {viewerId && !mine ? (
            <button type="button" disabled={busy} className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold disabled:opacity-50" onClick={() => run(() => api.joinRoom(room.id))}>
              Take a seat
            </button>
          ) : null}
          {mine ? (
            <>
              <button type="button" disabled={busy} className="trc-btn-primary min-h-10 rounded-xl px-4 text-xs font-bold disabled:opacity-50" onClick={() => run(() => api.setReady(room.id, !mine.ready))}>
                {mine.ready ? "Not ready" : "Ready"}
              </button>
              {isHost ? (
                <button type="button" disabled={busy || !allReady} className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold disabled:opacity-50" onClick={() => run(() => api.startRoom(room.id), () => undefined)}>
                  Start match
                </button>
              ) : null}
              <button type="button" disabled={busy} className="trc-btn-quiet min-h-10 px-4 text-xs disabled:opacity-50" onClick={() => run(() => api.leaveRoom(room.id), () => router.push("/property-tycoon"))}>
                Leave
              </button>
              {isHost ? (
                <button type="button" disabled={busy} className="trc-btn-quiet min-h-10 border-rose-400/40 px-4 text-xs text-rose-300 disabled:opacity-50" onClick={() => run(() => api.cancelRoom(room.id), () => router.push("/property-tycoon"))}>
                  Cancel room
                </button>
              ) : null}
            </>
          ) : null}
          {!viewerId ? (
            <Link href={`/auth?mode=login&next=${encodeURIComponent(`/property-tycoon/room/${room.id}`)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
              Sign in to join
            </Link>
          ) : null}
        </div>
      ) : null}
      {room.status === "lobby" && isHost && !allReady ? <p className="text-xs text-[var(--trc-ink-muted)]">The match can start when at least {room.minPlayers} players are seated and ready.</p> : null}
    </section>
  );
}
