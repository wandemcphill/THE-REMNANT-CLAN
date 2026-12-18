"use client";

import { useEffect, useState } from "react";
import { Download, Play, Upload } from "lucide-react";
import { MatchReplayModal } from "./MatchReplayModal";
import { ImportNotationModal } from "./ImportNotationModal";
import { historyRowToReplayPayload, type ReplayMatchPayload } from "@/lib/board-games/replay-engine";
import type { GameId, HistoryRow, LedgerRefRow, ProfileCard, StatsRow } from "@/lib/board-games/model";

interface StatsPayload {
  profile: ProfileCard;
  walletBalance: number;
  stats: StatsRow[];
  history: HistoryRow[];
  ledger: LedgerRefRow[];
}

export function BoardStatsHistoryView({ initialGame }: { initialGame: GameId }) {
  const [game, setGame] = useState<GameId>(initialGame);
  const [data, setData] = useState<StatsPayload | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [activeReplay, setActiveReplay] = useState<{ payload: ReplayMatchPayload; tab: "timeline" | "analysis" | "export" } | null>(null);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    setGame(initialGame);
  }, [initialGame]);

  useEffect(() => {
    let active = true;
    setNote(null);
    fetch(`/api/board-games/stats?game=${game}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (!json.ok) {
          setNote(json.error ?? "Sign in to view your career record and match replays.");
          setData(null);
        } else {
          setData(json as StatsPayload);
        }
      })
      .catch(() => {
        if (active) setNote("Could not load career statistics.");
      });
    return () => {
      active = false;
    };
  }, [game]);

  if (note) {
    return (
      <section className="trc-card space-y-4 rounded-2xl p-6">
        <p className="text-sm text-slate-300">{note}</p>
        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14]"
        >
          <Upload className="h-3.5 w-3.5" /> Import External PDN / PGN / GCG
        </button>
        {showImport ? (
          <ImportNotationModal
            onClose={() => setShowImport(false)}
            onImported={(payload) => {
              setShowImport(false);
              setActiveReplay({ payload, tab: "analysis" });
            }}
          />
        ) : null}
        {activeReplay ? (
          <MatchReplayModal payload={activeReplay.payload} initialTab={activeReplay.tab} onClose={() => setActiveReplay(null)} />
        ) : null}
      </section>
    );
  }

  if (!data) return <p className="text-sm text-slate-400">Loading your career record…</p>;

  const soloPlayedTotal = data.stats.reduce((s, r) => s + (r.soloPlayed ?? 0), 0);
  const soloWinsTotal = data.stats.reduce((s, r) => s + (r.soloWins ?? 0), 0);

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Career Statistics &amp; Match Replays</h2>
          <p className="mt-1 text-sm text-slate-400">
            Ranked stats per ruleset, separate solo practice counts, replay logs, and TRC ledger references.
          </p>
        </div>

        <div className="flex items-center gap-1 self-start rounded-xl border border-white/10 bg-[#131820] p-1">
          <button
            type="button"
            onClick={() => setGame("scrabble")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${game === "scrabble" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300"}`}
          >
            Scrabble Stats
          </button>
          <button
            type="button"
            onClick={() => setGame("checkers")}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${game === "checkers" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300"}`}
          >
            Checkers Stats
          </button>
        </div>
      </div>

      {/* Player Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#131820] p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#D4A359] text-base font-bold text-[#0C0F14]">
            {data.profile.displayName.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h3 className="text-lg font-semibold text-white">{data.profile.displayName}</h3>
            <p className="text-xs text-slate-400">
              @{data.profile.username} · Wallet Balance{" "}
              <strong className="font-mono text-[#D4A359]">{data.walletBalance.toLocaleString()} TRC</strong>
            </p>
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0B0E14] px-4 py-2 text-xs">
          <span className="text-slate-400">Solo Practice (Unranked): </span>
          <strong className="font-mono text-white">
            {soloWinsTotal}W / {soloPlayedTotal} Played
          </strong>
        </div>
      </div>

      {/* Per-ruleset Career Stats */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data.stats.map((row) => {
          const winPct = row.matches > 0 ? ((row.wins / row.matches) * 100).toFixed(1) : "0.0";
          const avg = row.matches > 0 ? Math.round(row.points / row.matches) : 0;
          return (
            <div key={row.ruleset} className="space-y-3 rounded-xl border border-white/10 bg-[#131820] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#D4A359]">{row.ruleset.replace(/_/g, " ")}</span>
                <span className="font-mono text-base font-bold text-white">{row.rating} Elo</span>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-2 text-xs">
                <div>
                  <span className="block text-[10px] text-slate-400">W-L-D</span>
                  <strong className="font-mono text-white">
                    {row.wins}-{row.losses}-{row.draws}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Win %</span>
                  <strong className="font-mono text-emerald-400">{winPct}%</strong>
                </div>
                <div>
                  <span className="block text-[10px] text-slate-400">Streak</span>
                  <strong className="font-mono text-amber-300">
                    {row.streak}W (Best {row.bestStreak})
                  </strong>
                </div>
                {game === "scrabble" ? (
                  <>
                    <div>
                      <span className="block text-[10px] text-slate-400">Total Pts</span>
                      <strong className="font-mono text-slate-200">{row.points.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Avg / Game</span>
                      <strong className="font-mono text-slate-200">{avg}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Best Game</span>
                      <strong className="font-mono text-slate-200">{row.bestScore}</strong>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span className="block text-[10px] text-slate-400">Captures</span>
                      <strong className="font-mono text-slate-200">{row.captures}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Kings</span>
                      <strong className="font-mono text-slate-200">{row.kings}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">Matches</span>
                      <strong className="font-mono text-slate-200">{row.matches}</strong>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Match History & Ledger Audit */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#131820] lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Recent {game === "scrabble" ? "Scrabble" : "Checkers"} Matches</h3>
              <p className="text-xs text-slate-400">Replay verified turns &amp; export PGN / PDN / GCG transcripts</p>
            </div>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#D4A359] px-3.5 py-2 text-xs font-semibold text-[#0C0F14] hover:bg-[#E2B56E]"
            >
              <Upload className="h-3.5 w-3.5" /> Import PDN / PGN / GCG
            </button>
          </div>
          {data.history.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">No verified multiplayer matches completed yet.</p>
          ) : (
            <div className="divide-y divide-white/5">
              {data.history.map((h) => (
                <div key={h.matchId} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span
                        className={`font-semibold uppercase ${
                          h.result === "win" ? "text-emerald-400" : h.result === "loss" ? "text-rose-400" : "text-amber-300"
                        }`}
                      >
                        {h.result}
                      </span>
                      <span>·</span>
                      <span>{h.ruleset.replace(/_/g, " ")}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        Rating {h.ratingBefore} → {h.ratingAfter}
                      </span>
                      <span>·</span>
                      <span>{h.durationSeconds}s</span>
                    </div>
                    <p className="text-sm font-medium text-white">
                      vs {h.opponents.map((o) => o.displayName).join(", ") || "Opponent"}
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        ({h.score} – {h.opponents[0]?.score ?? 0})
                      </span>
                    </p>
                    {h.mode === "paid" ? (
                      <p className="font-mono text-xs tabular-nums text-[#D4A359]">
                        Stake {h.stake.toLocaleString()} TRC · Prize {h.prize.toLocaleString()} TRC
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveReplay({
                          payload: historyRowToReplayPayload(h, data.profile.displayName),
                          tab: "timeline",
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15"
                    >
                      <Play className="h-3.5 w-3.5 text-[#D4A359]" />
                      Replay ({h.replayMoves.length})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveReplay({
                          payload: historyRowToReplayPayload(h, data.profile.displayName),
                          tab: "export",
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A359]/30 bg-[#D4A359]/15 px-3 py-2 text-xs font-medium text-[#F2D399]"
                    >
                      <Download className="h-3.5 w-3.5" /> Export
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#131820]">
          <div className="border-b border-white/10 px-5 py-4">
            <h3 className="text-sm font-semibold text-white">TRC Escrow Ledger Refs</h3>
            <p className="text-xs text-slate-400">Authoritative coin reservations, refunds &amp; prizes</p>
          </div>
          {data.ledger.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">No board-game wager transactions yet.</p>
          ) : (
            <div className="max-h-96 divide-y divide-white/5 overflow-y-auto">
              {data.ledger.map((ref) => (
                <div key={ref.idempotencyKey} className="space-y-0.5 px-4 py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium capitalize text-slate-200">{ref.kind.replace(/_/g, " ")}</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        ref.kind === "entry_hold" ? "text-amber-300" : "text-emerald-400"
                      }`}
                    >
                      {ref.kind === "entry_hold" ? `-${ref.amount.toLocaleString()}` : `+${ref.amount.toLocaleString()}`} TRC
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-slate-400">
                    {ref.status} · {ref.idempotencyKey}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {activeReplay ? (
        <MatchReplayModal payload={activeReplay.payload} initialTab={activeReplay.tab} onClose={() => setActiveReplay(null)} />
      ) : null}

      {showImport ? (
        <ImportNotationModal
          onClose={() => setShowImport(false)}
          onImported={(payload) => {
            setShowImport(false);
            setActiveReplay({ payload, tab: "analysis" });
          }}
        />
      ) : null}
    </section>
  );
}
