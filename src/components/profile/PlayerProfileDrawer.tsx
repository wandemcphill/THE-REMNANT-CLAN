"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Flag,
  Gift,
  GraduationCap,
  Heart,
  Loader2,
  MessageSquare,
  ShieldAlert,
  Star,
  Trophy,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { LoadingSkeleton } from "@/components/ui/StatePrimitives";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { DmUnlockModal } from "@/components/messages/DmUnlockModal";
import { getGifterTierBadge, type ProjectedPlayerCard } from "@/lib/public-profile";
import { ROLE_META } from "@/lib/clan-config";

interface GameRankingRow {
  game_type: string;
  rating: number;
  matches_completed: number;
  wins: number;
  best_streak: number;
}

interface ActivityRow {
  id: string;
  activity_type: string;
  game_type: string | null;
  title: string;
  summary: string | null;
  created_at: string;
}

interface CardResponse {
  profile: ProjectedPlayerCard;
  rankings: GameRankingRow[];
  milestones: Array<{
    milestone_code: string;
    trc_follower_milestones?: { title: string; badge_icon: string } | null;
  }>;
  recentActivity: ActivityRow[];
  relationship: {
    isSelf: boolean;
    signedIn: boolean;
    followTarget: { targetType: string; targetId: string } | null;
    isFollowing: boolean;
    isMandatoryFollow: boolean;
    isFavourite: boolean;
    dmEligible: boolean;
    dmProtectedBlocked: boolean;
  };
}

const GAME_LABELS: Record<string, string> = {
  chase: "Chase",
  quiz_arena: "Quiz Arena",
  quiz_game_show: "Game Show",
  penalty_clash: "Penalty Clash",
  dice_race: "Dice Race",
  drop_zone: "Drop Zone",
  roll_and_drop: "Roll & Drop",
  box_battle: "Box Games",
};

export interface PlayerProfileDrawerProps {
  userId: string | null;
  onClose: () => void;
  onOpenMessage?: (targetUser: ProjectedPlayerCard) => void;
  onOpenGift?: (targetUser: ProjectedPlayerCard) => void;
}

/**
 * In-game and cross-platform player profile overlay built on DetailDrawer.
 * Keeps live gameplay visible behind it and never pauses server-side clocks.
 */
export function PlayerProfileDrawer({
  userId,
  onClose,
  onOpenMessage,
  onOpenGift,
}: PlayerProfileDrawerProps) {
  const [data, setData] = useState<CardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [inlineGiftOpen, setInlineGiftOpen] = useState(false);
  const [inlineDmOpen, setInlineDmOpen] = useState(false);

  useEffect(() => {
    if (!userId) {
      setData(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActionNotice(null);
    setReportOpen(false);
    (async () => {
      try {
        const res = await fetch(`/api/profile/${encodeURIComponent(userId)}/card`);
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !json?.profile) {
          setError(json?.error || "Could not load player profile");
          setLoading(false);
          return;
        }
        setData(json as CardResponse);
      } catch {
        if (!cancelled) setError("Network error while loading player profile");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function toggleFollow() {
    if (!data?.relationship.followTarget || !data.relationship.signedIn) return;
    const { targetType, targetId } = data.relationship.followTarget;
    if (data.relationship.isMandatoryFollow) return;
    setActionBusy("follow");
    setActionNotice(null);
    try {
      const method = data.relationship.isFollowing ? "DELETE" : "POST";
      const res = await fetch("/api/follows", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionNotice(json.error || "Could not update follow");
        return;
      }
      const nextFollow = !data.relationship.isFollowing;
      setData({
        ...data,
        profile: {
          ...data.profile,
          follower_count: Math.max(
            0,
            data.profile.follower_count + (nextFollow ? 1 : -1),
          ),
        },
        relationship: { ...data.relationship, isFollowing: nextFollow },
      });
    } catch {
      setActionNotice("Network error updating follow status.");
    } finally {
      setActionBusy(null);
    }
  }

  async function toggleFavourite() {
    if (!data || !data.relationship.signedIn || data.relationship.isSelf) return;
    setActionBusy("favourite");
    setActionNotice(null);
    try {
      const method = data.relationship.isFavourite ? "DELETE" : "POST";
      const res = await fetch("/api/favourites", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favouriteUserId: data.profile.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionNotice(json.error || "Could not update favourites");
        return;
      }
      setData({
        ...data,
        relationship: {
          ...data.relationship,
          isFavourite: !data.relationship.isFavourite,
        },
      });
    } catch {
      setActionNotice("Network error updating favourites.");
    } finally {
      setActionBusy(null);
    }
  }

  async function submitPhotoReport(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setActionBusy("report");
    try {
      const res = await fetch("/api/profile/report-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: data.profile.id,
          avatarUrl: data.profile.avatar_url,
          reason: reportReason,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionNotice(json.error || "Report failed");
      } else {
        setActionNotice("Photo report submitted to moderators.");
        setReportOpen(false);
        setReportReason("");
      }
    } catch {
      setActionNotice("Network error submitting photo report.");
    } finally {
      setActionBusy(null);
    }
  }

  const profile = data?.profile;
  const gifterBadge = getGifterTierBadge(profile?.gifter_tier);

  return (
    <DetailDrawer
      open={Boolean(userId)}
      onClose={onClose}
      eyebrow="Player Profile"
      title={profile ? profile.display_name : "Loading player..."}
      subtitle={profile ? `@${profile.username}` : undefined}
      footer={
        profile ? (
          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/profile/${encodeURIComponent(profile.username)}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--trc-blue)] hover:underline"
            >
              <span>Open Full Profile</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="trc-btn-quiet px-3.5 py-1.5 text-xs cursor-pointer"
            >
              Back to Game
            </button>
          </div>
        ) : null
      }
    >
      {loading ? (
        <div className="py-4">
          <LoadingSkeleton rows={5} />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      ) : profile && data ? (
        <div className="space-y-4">
          {/* Header identity */}
          <div className="flex items-start gap-3.5">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-[var(--trc-blue)]/60 bg-[var(--trc-surface-elevated)] flex items-center justify-center text-lg font-black text-[var(--trc-blue)]">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name}
                  className="h-full w-full object-cover"
                />
              ) : (
                profile.display_name.slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display text-base font-bold truncate">
                  {profile.display_name}
                </span>
                {profile.is_verified ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--trc-blue)] shrink-0" />
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    ROLE_META[profile.role]?.badgeClass ?? ""
                  }`}
                >
                  {ROLE_META[profile.role]?.label ?? profile.role}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-blue)]">
                  <Trophy className="h-3 w-3" /> Level {profile.player_level} / 70
                </span>
                {gifterBadge.tier > 0 ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${gifterBadge.badgeClass}`}
                  >
                    <Gift className="h-3 w-3" /> {gifterBadge.label} (Tier{" "}
                    {gifterBadge.tier})
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Follower & Following counters */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-center">
              <div className="text-base font-bold tabular-nums">
                {profile.follower_count.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--trc-ink-muted)]">Followers</div>
            </div>
            <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-center">
              <div className="text-base font-bold tabular-nums">
                {profile.following_count.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--trc-ink-muted)]">Following</div>
            </div>
          </div>

          {actionNotice ? (
            <div className="rounded-xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-3 py-2 text-xs text-[var(--trc-blue)]">
              {actionNotice}
            </div>
          ) : null}

          {/* Social action controls */}
          {!data.relationship.isSelf ? (
            <div className="flex flex-wrap gap-2">
              {data.relationship.followTarget ? (
                <button
                  type="button"
                  onClick={toggleFollow}
                  disabled={
                    !data.relationship.signedIn ||
                    data.relationship.isMandatoryFollow ||
                    actionBusy === "follow"
                  }
                  className="trc-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer disabled:opacity-60"
                >
                  {data.relationship.isFollowing ? (
                    <UserCheck className="h-3.5 w-3.5" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {data.relationship.isMandatoryFollow
                      ? "Subscribed"
                      : data.relationship.isFollowing
                        ? "Following"
                        : "Follow"}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={toggleFavourite}
                disabled={!data.relationship.signedIn || actionBusy === "favourite"}
                className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer disabled:opacity-60"
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    data.relationship.isFavourite ? "fill-amber-400 text-amber-400" : ""
                  }`}
                />
                <span>
                  {data.relationship.isFavourite ? "Favourited" : "Favourite"}
                </span>
              </button>

              {data.relationship.dmEligible ? (
                onOpenMessage ? (
                  <button
                    type="button"
                    onClick={() => onOpenMessage(profile)}
                    className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Message</span>
                  </button>
                ) : profile.role === "member" ? (
                  <button
                    type="button"
                    onClick={() => setInlineDmOpen(true)}
                    className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Message</span>
                  </button>
                ) : (
                  <Link
                    href={`/messages?partner=${encodeURIComponent(profile.id)}`}
                    className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Message</span>
                  </Link>
                )
              ) : data.relationship.dmProtectedBlocked ? (
                <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--trc-border)] px-2.5 py-1.5 text-[11px] opacity-70">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  <span>Protected Role DM Restricted</span>
                </span>
              ) : null}

              {data.relationship.signedIn ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenGift ? onOpenGift(profile) : setInlineGiftOpen(true)
                  }
                  className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer"
                >
                  <Heart className="h-3.5 w-3.5 text-rose-400" />
                  <span>Send Gift</span>
                </button>
              ) : null}

              {profile.avatar_url && data.relationship.signedIn ? (
                <button
                  type="button"
                  onClick={() => setReportOpen((v) => !v)}
                  className="trc-btn-quiet inline-flex items-center gap-1 px-2.5 py-2 text-[11px] opacity-75 cursor-pointer"
                  title="Report profile photo"
                >
                  <Flag className="h-3 w-3" />
                  <span>Report Photo</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {reportOpen ? (
            <form
              onSubmit={submitPhotoReport}
              className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-2"
            >
              <label className="block text-[11px] font-semibold">
                Reason for reporting photo
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={400}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe issue..."
                className="trc-field text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="trc-btn-quiet px-3 py-1 text-[11px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy === "report"}
                  className="rounded-xl bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                >
                  Submit Report
                </button>
              </div>
            </form>
          ) : null}

          {/* Bio & permitted personal fields */}
          {profile.bio ? (
            <p className="text-xs leading-relaxed opacity-90">{profile.bio}</p>
          ) : null}

          <div className="space-y-1.5 text-xs">
            {profile.age_display ? (
              <div className="flex items-center gap-2 opacity-85">
                <span className="font-semibold">Age:</span>
                <span>{profile.age_display}</span>
              </div>
            ) : null}
            {profile.education_level ? (
              <div className="flex items-center gap-2 opacity-85">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[var(--trc-blue)]" />
                <span>{profile.education_level}</span>
              </div>
            ) : null}
            {profile.profession ? (
              <div className="flex items-center gap-2 opacity-85">
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-[var(--trc-mint)]" />
                <span>{profile.profession}</span>
              </div>
            ) : null}
            {profile.interests.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {profile.interests.map((interest) => (
                  <span
                    key={interest}
                    className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-[11px]"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {/* Individual game rankings */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider opacity-70">
              Individual Game Ranks
            </h3>
            {data.rankings.length === 0 ? (
              <p className="text-xs opacity-65">
                No verified ranked matches recorded yet.
              </p>
            ) : (
              <div className="trc-hairline-list rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3">
                {data.rankings.map((row) => (
                  <div
                    key={row.game_type}
                    className="trc-hairline-item flex items-center justify-between py-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold">
                        {GAME_LABELS[row.game_type] ?? row.game_type}
                      </div>
                      <div className="text-[11px] opacity-70">
                        {row.matches_completed} matches · {row.wins} wins · Best
                        streak {row.best_streak}
                      </div>
                    </div>
                    <div className="text-right font-bold tabular-nums text-[var(--trc-blue)]">
                      {Math.round(Number(row.rating))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Follower milestones */}
          {data.milestones.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-70">
                Milestones
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {data.milestones.map((m) => (
                  <span
                    key={m.milestone_code}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--trc-blue)]"
                  >
                    <Award className="h-3 w-3" />
                    {m.trc_follower_milestones?.title ?? m.milestone_code}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {/* Permitted public activity */}
          {profile.show_activity && data.recentActivity.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-70">
                Recent Public Activity
              </h3>
              <div className="space-y-1.5">
                {data.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-xl border border-[var(--trc-border)] px-3 py-2 text-xs"
                  >
                    <div className="font-semibold">{act.title}</div>
                    {act.summary ? (
                      <div className="text-[11px] opacity-75">{act.summary}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {data && inlineGiftOpen ? (
        <GiftPickerModal
          open={inlineGiftOpen}
          onClose={() => setInlineGiftOpen(false)}
          recipientUserId={data.profile.id}
          recipientName={data.profile.display_name || data.profile.username}
          contextType="profile_drawer"
          contextId={data.profile.id}
          onSuccess={(msg) => setActionNotice(msg)}
        />
      ) : null}

      {data && inlineDmOpen ? (
        <DmUnlockModal
          open={inlineDmOpen}
          onClose={() => setInlineDmOpen(false)}
          recipientUserId={data.profile.id}
          recipientName={data.profile.display_name || data.profile.username}
          recipientRole={data.profile.role}
          onRequestCreated={() => {
            setInlineDmOpen(false);
            setActionNotice("Message request sent! Open Messages inbox to track acceptance.");
          }}
        />
      ) : null}
    </DetailDrawer>
  );
}
