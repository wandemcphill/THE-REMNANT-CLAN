"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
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
import { isDemoAccount } from "@/lib/presentation";

interface ReferralCampaignSummary {
  referral_code?: string;
  registered_count?: number | string;
  all_time_referrals?: number | string;
  earned_referral_trc?: number | string;
  pending_referral_trc?: number | string;
  referral_wallet_balance?: number | string;
  next_milestone_count?: number | string;
  progress_to_next?: number | string;
}

interface ReferralsHubClientProps {
  currentUser: Profile | null;
  campaignSummary: ReferralCampaignSummary | null;
  topRecruiters: Pick<
    Profile,
    | "id"
    | "username"
    | "display_name"
    | "avatar_url"
    | "role"
    | "is_verified"
    | "referrals_count"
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
  campaignSummary,
}: ReferralsHubClientProps) {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const referralCode = campaignSummary?.referral_code || currentUser?.username?.toUpperCase() || "";
  const inviteUrl = currentUser
    ? `${origin}/auth?ref=${encodeURIComponent(referralCode)}`
    : `${origin}/auth`;

  const myCount = Math.max(0, Number(campaignSummary?.registered_count ?? 0) || 0);
  const allTimeCount = Math.max(0, Number(campaignSummary?.all_time_referrals ?? currentUser?.referrals_count ?? myInvites.length) || 0);
  const earnedReferralTrc = Number(campaignSummary?.earned_referral_trc ?? 0) || 0;
  const pendingReferralTrc = Number(campaignSummary?.pending_referral_trc ?? 0) || 0;
  const referralBalance = Number(campaignSummary?.referral_wallet_balance ?? 0) || 0;
  const nextMilestone = Number(campaignSummary?.next_milestone_count ?? ((Math.floor(myCount / 10) + 1) * 10)) || 10;
  const progressToNext = Math.max(0, Math.min(9, Number(campaignSummary?.progress_to_next ?? (myCount % 10)) || 0));

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join me inside The Remnant Clan (TRC)! Use my referral code ${referralCode} when you register. I earn 1,000 Referral TRC for every 10 people who complete signup — 100 signups earns 10,000 TRC. You also receive +25 Welcome Clan Points. Join free here:\n\n${inviteUrl}`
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
          text: `Use my TRC referral code ${referralCode}. I earn 1,000 Referral TRC for every 10 successful signups; 100 signups earns 10,000 TRC.`,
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
    { target: 3, title: "Clan Scout", reward: "150 Pts + 3 loyalty tickets" },
    { target: 10, title: "Clan Captain", reward: "500 Pts + 10 loyalty tickets" },
    { target: 25, title: "Royal Ambassador", reward: "1,250 Pts + 25 Tickets + Shoutout" },
  ];

  return (
    <div className="space-y-6">
      {/* Hero & Personal Invite Link Card */}
      <section className="trc-sheet trc-texture-vault trc-fade-in rounded-2xl p-5 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-3">
            <div className="trc-eyebrow inline-flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5" /> Viral Clan Growth Engine
            </div>
            <h1 className="trc-editorial-title text-2xl font-bold leading-tight text-[var(--trc-ink)] sm:text-3xl">
              Invite Friends. Earn <span className="text-[var(--trc-blue)]">1,000 TRC for Every 10 Signups.</span>
            </h1>
            <p className="text-sm text-[var(--trc-ink-soft)] leading-relaxed">
              {currentUser
                ? "Share your personal code or link. Every 10 new people who register through you earns 1,000 Referral TRC. Refer 100 successful signups and earn 10,000 TRC. Your existing points and loyalty-ticket rewards continue too."
                : "Sign in to generate your personal referral code and link. Earn 1,000 Referral TRC for every 10 people who register through you — 10,000 TRC at 100 successful signups."}
            </p>

            {currentUser ? (
              <div className="pt-2 space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="flex-1 truncate rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-4 py-3 font-mono text-xs text-[var(--trc-blue)] select-all">
                    {inviteUrl}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="trc-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-3 text-xs cursor-pointer shrink-0"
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
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--trc-blue)]/20 bg-[var(--trc-blue-soft)]/40 px-3 py-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Your referral code</span>
                  <span className="font-mono text-sm font-black tracking-widest text-[var(--trc-blue)]">{referralCode}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={whatsappShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--trc-mint)]/40 bg-[var(--trc-mint-soft)] px-4 py-2 text-xs font-extrabold text-[var(--trc-mint)] hover:opacity-85 transition"
                  >
                    <span>Share to WhatsApp Status / Groups</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="trc-btn-quiet cursor-pointer text-xs"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
                    <span>Share Anywhere</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-2">
                <Link
                  href="/auth"
                  className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs sm:text-sm"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Register Free to Unlock Your Personal Invite Link</span>
                </Link>
              </div>
            )}
          </div>

          {/* Personal Recruiter Stats Strip */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4">
              <Users className="h-4 w-4 text-[var(--trc-blue)]" />
              <div className="mt-2 text-3xl font-black text-[var(--trc-ink)] tabular-nums">
                {myCount}
              </div>
              <div className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
                Members You Recruited
              </div>
            </div>
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4">
              <Ticket className="h-4 w-4 text-[var(--trc-mint)]" />
              <div className="mt-2 text-3xl font-black text-[var(--trc-mint)] tabular-nums">
                +{allTimeCount}
              </div>
              <div className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
                Lifetime loyalty tickets earned
              </div>
            </div>
            <div className="col-span-2 flex items-center justify-between rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4">
              <div>
                <div className="text-xs font-extrabold text-[var(--trc-ink)] flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[var(--trc-blue)]" /> Referral Points Earned
                </div>
                <div className="text-[11px] text-[var(--trc-ink-muted)]">
                  50 points automatically credited per verified signup
                </div>
              </div>
              <div className="text-xl font-black text-[var(--trc-blue)] tabular-nums whitespace-nowrap shrink-0">
                +{(allTimeCount * 50).toLocaleString()} pts
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="trc-sheet trc-fade-in rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Referral TRC campaign</p>
            <h2 className="font-display text-xl font-black text-[var(--trc-ink)]">Every 10 signups unlock 1,000 TRC</h2>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">100 successful registrations = 10,000 Referral TRC.</p>
          </div>
          <span className="rounded-full border border-[var(--trc-mint)]/35 bg-[var(--trc-mint-soft)] px-3 py-1.5 text-xs font-black text-[var(--trc-mint)]">
            {myCount} registered
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Referral TRC earned</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-[var(--trc-blue)]">{earnedReferralTrc.toLocaleString()}</p>
          </div>
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Available to spend</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-[var(--trc-mint)]">{referralBalance.toLocaleString()}</p>
          </div>
          <div className="col-span-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-3 sm:col-span-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">Awaiting treasury funding</p>
            <p className="mt-1 text-2xl font-black tabular-nums text-[var(--trc-ink)]">{pendingReferralTrc.toLocaleString()}</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[var(--trc-ink)]">Next reward: {nextMilestone.toLocaleString()} signups</span>
            <span className="font-black tabular-nums text-[var(--trc-blue)]">{progressToNext}/10</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--trc-surface-2)]">
            <div className="h-full rounded-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)] transition-all" style={{ width: `${progressToNext * 10}%` }} />
          </div>
          <p className="text-xs text-[var(--trc-ink-muted)]">{10 - progressToNext} more {10 - progressToNext === 1 ? "signup" : "signups"} to unlock another 1,000 Referral TRC.</p>
        </div>
        <p className="rounded-xl bg-[var(--trc-surface-2)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--trc-ink-muted)]">
          Referral TRC is a restricted in-app reward: it cannot be withdrawn, sold or used in Ajo or standard raffles. It can be used on eligible game play, room hosting and game-shop purchases. Coin-entry platform-sponsored raffles are the raffle exception.
        </p>
      </section>

      {/* Milestone Progress */}
      <section className="trc-sheet trc-fade-in rounded-2xl p-5 sm:p-6">
        <p className="trc-eyebrow mb-3">Milestones</p>
        <div className="trc-hairline-list">
          {milestones.map((m) => {
            const achieved = allTimeCount >= m.target;
            const pct = Math.min(100, Math.round((allTimeCount / m.target) * 100));
            return (
              <div
                key={m.title}
                className={`py-3.5 space-y-2 ${
                  achieved ? "rounded-xl bg-[var(--trc-mint-soft)]/50 px-3" : "px-1"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-black text-[var(--trc-ink)] flex items-center gap-1.5">
                    <Gift className="h-4 w-4 text-[var(--trc-blue)] shrink-0" /> {m.title}
                  </span>
                  <span className="text-xs font-extrabold text-[var(--trc-blue)] tabular-nums shrink-0">
                    {Math.min(allTimeCount, m.target)}/{m.target}
                  </span>
                </div>
                <div className="text-xs text-[var(--trc-ink-muted)]">{m.reward}</div>
                <div className="h-2 w-full rounded-full bg-[var(--trc-surface-2)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)] transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Top Recruiters Leaderboard */}
        <section className="lg:col-span-7 trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5" /> Live Clan Leaderboard
              </div>
              <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
                Top Clan Recruiters
              </h2>
            </div>
            <span className="rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] px-3 py-1 text-[10px] font-bold text-[var(--trc-blue)]">
              Weekly Crown
            </span>
          </div>

          <div className="trc-hairline-list">
            {topRecruiters.filter((r) => !isDemoAccount(r.username)).length === 0 ? (
              <EmptyState
                variant="inline"
                title="No recruiters on the board yet"
                description="Be the first recruiter on the board — copy your link above!"
              />
            ) : (
              topRecruiters.filter((r) => !isDemoAccount(r.username)).map((r, idx) => {
                const rank = idx + 1;
                const count = r.referrals_count ?? 0;
                return (
                  <div
                    key={r.id}
                    className={`trc-hairline-item flex items-center justify-between px-2 ${
                      rank === 1 ? "rounded-xl bg-[var(--trc-blue-soft)]/50" : ""
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                          rank === 1
                            ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                            : rank === 2
                            ? "bg-[var(--trc-surface-2)] text-[var(--trc-ink)]"
                            : rank === 3
                            ? "bg-[var(--trc-flame)] text-white"
                            : "bg-[var(--trc-surface-2)] text-[var(--trc-ink-muted)]"
                        }`}
                      >
                        {rank === 1 ? <Crown className="h-4 w-4" /> : `#${rank}`}
                      </div>
                      <div className="h-10 w-10 shrink-0 rounded-full overflow-hidden border border-[var(--trc-border-strong)] bg-[var(--trc-surface-2)] flex items-center justify-center text-xs font-bold text-[var(--trc-blue)]">
                        {r.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={r.avatar_url}
                            alt={r.display_name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          r.display_name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-extrabold text-[var(--trc-ink)] truncate">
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
                        <div className="text-[11px] text-[var(--trc-ink-muted)]">
                          @{r.username}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 pl-3">
                      <div className="text-sm sm:text-base font-black text-[var(--trc-blue)] tabular-nums">
                        {count} {count === 1 ? "Recruit" : "Recruits"}
                      </div>
                      <div className="text-[10px] text-[var(--trc-mint)] font-semibold">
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
        <section className="lg:col-span-5 trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <div className="trc-eyebrow">
              Your Invite Network
            </div>
            <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
              Members Joined Via Your Link
            </h2>
          </div>

          {!currentUser ? (
            <EmptyState
              variant="inline"
              title="Sign in to see your sign-ups"
              description="Sign in to view everyone who registered using your personal referral link."
            />
          ) : myInvites.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No direct sign-ups recorded yet."
              description="Tip: Drop your link in your TikTok bio or WhatsApp status before Mumcy Imisi's 2PM & 8PM LIVE shows!"
            />
          ) : (
            <div className="trc-hairline-list">
              {myInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="trc-hairline-item flex items-center justify-between text-xs px-1"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-full overflow-hidden border border-[var(--trc-mint)]/40 bg-[var(--trc-surface-2)] flex items-center justify-center text-[11px] font-bold text-[var(--trc-mint)] shrink-0">
                      {inv.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={inv.avatar_url}
                          alt={inv.display_name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        inv.display_name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--trc-ink)] truncate">
                        {inv.display_name}
                      </div>
                      <div className="text-[11px] text-[var(--trc-ink-muted)]">
                        @{inv.username}
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[var(--trc-mint-soft)] border border-[var(--trc-mint)]/35 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-mint)] shrink-0">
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
