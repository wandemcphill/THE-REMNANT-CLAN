"use client";

import { useEffect, useState } from "react";
import { Coins, Loader2, Search, ShieldCheck, X } from "lucide-react";
import { SCRABBLE_RULESETS } from "@/lib/games/scrabble/constants";
import { listEnabledCheckersRulesets } from "@/lib/games/checkers/rulesets";
import type { GameId, GameSettings, TicketRow } from "@/lib/board-games/model";
import { MANDATORY_HOUSE_COMMISSION_BPS } from "@/lib/board-games/finance";

interface MatchmakingModalProps {
  defaultGame: GameId;
  walletBalance: number;
  viewerRating: number;
  settings: { scrabble: GameSettings; checkers: GameSettings };
  realValueEnabled: boolean;
  initialTicket?: TicketRow | null;
  onClose: () => void;
  onMatched: (game: GameId, matchId: string) => void;
}

const STAKE_PRESETS = [0, 100, 250, 500, 1000, 2500];
const CHECKERS_QUICK_RULESET = "english_american";

export function MatchmakingModal({
  defaultGame,
  walletBalance,
  viewerRating,
  settings,
  realValueEnabled,
  initialTicket = null,
  onClose,
  onMatched,
}: MatchmakingModalProps) {
  const [game, setGame] = useState<GameId>(initialTicket?.game ?? defaultGame);
  const activeSettings = settings[game];
  const [ruleset, setRuleset] = useState(
    initialTicket?.ruleset ?? (defaultGame === "scrabble" ? activeSettings.rulesets[0] ?? "standard_english" : CHECKERS_QUICK_RULESET),
  );
  const [stake, setStake] = useState<number>(initialTicket?.stake ?? 0);
  const [customStake, setCustomStake] = useState("");
  const [playerCount, setPlayerCount] = useState<2 | 4>((initialTicket?.playerCount as 2 | 4) ?? 2);
  const [ratingBand, setRatingBand] = useState<"open" | "tight" | "wide">("open");
  const [customCheckers, setCustomCheckers] = useState(false);
  const [ticket, setTicket] = useState<TicketRow | null>(initialTicket && initialTicket.status === "queued" ? initialTicket : null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wagerTermsAccepted, setWagerTermsAccepted] = useState(false);

  const wageringAllowed = realValueEnabled && activeSettings.wageringEnabled;
  const checkersRulesets = listEnabledCheckersRulesets();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!ticket || ticket.status !== "queued") return;
    const tick = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    const poll = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/board-games/queue?ticketId=${encodeURIComponent(ticket.id)}`, { cache: "no-store" });
        const json = await res.json();
        if (!json.ok || !json.ticket) return;
        const t = json.ticket as TicketRow;
        if (t.status === "matched" && t.matchId) {
          onMatched(t.game, t.matchId);
        } else if (t.status === "expired" || t.status === "cancelled") {
          setTicket(null);
          setError(t.status === "expired" ? "Queue ticket expired and any stake was refunded." : null);
        }
      } catch {
        /* retry next cycle */
      }
    }, 2000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [ticket, onMatched]);

  const effectiveStake = customStake.trim() ? Math.max(0, Math.floor(Number(customStake) || 0)) : stake;

  const handleFindMatch = async () => {
    setError(null);
    setBusy(true);
    setElapsedSec(0);
    const isQuickCheckers = game === "checkers" && !customCheckers;
    const selectedRuleset = isQuickCheckers ? CHECKERS_QUICK_RULESET : ruleset;
    const ratingMin = isQuickCheckers ? null : ratingBand === "tight" ? Math.max(100, viewerRating - 150) : ratingBand === "wide" ? Math.max(100, viewerRating - 300) : null;
    const ratingMax = isQuickCheckers ? null : ratingBand === "tight" ? viewerRating + 150 : ratingBand === "wide" ? viewerRating + 300 : null;
    try {
      const res = await fetch("/api/board-games/queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          game,
          ruleset: selectedRuleset,
          entryFee: effectiveStake,
          termsAccepted: effectiveStake > 0 && wagerTermsAccepted,
          playerCount: game === "checkers" ? 2 : playerCount,
          ratingMin,
          ratingMax,
          quickMatch: game === "checkers" ? !customCheckers : undefined,
        }),
      });
      const json = await res.json();
      setBusy(false);
      if (!json.ok) {
        setError(json.error ?? "Could not join matchmaking.");
        return;
      }
      if (json.matchId) {
        onMatched(game, json.matchId);
        return;
      }
      const statusRes = await fetch(`/api/board-games/queue?ticketId=${encodeURIComponent(json.ticketId)}`, { cache: "no-store" });
      const statusJson = await statusRes.json();
      if (statusJson.ok && statusJson.ticket) {
        if (statusJson.ticket.status === "matched" && statusJson.ticket.matchId) {
          onMatched(game, statusJson.ticket.matchId);
          return;
        }
        setTicket(statusJson.ticket);
      } else {
        setTicket({
          id: json.ticketId,
          userId: "",
          game,
          ruleset: selectedRuleset,
          playerCount: game === "checkers" ? 2 : playerCount,
          stake: effectiveStake,
          bucketKey: "",
          entryId: "",
          rating: viewerRating,
          ratingMin,
          ratingMax,
          status: "queued",
          matchId: null,
          displayName: "You",
          expiresAt: Date.now() + 15 * 60_000,
          enqueuedAt: Date.now(),
        });
      }
    } catch {
      setBusy(false);
      setError("Network error while entering matchmaking.");
    }
  };

  const handleCancelSearch = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/board-games/queue", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = await response.json();
      if (json.ok) {
        setTicket(null);
        setElapsedSec(0);
        return;
      }

      // If matching won the race, take the player into the match instead of
      // hiding the ticket or allowing a refund attempt against an active game.
      if (json.code === "QUEUE_MATCHED" && ticket) {
        const statusResponse = await fetch(
          `/api/board-games/queue?ticketId=${encodeURIComponent(ticket.id)}`,
          { cache: "no-store" },
        );
        const statusJson = await statusResponse.json();
        if (statusJson.ok && statusJson.ticket?.status === "matched" && statusJson.ticket.matchId) {
          onMatched(statusJson.ticket.game, statusJson.ticket.matchId);
          return;
        }
      }
      setError(json.error ?? "Could not cancel matchmaking.");
    } catch {
      setError("Network error while cancelling matchmaking. Your queue status has not been changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="matchmaking-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/15 bg-[#131820] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 id="matchmaking-title" className="font-display text-lg font-semibold text-white">
              {game === "checkers" ? (customCheckers ? "Custom Checkers Match" : "Checkers Quick Match") : "Automatic Matchmaking"}
            </h2>
            <p className="text-xs text-slate-400">
              {game === "checkers"
                ? customCheckers
                  ? "Custom Checkers matching uses your selected ruleset and rating range. Wagers only pair with the same stake."
                  : "Find an opponent using standard English/American Checkers. Free games match free games; wagers match the same stake."
                : "Pairs compatible TRC players with the same game, ruleset, seat count, and stake."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close matchmaking modal"
            className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {!ticket ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Select Game</label>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
                  <button
                    type="button"
                    disabled={!settings.scrabble.enabled}
                    onClick={() => {
                      setGame("scrabble");
                      setRuleset(settings.scrabble.rulesets[0] ?? "standard_english");
                    }}
                    className={`rounded-md py-2 text-xs font-medium disabled:opacity-40 ${
                      game === "scrabble" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300"
                    }`}
                  >
                    Scrabble
                  </button>
                  <button
                    type="button"
                    disabled={!settings.checkers.enabled}
                    onClick={() => {
                      setGame("checkers");
                      setRuleset(CHECKERS_QUICK_RULESET);
                      setPlayerCount(2);
                    }}
                    className={`rounded-md py-2 text-xs font-medium disabled:opacity-40 ${
                      game === "checkers" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300"
                    }`}
                  >
                    Checkers
                  </button>
                </div>
              </div>

              {game === "checkers" && !customCheckers ? (
                <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2.5 text-xs text-slate-300">
                  Standard English/American Checkers · 1 vs 1 · Open skill matching. You do not need to choose a ruleset or rating range.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mm-ruleset" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Ruleset
                    </label>
                    <select
                      id="mm-ruleset"
                      value={ruleset}
                      onChange={(e) => setRuleset(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-white"
                    >
                      {(game === "scrabble"
                        ? SCRABBLE_RULESETS.filter((r) => activeSettings.rulesets.includes(r.id))
                        : checkersRulesets.filter((r) => activeSettings.rulesets.includes(r.id))
                      ).map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="mm-players" className="mb-1.5 block text-xs font-medium text-slate-300">
                      Format
                    </label>
                    <select
                      id="mm-players"
                      value={playerCount}
                      disabled={game === "checkers"}
                      onChange={(e) => setPlayerCount(Number(e.target.value) as 2 | 4)}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-white disabled:opacity-50"
                    >
                      <option value={2}>2 Players (Head-to-Head)</option>
                      <option value={4}>4 Players (Table)</option>
                    </select>
                  </div>
                </div>
              )}

              {game === "checkers" ? (
                <button
                  type="button"
                  onClick={() => setCustomCheckers((value) => !value)}
                  className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  {customCheckers ? "← Back to Quick Match" : "Use Custom Match"}
                </button>
              ) : null}

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">Select Wager Stake</label>
                  <span className="text-xs text-slate-400">
                    Wallet: <strong className="font-mono tabular-nums text-[#D4A359]">{walletBalance.toLocaleString()} TRC</strong>
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {STAKE_PRESETS.map((amount) => {
                    const outOfRange =
                      amount > 0 && (!wageringAllowed || amount > walletBalance || amount < activeSettings.minBuyIn || amount > activeSettings.maxBuyIn);
                    return (
                      <button
                        key={amount}
                        type="button"
                        disabled={outOfRange}
                        onClick={() => {
                          setStake(amount);
                          setCustomStake("");
                          setWagerTermsAccepted(false);
                        }}
                        className={`rounded-lg border px-3 py-2.5 font-mono text-xs tabular-nums transition-colors disabled:opacity-35 ${
                          !customStake && stake === amount
                            ? "border-[#D4A359] bg-[#D4A359]/20 text-[#F2D399]"
                            : "border-white/10 bg-[#0B0E14] text-slate-300 hover:border-white/25"
                        }`}
                      >
                        {amount === 0 ? "Free" : `${amount.toLocaleString()} TRC`}
                      </button>
                    );
                  })}
                </div>
                {wageringAllowed ? (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={activeSettings.maxBuyIn}
                      placeholder={`Custom buy-in (${activeSettings.minBuyIn}–${activeSettings.maxBuyIn})`}
                      value={customStake}
                      onChange={(e) => { setCustomStake(e.target.value); setWagerTermsAccepted(false); }}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-1.5 font-mono text-xs text-white placeholder:text-slate-500"
                    />
                  </div>
                ) : null}
                {effectiveStake > 0 ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
                    <Coins className="h-3.5 w-3.5 text-[#D4A359]" />
                    <span>
                      Prize pool: {Math.floor(effectiveStake * playerCount * (1 - MANDATORY_HOUSE_COMMISSION_BPS / 10_000)).toLocaleString()} TRC after{" "}
                      {(MANDATORY_HOUSE_COMMISSION_BPS / 100).toFixed(0)}% commission.
                    </span>
                  </p>
                ) : null}
              </div>

              {effectiveStake > 0 ? (
                <label className="flex items-start gap-2 rounded-lg border border-[#D4A359]/25 bg-[#D4A359]/5 p-3 text-xs text-slate-300">
                  <input type="checkbox" checked={wagerTermsAccepted} onChange={(e) => setWagerTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#D4A359]" />
                  <span>I accept the {effectiveStake.toLocaleString()} TRC matchmaking buy-in. It is reserved in escrow and a fixed 10% commission is deducted before payouts. Cancellation refunds the reserved stake.</span>
                </label>
              ) : null}
              {game !== "checkers" || customCheckers ? (<div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Rating Range</label>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
                  {[
                    { id: "open" as const, label: "Open" },
                    { id: "wide" as const, label: "±300 Elo" },
                    { id: "tight" as const, label: "±150 Elo" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRatingBand(opt.id)}
                      className={`rounded-md py-1.5 text-xs ${ratingBand === opt.id ? "bg-white/15 text-white" : "text-slate-400"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>) : null}

              {error ? (
                <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              ) : null}

              <button
                type="button"
                disabled={busy || (effectiveStake > 0 && !wagerTermsAccepted)}
                onClick={() => void handleFindMatch()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A359] px-4 py-3 text-sm font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E] disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                <span>{busy ? "Entering Queue…" : game === "checkers" && customCheckers ? "Find Custom Match" : game === "checkers" ? "Find Opponent" : "Find Match"}</span>
              </button>
            </>
          ) : (
            <div className="space-y-4 py-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#D4A359]/40 bg-[#D4A359]/15">
                <Loader2 className="h-6 w-6 animate-spin text-[#D4A359]" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Searching TRC Matchmaking Queue…</h3>
                <p className="mt-1 text-xs text-slate-400">
                  {ticket.game === "scrabble"
                    ? `Scrabble · ${ticket.ruleset.replace(/_/g, " ")} · ${ticket.playerCount}P`
                    : "Checkers · Standard rules · 1 vs 1"} ·{" "}
                  {ticket.stake > 0 ? `${ticket.stake.toLocaleString()} TRC Escrow Held` : "Free Match"}
                </p>
                <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">Elapsed: {elapsedSec}s</p>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#0D1117] p-3.5 text-left text-xs text-slate-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Compatible opponents start automatically as soon as seats fill. Cancelling refunds any reserved stake back to your wallet.
                </span>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCancelSearch()}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                {busy ? "Cancelling…" : "Cancel Matchmaking & Refund"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
