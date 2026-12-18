"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ComputerDifficulty } from "@/lib/games/coin-pusher/types";

interface LiveMatch {
  matchId: string;
  mode: string;
  status: string;
  phase: string;
  openSeat: boolean;
  turnNumber: number;
  players: Array<{ playerId: string; displayName: string; score: number; isComputer: boolean }>;
}

async function postDropZone(body: Record<string, unknown>): Promise<{ matchId?: string; inviteCode?: string; error?: string }> {
  const res = await fetch("/api/arena/drop-zone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { matchId?: string; inviteCode?: string; error?: string };
  if (!res.ok) throw new Error(data.error || "Drop Zone could not start");
  return data;
}

export function DropZoneEntryClient({ isAuthenticated }: { isAuthenticated: boolean }) {
  const router = useRouter();
  const [difficulty, setDifficulty] = useState<ComputerDifficulty>("normal");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [privateMatchId, setPrivateMatchId] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinId, setJoinId] = useState("");
  const [live, setLive] = useState<LiveMatch[]>([]);
  const [storageNote, setStorageNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/arena/drop-zone", { cache: "no-store" });
        const data = (await res.json()) as { matches?: LiveMatch[]; error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setStorageNote(data.error || "Drop Zone tables are unavailable.");
          setLive([]);
          return;
        }
        setStorageNote(null);
        if (Array.isArray(data.matches)) setLive(data.matches);
      } catch {
        if (!cancelled) setStorageNote("Drop Zone tables are unavailable.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function start(label: string, body: Record<string, unknown>) {
    if (!isAuthenticated) {
      router.push("/auth?mode=login&next=/arena/drop-zone");
      return;
    }
    setBusy(label);
    setError(null);
    const requestedMatchId = typeof body.matchId === "string" ? body.matchId : "";
    const requestedCode = typeof body.inviteCode === "string" ? body.inviteCode.trim() : "";
    if (requestedMatchId && requestedCode) {
      try {
        sessionStorage.setItem(`trc-dz-invite:${requestedMatchId}`, requestedCode);
      } catch {
        setInviteCode(requestedCode);
        setPrivateMatchId(requestedMatchId);
      }
    }
    try {
      const data = await postDropZone(body);
      if (data.inviteCode && data.matchId) {
        try {
          sessionStorage.setItem(`trc-dz-invite:${data.matchId}`, data.inviteCode);
        } catch {
          setInviteCode(data.inviteCode);
          setPrivateMatchId(data.matchId);
          return;
        }
      }
      if (data.matchId) router.push(`/arena/${data.matchId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Drop Zone could not start";
      if (requestedMatchId && /not open|full/i.test(message)) {
        router.push(`/arena/${requestedMatchId}`);
        return;
      }
      setError(message);
    } finally {
      setBusy(null);
    }
  }

  const watching = live.filter((match) => match.mode === "public" && match.status !== "completed");

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--trc-gold)]">TRC Arena</p>
        <h1 className="font-display text-3xl font-bold text-[var(--trc-ink)] sm:text-4xl">Drop Zone</h1>
        <p className="max-w-2xl text-sm leading-6 text-[var(--trc-ink-soft)]">
          Drop a coin onto the shared bed. The pusher moves, and you score only the coins that fall into the pit on your turn. Points stay on the match scoreboard. They are not added to your TRC wallet.
        </p>
      </header>

      {error ? <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">{error}</p> : null}
      {inviteCode ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--trc-gold)]/40 px-4 py-3 text-sm">
          <p>
            Private room code: <strong>{inviteCode}</strong>
          </p>
          {privateMatchId ? (
            <button
              type="button"
              className="trc-gold-btn min-h-11 rounded-xl px-4 text-sm"
              onClick={() => router.push(`/arena/${privateMatchId}`)}
            >
              Enter room
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="trc-sheet space-y-4 rounded-2xl p-5">
          <h2 className="font-display text-lg font-bold">Play multiplayer</h2>
          <p className="text-sm text-[var(--trc-ink-soft)]">Join a public table or open a private room. Both players share one coin bed.</p>
          <button type="button" className="trc-gold-btn min-h-11 w-full rounded-xl px-4 text-sm" disabled={busy !== null} onClick={() => void start("public", { mode: "public" })}>
            {busy === "public" ? "Finding a table…" : "Play multiplayer"}
          </button>
          <button type="button" className="trc-btn-quiet min-h-11 w-full rounded-xl px-4 text-sm" disabled={busy !== null} onClick={() => void start("private", { mode: "private" })}>
            {busy === "private" ? "Opening room…" : "Create private room"}
          </button>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--trc-ink-soft)]">
            Join with a code
            <input value={joinId} onChange={(event) => setJoinId(event.target.value)} placeholder="Match id" className="trc-field mt-2 w-full" />
          </label>
          <input value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Invite code" className="trc-field w-full" />
          <button
            type="button"
            className="trc-btn-quiet min-h-11 w-full rounded-xl px-4 text-sm"
            disabled={busy !== null || !joinId.trim()}
            onClick={() => void start("join", { mode: "join", matchId: joinId.trim(), inviteCode: joinCode.trim() })}
          >
            {busy === "join" ? "Joining…" : "Enter room"}
          </button>
        </section>

        <section className="trc-sheet space-y-4 rounded-2xl p-5">
          <h2 className="font-display text-lg font-bold">Play against computer</h2>
          <p className="text-sm text-[var(--trc-ink-soft)]">One human, one computer, the same machine and the same scoring rules.</p>
          <div className="flex gap-2">
            {(["easy", "normal", "hard"] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setDifficulty(level)}
                className={`min-h-11 flex-1 rounded-xl px-2 text-xs font-semibold capitalize ${difficulty === level ? "trc-gold-btn" : "trc-btn-quiet"}`}
              >
                {level}
              </button>
            ))}
          </div>
          <button type="button" className="trc-gold-btn min-h-11 w-full rounded-xl px-4 text-sm" disabled={busy !== null} onClick={() => void start("solo", { mode: "solo", difficulty })}>
            {busy === "solo" ? "Starting…" : "Play against computer"}
          </button>
        </section>

        <section className="trc-sheet space-y-4 rounded-2xl p-5">
          <h2 className="font-display text-lg font-bold">Public tables</h2>
          <p className="text-sm text-[var(--trc-ink-soft)]">
            Sit at an open table, or watch one that is already full. Spectators cannot drop coins or change the board.
          </p>
          {storageNote ? <p className="text-sm text-rose-200">{storageNote}</p> : null}
          {!storageNote && watching.length === 0 ? <p className="text-sm text-[var(--trc-ink-soft)]">No public Drop Zone tables are open right now.</p> : null}
          <ul className="space-y-2">
            {watching.map((match) => (
              <li key={match.matchId}>
                <button
                  type="button"
                  className="trc-btn-quiet min-h-11 w-full rounded-xl px-3 text-left text-sm"
                  disabled={busy !== null}
                  onClick={() => {
                    if (match.openSeat) {
                      void start(`sit:${match.matchId}`, { mode: "join", matchId: match.matchId });
                      return;
                    }
                    router.push(`/arena/${match.matchId}`);
                  }}
                >
                  <span className="font-semibold">{match.openSeat ? "Sit down" : "Watch"}</span>
                  <span className="mt-1 block text-xs text-[var(--trc-ink-soft)]">
                    {match.players.map((player) => `${player.displayName} ${player.score}`).join(" · ") || "Waiting for a player"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
