"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type DuelPlayer = {
  userId: string;
  name: string;
  answered: number;
  score: number;
  isViewer: boolean;
  ready: boolean;
};
type DuelPayload = {
  ok: boolean;
  status: "waiting" | "active" | "completed" | "expired";
  title: string;
  totalQuestions: number;
  questionSeconds: number;
  currentIndex: number;
  questionDeadlineAt: string | null;
  answeredCurrent: boolean;
  currentQuestion: {
    id: string;
    prompt: string;
    options: [string, string, string, string];
    difficulty: "easy" | "medium" | "hard";
    subcategory: string;
  } | null;
  players: DuelPlayer[];
  winnerUserId: string | null;
  expired: boolean;
};
const OPTION_LABELS = ["A", "B", "C", "D"];

export function ConnectionsQuizDuelClient({ token }: { token: string }) {
  const [data, setData] = useState<DuelPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/connections/quiz-duels/${encodeURIComponent(token)}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load this quiz challenge.");
      setData(payload as DuelPayload);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load this quiz challenge.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => void refresh(), 1500);
    const clock = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [refresh]);

  useEffect(() => {
    setSelected(null);
  }, [data?.currentQuestion?.id]);

  const me = useMemo(() => data?.players.find((player) => player.isViewer) ?? null, [data]);
  const opponent = useMemo(() => data?.players.find((player) => !player.isViewer) ?? null, [data]);
  const secondsLeft = data?.questionDeadlineAt
    ? Math.max(0, Math.ceil((Date.parse(data.questionDeadlineAt) - now) / 1000))
    : 0;

  const readyUp = async () => {
    if (busy || data?.status !== "waiting" || me?.ready) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/connections/quiz-duels/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ready" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your readiness could not be recorded.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your readiness could not be recorded.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!data?.currentQuestion || selected === null || busy || data.answeredCurrent || secondsLeft <= 0) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/connections/quiz-duels/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: data.currentQuestion.id, selectedIndex: selected }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your answer could not be recorded.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your answer could not be recorded.");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <main className="mx-auto max-w-3xl p-6"><div className="rounded-3xl border border-white/10 bg-slate-950 p-8 text-white">Preparing your shared quiz room…</div></main>;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 pb-12 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300">TRC Connections · Live duel</p>
          <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">{data?.title ?? "Shared Quiz Challenge"}</h1>
          <p className="mt-1 text-sm text-slate-300">Same questions, same clock, two players. Free play · No TRC Coin stake.</p>
        </div>
        <Link href="/connections/inbox" className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Return to chat</Link>
      </header>

      {error ? <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-sm text-rose-100">{error}</div> : null}

      <section className="grid grid-cols-2 gap-3">
        {[me, opponent].map((player, index) => (
          <div key={player?.userId ?? index} className="rounded-2xl border border-white/10 bg-slate-900 p-4 text-white">
            <p className="truncate text-sm text-slate-300">{player?.name ?? (index === 0 ? "You" : "Opponent")}{player?.isViewer ? " · You" : ""}</p>
            <p className="mt-1 text-2xl font-black tabular-nums">{player?.score ?? 0}</p>
            <p className="text-xs text-slate-400">{player?.answered ?? 0}/{data?.totalQuestions ?? 0} answered</p>
          </div>
        ))}
      </section>

      {data?.status === "waiting" ? (
        <section className="rounded-3xl border border-amber-400/30 bg-slate-950 p-8 text-center text-white">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Private room · Ready check</p>
          <h2 className="mt-2 text-2xl font-black">Both players must be ready</h2>
          <p className="mt-3 text-sm text-slate-300">The shared 25-second question clock starts only after both players confirm. Your 15-minute room reservation is active.</p>
          <div className="mt-5 grid grid-cols-2 gap-3 text-left">
            {[me, opponent].map((player, index) => (
              <div key={player?.userId ?? index} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                <p className="truncate text-sm font-semibold">{player?.name ?? (index === 0 ? "You" : "Opponent")}</p>
                <p className={player?.ready ? "mt-1 text-sm font-bold text-emerald-300" : "mt-1 text-sm text-amber-200"}>
                  {player?.ready ? "Ready" : "Not ready"}
                </p>
              </div>
            ))}
          </div>
          <button type="button" disabled={busy || me?.ready === true} onClick={() => void readyUp()}
            className="mt-6 rounded-full bg-amber-400 px-7 py-3 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Recording…" : me?.ready ? "You're ready — waiting for your opponent" : "I'm ready"}
          </button>
        </section>
      ) : data?.status === "completed" ? (
        <section className="rounded-3xl border border-emerald-400/30 bg-slate-950 p-8 text-center text-white">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Challenge complete</p>
          <h2 className="mt-2 text-3xl font-black">{data.winnerUserId ? (data.winnerUserId === me?.userId ? "You won!" : "Your opponent won") : "It’s a draw"}</h2>
          <p className="mt-3 text-slate-300">Final scores are shown above. Both participants used the same timed question sequence.</p>
          <Link href="/connections/inbox" className="mt-6 inline-flex rounded-full bg-amber-400 px-6 py-3 font-bold text-slate-950">Back to Connections</Link>
        </section>
      ) : data?.status === "expired" ? (
        <section className="rounded-3xl border border-amber-400/30 bg-slate-950 p-8 text-center text-white">
          <h2 className="text-2xl font-bold">This quiz challenge expired</h2>
          <Link href="/connections/inbox" className="mt-5 inline-flex rounded-full border border-white/20 px-5 py-2">Return to chat</Link>
        </section>
      ) : data?.currentQuestion ? (
        <section className="rounded-3xl border border-white/10 bg-slate-950 p-5 text-white sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Question {Math.min(data.currentIndex + 1, data.totalQuestions)} of {data.totalQuestions}</p>
            <p className={secondsLeft <= 5 ? "text-xl font-black tabular-nums text-rose-300" : "text-xl font-black tabular-nums text-amber-300"}>{secondsLeft}s</p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-amber-400" style={{ width: `${(data.currentIndex / data.totalQuestions) * 100}%` }} /></div>
          <p className="mt-3 text-xs text-slate-400">{data.currentQuestion.subcategory} · {data.currentQuestion.difficulty}</p>
          <h2 className="mt-4 text-xl font-bold leading-relaxed sm:text-2xl">{data.currentQuestion.prompt}</h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {data.currentQuestion.options.map((option, index) => (
              <button key={index} type="button" disabled={data.answeredCurrent || busy || secondsLeft <= 0} onClick={() => setSelected(index)}
                className={selected === index
                  ? "rounded-2xl border border-amber-300 bg-amber-300/15 p-4 text-left text-sm font-semibold text-white"
                  : "rounded-2xl border border-white/10 bg-white/5 p-4 text-left text-sm font-semibold text-slate-100 hover:border-amber-300/60 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"}>
                <span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-black">{OPTION_LABELS[index]}</span>{option}
              </button>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-300">{data.answeredCurrent ? "Answer recorded. Waiting for the shared clock to advance…" : "Choose once before the shared timer expires."}</p>
            <button type="button" disabled={selected === null || busy || data.answeredCurrent || secondsLeft <= 0} onClick={() => void submit()}
              className="rounded-full bg-amber-400 px-6 py-3 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? "Submitting…" : "Lock answer"}
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl border border-white/10 bg-slate-950 p-8 text-center text-white">
          <h2 className="text-xl font-bold">The quiz is wrapping up</h2>
          <p className="mt-2 text-sm text-slate-300">Refreshing the shared result…</p>
        </section>
      )}
    </main>
  );
}