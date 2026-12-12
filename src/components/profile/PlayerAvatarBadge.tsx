"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Gift, Trophy } from "lucide-react";
import {
  deriveFallbackMediaUrl,
  getGifterTierBadge,
  resolvePublicMediaUrl,
} from "@/lib/public-profile";

export interface PlayerAvatarBadgeProps {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  playerLevel?: number | null;
  gifterTier?: number | null;
  isVerified?: boolean;
  size?: "sm" | "md" | "lg";
  subtitle?: string | null;
  onOpenProfile?: (userId: string) => void;
  showGifterBadge?: boolean;
}

const SIZE_CLASSES = {
  sm: "h-8 w-8 text-xs rounded-xl",
  md: "h-10 w-10 text-sm rounded-2xl",
  lg: "h-12 w-12 text-base rounded-2xl",
} as const;

/**
 * Canonical player identity chip shared across Chase, Quiz Arena, Box Games,
 * Leaderboards, Social Discovery, and Messaging.
 */
export function PlayerAvatarBadge({
  userId,
  username,
  displayName,
  avatarUrl,
  playerLevel = 0,
  gifterTier = 0,
  isVerified = false,
  size = "md",
  subtitle,
  onOpenProfile,
  showGifterBadge = true,
}: PlayerAvatarBadgeProps) {
  const level = Math.max(0, Math.min(70, Math.trunc(Number(playerLevel ?? 0))));
  const gifter = getGifterTierBadge(gifterTier);
  const initials = (displayName || username || "TR").slice(0, 2).toUpperCase();
  const primarySrc = resolvePublicMediaUrl(avatarUrl);
  const fallbackSrc = deriveFallbackMediaUrl(avatarUrl);
  const [imgSrc, setImgSrc] = useState<string | null>(primarySrc);

  useEffect(() => {
    setImgSrc(resolvePublicMediaUrl(avatarUrl));
  }, [avatarUrl]);

  const inner = (
    <span className="inline-flex items-center gap-2.5 min-w-0 text-left">
      <span
        className={`relative shrink-0 overflow-hidden border border-amber-400/50 bg-zinc-900 text-amber-300 font-bold flex items-center justify-center ${SIZE_CLASSES[size]}`}
      >
        {imgSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc}
            alt={displayName}
            loading="lazy"
            onError={() => {
              if (fallbackSrc && imgSrc !== fallbackSrc) {
                setImgSrc(fallbackSrc);
              } else {
                setImgSrc(null);
              }
            }}
            className="h-full w-full object-cover"
          />
        ) : (
          initials
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 min-w-0">
          <span className="truncate font-semibold text-sm">{displayName}</span>
          {isVerified ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-85">
          <span className="truncate">@{username}</span>
          <span className="inline-flex items-center gap-0.5 rounded-full border border-[var(--trc-blue)]/40 bg-[var(--trc-blue-soft)] px-1.5 py-0 text-[10px] font-bold text-[var(--trc-blue)]">
            <Trophy className="h-2.5 w-2.5" />
            Lv.{level}
          </span>
          {showGifterBadge && gifter.tier > 0 ? (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0 text-[10px] font-bold ${gifter.badgeClass}`}
            >
              <Gift className="h-2.5 w-2.5" />
              {gifter.label}
            </span>
          ) : null}
          {subtitle ? <span className="truncate opacity-75">· {subtitle}</span> : null}
        </span>
      </span>
    </span>
  );

  if (onOpenProfile) {
    return (
      <button
        type="button"
        onClick={() => onOpenProfile(userId)}
        className="group inline-flex min-w-0 items-center rounded-xl p-1 -m-1 hover:bg-[var(--trc-surface-elevated)] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--trc-blue)]"
        title={`View ${displayName}'s profile`}
      >
        {inner}
      </button>
    );
  }

  return (
    <Link
      href={`/profile/${encodeURIComponent(username)}`}
      className="group inline-flex min-w-0 items-center rounded-xl p-1 -m-1 hover:bg-[var(--trc-surface-elevated)] transition"
    >
      {inner}
    </Link>
  );
}
