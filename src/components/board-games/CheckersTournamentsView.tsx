"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Award, CheckCircle2, Clock3, Crown, Eye, LockKeyhole, Plus, ShieldCheck, Swords, Trophy, Users } from "lucide-react";
import { calculatePrizePool, WINNER_TAKES_ALL, type PrizeFormula } from "@/lib/board-games/finance";
import type { RoomVisibility } from "@/lib/board-games/model";
import type { BoardTournamentCard, BoardTournamentView } from "@/lib/board-games/tournament-service";

type Props = {
  tournamentId?: string;
  initialCode?: string;
  signedIn: boolean;
  viewerId: string;
  rulesets: string[];
  realValueEnabled: boolean;
  minBuyIn: number;
  maxBuyIn: number;
};

type ApiResult<T> = { ok: true } & T | { ok: false; error?: string; code?: string };

const SPLITS: Array<{ value: PrizeFormula["presetId"]; label: string; formula: PrizeFormula }> = [
  { value: "winner_takes_all", label: "Winner takes all · 100%", formula: WINNER_TAKES_ALL },
  {
    value: "top_two_80_20",
    label: "Top two · 80% / 20%",
    formula: { presetId: "top_two_80_20", firstPlacePercent: 80, secondPlaceEnabled: true, secondPlacePercent: 20, thirdPlaceEnabled: false, thirdPlacePercent: 0 },
  },
  {
    value: "top_three_70_20_10",
    label: "Top three · 70% / 20% / 10%",
    formula: { presetId: "top_three_70_20_10", firstPlacePercent: 70, secondPlaceEnabled: true, secondPlacePercent: 20, thirdPlaceEnabled: true, thirdPlacePercent: 10 },
  },
];

function money(value: number): string {
  return `${Math.floor(value).toLocaleString()} TRC`;
}

function prizeLabel(formula: PrizeFormula): string {
  return SPLITS.find((row) => row.value === formula.presetId)?.label ?? "Custom prize split";
}

function statusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function CheckersTournamentsView({
  tournamentId,
  initialCode = "",
  signedIn,
  viewerId,
  rulesets,
  realValueEnabled,
  minBuyIn,
  maxBuyIn,
}: Props) {
  const router = useRouter();
  const [items, setItems] = useState<BoardTournamentCard[]>([]);
  const [view, setView] = useState<BoardTournamentView | null>(null);
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("TRC Checkers Cup");
  const [visibility, setVisibility] = useState<RoomVisibility>("public");
  const [ruleset, setRuleset] = useState(rulesets[0] ?? "english_american");
  const [entryFee, setEntryFee] = useState(0);
  const [capacity, setCapacity] = useState(16);
  const [split, setSplit] = useState<PrizeFormula["presetId"]>("winner_takes_all");
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const base = "/games/checkers";
  const selectedSplit = SPLITS.find((row) => row.value === split) ?? SPLITS[0];

  const loadList = useCallback(async () => {
    try {
      const response = await fetch("/api/board-games/tournaments", { cache: "no-store" });
      const json = await response.json() as ApiResult<{ tournaments: BoardTournamentCard[] }>;
      if (!json.ok) {
        setError(json.error ?? "Could not load Checkers tournaments.");
        return;
      }
      setItems(json.tournaments);
      setError(null);
    } catch {
      setError("Network error while loading tournaments.");
    }
  }, []);

  const loadDetail = useCallback(async (id: string, suppliedCode = "") => {
    try {
      const query = suppliedCode ? `?code=${encodeURIComponent(suppliedCode)}` : "";
      const response = await fetch(`/api/board-games/tournaments/${encodeURIComponent(id)}${query}`, { cache: "no-store" });
      const json = await response.json() as ApiResult<{ view: BoardTournamentView }>;
      if (!json.ok) {
        setView(null);
        setError(json.error ?? "Could not open this tournament.");
        return;
      }
      setView(json.view);
      setError(null);
    } catch {
      setView(null);
      setError("Network error while opening the tournament.");
    }
  }, []);

  useEffect(() => {
    setCode(initialCode);
    if (tournamentId) void loadDetail(tournamentId, initialCode);
    else void loadList();
  }, [tournamentId, initialCode, loadDetail, loadList]);

  useEffect(() => {
    if (!tournamentId) return;
    const interval = window.setInterval(() => {
      void loadDetail(tournamentId, code);
    }, 5_000);
    return () => window.clearInterval(interval);
  }, [tournamentId, code, loadDetail]);

  useEffect(() => {
    if (tournamentId) return;
    const interval = window.setInterval(() => {
      void loadList();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [tournamentId, loadList]);

  const preview = useMemo(() => {
    if (!view || view.tournament.entryFee <= 0) return null;
    try {
      return calculatePrizePool({
        buyInPerPlayer: view.tournament.entryFee,
        participantCount: view.entrants.filter((entry) => entry.status !== "withdrawn").length,
        formula: view.tournament.prizeFormula,
        commissionBps: 1000,
      });
    } catch {
      return null;
    }
  }, [view]);

  async function createTournament(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!signedIn) {
      router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/tournaments`)}`);
      return;
    }
    if (entryFee > 0 && !realValueEnabled) {
      setError("Paid tournaments are not enabled on this deployment. Choose a free tournament.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/board-games/tournaments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          visibility,
          ruleset,
          entryFee,
          maxEntrants: capacity,
          prizeFormula: selectedSplit.formula,
        }),
      });
      const json = await response.json() as ApiResult<{ view: BoardTournamentView }>;
      if (!json.ok) {
        setError(json.error ?? "Could not create the tournament.");
        return;
      }
      const id = json.view.tournament.id;
      const accessCode = json.view.accessCode;
      router.push(`${base}/tournaments/${encodeURIComponent(id)}${accessCode ? `?code=${encodeURIComponent(accessCode)}` : ""}`);
    } catch {
      setError("Network error while creating the tournament.");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "register" | "leave" | "start" | "cancel") {
    if (!tournamentId) return;
    if (!signedIn) {
      router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/tournaments/${tournamentId}`)}`);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/board-games/tournaments/${encodeURIComponent(tournamentId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, accessCode: code }),
      });
      const json = await response.json() as ApiResult<{ view?: BoardTournamentView; refunded?: number }>;
      if (!json.ok) {
        setError(json.error ?? `Could not ${action} this tournament.`);
        return;
      }
      if (json.view) setView(json.view);
      else await loadDetail(tournamentId, code);
      if (action === "cancel") setNotice(`Tournament cancelled. ${money(json.refunded ?? 0)} refunded.`);
      if (action === "leave") setNotice("You have left the registration list and your entry has been refunded.");
      if (action === "start") setNotice("Tournament started. The first-round bracket and byes are now active.");
      if (action === "register") setNotice("You are registered. Your place is reserved.");
      await loadList();
    } catch {
      setError("Network error while updating the tournament.");
    } finally {
      setBusy(false);
    }
  }

  async function copyShareLink() {
    if (!view) return;
    const accessCode = view.accessCode ?? view.tournament.accessCode;
    const url = `${window.location.origin}${base}/tournaments/${encodeURIComponent(view.tournament.id)}${accessCode ? `?code=${encodeURIComponent(accessCode)}` : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(accessCode ? `Tournament link and private code ${accessCode} copied.` : "Public tournament link copied.");
    } catch {
      setNotice(url);
    }
  }

  if (tournamentId) {
    const tournament = view?.tournament;
    const registeredCount = view?.entrants.filter((entry) => entry.status !== "withdrawn").length ?? 0;
    const rounds = view ? [...new Set(view.matches.map((match) => match.roundNumber))].sort((a, b) => a - b) : [];
    const viewerHasCode = Boolean(view?.accessCode);

    return (
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`${base}/tournaments`} className="inline-flex items-center gap-2 text-sm font-semibold text-[#D4A359] hover:underline">
            <ArrowLeft className="h-4 w-4" /> All tournaments
          </Link>
          {view ? (
            <button type="button" onClick={() => void copyShareLink()} className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
              Copy tournament invite
            </button>
          ) : null}
        </div>

        {error && !view ? (
          <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-950/20 p-5">
            <p className="text-sm text-amber-100">{error}</p>
            <label className="block text-xs text-slate-300">
              Private tournament code
              <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={6} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 font-mono tracking-widest text-white" placeholder="6-character code" />
            </label>
            <button type="button" onClick={() => void loadDetail(tournamentId, code)} disabled={code.trim().length !== 6} className="rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-bold text-[#0C0F14] disabled:opacity-40">
              Open private tournament
            </button>
          </div>
        ) : null}

        {view && tournament ? (
          <>
            <div className="rounded-3xl border border-[#D4A359]/30 bg-[#111720] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#D4A359]">
                    <Trophy className="h-3.5 w-3.5" /> TRC Checkers Tournament
                    {tournament.visibility === "private" ? <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-slate-300"><LockKeyhole className="h-3 w-3" /> Private</span> : <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-emerald-300">Public · Open registration</span>}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">{tournament.name}</h2>
                  <p className="text-xs text-slate-400">{tournament.ruleset.replace(/_/g, " ")} · Single elimination · Every bracket match is 1 vs 1</p>
                </div>
                <span className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs font-semibold text-slate-200">{statusLabel(tournament.status)}</span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl bg-black/20 p-3"><Users className="mb-1 h-4 w-4 text-[#D4A359]" /><strong className="block text-xl text-white">{registeredCount}/{tournament.maxEntrants}</strong><span className="text-[10px] text-slate-400">Registered players</span></div>
                <div className="rounded-xl bg-black/20 p-3"><Clock3 className="mb-1 h-4 w-4 text-[#D4A359]" /><strong className="block text-xl text-white">15 sec</strong><span className="text-[10px] text-slate-400">Per move clock</span></div>
                <div className="rounded-xl bg-black/20 p-3"><Swords className="mb-1 h-4 w-4 text-[#D4A359]" /><strong className="block text-xl text-white">{view.matches.length}</strong><span className="text-[10px] text-slate-400">Bracket matches</span></div>
                <div className="rounded-xl bg-black/20 p-3"><Crown className="mb-1 h-4 w-4 text-[#D4A359]" /><strong className="block truncate text-lg text-white">{view.entrants.find((entry) => entry.userId === tournament.championUserId)?.displayName ?? "—"}</strong><span className="text-[10px] text-slate-400">Champion</span></div>
              </div>

              {tournament.entryFee > 0 ? (
                <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
                  <div className="flex flex-wrap justify-between gap-2 text-slate-300">
                    <span>Entry · {money(tournament.entryFee)} per player</span>
                    <span>Gross pool · {money(preview?.grossPool ?? tournament.entryFee * registeredCount)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-between gap-2">
                    <span className="text-slate-400">Fixed 10% platform commission · {money(preview?.houseCommissionAmount ?? Math.floor(tournament.entryFee * registeredCount * 0.1))}</span>
                    <strong className="text-emerald-300">Estimated net prizes · {money(preview?.netPrizePool ?? 0)}</strong>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">{prizeLabel(tournament.prizeFormula)} was locked when registration opened.</p>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-400">Free entry · No TRC is reserved or deducted.</p>
              )}

              {tournament.visibility === "private" && viewerHasCode ? (
                <div className="mt-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-slate-300">
                  Private code <strong className="ml-2 font-mono tracking-[0.2em] text-[#F2D399]">{view.accessCode}</strong>
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-2">
                {tournament.status === "registration" && !view.viewerRegistered ? (
                  <button type="button" disabled={busy || !signedIn || registeredCount >= tournament.maxEntrants} onClick={() => void act("register")} className="rounded-full bg-[#D4A359] px-5 py-2.5 text-sm font-bold text-[#0C0F14] disabled:opacity-40">
                    {busy ? "Working…" : tournament.entryFee > 0 ? `Register · ${money(tournament.entryFee)}` : "Register free"}
                  </button>
                ) : null}
                {tournament.status === "registration" && view.viewerRegistered ? (
                  <button type="button" disabled={busy} onClick={() => void act("leave")} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 disabled:opacity-40">Leave and refund entry</button>
                ) : null}
                {view.isOrganiser && tournament.status === "registration" ? (
                  <>
                    <button type="button" disabled={busy || registeredCount < 2} onClick={() => void act("start")} className="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">Start tournament</button>
                    <button type="button" disabled={busy} onClick={() => void act("cancel")} className="rounded-full border border-red-400/30 px-4 py-2 text-xs font-semibold text-red-200 disabled:opacity-40">Cancel and refund</button>
                  </>
                ) : null}
                {!signedIn && tournament.status === "registration" ? <span className="self-center text-xs text-slate-400">Sign in to register.</span> : null}
              </div>
            </div>

            {notice ? <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-xs text-emerald-200">{notice}</p> : null}
            {error && view ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-950/20 p-3 text-xs text-red-200">{error}</p> : null}

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
              <section className="space-y-3 rounded-2xl border border-white/10 bg-[#131820] p-4">
                <div className="flex items-center justify-between"><h3 className="font-display text-lg font-bold text-white">Tournament bracket</h3><span className="text-[10px] text-slate-500">Winners advance automatically</span></div>
                {rounds.length === 0 ? <p className="py-8 text-center text-xs text-slate-500">The bracket appears when the organiser starts the tournament.</p> : (
                  <div className="space-y-4">
                    {rounds.map((round) => (
                      <div key={round} className="space-y-2">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-[#D4A359]">{view.matches.find((match) => match.roundNumber === round)?.label.replace(/ \d+$/, "") ?? `Round ${round}`}</p>
                        <div className="grid gap-2 md:grid-cols-2">
                          {view.matches.filter((match) => match.roundNumber === round).map((match) => (
                            <div key={match.id} className="rounded-xl border border-white/10 bg-[#0B0E14] p-3">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-[10px] text-slate-500">{match.label} · Match {match.matchNumber}</span>
                                <span className={`text-[10px] font-semibold ${match.status === "completed" || match.status === "bye" ? "text-emerald-300" : match.status === "live" ? "text-amber-300" : "text-slate-400"}`}>{statusLabel(match.status)}</span>
                              </div>
                              {[{ name: match.slotOneName ?? "TBD", id: match.slotOneUserId }, { name: match.slotTwoName ?? "TBD", id: match.slotTwoUserId }].map((player, index) => (
                                <div key={index} className={`flex items-center justify-between gap-2 border-t border-white/5 py-2 text-xs ${match.winnerUserId === player.id ? "font-bold text-emerald-200" : "text-slate-300"}`}>
                                  <span className="truncate">{player.name}</span>
                                  {match.winnerUserId === player.id ? <Crown className="h-3.5 w-3.5 text-[#D4A359]" /> : null}
                                  {match.loserUserId === player.id ? <span className="text-[10px] text-slate-500">Eliminated</span> : null}
                                </div>
                              ))}
                              {match.status === "bye" ? <p className="mt-2 text-[10px] text-emerald-300">Automatic bye · advances to next round</p> : null}
                              {match.status === "live" && match.boardMatchId ? (
                                <div className="mt-2 flex flex-wrap gap-2">
                                  {(match.slotOneUserId === viewerId || match.slotTwoUserId === viewerId) ? (
                                    <Link href={`${base}/match/${encodeURIComponent(match.boardMatchId)}${match.roomCode ? `?code=${encodeURIComponent(match.roomCode)}` : ""}`} className="inline-flex items-center gap-1 rounded-lg bg-[#D4A359] px-3 py-1.5 text-[10px] font-bold text-[#0C0F14]"><Swords className="h-3 w-3" /> Play match</Link>
                                  ) : null}
                                  <Link href={`${base}/spectate/${encodeURIComponent(match.boardMatchId)}${match.roomCode ? `?code=${encodeURIComponent(match.roomCode)}` : ""}`} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-[10px] font-semibold text-slate-300"><Eye className="h-3 w-3" /> Watch</Link>
                                </div>
                              ) : null}
                              {match.status === "ready" || match.status === "creating" ? <p className="mt-2 text-[10px] text-slate-400">Setting up the 1v1 Checkers room…</p> : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <aside className="space-y-4">
                <section className="rounded-2xl border border-white/10 bg-[#131820] p-4">
                  <h3 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-white"><Users className="h-4 w-4 text-[#D4A359]" /> Entrants</h3>
                  <div className="space-y-2">
                    {view.entrants.filter((entry) => entry.status !== "withdrawn").map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0E14] px-3 py-2">
                        <div className="min-w-0"><p className="truncate text-xs font-semibold text-white">#{entry.seed} · {entry.displayName}</p><p className="text-[10px] text-slate-500">Rating {entry.rating}</p></div>
                        <span className="shrink-0 text-right text-[10px] text-slate-400">{entry.finalPlace ? `Place ${entry.finalPlace}` : statusLabel(entry.status)}</span>
                      </div>
                    ))}
                    {view.entrants.filter((entry) => entry.status !== "withdrawn").length === 0 ? <p className="text-xs text-slate-500">No entrants yet.</p> : null}
                  </div>
                </section>

                <section className="rounded-2xl border border-white/10 bg-[#131820] p-4">
                  <h3 className="mb-3 flex items-center gap-2 font-display text-lg font-bold text-white"><Award className="h-4 w-4 text-[#D4A359]" /> Prize progression</h3>
                  {tournament.entryFee === 0 ? <p className="text-xs text-slate-400">This is a free tournament. No wallet entry or payout is involved.</p> : (
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between text-slate-400"><span>Entry pool</span><span>{money(preview?.grossPool ?? tournament.entryFee * registeredCount)}</span></div>
                      <div className="flex justify-between text-slate-400"><span>Platform fee</span><span>{money(preview?.houseCommissionAmount ?? 0)}</span></div>
                      {preview ? [
                        { label: "Champion", value: preview.payouts.first },
                        { label: "Second", value: preview.payouts.second },
                        { label: "Third", value: preview.payouts.third },
                      ].filter((row) => row.value > 0).map((row) => <div key={row.label} className="flex justify-between border-t border-white/5 pt-2 text-slate-200"><span>{row.label}</span><strong>{money(row.value)}</strong></div>) : <p className="text-[10px] text-slate-500">Final prize amounts are confirmed when registration closes and the tournament starts.</p>}
                      <p className="pt-1 text-[10px] text-slate-500">Payouts are released to the winners' withdrawable prize wallets only after the server verifies the final match result.</p>
                    </div>
                  )}
                  {tournament.settlementStatus === "pending" ? <p className="mt-3 rounded-lg bg-amber-400/10 p-2 text-[10px] text-amber-200">Prize settlement pending; the worker will retry it.</p> : null}
                  {tournament.settlementStatus === "settled" && tournament.entryFee > 0 ? <p className="mt-3 inline-flex items-center gap-1 text-[10px] text-emerald-300"><CheckCircle2 className="h-3 w-3" /> Prize settlement complete</p> : null}
                </section>
              </aside>
            </div>
          </>
        ) : null}
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-[#D4A359]">Checkers / Draughts</p>
          <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">Tournaments</h2>
          <p className="mt-1 max-w-2xl text-xs text-slate-400">Organise a clan cup or enter an open tournament. Every bracket fixture is a separate 1v1 Checkers game with a 15-second move clock.</p>
        </div>
        <button type="button" onClick={() => signedIn ? setShowCreate((value) => !value) : router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/tournaments`)}`)} className="inline-flex items-center gap-2 rounded-full bg-[#D4A359] px-4 py-2.5 text-xs font-bold text-[#0C0F14]"><Plus className="h-4 w-4" /> Organise tournament</button>
      </div>

      {showCreate ? (
        <form onSubmit={createTournament} className="space-y-4 rounded-2xl border border-[#D4A359]/30 bg-[#111720] p-4 sm:p-5">
          <div className="flex items-center justify-between"><h3 className="font-display text-lg font-bold text-white">Create a Checkers tournament</h3><span className="text-[10px] text-emerald-300"><ShieldCheck className="mr-1 inline h-3 w-3" /> Server-managed bracket</span></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-slate-300">Tournament name<input value={name} onChange={(event) => setName(event.target.value)} minLength={3} maxLength={80} required className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white" /></label>
            <label className="text-xs text-slate-300">Ruleset<select value={ruleset} onChange={(event) => setRuleset(event.target.value)} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white">{rulesets.map((row) => <option key={row} value={row}>{row.replace(/_/g, " ")}</option>)}</select></label>
            <label className="text-xs text-slate-300">Access<select value={visibility} onChange={(event) => setVisibility(event.target.value as RoomVisibility)} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white"><option value="public">Public · anyone can register · no code</option><option value="private">Private · access code required</option></select></label>
            <label className="text-xs text-slate-300">Maximum entrants<select value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white">{[2, 4, 8, 16, 32, 64].map((row) => <option key={row} value={row}>{row} players</option>)}</select></label>
            <label className="text-xs text-slate-300">Entry fee (TRC)<input type="number" value={entryFee} onChange={(event) => setEntryFee(Math.max(0, Math.floor(Number(event.target.value) || 0)))} min={0} max={maxBuyIn} step={1} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white" /><span className="mt-1 block text-[10px] text-slate-500">Enter 0 for free. Paid entries use TRC escrow.</span></label>
            <label className="text-xs text-slate-300">Prize distribution<select value={split} onChange={(event) => setSplit(event.target.value as PrizeFormula["presetId"])} className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-sm text-white">{SPLITS.map((row) => <option key={row.value} value={row.value}>{row.label}</option>)}</select></label>
          </div>
          {entryFee > 0 ? <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-[11px] text-amber-100">Each entrant contributes {money(entryFee)}. The pool is held in TRC escrow; the fixed 10% platform commission is deducted before the configured prizes are paid.</p> : null}
          {visibility === "public" ? <p className="text-[11px] text-emerald-300">Public tournaments do not generate or expose access codes. Anyone can open the tournament and register while registration is open.</p> : <p className="text-[11px] text-amber-200">A private access code will be generated. Share it only with intended entrants.</p>}
          <div className="flex flex-wrap gap-2"><button disabled={busy || !name.trim() || (entryFee > 0 && (!realValueEnabled || entryFee < minBuyIn || entryFee > maxBuyIn))} className="rounded-full bg-[#D4A359] px-5 py-2.5 text-xs font-bold text-[#0C0F14] disabled:opacity-40">{busy ? "Creating…" : "Create tournament"}</button><button type="button" onClick={() => setShowCreate(false)} className="rounded-full border border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-300">Close</button></div>
        </form>
      ) : null}

      {error ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-950/20 p-3 text-xs text-red-200">{error}</p> : null}
      <div className="space-y-3">
        <div className="flex items-center justify-between"><h3 className="font-display text-lg font-bold text-white">Open and recent tournaments</h3><button type="button" onClick={() => void loadList()} className="text-xs text-[#D4A359] hover:underline">Refresh</button></div>
        {items.length === 0 ? <div className="rounded-2xl border border-white/10 bg-[#131820] p-8 text-center"><Trophy className="mx-auto mb-2 h-7 w-7 text-[#D4A359]" /><p className="text-sm font-semibold text-white">No Checkers tournaments listed yet</p><p className="mt-1 text-xs text-slate-400">Create the first public cup or organise a private competition.</p></div> : (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((item) => (
              <article key={item.id} className="rounded-2xl border border-white/10 bg-[#131820] p-4">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h4 className="truncate text-sm font-bold text-white">{item.name}</h4><p className="mt-1 text-[10px] text-slate-400">{item.ruleset.replace(/_/g, " ")} · {item.visibility === "public" ? "Public" : "Private"} · Organised by {item.organiserName}</p></div><span className="shrink-0 rounded-full bg-white/5 px-2 py-1 text-[10px] text-slate-300">{statusLabel(item.status)}</span></div>
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-300"><span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#D4A359]" /> {item.entrants}/{item.maxEntrants}</span><span>{item.entryFee > 0 ? `${money(item.entryFee)} entry` : "Free entry"}</span><span>Round {item.currentRound || "—"}</span></div>
                {item.championUserId ? <p className="mt-2 text-[11px] text-emerald-300">Champion confirmed</p> : null}
                <Link href={`${base}/tournaments/${encodeURIComponent(item.id)}`} className="mt-4 inline-flex items-center gap-1 rounded-lg bg-[#D4A359] px-3 py-2 text-[11px] font-bold text-[#0C0F14]">Open tournament <ArrowLeft className="h-3 w-3 rotate-180" /></Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
