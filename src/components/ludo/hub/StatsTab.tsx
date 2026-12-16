"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HistoryRecord, StatsRecord } from "@/lib/ludo/types";
import { Card, ErrorNote, api, formatDate, rulesetLabel } from "./shared";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <p className="text-xs text-[var(--trc-ink-muted)]">{label}</p>
      <p className="text-xl font-bold">{value}</p>
    </div>
  );
}

function pct(wins: number, played: number): string {
  return played > 0 ? `${Math.round((wins / played) * 100)}%` : "-";
}

/** Online statistics and history. Computer practice games are deliberately not part of these numbers. */
export function StatsTab({ view }: { view: "stats" | "history" }) {
  const [stats, setStats] = useState<StatsRecord | null>(null);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api.stats(50).then((r) => {
      if (!alive) return;
      if (!r.ok) setError(r.error);
      else {
        setStats(r.stats);
        setHistory(r.history);
      }
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (view === "stats") {
    const s = stats;
    return (
      <Card title="Statistics">
        <ErrorNote message={error} />
        {!loaded ? <p className="text-sm text-[var(--trc-ink-muted)]">Loading...</p> : null}
        {loaded && (!s || s.gamesPlayed === 0) ? <p className="text-sm text-[var(--trc-ink-muted)]">Play an online match to see your record here.</p> : null}
        {s && s.gamesPlayed > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Stat label="Games played" value={s.gamesPlayed} />
            <Stat label="Wins" value={s.wins} />
            <Stat label="Win rate" value={pct(s.wins, s.gamesPlayed)} />
            <Stat label="Forfeits" value={s.forfeits} />
            <Stat label="Classic (won / played)" value={`${s.classicWins} / ${s.classicPlayed}`} />
            <Stat label="Naija (won / played)" value={`${s.naijaWins} / ${s.naijaPlayed}`} />
            <Stat label="Captures" value={s.captures} />
            <Stat label="Tokens home" value={s.tokensHome} />
            <Stat label="Tournaments played" value={s.tournamentsPlayed} />
            <Stat label="Tournaments won" value={s.tournamentsWon} />
          </div>
        ) : null}
      </Card>
    );
  }

  return (
    <Card title="Match history">
      <ErrorNote message={error} />
      {!loaded ? <p className="text-sm text-[var(--trc-ink-muted)]">Loading...</p> : null}
      {loaded && history.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">No finished online matches yet.</p> : null}
      {history.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-[var(--trc-ink-muted)]">
              <tr>
                <th className="py-2 pr-3 font-medium">Finished</th>
                <th className="py-2 pr-3 font-medium">Ruleset</th>
                <th className="py-2 pr-3 font-medium">Table</th>
                <th className="py-2 pr-3 font-medium">Result</th>
                <th className="py-2 pr-3 font-medium">Captures</th>
                <th className="py-2 pr-3 font-medium">Home</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.matchId} className="border-t border-white/10">
                  <td className="py-2 pr-3">{formatDate(h.finishedAtMs)}</td>
                  <td className="py-2 pr-3">
                    {rulesetLabel(h.rulesetId)} <span className="text-xs text-[var(--trc-ink-muted)]">{h.rulesetVersion}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {h.playerCount}p · {h.kind}
                  </td>
                  <td className={`py-2 pr-3 font-bold ${h.result === "win" ? "text-emerald-300" : h.result === "forfeit" ? "text-amber-300" : ""}`}>{h.result}</td>
                  <td className="py-2 pr-3">{h.captures}</td>
                  <td className="py-2 pr-3">{h.tokensHome}/4</td>
                  <td className="py-2">
                    <Link href={`/ludo/${encodeURIComponent(h.matchId)}`} className="text-xs underline">
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}
