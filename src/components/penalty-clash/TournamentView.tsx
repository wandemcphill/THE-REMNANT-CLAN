"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Trophy } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import type { CharacterAppearance } from "@/games/trc-penalty-clash/types";
import { buildCeremonyData } from "@/lib/penalty-clash/visual-adapter";
import { pcApi } from "./api";
import { PenaltyClashVisualLazy } from "./PenaltyClashVisualLazy";
import { Panel } from "./ui";
import { usePcDisplayPrefs } from "./use-display-prefs";

interface Fixture {
  fixtureKey: string;
  roundNumber: number;
  position: number;
  label: string | null;
  slot1UserId: string | null;
  slot2UserId: string | null;
  slot1Name: string | null;
  slot2Name: string | null;
  status: "pending" | "ready" | "live" | "completed" | "bye";
  winnerUserId: string | null;
  slot1Score: number | null;
  slot2Score: number | null;
  arenaMatchId: string | null;
  checkins?: string[];
  mine: boolean;
}

interface View {
  tournament: {
    id: string;
    name: string;
    description: string;
    format: "single_elimination" | "round_robin";
    maxEntries: number;
    status: "registration" | "in_progress" | "completed" | "cancelled";
    visibility: "public" | "private";
    joinCode: string | null;
    edition: string;
    penaltiesPerTeam: number;
    organiserUserId: string;
    championUserId: string | null;
    runnerUpUserId: string | null;
    finalScore: string | null;
    environment: { timeOfDay: "morning" | "day" | "night"; season: "summer" | "winter" };
    ballSkin: string;
    createdAt: string;
    completedAt: string | null;
  };
  champion: { displayName: string; teamName: string; appearance: CharacterAppearance } | null;
  entries: { userId: string; displayName: string; teamName: string; seed: number | null }[];
  fixtures: Fixture[];
  standings: { userId: string; played: number; wins: number; points: number; goalsFor: number; goalsAgainst: number }[] | null;
  viewer: { isOrganiser: boolean; isEntrant: boolean };
}

export function TournamentView({ tournamentId, viewerUserId }: { tournamentId: string; viewerUserId: string }) {
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ceremony, setCeremony] = useState(false);
  const prefs = usePcDisplayPrefs();

  const load = useCallback(async () => {
    const r = await pcApi<View>(`/tournaments/${tournamentId}`);
    if (r.ok) {
      setView(r.data);
      setError(null);
    } else setError(r.error);
  }, [tournamentId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(t);
  }, [load]);

  const act = async (action: "join" | "leave" | "start" | "cancel") => {
    setBusy(true);
    setNote(null);
    const r = await pcApi(`/tournaments/${tournamentId}/${action}`, { method: "POST", body: {} });
    setBusy(false);
    if (!r.ok) setNote(r.error);
    if (action === "cancel" && r.ok) router.push("/penalty-clash?tab=tournaments");
    else await load();
  };

  const checkIn = async (key: string) => {
    setBusy(true);
    setNote(null);
    const r = await pcApi<{ matchId: string | null }>(`/tournaments/${tournamentId}/fixtures/${encodeURIComponent(key)}/checkin`, { method: "POST", body: {} });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    if (r.data.matchId) router.push(`/penalty-clash/matches/${r.data.matchId}`);
    else await load();
  };

  const names = useMemo(() => new Map((view?.entries ?? []).map((e) => [e.userId, e.displayName])), [view]);
  const rounds = useMemo(() => {
    const m = new Map<number, Fixture[]>();
    for (const f of view?.fixtures ?? []) m.set(f.roundNumber, [...(m.get(f.roundNumber) ?? []), f]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [view]);

  if (error && !view) return <StatusBanner tone="error" title="Tournament unavailable" message={error} action={<Link href="/penalty-clash?tab=tournaments" className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Back</Link>} />;
  if (!view) return <LoadingSkeleton rows={5} className="rounded-2xl" />;

  const t = view.tournament;
  const runnerUp = t.runnerUpUserId ? names.get(t.runnerUpUserId) ?? "Runner-up" : "Runner-up";

  return (
    <div className="space-y-4">
      <Link href="/penalty-clash?tab=tournaments" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Tournaments
      </Link>
      {note ? <StatusBanner tone="error" message={note} /> : null}

      <Panel
        title={t.name}
        subtitle={`${t.format === "round_robin" ? "Round robin" : "Single elimination"}, ${view.entries.length}/${t.maxEntries} players, ${t.penaltiesPerTeam} penalties each, ${t.edition}. No entry fee and no prize pool.`}
        aside={<span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] uppercase tracking-wider text-zinc-200">{t.status.replace("_", " ")}</span>}
      >
        {t.description ? <p className="text-sm text-zinc-300">{t.description}</p> : null}
        {t.visibility === "private" && t.joinCode && view.viewer.isOrganiser ? (
          <p className="text-xs text-zinc-300">Share this join code with your players: <span className="font-mono text-base text-amber-200">{t.joinCode}</span></p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {t.status === "registration" && !view.viewer.isEntrant ? (
            <button type="button" disabled={busy} onClick={() => void act("join")} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs">Join (free)</button>
          ) : null}
          {t.status === "registration" && view.viewer.isEntrant && !view.viewer.isOrganiser ? (
            <button type="button" disabled={busy} onClick={() => void act("leave")} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Leave</button>
          ) : null}
          {t.status === "registration" && view.viewer.isOrganiser ? (
            <>
              <button type="button" disabled={busy || view.entries.length < 2} onClick={() => void act("start")} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">Start tournament</button>
              <button type="button" disabled={busy} onClick={() => { if (window.confirm("Cancel this tournament? Registration closes and any hosting fee you paid is returned to your balance.")) void act("cancel"); }} className="trc-btn-quiet inline-flex min-h-11 items-center border-rose-400/40 px-4 text-xs text-rose-100">Cancel</button>
            </>
          ) : null}
          {t.status === "completed" && view.champion ? (
            <button type="button" onClick={() => setCeremony((v) => !v)} className="trc-gold-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl px-5 text-xs">
              <Trophy className="h-3.5 w-3.5" /> {ceremony ? "Hide ceremony" : "Watch trophy ceremony"}
            </button>
          ) : null}
        </div>
      </Panel>

      {t.status === "completed" && view.champion && ceremony ? (
        <div className="h-[min(78vh,680px)] min-h-[480px] overflow-hidden rounded-2xl border border-white/10 bg-black">
          <PenaltyClashVisualLazy
            lowData={prefs.lowData}
            muted={prefs.muted}
            onToggleMute={prefs.toggleMuted}
            onToggleLowData={prefs.toggleLowData}
            onCeremonyContinue={() => setCeremony(false)}
            data={buildCeremonyData({
              matchId: `ceremony-${t.id}`,
              tournamentName: t.name,
              edition: t.edition,
              championName: view.champion.teamName,
              runnerUpName: runnerUp,
              finalScore: t.finalScore ?? "",
              participantsCount: view.entries.length,
              wonAtIso: t.completedAt ?? t.createdAt,
              championAppearance: view.champion.appearance,
              environment: t.environment,
              ballSkin: t.ballSkin as never,
            })}
          />
        </div>
      ) : null}

      <Panel title="Players">
        <ul className="grid gap-2 sm:grid-cols-2">
          {view.entries.map((e) => (
            <li key={e.userId} className="rounded-xl border border-white/10 p-2.5 text-sm">
              <span className="font-semibold text-[var(--trc-ink)]">{e.displayName}</span>
              <span className="block text-xs text-zinc-400">{e.teamName}{e.seed ? ` (seed ${e.seed})` : ""}</span>
            </li>
          ))}
        </ul>
      </Panel>

      {rounds.length > 0 ? (
        <Panel title={t.format === "round_robin" ? "Fixtures" : "Bracket"} subtitle="Both players must check in; the match starts the moment the second player does.">
          <div className="space-y-4">
            {rounds.map(([round, fixtures]) => (
              <div key={round} className="space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">{fixtures[0]?.label ?? `Round ${round}`}</h3>
                <ul className="grid gap-2 md:grid-cols-2">
                  {fixtures.map((f) => {
                    const checked = f.checkins?.includes(viewerUserId) ?? false;
                    return (
                      <li key={f.fixtureKey} className="rounded-xl border border-white/10 p-3 text-sm" data-testid={`fixture-${f.fixtureKey}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={f.winnerUserId === f.slot1UserId && f.winnerUserId ? "font-bold text-emerald-200" : "text-[var(--trc-ink)]"}>{f.slot1Name ?? "TBD"}</span>
                          <span className="font-mono text-xs">{f.slot1Score ?? "-"}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={f.winnerUserId === f.slot2UserId && f.winnerUserId ? "font-bold text-emerald-200" : "text-[var(--trc-ink)]"}>{f.status === "bye" ? "Bye" : (f.slot2Name ?? "TBD")}</span>
                          <span className="font-mono text-xs">{f.slot2Score ?? "-"}</span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span className="text-zinc-400">{f.status}</span>
                          {f.mine && f.status === "ready" ? (
                            <button type="button" disabled={busy || checked} onClick={() => void checkIn(f.fixtureKey)} className="trc-gold-btn min-h-9 rounded-lg px-3 text-xs disabled:opacity-60">
                              {checked ? "Checked in, waiting for opponent" : "Check in"}
                            </button>
                          ) : null}
                          {f.arenaMatchId && (f.status === "live" || f.status === "completed") ? (
                            <Link href={`/penalty-clash/matches/${f.arenaMatchId}`} className="font-semibold text-[var(--trc-flame)]">
                              {f.mine && f.status === "live" ? "Play" : f.status === "live" ? "Watch" : "Replay"}
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {view.standings ? (
        <Panel title="Standings">
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-400">
              <tr><th className="py-1">#</th><th>Player</th><th>P</th><th>W</th><th>GF</th><th>GA</th><th>Pts</th></tr>
            </thead>
            <tbody>
              {view.standings.map((s, i) => (
                <tr key={s.userId} className="border-t border-white/10">
                  <td className="py-1.5">{i + 1}</td><td>{names.get(s.userId) ?? "Member"}</td><td>{s.played}</td><td>{s.wins}</td><td>{s.goalsFor}</td><td>{s.goalsAgainst}</td><td className="font-bold">{s.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
    </div>
  );
}

