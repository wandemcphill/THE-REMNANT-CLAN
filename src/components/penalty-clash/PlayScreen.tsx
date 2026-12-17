"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi } from "./api";
import { Field, Panel, SELECT_CLASS, type ScreenProps } from "./ui";

const DIFFICULTIES = [
  { id: "easy", label: "Easy" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Hard" },
  { id: "elite", label: "Elite" },
] as const;

export function PlayScreen({ go }: ScreenProps) {
  const [difficulty, setDifficulty] = useState<string>("normal");
  const [role, setRole] = useState<string>("shooter");
  const [attempts, setAttempts] = useState(10);
  const [penalties, setPenalties] = useState(5);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [waitedSec, setWaitedSec] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  type QueueState = { status: "idle" | "waiting" } | { status: "matched"; matchId: string };
  const onQueueState = useCallback(
    (s: QueueState) => {
      if (s.status === "matched") {
        setQueued(false);
        go(`/penalty-clash/matches/${s.matchId}`);
      } else {
        setQueued(s.status === "waiting");
      }
    },
    [go],
  );

  // While waiting: poll for an opponent and count the wait. The server holds the ticket, so a reload keeps the place.
  useEffect(() => {
    if (!queued) return;
    setWaitedSec(0);
    const tick = setInterval(() => setWaitedSec((n) => n + 1), 1000);
    const poll = setInterval(async () => {
      const r = await pcApi<QueueState>("/queue");
      if (!alive.current) return;
      if (r.ok) onQueueState(r.data);
    }, 2500);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [queued, onQueueState]);

  // Resume an existing ticket (or collect a match made while the page was closed).
  useEffect(() => {
    void pcApi<QueueState>("/queue").then((r) => {
      if (alive.current && r.ok) onQueueState(r.data);
    });
  }, [onQueueState]);

  const findMatch = async () => {
    setBusy("queue");
    setError(null);
    const r = await pcApi<QueueState>("/queue", { method: "POST", body: {} });
    setBusy(null);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onQueueState(r.data);
  };

  const leaveQueue = async () => {
    setBusy("queue");
    await pcApi("/queue", { method: "DELETE" });
    setBusy(null);
    setQueued(false);
  };

  const start = async (kind: "practice" | "computer") => {
    setBusy(kind);
    setError(null);
    const body = kind === "practice" ? { role, difficulty, targetAttempts: attempts } : { difficulty, penaltiesPerTeam: penalties };
    const r = await pcApi<{ matchId: string }>(`/${kind}`, { method: "POST", body });
    setBusy(null);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    go(`/penalty-clash/matches/${r.data.matchId}`);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {error ? <div className="lg:col-span-2"><StatusBanner tone="error" message={error} /></div> : null}

      <Panel title="Quick match" subtitle="Free and rated. You are paired with the next available member (never someone you blocked or who blocked you) and your saved team plays. Leave the match idle for three kicks in a row and you forfeit.">
        {queued ? (
          <div className="flex flex-wrap items-center gap-3" role="status" aria-live="polite">
            <span className="text-sm text-zinc-200">Looking for an opponent... {waitedSec}s</span>
            <button type="button" disabled={busy !== null} onClick={() => void leaveQueue()} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50">Leave queue</button>
          </div>
        ) : (
          <button type="button" disabled={busy !== null} onClick={() => void findMatch()} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
            {busy === "queue" ? "Joining..." : "Find a match"}
          </button>
        )}
      </Panel>

      <Panel title="Versus the computer" subtitle="A full shootout against an AI keeper and shooters. Free. Not rated, never on public leaderboards.">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Difficulty">
            <select className={SELECT_CLASS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {DIFFICULTIES.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Penalties each">
            <select className={SELECT_CLASS} value={penalties} onChange={(e) => setPenalties(Number(e.target.value))}>
              {[3, 5, 7, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <button type="button" disabled={busy !== null} onClick={() => void start("computer")} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {busy === "computer" ? "Starting..." : "Kick off"}
        </button>
      </Panel>

      <Panel title="Practice drill" subtitle="Take penalties, face penalties, or both. Free and unrated; it never touches your overall record.">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Drill">
            <select className={SELECT_CLASS} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="shooter">Shooting</option>
              <option value="goalkeeper">Goalkeeping</option>
              <option value="complete">Both</option>
            </select>
          </Field>
          <Field label="Opponent">
            <select className={SELECT_CLASS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {DIFFICULTIES.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Attempts">
            <select className={SELECT_CLASS} value={attempts} onChange={(e) => setAttempts(Number(e.target.value))}>
              {[5, 10, 15, 20].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <button type="button" disabled={busy !== null} onClick={() => void start("practice")} className="trc-btn-quiet inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {busy === "practice" ? "Starting..." : "Start drill"}
        </button>
      </Panel>

      <Panel title="Play a friend" subtitle="Private rooms with invitations or a six-character code, and tournaments with brackets and trophies.">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => go("/penalty-clash?tab=rooms")} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Private rooms</button>
          <button type="button" onClick={() => go("/penalty-clash?tab=tournaments")} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Tournaments</button>
        </div>
      </Panel>

      <Panel title="Career" subtitle="Build a shooter and a goalkeeper and push through scored challenge sessions.">
        <button type="button" onClick={() => go("/penalty-clash?tab=career")} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Open Career</button>
      </Panel>
    </div>
  );
}
