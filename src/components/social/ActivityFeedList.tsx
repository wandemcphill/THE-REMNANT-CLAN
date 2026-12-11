"use client";

import { Award, Flame, Gift, Swords, Trophy } from "lucide-react";
import { PlayerAvatarBadge } from "@/components/profile/PlayerAvatarBadge";
import type { ClanRole } from "@/types/database";

export interface PublicActivityFeedItem {
  id: string;
  actor_user_id: string;
  activity_type: string;
  game_type: string | null;
  title: string;
  summary: string | null;
  created_at: string;
  actor?: {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: ClanRole;
    is_verified: boolean;
    player_level?: number;
    gifter_tier?: number;
  } | null;
}

const ACTIVITY_ICON_MAP: Record<string, typeof Trophy> = {
  chase_match: Swords,
  quiz_result: Trophy,
  box_game: Flame,
  milestone: Award,
  gifter_tier_upgrade: Gift,
  public_gift: Gift,
  level_up: Trophy,
};

export function ActivityFeedList({
  items,
  onOpenProfile,
}: {
  items: PublicActivityFeedItem[];
  onOpenProfile?: (userId: string) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="trc-card rounded-3xl p-6 text-center text-xs text-[var(--trc-ink-muted)]">
        No shared player activity matches this feed yet.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const Icon = ACTIVITY_ICON_MAP[item.activity_type] ?? Trophy;
        return (
          <article
            key={item.id}
            className="trc-card rounded-2xl p-4 flex flex-col gap-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              {item.actor ? (
                <PlayerAvatarBadge
                  userId={item.actor.id}
                  username={item.actor.username}
                  displayName={item.actor.display_name}
                  avatarUrl={item.actor.avatar_url}
                  playerLevel={item.actor.player_level}
                  gifterTier={item.actor.gifter_tier}
                  isVerified={item.actor.is_verified}
                  onOpenProfile={onOpenProfile}
                />
              ) : (
                <span className="text-xs font-semibold">TRC Player</span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-border)] px-2.5 py-0.5 text-[10px] font-bold uppercase opacity-75 shrink-0">
                <Icon className="h-3 w-3 text-amber-400" />
                {item.game_type
                  ? item.game_type.replace(/_/g, " ")
                  : item.activity_type.replace(/_/g, " ")}
              </span>
            </div>

            <div className="space-y-0.5 pl-1">
              <div className="text-sm font-bold">{item.title}</div>
              {item.summary ? (
                <p className="text-xs text-[var(--trc-ink-muted)]">{item.summary}</p>
              ) : null}
              <div className="text-[11px] opacity-60 pt-0.5">
                {new Date(item.created_at).toLocaleString()}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
