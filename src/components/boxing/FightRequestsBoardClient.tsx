"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Info, Swords, Trophy } from "lucide-react";
import type {
  BoxingLeaderboardEntry,
  DirectChallengeRecord,
  FightRequestKind,
  FightRequestRecord,
  LeaderboardCategory,
} from "@/lib/boxing/ecosystem-types";
import type { FighterRecord } from "@/lib/boxing/types";

export function FightRequestsBoardClient() {
  const [subTab, setSubTab] = useState<"requests" | "challenges" | "matchmaking" | "rankings">("requests");
  const [myFighters, setMyFighters] = useState<FighterRecord[]>([]);
  const [selectedFighterId, setSelectedFighterId] = useState("");
  const [requests, setRequests] = useState<FightRequestRecord[]>([]);
  const [challenges, setChallenges] = useState<DirectChallengeRecord[]>([]);
  const [leaderboards, setLeaderboards] = useState<BoxingLeaderboardEntry[]>([]);
  const [lbCategory, setLbCategory] = useState<LeaderboardCategory>("pound_for_pound");

  // Filters
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState<"all" | FightRequestKind>("all");
  const [maxRankFilter, setMaxRankFilter] = useState("");
  const [minRatingFilter, setMinRatingFilter] = useState("");

  // Publish Form
  const [pubKind, setPubKind] = useState<FightRequestKind>("ranked_professional");
  const [pubMinRating, setPubMinRating] = useState(1350);
  const [pubMaxRating, setPubMaxRating] = useState(1950);
  const [pubMinRank, setPubMinRank] = useState("");
  const [pubMaxRank, setPubMaxRank] = useState("50");
  const [pubDesc, setPubDesc] = useState("");

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const qParams = new URLSearchParams();
    if (divisionFilter !== "all") qParams.set("division", divisionFilter);
    if (kindFilter !== "all") qParams.set("requestKind", kindFilter);
    if (maxRankFilter) qParams.set("maxRank", maxRankFilter);
    if (minRatingFilter) qParams.set("minRating", minRatingFilter);

    const [fRes, rRes, cRes, lRes] = await Promise.all([
      fetch("/api/boxing/fighters", { cache: "no-store" }),
      fetch(`/api/boxing/requests?${qParams.toString()}`, { cache: "no-store" }),
      fetch("/api/boxing/challenges", { cache: "no-store" }),
      fetch(`/api/boxing/leaderboards?category=${lbCategory}`, { cache: "no-store" }),
    ]);
    const [fJ, rJ, cJ, lJ] = await Promise.all([fRes.json(), rRes.json(), cRes.json(), lRes.json()]);
    if (Array.isArray(fJ.fighters)) {
      setMyFighters(fJ.fighters);
      setSelectedFighterId((prev) => prev || fJ.fighters[0]?.id || "");
    }
    if (Array.isArray(rJ.requests)) setRequests(rJ.requests);
    if (Array.isArray(cJ.challenges)) setChallenges(cJ.challenges);
    if (Array.isArray(lJ.entries)) setLeaderboards(lJ.entries);
  }, [divisionFilter, kindFilter, maxRankFilter, minRatingFilter, lbCategory]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function publishRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFighterId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/boxing/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fighterId: selectedFighterId,
          requestKind: pubKind,
          minRating: pubMinRating,
          maxRating: pubMaxRating,
          minRank: pubMinRank ? Number(pubMinRank) : null,
          maxRank: pubMaxRank ? Number(pubMaxRank) : null,
          description: pubDesc,
        }),
      });
      const j = await res.json();
      setFeedback(
        res.ok
          ? "Public fight request published (rating only changes after verified bout results)."
          : j.error ?? "Failed posting request.",
      );
      if (res.ok) {
        setPubDesc("");
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function acceptRequest(requestId: string) {
    if (!selectedFighterId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/boxing/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, acceptorFighterId: selectedFighterId }),
      });
      const j = await res.json();
      setFeedback(
        res.ok
          ? `Match locked! Room ${j.room?.id.slice(0, 8)} ready.`
          : j.error ?? "Fighter did not meet request eligibility.",
      );
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function respondChallenge(challengeId: string, action: "accept" | "decline" | "withdraw") {
    setBusy(true);
    try {
      const res = await fetch("/api/boxing/challenges", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId, action }),
      });
      const j = await res.json();
      setFeedback(res.ok ? `Challenge ${action}ed.` : j.error ?? "Failed.");
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function queueMatchmaking() {
    if (!selectedFighterId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/boxing/matchmaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fighterId: selectedFighterId }),
      });
      const j = await res.json();
      setFeedback(
        j.matched
          ? `Matched in room ${j.room?.id}!`
          : "Queued in weight-class matchmaking — waiting for compatible rating.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/games/boxing" className="text-xs font-bold text-amber-400 hover:underline">
            ← Back to TRC Boxing Hub
          </Link>
          <h1 className="mt-1 text-2xl font-black text-white">
            Professional Fight Requests, Challenges & Rankings
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link href="/boxing/rooms" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
            Rooms Discovery
          </Link>
          <Link href="/boxing/tournaments" className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold">
            Tournaments
          </Link>
          <Link
            href="/boxing/heavyweight-championship"
            className="rounded-lg bg-amber-500/20 px-3 py-1.5 font-bold text-amber-300"
          >
            Heavyweight Championship
          </Link>
        </div>
      </div>

      {/* Explicit UX Explainer: Rank Position (#1 = highest) vs Glicko-2 Numeric Rating */}
      <div className="flex items-start gap-2 rounded-xl border border-sky-500/35 bg-sky-950/35 p-3 text-xs text-sky-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <div>
          <strong>Rank Position vs Numeric Rating:</strong> Leaderboard{" "}
          <strong>Rank Position (#1 is highest)</strong> reflects your standing on the division ladder,
          whereas <strong>Glicko-2 Rating (e.g. 1500–2100)</strong> is your numeric skill score.
          Publishing or declining requests never modifies ratings — only completed sanctioned fights update Glicko-2.
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      {myFighters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
          <span className="font-bold text-slate-400">Active Boxer:</span>
          <select
            value={selectedFighterId}
            onChange={(e) => setSelectedFighterId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-bold text-white"
          >
            {myFighters.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} ({f.division})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2 text-xs">
        {(
          [
            ["requests", "Public Fight Requests Board"],
            ["challenges", "Direct Boxer Challenges"],
            ["matchmaking", "Pro Matchmaking Queue"],
            ["rankings", "Glicko-2 & Championship Rankings"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-xl px-3 py-2 font-bold ${
              subTab === id ? "bg-amber-500 text-slate-950" : "bg-slate-900 text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* PUBLIC FIGHT REQUESTS */}
      {subTab === "requests" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <form
            onSubmit={publishRequest}
            className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs lg:col-span-4"
          >
            <h2 className="text-sm font-black text-white">Publish Fight Request</h2>
            <select
              value={pubKind}
              onChange={(e) => setPubKind(e.target.value as FightRequestKind)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="ranked_professional">Ranked Professional Bout</option>
              <option value="tournament_entry">Tournament Qualifier / Entry Request</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">Min Rating Score</label>
                <input
                  type="number"
                  value={pubMinRating}
                  onChange={(e) => setPubMinRating(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Max Rating Score</label>
                <input
                  type="number"
                  value={pubMaxRating}
                  onChange={(e) => setPubMaxRating(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Min Rank Pos (#1 top)</label>
                <input
                  type="number"
                  min={1}
                  placeholder="1"
                  value={pubMinRank}
                  onChange={(e) => setPubMinRank(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Max Rank Pos</label>
                <input
                  type="number"
                  min={1}
                  placeholder="50"
                  value={pubMaxRank}
                  onChange={(e) => setPubMaxRank(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                />
              </div>
            </div>
            <input
              maxLength={180}
              value={pubDesc}
              onChange={(e) => setPubDesc(e.target.value)}
              placeholder="Schedule & callout notes..."
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
            />
            <button
              type="submit"
              disabled={busy || !selectedFighterId}
              className="rounded-xl bg-amber-500 py-2 font-black text-slate-950 disabled:opacity-40"
            >
              Publish Public Request
            </button>
          </form>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-8">
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
              >
                <option value="all">All Divisions</option>
                <option value="Featherweight">Featherweight</option>
                <option value="Welterweight">Welterweight</option>
                <option value="Middleweight">Middleweight</option>
                <option value="Heavyweight">Heavyweight</option>
              </select>
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as "all" | FightRequestKind)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
              >
                <option value="all">All Types</option>
                <option value="ranked_professional">Ranked Pro Bouts</option>
                <option value="tournament_entry">Tournament Requests</option>
              </select>
              <input
                type="number"
                placeholder="Min Rating..."
                value={minRatingFilter}
                onChange={(e) => setMinRatingFilter(e.target.value)}
                className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
              />
              <input
                type="number"
                placeholder="Max Rank #..."
                value={maxRankFilter}
                onChange={(e) => setMaxRankFilter(e.target.value)}
                className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
              />
            </div>

            {requests.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No matching open requests yet. Publish one to open the board.
              </p>
            ) : (
              requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/boxing/fighters/${r.fighterId}`}
                        className="font-black text-white hover:text-amber-300"
                      >
                        {r.fighterName}
                      </Link>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                        {r.requestKind === "ranked_professional" ? "RANKED PRO" : "TOURNAMENT REQ"}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {r.division} · Rating Wanted: {r.minRating}–{r.maxRating} · Rank Pos:{" "}
                      #{r.minRank ?? 1}–#{r.maxRank ?? "Any"} · Requester Verified Rating:{" "}
                      {Math.round(r.requesterRatingSnapshot)} (#{r.requesterRankSnapshot ?? 1})
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !selectedFighterId}
                    onClick={() => acceptRequest(r.id)}
                    className="rounded-lg bg-red-600 px-3 py-1.5 font-black text-white disabled:opacity-40"
                  >
                    Accept & Lock Bout
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* DIRECT CHALLENGES */}
      {subTab === "challenges" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs">
          <h2 className="flex items-center gap-1.5 text-sm font-black text-white">
            <Swords className="h-4 w-4 text-red-400" /> Direct 1v1 Challenges
          </h2>
          <p className="mt-1 text-slate-400">
            Visit any boxer&apos;s public profile to issue a direct challenge. Accepting locks both fighters
            into a fight room; declining never lowers rankings.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {challenges.length === 0 ? (
              <p className="text-slate-400">No active direct challenges.</p>
            ) : (
              challenges.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3"
                >
                  <div>
                    <div className="font-bold text-white">
                      {c.challengerFighterName} vs {c.targetFighterName} ({c.roundsScheduled}R ·{" "}
                      {c.division})
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Status: {c.status.toUpperCase()} {c.message && `· "${c.message}"`}
                    </div>
                  </div>
                  {c.status === "pending" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => respondChallenge(c.id, "accept")}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respondChallenge(c.id, "decline")}
                        className="rounded-lg bg-rose-950 px-2.5 py-1 font-bold text-rose-300"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => respondChallenge(c.id, "withdraw")}
                        className="rounded-lg bg-slate-800 px-2.5 py-1 font-bold"
                      >
                        Withdraw
                      </button>
                    </div>
                  )}
                  {c.roomId && (
                    <Link
                      href={`/boxing/rooms/${c.roomId}`}
                      className="rounded-lg bg-amber-500 px-3 py-1 font-black text-slate-950"
                    >
                      Open Fight Room
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MATCHMAKING */}
      {subTab === "matchmaking" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 text-xs">
          <h2 className="text-sm font-black text-white">Division-Strict Professional Matchmaking</h2>
          <p className="mt-1 text-slate-400">
            Matches fighters strictly within their own weight division and compatible Glicko-2 bands.
          </p>
          <button
            type="button"
            disabled={busy || !selectedFighterId}
            onClick={queueMatchmaking}
            className="mt-4 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-slate-950"
          >
            Enter Ranked Matchmaking Queue
          </button>
        </div>
      )}

      {/* LEADERBOARDS */}
      {subTab === "rankings" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-black text-amber-300">
              <Trophy className="h-4 w-4" /> Official Boxer Leaderboards
            </h2>
            <select
              value={lbCategory}
              onChange={(e) => setLbCategory(e.target.value as LeaderboardCategory)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
            >
              <option value="pound_for_pound">General Pound-for-Pound</option>
              <option value="division">Weight-Class Ranking</option>
              <option value="most_wins">Most Professional Wins</option>
              <option value="most_kos">Most Knockouts</option>
              <option value="ko_percentage">Knockout Percentage</option>
              <option value="best_streak">Best Win Streak</option>
              <option value="most_championships">Most Championships</option>
              <option value="most_title_defences">Most Title Defences</option>
            </select>
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            {leaderboards.map((row) => (
              <Link
                key={row.fighterId}
                href={`/boxing/fighters/${row.fighterId}`}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 hover:border-amber-500/40"
              >
                <div className="flex items-center gap-3">
                  <span className="w-8 font-mono font-black text-amber-400">#{row.rankPosition}</span>
                  <div>
                    <div className="font-bold text-white">{row.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {row.division} · Record {row.proRecord} ({row.proKos} KO · {row.knockoutPercentage}%)
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-black text-emerald-400">{Math.round(row.rating)}</div>
                  <div className="text-[10px] text-slate-400">
                    {row.qualified ? "Qualified" : "Provisional (<3 Bouts)"}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
