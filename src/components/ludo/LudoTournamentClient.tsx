"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LudoState } from "@/lib/games/ludo/types";
import type { MatchSnapshot } from "@/lib/ludo/match-service";
import type { TournamentView } from "@/lib/ludo/tournament-service";
import { LudoMiniBoard } from "./LudoMiniBoard";
import { Card, ErrorNote, api, formatDate, rulesetLabel } from "./hub/shared";

const MAX_GRID = 8;

function countdown(ms: number): string {
  if (ms <= 0) return "now";
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return h > 0 ? `${h}h ${m}m` : `${m}:${String(s).padStart(2, "0")}`;
}

type Table = TournamentView["tables"][number];

/** Multi-screen spectator grid: up to eight live tables at once, drawn in 2D so a phone is not running eight 3D games. */
function LiveGrid({ tables, yourTableId }: { tables: Table[]; yourTableId: string | null }) {
  const [snaps, setSnaps] = useState<Record<string, MatchSnapshot>>({});
  const live = tables.filter((t) => t.status === "live" && t.matchId).slice(0, MAX_GRID);
  const key = live.map((t) => t.matchId).join(",");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length === 0) return;
    let timer: number | undefined;
    const tick = async () => {
      const results = await Promise.all(ids.map((id) => api.match(id, null)));
      if (!mounted.current) return;
      setSnaps((prev) => {
        const next = { ...prev };
        results.forEach((r, i) => {
          if (r.ok) next[ids[i]] = r.snapshot;
        });
        return next;
      });
      timer = window.setTimeout(tick, document.visibilityState === "hidden" ? 12_000 : 4_000);
    };
    void tick();
    return () => window.clearTimeout(timer);
  }, [key]);

  if (live.length === 0) return <p className="text-sm text-[var(--trc-ink-muted)]">No tables are playing right now. Live tables appear here as each round starts.</p>;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {live.map((t) => {
        const snap = snaps[t.matchId as string];
        return (
          <li key={t.id} className={`space-y-2 rounded-xl border p-2 text-xs ${t.id === yourTableId ? "border-amber-300/60 bg-amber-300/5" : "border-white/10 bg-black/20"}`}>
            <div className="flex items-center justify-between gap-2">
              <strong>{t.label}</strong>
              {t.id === yourTableId ? <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">Your table</span> : null}
            </div>
            {snap ? <LudoMiniBoard state={snap.state as LudoState} /> : <div className="aspect-square w-full animate-pulse rounded-lg bg-white/5" />}
            <p className="truncate text-[var(--trc-ink-muted)]">{t.players.map((p) => p.displayName).join(" · ")}</p>
            <Link href={`/ludo/${encodeURIComponent(t.matchId as string)}`} className="trc-btn-quiet inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-bold">
              {t.id === yourTableId ? "Play in 3D" : "Watch in 3D"}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function LudoTournamentClient({ tournamentId }: { tournamentId: string }) {
  const [view, setView] = useState<TournamentView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [identifiers, setIdentifiers] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);

  const load = useCallback(async () => {
    const r = await api.tournament(tournamentId);
    if (!r.ok) return setLoadError(r.error);
    setLoadError(null);
    skew.current = r.view.serverTimeMs - Date.now();
    setView(r.view);
  }, [tournamentId]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const act = async (action: Parameters<typeof api.tournamentAction>[1], body: Record<string, unknown> = {}) => {
    setBusy(true);
    setError(null);
    const r = await api.tournamentAction(tournamentId, action, body);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.view) setView(r.view);
    void load();
  };

  const invite = async () => {
    const list = identifiers
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) return;
    await act("invite", { identifiers: list });
    setIdentifiers("");
  };

  if (loadError && !view) {
    return (
      <Card>
        <p className="font-bold">We could not open this tournament.</p>
        <p className="text-sm text-[var(--trc-ink-muted)]">{loadError}</p>
        <Link href="/ludo?tab=tournaments" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
          Back to tournaments
        </Link>
      </Card>
    );
  }
  if (!view) return <p className="text-sm text-[var(--trc-ink-muted)]">Loading tournament...</p>;

  const t = view.tournament;
  const registration = t.status === "registration";
  const mine = view.yourEntry;
  const myTable = view.tables.find((x) => x.id === view.yourTableId) ?? null;
  const untilStart = t.startsAtMs - (now + skew.current);
  const rounds = Array.from(new Set(view.tables.map((x) => x.roundNumber))).sort((a, b) => a - b);
  const registered = view.entries.filter((e) => ["registered", "ready", "active", "champion", "eliminated"].includes(e.status)).length;

  return (
    <div className="space-y-5">
      <Card title={t.name}>
        <p className="text-sm text-[var(--trc-ink-muted)]">
          {rulesetLabel(t.rulesetId)} <span className="text-xs">({t.rulesetVersion})</span> · {t.size} players · heats of up to {t.tableSize} · {t.qualifiersPerTable} advance per heat · final up to {t.finalTableSize} · {t.status}
          {registration ? ` · starts ${formatDate(t.startsAtMs)} (${countdown(untilStart)})` : ""}
          {t.status === "live" ? ` · round ${t.currentRound}` : ""}
        </p>
        <p className="text-xs text-[var(--trc-ink-muted)]">{view.feeNote}</p>
        <ErrorNote message={error} />
        <div className="flex flex-wrap gap-2">
          {mine?.status === "invited" ? (
            <>
              <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy} onClick={() => act("respond", { accept: true })}>
                Accept invitation (free)
              </button>
              <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs" disabled={busy} onClick={() => act("respond", { accept: false })}>
                Decline
              </button>
            </>
          ) : null}
          {registration && mine?.status === "registered" ? (
            <button type="button" className="trc-btn-primary min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy} onClick={() => act("ready")}>
              I am ready
            </button>
          ) : null}
          {registration && mine && ["registered", "ready"].includes(mine.status) && !view.isOrganiser ? (
            <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs" disabled={busy} onClick={() => act("withdraw")}>
              Withdraw
            </button>
          ) : null}
          {myTable?.matchId && myTable.status !== "completed" ? (
            <Link href={`/ludo/${encodeURIComponent(myTable.matchId)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
              Go to my table
            </Link>
          ) : null}
          {view.isOrganiser && registration ? (
            <>
              <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy} onClick={() => act("launch")}>
                Launch now
              </button>
              <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs" disabled={busy} onClick={() => act("cancel")}>
                Cancel tournament
              </button>
            </>
          ) : null}
        </div>
        {t.status === "completed" && t.championUserId ? (
          <p className="text-sm font-bold text-amber-200">Champion: {view.entries.find((e) => e.userId === t.championUserId)?.displayName ?? "Unknown"}</p>
        ) : null}
      </Card>

      {view.isOrganiser && registration ? (
        <Card title="Invite players">
          <label className="block text-sm">
            <span className="text-xs text-[var(--trc-ink-muted)]">TRC IDs or usernames (spaces or commas between). Invited players enter free.</span>
            <input className="trc-field mt-1 w-full" value={identifiers} onChange={(e) => setIdentifiers(e.target.value)} placeholder="TRC-1234 amaka_o" />
          </label>
          <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy || !identifiers.trim()} onClick={invite}>
            Send invitations
          </button>
        </Card>
      ) : null}

      <Card title="Live tables">
        <LiveGrid tables={view.tables} yourTableId={view.yourTableId} />
      </Card>

      {rounds.length > 0 ? (
        <Card title="Bracket">
          <div className="space-y-4">
            {rounds.map((round) => (
              <div key={round} className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--trc-ink-muted)]">Round {round}</p>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {view.tables
                    .filter((x) => x.roundNumber === round)
                    .map((x) => (
                      <li key={x.id} className={`rounded-xl border p-2 text-xs ${x.id === view.yourTableId ? "border-amber-300/60" : "border-white/10"} bg-black/20`}>
                        <p className="flex justify-between font-bold">
                          <span>{x.label}</span>
                          <span className="text-[var(--trc-ink-muted)]">{x.status}</span>
                        </p>
                        <p className="mt-1 text-[var(--trc-ink-muted)]">{x.players.map((p) => p.displayName).join(", ") || "To be decided"}</p>
                        {x.winnerUserId ? <p className="mt-1 text-emerald-300">Winner: {x.players.find((p) => p.userId === x.winnerUserId)?.displayName ?? "-"}</p> : null}
                        {x.qualifierUserIds.length > 0 ? (
                          <p className="mt-1 text-emerald-200/80">
                            {x.isFinal ? "Final placements" : "Advancing"}: {x.players.filter((player) => x.qualifierUserIds.includes(player.userId)).map((player) => player.displayName).join(", ")}
                          </p>
                        ) : null}
                        {x.status === "ready" && x.readyDeadlineAtMs ? <p className="mt-1 text-amber-300">Ready check closes in {countdown(x.readyDeadlineAtMs - (now + skew.current))}</p> : null}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card title={`Entrants (${registered}/${t.size})`}>
        <ul className="grid gap-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
          {view.entries.map((e) => (
            <li key={e.userId} className="flex justify-between gap-2 rounded-lg bg-black/20 px-3 py-1.5">
              <span className="truncate">{e.displayName}</span>
              <span className="text-xs text-[var(--trc-ink-muted)]">{e.status.replace("_", " ")}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
