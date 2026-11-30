"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Copy,
  Check,
  Share2,
  Trophy,
  Sparkles,
  Ticket,
  Crown,
  Gift,
  UserPlus,
  ExternalLink,
} from "lucide-react";
import type { Profile } from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";

interface ReferralsHubClientProps {
  currentUser: Profile | null;
  topRecruiters: Pick<
    Profile,
    | "id"
    | "username"
    | "display_name"
    | "avatar_url"
    | "role"
    | "is_verified"
    | "referrals_count"
    | "loyalty_points"
  >[];
  myInvites: Pick<
    Profile,
    "id" | "username" | "display_name" | "avatar_url" | "created_at"
  >[];
}

export function ReferralsHubClient({
  currentUser,
  topRecruiters,
  myInvites,
}: ReferralsHubClientProps) {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const inviteUrl = currentUser
    ? `${origin}/auth?ref=${encodeURIComponent(currentUser.username)}`
    : `${origin}/auth`;

  const myCount = currentUser?.referrals_count ?? myInvites.length;

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join me inside The Remnant Clan (TRC) — Official Digital HQ of Mumcy Imisi (@mumcyimisiioluwa)! Register free in 10 seconds to get +25 Welcome Bonus Points, enter Recharge Card Giveaways, Vote in Box Battles & Buy Cheap TikTok Coins:\n\n${inviteUrl}`
  )}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback ignored
    }
  }

  async function handleNativeShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Join The Remnant Clan (TRC)",
          text: "Register free via my TRC Clan invite link and get +25 Welcome Bonus Points!",
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled
      }
    }
    handleCopy();
  }

  const milestones = [
    { target: 3, title: "Clan Scout", reward: "150 Pts + 3 Raffle Tickets" },
    { target: 10, title: "Clan Captain", reward: "500 Pts + 10 Raffle Tickets" },
    { target: 25, title: "Royal Ambassador", reward: "1,250 Pts + 25 Tickets + Shoutout" },
  ];

  return (
    <div className="space-y-7">
      {/* Hero & Personal Invite Link Card */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-amber-200">
              <UserPlus className="h-3.5 w-3.5" /> Viral Clan Growth Engine
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight">
              Invite Friends to TRC &amp; Earn{" "}
              <span className="trc-gold-text">+50 Points + 1 Raffle Ticket</span>{" "}
              Per Member
            </h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Every person who registers through your personal{" "}
              <code className="rounded bg-black/50 px-1.5 py-0.5 text-amber-300">
                ?ref=username
              </code>{" "}
              link receives <strong className="text-emerald-300">+25 Welcome Points</strong>{" "}
              instantly, while you earn <strong className="text-amber-300">+50 Loyalty Points</strong>{" "}
              and <strong className="text-emerald-300">+1 Giveaway Raffle Ticket</strong>{" "}
              automatically!
            </p>

            {currentUser ? (
              <div className="pt-2 space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="flex-1 rounded-xl border border-amber-400/35 bg-black/60 px-4 py-3 font-mono text-xs text-amber-200 truncate select-all">
                    {inviteUrl}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-3 text-xs cursor-pointer shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Copied Link!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        <span>Copy Invite Link</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 transition"
                  >
                    <span>Share to WhatsApp Status / Groups</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-200 hover:border-amber-400/40 cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-amber-300" />
                    <span>Share Anywhere</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-2">
                <Link
                  href="/auth"
                  className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs sm:text-sm"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Register Free to Unlock Your Personal Invite Link</span>
                </Link>
              </div>
            )}
          </div>

          {/* Personal Recruiter Stats Card */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-amber-400/35 bg-black/50 p-4">
              <Users className="h-5 w-5 text-amber-300" />
              <div className="mt-2 text-3xl font-black text-white tabular-nums">
                {myCount}
              </div>
              <div className="text-[11px] font-semibold text-zinc-400">
                Members You Recruited
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-400/35 bg-black/50 p-4">
              <Ticket className="h-5 w-5 text-emerald-300" />
              <div className="mt-2 text-3xl font-black text-emerald-300 tabular-nums">
                +{myCount}
              </div>
              <div className="text-[11px] font-semibold text-zinc-400">
                Bonus Raffle Tickets Earned
              </div>
            </div>
            <div className="col-span-2 rounded-2xl border border-white/10 bg-black/45 p-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-amber-300" /> Referral Points Earned
                </div>
                <div className="text-[11px] text-zinc-400">
                  50 points automatically credited per verified signup
                </div>
              </div>
              <div className="text-xl font-black text-amber-300 tabular-nums">
                +{(myCount * 50).toLocaleString()} pts
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Milestone Progress */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {milestones.map((m) => {
          const achieved = myCount >= m.target;
          const pct = Math.min(100, Math.round((myCount / m.target) * 100));
          return (
            <div
              key={m.title}
              className={`rounded-2xl p-4 border ${
                achieved
                  ? "border-emerald-400/50 bg-emerald-500/10"
                  : "trc-card"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <Gift className="h-4 w-4 text-amber-300" /> {m.title}
                </span>
                <span className="text-[11px] font-extrabold text-amber-300 tabular-nums">
                  {Math.min(myCount, m.target)}/{m.target}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-zinc-300">{m.reward}</div>
              <div className="mt-3 h-2 w-full rounded-full bg-black/60 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top Recruiters Leaderboard */}
        <section className="lg:col-span-7 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5" /> Live Clan Leaderboard
              </div>
              <h2 className="text-lg font-black text-white">
                Top Clan Recruiters
              </h2>
            </div>
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[10px] font-bold text-amber-200">
              Weekly Crown
            </span>
          </div>

          <div className="space-y-2.5">
            {topRecruiters.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Be the first recruiter on the board — copy your link above!
              </p>
            ) : (
              topRecruiters.map((r, idx) => {
                const rank = idx + 1;
                const count = r.referrals_count ?? 0;
                return (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between rounded-2xl border px-4 py-3 ${
                      rank === 1
                        ? "border-amber-400/50 bg-amber-400/10"
                        : "border-white/10 bg-black/40"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                          rank === 1
                            ? "bg-amber-400 text-black"
                            : rank === 2
                            ? "bg-zinc-200 text-black"
                            : rank === 3
                            ? "bg-amber-700 text-white"
                            : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        {rank === 1 ? <Crown className="h-4 w-4" /> : `#${rank}`}
                      </div>
                      <div className="h-10 w-10 shrink-0 rounded-full overflow-hidden border border-amber-400/40 bg-zinc-900 flex items-center justify-center text-xs font-bold text-amber-300">
                        {r.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.avatar_url}
                            alt={r.display_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          r.display_name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                            {r.display_name}
                          </span>
                          <span
                            className={`hidden sm:inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                              ROLE_META[r.role].badgeClass
                            }`}
                          >
                            {ROLE_META[r.role].shortBadge}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          @{r.username}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-3">
                      <div className="text-sm sm:text-base font-black text-amber-300 tabular-nums">
                        {count} {count === 1 ? "Recruit" : "Recruits"}
                      </div>
                      <div className="text-[10px] text-emerald-300 font-semibold">
                        +{(count * 50).toLocaleString()} pts earned
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* My Direct Recruits */}
        <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <div className="text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300">
              Your Invite Network
            </div>
            <h2 className="text-lg font-black text-white">
              Members Joined Via Your Link
            </h2>
          </div>

          {!currentUser ? (
            <p className="text-xs text-zinc-400">
              Sign in to view everyone who registered using your personal referral link.
            </p>
          ) : myInvites.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-black/40 p-4 text-xs text-zinc-400 space-y-2">
              <p>No direct sign-ups recorded yet.</p>
              <p className="text-amber-200 font-semibold">
                Tip: Drop your link in your TikTok bio or WhatsApp status before Mumcy Imisi&apos;s 2PM &amp; 8PM LIVE shows!
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-full overflow-hidden border border-emerald-400/40 bg-zinc-900 flex items-center justify-center text-[11px] font-bold text-emerald-300 shrink-0">
                      {inv.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={inv.avatar_url}
                          alt={inv.display_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        inv.display_name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {inv.display_name}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        @{inv.username}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                    +50 pts · +1 Ticket
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
