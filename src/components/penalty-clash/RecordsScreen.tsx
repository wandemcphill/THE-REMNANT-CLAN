"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { TrophyCabinet } from "@/games/trc-penalty-clash/ui/TrophyCabinet";
import type { TrophyRecord } from "@/games/trc-penalty-clash/types";
import "@/games/trc-penalty-clash/styles/penalty-clash.css";
import { pcApi } from "./api";
import { Panel, type ScreenProps } from "./ui";

interface StatsRow {
  channel: string;
  shootoutsPlayed: number;
  wins: number;
  losses: number;
  penaltiesTaken: number;
  goalsScored: number;
  penaltiesFaced: number;
  savesMade: number;
  bestWinStreak: number;
  tournamentWins: number;
}

interface RecordsData {
  stats: StatsRow[];
  trophies: {
    id: string;
    tournamentId: string;
    tournamentName: string;
    edition: string;
    participantsCount: number;
    runnerUpName: string;
    finalScore: string;
    styleVariant: TrophyRecord["styleVariant"];
    wonAt: string;
  }[];
  matches: {
    id: string;
    mode: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
    completedAt: string;
  }[];
}

const CHANNEL_LABEL: Record<string, string> = {
  overall: "Overall (rated human play)",
  quick_friendly: "Quick matches",
  friend_room: "Friend rooms",
  tournament: "Tournaments",
  computer: "Versus computer",
  career: "Career",
  practice: "Practice",
};

const METRICS = [
  { id: "wins", label: "Wins" },
  { id: "goals", label: "Goals" },
  { id: "saves", label: "Saves" },
  { id: "win_streak", label: "Best win streak" },
  { id: "tournament_wins", label: "Tournament wins" },
] as const;

interface Board {
  entries: { rank: number; userId: string; displayName: string; username: string; value: number; shootoutsPlayed: number }[];
}

function pct(n: number, d: number) {
  return d > 0 ? `${Math.round((n / d) * 100)}%` : "-";
}

export function RecordsScreen({ go }: ScreenProps) {
  const [data, setData] = useState<RecordsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<(typeof METRICS)[number]["id"]>("wins");
  const [board, setBoard] = useState<Board | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await pcApi<RecordsData>("/records");
      if (r.ok) setData(r.data);
      else setError(r.error);
    })();
  }, []);

  useEffect(() => {
    setBoard(null);
    setBoardError(null);
    void (async () => {
      const r = await pcApi<Board>(`/leaderboards?metric=${metric}`);
      if (r.ok) setBoard(r.data);
      else setBoardError(r.error);
    })();
  }, [metric]);

  if (error) return <StatusBanner tone="error" title="Records unavailable" message={error} />;
  if (!data) return <LoadingSkeleton rows={5} className="rounded-2xl" />;

  const trophies: TrophyRecord[] = data.trophies.map((t) => ({
    trophyId: t.id,
    tournamentId: t.tournamentId,
    tournamentName: t.tournamentName,
    edition: t.edition,
    participantsCount: t.participantsCount,
    championName: "You",
    runnerUpName: t.runnerUpName,
    finalScore: t.finalScore,
    wonAtIso: t.wonAt,
    styleVariant: t.styleVariant,
  }));

  return (
    <div className="space-y-4">
      <Panel title="My records" subtitle="Rated records count only human matches. Computer, practice and career results are shown separately and never feed leaderboards.">
        {data.stats.length === 0 ? (
          <EmptyState variant="inline" eyebrow="Records" title="No shootouts yet" description="Play a match to start your record." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="text-zinc-400">
                <tr><th className="py-1">Mode</th><th>Played</th><th>W</th><th>L</th><th>Conversion</th><th>Save rate</th><th>Best streak</th><th>Titles</th></tr>
              </thead>
              <tbody>
                {data.stats.map((s) => (
                  <tr key={s.channel} className="border-t border-white/10">
                    <td className="py-1.5 font-semibold text-[var(--trc-ink)]">{CHANNEL_LABEL[s.channel] ?? s.channel}</td>
                    <td>{s.shootoutsPlayed}</td><td>{s.wins}</td><td>{s.losses}</td>
                    <td>{pct(s.goalsScored, s.penaltiesTaken)}</td>
                    <td>{pct(s.savesMade, s.penaltiesFaced)}</td>
                    <td>{s.bestWinStreak}</td><td>{s.tournamentWins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Recent matches">
        {data.matches.length === 0 ? (
          <EmptyState variant="inline" eyebrow="History" title="No finished matches" />
        ) : (
          <ul className="trc-hairline-list text-sm">
            {data.matches.map((m) => (
              <li key={m.id} className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-2 py-2.5">
                <span className="text-[var(--trc-ink)]">{m.homeTeam} {m.homeScore} - {m.awayScore} {m.awayTeam}</span>
                <span className="text-xs text-zinc-400">{m.mode.replace(/_/g, " ")} - {new Date(m.completedAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Trophy cabinet">
        <div className="pcg-penalty-clash-root" style={{ height: "auto", minHeight: 0 }}>
          <TrophyCabinet trophies={trophies} onGoToTournaments={() => go("/penalty-clash?tab=tournaments")} />
        </div>
      </Panel>

      <Panel
        title="Leaderboards"
        subtitle="Only competitive human matches count: quick matches, friend rooms and tournaments."
        aside={
          <div role="group" aria-label="Leaderboard metric" className="flex flex-wrap gap-1">
            {METRICS.map((m) => (
              <button key={m.id} type="button" aria-pressed={metric === m.id} onClick={() => setMetric(m.id)} className={`min-h-9 rounded-lg px-3 text-xs font-semibold ${metric === m.id ? "bg-[var(--trc-flame)] text-white" : "trc-btn-quiet"}`}>
                {m.label}
              </button>
            ))}
          </div>
        }
      >
        {boardError ? (
          <StatusBanner tone="error" message={boardError} />
        ) : !board ? (
          <LoadingSkeleton rows={3} />
        ) : board.entries.length === 0 ? (
          <EmptyState variant="inline" eyebrow="Leaderboard" title="No ranked results yet" />
        ) : (
          <ol className="trc-hairline-list text-sm">
            {board.entries.map((e) => (
              <li key={e.userId} className="trc-hairline-item flex items-center justify-between gap-3 px-2 py-2">
                <span className="w-8 font-mono text-xs text-zinc-400">#{e.rank}</span>
                <span className="flex-1 text-[var(--trc-ink)]">{e.displayName} <span className="text-xs text-zinc-500">@{e.username}</span></span>
                <span className="font-bold text-[var(--trc-ink)]">{e.value}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <p className="text-center text-xs text-zinc-500">
        <Link href="/leaderboards" className="underline">All TRC game leaderboards</Link>
      </p>
    </div>
  );
}
