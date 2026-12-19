"use client";

import { useState } from "react";
import Link from "next/link";
import { Film, Gift, Heart, Swords, Trophy, UserPlus } from "lucide-react";
import { ATTRIBUTE_GROUPS, FIGHTING_STYLE_INFO, TECHNIQUE_CATALOG } from "@/lib/boxing/rules";
import type { ExtendedPublicBoxerProfile } from "@/lib/boxing/ecosystem-types";
import type { FighterRecord } from "@/lib/boxing/types";
import { ShareButton } from "@/components/interactions/ShareButton";
import { MatchHighlightStudioModal } from "./MatchHighlightStudioModal";

interface PublicBoxerProfileClientProps {
  initialProfile: ExtendedPublicBoxerProfile;
  myFighters: FighterRecord[];
  isAuthenticated: boolean;
}

function makeKey(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function PublicBoxerProfileClient({
  initialProfile,
  myFighters,
  isAuthenticated,
}: PublicBoxerProfileClientProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [following, setFollowing] = useState(false);
  const [liked, setLiked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Gift Modal
  const [showGiftModal, setShowGiftModal] = useState(false);
  const [giftAmount, setGiftAmount] = useState(5);

  // Direct Challenge Modal
  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [challengerFighterId, setChallengerFighterId] = useState(myFighters[0]?.id ?? "");
  const [challengeRounds, setChallengeRounds] = useState(3);
  const [challengeMessage, setChallengeMessage] = useState("");

  // Highlight Export Modal
  const [highlightMatchIdx, setHighlightMatchIdx] = useState<number | null>(null);

  async function refreshProfile() {
    const res = await fetch(`/api/boxing/fighters/${profile.id}/public`, { cache: "no-store" });
    const json = await res.json();
    if (res.ok && json.profile) setProfile(json.profile);
  }

  async function handleFollow() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${profile.id}/follow`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) setNote(json.error ?? "Could not follow boxer.");
      else {
        setFollowing(Boolean(json.following));
        await refreshProfile();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLike() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${profile.id}/like`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) setNote(json.error ?? "Could not update like.");
      else {
        setLiked(Boolean(json.liked));
        await refreshProfile();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendGift(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/boxing/fighters/${profile.id}/gift`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountTrc: giftAmount,
          idempotencyKey: makeKey("bx_gift"),
        }),
      });
      const json = await res.json();
      if (!res.ok) setNote(json.error ?? "Gift could not be sent.");
      else {
        setShowGiftModal(false);
        setNote(
          `Gift of ${json.grossAmount} TRC sent! Owner beneficiary credited ${json.beneficiaryAmount} TRC via verified TRC split.`,
        );
        await refreshProfile();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleChallengeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!challengerFighterId) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/boxing/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengerFighterId,
          targetFighterId: profile.id,
          roundsScheduled: challengeRounds,
          isRanked: true,
          message: challengeMessage,
        }),
      });
      const json = await res.json();
      if (!res.ok) setNote(json.error ?? "Challenge failed.");
      else {
        setShowChallengeModal(false);
        setChallengeMessage("");
        setNote(`Direct professional challenge issued to ${profile.name}!`);
      }
    } finally {
      setBusy(false);
    }
  }

  const m = profile.metrics;
  const activeHighlightMatch =
    highlightMatchIdx !== null ? profile.recentMatches[highlightMatchIdx] ?? null : null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/games/boxing" className="font-bold text-amber-400 hover:underline">
            ← Boxing Hub
          </Link>
          <Link href="/boxing/requests" className="text-slate-300 hover:text-white">
            Fight Requests
          </Link>
          <Link href="/boxing/rooms" className="text-slate-300 hover:text-white">
            Rooms
          </Link>
        </div>
        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-0.5 font-bold text-amber-300">
          {profile.division} · Overall #{m.overallRank || 1} · Division #{m.divisionRank || 1}
        </span>
      </div>

      {note && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200">
          {note}
        </div>
      )}

      {/* Sporting Celebrity Identity Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
              Official TRC Sporting Celebrity Card
            </p>
            <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">{profile.name}</h1>
            {profile.nickname && (
              <p className="text-sm font-semibold text-amber-300">“{profile.nickname}”</p>
            )}
            <p className="mt-1 text-xs text-slate-400">
              {profile.gender.toUpperCase()} · {profile.division} ({profile.heightCm} cm) ·{" "}
              {FIGHTING_STYLE_INFO[profile.fightingStyle].label} · {profile.stance.toUpperCase()} ·
              Ov. Attribute {profile.overallAttributeRating}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-amber-500/40 bg-slate-900 px-4 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-400">Glicko-2 Rating</div>
              <div className="font-mono text-2xl font-black text-white">{Math.round(m.rating)}</div>
              <div className="text-[10px] text-slate-400">Div Rank #{m.divisionRank || 1}</div>
            </div>
          </div>
        </div>

        {/* Social Actions & Challenge Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4 text-xs">
          <button
            type="button"
            disabled={!isAuthenticated || busy}
            onClick={handleFollow}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 font-bold ${
              following
                ? "bg-amber-500 text-slate-950"
                : "border border-slate-700 bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            {following ? "Following Boxer" : "Follow"} ({m.followersCount})
          </button>

          <button
            type="button"
            disabled={!isAuthenticated || busy}
            onClick={handleLike}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-2 font-bold ${
              liked
                ? "bg-rose-600 text-white"
                : "border border-slate-700 bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            {liked ? "Liked" : "Like"} ({m.likesCount})
          </button>

          <button
            type="button"
            disabled={!isAuthenticated}
            onClick={() => setShowGiftModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 font-bold text-amber-300 hover:bg-amber-500/25"
          >
            <Gift className="h-3.5 w-3.5" /> Send Gift ({m.giftsReceivedCount})
          </button>

          <button
            type="button"
            disabled={!isAuthenticated || myFighters.length === 0}
            onClick={() => setShowChallengeModal(true)}
            className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-2 font-black text-white hover:bg-red-500 disabled:opacity-40"
          >
            <Swords className="h-3.5 w-3.5" /> Challenge Boxer
          </button>

          <ShareButton
            url={`/boxing/fighters/${profile.id}`}
            title={`${profile.name} (${m.proWins}-${m.proLosses}-${m.proDraws}) — TRC Boxing Championship`}
            signedIn={isAuthenticated}
          />
        </div>

        {/* Pro vs Practice Isolated Stat Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-6 text-center text-xs">
          {[
            ["Pro Record", `${m.proWins}-${m.proLosses}-${m.proDraws}`],
            ["Pro KO / TKO", `${m.proKos + m.proTkos} (${m.knockoutPercentage}%)`],
            ["Win Streak", `${m.currentWinStreak} (Best ${m.bestWinStreak})`],
            ["Titles / Def", `${m.championshipsWon} / ${m.championshipDefences}`],
            ["Gifts TRC", `${m.giftsReceivedTrc.toFixed(1)}`],
            ["Practice Rec", `${m.practiceWins}-${m.practiceLosses}-${m.practiceDraws}`],
          ].map(([label, val]) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
              <div className="text-[10px] text-slate-400">{label}</div>
              <div className="mt-0.5 font-black text-white">{val}</div>
            </div>
          ))}
        </div>

        {/* Achievements + 5 Attribute Groups */}
        <div className="mt-4 grid grid-cols-5 gap-2 text-center text-xs">
          {(Object.keys(profile.attributeGroups) as (keyof typeof profile.attributeGroups)[]).map((gk) => (
            <div key={gk} className="rounded-xl bg-slate-900 p-2">
              <div className="text-[10px] text-slate-400">{ATTRIBUTE_GROUPS[gk].label}</div>
              <div className="font-black text-amber-300">{profile.attributeGroups[gk]}</div>
            </div>
          ))}
        </div>

        {profile.achievements.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {profile.achievements.map((a) => (
              <span
                key={a}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300"
              >
                <Trophy className="h-3 w-3" /> {a}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Fights & Techniques */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <h2 className="text-sm font-black text-white">Upcoming Scheduled Bouts</h2>
          {profile.upcomingRooms.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No upcoming scheduled rooms.</p>
          ) : (
            <div className="mt-2 flex flex-col gap-2">
              {profile.upcomingRooms.map((r) => (
                <Link
                  key={r.roomId}
                  href={`/boxing/rooms/${r.roomId}`}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-xs hover:border-amber-500/50"
                >
                  <span className="font-bold text-white">vs {r.opponentName}</span>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    {r.roomMode} · {r.status}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <h2 className="text-sm font-black text-white">Equipped Techniques & Ring Kit</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {profile.equippedTechniques.map((tid) => (
              <span
                key={tid}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-300"
              >
                {TECHNIQUE_CATALOG[tid]?.name ?? tid}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Kit: {profile.appearance.hairId} hair ·{" "}
            {profile.appearance.entranceOutfit === "royal_robe" ? "Championship Robe" : "Classic Kit"}
          </p>
        </div>
      </div>

      {/* Verified Fight History w/ WhatsApp Status Video Highlight Export */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
        <h2 className="text-sm font-black text-white">Official Bout Ledger & Highlight Reels</h2>
        {profile.recentMatches.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">No completed matches recorded yet.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {profile.recentMatches.map((match, idx) => (
              <div
                key={match.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
              >
                <div>
                  <span
                    className={`font-black ${
                      match.outcome === "win"
                        ? "text-emerald-400"
                        : match.outcome === "loss"
                          ? "text-rose-400"
                          : "text-amber-300"
                    }`}
                  >
                    {match.outcome.toUpperCase()} ({match.method}) vs {match.opponentName}
                  </span>
                  <div className="text-[11px] text-slate-400">
                    R{match.endedRound}/{match.roundsScheduled} · Landed {match.landedTotal}/
                    {match.thrownTotal} · Judges: {match.judgeScores.join(" | ")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setHighlightMatchIdx(idx)}
                  className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-slate-700"
                >
                  <Film className="h-3.5 w-3.5" /> Export Video Highlight
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Gift Modal */}
      {showGiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSendGift}
            className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-slate-950 p-5 text-white"
          >
            <h3 className="text-base font-black">Send TRC Gift to {profile.name}</h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Recipient boxer identity is public; proceeds credit the legitimate member owner via
              verified TRC split rules.
            </p>
            <label className="mt-3 block text-xs text-slate-300">Amount (TRC Coin)</label>
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={giftAmount}
              onChange={(e) => setGiftAmount(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowGiftModal(false)}
                className="flex-1 rounded-xl bg-slate-800 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950"
              >
                Send {giftAmount} TRC
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Direct Challenge Modal */}
      {showChallengeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleChallengeSubmit}
            className="w-full max-w-sm rounded-2xl border border-red-500/40 bg-slate-950 p-5 text-white"
          >
            <h3 className="text-base font-black">Direct Challenge: {profile.name}</h3>
            <label className="mt-3 block text-xs text-slate-300">Your Boxer</label>
            <select
              value={challengerFighterId}
              onChange={(e) => setChallengerFighterId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              {myFighters.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.division})
                </option>
              ))}
            </select>
            <label className="mt-2 block text-xs text-slate-300">Rounds</label>
            <select
              value={challengeRounds}
              onChange={(e) => setChallengeRounds(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value={3}>3 Rounds</option>
              <option value={5}>5 Rounds</option>
              <option value={8}>8 Rounds</option>
              <option value={12}>12 Championship Rounds</option>
            </select>
            <label className="mt-2 block text-xs text-slate-300">Callout Note</label>
            <input
              maxLength={160}
              value={challengeMessage}
              onChange={(e) => setChallengeMessage(e.target.value)}
              placeholder="Meet me in the center of the ring..."
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShowChallengeModal(false)}
                className="flex-1 rounded-xl bg-slate-800 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-red-600 py-2 text-xs font-black text-white"
              >
                Issue Challenge
              </button>
            </div>
          </form>
        </div>
      )}

      {activeHighlightMatch && (
        <MatchHighlightStudioModal
          isOpen
          onClose={() => setHighlightMatchIdx(null)}
          fighterId={profile.id}
          fighterName={profile.name}
          opponentName={activeHighlightMatch.opponentName}
          outcome={activeHighlightMatch.outcome}
          method={activeHighlightMatch.method}
          endedRound={activeHighlightMatch.endedRound}
          roundsScheduled={activeHighlightMatch.roundsScheduled}
          judgeScores={activeHighlightMatch.judgeScores}
          events={[]}
          matchId={activeHighlightMatch.id}
        />
      )}
    </div>
  );
}
